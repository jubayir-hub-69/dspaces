"use client";

import type { MutableRefObject } from "react";
import { useCallback, useMemo } from "react";
import { useLocalParticipant, useRoomContext } from "@dtelecom/components-react";
import { RoomVideoConference } from "./RoomVideoConference";
import { kickParticipant, muteParticipant } from "../lib/moderation-client";
import { isHostRole, isManagerRole, parseParticipantMeta } from "../lib/types";

export function HostModeration({
  token,
  roomId,
  serverUrl,
  isAdmin,
  showDynamicToast,
  onChatOpenChange,
  chatControlRef,
}: {
  token: string;
  roomId: string;
  serverUrl: string;
  isAdmin: boolean;
  showDynamicToast: (msg: string) => void;
  onChatOpenChange?: (open: boolean) => void;
  chatControlRef?: MutableRefObject<{ openChat: () => void; closeChat: () => void } | null>;
}) {
  const room = useRoomContext();
  const { localParticipant } = useLocalParticipant();
  const localMeta = useMemo(
    () => parseParticipantMeta(localParticipant?.metadata),
    [localParticipant?.metadata]
  );
  const canModerate = isAdmin || isManagerRole(localMeta.role) || isHostRole(localMeta.role);

  const labelFor = useCallback(
    (identity: string) => {
      const p = room?.getParticipantByIdentity(identity);
      return (p?.name || identity).replace(/\s*\(You\)\s*$/i, "").trim();
    },
    [room]
  );

  const onKick = useCallback(
    async (identity: string) => {
      try {
        const label = labelFor(identity);
        await kickParticipant({ room: roomId, identity, token, serverUrl });
        showDynamicToast(`Removed ${label} from the room`);
      } catch (error: unknown) {
        showDynamicToast(error instanceof Error ? error.message : "Failed to remove participant.");
      }
    },
    [labelFor, roomId, token, serverUrl, showDynamicToast]
  );

  const onMute = useCallback(
    async (identity: string, trackSid: string, type?: "audio" | "video") => {
      try {
        const label = labelFor(identity);
        await muteParticipant({ room: roomId, identity, token, serverUrl, trackSid, type });
        showDynamicToast(`Muted ${label}`);
      } catch (error: unknown) {
        showDynamicToast(error instanceof Error ? error.message : "Failed to mute participant.");
      }
    },
    [labelFor, roomId, token, serverUrl, showDynamicToast]
  );

  return (
    <RoomVideoConference
      isAdmin={canModerate}
      localIdentity={localParticipant?.identity}
      onKick={canModerate ? onKick : undefined}
      onMute={canModerate ? onMute : undefined}
      roomId={roomId}
      token={token}
      onChatOpenChange={onChatOpenChange}
      chatControlRef={chatControlRef}
    />
  );
}
