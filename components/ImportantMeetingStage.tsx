"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  Chat,
  ControlBar,
  LayoutContextProvider,
  ParticipantLoop,
  RoomAudioRenderer,
  VideoTrack,
  useCreateLayoutContext,
  useParticipantContext,
  useParticipants,
  useRoomContext,
} from "@dtelecom/components-react";
import { RoomEvent, Track } from "@dtelecom/livekit-client";
import { parseImportantMeta, type ImportantRole } from "../lib/important-meetings";
import { kickParticipant, muteParticipant, updateStageParticipant } from "../lib/moderation-client";
import { isAiAgent, isHostRole, isManagerRole } from "../lib/types";
import { IdentifiedChatEntry } from "./IdentifiedChatEntry";
import { usePersistentChat } from "./PersistentChat";

function subscribePublication(pub: { setSubscribed?: (v: boolean) => void; isSubscribed?: boolean }) {
  if (typeof pub?.setSubscribed !== "function") return;
  if (pub.isSubscribed) return;
  try {
    pub.setSubscribed(true);
  } catch {
    // Ignore subscribe races while the participant is connecting.
  }
}

function displayName(identity: string, name?: string) {
  return (name || identity).replace(" (You)", "").trim();
}

function initialsFor(label: string) {
  const clean = label.replace(" (Host)", "").replace(" (You)", "").trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  const letters = ((parts[0]?.[0] || "?") + (parts[1]?.[0] || "")).toUpperCase();
  return letters;
}

function avatarFor(label: string, metadata?: string) {
  const fromMeta = parseImportantMeta(metadata).avatar;
  if (fromMeta) return fromMeta;
  try {
    const clean = label.replace(" (Host)", "").replace(" (You)", "").trim();
    const db = JSON.parse(localStorage.getItem("dspaces_db") || "[]") as Array<{ name?: string; avatar?: string }>;
    const hit = db.find((u) => u.name === clean);
    return hit?.avatar || null;
  } catch {
    return null;
  }
}

function deriveRole(identity: string, metadata: string | undefined, canPublish: boolean, supremeHostId?: string): ImportantRole {
  const meta = parseImportantMeta(metadata);
  if (meta.role === "supreme_host" || (supremeHostId && identity === supremeHostId) || /\(Host\)\s*$/.test(identity)) {
    return "supreme_host";
  }
  if (meta.isCoHost || meta.role === "cohost") return "cohost";
  if (meta.role === "speaker" || canPublish) return "speaker";
  return "listener";
}

function roleBadgeInfo(role: ImportantRole): { label: string; cls: string } {
  if (role === "supreme_host") {
    return { label: "👑 Host", cls: "bg-amber-500/20 text-amber-300 border-amber-400/40" };
  }
  if (role === "cohost") {
    return { label: "🛡️ Co-Host", cls: "bg-violet-500/20 text-violet-300 border-violet-400/40" };
  }
  if (role === "speaker") {
    return { label: "🎤 Speaker", cls: "bg-cyan-500/20 text-cyan-300 border-cyan-400/40" };
  }
  return { label: "🎧 Listener", cls: "bg-white/10 text-slate-300 border-white/15" };
}

type StageActions = {
  isHost: boolean;
  roomId: string;
  serverUrl: string;
  token: string;
  showDynamicToast: (msg: string) => void;
};

const StageActionsContext = createContext<StageActions | null>(null);

