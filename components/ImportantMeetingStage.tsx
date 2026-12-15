"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from "react";
import {
  Chat,
  ConnectionStateToast,
  ControlBar,
  LayoutContextProvider,
  ParticipantLoop,
  VideoTrack,
  useCreateLayoutContext,
  useParticipantContext,
  useParticipants,
  useRoomContext,
  useTracks,
} from "@dtelecom/components-react";
import { isTrackReference } from "@dtelecom/components-core";
import { RoomEvent, Track } from "@dtelecom/livekit-client";
import { parseImportantMeta, type ImportantRole } from "../lib/important-meetings";
import { kickParticipant, muteParticipant, updateStageParticipant } from "../lib/moderation-client";
import { isAiAgent, isHostRole, isManagerRole } from "../lib/types";
import { IdentifiedChatEntry } from "./IdentifiedChatEntry";
import { usePersistentChat } from "./PersistentChat";

const MOBILE_CHAT_SHELL =
  "max-md:absolute max-md:inset-x-0 max-md:bottom-[4.75rem] max-md:z-50 max-md:flex max-md:h-[75dvh] max-md:max-h-[calc(100%-5.25rem)] max-md:w-full max-md:max-w-full max-md:flex-col max-md:overflow-hidden max-md:rounded-t-2xl max-md:border max-md:border-white/10 max-md:bg-[#0b1220] max-md:shadow-2xl md:relative md:contents";

const SCREEN_SHARE_EVENTS = [
  RoomEvent.ParticipantConnected,
  RoomEvent.ParticipantDisconnected,
  RoomEvent.TrackPublished,
  RoomEvent.TrackUnpublished,
  RoomEvent.TrackSubscribed,
  RoomEvent.TrackUnsubscribed,
  RoomEvent.TrackMuted,
  RoomEvent.TrackUnmuted,
  RoomEvent.LocalTrackPublished,
  RoomEvent.LocalTrackUnpublished,
  RoomEvent.ParticipantPermissionsChanged,
];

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

function deriveRole(
  identity: string,
  metadata: string | undefined,
  canPublish: boolean,
  supremeHostId?: string
): ImportantRole {
  const meta = parseImportantMeta(metadata);
  if (
    meta.role === "supreme_host" ||
    (supremeHostId && identity === supremeHostId) ||
    /\(Host\)\s*$/.test(identity)
  ) {
    return "supreme_host";
  }
  if (meta.isCoHost || meta.role === "cohost") return "cohost";
  if (meta.role === "speaker" || canPublish) return "speaker";
  return "listener";
}

