import crypto from "crypto";
import { NextResponse } from "next/server";
import { bearerToken, verifyRoomParticipant } from "../../../lib/dtelecom";
import { kvAppendToPrefix, kvGet, kvListByPrefix } from "../../../lib/kv";
import { getRoomChat } from "../../../lib/room-store";
import type { RoomChatMessage } from "../../../lib/types";

export const dynamic = "force-dynamic";

const CHAT_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
const MAX_CHAT_MESSAGES = 200;

function safeRoomKey(room: string): string {
  return room.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 128);
}

function chatPrefix(room: string): string {
  return `room_chat_msg_${safeRoomKey(room)}/`;
}

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64);
}

function mergeAndSortMessages(lists: RoomChatMessage[][]): RoomChatMessage[] {
  const flat: RoomChatMessage[] = [];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const msg of list) {
      if (!msg || typeof msg.message !== "string" || !msg.message.trim()) continue;
      flat.push({
        id: msg.id || `${msg.timestamp}-${msg.identity}`,
        identity: msg.identity || "",
        name: msg.name || msg.identity || "Guest",
        message: msg.message,
        timestamp: typeof msg.timestamp === "number" && Number.isFinite(msg.timestamp) ? msg.timestamp : 0,
      });
    }
  }

  flat.sort((a, b) => a.timestamp - b.timestamp || a.id.localeCompare(b.id));

  const seenIds = new Set<string>();
  const deduped: RoomChatMessage[] = [];
  for (const msg of flat) {
    if (seenIds.has(msg.id)) continue;
    const isNearDuplicate = deduped.some(
      (existing) =>
        existing.identity === msg.identity &&
        existing.message === msg.message &&
        Math.abs(existing.timestamp - msg.timestamp) < 2000
    );
    if (isNearDuplicate) continue;
    seenIds.add(msg.id);
    deduped.push(msg);
  }

  return deduped.slice(-MAX_CHAT_MESSAGES);
}

async function listRoomChatMessages(room: string): Promise<RoomChatMessage[]> {
  const prefix = chatPrefix(room);
  const legacyKey = `room_chat_${safeRoomKey(room)}`;
  const [prefixEntries, legacyRoomStateEntries, legacySingleKeyEntries] = await Promise.all([
    kvListByPrefix<RoomChatMessage>(prefix, MAX_CHAT_MESSAGES),
    getRoomChat(room).catch(() => [] as RoomChatMessage[]),
    kvGet<RoomChatMessage[]>(legacyKey).catch(() => null),
  ]);
  return mergeAndSortMessages([
    legacyRoomStateEntries || [],
    Array.isArray(legacySingleKeyEntries) ? legacySingleKeyEntries : [],
    prefixEntries || [],
  ]);
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const room = (url.searchParams.get("room") || "").trim();
  const token = bearerToken(req);
  if (!room || !token) {
    return NextResponse.json({ error: "room and bearer token are required" }, { status: 400 });
  }
  try {
    verifyRoomParticipant(token, room);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Invalid token";
    return NextResponse.json({ error: message }, { status: 401 });
  }
  const messages = await listRoomChatMessages(room);
  return NextResponse.json({ success: true, messages });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      room?: string;
      name?: string;
      message?: string;
      timestamp?: number;
      id?: string;
    };
    const room = (body.room || "").trim();
    const token = bearerToken(req);
    if (!room || !token) {
      return NextResponse.json({ error: "room and bearer token are required" }, { status: 400 });
    }

    let participant;
    try {
      participant = verifyRoomParticipant(token, room);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Invalid token";
      return NextResponse.json({ error: message }, { status: 401 });
    }

    const message = (body.message || "").trim().slice(0, 2000);
    if (!message) {
      return NextResponse.json({ error: "message is required" }, { status: 400 });
    }

    const timestamp =
      typeof body.timestamp === "number" && Number.isFinite(body.timestamp) && body.timestamp > 0
        ? Math.floor(body.timestamp)
        : Date.now();
    const msgId =
      (body.id ? sanitizeId(body.id) : "") ||
      `${timestamp}_${crypto.randomBytes(6).toString("hex")}`;

    const entry: RoomChatMessage = {
      id: msgId,
      identity: participant.identity,
      name: (body.name || participant.name || participant.identity).trim().slice(0, 64),
      message,
      timestamp,
    };

    const itemKey = `${String(timestamp).padStart(16, "0")}_${msgId}`;
    await kvAppendToPrefix(chatPrefix(room), itemKey, entry, {
      ttlSeconds: CHAT_TTL_SECONDS,
      maxItems: MAX_CHAT_MESSAGES,
    });

    return NextResponse.json({ success: true, message: entry, messages: [entry] });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
