"use client";

import * as React from "react";
import {
  Chat,
  ControlBar,
  FocusLayout,
  FocusLayoutContainer,
  LayoutContextProvider,
  ConnectionStateToast,
  TrackLoop,
  useTracks,
  usePinnedTracks,
  useCreateLayoutContext,
  ParticipantTileWrapper,
  type VideoConferenceProps,
} from "@dtelecom/components-react";
import {
  isEqualTrackRef,
  isTrackReference,
  log,
  type TrackReferenceOrPlaceholder,
  type WidgetState,
} from "@dtelecom/components-core";
import { RemoteTrackPublication, RoomEvent, Track, VideoQuality } from "@dtelecom/livekit-client";
import { IdentifiedChatEntry } from "./IdentifiedChatEntry";
import { usePersistentChat } from "./PersistentChat";
import { isAiAgent } from "../lib/types";

const MOBILE_CHAT_SHELL =
  "max-md:absolute max-md:inset-x-0 max-md:bottom-[4.75rem] max-md:z-50 max-md:flex max-md:h-[75dvh] max-md:max-h-[calc(100%-5.25rem)] max-md:w-full max-md:max-w-full max-md:flex-col max-md:overflow-hidden max-md:rounded-t-2xl max-md:border max-md:border-white/10 max-md:bg-[#0b1220] max-md:shadow-2xl md:relative md:contents";

const ROOM_TRACK_EVENTS = [
  RoomEvent.ActiveSpeakersChanged,
  RoomEvent.ParticipantConnected,
  RoomEvent.ParticipantDisconnected,
  RoomEvent.TrackMuted,
  RoomEvent.TrackUnmuted,
  RoomEvent.TrackPublished,
  RoomEvent.TrackUnpublished,
  RoomEvent.TrackSubscribed,
  RoomEvent.TrackUnsubscribed,
  RoomEvent.LocalTrackPublished,
  RoomEvent.LocalTrackUnpublished,
];

function computeResponsiveGrid(
  width: number,
  height: number,
  count: number
): { cols: number; rows: number } {
  if (count <= 1) return { cols: 1, rows: 1 };

  // Mobile portrait / narrow viewport (e.g. 390x844 -> stage ~366x680)
  if (width < 640) {
    if (count === 2) return height < 420 ? { cols: 2, rows: 1 } : { cols: 1, rows: 2 };
    if (count <= 4) return { cols: 2, rows: 2 };
    return height < 440 ? { cols: 2, rows: 2 } : { cols: 2, rows: 3 };
  }

  // Tablet or laptop with side drawer open (640-959px)
  if (width < 960) {
    if (count === 2) return { cols: 2, rows: 1 };
    if (count <= 4) return { cols: 2, rows: 2 };
    if (count <= 6) return { cols: 3, rows: 2 };
    return height < 480 ? { cols: 3, rows: 2 } : { cols: 3, rows: 3 };
  }

  // Laptop (960-1439px, e.g. 1280x800) — cap at 4x3 (12/page) so tiles stay crisp
  if (width < 1440) {
    if (count === 2) return { cols: 2, rows: 1 };
    if (count <= 4) return { cols: 2, rows: 2 };
    if (count <= 6) return { cols: 3, rows: 2 };
    if (count <= 9) return { cols: 3, rows: 3 };
    return height < 520 ? { cols: 4, rows: 2 } : { cols: 4, rows: 3 };
  }

  // Large desktop (>= 1440px)
  if (count === 2) return { cols: 2, rows: 1 };
  if (count <= 4) return { cols: 2, rows: 2 };
  if (count <= 6) return { cols: 3, rows: 2 };
  if (count <= 9) return { cols: 3, rows: 3 };
  if (count <= 12) return { cols: 4, rows: 3 };
  return height >= 740 ? { cols: 4, rows: 4 } : { cols: 4, rows: 3 };
}

type ChatControlHandle = {
  openChat: () => void;
  closeChat: () => void;
};

type RoomVideoConferenceProps = VideoConferenceProps & {
  roomId?: string;
  token?: string;
  onChatOpenChange?: (open: boolean) => void;
  chatControlRef?: React.MutableRefObject<ChatControlHandle | null>;
};

/**
 * LiveKit VideoConference with responsive 10-20 participant pagination,
 * clean screen-share FocusLayout pin/unpin, scrollable participant rail,
 * and mobile chat overlay with close header.
 */
