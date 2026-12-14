import { NextResponse } from "next/server";
import {
  bearerToken,
  extendRoomToken,
  formatDtelecomError,
  verifyRoomParticipant,
} from "../../../lib/dtelecom";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const token = bearerToken(req);
    const body = (await req.json()) as {
      room?: string;
      sessionId?: string;
      additional?: string;
    };
    const room = (body.room || "").trim();
    if (!token || !room) {
      return NextResponse.json(
        { success: false, error: "room and bearer token are required." },
        { status: 400 }
      );
    }

    const claims = verifyRoomParticipant(token, room);
    const sessionId = (body.sessionId || claims.sessionId || "").trim();
    if (!sessionId) {
      return NextResponse.json(
        { success: false, error: "Missing WebRTC sessionId." },
        { status: 400 }
      );
    }

    const extended = await extendRoomToken(sessionId, body.additional || "2h");
    return NextResponse.json({
      success: true,
      token: extended.token,
      url: extended.wsUrl,
      fallbackUrls: extended.fallbackUrls,
      region: extended.region,
      expiresAt: extended.expiresAt,
    });
  } catch (error: unknown) {
    const { message, status } = formatDtelecomError(error);
    return NextResponse.json({ success: false, error: message }, { status });
  }
}
