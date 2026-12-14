import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Deprecated legacy route.
 * Realtime speech-to-text uses dSpaces Streaming STT via `/api/stt-session`.
 */
export async function POST() {
  return NextResponse.json(
    {
      success: false,
      text: "",
      deprecated: true,
      error: "Live transcription now uses dSpaces Streaming STT via /api/stt-session.",
    },
    { status: 410 }
  );
}
