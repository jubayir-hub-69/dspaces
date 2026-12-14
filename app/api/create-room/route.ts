import { NextResponse } from "next/server";
import { createRoomState, getRoomState } from "../../../lib/room-store";
import { checkRateLimit, getServerSession } from "../../../lib/session";
import type { RoomMode } from "../../../lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const session = await getServerSession();
    if (!session) {
      return NextResponse.json(
        { error: "Please sign in to create a room." },
        { status: 401 }
      );
    }

    const limit = await checkRateLimit(`create_room_${session.uid}`, 20, 300);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: `Too many rooms created. Try again in ${limit.retryAfterSec}s.` },
        { status: 429 }
      );
    }

    const body = (await req.json()) as {
      room?: string;
      identity?: string;
      mode?: string;
    };
    const roomName = (body.room || "").trim();
    const displayName = (body.identity || "").trim() || "Host";
    const mode: RoomMode = body.mode === "important" ? "important" : "standard";

    if (!roomName || !/^dSpaces-[A-Za-z0-9_-]{3,24}$/i.test(roomName)) {
      return NextResponse.json({ error: "Invalid room code format." }, { status: 400 });
    }

    const existing = await getRoomState(roomName);
    if (existing?.hostId && existing.hostId !== session.uid) {
      return NextResponse.json(
        { error: "This room already has a host. Join it as a participant instead." },
        { status: 409 }
      );
    }

    // In dTelecom Cloud v4, SFU rooms are created implicitly when the first participant joins.
    const state = existing?.hostId
      ? existing
      : await createRoomState(roomName, session.uid, mode, displayName);

    return NextResponse.json({
      success: true,
      room: roomName,
      hostId: state.hostId,
      mode: state.mode,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Could not create room.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
