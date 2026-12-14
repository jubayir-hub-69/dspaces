import { NextResponse } from "next/server";
import {
  bearerToken,
  createCloudSttSession,
  extendCloudSttSession,
  formatDtelecomError,
  verifyRoomParticipant,
} from "../../../lib/dtelecom";
import { updateRoomState } from "../../../lib/room-store";
import { checkRateLimit, getServerSession } from "../../../lib/session";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      room?: string;
      language?: string;
      webrtcSessionId?: string;
    };
    const room = (body.room || "").trim();
    const token = bearerToken(req);
    const session = await getServerSession();

    if (!room) {
      return NextResponse.json({ success: false, error: "room is required." }, { status: 400 });
    }

    let rateActor = session?.uid || "";
    if (token) {
      const claims = verifyRoomParticipant(token, room);
      rateActor = claims.identity;
    } else if (!session) {
      return NextResponse.json({ success: false, error: "Authentication required." }, { status: 401 });
    }

    const limit = await checkRateLimit(`stt_session_${rateActor}`, 15, 300);
    if (!limit.allowed) {
      return NextResponse.json(
        { success: false, error: `Too many STT requests. Try again in ${limit.retryAfterSec}s.` },
        { status: 429 }
      );
    }

    const stt = await createCloudSttSession({
      language: body.language || "Auto",
      duration: "30m",
      webrtcSessionId: body.webrtcSessionId,
    });

    await updateRoomState(room, (current) => ({
      ...current,
      agentActive: true,
      agentUpdatedAt: Date.now(),
    }));

    return NextResponse.json({
      success: true,
      ...stt,
    });
  } catch (error: unknown) {
    const { message, status } = formatDtelecomError(error);
    return NextResponse.json({ success: false, error: message }, { status });
  }
}

export async function PATCH(req: Request) {
  try {
    const body = (await req.json()) as {
      room?: string;
      sessionId?: string;
    };
    const room = (body.room || "").trim();
    const sessionId = (body.sessionId || "").trim();
    const token = bearerToken(req);

    if (!room || !sessionId || !token) {
      return NextResponse.json(
        { success: false, error: "room, sessionId, and bearer token are required." },
        { status: 400 }
      );
    }

    verifyRoomParticipant(token, room);
    const extended = await extendCloudSttSession(sessionId, "30m");

    await updateRoomState(room, (current) => ({
      ...current,
      agentActive: true,
      agentUpdatedAt: Date.now(),
    }));

    return NextResponse.json({
      success: true,
      ...extended,
    });
  } catch (error: unknown) {
    const { message, status } = formatDtelecomError(error);
    return NextResponse.json({ success: false, error: message }, { status });
  }
}
