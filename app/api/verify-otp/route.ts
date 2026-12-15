import crypto from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  bindIdentity,
  findAccountByUid,
  findOrCreateAccountForLogin,
  IdentityConflictError,
  normalizeIdentity,
} from "../../../lib/identity-store";
import { kvDel, kvGet, kvSet } from "../../../lib/kv";
import {
  getAuthSecret,
  getServerSession,
  setSessionCookie,
  timingSafeEqualHex,
} from "../../../lib/session";

export const dynamic = "force-dynamic";

const MAX_OTP_ATTEMPTS = 5;

type OtpPurpose = "login" | "link";

type OtpChallengeRecord = {
  hash: string;
  email: string;
  purpose: OtpPurpose;
  uid: string | null;
  attempts: number;
  createdAt: number;
};

function otpChallengeKey(email: string): string {
  return `otp_challenge_${email}`;
}

function clearOtpCookies(res: NextResponse) {
  res.cookies.delete("otp_hash");
  res.cookies.delete("otp_email");
  res.cookies.delete("otp_purpose");
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      otp?: string;
      purpose?: string;
    };
    const otp = String(body.otp || "").trim();
    const purpose: OtpPurpose = body.purpose === "link" ? "link" : "login";

    const cookieStore = await cookies();
    const hash = cookieStore.get("otp_hash")?.value;
    const rawEmail = cookieStore.get("otp_email")?.value;
    const cookiePurpose = cookieStore.get("otp_purpose")?.value;
    const email = normalizeIdentity("email", rawEmail || "");

    if (!hash || !email) {
      return NextResponse.json(
        { success: false, error: "Verification code expired. Please request a new code." },
        { status: 400 }
      );
    }

    if (cookiePurpose && cookiePurpose !== purpose) {
      return NextResponse.json(
        {
          success: false,
          error: "Verification code was issued for a different action. Please request a new code.",
        },
        { status: 400 }
      );
    }

    const challengeKey = otpChallengeKey(email);
    const challenge = await kvGet<OtpChallengeRecord>(challengeKey);
    if (!challenge) {
      const expired = NextResponse.json(
        { success: false, error: "Verification code expired. Please request a new code." },
        { status: 400 }
      );
      clearOtpCookies(expired);
      return expired;
    }

    if (challenge.purpose !== purpose) {
      return NextResponse.json(
        {
          success: false,
          error: "Verification code was issued for a different action. Please request a new code.",
        },
        { status: 400 }
      );
    }

    let activeSession = null;
    if (purpose === "link") {
      activeSession = await getServerSession();
      if (!activeSession) {
        return NextResponse.json(
          { success: false, error: "Sign in before linking an email address." },
          { status: 401 }
        );
      }
      if (!challenge.uid || challenge.uid !== activeSession.uid) {
        return NextResponse.json(
          {
            success: false,
            error: "Verification code does not match your active session. Please request a new code.",
          },
          { status: 403 }
        );
      }
    }

    const attempts = challenge.attempts || 0;
    if (attempts >= MAX_OTP_ATTEMPTS) {
      await kvDel(challengeKey);
      const blocked = NextResponse.json(
        { success: false, error: "Too many incorrect attempts. Please request a new verification code." },
        { status: 429 }
      );
      clearOtpCookies(blocked);
      return blocked;
    }

    const secret = getAuthSecret();
    const expectedHash = crypto
      .createHmac("sha256", secret)
      .update(`${email}.${challenge.purpose}.${challenge.uid || ""}.${otp}`)
      .digest("hex");

    const cookieMatch = timingSafeEqualHex(hash, expectedHash);
    const recordMatch = timingSafeEqualHex(challenge.hash, expectedHash);
    if (!cookieMatch || !recordMatch) {
      const elapsedSec = Math.floor((Date.now() - (challenge.createdAt || Date.now())) / 1000);
      const remainingTtl = Math.max(30, 300 - Math.max(0, elapsedSec));
      await kvSet(challengeKey, { ...challenge, attempts: attempts + 1 }, remainingTtl);
      return NextResponse.json(
        { success: false, error: "Incorrect verification code. Please check and try again." },
        { status: 400 }
      );
    }

    await kvDel(challengeKey);

    if (purpose === "link") {
      const sessionAccount = activeSession ? await findAccountByUid(activeSession.uid) : null;
      if (!sessionAccount) {
        const unauth = NextResponse.json(
          { success: false, error: "Session expired. Please sign in again." },
          { status: 401 }
        );
        clearOtpCookies(unauth);
        return unauth;
      }

      try {
        // Re-check bidirectional uniqueness & slot state atomically at verify time (TOCTOU guard).
        const account = await bindIdentity(sessionAccount.uid, "email", email);
        const res = NextResponse.json({
          success: true,
          email: account.email,
          wallet: account.wallet,
          account,
        });
        clearOtpCookies(res);
        setSessionCookie(res, {
          uid: account.uid,
          email: account.email,
          wallet: account.wallet,
          primaryAuth: account.primary_auth,
        });
        return res;
      } catch (err) {
        if (err instanceof IdentityConflictError) {
          const conflict = NextResponse.json(
            { success: false, error: err.message, code: err.code },
            { status: 409 }
          );
          clearOtpCookies(conflict);
          return conflict;
        }
        throw err;
      }
    }

    // Login path: resolve canonical owner via idx_email_<hash> or create a new email account.
    // If E is already bound to a Wallet-primary account, resolves to that canonical uid with zero duplicate uids.
    const { account } = await findOrCreateAccountForLogin("email", email, {
      name: email.split("@")[0],
    });

    const res = NextResponse.json({
      success: true,
      email: account.email,
      wallet: account.wallet,
      account,
    });
    clearOtpCookies(res);
    setSessionCookie(res, {
      uid: account.uid,
      email: account.email,
      wallet: account.wallet,
      primaryAuth: account.primary_auth,
    });
    return res;
  } catch (error: unknown) {
    if (error instanceof IdentityConflictError) {
      return NextResponse.json(
        { success: false, error: error.message, code: error.code },
        { status: 409 }
      );
    }
    const message = error instanceof Error ? error.message : "Verification failed";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
