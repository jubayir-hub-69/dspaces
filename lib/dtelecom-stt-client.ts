"use client";

/**
 * Browser-side dTelecom Cloud v4 Streaming STT client.
 *
 * Captures the live audio mix (local microphone + subscribed remote audio tracks)
 * or a provided MediaStream, downsamples to PCM16 little-endian mono 16kHz in
 * 64ms chunks (2,048 bytes), and streams directly to dTelecom Cloud's `streamUrl`
 * using the short-lived speech session key minted by `/api/stt-session`.
 *
 * Runs cleanly with unlimited duration — no Vercel Serverless WebRTC timeout.
 */

export type SttCallbacks = {
  onStatus?: (state: "connecting" | "ready" | "stopped" | "error", detail?: string) => void;
  onPartial?: (text: string) => void;
  onFinal?: (text: string, language?: string) => void;
};

type ServerMsg = {
  type?: string;
  text?: string;
  language?: string;
  is_final?: boolean;
  reason?: string;
  error?: string;
  message?: string;
  expires_in?: number;
};

const TARGET_SAMPLE_RATE = 16000;
const CHUNK_SAMPLES = 1024; // 64ms @ 16kHz => 2,048 bytes (within dTelecom's 20–100ms / 320–3200B spec)

function downsampleToPcm16(input: Float32Array, inputRate: number): Int16Array {
  if (inputRate === TARGET_SAMPLE_RATE) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  const ratio = inputRate / TARGET_SAMPLE_RATE;
  const newLength = Math.max(1, Math.round(input.length / ratio));
  const out = new Int16Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;

  while (offsetResult < out.length) {
    const nextOffsetBuffer = Math.min(input.length, Math.round((offsetResult + 1) * ratio));
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer; i++) {
      accum += input[i];
      count++;
    }
    const sample = count > 0 ? Math.max(-1, Math.min(1, accum / count)) : 0;
    out[offsetResult] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return out;
}

export class BrowserDtelecomSttClient {
  private ws: WebSocket | null = null;
  private audioCtx: AudioContext | null = null;
  private processor: ScriptProcessorNode | null = null;
  private sources: MediaStreamAudioSourceNode[] = [];
  private ownedStream: MediaStream | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private extendTimer: ReturnType<typeof setTimeout> | null = null;
  private pcmBuffer: Int16Array = new Int16Array(0);
  private ready = false;
  private stopped = false;

  constructor(private readonly callbacks: SttCallbacks) {}