function TileHostMenu({
  identity,
  name,
  role,
}: {
  identity: string;
  name: string;
  role: ImportantRole;
}) {
  const room = useRoomContext();
  const actions = useContext(StageActionsContext);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");

  if (!actions) return null;

  const local = room.localParticipant;
  const localMeta = parseImportantMeta(local.metadata);
  const isSupremeHost = actions.isHost || isHostRole(localMeta.role);
  const isCoHostUser = !isSupremeHost && (localMeta.isCoHost || isManagerRole(localMeta.role));
  const isLocal = identity === local.identity;
  if (isLocal) return null;
  if (role === "supreme_host") return null;
  if (!isSupremeHost && !isCoHostUser) return null;
  if (isCoHostUser && role === "cohost") return null;

  const isSpeakerLike = role === "speaker" || role === "cohost";

  const runAction = async (action: "allow" | "demote" | "make-cohost", successMsg: string) => {
    setBusy(action);
    try {
      await updateStageParticipant({
        room: actions.roomId,
        identity,
        token: actions.token,
        serverUrl: actions.serverUrl,
        action,
      });
      actions.showDynamicToast(successMsg);
      setOpen(false);
    } catch (error: unknown) {
      actions.showDynamicToast(error instanceof Error ? error.message : "Failed to update participant.");
    } finally {
      setBusy("");
    }
  };

  const runMute = async () => {
    setBusy("mute");
    try {
      const participant = room.getParticipantByIdentity(identity);
      const audio = participant?.getTrack(Track.Source.Microphone);
      await muteParticipant({
        room: actions.roomId,
        identity,
        token: actions.token,
        serverUrl: actions.serverUrl,
        trackSid: audio?.trackSid,
        type: "audio",
      });
      actions.showDynamicToast(`Muted ${name}`);
      setOpen(false);
    } catch (error: unknown) {
      actions.showDynamicToast(error instanceof Error ? error.message : "Failed to mute participant.");
    } finally {
      setBusy("");
    }
  };

  const runKick = async () => {
    setBusy("kick");
    try {
      await kickParticipant({
        room: actions.roomId,
        identity,
        token: actions.token,
        serverUrl: actions.serverUrl,
      });
      actions.showDynamicToast(`Removed ${name} from the room`);
      setOpen(false);
    } catch (error: unknown) {
      actions.showDynamicToast(error instanceof Error ? error.message : "Failed to remove participant.");
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="absolute top-2.5 right-2.5 z-20">
      <button
        type="button"
        className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/15 bg-black/70 text-white shadow-lg transition-colors hover:border-cyan-400/40 hover:bg-black/90"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-label={`Controls for ${name}`}
      >
        ⋮
      </button>
      {open && (
        <div className="absolute right-0 top-9 z-30 min-w-[168px] rounded-xl border border-white/10 bg-[#0E1019]/95 p-1.5 shadow-2xl backdrop-blur-xl">
          {!isSpeakerLike && (
            <button
              type="button"
              className="block w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-amber-300 hover:bg-white/[0.06]"
              disabled={busy === "allow"}
              onClick={() => void runAction("allow", `Invited ${name} to stage`)}
            >
              {busy === "allow" ? "Inviting…" : "Invite to Stage"}
            </button>
          )}
          {isSpeakerLike && (
            <button
              type="button"
              className="block w-full rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-200 hover:bg-white/[0.06]"
              disabled={busy === "demote"}
              onClick={() => void runAction("demote", `Moved ${name} to audience`)}
            >
              {busy === "demote" ? "Moving…" : "Move to Audience"}
            </button>
          )}
          {isSupremeHost && role !== "cohost" && (
            <button
              type="button"
              className="block w-full rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-200 hover:bg-white/[0.06]"
              disabled={busy === "make-cohost"}
              onClick={() => void runAction("make-cohost", `Made ${name} a co-host`)}
            >
              {busy === "make-cohost" ? "Updating…" : "Make Co-Host"}
            </button>
          )}
          {isSpeakerLike && (
            <button
              type="button"
              className="block w-full rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-200 hover:bg-white/[0.06]"
              disabled={busy === "mute"}
              onClick={() => void runMute()}
            >
              {busy === "mute" ? "Muting…" : "Mute mic"}
            </button>
          )}
          <button
            type="button"
            className="block w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-rose-400 hover:bg-rose-500/15"
            disabled={busy === "kick"}
            onClick={() => void runKick()}
          >
            {busy === "kick" ? "Removing…" : "Remove from room"}
          </button>
        </div>
      )}
    </div>
  );
}

function StageSpeakerTile({ supremeHostId }: { supremeHostId?: string }) {
  const participant = useParticipantContext();
  const [mediaTick, setMediaTick] = useState(0);
  const label = displayName(participant.identity, participant.name);
  const avatar = avatarFor(label, participant.metadata);
  const role = deriveRole(
    participant.identity,
    participant.metadata,
    participant.permissions?.canPublish === true,
    supremeHostId
  );
  const badge = roleBadgeInfo(role);

  useEffect(() => {
    const bump = () => setMediaTick((n) => n + 1);
    participant.on("trackMuted", bump);
    participant.on("trackUnmuted", bump);
    participant.on("trackSubscribed", bump);
    participant.on("trackPublished", bump);
    participant.on("isSpeakingChanged", bump);
    return () => {
      participant.off("trackMuted", bump);
      participant.off("trackUnmuted", bump);
      participant.off("trackSubscribed", bump);
      participant.off("trackPublished", bump);
      participant.off("isSpeakingChanged", bump);
    };
  }, [participant]);

  void mediaTick;
  const camera = participant.getTrack(Track.Source.Camera);
  const screen = participant.getTrack(Track.Source.ScreenShare);
  const mic = participant.getTrack(Track.Source.Microphone);
  const hasScreen = !!(screen?.track && !screen.isMuted);
  const hasCamera = !!(camera?.track && !camera.isMuted);
  const micMuted = !mic?.track || mic.isMuted;
  const videoSource = hasScreen ? Track.Source.ScreenShare : Track.Source.Camera;
  const showVideo = hasScreen || hasCamera;
  const speaking = participant.isSpeaking;

  return (
    <div
      data-important-tile={participant.identity}
      data-speaking={speaking ? "true" : "false"}
      className={`relative h-full min-h-[200px] w-full overflow-hidden rounded-2xl border bg-[#0E1019] transition-shadow duration-200 ${
        speaking
          ? "border-emerald-400 shadow-[0_0_0_1px_rgba(52,211,153,0.5),0_0_28px_rgba(52,211,153,0.22)]"
          : "border-white/10"
      }`}
    >
      {showVideo ? (
        <VideoTrack
          participant={participant}
          source={videoSource}
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0E1019]">
          <div className="relative flex items-center justify-center">
            {speaking && (
              <span className="absolute -inset-3 rounded-full border border-emerald-400/50 motion-safe:animate-ping" />
            )}
            {avatar && (String(avatar).startsWith("data:image") || String(avatar).startsWith("http")) ? (
              <img
                src={avatar}
                alt=""
                className="h-24 w-24 rounded-full border-2 border-amber-400/50 object-cover shadow-xl"
              />
            ) : (
              <div className="flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-br from-[#7c5cff] to-cyan-500 font-display text-3xl font-bold text-white shadow-xl">
                {initialsFor(label)}
              </div>
            )}
          </div>
        </div>
      )}

      <TileHostMenu identity={participant.identity} name={label} role={role} />

      <div className="absolute bottom-2.5 inset-x-2.5 z-10 flex items-center justify-between gap-2 rounded-xl bg-black/65 backdrop-blur-md border border-white/10 px-3 py-1.5 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-semibold text-white truncate">{label}</span>
          <span className={`rounded-md border px-1.5 py-0.5 text-[11px] font-semibold shrink-0 ${badge.cls}`}>
            {badge.label}
          </span>
        </div>
        <span className={micMuted ? "text-rose-400" : "text-emerald-400"} aria-label={micMuted ? "Muted" : "Unmuted"}>
          {micMuted ? "🔇" : "🎤"}
        </span>
      </div>
    </div>
  );
}

