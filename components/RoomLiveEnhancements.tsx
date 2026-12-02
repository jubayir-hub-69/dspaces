"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import {
  useDataChannel,
  useLocalParticipantPermissions,
  useParticipants,
  useRoomContext,
} from "@dtelecom/components-react";
import { Track } from "@dtelecom/livekit-client";
import { isAiAgent, isHostRole, isManagerRole, parseParticipantMeta } from "../lib/types";
import { kickParticipant, muteParticipant } from "../lib/moderation-client";

const REACTION_TOPIC = "dspaces-reactions";
export const REACTION_EMOJIS = ["👍", "❤️", "😂", "🎉", "👏", "🔥"] as const;

export type LivePersonSummary = {
  identity: string;
  name: string;
  isLocal: boolean;
  isSpeaking: boolean;
  micEnabled: boolean;
  camEnabled: boolean;
  roleLabel: string;
};

type FloatingEmoji = {
  id: number;
  emoji: string;
  sender: string;
  leftPct: number;
};

type RoomLiveBridgeProps = {
  roomId: string;
  serverUrl: string;
  token: string;
  isAdmin: boolean;
  isImportant: boolean;
  onPeopleChange: (people: LivePersonSummary[]) => void;
  onSendReactionRef: React.MutableRefObject<((emoji: string) => void) | null>;
  onModerationRef: React.MutableRefObject<{
    mute: (identity: string) => Promise<void>;
    kick: (identity: string) => Promise<void>;
  } | null>;
  showDynamicToast: (msg: string) => void;
};

