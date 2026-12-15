import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  clientIpFromRequest,
  createRoomAuthToken,
  formatDtelecomError,
  mintRoomToken,
} from "../../../lib/dtelecom";
import { findAccountRecord } from "../../../lib/identity-store";
import { getRoomState, getUserAvatar, roleForParticipant } from "../../../lib/room-store";
import { checkRateLimit, getServerSession } from "../../../lib/session";
import { sanitizeAvatarUrl, serializeParticipantMeta, type MeetingRole } from "../../../lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const session = await getServerSession();
    const clientIp = clientIpFromRequest(req);
    const rateKey = session ? `token_${session.uid}` : `token_ip_${clientIp || "local"}`;
    const limit = await checkRateLimit(rateKey, 30, 300);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: `Too many room join requests. Try again in ${limit.retryAfterSec}s.` },
        { status: 429 }
      );
    }

    const body = (await req.json()) as {
      room?: string;
      username?: string;
      avatar?: string;
      mode?: string;
    };
    const roomName = (body.room || "dSpaces-Room").trim();
    const displayName = (body.username || "Guest").trim().slice(0, 64) || "Guest";

    // Stable unique participant identity derived from verified server session (never spoofable via username).
    const identity = session
      ? session.uid
      : `guest_${crypto.randomBytes(6).toString("hex")}`;

    const roomState = await getRoomState(roomName);
    const important = roomState?.mode === "important" || body.mode === "important";

    // Important Spaces calls strictly require an authenticated Email or Solana Wallet session.
    if (important && !session) {
      return NextResponse.json(
        {
          error: "Important Spaces calls require signing in with Email or Solana Wallet.",
          requiresAuth: true,
          important: true,
        },
        { status: 401 }
      );
    }

    const role: MeetingRole = roleForParticipant(roomState, identity, important);
    const isAdmin = role === "host" || role === "supreme_host";
    const isCoHost = role === "cohost";

    let storedAvatar = "";
    if (session) {
      const account = await findAccountRecord({ uid: session.uid });
      storedAvatar = account?.avatar || (await getUserAvatar(session.uid)) || "";
    }
    const avatar =
      sanitizeAvatarUrl(body.avatar) ||
      storedAvatar ||
      sanitizeAvatarUrl(roomState?.avatars?.[identity]) ||
      "";

    let canPublish = true;
    if (important) {
      canPublish = isAdmin || isCoHost || role === "speaker";
    }

    const minted = await mintRoomToken({
      room: roomName,
      identity,
      name: displayName,
      metadata: serializeParticipantMeta({
        role,
        isCoHost,
        avatar,
        userId: identity,
      }),
      canPublish,
      roomAdmin: isAdmin,
      canPublishData: true,
      canSubscribe: true,
      clientIp,
      ttl: "6h",
    });

    const roomAuthToken = createRoomAuthToken({
      room: roomName,
      identity,
      name: displayName,
      role,
      roomAdmin: isAdmin,
      sessionId: minted.sessionId,
    });

    return NextResponse.json({
      token: minted.token,
      url: minted.wsUrl,
      fallbackUrls: minted.fallbackUrls,
      sessionId: minted.sessionId,
      region: minted.region,
      expiresAt: minted.expiresAt,
      roomAuthToken,
      identity,
      important,
      role,
      isAdmin,
    });
  } catch (error: unknown) {
    const { message, status } = formatDtelecomError(error);
    return NextResponse.json({ error: message }, { status });
  }
}
