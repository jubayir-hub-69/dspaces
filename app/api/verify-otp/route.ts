import crypto from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  claimIdentity,
  findAccountRecord,
  matchesAccount,
  takenError,
  upsertAccountRecord,
} from "../../../lib/identity-store";
import { kvDel, kvGet, kvSet } from "../../../lib/kv";
import {
  deriveUserId,
  getAuthSecret,
  getServerSession,
  setSessionCookie,
  timingSafeEqualHex,
} from "../../../lib/session";

export const dynamic = "force-dynamic";

const MAX_OTP_ATTEMPTS = 5;

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      otp?: string;
      purpose?: string;
      currentEmail?: string | null;
      currentWallet?: string | null;
    };
    const otp = String(body.otp || "").trim();
    const purpose = body.purpose === "link" ? "link" : "login";

    const cookieStore = await cookies();
    const hash = cookieStore.get("otp_hash")?.value;
    const email = cookieStore.get("otp_email")?.value;

    if (!hash || !email) {
      return NextResponse.json(
        { success: false, error: "Verification code expired. Please request a new code." },
        { status: 400 }
      );
    }

    const attemptsKey = `otp_attempts_${email}`;
    const attempts = (await kvGet<number>(attemptsKey)) || 0;
    if (attempts >= MAX_OTP_ATTEMPTS) {
      const blocked = NextResponse.json(
        { success: false, error: "Too many incorrect attempts. Please request a new verification code." },
        { status: 429 }
      );
      blocked.cookies.delete("otp_hash");
      blocked.cookies.delete("otp_email");
      return blocked;
    }

    const secret = getAuthSecret();
    const expectedHash = crypto.createHmac("sha256", secret).update(`${email}.${otp}`).digest("hex");

    if (!timingSafeEqualHex(hash, expectedHash)) {
      await kvSet(attemptsKey, attempts + 1, 300);
      return NextResponse.json(
        { success: false, error: "Incorrect verification code. Please check and try again." },
        { status: 400 }
      );
    }

    await kvDel(attemptsKey);

    if (purpose === "link") {
      const session = await getServerSession();
      const currentEmail = session?.email ?? body.currentEmail ?? null;
      const currentWallet = session?.wallet ?? body.currentWallet ?? null;

      const existing = await findAccountRecord({ email });
      const sameAccount = !!(existing && matchesAccount(existing, currentEmail, currentWallet));
      if (!sameAccount) {
        const claimed = await claimIdentity("email", email, currentEmail);
        if (!claimed.ok) {
          return NextResponse.json(
            { success: false, error: claimed.error || takenError("email") },
            { status: 400 }
          );
        }
      }

      const account = await upsertAccountRecord({
        uid: session?.uid,
        email,
        wallet: currentWallet,
      });

      const res = NextResponse.json({
        success: true,
        email: account.email,
        wallet: account.wallet,
        account,
      });
      res.cookies.delete("otp_hash");
      res.cookies.delete("otp_email");
      setSessionCookie(res, {
        uid: account.uid,
        email: account.email,
        wallet: account.wallet,
        primaryAuth: account.primary_auth,
      });
      return res;
    }

    const existing = await findAccountRecord({ email });
    const account =
      existing ||
      (await upsertAccountRecord({
        uid: deriveUserId({ email }),
        email,
        primary_auth: "email",
        name: email.split("@")[0],
      }));

    const res = NextResponse.json({
      success: true,
      email: account.email,
      wallet: account.wallet,
      account,
    });
    res.cookies.delete("otp_hash");
    res.cookies.delete("otp_email");
    setSessionCookie(res, {
      uid: account.uid,
      email: account.email,
      wallet: account.wallet,
      primaryAuth: account.primary_auth,
    });
    return res;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Verification failed";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