function AudienceListenerCard({ supremeHostId }: { supremeHostId?: string }) {
  const participant = useParticipantContext();
  const label = displayName(participant.identity, participant.name);
  const avatar = avatarFor(label, participant.metadata);
  const role = deriveRole(
    participant.identity,
    participant.metadata,
    participant.permissions?.canPublish === true,
    supremeHostId
  );

  return (
    <div
      data-important-tile={participant.identity}
      className="relative flex items-center gap-2.5 rounded-xl border border-white/[0.08] bg-[#0E1019]/90 px-3 py-2.5 pr-9 hover:border-white/15 transition-colors animate-enter"
    >
      {avatar && (String(avatar).startsWith("data:image") || String(avatar).startsWith("http")) ? (
        <img
          src={avatar}
          alt=""
          className="h-9 w-9 rounded-full object-cover border border-white/15 shrink-0"
        />
      ) : (
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-slate-700 to-slate-800 font-display text-xs font-bold text-slate-200 border border-white/10">
          {initialsFor(label)}
        </span>
      )}
      <div className="min-w-0">
        <p className="text-xs font-semibold text-slate-100 truncate">{label}</p>
        <p className="text-[11px] text-slate-400">Listening</p>
      </div>
      <TileHostMenu identity={participant.identity} name={label} role={role} />
    </div>
  );
}