function roleBadgeInfo(role: ImportantRole): { label: string; shortLabel: string; cls: string } {
  if (role === "supreme_host") {
    return {
      label: "👑 Host",
      shortLabel: "👑",
      cls: "bg-amber-500/20 text-amber-300 border-amber-400/40",
    };
  }
  if (role === "cohost") {
    return {
      label: "🛡️ Co-Host",
      shortLabel: "🛡️",
      cls: "bg-violet-500/20 text-violet-300 border-violet-400/40",
    };
  }
  if (role === "speaker") {
    return {
      label: "🎤 Speaker",
      shortLabel: "🎤",
      cls: "bg-cyan-500/20 text-cyan-300 border-cyan-400/40",
    };
  }
  return {
    label: "🎧 Listener",
    shortLabel: "🎧",
    cls: "bg-white/10 text-slate-300 border-white/15",
  };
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
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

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
    <div ref={menuRef} className="absolute top-2 right-2 z-30">
      <button
        type="button"
        className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-xl border border-white/15 bg-black/75 text-white shadow-lg transition-colors hover:border-cyan-400/40 hover:bg-black/95"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-label={`Controls for ${name}`}
        aria-expanded={open}
      >
        ⋮
      </button>
      {open && (
        <div className="absolute right-0 top-9 z-40 min-w-[168px] rounded-xl border border-white/15 bg-[#0E1019]/98 p-1.5 shadow-2xl backdrop-blur-xl">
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

function StageSpeakerTile({
  supremeHostId,
  solo,
}: {
  supremeHostId?: string;
  solo?: boolean;
}) {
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
    const events = [
      "trackMuted",
      "trackUnmuted",
      "trackSubscribed",
      "trackUnsubscribed",
      "trackPublished",
      "trackUnpublished",
      "localTrackPublished",
      "localTrackUnpublished",
      "isSpeakingChanged",
      "participantMetadataChanged",
      "participantPermissionsChanged",
    ] as const;
    for (const ev of events) {
      participant.on(ev as any, bump);
    }
    return () => {
      for (const ev of events) {
        participant.off(ev as any, bump);
      }
    };
  }, [participant]);

  void mediaTick;
  const camera = participant.getTrack(Track.Source.Camera);
  const screen = participant.getTrack(Track.Source.ScreenShare);
  const mic = participant.getTrack(Track.Source.Microphone);
  const isPresenting = !!(screen?.track && !screen.isMuted);
  const hasCamera = !!(camera?.track && !camera.isMuted);
  const micMuted = !mic?.track || mic.isMuted;
  const speaking = participant.isSpeaking;

  return (
    <div
      data-important-tile={participant.identity}
      data-speaking={speaking ? "true" : "false"}
      className={`relative w-full overflow-visible rounded-2xl border bg-[#0E1019] transition-shadow duration-200 ${
        solo ? "min-h-[220px] sm:min-h-[300px] aspect-video" : "min-h-[152px] sm:min-h-[196px] aspect-[16/11]"
      } ${
        speaking
          ? "border-emerald-400 shadow-[0_0_0_1px_rgba(52,211,153,0.5),0_0_28px_rgba(52,211,153,0.22)]"
          : "border-white/10"
      }`}
    >
      {/* Clipped inner media surface so host popover menu can extend freely above */}
      <div className="absolute inset-0 overflow-hidden rounded-2xl">
        {hasCamera ? (
          <VideoTrack
            participant={participant}
            source={Track.Source.Camera}
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center bg-[#0E1019]">
            <div className="relative flex items-center justify-center">
              {speaking && (
                <span className="absolute -inset-2.5 sm:-inset-3 rounded-full border border-emerald-400/50 motion-safe:animate-ping" />
              )}
              {avatar && (String(avatar).startsWith("data:image") || String(avatar).startsWith("http")) ? (
                <img
                  src={avatar}
                  alt=""
                  className="h-14 w-14 sm:h-20 sm:w-20 rounded-full border-2 border-amber-400/50 object-cover shadow-xl"
                />
              ) : (
                <div className="flex h-14 w-14 sm:h-20 sm:w-20 items-center justify-center rounded-full bg-gradient-to-br from-[#7c5cff] to-cyan-500 font-display text-xl sm:text-3xl font-bold text-white shadow-xl">
                  {initialsFor(label)}
                </div>
              )}
            </div>
          </div>
        )}

        {isPresenting && (
          <span className="absolute top-2 left-2 z-10 inline-flex items-center gap-1 rounded-full border border-cyan-400/45 bg-black/75 px-2 py-0.5 text-[10px] font-bold text-cyan-300 backdrop-blur-md">
            <span aria-hidden="true">🖥️</span>
            <span>Presenting</span>
          </span>
        )}

        <div className="absolute bottom-2 inset-x-2 z-10 flex items-center justify-between gap-1.5 rounded-xl bg-black/68 backdrop-blur-md border border-white/10 px-2.5 py-1 text-xs">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-semibold text-white truncate text-[11px] sm:text-xs">{label}</span>
            <span
              className={`rounded-md border px-1.5 py-0.5 text-[10px] sm:text-[11px] font-semibold shrink-0 ${badge.cls}`}
            >
              <span className="hidden sm:inline">{badge.label}</span>
              <span className="sm:hidden">{badge.shortLabel}</span>
            </span>
          </div>
          <span
            className={`shrink-0 ${micMuted ? "text-rose-400" : "text-emerald-400"}`}
            aria-label={micMuted ? "Muted" : "Unmuted"}
          >
            {micMuted ? "🔇" : "🎤"}
          </span>
        </div>
      </div>

      <TileHostMenu identity={participant.identity} name={label} role={role} />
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
      className="relative flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[#0E1019]/90 px-2.5 py-2 pr-9 hover:border-white/15 transition-colors animate-enter"
    >
      {avatar && (String(avatar).startsWith("data:image") || String(avatar).startsWith("http")) ? (
        <img
          src={avatar}
          alt=""
          className="h-8 w-8 sm:h-9 sm:w-9 rounded-full object-cover border border-white/15 shrink-0"
        />
      ) : (
        <span className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-slate-700 to-slate-800 font-display text-xs font-bold text-slate-200 border border-white/10">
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
  onChatOpenChange,
  chatControlRef,
}: {
  isHost: boolean;
  roomId: string;
  serverUrl: string;
  token: string;
  showDynamicToast: (msg: string) => void;
  onChatOpenChange?: (open: boolean) => void;
  chatControlRef?: MutableRefObject<{ openChat: () => void; closeChat: () => void } | null>;
}) {
  const room = useRoomContext();
  const participants = useParticipants().filter((p) => !isAiAgent(p));
  const layoutContext = useCreateLayoutContext({
    initialWidgetState: { showChat: false, unreadMessages: 0, unreadTranscriptions: 0 },
  });
  const [showChat, setShowChat] = useState(false);
  const prevShowChatRef = useRef(false);
  const onChatOpenChangeRef = useRef(onChatOpenChange);
  onChatOpenChangeRef.current = onChatOpenChange;
  const [stageVersion, setStageVersion] = useState(0);
  const [presentationCollapsed, setPresentationCollapsed] = useState(false);
  const lastScreenSidRef = useRef<string | null>(null);
  const chatContext = usePersistentChat(roomId, token);

  useEffect(() => {
    if (!chatControlRef) return;
    chatControlRef.current = {
      openChat: () => {
        layoutContext.widget.dispatch?.({ msg: "show_chat" });
      },
      closeChat: () => {
        layoutContext.widget.dispatch?.({ msg: "hide_chat" });
      },
    };
    return () => {
      chatControlRef.current = null;
    };
  }, [chatControlRef, layoutContext.widget]);

  const rawScreenTracks = useTracks(
    [{ source: Track.Source.ScreenShare, withPlaceholder: false }],
    { updateOnlyOn: SCREEN_SHARE_EVENTS }
  );
  const screenShareTracks = useMemo(
    () =>
      rawScreenTracks
        .filter(isTrackReference)
        .filter((t) => !isAiAgent(t.participant) && t.publication.source === Track.Source.ScreenShare),
    [rawScreenTracks]
  );

  const primaryScreen = screenShareTracks[0];
  const primaryScreenKey = primaryScreen
    ? `${primaryScreen.participant.identity}:${primaryScreen.publication.trackSid}`
    : null;

  useEffect(() => {
    if (primaryScreenKey && primaryScreenKey !== lastScreenSidRef.current) {
      lastScreenSidRef.current = primaryScreenKey;
      setPresentationCollapsed(false);
    } else if (!primaryScreenKey) {
      lastScreenSidRef.current = null;
      setPresentationCollapsed(false);
    }
  }, [primaryScreenKey]);

  const subscribeAll = useCallback(() => {
    if (!room) return;
    room.participants.forEach((participant) => {
      participant.tracks.forEach((pub) => subscribePublication(pub));
    });
  }, [room]);

  useEffect(() => {
    if (!room) return;
    subscribeAll();
    const bump = () => setStageVersion((n) => n + 1);
    const onPublished = (pub: { setSubscribed?: (v: boolean) => void }) => {
      subscribePublication(pub);
      bump();
    };
    room.on(RoomEvent.TrackPublished, onPublished);
    room.on(RoomEvent.ParticipantConnected, subscribeAll);
    room.on(RoomEvent.Connected, subscribeAll);
    room.on(RoomEvent.TrackSubscribed, subscribeAll);
    room.on(RoomEvent.ParticipantPermissionsChanged, bump);
    room.on(RoomEvent.ParticipantMetadataChanged, bump);
    return () => {
      room.off(RoomEvent.TrackPublished, onPublished);
      room.off(RoomEvent.ParticipantConnected, subscribeAll);
      room.off(RoomEvent.Connected, subscribeAll);
      room.off(RoomEvent.TrackSubscribed, subscribeAll);
      room.off(RoomEvent.ParticipantPermissionsChanged, bump);
      room.off(RoomEvent.ParticipantMetadataChanged, bump);
    };
  }, [room, subscribeAll]);

  void stageVersion;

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

  const presenterName = primaryScreen
    ? displayName(primaryScreen.participant.identity, primaryScreen.participant.name)
    : "";

  return (
    <StageActionsContext.Provider value={{ isHost, roomId, serverUrl, token, showDynamicToast }}>
      <div className="lk-video-conference important-meeting-stage">
        <LayoutContextProvider
          value={layoutContext}
          onWidgetChange={(state) => {
            const nextOpen = !!state.showChat;
            setShowChat(nextOpen);
            if (nextOpen !== prevShowChatRef.current) {
              prevShowChatRef.current = nextOpen;
              onChatOpenChangeRef.current?.(nextOpen);
            }
          }}
        >
          <div className="lk-video-conference-inner">
            <div className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-4 pt-14 pb-6 space-y-5 custom-scrollbar">
              {/* FOCUSED SCREEN SHARE STAGE (auto-pinned when Host/Co-Host/Speaker shares screen) */}
              {primaryScreen && (
                <section aria-label="Shared screen presentation" className="space-y-2">
                  <div className="flex items-center justify-between gap-2 px-1">
                    <span className="inline-flex items-center gap-2 text-xs font-bold text-cyan-300 min-w-0">
                      <span className="h-2 w-2 rounded-full bg-cyan-400 shadow-[0_0_8px_#22d3ee] shrink-0" />
                      <span className="truncate">🖥️ {presenterName} is presenting</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setPresentationCollapsed((c) => !c)}
                      className="rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:border-cyan-400/40 shrink-0"
                    >
                      {presentationCollapsed ? "Expand screen" : "Minimize"}
                    </button>
                  </div>

                  {!presentationCollapsed && (
                    <div
                      data-important-screenshare="true"
                      className="relative w-full h-[42dvh] sm:h-[52dvh] min-h-[210px] max-h-[580px] overflow-hidden rounded-2xl border border-cyan-400/35 bg-[#05060f] shadow-2xl"
                    >
                      <VideoTrack
                        participant={primaryScreen.participant}
                        source={Track.Source.ScreenShare}
                        className="absolute inset-0 h-full w-full object-contain bg-[#05060f]"
                      />
                    </div>
                  )}
                </section>
              )}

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
                  <div
                    className={
                      stageSpeakers.length === 1 && !primaryScreen
                        ? "grid grid-cols-1 max-w-3xl mx-auto gap-3"
                        : "grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-3.5"
                    }
                  >
                    <ParticipantLoop participants={stageSpeakers}>
                      <StageSpeakerTile
                        supremeHostId={supremeHostId}
                        solo={stageSpeakers.length === 1 && !primaryScreen}
                      />
                    </ParticipantLoop>
                  </div>
                )}
              </section>

              {/* AUDIENCE ZONE */}
              {audienceListeners.length > 0 && (
                <section
                  aria-label="Audience listeners"
                  className="space-y-2.5 pt-2 border-t border-white/[0.08]"
                >
                  <h2 className="px-1 text-xs font-bold uppercase tracking-wider text-slate-400">
                    Audience · {audienceListeners.length} listening
                  </h2>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2 sm:gap-2.5">
                    <ParticipantLoop participants={audienceListeners}>
                      <AudienceListenerCard supremeHostId={supremeHostId} />
                    </ParticipantLoop>
                  </div>
                </section>
              )}
            </div>
            <ControlBar controls={{ chat: true }} isAdmin={isHost} />
          </div>
          <div className={showChat ? MOBILE_CHAT_SHELL : "hidden md:contents"}>
            {showChat && (
              <div className="md:hidden flex-none flex items-center justify-between px-4 py-2.5 border-b border-white/10 bg-[#0E1019]">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-200">
                  💬 Spaces Chat
                </span>
                <button
                  type="button"
                  onClick={() => layoutContext.widget.dispatch?.({ msg: "hide_chat" })}
                  aria-label="Close chat"
                  className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-semibold text-slate-300 hover:text-white"
                >
                  Close ✕
                </button>
              </div>
            )}
            <Chat chatContext={chatContext} style={{ display: showChat ? "flex" : "none" }}>
              <IdentifiedChatEntry />
            </Chat>
          </div>
        </LayoutContextProvider>
        <ConnectionStateToast />
      </div>
    </StageActionsContext.Provider>
  );
}
