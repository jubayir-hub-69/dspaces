"use client";

import Link from "next/link";
import { Suspense, useEffect, useState, useRef, useCallback, useMemo, memo, type CSSProperties } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import {
  LiveKitRoom,
  RoomAudioRenderer,
  useRoomContext,
  useLocalParticipantPermissions,
} from "@dtelecom/components-react";
import "@dtelecom/components-styles";
import "./room-layout.css";
import { BilingualSummary } from "../../components/BilingualSummary";
import { ImportantMeetingControls } from "../../components/ImportantMeetingControls";
import { ImportantMeetingStage } from "../../components/ImportantMeetingStage";
import { HostModeration } from "../../components/HostModeration";
import { ParticipantAvatarSync, TranscriptListener } from "../../components/RoomAgents";
import { PreJoinLobby, type LobbyJoinChoices } from "../../components/PreJoinLobby";
import {
  REACTION_EMOJIS,
  RoomLiveBridge,
  type LivePersonSummary,
} from "../../components/RoomLiveEnhancements";
import { useToast } from "../../components/ToastProvider";
import { upsertMeetingHistory } from "../../lib/meeting-history";
import { getDb, isImageAvatar, saveDb } from "../../lib/account";
import { BrowserDtelecomSttClient } from "../../lib/dtelecom-stt-client";
import {
  appendGroupedTranscript,
  formatGroupedTranscript,
  isHostRole,
  type TranscriptSegment,
} from "../../lib/types";

interface ChatMessage {
  sender: "user" | "ai";
  text: string;
}

type RoomHelpersHandle = {
  collectAudioTracks: () => MediaStreamTrack[];
  broadcastTranscript: (segment: TranscriptSegment) => void;
  getActiveSpeakerName: () => string;
};

const LIVEKIT_ROOM_STYLE: CSSProperties = {
  height: "100%",
  width: "100%",
  backgroundColor: "transparent",
  minHeight: 0,
  overflow: "hidden",
};

const AI_QUICK_PROMPTS = [
  "What were the key decisions?",
  "List action items & owners",
  "Translate key points to Bengali",
];

function formatClock(totalSecs: number): string {
  const hrs = Math.floor(totalSecs / 3600);
  const mins = Math.floor((totalSecs % 3600) / 60);
  const secs = totalSecs % 60;
  const mm = String(mins).padStart(2, "0");
  const ss = String(secs).padStart(2, "0");
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
}

const MeetingTracker = memo(function MeetingTracker({
  setMaxParticipants,
}: {
  setMaxParticipants: (n: any) => void;
}) {
  const room = useRoomContext();
  useEffect(() => {
    if (!room) return;
    const updateCount = () => {
      setMaxParticipants((prev: number) => Math.max(prev, room.participants.size + 1));
    };
    room.on("participantConnected", updateCount);
    room.on("participantDisconnected", updateCount);
    updateCount();
    return () => {
      room.off("participantConnected", updateCount);
      room.off("participantDisconnected", updateCount);
    };
  }, [room, setMaxParticipants]);
  return null;
});

const SCREEN_SHARE_UNSUPPORTED_MOBILE_MSG =
  "Screen sharing is not supported on this mobile browser";
const SCREEN_SHARE_UNSUPPORTED_DESKTOP_MSG =
  "Screen sharing is not supported on this browser";

const isMobileUserAgent = () => {
  if (typeof navigator === "undefined") return false;
  return /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
};

const isScreenShareSupported = () => {
  if (typeof navigator === "undefined") return false;
  const mediaDevices = navigator.mediaDevices as MediaDevices | undefined;
  return !!mediaDevices && typeof mediaDevices.getDisplayMedia === "function";
};

const ScreenShareGuard = memo(function ScreenShareGuard({
  showDynamicToast,
}: {
  showDynamicToast: (msg: string) => void;
}) {
  const room = useRoomContext();
  const toastRef = useRef(showDynamicToast);
  toastRef.current = showDynamicToast;
  const permissions = useLocalParticipantPermissions();
  const canPublish = permissions?.canPublish === true;

  useEffect(() => {
    let lastToastAt = 0;
    const notify = (msg: string) => {
      const now = Date.now();
      if (now - lastToastAt < 800) return;
      lastToastAt = now;
      toastRef.current(msg);
    };
    const notifyUnsupported = () => {
      notify(
        isMobileUserAgent()
          ? SCREEN_SHARE_UNSUPPORTED_MOBILE_MSG
          : SCREEN_SHARE_UNSUPPORTED_DESKTOP_MSG
      );
    };

    const interceptShareClick = (event: Event) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest) return;
      if (!target.closest("[data-lk-source='screen_share']")) return;
      if (isScreenShareSupported()) return;

      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      notifyUnsupported();
    };

    document.addEventListener("click", interceptShareClick, true);

    const mediaDevices = typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;
    const originalGetDisplayMedia = mediaDevices?.getDisplayMedia;
    if (
      mediaDevices &&
      originalGetDisplayMedia &&
      !(mediaDevices as MediaDevices & { __dspacesShareWrapped?: boolean }).__dspacesShareWrapped
    ) {
      const wrappedGetDisplayMedia = (async (constraints?: DisplayMediaStreamOptions) => {
        try {
          return await originalGetDisplayMedia.call(mediaDevices, constraints);
        } catch (err: unknown) {
          const name = (err as { name?: string })?.name || "";
          const message = (err as { message?: string })?.message || "";
          // Some browsers (Safari/Firefox/mobile) reject audio:true on screen capture — retry video-only
          if (
            constraints &&
            constraints.audio &&
            (name === "NotSupportedError" || name === "OverconstrainedError" || name === "TypeError")
          ) {
            try {
              return await originalGetDisplayMedia.call(mediaDevices, {
                video: constraints.video ?? true,
                audio: false,
              });
            } catch (retryErr: unknown) {
              const retryName = (retryErr as { name?: string })?.name || "";
              if (retryName === "NotSupportedError" || retryName === "TypeError") {
                notifyUnsupported();
              } else if (retryName === "NotAllowedError" || retryName === "PermissionDeniedError") {
                notify("Screen sharing permission was denied or cancelled.");
              }
              throw retryErr;
            }
          }
          if (name === "NotSupportedError" || name === "TypeError") {
            notifyUnsupported();
          } else if (
            name === "NotAllowedError" ||
            name === "PermissionDeniedError" ||
            /denied|cancel/i.test(message)
          ) {
            notify("Screen sharing permission was denied or cancelled.");
          }
          throw err;
        }
      }) as typeof mediaDevices.getDisplayMedia;
      (mediaDevices as MediaDevices & { __dspacesShareWrapped?: boolean }).__dspacesShareWrapped =
        true;
      mediaDevices.getDisplayMedia = wrappedGetDisplayMedia;
    }

    const updateFallbackButtonState = (btn: HTMLButtonElement) => {
      const active = room?.localParticipant?.isScreenShareEnabled === true;
      btn.setAttribute("aria-pressed", active ? "true" : "false");
      btn.setAttribute("data-lk-enabled", active ? "true" : "false");
      btn.setAttribute("aria-label", active ? "Stop screen share" : "Share Screen");
      const label = btn.querySelector(".dspaces-screenshare-label");
      if (label) {
        label.textContent = active ? "Stop screen share" : "Share Screen";
      }
    };

    const syncFallbackButton = () => {
      const bar = document.querySelector(".lk-control-bar");
      if (!bar) return;

      const nativeBtn = bar.querySelector("[data-lk-source='screen_share']");
      const existingFallback = bar.querySelector(
        "[data-dspaces-screenshare-fallback]"
      ) as HTMLButtonElement | null;

      if (!canPublish || nativeBtn) {
        existingFallback?.remove();
        return;
      }

      if (existingFallback) {
        updateFallbackButtonState(existingFallback);
        return;
      }

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "lk-button";
      btn.setAttribute("data-dspaces-screenshare-fallback", "true");
      btn.setAttribute("aria-label", "Share Screen");

      const svgNS = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(svgNS, "svg");
      svg.setAttribute("width", "20");
      svg.setAttribute("height", "16");
      svg.setAttribute("viewBox", "0 0 20 16");
      svg.setAttribute("fill", "none");
      svg.setAttribute("aria-hidden", "true");

      const p1 = document.createElementNS(svgNS, "path");
      p1.setAttribute("fill", "currentColor");
      p1.setAttribute("fill-rule", "evenodd");
      p1.setAttribute("clip-rule", "evenodd");
      p1.setAttribute(
        "d",
        "M0 2.75A2.75 2.75 0 0 1 2.75 0h14.5A2.75 2.75 0 0 1 20 2.75v10.5A2.75 2.75 0 0 1 17.25 16H2.75A2.75 2.75 0 0 1 0 13.25zM2.75 1.5c-.69 0-1.25.56-1.25 1.25v10.5c0 .69.56 1.25 1.25 1.25h14.5c.69 0 1.25-.56 1.25-1.25V2.75c0-.69-.56-1.25-1.25-1.25z"
      );

      const p2 = document.createElementNS(svgNS, "path");
      p2.setAttribute("fill", "currentColor");
      p2.setAttribute("fill-rule", "evenodd");
      p2.setAttribute("clip-rule", "evenodd");
      p2.setAttribute(
        "d",
        "M9.47 4.22a.75.75 0 0 1 1.06 0l2.25 2.25a.75.75 0 0 1-1.06 1.06l-.97-.97v4.69a.75.75 0 0 1-1.5 0V6.56l-.97.97a.75.75 0 0 1-1.06-1.06z"
      );

      svg.appendChild(p1);
      svg.appendChild(p2);

      const span = document.createElement("span");
      span.className = "dspaces-screenshare-label";
      span.textContent = "Share Screen";

      btn.appendChild(svg);
      btn.appendChild(span);
      updateFallbackButtonState(btn);

      btn.addEventListener("click", async (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!isScreenShareSupported()) {
          notifyUnsupported();
          return;
        }
        if (!room?.localParticipant) return;
        const next = !room.localParticipant.isScreenShareEnabled;
        btn.disabled = true;
        try {
          await room.localParticipant.setScreenShareEnabled(next, { audio: false });
          updateFallbackButtonState(btn);
        } catch (err: unknown) {
          const name = (err as { name?: string })?.name || "";
          if (name === "NotSupportedError" || name === "DeviceUnsupportedError" || name === "TypeError") {
            notifyUnsupported();
          } else {
            notify("Screen sharing permission was denied or cancelled.");
          }
        } finally {
          btn.disabled = false;
          updateFallbackButtonState(btn);
        }
      });

      const insertBefore =
        bar.querySelector(".lk-chat-toggle") || bar.querySelector(".lk-disconnect-button");
      if (insertBefore) bar.insertBefore(btn, insertBefore);
      else bar.appendChild(btn);
    };

    const syncActiveState = () => {
      const btn = document.querySelector(
        "[data-dspaces-screenshare-fallback]"
      ) as HTMLButtonElement | null;
      if (btn) updateFallbackButtonState(btn);
    };

    let observer: MutationObserver | null = null;
    let debounceId: ReturnType<typeof setTimeout> | null = null;

    if (canPublish) {
      syncFallbackButton();
      observer = new MutationObserver(() => {
        if (debounceId != null) return;
        debounceId = setTimeout(() => {
          debounceId = null;
          syncFallbackButton();
        }, 250);
      });
      observer.observe(document.body, { childList: true, subtree: true });
      room?.on("localTrackPublished", syncActiveState);
      room?.on("localTrackUnpublished", syncActiveState);
    } else {
      document.querySelector("[data-dspaces-screenshare-fallback]")?.remove();
    }

    return () => {
      document.removeEventListener("click", interceptShareClick, true);
      observer?.disconnect();
      if (debounceId != null) clearTimeout(debounceId);
      room?.off("localTrackPublished", syncActiveState);
      room?.off("localTrackUnpublished", syncActiveState);
      document.querySelector("[data-dspaces-screenshare-fallback]")?.remove();
      if (mediaDevices && originalGetDisplayMedia) {
        mediaDevices.getDisplayMedia = originalGetDisplayMedia;
        delete (mediaDevices as MediaDevices & { __dspacesShareWrapped?: boolean })
          .__dspacesShareWrapped;
      }
    };
  }, [canPublish, room]);

  return null;
});

