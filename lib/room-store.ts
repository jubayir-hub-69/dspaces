import { kvGet, kvSet } from "./kv";
import {
  formatGroupedTranscript,
  sanitizeAvatarUrl,
  type MeetingRole,
  type RoomChatMessage,
  type RoomMode,
  type RoomState,
  type TranscriptSegment,
} from "./types";

const ROOM_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
const MAX_CHAT_MESSAGES = 200;
const MAX_TRANSCRIPT_SEGMENTS = 500;
const STALE_AGENT_MS = 6 * 60 * 1000; // Auto-recover stale agentActive flag after 6 min

function roomKey(room: string) {
  return `dspaces_room_${room}`;
}

function avatarKey(userKey: string) {
  return `dspaces_avatar_${userKey.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
}

function emptyRoom(hostId: string, mode: RoomMode, hostName?: string): RoomState {
  return {
    hostId,
    hostName,
    mode,
    coHosts: [],
    speakers: [],
    avatars: {},
    transcript: "",
    transcriptSegments: [],
    chatMessages: [],
    agentActive: false,
    createdAt: Date.now(),
  };
}

export async function getRoomState(room: string): Promise<RoomState | null> {
  const state = await kvGet<RoomState>(roomKey(room));
  if (!state) return null;
  if (state.agentActive && state.agentUpdatedAt && Date.now() - state.agentUpdatedAt > STALE_AGENT_MS) {
    state.agentActive = false;
  }
  return state;
}

export async function saveRoomState(room: string, state: RoomState): Promise<RoomState> {
  await kvSet(roomKey(room), state, ROOM_TTL_SECONDS);
  return state;
}

export async function createRoomState(
  room: string,
  hostId: string,
  mode: RoomMode,
  hostName?: string
): Promise<RoomState> {
  const existing = await getRoomState(room);
  if (existing?.hostId) {
    return existing;
  }
  return saveRoomState(room, emptyRoom(hostId, mode, hostName));
}

export async function updateRoomState(
  room: string,
  patch: (current: RoomState) => RoomState | Promise<RoomState>
): Promise<RoomState> {
  const current = (await getRoomState(room)) || emptyRoom("", "standard");
  const next = await patch(current);
  return saveRoomState(room, next);
}

export async function getUserAvatar(userKey: string): Promise<string> {
  if (!userKey) return "";
  const val = await kvGet<string>(avatarKey(userKey));
  return sanitizeAvatarUrl(val);
}

export async function setUserAvatar(userKey: string, avatar: string): Promise<string> {
  const safe = sanitizeAvatarUrl(avatar);
  if (!userKey) return "";
  await kvSet(avatarKey(userKey), safe);
  return safe;
}

export function isRoomHost(state: RoomState | null, identity: string): boolean {
  return !!state?.hostId && state.hostId === identity;
}

export function isRoomCoHost(state: RoomState | null, identity: string): boolean {
  return !!state && state.coHosts.includes(identity);
}

export function isRoomManager(state: RoomState | null, identity: string): boolean {
  return isRoomHost(state, identity) || isRoomCoHost(state, identity);
}

export function roleForParticipant(
  state: RoomState | null,
  identity: string,
  important: boolean
): MeetingRole {
  if (!state) return important ? "listener" : "guest";
  if (state.hostId === identity) return important ? "supreme_host" : "host";
  if (state.coHosts.includes(identity)) return "cohost";
  if (important) {
    return state.speakers.includes(identity) ? "speaker" : "listener";
  }
  return "guest";
}

export async function appendTranscript(room: string, segment: TranscriptSegment): Promise<RoomState> {
  return updateRoomState(room, (current) => {
    const existing = current.transcriptSegments || [];
    const duplicate = existing.some(
      (s) =>
        s.speaker === segment.speaker &&
        s.text === segment.text &&
        Math.abs(s.at - segment.at) < 3000
    );
    if (duplicate) return current;
    const segments = [...existing, segment].slice(-MAX_TRANSCRIPT_SEGMENTS);
    const transcript = formatGroupedTranscript(segments);
    return { ...current, transcript, transcriptSegments: segments };
  });
}

export function chatMessageKey(msg: Pick<RoomChatMessage, "identity" | "message" | "timestamp">) {
  return `${msg.timestamp}:${msg.identity}:${msg.message}`;
}

export async function getRoomChat(room: string): Promise<RoomChatMessage[]> {
  const state = await getRoomState(room);
  return state?.chatMessages || [];
}

export async function appendChatMessage(
  room: string,
  incoming: Omit<RoomChatMessage, "id"> & { id?: string }
): Promise<RoomChatMessage[]> {
  const state = await updateRoomState(room, (current) => {
    const existing = current.chatMessages || [];
    const key = chatMessageKey(incoming);
    if (
      existing.some(
        (msg) =>
          chatMessageKey(msg) === key ||
          (incoming.id && msg.id === incoming.id) ||
          (msg.identity === incoming.identity &&
            msg.message === incoming.message &&
            Math.abs(msg.timestamp - incoming.timestamp) < 2500)
      )
    ) {
      return current;
    }
    const next: RoomChatMessage = {
      id: incoming.id || `${incoming.timestamp}-${incoming.identity}`,
      identity: incoming.identity,
      name: incoming.name || incoming.identity,
      message: incoming.message,
      timestamp: incoming.timestamp,
    };
    return { ...current, chatMessages: [...existing, next].slice(-MAX_CHAT_MESSAGES) };
  });
  return state.chatMessages || [];
}
