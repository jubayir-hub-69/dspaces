import crypto from "crypto";
import { isKvConfigured as storageConfigured, kvDel, kvGet, kvSet } from "./kv";
import { deriveUserId } from "./session";
import { sanitizeAvatarUrl } from "./types";

const EMAIL_ERROR = "This email is already connected to another account.";
const WALLET_ERROR = "This wallet is already used in another account.";
const SLOT_EMAIL_ERROR = "Your account already has a linked email address.";
const SLOT_WALLET_ERROR = "Your account already has a linked Solana wallet.";

export type IdentityType = "email" | "wallet";

export type IdentityConflictCode =
  | "IDENTITY_TAKEN"
  | "SLOT_ALREADY_BOUND"
  | "CONCURRENT_CLAIM";

export class IdentityConflictError extends Error {
  readonly status = 409;
  readonly code: IdentityConflictCode;

  constructor(message: string, code: IdentityConflictCode = "IDENTITY_TAKEN") {
    super(message);
    this.name = "IdentityConflictError";
    this.code = code;
  }
}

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

export function slotBoundError(type: IdentityType): string {
  return type === "email" ? SLOT_EMAIL_ERROR : SLOT_WALLET_ERROR;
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

function indexKeyFor(type: IdentityType, normalized: string): string {
  return type === "email" ? emailIndexKey(normalized) : walletIndexKey(normalized);
}

function accountKey(uid: string): string {
  return `account_${uid}`;
}

function recordHoldsIdentity(
  account: AccountRecord,
  type: IdentityType,
  normalized: string
): boolean {
  if (type === "email") {
    return !!account.email && normalizeIdentity("email", account.email) === normalized;
  }
  return !!account.wallet && normalizeIdentity("wallet", account.wallet) === normalized;
}

export function matchesAccount(
  account: AccountRecord,
  email?: string | null,
  wallet?: string | null
): boolean {
  const emailNorm = email ? normalizeIdentity("email", email) : "";
  const walletNorm = wallet ? normalizeIdentity("wallet", wallet) : "";
  if (emailNorm && account.email && normalizeIdentity("email", account.email) === emailNorm) {
    return true;
  }
  if (walletNorm && account.wallet && normalizeIdentity("wallet", account.wallet) === walletNorm) {
    return true;
  }
  return false;
}

function serializeAccount(account: AccountRecord): AccountRecord {
  const email = account.email ? normalizeIdentity("email", account.email) : null;
  const wallet = account.wallet ? normalizeIdentity("wallet", account.wallet) : null;
  return {
    uid: account.uid || deriveUserId({ wallet, email }),
    email,
    wallet,
    primary_auth: account.primary_auth || (email && !wallet ? "email" : "wallet"),
    name: account.name,
    avatar: sanitizeAvatarUrl(account.avatar),
    updatedAt: account.updatedAt,
  };
}

/**
 * Load an account strictly by its canonical uid. Returns null if not stored.
 */
export async function findAccountByUid(uid: string): Promise<AccountRecord | null> {
  const trimmed = (uid || "").trim();
  if (!trimmed) return null;
  const record = await kvGet<AccountRecord>(accountKey(trimmed));
  if (!record) return null;
  return serializeAccount(record);
}

/**
 * Resolve the authoritative owner of an email or wallet through its index key.
 * Dangling indexes (pointing to missing records or records no longer holding the value) return null.
 */
export async function resolveIdentityOwner(
  type: IdentityType,
  value: string
): Promise<AccountRecord | null> {
  const normalized = normalizeIdentity(type, value);
  if (!normalized) return null;

  const ownerUid = await kvGet<string>(indexKeyFor(type, normalized));
  if (!ownerUid) return null;

  const record = await findAccountByUid(ownerUid);
  if (!record) return null;
  if (!recordHoldsIdentity(record, type, normalized)) return null;
  return record;
}

/**
 * Lookup helper preserved for session/token callers.
 * When `uid` is provided, only loads `account_<uid>` (never falls through to another uid's index).
 * Otherwise resolves through the wallet or email index.
 */
export async function findAccountRecord(opts: {
  uid?: string | null;
  email?: string | null;
  wallet?: string | null;
}): Promise<AccountRecord | null> {
  if (opts.uid) {
    return findAccountByUid(opts.uid);
  }
  if (opts.wallet) {
    const byWallet = await resolveIdentityOwner("wallet", opts.wallet);
    if (byWallet) return byWallet;
  }
  if (opts.email) {
    const byEmail = await resolveIdentityOwner("email", opts.email);
    if (byEmail) return byEmail;
  }
  return null;
}

/**
 * Check whether an identity is owned by any account other than `exceptUid`.
 */
export async function isIdentityUsed(
  type: IdentityType,
  value: string,
  exceptUid?: string | null
): Promise<boolean> {
  const owner = await resolveIdentityOwner(type, value);
  if (!owner) return false;
  if (exceptUid && owner.uid === exceptUid) return false;
  return true;
}

export async function claimIdentity(
  type: IdentityType,
  value: string,
  exceptUid?: string | null
): Promise<{ ok: boolean; error?: string; dbConnected: boolean }> {
  const normalized = normalizeIdentity(type, value);
  if (!normalized) {
    return {
      ok: false,
      error: type === "email" ? "Email is required" : "Wallet is required",
      dbConnected: true,
    };
  }
  const used = await isIdentityUsed(type, normalized, exceptUid);
  if (used) {
    return { ok: false, error: takenError(type), dbConnected: true };
  }
  return { ok: true, dbConnected: true };
}

/**
 * Create a brand-new account for an unclaimed primary identity.
 * Writes the index first and re-reads to confirm ownership before persisting the account.
 * Note: Vercel Blob has no atomic CAS/SET NX; confirm-after-write narrows concurrent races.
 */
export async function createAccount(
  type: IdentityType,
  value: string,
  opts?: { name?: string; avatar?: string }
): Promise<AccountRecord> {
  const normalized = normalizeIdentity(type, value);
  if (!normalized) {
    throw new Error(type === "email" ? "Email is required." : "Wallet is required.");
  }

  const existingOwner = await resolveIdentityOwner(type, normalized);
  if (existingOwner) {
    throw new IdentityConflictError(takenError(type), "IDENTITY_TAKEN");
  }

  const uid = deriveUserId(type === "wallet" ? { wallet: normalized } : { email: normalized });
  const idxKey = indexKeyFor(type, normalized);

  const existingByUid = await findAccountByUid(uid);
  if (existingByUid) {
    if (recordHoldsIdentity(existingByUid, type, normalized)) {
      await kvSet(idxKey, uid);
      return existingByUid;
    }
    throw new IdentityConflictError(takenError(type), "IDENTITY_TAKEN");
  }

  // Write index first so a mid-flight crash only leaves a repairable dangling index.
  await kvSet(idxKey, uid);
  const confirmedUid = await kvGet<string>(idxKey);
  if (confirmedUid !== uid) {
    throw new IdentityConflictError(takenError(type), "CONCURRENT_CLAIM");
  }

  const next: AccountRecord = {
    uid,
    email: type === "email" ? normalized : null,
    wallet: type === "wallet" ? normalized : null,
    primary_auth: type,
    name:
      opts?.name?.trim() ||
      (type === "email" ? normalized.split("@")[0] : normalized.slice(0, 6)),
    avatar: sanitizeAvatarUrl(opts?.avatar),
    updatedAt: Date.now(),
  };

  await kvSet(accountKey(uid), next);

  const postUid = await kvGet<string>(idxKey);
  if (postUid && postUid !== uid) {
    await kvDel(accountKey(uid));
    throw new IdentityConflictError(takenError(type), "CONCURRENT_CLAIM");
  }

  return serializeAccount(next);
}

/**
 * Resolve an existing account by its email/wallet index (preserving canonical uid & primary_auth)
 * or create a brand-new account if no live index exists. Never creates a duplicate uid.
 */
export async function findOrCreateAccountForLogin(
  type: IdentityType,
  value: string,
  opts?: { name?: string }
): Promise<{ account: AccountRecord; created: boolean }> {
  const normalized = normalizeIdentity(type, value);
  if (!normalized) {
    throw new Error(type === "email" ? "Email is required." : "Wallet is required.");
  }

  const existing = await resolveIdentityOwner(type, normalized);
  if (existing) {
    return { account: existing, created: false };
  }

  try {
    const account = await createAccount(type, normalized, opts);
    return { account, created: true };
  } catch (err) {
    if (err instanceof IdentityConflictError) {
      const winner = await resolveIdentityOwner(type, normalized);
      if (winner) {
        return { account: winner, created: false };
      }
    }
    throw err;
  }
}

/**
 * Bind a secondary email or wallet onto an existing canonical account uid.
 * Enforces strict bidirectional 1:1 uniqueness:
 *  - Idempotent if the slot already equals `value` (repairs dangling index if needed).
 *  - Throws IdentityConflictError (409) if the slot already holds a different value.
 *  - Throws IdentityConflictError (409) if `value` is owned by any other live account uid.
 *  - Repairs dangling indexes pointing to missing/stale records.
 *  - Writes index first, confirms === uid, then persists the updated account record.
 */
export async function bindIdentity(
  uid: string,
  type: IdentityType,
  value: string
): Promise<AccountRecord> {
  const normalized = normalizeIdentity(type, value);
  if (!normalized) {
    throw new Error(type === "email" ? "Email is required." : "Wallet is required.");
  }

  const account = await findAccountByUid(uid);
  if (!account) {
    throw new Error("Account not found.");
  }

  const idxKey = indexKeyFor(type, normalized);
  const currentSlot =
    type === "email"
      ? account.email
        ? normalizeIdentity("email", account.email)
        : null
      : account.wallet
        ? normalizeIdentity("wallet", account.wallet)
        : null;

  if (currentSlot) {
    if (currentSlot === normalized) {
      const indexedUid = await kvGet<string>(idxKey);
      if (indexedUid !== account.uid) {
        await kvSet(idxKey, account.uid);
      }
      return account;
    }
    throw new IdentityConflictError(slotBoundError(type), "SLOT_ALREADY_BOUND");
  }

  const existingOwner = await resolveIdentityOwner(type, normalized);
  if (existingOwner && existingOwner.uid !== account.uid) {
    throw new IdentityConflictError(takenError(type), "IDENTITY_TAKEN");
  }

  // Write index first, then confirm ownership to narrow non-CAS storage races.
  await kvSet(idxKey, account.uid);
  const confirmedUid = await kvGet<string>(idxKey);
  if (confirmedUid !== account.uid) {
    throw new IdentityConflictError(takenError(type), "CONCURRENT_CLAIM");
  }

  // Re-read the account right before writing to catch concurrent slot binding on the same uid.
  const latest = (await findAccountByUid(account.uid)) || account;
  const latestSlot =
    type === "email"
      ? latest.email
        ? normalizeIdentity("email", latest.email)
        : null
      : latest.wallet
        ? normalizeIdentity("wallet", latest.wallet)
        : null;

  if (latestSlot && latestSlot !== normalized) {
    const currentIdx = await kvGet<string>(idxKey);
    if (currentIdx === account.uid) {
      await kvDel(idxKey);
    }
    throw new IdentityConflictError(slotBoundError(type), "SLOT_ALREADY_BOUND");
  }

  const next: AccountRecord = {
    uid: latest.uid,
    email: type === "email" ? normalized : latest.email,
    wallet: type === "wallet" ? normalized : latest.wallet,
    primary_auth: latest.primary_auth,
    name: latest.name,
    avatar: sanitizeAvatarUrl(latest.avatar),
    updatedAt: Date.now(),
  };

  await kvSet(accountKey(latest.uid), next);

  const postIdx = await kvGet<string>(idxKey);
  if (postIdx && postIdx !== latest.uid) {
    await kvSet(accountKey(latest.uid), latest);
    throw new IdentityConflictError(takenError(type), "CONCURRENT_CLAIM");
  }

  return serializeAccount(next);
}

/**
 * Update mutable profile display fields (name, avatar) without ever altering email, wallet, or primary_auth.
 */
export async function updateProfile(
  uid: string,
  patch: { name?: string; avatar?: string }
): Promise<AccountRecord | null> {
  const existing = await findAccountByUid(uid);
  if (!existing) return null;

  const next: AccountRecord = {
    uid: existing.uid,
    email: existing.email,
    wallet: existing.wallet,
    primary_auth: existing.primary_auth,
    name: patch.name !== undefined ? patch.name : existing.name,
    avatar:
      patch.avatar !== undefined
        ? sanitizeAvatarUrl(patch.avatar)
        : sanitizeAvatarUrl(existing.avatar),
    updatedAt: Date.now(),
  };

  await kvSet(accountKey(existing.uid), next);
  return serializeAccount(next);
}

/**
 * Safe backwards-compatible wrapper (used by /api/sync-avatar).
 * Never binds, overwrites, or merges email/wallet across uids.
 */
export async function upsertAccountRecord(patch: {
  uid?: string | null;
  email?: string | null;
  wallet?: string | null;
  primary_auth?: "email" | "wallet";
  name?: string;
  avatar?: string;
}): Promise<AccountRecord> {
  if (patch.uid) {
    const updated = await updateProfile(patch.uid, {
      name: patch.name,
      avatar: patch.avatar,
    });
    if (updated) return updated;
  }

  const email = patch.email ? normalizeIdentity("email", patch.email) : "";
  const wallet = patch.wallet ? normalizeIdentity("wallet", patch.wallet) : "";

  if (wallet) {
    const owner = await resolveIdentityOwner("wallet", wallet);
    if (owner) {
      if (patch.uid && owner.uid !== patch.uid) {
        throw new IdentityConflictError(takenError("wallet"), "IDENTITY_TAKEN");
      }
      return (
        (await updateProfile(owner.uid, { name: patch.name, avatar: patch.avatar })) || owner
      );
    }
  }

  if (email) {
    const owner = await resolveIdentityOwner("email", email);
    if (owner) {
      if (patch.uid && owner.uid !== patch.uid) {
        throw new IdentityConflictError(takenError("email"), "IDENTITY_TAKEN");
      }
      return (
        (await updateProfile(owner.uid, { name: patch.name, avatar: patch.avatar })) || owner
      );
    }
  }

  const primaryType: IdentityType =
    patch.primary_auth === "email" || (!wallet && !!email) ? "email" : "wallet";
  const primaryValue = primaryType === "email" ? email : wallet;
  if (!primaryValue) {
    throw new Error("Cannot persist account without an email or wallet.");
  }

  let account = await createAccount(primaryType, primaryValue, {
    name: patch.name,
    avatar: patch.avatar,
  });

  if (primaryType === "email" && wallet) {
    account = await bindIdentity(account.uid, "wallet", wallet);
  } else if (primaryType === "wallet" && email) {
    account = await bindIdentity(account.uid, "email", email);
  }

  return account;
}
