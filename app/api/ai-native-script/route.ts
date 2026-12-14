import { NextResponse } from "next/server";
import { bearerToken, verifyRoomParticipant } from "../../../lib/dtelecom";
import { restoreNativeScript } from "../../../lib/openrouter";
import { checkRateLimit, getServerSession } from "../../../lib/session";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const session = await getServerSession();
    const token = bearerToken(req);
    const body = (await req.json()) as { text?: string; room?: string };

    let actorId = session?.uid || "";
    if (!actorId && token) {
      const claims = verifyRoomParticipant(token, (body.room || "").trim());
      actorId = claims.identity;
    }
    if (!actorId) {
      return NextResponse.json({ success: false, error: "Authentication required." }, { status: 401 });
    }

    const limit = await checkRateLimit(`ai_script_${actorId}`, 20, 300);
    if (!limit.allowed) {
      return NextResponse.json(
        { success: false, error: `Rate limit reached. Try again in ${limit.retryAfterSec}s.` },
        { status: 429 }
      );
    }

    const text = (body.text || "").trim();
    if (!text) return NextResponse.json({ success: true, text: "" });

    const restored = await restoreNativeScript(text);
    return NextResponse.json({ success: true, text: restored || text });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Script restoration failed.";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
