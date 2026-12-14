import crypto from "crypto";
import { CloudApiError, CloudClient, type RoomServiceClient } from "@dtelecom/server-sdk-js";
import { getAuthSecret } from "./session";
import { AGENT_IDENTITY, TRANSCRIPT_TOPIC, type MeetingRole } from "./types";

export { AGENT_IDENTITY, TRANSCRIPT_TOPIC, CloudApiError };

const DEFAULT_CLOUD_URL = "https://cloud.dtelecom.org";

export function getDtelecomCredentials() {
  const apiKey =
    process.env.DSPACES_MEDIA_API_KEY?.trim() ||
    process.env.DTELECOM_API_KEY?.trim() ||
    process.env.API_KEY?.trim();
  const apiSecret =
    process.env.DSPACES_MEDIA_API_SECRET?.trim() ||
    process.env.DTELECOM_API_SECRET?.trim() ||
    process.env.API_SECRET?.trim();
  const baseUrl = (
    process.env.DSPACES_MEDIA_CLOUD_URL?.trim() ||
    process.env.DTELECOM_CLOUD_URL?.trim() ||
    DEFAULT_CLOUD_URL
  ).replace(/\/+$/, "");

  if (!apiKey || !apiSecret) {
    throw new Error(
      "Missing real-time media network API credentials in environment variables."
    );
  }
  return { apiKey, apiSecret, baseUrl };
}

export function getCloudClient(): CloudClient {
  const { apiKey, apiSecret, baseUrl } = getDtelecomCredentials();
  return new CloudClient({
    apiKey,
    apiSecret,
    baseUrl,
  });
}

export function getRoomService(): RoomServiceClient {
  return getCloudClient().roomService();
}

export function clientIpFromRequest(req: Request): string | undefined {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realIp = req.headers.get("x-real-ip")?.trim();
  const ip = forwarded || realIp;
  if (
    !ip ||
    ip === "127.0.0.1" ||
    ip === "::1" ||
    ip.startsWith("10.") ||
    ip.startsWith("192.168.") ||
    ip.startsWith("172.16.")
  ) {
    return undefined;
  }
  return ip;
}

export function formatDtelecomError(error: unknown): { message: string; status: number } {
  if (error instanceof CloudApiError) {
    switch (error.code) {
      case "insufficient_balance":
        return {
          message: "dSpaces media credits are insufficient. Please check your project quota.",
          status: 402,
        };
      case "concurrency_limit":
        return {
          message: "Concurrent participant limit reached on your dSpaces plan.",
          status: 429,
        };
      case "room_participant_limit":
        return {
          message: "This room has reached the maximum participant limit.",
          status: 403,
        };
      case "rate_limited":
        return {
          message: "Too many requests to the dSpaces media network. Please try again in a moment.",
          status: 429,
        };
      case "nodes_unavailable":
      case "registry_sync_pending":
        return {
          message: "No dSpaces media node is available right now. Please retry shortly.",
          status: 503,
        };
      default:
        return {
          message: `dSpaces media service error (${error.code || error.status}).`,
          status: error.status >= 400 && error.status < 600 ? error.status : 502,
        };
    }
  }
  const message = error instanceof Error ? error.message : "Unknown media network error";
  return { message, status: 500 };
}

export async function mintRoomToken(options: {
  room: string;
  identity: string;
  name?: string;
  metadata?: string;
  canPublish: boolean;
  roomAdmin?: boolean;
  canPublishData?: boolean;
  canSubscribe?: boolean;
  clientIp?: string;
  ttl?: number | string;
}) {
  const cloud = getCloudClient();
  const webhookUrl = process.env.WEBHOOK_URL?.trim();
  const result = await cloud.createToken({
    room: options.room,
    identity: options.identity,
    name: options.name || options.identity,
    metadata: options.metadata,
    ttl: options.ttl || "6h",
    clientIp: options.clientIp,
    ...(webhookUrl ? { webhookUrls: [webhookUrl] } : {}),
    grants: {
      canPublish: options.canPublish,
      canSubscribe: options.canSubscribe !== false,
      canPublishData: options.canPublishData !== false,
      roomAdmin: options.roomAdmin === true,
    },
  });

  return {
    token: result.token,
    wsUrl: result.wsUrl,
    fallbackUrls:
      Array.isArray(result.fallbackUrls) && result.fallbackUrls.length > 0
        ? result.fallbackUrls
        : [result.wsUrl],
    sessionId: result.sessionId,
    region: result.region || "",
    expiresAt:
      result.expiresAt instanceof Date
        ? result.expiresAt.toISOString()
        : String(result.expiresAt || ""),
  };
}

