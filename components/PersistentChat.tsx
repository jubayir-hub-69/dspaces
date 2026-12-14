"use client";

import { useCallback, useEffect, useRef } from "react";
import { useChat, useRoomContext, type IUseChat } from "@dtelecom/components-react";
import type { Participant } from "@dtelecom/livekit-client";
import { CHAT_TOPIC, type RoomChatMessage } from "../lib/types";

function messageKey(identity: string, message: string, timestamp: number) {
  return `${Math.floor(timestamp / 2000)}:${identity}:${message}`;
}

/**
 * Persistent room chat hook.
 * Only the sender persists their outgoing message via POST /api/room-chat (avoiding
 * N-way concurrent KV overwrites when every receiver wrote the same DataChannel packet).
 */
export function usePersistentChat(roomId: string, roomAuthToken: string): IUseChat {
  const chat = useChat();
  const room = useRoomContext();
  const restoredRef = useRef(false);
  const seenRef = useRef(new Set<string>());

  const persist = useCallback(
    async (msg: Pick<RoomChatMessage, "identity" | "name" | "message" | "timestamp">) => {
      if (!roomId || !roomAuthToken || !msg.message?.trim()) return;
      const key = messageKey(msg.identity, msg.message, msg.timestamp);
      if (seenRef.current.has(key)) return;
      seenRef.current.add(key);
      try {
        await fetch("/api/room-chat", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${roomAuthToken}`,
          },
          body: JSON.stringify({ room: roomId, ...msg }),
        });
      } catch {
        seenRef.current.delete(key);
      }
    },
    [roomId, roomAuthToken]
  );

  useEffect(() => {
    if (!roomId || !roomAuthToken || restoredRef.current || !chat.addLocalMessage) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/room-chat?room=${encodeURIComponent(roomId)}`, {
          headers: { Authorization: `Bearer ${roomAuthToken}` },
          cache: "no-store",
        });
        const data = (await res.json()) as { messages?: RoomChatMessage[] };
        if (cancelled || !Array.isArray(data.messages)) {
          restoredRef.current = true;
          return;
        }
        restoredRef.current = true;
        for (const msg of data.messages) {
          const key = messageKey(msg.identity, msg.message, msg.timestamp);
          seenRef.current.add(key);
          const from = {
            identity: msg.identity,
            name: msg.name || msg.identity,
            metadata: "",
          } as Participant;
          chat.addLocalMessage?.(msg.message, from, CHAT_TOPIC, msg.timestamp, "text");
        }
      } catch {
        restoredRef.current = true;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [chat.addLocalMessage, roomId, roomAuthToken]);

  const send = useCallback(
    async (message: string) => {
      await chat.send?.(message);
      const identity = room?.localParticipant?.identity || "";
      const name = room?.localParticipant?.name || identity;
      await persist({
        identity,
        name,
        message,
        timestamp: Date.now(),
      });
    },
    [chat, persist, room]
  );

  return {
    ...chat,
    send,
  };
}
