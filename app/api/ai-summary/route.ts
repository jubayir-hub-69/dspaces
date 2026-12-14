import { NextResponse } from "next/server";
import { bearerToken, verifyRoomParticipant } from "../../../lib/dtelecom";
import { generateMeetingSummary } from "../../../lib/openrouter";
import { checkRateLimit, getServerSession } from "../../../lib/session";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const session = await getServerSession();
    const token = bearerToken(req);
    const body = (await req.json()) as { transcript?: string; language?: string; room?: string };

    let actorId = session?.uid || "";
    if (!actorId && token) {
      const claims = verifyRoomParticipant(token, (body.room || "").trim());
      actorId = claims.identity;
    }
    if (!actorId) {
      return NextResponse.json(
        { success: false, error: "Sign in or join a room to generate AI summaries." },
        { status: 401 }
      );
    }

    const limit = await checkRateLimit(`ai_summary_${actorId}`, 15, 300);
    if (!limit.allowed) {
      return NextResponse.json(
        { success: false, error: `Rate limit reached. Try again in ${limit.retryAfterSec}s.` },
        { status: 429 }
      );
    }

    const transcript = (body.transcript || "").trim();
    const language = body.language || "Both";

    if (!transcript) {
      return NextResponse.json({ success: false, error: "No conversation detected to summarize." });
    }

    const { summary, model } = await generateMeetingSummary(transcript, language);
    return NextResponse.json({ success: true, summary, model });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to generate summary.";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
