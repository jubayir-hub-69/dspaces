import { NextResponse } from "next/server";
import { bearerToken, verifyRoomParticipant } from "../../../lib/dtelecom";
import { answerMeetingQuestion } from "../../../lib/openrouter";
import { checkRateLimit, getServerSession } from "../../../lib/session";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const session = await getServerSession();
    const token = bearerToken(req);
    const body = (await req.json()) as {
      transcript?: string;
      question?: string;
      language?: string;
      room?: string;
    };

    let actorId = session?.uid || "";
    if (!actorId && token) {
      const claims = verifyRoomParticipant(token, (body.room || "").trim());
      actorId = claims.identity;
    }
    if (!actorId) {
      return NextResponse.json(
        { success: false, error: "Sign in or join a room to ask AI questions." },
        { status: 401 }
      );
    }

    const limit = await checkRateLimit(`ai_chat_${actorId}`, 30, 300);
    if (!limit.allowed) {
      return NextResponse.json(
        { success: false, error: `Rate limit reached. Try again in ${limit.retryAfterSec}s.` },
        { status: 429 }
      );
    }

    const transcript = (body.transcript || "").trim();
    const question = (body.question || "").trim();
    const language = body.language || "Auto";

    if (!transcript) {
      return NextResponse.json({ success: false, error: "No transcript available yet." });
    }
    if (!question) {
      return NextResponse.json({ success: false, error: "Please enter a question." });
    }

    const { answer, model } = await answerMeetingQuestion(transcript, question, language);
    return NextResponse.json({ success: true, answer, model });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to answer question.";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
