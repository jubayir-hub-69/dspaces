import { NextResponse } from "next/server";
import { checkStorageHealth } from "../../../lib/kv";
import { isOpenRouterConfigured } from "../../../lib/openrouter";

export const dynamic = "force-dynamic";

export async function GET() {
  const storage = await checkStorageHealth();
  const mediaConfigured = !!(
    (process.env.DSPACES_MEDIA_API_KEY?.trim() || process.env.DTELECOM_API_KEY?.trim()) &&
    (process.env.DSPACES_MEDIA_API_SECRET?.trim() || process.env.DTELECOM_API_SECRET?.trim())
  );
  const openRouterConfigured = isOpenRouterConfigured();

  const healthy = storage.healthy && mediaConfigured;

  return NextResponse.json(
    {
      ok: healthy,
      storage,
      media: {
        configured: mediaConfigured,
        network: "decentralized-sfu",
      },
      ai: {
        provider: "openrouter",
        configured: openRouterConfigured,
        model: process.env.OPENROUTER_MODEL?.trim() || "google/gemini-3.5-flash-lite",
      },
      timestamp: Date.now(),
    },
    { status: healthy ? 200 : 503 }
  );
}