  async start(options: {
    roomId: string;
    roomAuthToken: string;
    webrtcSessionId?: string;
    language: string;
    mediaTracks?: MediaStreamTrack[];
  }): Promise<void> {
    this.stopped = false;
    this.ready = false;
    this.callbacks.onStatus?.("connecting");

    // 1. Request short-lived dTelecom Cloud STT session from backend
    const res = await fetch("/api/stt-session", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${options.roomAuthToken}`,
      },
      body: JSON.stringify({
        room: options.roomId,
        language: options.language,
        webrtcSessionId: options.webrtcSessionId,
      }),
    });
    const session = (await res.json()) as {
      success?: boolean;
      error?: string;
      sessionId?: string;
      token?: string;
      streamUrl?: string;
      language?: string;
      expiresAt?: string;
    };

    if (!res.ok || !session.success || !session.streamUrl || !session.token) {
      throw new Error(session.error || "Could not start dSpaces live transcription session.");
    }

    // 2. Capture audio (provided room tracks, or fallback to local microphone)
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    this.audioCtx = ctx;

    const tracks = (options.mediaTracks || []).filter(
      (t) => t.kind === "audio" && t.readyState === "live"
    );

    if (tracks.length === 0) {
      const micStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      this.ownedStream = micStream;
      tracks.push(...micStream.getAudioTracks());
    }

    const mixer = ctx.createGain();
    mixer.gain.value = 1;

    for (const track of tracks) {
      const src = ctx.createMediaStreamSource(new MediaStream([track]));
      src.connect(mixer);
      this.sources.push(src);
    }

    // ScriptProcessorNode keeps universal browser support without needing separate public worklet asset
    const processor = ctx.createScriptProcessor(4096, 1, 1);
    this.processor = processor;
    const silentOut = ctx.createGain();
    silentOut.gain.value = 0;

    mixer.connect(processor);
    processor.connect(silentOut);
    silentOut.connect(ctx.destination);

    // 3. Open WebSocket directly to dTelecom Cloud STT streamUrl
    const ws = new WebSocket(session.streamUrl);
    ws.binaryType = "arraybuffer";
    this.ws = ws;

    const configPayload: Record<string, unknown> = {
      type: "config",
      language: session.language || "auto",
      session_key: session.token,
      partials: true,
    };

    ws.onopen = () => {
      if (this.stopped || this.ws !== ws) return;
      ws.send(JSON.stringify(configPayload));
      this.pingTimer = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "ping" }));
        }
      }, 25_000);
    };

    ws.onmessage = (event) => {
      if (this.stopped || this.ws !== ws) return;
      try {
        const msg = JSON.parse(String(event.data)) as ServerMsg;
        if (msg.type === "ready") {
          this.ready = true;
          this.callbacks.onStatus?.("ready");
          return;
        }
        if (msg.type === "transcription_partial" && msg.text?.trim()) {
          this.callbacks.onPartial?.(msg.text.trim());
          return;
        }
        if (msg.type === "partial_end" && msg.reason === "discarded") {
          this.callbacks.onPartial?.("");
          return;
        }
        if (msg.type === "transcription" && msg.text?.trim()) {
          this.callbacks.onPartial?.("");
          this.callbacks.onFinal?.(msg.text.trim(), msg.language);
          return;
        }
        if (msg.type === "error") {
          this.callbacks.onStatus?.("error", msg.message || msg.error || "STT stream error");
        }
      } catch {
        // Ignore malformed server packets
      }
    };

    ws.onerror = () => {
      if (!this.stopped) {
        this.callbacks.onStatus?.("error", "STT connection interrupted.");
      }
    };

    ws.onclose = () => {
      if (!this.stopped) {
        this.ready = false;
        this.callbacks.onStatus?.("stopped");
      }
    };

    // Schedule proactive session extension 2 minutes before expiry
    if (session.sessionId && session.expiresAt) {
      const expiresMs = Date.parse(session.expiresAt);
      const delayMs = Math.max(60_000, expiresMs - Date.now() - 120_000);
      if (Number.isFinite(delayMs) && delayMs < 24 * 60 * 60 * 1000) {
        this.extendTimer = setTimeout(async () => {
          if (this.stopped || ws.readyState !== WebSocket.OPEN) return;
          try {
            const extRes = await fetch("/api/stt-session", {
              method: "PATCH",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${options.roomAuthToken}`,
              },
              body: JSON.stringify({ room: options.roomId, sessionId: session.sessionId }),
            });
            const extData = (await extRes.json()) as { success?: boolean; token?: string };
            if (extData.success && extData.token && ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: "extend", session_key: extData.token }));
            }
          } catch {
            // Non-fatal
          }
        }, delayMs);
      }
    }

    // 4. Downsample & stream 2,048-byte PCM16 chunks
    processor.onaudioprocess = (event) => {
      if (this.stopped || !this.ready || ws.readyState !== WebSocket.OPEN) return;
      const input = event.inputBuffer.getChannelData(0);
      const pcm = downsampleToPcm16(input, ctx.sampleRate);

      const merged = new Int16Array(this.pcmBuffer.length + pcm.length);
      merged.set(this.pcmBuffer);
      merged.set(pcm, this.pcmBuffer.length);
      this.pcmBuffer = merged;

      while (this.pcmBuffer.length >= CHUNK_SAMPLES) {
        const frame = this.pcmBuffer.slice(0, CHUNK_SAMPLES);
        this.pcmBuffer = this.pcmBuffer.slice(CHUNK_SAMPLES);
        ws.send(frame.buffer);
      }
    };
  }

  async stop(): Promise<void> {
    if (this.stopped) return;
    this.stopped = true;
    this.ready = false;

    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.extendTimer) {
      clearTimeout(this.extendTimer);
      this.extendTimer = null;
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify({ type: "flush" }));
      } catch {
        // Ignore flush failure
      }
      await new Promise((resolve) => setTimeout(resolve, 350));
    }

    try {
      this.ws?.close(1000, "Stopped by user");
    } catch {
      // Ignore close race
    }
    this.ws = null;

    if (this.processor) {
      this.processor.onaudioprocess = null;
      this.processor.disconnect();
      this.processor = null;
    }
    for (const src of this.sources) {
      try {
        src.disconnect();
      } catch {}
    }
    this.sources = [];

    if (this.ownedStream) {
      this.ownedStream.getTracks().forEach((t) => t.stop());
      this.ownedStream = null;
    }

    if (this.audioCtx) {
      await this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }

    this.pcmBuffer = new Int16Array(0);
    this.callbacks.onStatus?.("stopped");
  }
}
