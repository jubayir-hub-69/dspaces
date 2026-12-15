"use client";

import { useCallback, useEffect, useRef } from "react";
import { useParticipants, useRoomContext } from "@dtelecom/components-react";
import { initialFromAccount, isImageAvatar } from "../lib/account";
import {
  CHAT_TRANSCRIPTION_TOPIC,
  formatGroupedTranscript,
  parseParticipantMeta,
  TRANSCRIPT_TOPIC,
  type TranscriptSegment,
} from "../lib/types";

/**
 * Safely renders participant avatars inside LiveKit's standard `.lk-participant-placeholder`
 * using DOM APIs (createElement / textContent) — never innerHTML — and never mutates
 * React-managed tiles (`[data-important-tile]`).
 */
export function ParticipantAvatarSync({ fallbackAvatars }: { fallbackAvatars: Record<string, string> }) {
  const participants = useParticipants();

  useEffect(() => {
    let rafId: number | null = null;
    let isSyncing = false;

    const syncAvatars = () => {
      if (isSyncing) return;
      isSyncing = true;
      try {
        const tiles = document.querySelectorAll(".lk-participant-tile");
        tiles.forEach((tile) => {
          const nameEl = tile.querySelector(".lk-participant-name");
          const placeholder = tile.querySelector(".lk-participant-placeholder");
          if (!nameEl || !placeholder) return;

          const tileName = (nameEl.textContent || "")
            .replace(" (Host)", "")
            .replace(" (You)", "")
            .trim();
          const participant = participants.find((p) => {
            const label = (p.name || p.identity || "")
              .replace(" (Host)", "")
              .replace(" (You)", "")
              .trim();
            return label === tileName || p.identity === tileName;
          });

          const meta = parseParticipantMeta(participant?.metadata);
          const mapped =
            meta.avatar ||
            (participant?.identity ? fallbackAvatars[participant.identity] : "") ||
            fallbackAvatars[tileName] ||
            "";

          const safeImg = isImageAvatar(mapped) ? mapped : "";
          const avatarKey = safeImg
            ? `img:${safeImg.slice(0, 64)}`
            : `initial:${initialFromAccount(tileName)}`;

          if (
            placeholder.getAttribute("data-avatar") === avatarKey &&
            placeholder.querySelector(".custom-avatar")
          ) {
            return;
          }

          placeholder.setAttribute("data-avatar", avatarKey);
          placeholder.replaceChildren();

          if (safeImg) {
            const img = document.createElement("img");
            img.src = safeImg;
            img.alt = "";
            img.className = "custom-avatar";
            Object.assign(img.style, {
              width: "108px",
              height: "108px",
              borderRadius: "9999px",
              objectFit: "cover",
              border: "2px solid rgba(34, 211, 238, 0.55)",
              boxShadow: "0 12px 28px rgba(0, 0, 0, 0.35)",
            });
            placeholder.appendChild(img);
          } else {
            const badge = document.createElement("div");
            badge.className = "custom-avatar";
            badge.textContent = initialFromAccount(tileName);
            Object.assign(badge.style, {
              width: "108px",
              height: "108px",
              borderRadius: "9999px",
              background: "linear-gradient(135deg, #7c5cff, #22d3ee)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "44px",
              fontWeight: "700",
              color: "#ffffff",
              border: "2px solid rgba(255,255,255,0.22)",
              boxShadow: "0 12px 32px rgba(124,92,255,0.32)",
            });
            placeholder.appendChild(badge);
          }
        });
      } finally {
        isSyncing = false;
      }
    };

    const scheduleSync = () => {
      if (isSyncing || rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        syncAvatars();
      });
    };

    syncAvatars();

    const root =
      document.querySelector(".lk-video-conference") ||
      document.querySelector(".room-stage") ||
      document.body;
    const observer = new MutationObserver((mutations) => {
      if (isSyncing) return;
      for (const m of mutations) {
        if (m.type === "childList" && m.addedNodes.length > 0) {
          const targetEl = m.target as HTMLElement | null;
          if (targetEl?.classList?.contains("lk-participant-placeholder")) continue;
          scheduleSync();
          return;
        }
      }
    });
    observer.observe(root, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [participants, fallbackAvatars]);

  return null;
}

function parseTranscriptPayload(payload: Uint8Array): (TranscriptSegment & { type?: string }) | null {
  try {
    const decoded = JSON.parse(new TextDecoder().decode(payload)) as TranscriptSegment & {
      type?: string;
      transcript?: string;
      message?: string;
      from?: string;
      timestamp?: number;
    };
    const text = (decoded.text || decoded.transcript || decoded.message || "").trim();
    if (!text) return null;
    if (decoded.type && decoded.type !== "transcript" && decoded.type !== "transcription") {
      return null;
    }
    return {
      type: decoded.type || "transcript",
      speaker: decoded.speaker || decoded.from || "Participant",
      text,
      at: decoded.at || decoded.timestamp || Date.now(),
      isFinal: decoded.isFinal !== false,
    };
  } catch {
    return null;
  }
}

export function TranscriptListener({
  onSegment,
  roomId,
}: {
  onSegment: (segment: TranscriptSegment, fullText: string) => void;
  roomId?: string;
}) {
  const room = useRoomContext();
  const fullRef = useRef("");
  const segmentsRef = useRef<TranscriptSegment[]>([]);
  const seenRef = useRef(new Set<string>());
  const onSegmentRef = useRef(onSegment);
  onSegmentRef.current = onSegment;

  const ingest = useCallback((segment: TranscriptSegment) => {
    const key = `${Math.floor(segment.at / 1000)}:${segment.speaker}:${segment.text}`;
    if (seenRef.current.has(key)) return;
    seenRef.current.add(key);
    if (segment.isFinal !== false) {
      segmentsRef.current = [...segmentsRef.current, segment];
      fullRef.current = formatGroupedTranscript(segmentsRef.current);
    }
    onSegmentRef.current(segment, fullRef.current);
  }, []);

  // Single deduplicated DataChannel listener on the Room instance
  useEffect(() => {
    if (!room) return;
    const handleData = (payload: Uint8Array, _p?: unknown, _kind?: unknown, topic?: string) => {
      if (topic !== TRANSCRIPT_TOPIC && topic !== CHAT_TRANSCRIPTION_TOPIC) return;
      const decoded = parseTranscriptPayload(payload);
      if (decoded) ingest(decoded);
    };
    room.on("dataReceived", handleData);
    return () => {
      room.off("dataReceived", handleData);
    };
  }, [ingest, room]);

  // Initial hydration from durable room transcript
  useEffect(() => {
    if (!roomId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/transcription-agent?room=${encodeURIComponent(roomId)}`, {
          cache: "no-store",
        });
        const data = (await res.json()) as { transcript?: string; segments?: TranscriptSegment[] };
        if (cancelled) return;
        if (Array.isArray(data.segments) && data.segments.length > 0) {
          for (const segment of data.segments) {
            if (segment?.text) ingest(segment);
          }
        } else if (data.transcript && !fullRef.current) {
          fullRef.current = data.transcript;
          onSegmentRef.current(
            { speaker: "Room", text: data.transcript, at: Date.now(), isFinal: true },
            data.transcript
          );
        }
      } catch {
        // Live DataChannel packets still apply.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ingest, roomId]);

  return null;
}
