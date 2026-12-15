"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  useDataChannel,
  useLocalParticipantPermissions,
  useRoomContext,
} from "@dtelecom/components-react";
import {
  parseImportantMeta,
  type ImportantRole,
} from "../lib/important-meetings";
import { updateStageParticipant } from "../lib/moderation-client";
import { isAiAgent, isHostRole, isManagerRole } from "../lib/types";

const MEETING_TOPIC = "dspaces-important-meeting";

type RaisedHand = {
  identity: string;
  name: string;
};

type MeetingMessage =
  | { type: "RAISE_HAND"; identity: string; name: string }
  | { type: "HAND_DENIED"; identity: string }
  | { type: "HAND_RESOLVED"; identity: string };

type Person = {
  identity: string;
  name: string;
  isLocal: boolean;
  canPublish: boolean;
  role: ImportantRole;
};

function deriveRole(identity: string, metadata: string | undefined, canPublish: boolean, supremeHostId?: string): ImportantRole {
  const meta = parseImportantMeta(metadata);
  if (meta.role === "supreme_host" || (supremeHostId && identity === supremeHostId) || /\(Host\)\s*$/.test(identity)) {
    return "supreme_host";
  }
  if (meta.isCoHost || meta.role === "cohost") return "cohost";
  if (meta.role === "speaker" || canPublish) return "speaker";
  return "listener";
}

function roleLabel(role: ImportantRole) {
  if (role === "supreme_host") return "👑 Host";
  if (role === "cohost") return "🛡️ Co-Host";
  if (role === "speaker") return "🎤 Speaker";
  return "🎧 Listener";
}

