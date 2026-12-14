import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Deprecated legacy route.
 * Realtime speech-to-text uses dTelecom Cloud v4 Streaming STT via `/api/stt-session`
 * and `lib/dtelecom-stt-client.ts`.
 */
export async function POST() {
  return NextResponse.json(
    {
      success: false,
      text: "",
      deprecated: true,
      error: "Live transcription now uses dTelecom Cloud v4 Streaming STT via /api/stt-session.",
    },
    { status: 410 }
  );
}
