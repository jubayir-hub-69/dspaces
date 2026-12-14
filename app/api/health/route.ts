import { NextResponse } from "next/server";
import { checkStorageHealth } from "../../../lib/kv";
import { isOpenRouterConfigured } from "../../../lib/openrouter";

export const dynamic = "force-dynamic";

export async function GET() {
  const storage = await checkStorageHealth();
  const dtelecomConfigured = !!(
    process.env.DTELECOM_API_KEY?.trim() && process.env.DTELECOM_API_SECRET?.trim()
  );
  const dtelecomIsCloudV4 = (process.env.DTELECOM_API_KEY?.trim() || "").startsWith("dtk_");
  const openRouterConfigured = isOpenRouterConfigured();

  const healthy = storage.healthy && dtelecomConfigured;

  return NextResponse.json(
    {
      ok: healthy,
      storage,
      dtelecom: {
        configured: dtelecomConfigured,
        mode: dtelecomIsCloudV4 ? "cloud-v4" : "legacy",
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