export function ImportantMeetingControls({
  isHost,
  roomId,
  serverUrl,
  token,
  showDynamicToast,
}: {
  isHost: boolean;
  roomId: string;
  serverUrl: string;
  token: string;
  showDynamicToast: (msg: string) => void;
}) {
  const room = useRoomContext();
  const permissions = useLocalParticipantPermissions();
  const canPublish = permissions?.canPublish === true;
  const [raisedHands, setRaisedHands] = useState<RaisedHand[]>([]);
  const [handRaised, setHandRaised] = useState(false);
  const [busyIdentity, setBusyIdentity] = useState<string | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [localMetaVersion, setLocalMetaVersion] = useState(0);
  const [panelOpen, setPanelOpen] = useState(false);
  const wasPublishRef = useRef(canPublish);
  const wasCoHostRef = useRef(false);
  const roleFxReadyRef = useRef(false);
  const toastRef = useRef(showDynamicToast);
  toastRef.current = showDynamicToast;

  const localMeta = parseImportantMeta(room?.localParticipant?.metadata);
  const isSupremeHost = isHost || isHostRole(localMeta.role);
  const isCoHostUser = !isSupremeHost && (localMeta.isCoHost || localMeta.role === "cohost");
  const isManager = isSupremeHost || isCoHostUser || isManagerRole(localMeta.role);

  const snapshotPeople = useCallback(() => {
    if (!room) return;
    const remote = Array.from(room.participants.values()).filter((p) => !isAiAgent(p));
    const all = [room.localParticipant, ...remote];
    const hostGuess =
      all.find((p) => parseImportantMeta(p.metadata).role === "supreme_host")?.identity ||
      all.find((p) => /\(Host\)\s*$/.test(p.identity))?.identity ||
      (isHost ? room.localParticipant.identity : undefined);

    const mapped: Person[] = all.map((p) => ({
      identity: p.identity,
      name: p.name || p.identity,
      isLocal: p.sid === room.localParticipant.sid,
      canPublish: p.permissions?.canPublish === true,
      role: deriveRole(p.identity, p.metadata, p.permissions?.canPublish === true, hostGuess),
    }));
    setPeople(mapped);
    // Prune stale raised hands if a participant left or was promoted to speaker
    const eligibleListenerIds = new Set(
      mapped.filter((p) => !p.canPublish && p.role === "listener").map((p) => p.identity)
    );
    setRaisedHands((prev) => prev.filter((hand) => eligibleListenerIds.has(hand.identity)));
    setLocalMetaVersion((n) => n + 1);
  }, [room, isHost]);

  useEffect(() => {
    if (!room) return;
    snapshotPeople();
    const bump = () => snapshotPeople();
    room.on("participantConnected", bump);
    room.on("participantDisconnected", bump);
    room.on("participantMetadataChanged", bump);
    room.on("participantPermissionsChanged", bump);
    return () => {
      room.off("participantConnected", bump);
      room.off("participantDisconnected", bump);
      room.off("participantMetadataChanged", bump);
      room.off("participantPermissionsChanged", bump);
    };
  }, [room, snapshotPeople]);

  useEffect(() => {
    if (isManager) {
      document.body.classList.remove("important-listener-locked");
      return;
    }
    document.body.classList.toggle("important-listener-locked", !canPublish);
    return () => document.body.classList.remove("important-listener-locked");
  }, [isManager, canPublish]);

  useEffect(() => {
    if (!roleFxReadyRef.current) {
      roleFxReadyRef.current = true;
      wasPublishRef.current = canPublish;
      wasCoHostRef.current = isCoHostUser;
      return;
    }

    if (isSupremeHost) {
      wasPublishRef.current = canPublish;
      wasCoHostRef.current = false;
      return;
    }

    if (canPublish && !wasPublishRef.current) {
      setHandRaised(false);
      toastRef.current("You're invited on stage! You can now unmute your microphone.");
    }

    if (wasPublishRef.current && !canPublish) {
      setHandRaised(false);
      try {
        room?.localParticipant?.setMicrophoneEnabled(false);
        room?.localParticipant?.setCameraEnabled(false);
        room?.localParticipant?.setScreenShareEnabled(false);
      } catch {
        // Ignore if tracks cannot be unpublished locally.
      }
      toastRef.current("You were moved back to audience. Raise your hand to request the mic.");
    }

    if (isCoHostUser && !wasCoHostRef.current) {
      toastRef.current("You are now a co-host and can manage speakers.");
    }

    if (wasCoHostRef.current && !isCoHostUser) {
      toastRef.current("You are no longer a co-host.");
    }

    wasPublishRef.current = canPublish;
    wasCoHostRef.current = isCoHostUser;
  }, [canPublish, isSupremeHost, isCoHostUser, room, localMetaVersion]);

  const { send } = useDataChannel(MEETING_TOPIC);

  const sendMessage = useCallback(
    (msg: MeetingMessage) => {
      send(new TextEncoder().encode(JSON.stringify(msg)), {});
    },
    [send]
  );

  useEffect(() => {
    if (!room) return;

    const handleData = (payload: Uint8Array, _participant?: unknown, _kind?: unknown, topic?: string) => {
      if (topic !== MEETING_TOPIC && topic !== "dspaces-raise-hand") return;
      try {
        const decoded = JSON.parse(new TextDecoder().decode(payload)) as MeetingMessage;
        if (decoded?.type === "RAISE_HAND" && decoded.identity) {
          if (!isManager) return;
          setRaisedHands((prev) => {
            if (prev.some((hand) => hand.identity === decoded.identity)) return prev;
            return [...prev, { identity: decoded.identity, name: decoded.name || decoded.identity }];
          });
          toastRef.current(`✋ ${decoded.name || decoded.identity} raised their hand`);
          return;
        }
        if (decoded?.type === "HAND_RESOLVED" && decoded.identity) {
          setRaisedHands((prev) => prev.filter((hand) => hand.identity !== decoded.identity));
          return;
        }
        if (decoded?.type === "HAND_DENIED" && decoded.identity) {
          setRaisedHands((prev) => prev.filter((hand) => hand.identity !== decoded.identity));
          if (decoded.identity === room.localParticipant.identity) {
            setHandRaised(false);
            toastRef.current("Your request to speak was declined.");
          }
        }
      } catch {
        // Ignore non-JSON data channel payloads.
      }
    };

    room.on("dataReceived", handleData);
    return () => {
      room.off("dataReceived", handleData);
    };
  }, [room, isManager]);

  const toggleRaiseHand = useCallback(() => {
    if (!room?.localParticipant) return;
    const identity = room.localParticipant.identity;
    if (handRaised) {
      sendMessage({ type: "HAND_RESOLVED", identity });
      setHandRaised(false);
      showDynamicToast("Hand lowered.");
      return;
    }
    const payload: MeetingMessage = {
      type: "RAISE_HAND",
      identity,
      name: room.localParticipant.name || identity,
    };
    sendMessage(payload);
    setHandRaised(true);
    showDynamicToast("✋ Hand raised — waiting for host approval.");
  }, [room, sendMessage, handRaised, showDynamicToast]);

  const runAction = useCallback(
    async (identity: string, action: "allow" | "demote" | "make-cohost", successMsg: string) => {
      setBusyIdentity(`${action}:${identity}`);
      try {
        await updateStageParticipant({
          room: roomId,
          identity,
          token,
          serverUrl,
          action,
        });
        if (action === "allow" || action === "demote") {
          setRaisedHands((prev) => prev.filter((hand) => hand.identity !== identity));
          sendMessage({ type: "HAND_RESOLVED", identity });
        }
        showDynamicToast(successMsg);
        snapshotPeople();
      } catch (error: unknown) {
        showDynamicToast(error instanceof Error ? error.message : "Failed to update participant.");
      } finally {
        setBusyIdentity(null);
      }
    },
    [roomId, serverUrl, token, showDynamicToast, sendMessage, snapshotPeople]
  );

  const denyHand = useCallback(
    (identity: string) => {
      setRaisedHands((prev) => prev.filter((hand) => hand.identity !== identity));
      sendMessage({ type: "HAND_DENIED", identity });
      sendMessage({ type: "HAND_RESOLVED", identity });
      showDynamicToast(`Dismissed hand from ${identity}`);
    },
    [sendMessage, showDynamicToast]
  );

  const remotes = people.filter((p) => !p.isLocal);

  useEffect(() => {
    if (raisedHands.length > 0) setPanelOpen(true);
  }, [raisedHands.length]);

  return (
    <>
      {isManager && (
        <>
          <div className="important-meeting-dock">
            <button
              type="button"
              onClick={() => setPanelOpen((open) => !open)}
              className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-bold backdrop-blur-xl shadow-lg transition-all ${
                raisedHands.length > 0
                  ? "border-amber-400/60 bg-amber-500 text-black shadow-amber-500/30"
                  : "border-white/15 bg-[#0E1019]/90 text-slate-100 hover:border-amber-400/40"
              }`}
            >
              <span>{raisedHands.length > 0 ? `✋ ${raisedHands.length} Raised` : "Stage Queue"}</span>
            </button>
          </div>

          {panelOpen && (
            <div className="important-meeting-sidebar rounded-2xl border border-white/10 bg-[#0E1019]/95 backdrop-blur-2xl shadow-2xl">
              <div className="important-meeting-sidebar-header border-b border-white/10 pb-2.5">
                <span className="font-display text-sm font-bold text-amber-300">Stage & Queue</span>
                <button
                  type="button"
                  onClick={() => setPanelOpen(false)}
                  className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-semibold text-slate-300 hover:text-white"
                >
                  Close
                </button>
              </div>

              {raisedHands.length > 0 && (
                <div className="important-meeting-sidebar-section space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-amber-400">
                    ✋ Requests to Speak ({raisedHands.length})
                  </div>
                  {raisedHands.map((hand) => (
                    <div
                      key={hand.identity}
                      className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-2.5 flex items-center justify-between gap-2"
                    >
                      <span className="text-xs font-semibold text-white truncate">{hand.name}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={busyIdentity === `allow:${hand.identity}`}
                          onClick={() =>
                            void runAction(hand.identity, "allow", `Invited ${hand.name} to speak`)
                          }
                          className="rounded-lg bg-amber-400 hover:bg-amber-300 px-2.5 py-1 text-xs font-bold text-black disabled:opacity-50"
                        >
                          {busyIdentity === `allow:${hand.identity}` ? "…" : "Allow"}
                        </button>
                        <button
                          type="button"
                          onClick={() => denyHand(hand.identity)}
                          className="rounded-lg border border-white/15 bg-white/5 px-2 py-1 text-xs font-semibold text-slate-200 hover:text-rose-300"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="important-meeting-sidebar-section space-y-1.5">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Everyone ({remotes.length + 1})
                </div>
                {remotes.length === 0 && (
                  <p className="text-xs text-slate-500 py-2">No other participants yet.</p>
                )}
                {remotes.map((person) => {
                  const canManageTarget =
                    person.role !== "supreme_host" &&
                    (isSupremeHost || (isCoHostUser && person.role !== "cohost"));
                  const isSpeakerLike = person.role === "speaker" || person.role === "cohost";
                  return (
                    <div
                      key={person.identity}
                      className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.03] px-2.5 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-slate-200 truncate">{person.name}</div>
                        <div className="text-[11px] text-slate-400">{roleLabel(person.role)}</div>
                      </div>
                      {canManageTarget && (
                        <button
                          type="button"
                          disabled={
                            busyIdentity === `allow:${person.identity}` ||
                            busyIdentity === `demote:${person.identity}`
                          }
                          onClick={() =>
                            isSpeakerLike
                              ? void runAction(
                                  person.identity,
                                  "demote",
                                  `Moved ${person.name} to audience`
                                )
                              : void runAction(
                                  person.identity,
                                  "allow",
                                  `Invited ${person.name} to stage`
                                )
                          }
                          className={`rounded-lg px-2 py-1 text-[11px] font-semibold shrink-0 disabled:opacity-50 ${
                            isSpeakerLike
                              ? "border border-white/15 bg-white/5 text-slate-200 hover:border-rose-400/40"
                              : "bg-amber-400/90 text-black hover:bg-amber-300"
                          }`}
                        >
                          {isSpeakerLike ? "Demote" : "Invite"}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      {!isManager && !canPublish && (
        <div className="important-meeting-dock">
          <button
            type="button"
            onClick={toggleRaiseHand}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold shadow-lg transition-all ${
              handRaised
                ? "border border-amber-400/45 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30"
                : "btn-spaces"
            }`}
          >
            <span className={handRaised ? "motion-safe:animate-bounce" : ""}>✋</span>
            <span>{handRaised ? "Hand raised · Tap to lower" : "Raise hand to speak"}</span>
          </button>
        </div>
      )}
    </>
  );
}