const KickedListener = memo(function KickedListener({
  showDynamicToast,
}: {
  showDynamicToast: (msg: string) => void;
}) {
  const room = useRoomContext();
  const toastRef = useRef(showDynamicToast);
  toastRef.current = showDynamicToast;

  useEffect(() => {
    if (!room) return;
    const onDisconnected = (reason?: unknown) => {
      const code = typeof reason === "number" ? reason : undefined;
      if (code === 4) {
        toastRef.current("The host removed you from the room.");
      }
    };
    room.on("disconnected", onDisconnected);
    return () => {
      room.off("disconnected", onDisconnected);
    };
  }, [room]);

  return null;
});

type RoomCallStageProps = {
  livekitToken: string;
  roomAuthToken: string;
  serverUrl: string;
  fallbackUrls: string[];
  micEnabled: boolean;
  camEnabled: boolean;
  audioDeviceId?: string;
  videoDeviceId?: string;
  onConnected: () => void;
  onDisconnected: () => void;
  showDynamicToast: (msg: string) => void;
  setMaxParticipants: (n: any) => void;
  isImportant?: boolean;
  isHost?: boolean;
  isAdmin?: boolean;
  canPublishOnJoin?: boolean;
  roomId?: string;
  avatars?: Record<string, string>;
  onTranscript?: (segment: TranscriptSegment, fullText: string) => void;
  onPeopleChange: (people: LivePersonSummary[]) => void;
  onSendReactionRef: React.MutableRefObject<((emoji: string) => void) | null>;
  onModerationRef: React.MutableRefObject<{
    mute: (identity: string) => Promise<void>;
    kick: (identity: string) => Promise<void>;
  } | null>;
  onRoomHelpersRef: React.MutableRefObject<RoomHelpersHandle | null>;
  onChatOpenChange: (open: boolean) => void;
  chatControlRef: React.MutableRefObject<{ openChat: () => void; closeChat: () => void } | null>;
};

const RoomCallStage = memo(function RoomCallStage({
  livekitToken,
  roomAuthToken,
  serverUrl,
  fallbackUrls,
  micEnabled,
  camEnabled,
  audioDeviceId,
  videoDeviceId,
  onConnected,
  onDisconnected,
  showDynamicToast,
  setMaxParticipants,
  isImportant = false,
  isHost = false,
  isAdmin = false,
  canPublishOnJoin,
  roomId = "",
  avatars = {},
  onTranscript,
  onPeopleChange,
  onSendReactionRef,
  onModerationRef,
  onRoomHelpersRef,
  onChatOpenChange,
  chatControlRef,
}: RoomCallStageProps) {
  const publishOnJoin = canPublishOnJoin ?? (!isImportant || isHost);
  const audioOption = publishOnJoin
    ? micEnabled
      ? audioDeviceId
        ? { deviceId: audioDeviceId }
        : true
      : false
    : false;
  const videoOption = publishOnJoin
    ? camEnabled
      ? videoDeviceId
        ? { deviceId: videoDeviceId }
        : true
      : false
    : false;

  const connectOptions = useMemo(() => {
    const opts: Record<string, unknown> = { autoSubscribe: true };
    if (fallbackUrls.length > 0) {
      opts.fallbackUrls = fallbackUrls;
    }
    return opts;
  }, [fallbackUrls]);

  const handleMediaDeviceFailure = useCallback(
    (failure?: unknown) => {
      const code = String(failure || "");
      if (/PermissionDenied/i.test(code)) {
        showDynamicToast("Camera or microphone permission was denied in your browser.");
      } else if (/NotFound/i.test(code)) {
        showDynamicToast("No camera or microphone device was detected.");
      } else if (/DeviceInUse/i.test(code)) {
        showDynamicToast("Camera or microphone is already in use by another app.");
      }
    },
    [showDynamicToast]
  );

  return (
    <div className="flex-1 w-full h-full min-h-0 relative z-10 bg-transparent overflow-hidden flex flex-col">
      <LiveKitRoom
        video={videoOption}
        audio={audioOption}
        token={livekitToken}
        serverUrl={serverUrl}
        connectOptions={connectOptions as any}
        data-lk-theme="default"
        className="lk-room-container h-full w-full min-h-0 overflow-hidden flex flex-col flex-1"
        style={LIVEKIT_ROOM_STYLE}
        onConnected={onConnected}
        onDisconnected={onDisconnected}
        onMediaDeviceFailure={handleMediaDeviceFailure}
      >
        <MeetingTracker setMaxParticipants={setMaxParticipants} />
        <RoomLiveBridge
          roomId={roomId}
          serverUrl={serverUrl}
          token={roomAuthToken}
          isAdmin={isAdmin}
          isImportant={isImportant}
          onPeopleChange={onPeopleChange}
          onSendReactionRef={onSendReactionRef}
          onModerationRef={onModerationRef}
          onRoomHelpersRef={onRoomHelpersRef}
          showDynamicToast={showDynamicToast}
        />
        {isImportant ? (
          <ImportantMeetingStage
            isHost={isHost}
            roomId={roomId}
            serverUrl={serverUrl}
            token={roomAuthToken}
            showDynamicToast={showDynamicToast}
            onChatOpenChange={onChatOpenChange}
            chatControlRef={chatControlRef}
          />
        ) : (
          <HostModeration
            token={roomAuthToken}
            roomId={roomId}
            serverUrl={serverUrl}
            isAdmin={isAdmin}
            showDynamicToast={showDynamicToast}
            onChatOpenChange={onChatOpenChange}
            chatControlRef={chatControlRef}
          />
        )}
        <RoomAudioRenderer />
        <ScreenShareGuard showDynamicToast={showDynamicToast} />
        <KickedListener showDynamicToast={showDynamicToast} />
        <ParticipantAvatarSync fallbackAvatars={avatars} />
        {onTranscript && <TranscriptListener onSegment={onTranscript} roomId={roomId} />}
        {isImportant && (
          <ImportantMeetingControls
            isHost={isHost}
            roomId={roomId}
            serverUrl={serverUrl}
            token={roomAuthToken}
            showDynamicToast={showDynamicToast}
          />
        )}
      </LiveKitRoom>
    </div>
  );
});

