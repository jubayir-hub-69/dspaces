import { NextResponse } from "next/server";
import { bearerToken, verifyRoomParticipant } from "../../../lib/dtelecom";
import { appendTranscript, getRoomState, updateRoomState } from "../../../lib/room-store";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const room = (url.searchParams.get("room") || "").trim();
    if (!room) {
      return NextResponse.json({ error: "room is required" }, { status: 400 });
    }
    const state = await getRoomState(room);
    return NextResponse.json({
      success: true,
      transcript: state?.transcript || "",
      segments: state?.transcriptSegments || [],
      agentActive: state?.agentActive === true,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Could not load transcript.";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      room?: string;
      speaker?: string;
      text?: string;
      at?: number;
      agentActive?: boolean;
    };
    const room = (body.room || "").trim();
    const token = bearerToken(req);
    if (!room || !token) {
      return NextResponse.json(
        { success: false, error: "room and bearer token are required." },
        { status: 400 }
      );
    }

    const participant = verifyRoomParticipant(token, room);
    const text = (body.text || "").trim();

    if (text) {
      const state = await appendTranscript(room, {
        speaker: (body.speaker || participant.name || participant.identity).trim().slice(0, 64),
        text: text.slice(0, 4000),
        at: typeof body.at === "number" ? body.at : Date.now(),
        isFinal: true,
      });
      return NextResponse.json({
        success: true,
        transcript: state.transcript,
        segments: state.transcriptSegments,
        agentActive: state.agentActive,
      });
    }

    if (typeof body.agentActive === "boolean") {
      const state = await updateRoomState(room, (current) => ({
        ...current,
        agentActive: body.agentActive === true,
        agentUpdatedAt: Date.now(),
      }));
      return NextResponse.json({
        success: true,
        transcript: state.transcript,
        segments: state.transcriptSegments,
        agentActive: state.agentActive,
      });
    }

    const current = await getRoomState(room);
    return NextResponse.json({
      success: true,
      transcript: current?.transcript || "",
      segments: current?.transcriptSegments || [],
      agentActive: current?.agentActive === true,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Could not save transcript segment.";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const body = (await req.json()) as { room?: string; clear?: boolean };
    const room = (body.room || "").trim();
    const token = bearerToken(req);
    if (!room || !token) {
      return NextResponse.json({ error: "room and bearer token are required" }, { status: 400 });
    }
    verifyRoomParticipant(token, room);
    await updateRoomState(room, (current) => ({
      ...current,
      agentActive: false,
      agentUpdatedAt: Date.now(),
      ...(body.clear ? { transcript: "", transcriptSegments: [] } : {}),
    }));
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
