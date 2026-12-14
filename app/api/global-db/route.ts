import { NextResponse } from "next/server";
import {
  claimIdentity,
  findAccountRecord,
  isIdentityUsed,
  matchesAccount,
  normalizeIdentity,
  takenError,
  upsertAccountRecord,
  type IdentityType,
} from "../../../lib/identity-store";
import { getServerSession, setSessionCookie } from "../../../lib/session";

export const dynamic = "force-dynamic";

function asType(type: string): IdentityType | null {
  if (type === "email" || type === "wallet") return type;
  return null;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      action?: string;
      type?: string;
      value?: string;
      except?: string | null;
      currentEmail?: string | null;
      currentWallet?: string | null;
      primary_auth?: "email" | "wallet";
      name?: string;
      avatar?: string;
    };

    const action = body.action || "";
    const session = await getServerSession();

    if (action === "UPDATE_PROFILE") {
      if (!session) {
        return NextResponse.json({ success: false, error: "Authentication required." }, { status: 401 });
      }
      const account = await upsertAccountRecord({
        uid: session.uid,
        email: session.email,
        wallet: session.wallet,
        primary_auth: session.primaryAuth,
        name: typeof body.name === "string" ? body.name.trim().slice(0, 64) : undefined,
        avatar: typeof body.avatar === "string" ? body.avatar : undefined,
      });
      return NextResponse.json({ success: true, account });
    }

    const type = asType(body.type || "");
    const value = typeof body.value === "string" ? body.value : "";

    if (!type) {
      return NextResponse.json({ success: false, error: "Invalid identity type." }, { status: 400 });
    }

    const normalized = normalizeIdentity(type, value);
    if (!normalized) {
      return NextResponse.json({ success: false, error: "Missing identity value." }, { status: 400 });
    }

    const currentEmail = session?.email ?? body.currentEmail ?? null;
    const currentWallet = session?.wallet ?? body.currentWallet ?? null;
    const except = type === "email" ? body.except || currentEmail : body.except || currentWallet;

    if (action === "CHECK") {
      const target = await findAccountRecord(
        type === "email" ? { email: normalized } : { wallet: normalized }
      );
      const sameAccount = !!(target && matchesAccount(target, currentEmail, currentWallet));
      const isUsed = !sameAccount && (!!target || (await isIdentityUsed(type, normalized, except)));
      return NextResponse.json({
        success: true,
        isUsed,
        error: isUsed ? takenError(type) : undefined,
        account: sameAccount ? target : undefined,
      });
    }

    if (action === "GET_ACCOUNT") {
      const account = await findAccountRecord({
        uid: session?.uid,
        email: type === "email" ? normalized : currentEmail,
        wallet: type === "wallet" ? normalized : currentWallet,
      });
      return NextResponse.json({
        success: true,
        account: account || null,
      });
    }

    if (action === "LINK") {
      if (!session) {
        return NextResponse.json({ success: false, error: "Sign in before linking identities." }, { status: 401 });
      }
      const target = await findAccountRecord(
        type === "email" ? { email: normalized } : { wallet: normalized }
      );
      const sameAccount = !!(target && matchesAccount(target, currentEmail, currentWallet));
      if (target && !sameAccount) {
        return NextResponse.json(
          { success: false, error: takenError(type), isUsed: true },
          { status: 400 }
        );
      }
      if (!sameAccount) {
        const result = await claimIdentity(type, normalized, except);
        if (!result.ok) {
          return NextResponse.json(
            { success: false, error: result.error || takenError(type), isUsed: true },
            { status: 400 }
          );
        }
      }

      const account = await upsertAccountRecord({
        uid: session.uid,
        email: type === "email" ? normalized : currentEmail,
        wallet: type === "wallet" ? normalized : currentWallet,
        primary_auth: body.primary_auth || session.primaryAuth,
        name: body.name,
      });

      const res = NextResponse.json({ success: true, account });
      setSessionCookie(res, {
        uid: account.uid,
        email: account.email,
        wallet: account.wallet,
        primaryAuth: account.primary_auth,
      });
      return res;
    }

    if (action === "ADD") {
      const existing = await findAccountRecord({
        uid: session?.uid,
        email: type === "email" ? normalized : null,
        wallet: type === "wallet" ? normalized : null,
      });
      const account =
        existing ||
        (await upsertAccountRecord({
          uid: session?.uid,
          email: type === "email" ? normalized : null,
          wallet: type === "wallet" ? normalized : null,
          primary_auth: type === "email" ? "email" : "wallet",
        }));
      return NextResponse.json({ success: true, alreadyUsed: !!existing, account });
    }

    return NextResponse.json({ success: false, error: "Unknown action." }, { status: 400 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Server error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
