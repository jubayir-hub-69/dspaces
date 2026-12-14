import { NextResponse } from "next/server";
import { bearerToken, getRoomService, verifyRoomParticipant } from "../../../lib/dtelecom";
import { upsertAccountRecord } from "../../../lib/identity-store";
import { getRoomState, saveRoomState, setUserAvatar } from "../../../lib/room-store";
import { getServerSession } from "../../../lib/session";
import { parseParticipantMeta, sanitizeAvatarUrl, serializeParticipantMeta } from "../../../lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const session = await getServerSession();
    const token = bearerToken(req);

    const body = (await req.json()) as {
      name?: string;
      avatar?: string;
      room?: string;
    };
    const room = (body.room || "").trim();
    const displayName = (body.name || "").trim().slice(0, 64);
    const safeAvatar = sanitizeAvatarUrl(body.avatar);

    let actorIdentity = session?.uid || "";
    if (!actorIdentity && token && room) {
      const verified = verifyRoomParticipant(token, room);
      actorIdentity = verified.identity;
    }

    if (!actorIdentity) {
      return NextResponse.json({ success: false, error: "Authentication required." }, { status: 401 });
    }

    if (safeAvatar) {
      await setUserAvatar(actorIdentity, safeAvatar);
    }

    if (session) {
      await upsertAccountRecord({
        uid: session.uid,
        email: session.email,
        wallet: session.wallet,
        primary_auth: session.primaryAuth,
        ...(displayName ? { name: displayName } : {}),
        ...(body.avatar !== undefined ? { avatar: safeAvatar } : {}),
      });
    }

    let avatars: Record<string, string> = {};
    if (room) {
      const state = await getRoomState(room);
      if (state) {
        if (safeAvatar) {
          state.avatars = {
            ...state.avatars,
            [actorIdentity]: safeAvatar,
            ...(displayName ? { [displayName]: safeAvatar } : {}),
          };
          await saveRoomState(room, state);
        }
        avatars = state.avatars || {};
      }

      if (safeAvatar) {
        try {
          const roomService = getRoomService();
          const participant = await roomService.getParticipant(room, actorIdentity);
          const meta = parseParticipantMeta(participant.metadata);
          await roomService.updateParticipant(
            room,
            actorIdentity,
            serializeParticipantMeta({ ...meta, avatar: safeAvatar }),
            participant.permission,
            participant.name || displayName || actorIdentity
          );
        } catch {
          // Best-effort metadata refresh; durable storage already holds the avatar map.
        }
      }
    }

    return NextResponse.json({ success: true, avatars });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Could not sync avatar.";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