export function RoomVideoConference({
  chatMessageFormatter,
  onKick,
  onMute,
  isAdmin,
  localIdentity,
  gridLayouts: _gridLayouts,
  chatContext,
  languageOptions,
  supportedChatMessageTypes,
  chatWidgetState,
  roomId = "",
  token = "",
  onChatOpenChange,
  chatControlRef,
  ...props
}: RoomVideoConferenceProps) {
  const [widgetState, setWidgetState] = React.useState<WidgetState>({
    showChat: false,
    unreadMessages: 0,
    unreadTranscriptions: 0,
    ...chatWidgetState,
  });
  const prevShowChatRef = React.useRef(!!widgetState.showChat);
  const onChatOpenChangeRef = React.useRef(onChatOpenChange);
  onChatOpenChangeRef.current = onChatOpenChange;
  const [currentPage, setCurrentPage] = React.useState(1);
  const [stageSize, setStageSize] = React.useState<{ width: number; height: number }>(() => ({
    width: typeof window !== "undefined" ? window.innerWidth : 1280,
    height: typeof window !== "undefined" ? Math.max(320, window.innerHeight - 140) : 660,
  }));

  const stageRef = React.useRef<HTMLDivElement | null>(null);
  const touchStartXRef = React.useRef<number | null>(null);
  const lastAutoPinnedSidRef = React.useRef<string | null>(null);

  const persistedChat = usePersistentChat(roomId, token);
  const resolvedChatContext = chatContext || persistedChat;

  const tracks = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: true },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ],
    { updateOnlyOn: ROOM_TRACK_EVENTS }
  );

  const visibleTracks = React.useMemo(
    () => tracks.filter((track) => !isAiAgent(track.participant)),
    [tracks]
  );

  const widgetUpdate = React.useCallback((state: WidgetState) => {
    log.debug("updating widget state", state);
    setWidgetState(state);
    const nextOpen = !!state.showChat;
    if (nextOpen !== prevShowChatRef.current) {
      prevShowChatRef.current = nextOpen;
      onChatOpenChangeRef.current?.(nextOpen);
    }
  }, []);

  const layoutContext = useCreateLayoutContext({ initialWidgetState: widgetState });

  React.useEffect(() => {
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

  const screenShareTracks = React.useMemo(
    () =>
      visibleTracks
        .filter(isTrackReference)
        .filter((track) => track.publication.source === Track.Source.ScreenShare),
    [visibleTracks]
  );

  const focusTrack = usePinnedTracks(layoutContext)?.[0];
  const focusTrackExists = React.useMemo(
    () => (focusTrack ? visibleTracks.some((track) => isEqualTrackRef(focusTrack, track)) : false),
    [focusTrack, visibleTracks]
  );
  const activeFocusTrack = focusTrackExists ? focusTrack : undefined;

  const carouselTracks = React.useMemo(
    () =>
      visibleTracks.filter((track) => {
        if (activeFocusTrack && isEqualTrackRef(activeFocusTrack, track)) {
          return false;
        }
        return true;
      }),
    [activeFocusTrack, visibleTracks]
  );

  const tracksWithTrackReference = React.useMemo(
    () => visibleTracks.filter(isTrackReference),
    [visibleTracks]
  );
  const enabledVisibleTracks = React.useMemo(
    () =>
      tracksWithTrackReference.filter(
        (t) => t.publication.isEnabled && t.publication.track?.attachedElements[0]
      ),
    [tracksWithTrackReference]
  );

  // Measure actual available stage area (adapts when AI/Chat drawers open or viewport resizes)
  React.useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const sync = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize((prev) =>
          Math.abs(prev.width - rect.width) > 4 || Math.abs(prev.height - rect.height) > 4
            ? { width: rect.width, height: rect.height }
            : prev
        );
      }
    };
    sync();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", sync);
      return () => window.removeEventListener("resize", sync);
    }
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [activeFocusTrack]);

  // Responsive grid sizing & pagination for 10-20 participants (direct CSS grid + TrackLoop; avoids SDK double-pagination bugs)
  const { cols: maxCols, rows: maxRows } = React.useMemo(
    () => computeResponsiveGrid(stageSize.width, stageSize.height, visibleTracks.length),
    [stageSize.width, stageSize.height, visibleTracks.length]
  );
  const pageSize = Math.max(1, maxCols * maxRows);
  const totalPages = Math.max(1, Math.ceil(visibleTracks.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);

  React.useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const pageTracks = React.useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return visibleTracks.slice(start, start + pageSize);
  }, [pageSize, safePage, visibleTracks]);

  const pageGrid = React.useMemo(
    () => computeResponsiveGrid(stageSize.width, stageSize.height, pageTracks.length),
    [stageSize.width, stageSize.height, pageTracks.length]
  );

  const gridDensity =
    pageTracks.length >= 9 ? "dense" : pageTracks.length >= 5 ? "compact" : "normal";

  const pickTrackQuality = React.useCallback(() => {
    if (activeFocusTrack) {
      return VideoQuality.LOW;
    }
    if (enabledVisibleTracks.length > 6 || visibleTracks.length > 6) {
      return VideoQuality.LOW;
    }
    if (enabledVisibleTracks.length > 3) {
      return VideoQuality.MEDIUM;
    }
    return VideoQuality.HIGH;
  }, [activeFocusTrack, enabledVisibleTracks.length, visibleTracks.length]);

  const updateTracksQuality = React.useCallback(() => {
    let tracksToUpdate: TrackReferenceOrPlaceholder[] = tracksWithTrackReference;
    if (activeFocusTrack) {
      tracksToUpdate = carouselTracks;
      if (activeFocusTrack.publication instanceof RemoteTrackPublication) {
        activeFocusTrack.publication.setVideoQuality(VideoQuality.HIGH);
      }
    }

    const targetQuality = pickTrackQuality();
    tracksToUpdate.forEach((t) => {
      if (t.publication instanceof RemoteTrackPublication) {
        t.publication.setVideoQuality(targetQuality);
      }
    });
  }, [activeFocusTrack, carouselTracks, pickTrackQuality, tracksWithTrackReference]);

  // Auto-pin newly started screen shares, cleanly unpin on stop or participant disconnect
  const screenShareKey = screenShareTracks
    .map((ref) => `${ref.participant.identity}:${ref.publication.trackSid}`)
    .join("|");
  const enabledTrackKey = enabledVisibleTracks
    .map((ref) => ref.publication.trackSid)
    .join("|");

  React.useEffect(() => {
    if (screenShareTracks.length > 0) {
      const primary = screenShareTracks[0];
      const primaryId = `${primary.participant.identity}:${primary.publication.trackSid || "screen"}`;
      if (lastAutoPinnedSidRef.current !== primaryId) {
        lastAutoPinnedSidRef.current = primaryId;
        layoutContext.pin.dispatch?.({ msg: "set_pin", trackReference: primary });
      }
    } else {
      lastAutoPinnedSidRef.current = null;
      if (
        focusTrack &&
        (focusTrack.source === Track.Source.ScreenShare ||
          !focusTrackExists ||
          visibleTracks.length <= 1)
      ) {
        layoutContext.pin.dispatch?.({ msg: "clear_pin" });
      }
    }

    if (focusTrack && !focusTrackExists) {
      layoutContext.pin.dispatch?.({ msg: "clear_pin" });
    }

    updateTracksQuality();
  }, [
    screenShareKey,
    enabledTrackKey,
    tracksWithTrackReference.length,
    visibleTracks.length,
    focusTrack?.publication?.trackSid,
    focusTrack?.source,
    focusTrackExists,
    layoutContext.pin,
    screenShareTracks,
    focusTrack,
    updateTracksQuality,
  ]);

  const showGridLayout = !activeFocusTrack;
  const focusedLabel = activeFocusTrack
    ? (activeFocusTrack.participant.name || activeFocusTrack.participant.identity || "Participant")
        .replace(/\s*\(You\)\s*$/i, "")
        .trim()
    : "";
  const isFocusedScreenShare = activeFocusTrack?.source === Track.Source.ScreenShare;

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (totalPages <= 1) return;
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (totalPages <= 1 || touchStartXRef.current == null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
    const delta = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (delta < -48) {
      setCurrentPage((p) => Math.min(totalPages, p + 1));
    } else if (delta > 48) {
      setCurrentPage((p) => Math.max(1, p - 1));
    }
  };

  return (
    <div className="lk-video-conference h-full w-full min-h-0" {...props}>
      <LayoutContextProvider value={layoutContext} onWidgetChange={widgetUpdate}>
        <div className="lk-video-conference-inner">
          {showGridLayout ? (
            <div
              ref={stageRef}
              data-grid-density={gridDensity}
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
              className="lk-grid-layout-wrapper h-full w-full min-h-0"
            >
              {screenShareTracks.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    layoutContext.pin.dispatch?.({
                      msg: "set_pin",
                      trackReference: screenShareTracks[0],
                    })
                  }
                  className="absolute top-3 right-3 z-20 inline-flex items-center gap-1.5 rounded-full border border-cyan-400/45 bg-[#0E1019]/90 px-3 py-1.5 text-xs font-semibold text-cyan-200 shadow-lg backdrop-blur-xl hover:bg-cyan-500/20 transition-colors"
                >
                  <span aria-hidden="true">🖥️</span>
                  <span>View shared screen</span>
                </button>
              )}

              <div
                className="lk-grid-layout"
                style={
                  {
                    "--lk-col-count": String(pageGrid.cols),
                    "--lk-row-count": String(pageGrid.rows),
                  } as React.CSSProperties
                }
              >
                <TrackLoop tracks={pageTracks}>
                  <ParticipantTileWrapper
                    onKick={onKick}
                    onMute={onMute}
                    localIdentity={localIdentity}
                  />
                </TrackLoop>
              </div>
            </div>
          ) : (
            <div ref={stageRef} className="lk-focus-layout-wrapper h-full w-full min-h-0">
              <div className="absolute top-3 left-3 z-20 flex items-center gap-2 rounded-full border border-white/15 bg-[#0E1019]/85 px-3 py-1 text-xs font-semibold text-slate-100 backdrop-blur-xl shadow-lg max-w-[calc(100%-1.5rem)]">
                <span className="truncate">
                  {isFocusedScreenShare
                    ? `🖥️ ${focusedLabel} is sharing screen`
                    : `📌 ${focusedLabel}`}
                </span>
                <button
                  type="button"
                  onClick={() => layoutContext.pin.dispatch?.({ msg: "clear_pin" })}
                  className="rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-cyan-200 hover:bg-white/20 shrink-0 transition-colors"
                >
                  Grid
                </button>
              </div>

              <FocusLayoutContainer>
                <FocusLayout track={activeFocusTrack} />
                {carouselTracks.length > 0 && (
                  <aside
                    className="dspaces-participant-rail"
                    aria-label={`Other participants (${carouselTracks.length})`}
                  >
                    <TrackLoop tracks={carouselTracks}>
                      <ParticipantTileWrapper
                        onKick={onKick}
                        onMute={onMute}
                        localIdentity={localIdentity}
                      />
                    </TrackLoop>
                  </aside>
                )}
              </FocusLayoutContainer>
            </div>
          )}

          {showGridLayout && totalPages > 1 && (
            <nav
              aria-label="Participant pages"
              className="dspaces-grid-pager flex-none flex items-center justify-center gap-2 px-3 py-1 z-20"
            >
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={safePage <= 1}
                aria-label="Previous page of participants"
                className="inline-flex h-8 items-center justify-center rounded-full border border-white/15 bg-[#0E1019]/90 px-3 text-xs font-semibold text-slate-100 hover:border-cyan-400/40 disabled:opacity-35 transition-colors"
              >
                ← Prev
              </button>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#0E1019]/85 px-3 py-1 text-xs font-medium text-slate-300">
                <span className="font-mono text-white">
                  {safePage} / {totalPages}
                </span>
                <span className="text-slate-500">·</span>
                <span>{visibleTracks.length} in call</span>
              </div>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage >= totalPages}
                aria-label="Next page of participants"
                className="inline-flex h-8 items-center justify-center rounded-full border border-white/15 bg-[#0E1019]/90 px-3 text-xs font-semibold text-slate-100 hover:border-cyan-400/40 disabled:opacity-35 transition-colors"
              >
                Next →
              </button>
            </nav>
          )}

          <ControlBar isAdmin={isAdmin} controls={{ chat: true }} />
        </div>
        <div className={widgetState.showChat ? MOBILE_CHAT_SHELL : "hidden md:contents"}>
          {widgetState.showChat && (
            <div className="md:hidden flex-none flex items-center justify-between px-4 py-2.5 border-b border-white/10 bg-[#0E1019]">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-200">
                💬 Room Chat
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
          <Chat
            chatContext={resolvedChatContext}
            style={{ display: widgetState.showChat ? "flex" : "none" }}
            messageFormatter={chatMessageFormatter}
            languageOptions={languageOptions}
            supportedChatMessageTypes={supportedChatMessageTypes}
          >
            <IdentifiedChatEntry />
          </Chat>
        </div>
      </LayoutContextProvider>
      <ConnectionStateToast />
    </div>
  );
}
