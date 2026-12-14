import crypto from "crypto";
import nodemailer from "nodemailer";
import { NextResponse } from "next/server";
import {
  findAccountRecord,
  isIdentityUsed,
  matchesAccount,
  normalizeIdentity,
} from "../../../lib/identity-store";
import { kvSet } from "../../../lib/kv";
import { checkRateLimit, getAuthSecret, getServerSession } from "../../../lib/session";

export const dynamic = "force-dynamic";

const DUPLICATE_EMAIL_ERROR = "This email is already connected to another account.";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      email?: string;
      purpose?: string;
      currentEmail?: string | null;
      currentWallet?: string | null;
    };
    const email = normalizeIdentity("email", body.email || "");
    const purpose = body.purpose === "link" ? "link" : "login";

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ success: false, error: "Please enter a valid email address." }, { status: 400 });
    }

    // Rate limit OTP sends per email (max 4 per 5 minutes)
    const emailLimit = await checkRateLimit(`otp_send_${email}`, 4, 300);
    if (!emailLimit.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: `Too many code requests. Please wait ${emailLimit.retryAfterSec}s and try again.`,
        },
        { status: 429 }
      );
    }

    if (purpose === "link") {
      const session = await getServerSession();
      const currentEmail = session?.email ?? body.currentEmail ?? null;
      const currentWallet = session?.wallet ?? body.currentWallet ?? null;

      const existing = await findAccountRecord({ email });
      const sameAccount = !!(existing && matchesAccount(existing, currentEmail, currentWallet));
      const taken =
        !sameAccount &&
        (!!(existing && existing.email) || (await isIdentityUsed("email", email, currentEmail)));
      if (taken) {
        return NextResponse.json({ error: DUPLICATE_EMAIL_ERROR, success: false }, { status: 400 });
      }
    }

    const emailUser = process.env.EMAIL_USER?.trim();
    const emailPass = process.env.EMAIL_PASS?.trim();
    if (!emailUser || !emailPass) {
      return NextResponse.json(
        { success: false, error: "Email delivery is not configured on the server." },
        { status: 503 }
      );
    }

    const otp = crypto.randomInt(100000, 1000000).toString();
    const secret = getAuthSecret();
    const hash = crypto.createHmac("sha256", secret).update(`${email}.${otp}`).digest("hex");

    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: emailUser,
        pass: emailPass,
      },
    });

    await transporter.sendMail({
      from: `"dSpaces" <${emailUser}>`,
      to: email,
      subject: "Your dSpaces Verification Code",
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 28px; text-align: center; background-color: #07080f; color: #f1f5f9; border-radius: 14px; max-width: 440px; margin: 0 auto;">
          <h2 style="color: #7c5cff; margin: 0 0 8px;">Sign in to dSpaces</h2>
          <p style="font-size: 14px; color: #94a3b8; margin: 0 0 20px;">Enter this 6-digit code to verify your email. It expires in 5 minutes.</p>
          <div style="font-size: 36px; font-weight: 700; letter-spacing: 8px; color: #ffffff; background-color: #151826; border: 1px solid rgba(255,255,255,0.12); padding: 14px 24px; border-radius: 12px; display: inline-block; font-family: monospace;">${otp}</div>
          <p style="font-size: 12px; color: #64748b; margin: 20px 0 0;">If you didn't request this code, you can safely ignore this email.</p>
        </div>
      `,
    });

    // Reset attempt counter for this email
    await kvSet(`otp_attempts_${email}`, 0, 300);

    const res = NextResponse.json({ success: true, message: "Verification code sent." });
    const cookieOpts = {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax" as const,
      path: "/",
      maxAge: 300,
    };
    res.cookies.set("otp_hash", hash, cookieOpts);
    res.cookies.set("otp_email", email, cookieOpts);
    return res;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to send email";
    return NextResponse.json(
      { success: false, error: message.includes("NEXTAUTH_SECRET") ? message : "Failed to send verification email." },
      { status: 500 }
    );
  }
}
