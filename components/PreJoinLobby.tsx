"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { initialFromAccount, isImageAvatar } from "../lib/account";

export type LobbyJoinChoices = {
  displayName: string;
  micEnabled: boolean;
  camEnabled: boolean;
  audioDeviceId?: string;
  videoDeviceId?: string;
};

type PreJoinLobbyProps = {
  roomId: string;
  initialName: string;
  avatar?: string;
  isImportant: boolean;
  isHost: boolean;
  onJoin: (choices: LobbyJoinChoices) => void;
  onCopyInvite: () => void;
};

export function PreJoinLobby({
  roomId,
  initialName,
  avatar = "",
  isImportant,
  isHost,
  onJoin,
  onCopyInvite,
}: PreJoinLobbyProps) {
  const canPublishOnEntry = !isImportant || isHost;

  const [displayName, setDisplayName] = useState(initialName);
  const [micEnabled, setMicEnabled] = useState(canPublishOnEntry);
  const [camEnabled, setCamEnabled] = useState(false);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [audioDeviceId, setAudioDeviceId] = useState("");
  const [videoDeviceId, setVideoDeviceId] = useState("");
  const [micLevel, setMicLevel] = useState(0);
  const [copied, setCopied] = useState(false);
  const [permissionHint, setPermissionHint] = useState("");

  const videoRef = useRef<HTMLVideoElement>(null);
  const videoStreamRef = useRef<MediaStream | null>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const meterRafRef = useRef<number>(0);

  const stopVideoPreview = useCallback(() => {
    videoStreamRef.current?.getTracks().forEach((t) => t.stop());
    videoStreamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  const stopAudioMeter = useCallback(() => {
    cancelAnimationFrame(meterRafRef.current);
    audioStreamRef.current?.getTracks().forEach((t) => t.stop());
    audioStreamRef.current = null;
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setMicLevel(0);
  }, []);

  const audioDeviceIdRef = useRef(audioDeviceId);
  const videoDeviceIdRef = useRef(videoDeviceId);
  audioDeviceIdRef.current = audioDeviceId;
  videoDeviceIdRef.current = videoDeviceId;

  const refreshDevices = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const mics = list.filter((d) => d.kind === "audioinput");
      const cams = list.filter((d) => d.kind === "videoinput");
      setAudioDevices(mics);
      setVideoDevices(cams);
      if (!audioDeviceIdRef.current && mics[0]?.deviceId) setAudioDeviceId(mics[0].deviceId);
      if (!videoDeviceIdRef.current && cams[0]?.deviceId) setVideoDeviceId(cams[0].deviceId);
    } catch {
      // Ignore enumeration errors
    }
  }, []);

  useEffect(() => {
    void refreshDevices();
    return () => {
      stopVideoPreview();
      stopAudioMeter();
    };
  }, [refreshDevices, stopAudioMeter, stopVideoPreview]);

  // Camera preview lifecycle
  useEffect(() => {
    if (!camEnabled || !canPublishOnEntry) {
      stopVideoPreview();
      return;
    }
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) return;

    let cancelled = false;
    (async () => {
      try {
        stopVideoPreview();
        const stream = await navigator.mediaDevices.getUserMedia({
          video: videoDeviceId ? { deviceId: { exact: videoDeviceId } } : true,
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        videoStreamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
        setPermissionHint("");
        void refreshDevices();
      } catch {
        if (!cancelled) {
          setCamEnabled(false);
          setPermissionHint("Camera permission was blocked or no camera was detected.");
        }
      }
    })();

    return () => {
      cancelled = true;
      stopVideoPreview();
    };
  }, [camEnabled, canPublishOnEntry, refreshDevices, stopVideoPreview, videoDeviceId]);

  // Microphone live level meter lifecycle
  useEffect(() => {
    if (!micEnabled || !canPublishOnEntry) {
      stopAudioMeter();
      return;
    }
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) return;

    let cancelled = false;
    (async () => {
      try {
        stopAudioMeter();
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: audioDeviceId ? { deviceId: { exact: audioDeviceId } } : true,
          video: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        audioStreamRef.current = stream;
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        const buf = new Uint8Array(analyser.frequencyBinCount);

        const sample = () => {
          if (cancelled) return;
          analyser.getByteFrequencyData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i++) sum += buf[i];
          const avg = sum / buf.length;
          setMicLevel(Math.min(1, avg / 55));
          meterRafRef.current = requestAnimationFrame(sample);
        };
        sample();
        setPermissionHint("");
        void refreshDevices();
      } catch {
        if (!cancelled) {
          setMicEnabled(false);
          setPermissionHint("Microphone permission was blocked or no mic was detected.");
        }
      }
    })();

    return () => {
      cancelled = true;
      stopAudioMeter();
    };
  }, [audioDeviceId, canPublishOnEntry, micEnabled, refreshDevices, stopAudioMeter]);

  const handleEnterRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = displayName.trim() || initialName || "Guest";
    // Release hardware tracks cleanly before LiveKit claims them
    stopVideoPreview();
    stopAudioMeter();
    onJoin({
      displayName: clean,
      micEnabled: canPublishOnEntry ? micEnabled : false,
      camEnabled: canPublishOnEntry ? camEnabled : false,
      audioDeviceId: audioDeviceId || undefined,
      videoDeviceId: videoDeviceId || undefined,
    });
  };

  return (
    <div className="min-h-[100dvh] bg-[#07080F] text-slate-100 flex flex-col relative overflow-x-hidden">
      {/* Calm Static Studio Glow */}
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-0 z-0 ${
          isImportant
            ? "bg-[radial-gradient(ellipse_65%_45%_at_50%_0%,rgba(245,158,11,0.12),transparent_70%)]"
            : "bg-[radial-gradient(ellipse_65%_45%_at_50%_0%,rgba(124,92,255,0.14),transparent_70%)]"
        }`}
      />

      {/* Lobby Header */}
      <header className="relative z-10 h-16 px-4 sm:px-8 border-b border-white/[0.08] bg-[#0E1019]/80 backdrop-blur-xl flex items-center justify-between gap-3">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-gradient text-white font-display font-bold text-sm">
            d
          </span>
          <span className="font-display text-lg font-bold tracking-tight bg-brand-gradient bg-clip-text text-transparent">
            dSpaces
          </span>
        </Link>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              onCopyInvite();
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
            }}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl border border-white/15 bg-white/[0.06] text-xs font-semibold text-slate-100 hover:bg-white/[0.12] hover:border-white/25 transition-colors whitespace-nowrap"
          >
            {copied ? (
              <span className="text-emerald-400 font-semibold">✓ Copied</span>
            ) : (
              <>
                <span className="hidden sm:inline">🔗 Copy invite link</span>
                <span className="sm:hidden">🔗 Invite</span>
              </>
            )}
          </button>
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl border border-white/15 bg-white/[0.06] text-xs font-semibold text-slate-100 hover:bg-white/[0.12] hover:border-white/25 transition-colors whitespace-nowrap"
          >
            <span className="hidden sm:inline">← Home</span>
            <span className="sm:hidden">← Back</span>
          </Link>
        </div>
      </header>

      {/* Main Two-Column Pre-join Studio */}
      <main className="relative z-10 flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-10 flex items-center">
        <form
          onSubmit={handleEnterRoom}
          className="w-full grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center animate-enter"
        >
          {/* Left 7 Cols: Live Camera / Avatar Preview Stage */}
          <div className="lg:col-span-7 space-y-3">
            <div className="relative aspect-video w-full rounded-2xl border border-white/10 bg-[#0E1019] overflow-hidden shadow-2xl flex items-center justify-center">
              {camEnabled && canPublishOnEntry ? (
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="h-full w-full object-cover -scale-x-100"
                />
              ) : (
                <div className="flex flex-col items-center gap-3">
                  <div
                    className={`relative flex h-24 w-24 items-center justify-center rounded-full p-[2.5px] ${
                      micEnabled && micLevel > 0.08
                        ? "bg-emerald-400 shadow-[0_0_28px_rgba(52,211,153,0.45)]"
                        : "bg-brand-gradient"
                    } transition-shadow`}
                  >
                    <div className="h-full w-full rounded-full overflow-hidden bg-[#151826] flex items-center justify-center">
                      {isImageAvatar(avatar) ? (
                        <img src={avatar} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <span className="font-display text-3xl font-bold text-white">
                          {initialFromAccount(displayName)}
                        </span>
                      )}
                    </div>
                  </div>
                  <p className="text-xs font-medium text-slate-400">
                    {!canPublishOnEntry
                      ? "Audience listener mode (mic & camera off initially)"
                      : "Camera is off — you can turn it on anytime"}
                  </p>
                </div>
              )}

              {/* Bottom Overlay Controls inside Preview */}
              <div className="absolute bottom-3 inset-x-3 flex items-center justify-between gap-3">
                <span className="rounded-lg bg-black/65 backdrop-blur-md border border-white/10 px-3 py-1.5 text-xs font-semibold truncate max-w-[55%]">
                  {displayName.trim() || "Guest"}
                  {isHost ? " · 👑 Host" : ""}
                </span>

                {canPublishOnEntry && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setMicEnabled((v) => !v)}
                      aria-label={micEnabled ? "Mute microphone" : "Unmute microphone"}
                      aria-pressed={micEnabled}
                      className={`h-10 w-10 rounded-xl border flex items-center justify-center transition-colors ${
                        micEnabled
                          ? "bg-[#151826]/90 border-white/15 text-white hover:border-cyan-400/50"
                          : "bg-rose-500/20 border-rose-500/40 text-rose-300 hover:bg-rose-500/30"
                      }`}
                    >
                      {micEnabled ? (
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                        </svg>
                      ) : (
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
                        </svg>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setCamEnabled((v) => !v)}
                      aria-label={camEnabled ? "Turn camera off" : "Turn camera on"}
                      aria-pressed={camEnabled}
                      className={`h-10 w-10 rounded-xl border flex items-center justify-center transition-colors ${
                        camEnabled
                          ? "bg-[#151826]/90 border-white/15 text-white hover:border-cyan-400/50"
                          : "bg-rose-500/20 border-rose-500/40 text-rose-300 hover:bg-rose-500/30"
                      }`}
                    >
                      {camEnabled ? (
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                        </svg>
                      ) : (
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 3l18 18M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-.553.894M5 5h8a2 2 0 012 2v3m0 6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 01.586-1.414" />
                        </svg>
                      )}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Live 12-Bar Mic Level Meter */}
            {canPublishOnEntry && (
              <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs">
                <span className="text-slate-400 font-medium">
                  {micEnabled ? "Mic input check — speak to test" : "Microphone muted on entry"}
                </span>
                <div className="flex items-center gap-1" aria-hidden="true">
                  {Array.from({ length: 12 }).map((_, i) => {
                    const active = micEnabled && micLevel * 12 > i;
                    return (
                      <span
                        key={i}
                        className={`h-3 w-1.5 rounded-full transition-colors duration-75 ${
                          active
                            ? i > 8
                              ? "bg-cyan-400"
                              : "bg-emerald-400"
                            : "bg-white/10"
                        }`}
                      />
                    );
                  })}
                </div>
              </div>
            )}

            {permissionHint && (
              <p className="text-xs text-amber-300 px-1">{permissionHint}</p>
            )}
          </div>

          {/* Right 5 Cols: Room Details, Device Selectors & Join CTA */}
          <div className="lg:col-span-5 rounded-2xl border border-white/[0.08] bg-[#0E1019]/90 backdrop-blur-xl p-5 sm:p-6 space-y-5">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <span className="rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-0.5 font-mono text-xs font-bold text-cyan-300">
                  {roomId}
                </span>
                {isImportant && (
                  <span className="rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-300">
                    🎙️ Spaces Mode
                  </span>
                )}
              </div>
              <h1 className="font-display text-2xl font-bold tracking-tight">
                Ready to join?
              </h1>
              <p className="mt-1 text-xs sm:text-sm text-slate-400">
                Confirm your name and audio/video setup before entering the live room.
              </p>
            </div>

            {isImportant && !isHost && (
              <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3.5 text-xs text-amber-200 leading-relaxed">
                <strong>Audience Listener Mode:</strong> Only the host speaks initially. Once inside, tap <strong>✋ Raise Hand</strong> anytime to request the mic.
              </div>
            )}

            <div>
              <label htmlFor="lobby-display-name" className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Joining as
              </label>
              <input
                id="lobby-display-name"
                type="text"
                required
                autoComplete="name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full h-11 rounded-xl border border-white/10 bg-[#151826] px-3.5 text-sm font-semibold text-white outline-none focus:border-cyan-400 transition-colors"
              />
            </div>

            {canPublishOnEntry && (audioDevices.length > 0 || videoDevices.length > 0) && (
              <div className="space-y-3 pt-1">
                {audioDevices.length > 0 && (
                  <div>
                    <label htmlFor="lobby-mic-select" className="block text-xs font-medium text-slate-400 mb-1">
                      Microphone
                    </label>
                    <select
                      id="lobby-mic-select"
                      value={audioDeviceId}
                      onChange={(e) => setAudioDeviceId(e.target.value)}
                      className="w-full h-10 rounded-xl border border-white/10 bg-[#151826] px-3 text-xs text-slate-200 outline-none focus:border-cyan-400"
                    >
                      {audioDevices.map((d, idx) => (
                        <option key={d.deviceId || idx} value={d.deviceId}>
                          {d.label || `Microphone ${idx + 1}`}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {videoDevices.length > 0 && (
                  <div>
                    <label htmlFor="lobby-cam-select" className="block text-xs font-medium text-slate-400 mb-1">
                      Camera
                    </label>
                    <select
                      id="lobby-cam-select"
                      value={videoDeviceId}
                      onChange={(e) => setVideoDeviceId(e.target.value)}
                      className="w-full h-10 rounded-xl border border-white/10 bg-[#151826] px-3 text-xs text-slate-200 outline-none focus:border-cyan-400"
                    >
                      {videoDevices.map((d, idx) => (
                        <option key={d.deviceId || idx} value={d.deviceId}>
                          {d.label || `Camera ${idx + 1}`}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            <button
              type="submit"
              className={isImportant ? "btn-spaces w-full h-12 text-sm" : "btn-primary w-full h-12 text-sm"}
            >
              <span>{isImportant && !isHost ? "Join Spaces Audience →" : "Enter Room Now →"}</span>
            </button>

            <p className="text-center text-xs text-slate-500 flex items-center justify-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
              <span>Encrypted WebRTC via dSpaces Decentralized SFU</span>
            </p>
          </div>
        </form>
      </main>
    </div>
  );
}