export async function extendRoomToken(sessionId: string, additional: number | string = "2h") {
  const cloud = getCloudClient();
  const res = await cloud.extendToken(sessionId, additional);
  return {
    token: res.token,
    wsUrl: res.wsUrl,
    fallbackUrls:
      Array.isArray(res.fallbackUrls) && res.fallbackUrls.length > 0
        ? res.fallbackUrls
        : [res.wsUrl],
    region: res.region || "",
    expiresAt:
      res.expiresAt instanceof Date ? res.expiresAt.toISOString() : String(res.expiresAt || ""),
  };
}

export async function createCloudSttSession(options: {
  language?: string;
  duration?: number | string;
  webrtcSessionId?: string;
}) {
  const cloud = getCloudClient();
  const langMap: Record<string, string> = {
    Auto: "auto",
    English: "en",
    Bengali: "bn",
    Hindi: "hi",
    Spanish: "es",
    Arabic: "ar",
    French: "fr",
  };
  const mappedLang =
    options.language && langMap[options.language]
      ? langMap[options.language]
      : options.language?.toLowerCase() || "auto";

  const session = await cloud.stt.createSession({
    duration: options.duration || "30m",
    language: mappedLang,
    ...(options.webrtcSessionId ? { webrtcSessionId: options.webrtcSessionId } : {}),
  });

  return {
    sessionId: session.sessionId,
    token: session.token,
    serverUrl: session.serverUrl,
    streamUrl: session.streamUrl,
    language: mappedLang,
    expiresAt:
      session.expiresAt instanceof Date
        ? session.expiresAt.toISOString()
        : String(session.expiresAt || ""),
  };
}

export async function extendCloudSttSession(sessionId: string, additional: number | string = "30m") {
  const cloud = getCloudClient();
  const res = await cloud.stt.extend(sessionId, additional);
  return {
    token: res.token,
    expiresAt:
      res.expiresAt instanceof Date ? res.expiresAt.toISOString() : String(res.expiresAt || ""),
  };
}

/**
 * Signed application-level room authorization token (HMAC-SHA256) used to authenticate
 * backend moderation, chat persistence, STT session minting, and token extension calls
 * without relying on removed v3 TokenVerifier or mutable client fields.
 */
export type RoomAuthClaims = {
  room: string;
  identity: string;
  name: string;
  role: MeetingRole;
  roomAdmin: boolean;
  sessionId?: string;
  exp: number;
};

function signRoomClaims(encoded: string): string {
  return crypto
    .createHmac("sha256", getAuthSecret())
    .update(`room_auth:${encoded}`)
    .digest("base64url");
}

export function createRoomAuthToken(
  claims: Omit<RoomAuthClaims, "exp">,
  ttlSeconds = 60 * 60 * 8
): string {
  const payload: RoomAuthClaims = {
    ...claims,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${encoded}.${signRoomClaims(encoded)}`;
}

export function bearerToken(req: Request): string | null {
  const header = req.headers.get("authorization") || req.headers.get("Authorization") || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

export function verifyRoomParticipant(token: string, room: string): RoomAuthClaims {
  const dot = token.indexOf(".");
  if (dot <= 0) {
    throw new Error("Invalid room authorization token.");
  }
  const encoded = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = signRoomClaims(encoded);
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new Error("Room authorization signature verification failed.");
  }
  const claims = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as RoomAuthClaims;
  if (!claims?.identity || !claims?.room) {
    throw new Error("Room token is missing required claims.");
  }
  if (claims.exp <= Math.floor(Date.now() / 1000)) {
    throw new Error("Room authorization token has expired.");
  }
  if (room && claims.room !== room) {
    throw new Error("Token is not valid for this room.");
  }
  return claims;
}
