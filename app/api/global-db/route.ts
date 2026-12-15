import { NextResponse } from "next/server";
import {
  findAccountByUid,
  normalizeIdentity,
  resolveIdentityOwner,
  slotBoundError,
  takenError,
  updateProfile,
  type IdentityType,
} from "../../../lib/identity-store";
import { checkRateLimit, getServerSession, setSessionCookie } from "../../../lib/session";

export const dynamic = "force-dynamic";

function asType(type: string): IdentityType | null {
  if (type === "email" || type === "wallet") return type;
  return null;
}

function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim() || "local";
  return req.headers.get("x-real-ip")?.trim() || "local";
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      action?: string;
      type?: string;
      value?: string;
      name?: string;
      avatar?: string;
    };

    const action = body.action || "";
    const session = await getServerSession();

    if (action === "UPDATE_PROFILE") {
      if (!session) {
        return NextResponse.json(
          { success: false, error: "Authentication required." },
          { status: 401 }
        );
      }

      const account = await updateProfile(session.uid, {
        name: typeof body.name === "string" ? body.name.trim().slice(0, 64) : undefined,
        avatar: typeof body.avatar === "string" ? body.avatar : undefined,
      });

      if (!account) {
        return NextResponse.json(
          { success: false, error: "Session expired. Please sign in again." },
          { status: 401 }
        );
      }

      const res = NextResponse.json({ success: true, account });
      setSessionCookie(res, {
        uid: account.uid,
        email: account.email,
        wallet: account.wallet,
        primaryAuth: account.primary_auth,
      });
      return res;
    }

    if (action === "GET_ACCOUNT") {
      if (!session) {
        return NextResponse.json(
          { success: false, error: "Authentication required." },
          { status: 401 }
        );
      }
      const account = await findAccountByUid(session.uid);
      return NextResponse.json({
        success: true,
        account: account || null,
      });
    }

    if (action === "ADD") {
      return NextResponse.json(
        {
          success: false,
          error: "Direct account creation is disabled. Use Email OTP or Sign-In With Solana.",
        },
        { status: 410 }
      );
    }

    const type = asType(body.type || "");
    const value = typeof body.value === "string" ? body.value : "";

    if (!type) {
      return NextResponse.json({ success: false, error: "Invalid identity type." }, { status: 400 });
    }

    const normalized = normalizeIdentity(type, value);
    if (!normalized) {
      return NextResponse.json(
        { success: false, error: "Missing identity value." },
        { status: 400 }
      );
    }

    if (action === "CHECK") {
      const rateKey = session ? `uid_${session.uid}` : `ip_${clientIp(req)}`;
      const limit = await checkRateLimit(`global_db_check_${rateKey}`, 60, 60);
      if (!limit.allowed) {
        return NextResponse.json(
          {
            success: false,
            error: `Too many availability checks. Please wait ${limit.retryAfterSec}s.`,
          },
          { status: 429 }
        );
      }

      const owner = await resolveIdentityOwner(type, normalized);
      const ownedBySession = !!(session && owner && owner.uid === session.uid);

      if (owner && !ownedBySession) {
        return NextResponse.json({
          success: true,
          isUsed: true,
          error: takenError(type),
        });
      }

      if (!owner && session) {
        const sessionAccount = await findAccountByUid(session.uid);
        if (
          type === "email" &&
          sessionAccount?.email &&
          normalizeIdentity("email", sessionAccount.email) !== normalized
        ) {
          return NextResponse.json({
            success: true,
            isUsed: true,
            error: slotBoundError("email"),
          });
        }
        if (
          type === "wallet" &&
          sessionAccount?.wallet &&
          normalizeIdentity("wallet", sessionAccount.wallet) !== normalized
        ) {
          return NextResponse.json({
            success: true,
            isUsed: true,
            error: slotBoundError("wallet"),
          });
        }
      }

      return NextResponse.json({
        success: true,
        isUsed: false,
      });
    }

    if (action === "LINK") {
      if (!session) {
        return NextResponse.json(
          { success: false, error: "Sign in before linking identities." },
          { status: 401 }
        );
      }

      const sessionAccount = await findAccountByUid(session.uid);
      if (!sessionAccount) {
        return NextResponse.json(
          { success: false, error: "Session expired. Please sign in again." },
          { status: 401 }
        );
      }

      const owner = await resolveIdentityOwner(type, normalized);
      if (owner) {
        if (owner.uid === sessionAccount.uid) {
          const res = NextResponse.json({ success: true, account: owner });
          setSessionCookie(res, {
            uid: owner.uid,
            email: owner.email,
            wallet: owner.wallet,
            primaryAuth: owner.primary_auth,
          });
          return res;
        }
        return NextResponse.json(
          {
            success: false,
            error: takenError(type),
            isUsed: true,
            code: "IDENTITY_TAKEN",
          },
          { status: 409 }
        );
      }

      if (
        type === "wallet" &&
        sessionAccount.wallet &&
        normalizeIdentity("wallet", sessionAccount.wallet) !== normalized
      ) {
        return NextResponse.json(
          {
            success: false,
            error: slotBoundError("wallet"),
            isUsed: true,
            code: "SLOT_ALREADY_BOUND",
          },
          { status: 409 }
        );
      }

      if (
        type === "email" &&
        sessionAccount.email &&
        normalizeIdentity("email", sessionAccount.email) !== normalized
      ) {
        return NextResponse.json(
          {
            success: false,
            error: slotBoundError("email"),
            isUsed: true,
            code: "SLOT_ALREADY_BOUND",
          },
          { status: 409 }
        );
      }

      // Unverified claiming via global-db LINK is strictly forbidden; require cryptographic proof.
      return NextResponse.json(
        {
          success: false,
          error:
            type === "wallet"
              ? "Wallet linking requires a signed SIWS proof."
              : "Email linking requires verified OTP confirmation.",
        },
        { status: 403 }
      );
    }

    return NextResponse.json({ success: false, error: "Unknown action." }, { status: 400 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Server error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
