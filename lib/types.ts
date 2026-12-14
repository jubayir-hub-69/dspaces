export const AGENT_IDENTITY = "ai_agent";
export const TRANSCRIPT_TOPIC = "dspaces-transcript";
export const CHAT_TOPIC = "lk-chat-topic";
export const CHAT_TRANSCRIPTION_TOPIC = "lk-transcription-topic";

export type RoomMode = "standard" | "important";

export type MeetingRole = "host" | "guest" | "supreme_host" | "cohost" | "speaker" | "listener";

export type ParticipantMeta = {
  role: MeetingRole;
  isCoHost: boolean;
  avatar?: string;
  userId?: string;
};

export type TranscriptSegment = {
  speaker: string;
  text: string;
  at: number;
  isFinal: boolean;
};

export type RoomChatMessage = {
  id: string;
  identity: string;
  name: string;
  message: string;
  timestamp: number;
};

export type RoomState = {
  /** Stable authenticated user ID (uid) of the room creator/host. */
  hostId: string;
  /** Display name of the room host (for UI display only, never sole authorization). */
  hostName?: string;
  mode: RoomMode;
  coHosts: string[];
  speakers: string[];
  avatars: Record<string, string>;
  transcript: string;
  transcriptSegments: TranscriptSegment[];
  chatMessages: RoomChatMessage[];
  agentActive: boolean;
  agentUpdatedAt?: number;
  createdAt: number;
};

export function sanitizeAvatarUrl(url?: string | null): string {
  if (!url || typeof url !== "string") return "";
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 500_000) return "";
  // Strictly disallow quotes, angle brackets, or whitespace that could break attributes.
  if (/["'<>\\\s]/.test(trimmed)) return "";
  if (/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    return "";
  }
  return "";
}

export function parseParticipantMeta(raw?: string | null): ParticipantMeta {
  try {
    const parsed = JSON.parse(raw || "{}") as Partial<ParticipantMeta> & {
      isCoHost?: boolean;
      role?: string;
    };
    const isCoHost = parsed.isCoHost === true || parsed.role === "cohost";
    const role = parsed.role;
    const valid: MeetingRole[] = ["host", "guest", "supreme_host", "cohost", "speaker", "listener"];
    const safeRole: MeetingRole = valid.includes(role as MeetingRole)
      ? (role as MeetingRole)
      : isCoHost
        ? "cohost"
        : "guest";
    return {
      role: safeRole,
      isCoHost,
      avatar: sanitizeAvatarUrl(parsed.avatar) || undefined,
      userId: typeof parsed.userId === "string" ? parsed.userId : undefined,
    };
  } catch {
    return { role: "guest", isCoHost: false };
  }
}

export function serializeParticipantMeta(meta: ParticipantMeta): string {
  const safeAvatar = sanitizeAvatarUrl(meta.avatar);
  // Keep LiveKit JWT metadata compact (< 4KB); oversized avatars sync via /api/sync-avatar.
  const compactAvatar = safeAvatar.length <= 2048 ? safeAvatar : "";
  return JSON.stringify({
    role: meta.role,
    isCoHost: meta.isCoHost === true,
    avatar: compactAvatar,
    ...(meta.userId ? { userId: meta.userId } : {}),
  });
}

export function isHostRole(role?: string | null): boolean {
  return role === "host" || role === "supreme_host";
}

export function isManagerRole(role?: string | null): boolean {
  return isHostRole(role) || role === "cohost";
}

export function isAiAgent(participant?: {
  identity?: string | null;
  name?: string | null;
  metadata?: string | null;
} | null): boolean {
  if (!participant) return false;
  const identity = (participant.identity || "").trim().toLowerCase();
  const name = (participant.name || "").trim().toLowerCase();
  if (
    identity === AGENT_IDENTITY ||
    identity === "agent" ||
    identity.includes("ai_agent") ||
    identity.includes("ai-agent")
  ) {
    return true;
  }
  if (name === "dspaces ai agent" || name.includes("dspaces ai") || name === "ai agent") {
    return true;
  }
  try {
    const meta = JSON.parse(participant.metadata || "{}") as { agent?: boolean };
    if (meta.agent === true) return true;
  } catch {
    // Metadata is optional and may not be JSON.
  }
  return false;
}

function speakersMatch(a?: string, b?: string) {
  return (a || "").trim().toLowerCase() === (b || "").trim().toLowerCase();
}

function joinUtterance(prev: string, next: string) {
  const left = prev.trim();
  const right = next.trim();
  if (!left) return right;
  if (!right) return left;
  if (left.endsWith(right) || left.endsWith(`${right}.`)) return left;
  if (right.startsWith(left)) return right;

  const leftWords = left.split(/\s+/);
  const rightWords = right.split(/\s+/);
  const max = Math.min(8, leftWords.length, rightWords.length);
  for (let n = max; n >= 1; n--) {
    const suffix = leftWords.slice(-n).join(" ").toLowerCase();
    const prefix = rightWords.slice(0, n).join(" ").toLowerCase();
    if (suffix === prefix) {
      return `${leftWords.join(" ")} ${rightWords.slice(n).join(" ")}`.replace(/\s+/g, " ").trim();
    }
  }
  return `${left} ${right}`.replace(/\s+/g, " ").trim();
}

export function formatGroupedTranscript(segments: TranscriptSegment[]): string {
  const groups: Array<{ speaker: string; text: string }> = [];
  for (const segment of segments) {
    const speaker = (segment.speaker || "Participant").trim();
    const text = (segment.text || "").trim();
    if (!text || segment.isFinal === false) continue;
    const last = groups[groups.length - 1];
    if (last && speakersMatch(last.speaker, speaker)) {
      last.text = joinUtterance(last.text, text);
    } else {
      groups.push({ speaker, text });
    }
  }
  return groups.map((group) => `${group.speaker}: ${group.text}`).join("\n");
}

export function appendGroupedTranscript(existing: string, speaker: string, text: string): string {
  const who = (speaker || "Participant").trim();
  const next = (text || "").trim();
  if (!next) return (existing || "").trim();
  const current = (existing || "").trim();
  if (!current) return `${who}: ${next}`;

  const blocks = current.split(/\n+/);
  const last = blocks[blocks.length - 1] || "";
  const match = last.match(/^([^:\n]+):\s*([\s\S]*)$/);
  if (match && speakersMatch(match[1], who)) {
    const merged = joinUtterance(match[2], next);
    blocks[blocks.length - 1] = `${match[1].trim()}: ${merged}`;
    return blocks.join("\n");
  }
  return `${current}\n${who}: ${next}`;
}