function parseTranscriptBlocks(raw: string): Array<{ speaker: string; text: string }> {
  if (!raw.trim()) return [];
  const lines = raw.split(/\n+/).filter(Boolean);
  const blocks: Array<{ speaker: string; text: string }> = [];
  for (const line of lines) {
    const match = line.match(/^\[?([^:\]\n]{1,36})\]?:\s*(.+)$/);
    if (match) {
      blocks.push({ speaker: match[1].trim(), text: match[2].trim() });
    } else if (blocks.length > 0) {
      blocks[blocks.length - 1].text += `\n${line}`;
    } else {
      blocks.push({ speaker: "Room", text: line });
    }
  }
  return blocks;
}

function RoomContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { toast } = useToast();

  const roomId = searchParams.get("id") || "dSpaces-Room";
  const rawUserName = searchParams.get("name");
  const urlImportant = searchParams.get("mode") === "important";

  useEffect(() => {
    if (!rawUserName) {
      const modeQuery = urlImportant ? "&mode=important" : "";
      router.replace(`/?id=${roomId}${modeQuery}`);
    }
  }, [rawUserName, roomId, router, urlImportant]);

  const [activeUserName, setActiveUserName] = useState(rawUserName || "Guest");
  useEffect(() => {
    if (rawUserName) setActiveUserName(rawUserName);
  }, [rawUserName]);

  // Real-time SFU connection + signed backend room auth
  const [livekitToken, setLivekitToken] = useState("");
  const [roomAuthToken, setRoomAuthToken] = useState("");
  const [serverUrl, setServerUrl] = useState("");
  const [fallbackUrls, setFallbackUrls] = useState<string[]>([]);
  const [webrtcSessionId, setWebrtcSessionId] = useState("");
  const [roomRegion, setRoomRegion] = useState("");
  const [tokenExpiresAt, setTokenExpiresAt] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [requiresAuth, setRequiresAuth] = useState(false);
  const [detectedImportant, setDetectedImportant] = useState(false);
  const [joinRole, setJoinRole] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [avatarMap, setAvatarMap] = useState<Record<string, string>>({});
  const isImportant = urlImportant || detectedImportant;
  const isHost = isHostRole(joinRole) || isAdmin;
  const isCoHostOrHost = isHost || joinRole === "cohost";
  const canPublishOnJoin = !isImportant || isCoHostOrHost || joinRole === "speaker";

  // Pre-join lobby state
  const [joinedCall, setJoinedCall] = useState(false);
  const [lobbyChoices, setLobbyChoices] = useState<LobbyJoinChoices>({
    displayName: rawUserName || "Guest",
    micEnabled: true,
    camEnabled: false,
  });

  // Live call metrics & UI state
  const [callStartAt, setCallStartAt] = useState<number>(() => Date.now());
  const [elapsedSecs, setElapsedSecs] = useState(0);
  const [livePeople, setLivePeople] = useState<LivePersonSummary[]>([]);
  const [reactionsOpen, setReactionsOpen] = useState(false);
  const reactionsRef = useRef<HTMLDivElement | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Unified Side Drawer: null | "ai" | "people" (strictly mutually exclusive with LiveKit .lk-chat)
  const [sideTab, setSideTab] = useState<null | "ai" | "people">(null);
  const [aiSubTab, setAiSubTab] = useState<"transcript" | "summary" | "ask">("transcript");
  const chatControlRef = useRef<{ openChat: () => void; closeChat: () => void } | null>(null);

  const handleChatOpenChange = useCallback((open: boolean) => {
    if (open) {
      setSideTab(null);
    }
  }, []);

  const selectSideTab = useCallback(
    (next: null | "ai" | "people" | ((cur: null | "ai" | "people") => null | "ai" | "people")) => {
      setSideTab((cur) => {
        const resolved = typeof next === "function" ? next(cur) : next;
        if (resolved !== null) {
          chatControlRef.current?.closeChat();
        }
        return resolved;
      });
    },
    []
  );

  useEffect(() => {
    if (sideTab !== null) {
      chatControlRef.current?.closeChat();
    }
  }, [sideTab]);

  const sendReactionRef = useRef<((emoji: string) => void) | null>(null);
  const moderationRef = useRef<{
    mute: (identity: string) => Promise<void>;
    kick: (identity: string) => Promise<void>;
  } | null>(null);
  const roomHelpersRef = useRef<RoomHelpersHandle | null>(null);

  // AI Recording, Live STT & OpenRouter Summary state
  const [isRecording, setIsRecording] = useState(false);
  const [sttStatus, setSttStatus] = useState<"idle" | "connecting" | "ready" | "error">("idle");
  const [interimCaption, setInterimCaption] = useState("");
  const [aiElapsedSecs, setAiElapsedSecs] = useState(0);
  const [transcript, setTranscript] = useState("");
  const [summary, setSummary] = useState("");
  const [loadingAI, setLoadingAI] = useState(false);

  const isRecordingRef = useRef(false);
  const fullTranscriptRef = useRef("");
  const sttClientRef = useRef<BrowserDtelecomSttClient | null>(null);

  const [aiLanguage, setAiLanguage] = useState("Auto");
  const aiLanguageRef = useRef(aiLanguage);
  aiLanguageRef.current = aiLanguage;
  const [summaryLanguage, setSummaryLanguage] = useState<"English" | "Bengali" | "Both">("Both");
  const restoredTranscriptRef = useRef("");
  const restoreGenRef = useRef(0);
  const [aiChatInput, setAiChatInput] = useState("");
  const [aiChatHistory, setAiChatHistory] = useState<ChatMessage[]>([]);
  const [loadingChat, setLoadingChat] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const [historySeedTime] = useState(Date.now());
  const meetingHistoryIdRef = useRef(`meeting_${roomId}_${historySeedTime}`);
  const [maxParticipants, setMaxParticipants] = useState(1);
  const maxParticipantsRef = useRef(maxParticipants);
  maxParticipantsRef.current = maxParticipants;
  const [showPostScreen, setShowPostScreen] = useState(false);
  const [finalStats, setFinalStats] = useState({ duration: "", participants: 1 });
  const [qualityRating, setQualityRating] = useState<number | null>(null);

  const showDynamicToast = useCallback(
    (msg: string) => {
      toast(msg);
    },
    [toast]
  );

  const myLocalAvatar = useMemo(() => {
    if (typeof window === "undefined") return "";
    try {
      const db = getDb();
      const me = db.find((u: any) => u.name === activeUserName);
      return me?.avatar && isImageAvatar(me.avatar) ? me.avatar : "";
    } catch {
      return "";
    }
  }, [activeUserName]);

  const requestRoomToken = useCallback(
    async (identityName: string) => {
      try {
        const db = getDb();
        const me = db.find((u: any) => u.name === identityName);
        const avatar = me?.avatar && isImageAvatar(me.avatar) ? me.avatar : "";
        const payload: Record<string, unknown> = { room: roomId, username: identityName, avatar };
        if (urlImportant) payload.mode = "important";
        const res = await fetch("/api/get-token", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json();

        if (res.ok && data.token && data.url) {
          setLivekitToken(data.token);
          setRoomAuthToken(data.roomAuthToken || "");
          setServerUrl(data.url);
          setFallbackUrls(Array.isArray(data.fallbackUrls) ? data.fallbackUrls : []);
          setWebrtcSessionId(data.sessionId || "");
          setRoomRegion(data.region || "");
          setTokenExpiresAt(data.expiresAt || "");
          if (data.important) setDetectedImportant(true);
          if (data.role) setJoinRole(data.role);
          setIsAdmin(data.isAdmin === true);
          setRequiresAuth(false);
          setErrorMsg("");
        } else {
          if (res.status === 401 && data.requiresAuth) {
            setRequiresAuth(true);
            setDetectedImportant(true);
          }
          setErrorMsg(data.error || "Failed to fetch room connection token.");
        }
      } catch {
        setErrorMsg("Unable to reach the server. Please check your internet connection.");
      }
    },
    [roomId, urlImportant]
  );

  useEffect(() => {
    if (!rawUserName) return;
    void requestRoomToken(rawUserName);
  }, [rawUserName, requestRoomToken]);

  // Proactive WebRTC token extension before hard expiry
  useEffect(() => {
    if (!joinedCall || showPostScreen || !webrtcSessionId || !roomAuthToken || !tokenExpiresAt) {
      return;
    }
    const expMs = Date.parse(tokenExpiresAt);
    if (!Number.isFinite(expMs)) return;
    // Extend 10 minutes before expiry (min delay 2 minutes)
    const delayMs = Math.max(120_000, expMs - Date.now() - 10 * 60 * 1000);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/api/extend-token", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${roomAuthToken}`,
          },
          body: JSON.stringify({ room: roomId, sessionId: webrtcSessionId, additional: "2h" }),
        });
        const data = await res.json();
        if (res.ok && data.success && data.expiresAt) {
          setTokenExpiresAt(data.expiresAt);
          if (Array.isArray(data.fallbackUrls) && data.fallbackUrls.length > 0) {
            setFallbackUrls(data.fallbackUrls);
          }
        }
      } catch {
        // Best-effort renewal
      }
    }, delayMs);

    return () => clearTimeout(timer);
  }, [joinedCall, roomAuthToken, roomId, showPostScreen, tokenExpiresAt, webrtcSessionId]);

  // Live Call Clock
  useEffect(() => {
    if (!joinedCall || showPostScreen) return;
    const id = setInterval(() => {
      setElapsedSecs(Math.max(0, Math.floor((Date.now() - callStartAt) / 1000)));
    }, 1000);
    return () => clearInterval(id);
  }, [callStartAt, joinedCall, showPostScreen]);

  // AI Recording Clock
  useEffect(() => {
    if (!isRecording) {
      setAiElapsedSecs(0);
      return;
    }
    const start = Date.now();
    const id = setInterval(() => {
      setAiElapsedSecs(Math.floor((Date.now() - start) / 1000));
    }, 1000);
    return () => clearInterval(id);
  }, [isRecording]);

  useEffect(() => {
    if (chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [aiChatHistory]);

  // Periodic avatar sync (uses signed roomAuthToken)
  useEffect(() => {
    if (!rawUserName || !joinedCall || !roomAuthToken) return;

    const db = getDb();
    const myAvatar = db.find((u: any) => u.name === activeUserName)?.avatar || "";

    const syncAvatars = async () => {
      try {
        const res = await fetch("/api/sync-avatar", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${roomAuthToken}`,
          },
          body: JSON.stringify({
            name: activeUserName,
            avatar: isImageAvatar(myAvatar) ? myAvatar : "",
            room: roomId,
          }),
        });
        const data = await res.json();
        if (data.avatars && typeof data.avatars === "object") {
          setAvatarMap(data.avatars as Record<string, string>);
        }
      } catch {
        // Best-effort avatar sync
      }
    };

    const interval = setInterval(syncAvatars, 12_000);
    void syncAvatars();
    return () => clearInterval(interval);
  }, [rawUserName, activeUserName, roomId, roomAuthToken, joinedCall]);

  // Cleanup STT client on unmount
  useEffect(() => {
    return () => {
      isRecordingRef.current = false;
      void sttClientRef.current?.stop();
      sttClientRef.current = null;
    };
  }, []);

  // Close emoji reaction picker on outside click or Escape
  useEffect(() => {
    if (!reactionsOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (reactionsRef.current && !reactionsRef.current.contains(e.target as Node)) {
        setReactionsOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setReactionsOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, [reactionsOpen]);

  const copyInviteLink = useCallback(() => {
    const modeQuery = isImportant ? "&mode=important" : "";
    const inviteLink = `${window.location.origin}/room?id=${roomId}${modeQuery}`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(inviteLink)
        .then(() => {
          setCopiedLink(true);
          setTimeout(() => setCopiedLink(false), 1800);
          showDynamicToast("Invite link copied to clipboard!");
        })
        .catch(() => {
          showDynamicToast("Could not access clipboard. Copy the room URL from the address bar.");
        });
    } else {
      showDynamicToast("Copy the room URL from your browser address bar.");
    }
  }, [roomId, showDynamicToast, isImportant]);

  const handleDownloadReport = () => {
    if (!summary) return;
    const reportContent = `=======================================\n           dSpaces Meeting Report\n=======================================\n\nRoom ID: ${roomId}\nDate: ${new Date().toLocaleString()}\nLanguage: ${summaryLanguage}\n\n${summary}\n\n=======================================\n          Full Raw Transcript\n=======================================\n${restoredTranscriptRef.current || fullTranscriptRef.current || transcript}`;

    const blob = new Blob([reportContent], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `dSpaces_Report_${roomId}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    showDynamicToast("Report downloaded!");
  };

  const visibleSummaryRef = useRef("");

  const handleCopySummary = () => {
    const text = visibleSummaryRef.current || summary;
    if (!text) return;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => showDynamicToast("Summary copied to clipboard!"))
        .catch(() => showDynamicToast("Could not access clipboard."));
    }
  };

  const handleClearTranscript = () => {
    setTranscript("");
    setInterimCaption("");
    fullTranscriptRef.current = "";
    restoredTranscriptRef.current = "";
    setAiChatHistory([]);
    setSummary("");
    if (roomAuthToken) {
      fetch("/api/transcription-agent", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${roomAuthToken}`,
        },
        body: JSON.stringify({ room: roomId, clear: true }),
      }).catch(() => {});
    }
    showDynamicToast("Transcript & AI chat cleared.");
  };

  const runNativeScriptRestore = async (raw: string) => {
    const text = raw.trim();
    if (!text) return text;
    const gen = ++restoreGenRef.current;
    try {
      const res = await fetch("/api/ai-native-script", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(roomAuthToken ? { Authorization: `Bearer ${roomAuthToken}` } : {}),
        },
        body: JSON.stringify({ text, room: roomId }),
      });
      const data = await res.json();
      if (gen !== restoreGenRef.current) return restoredTranscriptRef.current || text;
      if (data.success && data.text) {
        restoredTranscriptRef.current = data.text;
        setTranscript(data.text);
        return data.text;
      }
    } catch {
      // Fall back to original transcript
    }
    return text;
  };

  const applyTranscript = useCallback((next: string) => {
    const text = next.trim();
    if (!text) return;
    fullTranscriptRef.current = text;
    setTranscript(text);
  }, []);

  const handleTranscriptSegment = useCallback(
    (segment: TranscriptSegment, fullText: string) => {
      const grouped = (fullText || "").trim();
      if (grouped && grouped.length >= fullTranscriptRef.current.length) {
        applyTranscript(grouped);
        return;
      }
      applyTranscript(appendGroupedTranscript(fullTranscriptRef.current, segment.speaker, segment.text));
    },
    [applyTranscript]
  );

  // Hydrate existing room transcript when joining
  useEffect(() => {
    if (!roomId || !livekitToken || !joinedCall) return;
    let cancelled = false;
    (async () => {
      try {
        const snap = await fetch(`/api/transcription-agent?room=${encodeURIComponent(roomId)}`);
        const body = await snap.json();
        if (cancelled) return;
        if (Array.isArray(body.segments) && body.segments.length > 0) {
          applyTranscript(formatGroupedTranscript(body.segments));
        } else if (body.transcript) {
          applyTranscript(body.transcript);
        }
      } catch {
        // Ignore initial snapshot fetch failure
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [applyTranscript, joinedCall, roomId, livekitToken]);

  const handleStartAI = async () => {
    if (!roomAuthToken || !joinedCall) {
      showDynamicToast("Join the call first before starting live transcription.");
      return;
    }

    await sttClientRef.current?.stop();
    isRecordingRef.current = true;
    setIsRecording(true);
    setSttStatus("connecting");
    setInterimCaption("");
    setAiSubTab("transcript");

    // Mark active in durable room state
    fetch("/api/transcription-agent", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${roomAuthToken}`,
      },
      body: JSON.stringify({ room: roomId, agentActive: true }),
    }).catch(() => {});

    const client = new BrowserDtelecomSttClient({
      onStatus: (state, detail) => {
        if (state === "ready") {
          setSttStatus("ready");
          showDynamicToast("Live transcription started (dSpaces Live STT).");
        } else if (state === "error") {
          setSttStatus("error");
          isRecordingRef.current = false;
          setIsRecording(false);
          setInterimCaption("");
          showDynamicToast(detail || "Live STT stream error.");
        } else if (state === "stopped") {
          setSttStatus("idle");
          setInterimCaption("");
        }
      },
      onPartial: (partial) => {
        setInterimCaption(partial);
      },
      onFinal: (spokenText) => {
        const cleanText = spokenText.trim();
        if (!cleanText) return;
        const speaker = roomHelpersRef.current?.getActiveSpeakerName() || activeUserName || "Speaker";
        const segment: TranscriptSegment = {
          speaker,
          text: cleanText,
          at: Date.now(),
          isFinal: true,
        };
        applyTranscript(appendGroupedTranscript(fullTranscriptRef.current, speaker, cleanText));
        roomHelpersRef.current?.broadcastTranscript(segment);

        fetch("/api/transcription-agent", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${roomAuthToken}`,
          },
          body: JSON.stringify({
            room: roomId,
            speaker: segment.speaker,
            text: segment.text,
            at: segment.at,
          }),
        }).catch(() => {});
      },
    });

    sttClientRef.current = client;

    try {
      const mediaTracks = roomHelpersRef.current?.collectAudioTracks() || [];
      await client.start({
        roomId,
        roomAuthToken,
        webrtcSessionId,
        language: aiLanguageRef.current,
        mediaTracks,
      });
    } catch (error: unknown) {
      isRecordingRef.current = false;
      setIsRecording(false);
      setSttStatus("error");
      sttClientRef.current = null;
      showDynamicToast(
        error instanceof Error ? error.message : "Could not start live transcription."
      );
    }
  };

  const generateSummaryFromCurrentTranscript = async () => {
    const raw = (fullTranscriptRef.current || transcript).trim();
    if (!raw) {
      setSummary("❌ No speech captured yet. Start live transcription first, speak for a few seconds, then stop to summarize.");
      setLoadingAI(false);
      return;
    }

    setLoadingAI(true);
    setSummary("");
    setAiSubTab("summary");

    try {
      const nativeTranscript = await runNativeScriptRestore(raw);
      const finalTranscript = nativeTranscript || raw;

      const res = await fetch("/api/ai-summary", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(roomAuthToken ? { Authorization: `Bearer ${roomAuthToken}` } : {}),
        },
        body: JSON.stringify({
          room: roomId,
          transcript: finalTranscript,
          language: summaryLanguage,
        }),
      });

      const data = await res.json();

      if (data.success) {
        setSummary(data.summary);
        upsertMeetingHistory(meetingHistoryIdRef.current, {
          id: roomId,
          roomName: roomId,
          mode: isImportant ? "important" : "standard",
          role: isHost ? "HOST" : "PARTICIPANT",
          participants: maxParticipantsRef.current,
          summary: data.summary,
          transcript: finalTranscript,
        });
        showDynamicToast("AI summary generated & saved to Meetings!");
      } else {
        setSummary(`❌ AI Error: ${data.error || "Could not generate summary."}`);
      }
    } catch (e: unknown) {
      setSummary(`❌ Request Failed: ${e instanceof Error ? e.message : "Network error"}`);
    } finally {
      setLoadingAI(false);
    }
  };

  const handleStopAI = async () => {
    isRecordingRef.current = false;
    setIsRecording(false);
    setSttStatus("idle");
    setInterimCaption("");
    setLoadingAI(true);
    setSummary("");
    setAiSubTab("summary");

    try {
      await sttClientRef.current?.stop();
      sttClientRef.current = null;

      if (roomAuthToken) {
        await fetch("/api/transcription-agent", {
          method: "DELETE",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${roomAuthToken}`,
          },
          body: JSON.stringify({ room: roomId }),
        }).catch(() => {});
      }

      const snap = await fetch(`/api/transcription-agent?room=${encodeURIComponent(roomId)}`).catch(() => null);
      if (snap?.ok) {
        const snapData = await snap.json().catch(() => ({}));
        if (Array.isArray(snapData.segments) && snapData.segments.length > 0) {
          const remoteGrouped = formatGroupedTranscript(snapData.segments);
          if (remoteGrouped.length > fullTranscriptRef.current.length) {
            applyTranscript(remoteGrouped);
          }
        } else if (snapData.transcript && snapData.transcript.length > fullTranscriptRef.current.length) {
          applyTranscript(snapData.transcript);
        }
      }

      await generateSummaryFromCurrentTranscript();
    } catch (e: unknown) {
      setSummary(`❌ Request Failed: ${e instanceof Error ? e.message : "Unknown error"}`);
    } finally {
      setLoadingAI(false);
    }
  };

  const submitAiQuestion = async (queryText: string) => {
    const query = queryText.trim();
    if (!query || !transcript) return;

    setAiSubTab("ask");
    setAiChatHistory((prev) => [...prev, { sender: "user", text: query }]);
    setAiChatInput("");
    setLoadingChat(true);

    try {
      const res = await fetch("/api/ai-chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(roomAuthToken ? { Authorization: `Bearer ${roomAuthToken}` } : {}),
        },
        body: JSON.stringify({
          room: roomId,
          transcript: restoredTranscriptRef.current || fullTranscriptRef.current || transcript,
          question: query,
          language: aiLanguage,
        }),
      });
      const data = await res.json();

      if (data.success) {
        setAiChatHistory((prev) => [...prev, { sender: "ai", text: data.answer }]);
      } else {
        setAiChatHistory((prev) => [...prev, { sender: "ai", text: `❌ Error: ${data.error}` }]);
      }
    } catch (err: unknown) {
      setAiChatHistory((prev) => [
        ...prev,
        { sender: "ai", text: `❌ Request failed: ${err instanceof Error ? err.message : "Network error"}` },
      ]);
    } finally {
      setLoadingChat(false);
    }
  };

  const handleSendAiQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    void submitAiQuestion(aiChatInput);
  };

  const persistMeetingHistory = useCallback(
    (patch: { duration?: string; summary?: string; participants?: number; transcript?: string }) => {
      upsertMeetingHistory(meetingHistoryIdRef.current, {
        id: roomId,
        roomName: roomId,
        mode: isImportant ? "important" : "standard",
        role: isHost ? "HOST" : "PARTICIPANT",
        participants: patch.participants ?? maxParticipantsRef.current,
        ...patch,
      });
    },
    [roomId, isHost, isImportant]
  );

  const handleRoomConnected = useCallback(() => {
    persistMeetingHistory({ duration: "In progress", participants: maxParticipantsRef.current });
  }, [persistMeetingHistory]);

  useEffect(() => {
    if (!joinedCall) return;
    const onPageHide = () => {
      const diffMs = Date.now() - callStartAt;
      const diffMins = Math.floor(diffMs / 60000);
      const diffSecs = Math.floor((diffMs % 60000) / 1000);
      const durationStr = `${diffMins > 0 ? `${diffMins} min ` : ""}${diffSecs} sec`.trim();
      persistMeetingHistory({
        duration: durationStr,
        participants: maxParticipantsRef.current,
        transcript: restoredTranscriptRef.current || fullTranscriptRef.current || undefined,
      });
    };
    window.addEventListener("pagehide", onPageHide);
    return () => window.removeEventListener("pagehide", onPageHide);
  }, [callStartAt, joinedCall, persistMeetingHistory]);

  const handleRoomDisconnect = useCallback(() => {
    isRecordingRef.current = false;
    setIsRecording(false);
    setInterimCaption("");
    void sttClientRef.current?.stop();
    sttClientRef.current = null;

    const diffMs = Date.now() - callStartAt;
    const diffMins = Math.floor(diffMs / 60000);
    const diffSecs = Math.floor((diffMs % 60000) / 1000);

    let durationStr = "";
    if (diffMins > 0) durationStr += `${diffMins} min `;
    durationStr += `${diffSecs} sec`;

    persistMeetingHistory({
      duration: durationStr.trim(),
      participants: maxParticipantsRef.current,
      transcript: restoredTranscriptRef.current || fullTranscriptRef.current || undefined,
    });
    setFinalStats({ duration: durationStr.trim(), participants: maxParticipantsRef.current });
    setShowPostScreen(true);
  }, [callStartAt, persistMeetingHistory]);

  const handleLobbyJoin = async (choices: LobbyJoinChoices) => {
    setLobbyChoices(choices);
    if (choices.displayName !== activeUserName) {
      setActiveUserName(choices.displayName);
      try {
        const sessionId = localStorage.getItem("dspaces_active_session");
        if (sessionId) {
          const db = getDb();
          saveDb(
            db.map((a: any) =>
              a.email === sessionId || a.wallet === sessionId ? { ...a, name: choices.displayName } : a
            )
          );
        }
      } catch {}
      await requestRoomToken(choices.displayName);
    }
    setCallStartAt(Date.now());
    setElapsedSecs(0);
    setJoinedCall(true);
  };

  // =========================================================================
  // 1. Auth Required Gate (Important Spaces Calls) & Error State
  // =========================================================================
  if (requiresAuth) {
    const signInUrl = `/?id=${encodeURIComponent(roomId)}&mode=important`;
    return (
      <div className="room-dark-surface min-h-screen bg-[#07080F] text-slate-100 flex items-center justify-center p-4 sm:p-6 relative overflow-hidden">
        <div className="bg-aurora bg-aurora-static bg-aurora-subtle" />
        <div className="relative z-10 max-w-md w-full rounded-3xl border border-amber-500/30 bg-[#0E1019]/95 backdrop-blur-2xl p-7 sm:p-8 text-center space-y-5 shadow-2xl animate-enter">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-400/35 bg-amber-500/15 text-amber-300 shadow-[0_0_24px_rgba(245,158,11,0.2)]">
            <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
            </svg>
          </div>
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-300">
              Important Spaces Call · {roomId}
            </span>
            <h1 className="font-display text-2xl font-bold tracking-tight text-white">
              Sign in required
            </h1>
            <p className="text-sm text-slate-400 leading-relaxed">
              {errorMsg || "Important Spaces calls are protected. Sign in with Email or Solana Wallet to join."}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => router.push(signInUrl)}
              className="btn-primary flex-1 h-12 px-5 text-sm"
            >
              Sign In with Email or Wallet →
            </button>
            <button
              type="button"
              onClick={() => router.push("/")}
              className="btn-secondary h-12 px-4 text-sm"
            >
              Home
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div className="room-dark-surface min-h-screen bg-[#07080F] text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-rose-500/30 bg-[#0E1019] p-8 text-center space-y-4 shadow-2xl">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-400">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
            </svg>
          </div>
          <h1 className="font-display text-2xl font-bold">Could not connect to room</h1>
          <p className="text-sm text-slate-400 leading-relaxed">{errorMsg}</p>
          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => {
                setErrorMsg("");
                void requestRoomToken(activeUserName);
              }}
              className="btn-secondary flex-1 py-3 text-sm"
            >
              Retry
            </button>
            <button type="button" onClick={() => router.push("/")} className="btn-primary flex-1 py-3 text-sm">
              ← Home
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 2. Handshake Loading State
  // =========================================================================
  if (!rawUserName || !livekitToken || !serverUrl) {
    return (
      <div className="min-h-screen bg-[#07080F] text-slate-100 flex items-center justify-center p-6 relative overflow-hidden">
        <div className="voice-rings" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <div className="relative z-10 max-w-sm w-full rounded-2xl border border-white/10 bg-[#0E1019]/90 backdrop-blur-xl p-7 space-y-5 shadow-2xl">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-gradient font-display font-bold text-white">
              d
            </span>
            <div>
              <h1 className="font-display text-base font-bold">Preparing {roomId}</h1>
              <p className="text-xs text-slate-400">Connecting to dSpaces SFU network…</p>
            </div>
          </div>

          <ol className="space-y-2.5 text-xs" role="list">
            <li className="flex items-center gap-2.5 text-emerald-400 font-medium">
              <span>✓</span>
              <span>Identity ready ({activeUserName})</span>
            </li>
            <li className="flex items-center gap-2.5 text-cyan-300 font-medium">
              <span className="h-3.5 w-3.5 rounded-full border-2 border-cyan-400/30 border-t-cyan-400 motion-safe:animate-spin" />
              <span>Allocating nearest SFU + failover nodes</span>
            </li>
            <li className="flex items-center gap-2.5 text-slate-500">
              <span>○</span>
              <span>Opening pre-join studio lobby</span>
            </li>
          </ol>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 3. Post-Meeting Recap Screen
  // =========================================================================
  if (showPostScreen) {
    return (
      <div className="room-dark-surface min-h-screen bg-[#07080F] text-slate-100 flex items-center justify-center p-4 relative overflow-hidden">
        <div className="bg-aurora bg-aurora-static bg-aurora-subtle" />
        <div className="relative z-10 max-w-lg w-full rounded-3xl border border-white/10 bg-[#0E1019]/95 backdrop-blur-2xl p-7 sm:p-9 shadow-2xl space-y-6 animate-enter">
          <div className="flex flex-col items-center text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full border border-emerald-400/35 bg-emerald-500/15 mb-4 shadow-[0_0_30px_rgba(52,211,153,0.25)]">
              <svg
                className="w-8 h-8 text-emerald-400 animate-check"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.6" d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
              Great session, {activeUserName}!
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-400">
              <span className="font-mono text-cyan-300">{roomId}</span> · {finalStats.duration} ·{" "}
              {finalStats.participants} {finalStats.participants === 1 ? "person" : "people"}
            </p>
          </div>

          {summary && !summary.startsWith("❌") ? (
            <div className="rounded-2xl border border-cyan-400/30 bg-cyan-500/[0.08] p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-cyan-300">✦ AI Meeting Summary Ready</span>
                <Link
                  href={`/meetings/${encodeURIComponent(meetingHistoryIdRef.current)}`}
                  className="text-xs font-semibold text-cyan-300 hover:underline"
                >
                  Open full report →
                </Link>
              </div>
              <p className="text-xs text-slate-200 line-clamp-3 leading-relaxed whitespace-pre-wrap">
                {summary}
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-white/[0.08] bg-[#151826] p-4 text-xs text-slate-400 leading-relaxed">
              <strong className="text-slate-200">Tip:</strong> Open{" "}
              <span className="text-cyan-300 font-semibold">✦ AI Co-pilot</span> during any call for live transcription and structured notes (with optional Bengali translation).
            </div>
          )}

          <div className="rounded-2xl border border-white/[0.08] bg-[#151826] p-4 flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-slate-300">
              {qualityRating ? "Thanks for rating call quality!" : "How was audio & video quality?"}
            </span>
            <div className="flex items-center gap-1.5">
              {["😞", "😐", "🙂", "😍"].map((face, idx) => (
                <button
                  key={face}
                  type="button"
                  onClick={() => setQualityRating(idx + 1)}
                  aria-label={`Rate quality ${idx + 1} out of 4`}
                  className={`h-9 w-9 rounded-xl border text-base transition-transform hover:scale-110 ${
                    qualityRating === idx + 1
                      ? "border-cyan-400 bg-cyan-500/20 scale-110"
                      : "border-white/10 bg-white/[0.04]"
                  }`}
                >
                  {face}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={() => {
                setShowPostScreen(false);
                setJoinedCall(false);
                void requestRoomToken(activeUserName);
              }}
              className="btn-secondary flex-1 py-3 text-sm"
            >
              Rejoin room
            </button>
            <button
              type="button"
              onClick={() => router.push("/")}
              className="btn-primary flex-1 py-3 text-sm"
            >
              Back to Home
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 4. Pre-Join Studio Lobby
  // =========================================================================
  if (!joinedCall) {
    return (
      <PreJoinLobby
        roomId={roomId}
        initialName={activeUserName}
        avatar={myLocalAvatar}
        isImportant={isImportant}
        isHost={isHost}
        onJoin={handleLobbyJoin}
        onCopyInvite={copyInviteLink}
      />
    );
  }

  // =========================================================================
  // 5. LIVE CALL STUDIO
  // =========================================================================
  const transcriptBlocks = parseTranscriptBlocks(transcript);
  const participantCount = Math.max(1, livePeople.length || 1);

  return (
    <div
      className={`room-stage relative flex flex-col h-[100dvh] w-full bg-[#07080F] overflow-hidden font-sans${
        isImportant ? " important-meeting" : ""
      }`}
    >
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 z-0 ${
          isImportant
            ? "bg-[radial-gradient(ellipse_60%_35%_at_50%_0%,rgba(245,158,11,0.11),transparent_70%)]"
            : "bg-[radial-gradient(ellipse_60%_35%_at_50%_0%,rgba(124,92,255,0.09),transparent_70%)]"
        }`}
      />

      {/* Studio Top Bar */}
      <header className="flex-none h-14 px-3 sm:px-5 bg-[#0E1019]/85 backdrop-blur-xl border-b border-white/[0.08] flex items-center justify-between gap-2 z-40">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="hidden sm:flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-gradient font-display font-bold text-xs text-white">
            d
          </span>
          <h1 className="font-mono text-xs sm:text-sm font-bold text-white truncate">
            {roomId}
          </h1>

          {isImportant && (
            <span className="hidden md:inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
              🎙️ Spaces
            </span>
          )}

          {/* Live Call Timer + Region */}
          <span
            title={roomRegion ? `dSpaces edge region: ${roomRegion}` : "Connected to dSpaces SFU"}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#151826] px-2.5 py-1 font-mono text-xs text-slate-300"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
            <span>{formatClock(elapsedSecs)}</span>
            {roomRegion && <span className="hidden lg:inline text-slate-500">· {roomRegion}</span>}
          </span>

          {/* Participant Counter (visible on mobile & desktop) */}
          <button
            type="button"
            onClick={() => selectSideTab((cur) => (cur === "people" ? null : "people"))}
            aria-label="Toggle participants list"
            className={`inline-flex items-center gap-1 rounded-lg border px-2 sm:px-2.5 py-1 text-xs font-semibold shrink-0 transition-colors ${
              sideTab === "people"
                ? "border-[#7c5cff] bg-[#7c5cff]/20 text-white"
                : "border-white/10 bg-[#151826] text-slate-300 hover:border-white/25"
            }`}
          >
            <span>👥 {participantCount}</span>
          </button>

          {/* Privacy Banner when AI STT is Active */}
          {isRecording && (
            <button
              type="button"
              onClick={() => {
                selectSideTab("ai");
                setAiSubTab("transcript");
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-1 text-xs font-semibold text-cyan-300"
            >
              <span className="h-2 w-2 rounded-full bg-rose-400 motion-safe:animate-pulse" aria-hidden="true" />
              <span className="hidden sm:inline">
                {sttStatus === "connecting" ? "Connecting STT…" : "Live STT"}
              </span>
              <span className="font-mono">{formatClock(aiElapsedSecs)}</span>
            </button>
          )}
        </div>

        {/* Right Topbar Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Emoji Reaction Picker */}
          <div ref={reactionsRef} className="relative">
            <button
              type="button"
              onClick={() => setReactionsOpen((v) => !v)}
              aria-label="Send reaction"
              aria-expanded={reactionsOpen}
              className="btn-secondary h-9 px-2.5 text-xs"
            >
              <span>😀</span>
              <span className="hidden lg:inline">React</span>
            </button>
            {reactionsOpen && (
              <div className="absolute right-0 top-11 z-50 flex items-center gap-1 rounded-full border border-white/15 bg-[#0E1019]/95 p-1.5 shadow-2xl backdrop-blur-xl animate-enter">
                {REACTION_EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => {
                      sendReactionRef.current?.(em);
                      setReactionsOpen(false);
                    }}
                    aria-label={`React with ${em}`}
                    className="h-9 w-9 rounded-full text-lg hover:bg-white/10 transition-transform hover:scale-125"
                  >
                    {em}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Copy Invite Link */}
          <button
            type="button"
            onClick={copyInviteLink}
            className="btn-secondary h-9 px-3 text-xs"
          >
            {copiedLink ? (
              <span className="text-emerald-400 font-semibold">✓ Copied!</span>
            ) : (
              <>
                <svg className="w-3.5 h-3.5 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                </svg>
                <span className="hidden sm:inline">Invite</span>
              </>
            )}
          </button>

          {/* AI Co-pilot Panel Trigger */}
          <button
            type="button"
            onClick={() => selectSideTab((cur) => (cur === "ai" ? null : "ai"))}
            className={`inline-flex items-center gap-1.5 h-9 px-3 sm:px-3.5 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 transition-all ${
              sideTab === "ai"
                ? "border-cyan-400 bg-cyan-400 text-slate-950 shadow-lg shadow-cyan-500/20"
                : "border-cyan-400/35 bg-cyan-500/12 text-cyan-300 hover:bg-cyan-500/20"
            }`}
          >
            <span>✦ AI</span>
            <span className="hidden md:inline">Co-pilot</span>
          </button>
        </div>
      </header>

      {/* Workspace Body: Video Stage + Collapsible Right Side Panel */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        <RoomCallStage
          livekitToken={livekitToken}
          roomAuthToken={roomAuthToken}
          serverUrl={serverUrl}
          fallbackUrls={fallbackUrls}
          micEnabled={lobbyChoices.micEnabled}
          camEnabled={lobbyChoices.camEnabled}
          audioDeviceId={lobbyChoices.audioDeviceId}
          videoDeviceId={lobbyChoices.videoDeviceId}
          onConnected={handleRoomConnected}
          onDisconnected={handleRoomDisconnect}
          showDynamicToast={showDynamicToast}
          setMaxParticipants={setMaxParticipants}
          isImportant={isImportant}
          isHost={isHost}
          isAdmin={isAdmin}
          canPublishOnJoin={canPublishOnJoin}
          roomId={roomId}
          avatars={avatarMap}
          onTranscript={handleTranscriptSegment}
          onPeopleChange={setLivePeople}
          onSendReactionRef={sendReactionRef}
          onModerationRef={moderationRef}
          onRoomHelpersRef={roomHelpersRef}
          onChatOpenChange={handleChatOpenChange}
          chatControlRef={chatControlRef}
        />

        {/* Unified Studio Side Panel */}
        {sideTab && (
          <aside
            aria-label="Room side panel"
            className="max-lg:fixed max-lg:right-0 max-lg:bottom-0 max-lg:top-14 max-lg:shadow-2xl z-50 w-full max-w-[390px] lg:w-[350px] xl:w-[370px] shrink-0 border-l border-white/[0.08] bg-[#0E1019]/98 backdrop-blur-2xl flex flex-col overflow-hidden animate-enter"
          >
            {/* Top-Level Drawer Tabs */}
            <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-white/[0.08] bg-[#151826]/70">
              <div role="tablist" aria-label="Side panel sections" className="flex items-center gap-1">
                <button
                  type="button"
                  role="tab"
                  aria-selected={sideTab === "ai"}
                  onClick={() => selectSideTab("ai")}
                  className={`rounded-lg px-2.5 sm:px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-colors ${
                    sideTab === "ai"
                      ? "bg-cyan-400 text-slate-950"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  ✦ AI Co-pilot
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={sideTab === "people"}
                  onClick={() => selectSideTab("people")}
                  className={`rounded-lg px-2.5 sm:px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-colors ${
                    sideTab === "people"
                      ? "bg-[#7c5cff] text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  👥 People ({participantCount})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    selectSideTab(null);
                    chatControlRef.current?.openChat();
                  }}
                  className="rounded-lg px-2.5 sm:px-3 py-1.5 text-xs font-bold whitespace-nowrap text-slate-400 hover:text-white transition-colors"
                >
                  💬 Chat
                </button>
              </div>

              <button
                type="button"
                onClick={() => setSideTab(null)}
                aria-label="Close side panel"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white transition-colors"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {sideTab === "people" ? (
              /* PEOPLE DIRECTORY TAB */
              <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>In this room ({participantCount})</span>
                  <Link
                    href="/docs"
                    target="_blank"
                    className="text-cyan-400 hover:underline font-medium"
                  >
                    Docs
                  </Link>
                </div>

                <ul className="space-y-2" role="list">
                  {livePeople.map((p) => (
                    <li
                      key={p.identity}
                      className="rounded-xl border border-white/[0.08] bg-[#151826] p-3 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs sm:text-sm font-semibold text-white truncate">
                            {p.name}
                            {p.isLocal ? " (You)" : ""}
                          </span>
                          {p.isSpeaking && (
                            <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399] shrink-0" title="Speaking" />
                          )}
                        </div>
                        <span className="text-xs text-slate-400">{p.roleLabel}</span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 text-xs">
                        {p.screenEnabled && <span title="Sharing screen">🖥️</span>}
                        <span title={p.micEnabled ? "Mic active" : "Mic muted"}>
                          {p.micEnabled ? "🎤" : "🔇"}
                        </span>
                        <span title={p.camEnabled ? "Camera on" : "Camera off"}>
                          {p.camEnabled ? "📷" : ""}
                        </span>
                        {isCoHostOrHost && !p.isLocal && !p.isHost && (
                          <>
                            {p.micEnabled && (
                              <button
                                type="button"
                                onClick={() => void moderationRef.current?.mute(p.identity)}
                                className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-xs font-medium text-slate-200 hover:border-cyan-400/40"
                              >
                                Mute
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void moderationRef.current?.kick(p.identity)}
                              className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-2 py-1 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
                            >
                              Remove
                            </button>
                          </>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              /* ✦ AI CO-PILOT TAB (Live Streaming STT + OpenRouter AI) */
              <div className="flex-1 min-h-0 flex flex-col">
                <div className="p-3.5 border-b border-white/[0.08] space-y-2.5 bg-[#0B0D17]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <label htmlFor="ai-reply-lang" className="text-xs text-slate-400">
                        Speech:
                      </label>
                      <select
                        id="ai-reply-lang"
                        value={aiLanguage}
                        onChange={(e) => setAiLanguage(e.target.value)}
                        disabled={isRecording}
                        className="rounded-lg border border-white/10 bg-[#151826] px-2 py-1 text-xs font-semibold text-cyan-300 outline-none disabled:opacity-50"
                      >
                        <option value="Auto">Auto-detect</option>
                        <option value="English">English</option>
                        <option value="Bengali">Bengali (Translate)</option>
                        <option value="Hindi">Hindi</option>
                        <option value="Spanish">Spanish</option>
                      </select>
                    </div>

                    <div
                      role="group"
                      aria-label="Summary output language"
                      className="inline-flex rounded-lg border border-white/10 bg-[#151826] p-0.5 text-xs"
                    >
                      {(
                        [
                          { v: "English", l: "EN" },
                          { v: "Bengali", l: "BN" },
                          { v: "Both", l: "Both" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.v}
                          type="button"
                          onClick={() => setSummaryLanguage(opt.v)}
                          className={`rounded-md px-2 py-0.5 font-semibold transition-colors ${
                            summaryLanguage === opt.v
                              ? "bg-cyan-400 text-slate-950"
                              : "text-slate-400 hover:text-white"
                          }`}
                        >
                          {opt.l}
                        </button>
                      ))}
                    </div>
                  </div>

                  {!isRecording ? (
                    <button
                      type="button"
                      onClick={() => void handleStartAI()}
                      disabled={loadingAI}
                      className="btn-primary w-full py-2.5 text-xs"
                    >
                      <span>● Start Live AI Transcription</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleStopAI()}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-rose-500 hover:bg-rose-600 text-white font-semibold py-2.5 text-xs transition-colors shadow-lg shadow-rose-500/20"
                    >
                      <span className="h-2 w-2 rounded-full bg-white motion-safe:animate-pulse" aria-hidden="true" />
                      <span>Stop & Generate Summary ({formatClock(aiElapsedSecs)})</span>
                    </button>
                  )}

                  {loadingAI && (
                    <div className="flex items-center justify-center gap-2 text-xs text-cyan-300 pt-1">
                      <span className="ai-dot" />
                      <span className="ai-dot" />
                      <span className="ai-dot" />
                      <span>Refining transcript & summarizing via OpenRouter…</span>
                    </div>
                  )}
                </div>

                {/* Sub-tabs: Transcript | Summary | Ask AI */}
                <div
                  role="tablist"
                  aria-label="AI assistant views"
                  className="grid grid-cols-3 border-b border-white/[0.08] bg-[#151826]/40 text-xs font-semibold"
                >
                  {(
                    [
                      { key: "transcript", label: "Transcript" },
                      { key: "summary", label: summary ? "Summary ✦" : "Summary" },
                      { key: "ask", label: "Ask AI" },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      role="tab"
                      aria-selected={aiSubTab === t.key}
                      onClick={() => setAiSubTab(t.key)}
                      className={`py-2.5 border-b-2 transition-colors ${
                        aiSubTab === t.key
                          ? "border-cyan-400 text-cyan-300"
                          : "border-transparent text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {/* Sub-tab Body */}
                <div className="flex-1 overflow-y-auto p-3.5 space-y-3 custom-scrollbar min-h-0">
                  {aiSubTab === "transcript" && (
                    <>
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span>Live Speech Log · dSpaces STT</span>
                        {transcript && (
                          <button
                            type="button"
                            onClick={handleClearTranscript}
                            className="text-slate-400 hover:text-rose-400 font-medium"
                          >
                            Clear
                          </button>
                        )}
                      </div>

                      {transcriptBlocks.length === 0 && !interimCaption ? (
                        <div className="rounded-xl border border-dashed border-white/10 bg-[#151826]/50 p-6 text-center text-xs text-slate-400 leading-relaxed">
                          {isRecording ? (
                            <>
                              <strong className="text-cyan-300">Listening live via dSpaces STT…</strong> Speak now and real-time captions will appear here.
                            </>
                          ) : (
                            <>
                              Click <strong className="text-slate-200">Start Live AI Transcription</strong> above to stream room audio in real time.
                            </>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {transcriptBlocks.map((b, i) => (
                            <div
                              key={i}
                              className="rounded-xl border border-white/[0.07] bg-[#151826] p-3 space-y-1"
                            >
                              <span className="text-xs font-bold text-cyan-300">{b.speaker}</span>
                              <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-wrap">
                                {b.text}
                              </p>
                            </div>
                          ))}

                          {interimCaption && (
                            <div className="rounded-xl border border-cyan-400/25 bg-cyan-500/[0.06] p-3 space-y-1">
                              <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                                Listening…
                              </span>
                              <p className="text-xs text-slate-200 italic leading-relaxed">
                                {interimCaption}
                                <span className="inline-block w-1.5 h-3.5 ml-1 bg-cyan-400 align-middle motion-safe:animate-pulse" />
                              </p>
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  )}

                  {aiSubTab === "summary" && (
                    <>
                      {summary ? (
                        <div className="rounded-xl border border-cyan-400/25 bg-cyan-500/[0.06] p-4 space-y-3">
                          <BilingualSummary
                            summary={summary}
                            onVisibleChange={(txt) => {
                              visibleSummaryRef.current = txt;
                            }}
                            className={`text-xs sm:text-sm whitespace-pre-wrap leading-relaxed ${
                              summary.startsWith("❌") ? "text-rose-400" : "text-slate-100"
                            }`}
                          />

                          {!summary.startsWith("❌") && (
                            <div className="flex items-center gap-2 pt-2.5 border-t border-cyan-400/15">
                              <button
                                type="button"
                                onClick={handleCopySummary}
                                className="btn-secondary flex-1 py-2 text-xs"
                              >
                                Copy
                              </button>
                              <button
                                type="button"
                                onClick={handleDownloadReport}
                                className="btn-primary flex-1 py-2 text-xs"
                              >
                                Download .txt
                              </button>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="rounded-xl border border-dashed border-white/10 bg-[#151826]/50 p-6 text-center text-xs text-slate-400 leading-relaxed space-y-3">
                          <p>
                            {loadingAI
                              ? "Generating structured summary via OpenRouter AI…"
                              : "Stop live recording to generate structured meeting notes (with optional Bengali translation)."}
                          </p>
                          {!loadingAI && transcript && !isRecording && (
                            <button
                              type="button"
                              onClick={() => void generateSummaryFromCurrentTranscript()}
                              className="btn-primary px-4 py-2 text-xs"
                            >
                              Generate Summary Now
                            </button>
                          )}
                        </div>
                      )}
                    </>
                  )}

                  {aiSubTab === "ask" && (
                    <div className="space-y-3">
                      {!transcript ? (
                        <div className="rounded-xl border border-dashed border-white/10 bg-[#151826]/50 p-6 text-center text-xs text-slate-400">
                          Start live transcription first so the AI Co-pilot has conversation context to answer your questions.
                        </div>
                      ) : (
                        <>
                          {aiChatHistory.length === 0 && (
                            <div className="space-y-1.5">
                              <p className="text-xs font-semibold text-slate-400">Quick prompts</p>
                              <div className="flex flex-wrap gap-1.5">
                                {AI_QUICK_PROMPTS.map((q) => (
                                  <button
                                    key={q}
                                    type="button"
                                    onClick={() => void submitAiQuestion(q)}
                                    className="rounded-lg border border-cyan-400/25 bg-cyan-500/10 px-2.5 py-1.5 text-xs text-cyan-200 hover:bg-cyan-500/20 transition-colors text-left"
                                  >
                                    {q}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          {aiChatHistory.map((msg, i) => (
                            <div
                              key={i}
                              className={`rounded-xl p-3 text-xs leading-relaxed max-w-[90%] ${
                                msg.sender === "user"
                                  ? "ml-auto bg-[#7c5cff]/25 border border-[#7c5cff]/40 text-white"
                                  : "mr-auto bg-[#151826] border border-white/10 text-slate-200"
                              }`}
                            >
                              <span className="block text-[11px] font-bold text-cyan-300 mb-1">
                                {msg.sender === "user" ? "You" : "✦ AI Co-pilot"}
                              </span>
                              <p className="whitespace-pre-wrap">{msg.text}</p>
                            </div>
                          ))}

                          {loadingChat && (
                            <div className="mr-auto rounded-xl border border-white/10 bg-[#151826] px-3.5 py-2.5 inline-flex items-center gap-1.5">
                              <span className="ai-dot" />
                              <span className="ai-dot" />
                              <span className="ai-dot" />
                            </div>
                          )}
                          <div ref={chatEndRef} />
                        </>
                      )}
                    </div>
                  )}
                </div>

                {/* Persistent Ask AI Input Footer */}
                {transcript && (
                  <form
                    onSubmit={handleSendAiQuestion}
                    className="p-3 border-t border-white/[0.08] bg-[#0B0D17] flex items-center gap-2"
                  >
                    <label htmlFor="room-ask-ai-input" className="visually-hidden">
                      Ask AI about this meeting
                    </label>
                    <input
                      id="room-ask-ai-input"
                      type="text"
                      value={aiChatInput}
                      onChange={(e) => setAiChatInput(e.target.value)}
                      placeholder={
                        aiLanguage === "Auto"
                          ? "Ask AI Co-pilot about this call…"
                          : `Ask in ${aiLanguage}…`
                      }
                      disabled={loadingChat}
                      className="flex-1 h-10 rounded-xl border border-white/10 bg-[#151826] px-3 text-xs text-white placeholder:text-slate-500 outline-none focus:border-cyan-400"
                    />
                    <button
                      type="submit"
                      disabled={loadingChat || !aiChatInput.trim()}
                      aria-label="Send question to AI"
                      className="btn-primary h-10 w-10 p-0 rounded-xl shrink-0"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M14 5l7 7m0 0l-7 7m7-7H3" />
                      </svg>
                    </button>
                  </form>
                )}
              </div>
            )}
          </aside>
        )}
      </div>

      <style
        dangerouslySetInnerHTML={{
          __html: `
            .lk-participant-placeholder { background: transparent !important; }
            .lk-participant-placeholder svg { display: none !important; }
          `,
        }}
      />
    </div>
  );
}

export default function RoomPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center h-screen bg-[#07080F] text-cyan-400 font-display font-bold">
          Loading dSpaces Studio…
        </div>
      }
    >
      <RoomContent />
    </Suspense>
  );
}
