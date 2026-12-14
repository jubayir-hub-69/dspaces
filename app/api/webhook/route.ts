import { NextResponse } from "next/server";
import { WebhookReceiver } from "@dtelecom/server-sdk-js";
import { updateRoomState } from "../../../lib/room-store";

export const dynamic = "force-dynamic";

/**
 * Optional dTelecom Cloud v4 webhook receiver for participant lifecycle events.
 * Configure `WEBHOOK_URL=https://your-domain.com/api/webhook` in environment variables.
 */
export async function POST(req: Request) {
  try {
    const rawBody = await req.text();
    const authHeader = req.headers.get("authorization") || req.headers.get("Authorization") || "";
    const receiver = new WebhookReceiver();
    const event = await receiver.receive(rawBody, authHeader);

    const roomInfo = event?.room as { name?: string; numParticipants?: number } | undefined;
    const roomName = roomInfo?.name;
    if (roomName && event?.event === "participant_left") {
      // Touch room timestamp or clear stale agentActive if room becomes empty
      const numParticipants = roomInfo?.numParticipants ?? 1;
      if (numParticipants <= 0) {
        await updateRoomState(roomName, (current) => ({
          ...current,
          agentActive: false,
          agentUpdatedAt: Date.now(),
        }));
      }
    }

    return NextResponse.json({ received: true, event: event?.event || "unknown" });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Invalid webhook signature.";
    return NextResponse.json({ error: message }, { status: 401 });
  }
}