export const RoomLiveBridge = memo(function RoomLiveBridge({
  roomId,
  serverUrl,
  token,
  isAdmin,
  isImportant,
  onPeopleChange,
  onSendReactionRef,
  onModerationRef,
  showDynamicToast,
}: RoomLiveBridgeProps) {
  const room = useRoomContext();
  const participants = useParticipants();
  const permissions = useLocalParticipantPermissions();
  const canPublish = permissions?.canPublish !== false;

  const [floating, setFloating] = useState<FloatingEmoji[]>([]);
  const seqRef = useRef(0);
  const toastRef = useRef(showDynamicToast);
  toastRef.current = showDynamicToast;

  const spawnEmoji = useCallback((emoji: string, sender: string) => {
    const id = ++seqRef.current;
    const leftPct = 18 + Math.random() * 64;
    setFloating((prev) => [...prev.slice(-14), { id, emoji, sender, leftPct }]);
    setTimeout(() => {
      setFloating((prev) => prev.filter((item) => item.id !== id));
    }, 2300);
  }, []);

  const { send: sendReactionPacket } = useDataChannel(REACTION_TOPIC);

  const sendReaction = useCallback(
    (emoji: string) => {
      if (!room?.localParticipant) return;
      const sender = (room.localParticipant.name || room.localParticipant.identity || "You")
        .replace(/\s*\(You\)\s*$/i, "")
        .trim();
      spawnEmoji(emoji, sender);
      try {
        const payload = new TextEncoder().encode(
          JSON.stringify({ type: "REACTION", emoji, sender })
        );
        sendReactionPacket(payload, {});
      } catch {
        // Ignore transient data channel errors while connecting
      }
    },
    [room, sendReactionPacket, spawnEmoji]
  );

  useEffect(() => {
    onSendReactionRef.current = sendReaction;
    return () => {
      onSendReactionRef.current = null;
    };
  }, [onSendReactionRef, sendReaction]);

  // Listen for incoming reactions over data channel
  useEffect(() => {
    if (!room) return;
    const onData = (payload: Uint8Array, _p?: unknown, _kind?: unknown, topic?: string) => {
      if (topic && topic !== REACTION_TOPIC) return;
      try {
        const msg = JSON.parse(new TextDecoder().decode(payload)) as {
          type?: string;
          emoji?: string;
          sender?: string;
        };
        if (msg?.type === "REACTION" && msg.emoji) {
          spawnEmoji(msg.emoji, msg.sender || "Guest");
        }
      } catch {
        // Ignore other payloads
      }
    };
    room.on("dataReceived", onData);
    return () => {
      room.off("dataReceived", onData);
    };
  }, [room, spawnEmoji]);

  // Sync live participant directory for the People tab & header counter
  useEffect(() => {
    if (!room) return;
    const visible = participants.filter((p) => !isAiAgent(p));
    const mapped: LivePersonSummary[] = visible.map((p) => {
      const meta = parseParticipantMeta(p.metadata);
      const isLocal = p.sid === room.localParticipant.sid;
      const micPub = p.getTrack(Track.Source.Microphone);
      const camPub = p.getTrack(Track.Source.Camera);
      const micEnabled = !!(micPub?.track && !micPub.isMuted);
      const camEnabled = !!(camPub?.track && !camPub.isMuted);

      let roleLabel = "Participant";
      if (isHostRole(meta.role) || /\(Host\)\s*$/.test(p.identity) || (isLocal && isAdmin)) {
        roleLabel = "Host";
      } else if (isManagerRole(meta.role)) {
        roleLabel = "Co-Host";
      } else if (isImportant) {
        roleLabel = p.permissions?.canPublish ? "Speaker" : "Listener";
      }

      return {
        identity: p.identity,
        name: (p.name || p.identity || "Guest").replace(/\s*\(You\)\s*$/i, "").trim(),
        isLocal,
        isSpeaking: p.isSpeaking,
        micEnabled,
        camEnabled,
        roleLabel,
      };
    });
    onPeopleChange(mapped);
  }, [isAdmin, isImportant, onPeopleChange, participants, room]);

  // Expose host mute / kick helpers to the People tab
  useEffect(() => {
    if (!room) return;
    onModerationRef.current = {
      mute: async (identity: string) => {
        const p = room.getParticipantByIdentity(identity);
        const audio = p?.getTrack(Track.Source.Microphone);
        await muteParticipant({
          room: roomId,
          identity,
          token,
          serverUrl,
          trackSid: audio?.trackSid,
          type: "audio",
        });
        toastRef.current(`Muted ${identity}`);
      },
      kick: async (identity: string) => {
        await kickParticipant({ room: roomId, identity, token, serverUrl });
        toastRef.current(`Removed ${identity} from the room`);
      },
    };
    return () => {
      onModerationRef.current = null;
    };
  }, [onModerationRef, room, roomId, serverUrl, token]);

  // Keyboard shortcuts: M = toggle mic, V = toggle video (when not typing in a form control)
  useEffect(() => {
    if (!room?.localParticipant || !canPublish) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
      const el = document.activeElement as HTMLElement | null;
      const tag = el?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        el?.isContentEditable
      ) {
        return;
      }

      const key = e.key.toLowerCase();
      if (key === "m") {
        e.preventDefault();
        const next = !room.localParticipant.isMicrophoneEnabled;
        room.localParticipant
          .setMicrophoneEnabled(next)
          .then(() => {
            toastRef.current(next ? "Microphone unmuted (M)" : "Microphone muted (M)");
          })
          .catch(() => {});
      } else if (key === "v") {
        e.preventDefault();
        const next = !room.localParticipant.isCameraEnabled;
        room.localParticipant
          .setCameraEnabled(next)
          .then(() => {
            toastRef.current(next ? "Camera turned on (V)" : "Camera turned off (V)");
          })
          .catch(() => {});
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canPublish, room]);

  if (floating.length === 0) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 bottom-24 z-[55] h-52 overflow-hidden"
    >
      {floating.map((item) => (
        <div
          key={item.id}
          style={{ left: `${item.leftPct}%` }}
          className="reaction-float absolute bottom-0 flex flex-col items-center gap-0.5"
        >
          <span className="text-3xl drop-shadow-[0_6px_16px_rgba(0,0,0,0.6)]">{item.emoji}</span>
          <span className="rounded-full bg-black/75 border border-white/10 px-2 py-0.5 text-[11px] font-medium text-slate-200">
            {item.sender}
          </span>
        </div>
      ))}
    </div>
  );
});
