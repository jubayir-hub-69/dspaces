import crypto from "crypto";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { kvGet, kvSet } from "./kv";

export const SESSION_COOKIE_NAME = "dspaces_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 14; // 14 days
const DEV_FALLBACK_SECRET = "dspaces_dev_only_ephemeral_secret_do_not_use_in_prod";

export type SessionPayload = {
  /** Stable unique user identifier (survives display name renames). */
  uid: string;
  email: string | null;
  wallet: string | null;
  primaryAuth: "email" | "wallet";
  iat: number;
  exp: number;
};

export function getAuthSecret(): string {
  const secret = process.env.NEXTAUTH_SECRET?.trim();
  if (secret && secret.length >= 16) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("NEXTAUTH_SECRET must be set (minimum 16 characters) in production.");
  }
  return DEV_FALLBACK_SECRET;
}

export function deriveUserId(opts: { wallet?: string | null; email?: string | null }): string {
  const wallet = (opts.wallet || "").trim();
  if (wallet) return `w_${wallet}`;
  const email = (opts.email || "").trim().toLowerCase();
  if (email) {
    const hash = crypto.createHash("sha256").update(email).digest("hex").slice(0, 20);
    return `e_${hash}`;
  }
  return `u_${crypto.randomBytes(12).toString("hex")}`;
}

function sign(data: string): string {
  return crypto.createHmac("sha256", getAuthSecret()).update(data).digest("base64url");
}

export function encodeSessionToken(input: {
  uid?: string;
  email?: string | null;
  wallet?: string | null;
  primaryAuth: "email" | "wallet";
}): string {
  const now = Math.floor(Date.now() / 1000);
  const email = input.email ? input.email.trim().toLowerCase() : null;
  const wallet = input.wallet ? input.wallet.trim() : null;
  const payload: SessionPayload = {
    uid: input.uid || deriveUserId({ wallet, email }),
    email,
    wallet,
    primaryAuth: input.primaryAuth,
    iat: now,
    exp: now + SESSION_MAX_AGE_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = sign(encoded);
  return `${encoded}.${signature}`;
}

export function decodeSessionToken(token?: string | null): SessionPayload | null {
  if (!token || typeof token !== "string") return null;
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const encoded = token.slice(0, dot);
  const providedSig = token.slice(dot + 1);
  if (!encoded || !providedSig) return null;

  try {
    const expectedSig = sign(encoded);
    const a = Buffer.from(providedSig, "utf8");
    const b = Buffer.from(expectedSig, "utf8");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as SessionPayload;
    if (!payload?.uid || typeof payload.exp !== "number") return null;
    if (payload.exp <= Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export async function getServerSession(): Promise<SessionPayload | null> {
  try {
    const store = await cookies();
    const raw = store.get(SESSION_COOKIE_NAME)?.value;
    return decodeSessionToken(raw);
  } catch {
    return null;
  }
}

export function setSessionCookie(
  res: NextResponse,
  input: {
    uid?: string;
    email?: string | null;
    wallet?: string | null;
    primaryAuth: "email" | "wallet";
  }
): SessionPayload {
  const token = encodeSessionToken(input);
  const decoded = decodeSessionToken(token)!;
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  return decoded;
}

export function clearSessionCookie(res: NextResponse) {
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  try {
    const bufA = Buffer.from(a, "hex");
    const bufB = Buffer.from(b, "hex");
    if (bufA.length === 0 || bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

type RateBucket = { count: number; resetAt: number };

/**
 * Simple fixed-window rate limiter backed by durable storage (with graceful allow on transient errors).
 */
export async function checkRateLimit(
  bucketKey: string,
  maxRequests: number,
  windowSeconds: number
): Promise<{ allowed: boolean; remaining: number; retryAfterSec: number }> {
  const now = Date.now();
  const key = `ratelimit:${bucketKey}`;
  try {
    const current = await kvGet<RateBucket>(key);
    if (!current || current.resetAt <= now) {
      const next: RateBucket = { count: 1, resetAt: now + windowSeconds * 1000 };
      await kvSet(key, next, windowSeconds);
      return { allowed: true, remaining: Math.max(0, maxRequests - 1), retryAfterSec: windowSeconds };
    }
    if (current.count >= maxRequests) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
      };
    }
    const remainingTtl = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
    await kvSet(key, { count: current.count + 1, resetAt: current.resetAt }, remainingTtl);
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - (current.count + 1)),
      retryAfterSec: remainingTtl,
    };
  } catch {
    return { allowed: true, remaining: maxRequests, retryAfterSec: windowSeconds };
  }
}