export function ImportantMeetingStage({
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
  const participants = useParticipants().filter((p) => !isAiAgent(p));
  const layoutContext = useCreateLayoutContext({
    initialWidgetState: { showChat: false, unreadMessages: 0, unreadTranscriptions: 0 },
  });
  const [showChat, setShowChat] = useState(false);
  const chatContext = usePersistentChat(roomId, token);

  const subscribeAll = useCallback(() => {
    if (!room) return;
    room.participants.forEach((participant) => {
      participant.tracks.forEach((pub) => subscribePublication(pub));
    });
  }, [room]);

  useEffect(() => {
    if (!room) return;
    subscribeAll();
    const onPublished = (pub: { setSubscribed?: (v: boolean) => void }) => subscribePublication(pub);
    room.on(RoomEvent.TrackPublished, onPublished);
    room.on(RoomEvent.ParticipantConnected, subscribeAll);
    room.on(RoomEvent.Connected, subscribeAll);
    room.on(RoomEvent.TrackSubscribed, subscribeAll);
    return () => {
      room.off(RoomEvent.TrackPublished, onPublished);
      room.off(RoomEvent.ParticipantConnected, subscribeAll);
      room.off(RoomEvent.Connected, subscribeAll);
      room.off(RoomEvent.TrackSubscribed, subscribeAll);
    };
  }, [room, subscribeAll]);

  const supremeHostId =
    participants.find((p) => parseImportantMeta(p.metadata).role === "supreme_host")?.identity ||
    participants.find((p) => /\(Host\)\s*$/.test(p.identity))?.identity ||
    (isHost ? room.localParticipant.identity : undefined);

  const stageSpeakers = participants.filter((p) => {
    const r = deriveRole(p.identity, p.metadata, p.permissions?.canPublish === true, supremeHostId);
    return r !== "listener";
  });

  const audienceListeners = participants.filter((p) => {
    const r = deriveRole(p.identity, p.metadata, p.permissions?.canPublish === true, supremeHostId);
    return r === "listener";
  });

  return (
    <StageActionsContext.Provider value={{ isHost, roomId, serverUrl, token, showDynamicToast }}>
      <div className="lk-video-conference important-meeting-stage">
        <LayoutContextProvider
          value={layoutContext}
          onWidgetChange={(state) => setShowChat(!!state.showChat)}
        >
          <div className="lk-video-conference-inner">
            <div className="flex-1 min-h-0 overflow-y-auto px-4 pt-14 pb-4 space-y-5 custom-scrollbar">
              {/* STAGE ZONE */}
              <section aria-label="Speakers on stage" className="space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-400">
                    <span className="h-2 w-2 rounded-full bg-amber-400 shadow-[0_0_8px_#f59e0b]" />
                    On Stage ({stageSpeakers.length})
                  </span>
                  <span className="text-xs text-slate-400">
                    {audienceListeners.length} in audience
                  </span>
                </div>

                {stageSpeakers.length === 0 ? (
                  <div className="rounded-2xl border border-amber-500/20 bg-amber-500/[0.04] py-12 text-center text-sm text-slate-400">
                    Waiting for the host to take the stage…
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    <ParticipantLoop participants={stageSpeakers}>
                      <StageSpeakerTile supremeHostId={supremeHostId} />
                    </ParticipantLoop>
                  </div>
                )}
              </section>

              {/* AUDIENCE ZONE */}
              {audienceListeners.length > 0 && (
                <section aria-label="Audience listeners" className="space-y-2.5 pt-2 border-t border-white/[0.08]">
                  <h2 className="px-1 text-xs font-bold uppercase tracking-wider text-slate-400">
                    Audience · {audienceListeners.length} listening
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5">
                    <ParticipantLoop participants={audienceListeners}>
                      <AudienceListenerCard supremeHostId={supremeHostId} />
                    </ParticipantLoop>
                  </div>
                </section>
              )}
            </div>
            <ControlBar controls={{ chat: true }} isAdmin={isHost} />
          </div>
          <Chat chatContext={chatContext} style={{ display: showChat ? "flex" : "none" }}>
            <IdentifiedChatEntry />
          </Chat>
        </LayoutContextProvider>
        <RoomAudioRenderer />
      </div>
    </StageActionsContext.Provider>
  );
}
