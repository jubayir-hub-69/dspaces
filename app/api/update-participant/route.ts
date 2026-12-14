import type { ParticipantPermission } from "@dtelecom/server-sdk-js";
import { NextResponse } from "next/server";
import {
  bearerToken,
  formatDtelecomError,
  getRoomService,
  verifyRoomParticipant,
} from "../../../lib/dtelecom";
import {
  addCoHost,
  allowSpeaker,
  parseImportantMeta,
  removeCoHost,
  revokeSpeaker,
  serializeImportantMeta,
  type ImportantMeta,
} from "../../../lib/important-meetings";
import { getRoomState, getUserAvatar, isRoomCoHost, isRoomHost } from "../../../lib/room-store";

export const dynamic = "force-dynamic";

type Action = "allow" | "demote" | "make-cohost";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      room?: string;
      identity?: string;
      name?: string;
      action?: Action;
      canPublish?: boolean;
    };
    const roomName = (body.room || "").trim();
    const identity = (body.identity || "").trim();
    const token = bearerToken(req);
    const action: Action = body.action || (body.canPublish === false ? "demote" : "allow");

    if (!roomName || !identity || !token) {
      return NextResponse.json(
        { success: false, error: "Missing room, identity, or authorization token." },
        { status: 400 }
      );
    }

    if (action !== "allow" && action !== "demote" && action !== "make-cohost") {
      return NextResponse.json({ success: false, error: "Unknown action." }, { status: 400 });
    }

    const caller = verifyRoomParticipant(token, roomName);
    const state = await getRoomState(roomName);
    const actorIsSupremeHost = caller.roomAdmin || isRoomHost(state, caller.identity);
    const actorIsCoHost = isRoomCoHost(state, caller.identity);
    const targetIsSupremeHost = isRoomHost(state, identity);
    const targetIsCoHost = isRoomCoHost(state, identity);

    if (targetIsSupremeHost) {
      return NextResponse.json(
        { success: false, error: "The host cannot be demoted." },
        { status: 403 }
      );
    }

    if (!actorIsSupremeHost && !actorIsCoHost) {
      return NextResponse.json(
        { success: false, error: "Only the host or a co-host can manage the stage." },
        { status: 403 }
      );
    }

    if (action === "make-cohost" && !actorIsSupremeHost) {
      return NextResponse.json(
        { success: false, error: "Only the host can appoint a co-host." },
        { status: 403 }
      );
    }

    if (targetIsCoHost && action !== "make-cohost" && !actorIsSupremeHost) {
      return NextResponse.json(
        { success: false, error: "Only the host can manage a co-host." },
        { status: 403 }
      );
    }

    let nextPublish = true;
    let nextMeta: ImportantMeta = { role: "speaker", isCoHost: false, userId: identity };

    if (action === "allow") {
      await allowSpeaker(roomName, identity);
      nextPublish = true;
      nextMeta = targetIsCoHost
        ? { role: "cohost", isCoHost: true, userId: identity }
        : { role: "speaker", isCoHost: false, userId: identity };
    } else if (action === "demote") {
      await removeCoHost(roomName, identity);
      await revokeSpeaker(roomName, identity);
      nextPublish = false;
      nextMeta = { role: "listener", isCoHost: false, userId: identity };
    } else if (action === "make-cohost") {
      await addCoHost(roomName, identity);
      nextPublish = true;
      nextMeta = { role: "cohost", isCoHost: true, userId: identity };
    }

    const roomService = getRoomService();
    const fallbackAvatar = state?.avatars?.[identity] || (await getUserAvatar(identity)) || "";
    let metadata = serializeImportantMeta({ ...nextMeta, avatar: fallbackAvatar });
    let participantName = (body.name || "").trim();
    let existingPerm: ParticipantPermission | undefined;

    try {
      const participant = await roomService.getParticipant(roomName, identity);
      const existing = parseImportantMeta(participant.metadata);
      metadata = serializeImportantMeta({
        ...existing,
        ...nextMeta,
        avatar: existing.avatar || fallbackAvatar,
      });
      participantName = participant.name || participantName;
      existingPerm = participant.permission;
    } catch {
      // Cross-node reads may 404; write updateParticipant broadcasts across all SFU nodes.
    }

    await roomService.updateParticipant(
      roomName,
      identity,
      metadata,
      {
        ...(existingPerm || {}),
        canSubscribe: existingPerm?.canSubscribe ?? true,
        canPublish: nextPublish,
        canPublishData: existingPerm?.canPublishData ?? true,
        canPublishSources: existingPerm?.canPublishSources ?? [],
        hidden: existingPerm?.hidden ?? false,
        recorder: existingPerm?.recorder ?? false,
        canUpdateMetadata: existingPerm?.canUpdateMetadata ?? false,
      } as ParticipantPermission,
      participantName || undefined
    );

    return NextResponse.json({ success: true, role: nextMeta.role, canPublish: nextPublish });
  } catch (error: unknown) {
    const { message, status } = formatDtelecomError(error);
    return NextResponse.json({ success: false, error: message }, { status });
  }
}
