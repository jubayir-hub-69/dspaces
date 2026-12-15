import crypto from "crypto";
import { NextResponse } from "next/server";
import { clientIpFromRequest } from "../../../lib/dtelecom";
import { createRoomState, getRoomState } from "../../../lib/room-store";
import { checkRateLimit, getServerSession } from "../../../lib/session";
import type { RoomMode } from "../../../lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const session = await getServerSession();
    const clientIp = clientIpFromRequest(req);

    const body = (await req.json()) as {
      room?: string;
      identity?: string;
      mode?: string;
    };
    const roomName = (body.room || "").trim();
    const displayName = (body.identity || "").trim().slice(0, 64) || (session ? "Host" : "Guest");
    const mode: RoomMode = body.mode === "important" ? "important" : "standard";

    // Important Spaces calls strictly require an authenticated Email or Solana Wallet session.
    if (mode === "important" && !session) {
      return NextResponse.json(
        {
          error: "Sign in with Email or Solana Wallet to start an Important Spaces call.",
          requiresAuth: true,
        },
        { status: 401 }
      );
    }

    const rateKey = session
      ? `create_room_${session.uid}`
      : `create_room_guest_${clientIp || "local"}`;
    const limit = await checkRateLimit(rateKey, session ? 20 : 15, 300);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: `Too many rooms created. Try again in ${limit.retryAfterSec}s.` },
        { status: 429 }
      );
    }

    if (!roomName || !/^dSpaces-[A-Za-z0-9_-]{3,24}$/i.test(roomName)) {
      return NextResponse.json({ error: "Invalid room code format." }, { status: 400 });
    }

    const existing = await getRoomState(roomName);
    if (existing?.mode === "important" && !session) {
      return NextResponse.json(
        {
          error: "This is a protected Important Spaces call. Sign in with Email or Wallet to access it.",
          requiresAuth: true,
        },
        { status: 401 }
      );
    }

    if (existing?.hostId && (!session || existing.hostId !== session.uid)) {
      return NextResponse.json(
        { error: "This room already has a host. Join it as a participant instead." },
        { status: 409 }
      );
    }

    // SFU rooms are created implicitly when the first participant joins.
    const hostUid = session ? session.uid : `guest_room_${crypto.randomBytes(6).toString("hex")}`;
    const state = existing?.hostId
      ? existing
      : await createRoomState(roomName, hostUid, mode, displayName);

    return NextResponse.json({
      success: true,
      room: roomName,
      hostId: state.hostId,
      mode: state.mode,
      isGuest: !session,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Could not create room.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
