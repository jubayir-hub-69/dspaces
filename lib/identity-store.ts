import crypto from "crypto";
import { isKvConfigured as storageConfigured, kvGet, kvSet } from "./kv";
import { deriveUserId } from "./session";
import { sanitizeAvatarUrl } from "./types";

const EMAIL_ERROR = "This email is already connected to another account.";
const WALLET_ERROR = "This wallet is already used in another account.";

export type IdentityType = "email" | "wallet";

export type AccountRecord = {
  uid: string;
  email: string | null;
  wallet: string | null;
  primary_auth: "email" | "wallet";
  name?: string;
  avatar?: string;
  updatedAt?: number;
};

export function normalizeIdentity(type: IdentityType, value: string): string {
  const trimmed = (value || "").trim();
  return type === "email" ? trimmed.toLowerCase() : trimmed;
}

export function takenError(type: IdentityType): string {
  return type === "email" ? EMAIL_ERROR : WALLET_ERROR;
}

export function isKvConfigured(): boolean {
  return storageConfigured();
}

function emailIndexKey(email: string): string {
  const hash = crypto.createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
  return `idx_email_${hash}`;
}

function walletIndexKey(wallet: string): string {
  return `idx_wallet_${wallet.trim()}`;
}

function accountKey(uid: string): string {
  return `account_${uid}`;
}

export function matchesAccount(account: AccountRecord, email?: string | null, wallet?: string | null): boolean {
  const emailNorm = email ? normalizeIdentity("email", email) : "";
  const walletNorm = wallet ? normalizeIdentity("wallet", wallet) : "";
  if (emailNorm && account.email && normalizeIdentity("email", account.email) === emailNorm) return true;
  if (walletNorm && account.wallet && account.wallet === walletNorm) return true;
  return false;
}

function serializeAccount(account: AccountRecord): AccountRecord {
  return {
    uid: account.uid || deriveUserId({ wallet: account.wallet, email: account.email }),
    email: account.email || null,
    wallet: account.wallet || null,
    primary_auth: account.primary_auth,
    name: account.name,
    avatar: sanitizeAvatarUrl(account.avatar),
    updatedAt: account.updatedAt,
  };
}

async function resolveUid(opts: {
  uid?: string | null;
  email?: string | null;
  wallet?: string | null;
}): Promise<string | null> {
  if (opts.uid) return opts.uid;
  if (opts.wallet) {
    const mapped = await kvGet<string>(walletIndexKey(opts.wallet));
    if (mapped) return mapped;
  }
  if (opts.email) {
    const mapped = await kvGet<string>(emailIndexKey(opts.email));
    if (mapped) return mapped;
  }
  return null;
}

export async function findAccountRecord(opts: {
  uid?: string | null;
  email?: string | null;
  wallet?: string | null;
}): Promise<AccountRecord | null> {
  const uid = await resolveUid(opts);
  if (!uid) return null;
  const record = await kvGet<AccountRecord>(accountKey(uid));
  if (!record) return null;
  return serializeAccount(record);
}

export async function isIdentityUsed(
  type: IdentityType,
  value: string,
  except?: string | null
): Promise<boolean> {
  const normalized = normalizeIdentity(type, value);
  if (!normalized) return false;
  const skip = except ? normalizeIdentity(type, except) : "";
  if (skip && normalized === skip) return false;

  const ownerUid = await kvGet<string>(
    type === "email" ? emailIndexKey(normalized) : walletIndexKey(normalized)
  );
  if (!ownerUid) return false;

  const account = await kvGet<AccountRecord>(accountKey(ownerUid));
  if (!account) return false;
  if (type === "email") {
    const accEmail = account.email ? normalizeIdentity("email", account.email) : "";
    return !skip || accEmail !== skip;
  }
  return !skip || account.wallet !== skip;
}

export async function claimIdentity(
  type: IdentityType,
  value: string,
  except?: string | null
): Promise<{ ok: boolean; error?: string; dbConnected: boolean }> {
  const normalized = normalizeIdentity(type, value);
  if (!normalized) {
    return {
      ok: false,
      error: type === "email" ? "Email is required" : "Wallet is required",
      dbConnected: true,
    };
  }
  const used = await isIdentityUsed(type, normalized, except);
  if (used) {
    return { ok: false, error: takenError(type), dbConnected: true };
  }
  return { ok: true, dbConnected: true };
}

export async function upsertAccountRecord(patch: {
  uid?: string | null;
  email?: string | null;
  wallet?: string | null;
  primary_auth?: "email" | "wallet";
  name?: string;
  avatar?: string;
}): Promise<AccountRecord> {
  const email = patch.email ? normalizeIdentity("email", patch.email) : "";
  const wallet = patch.wallet ? normalizeIdentity("wallet", patch.wallet) : "";

  const existingUid = await resolveUid({
    uid: patch.uid,
    email: email || null,
    wallet: wallet || null,
  });
  const existing = existingUid ? await kvGet<AccountRecord>(accountKey(existingUid)) : null;

  const uid =
    existing?.uid ||
    patch.uid ||
    deriveUserId({ wallet: wallet || null, email: email || null });

  const nextEmail = email || existing?.email || null;
  const nextWallet = wallet || existing?.wallet || null;
  const nextAvatar =
    patch.avatar !== undefined ? sanitizeAvatarUrl(patch.avatar) : sanitizeAvatarUrl(existing?.avatar);

  const next: AccountRecord = {
    uid,
    email: nextEmail,
    wallet: nextWallet,
    primary_auth:
      existing?.primary_auth ||
      patch.primary_auth ||
      (nextEmail && !nextWallet ? "email" : "wallet"),
    name: patch.name !== undefined ? patch.name : existing?.name,
    avatar: nextAvatar,
    updatedAt: Date.now(),
  };

  await kvSet(accountKey(uid), next);
  if (nextEmail) {
    await kvSet(emailIndexKey(nextEmail), uid);
  }
  if (nextWallet) {
    await kvSet(walletIndexKey(nextWallet), uid);
  }
  return serializeAccount(next);
}
