export type PrimaryAuth = "email" | "wallet";

export function getDb(): any[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem("dspaces_db") || "[]");
  } catch {
    return [];
  }
}

export function saveDb(db: any[]) {
  try {
    localStorage.setItem("dspaces_db", JSON.stringify(db));
  } catch {
    // Ignore storage quota errors
  }
}

export function normalizeEmail(email: string) {
  return (email || "").trim().toLowerCase();
}

export function isSameAccount(a: any, b: any) {
  if (!a || !b) return false;
  if (a.uid && b.uid && a.uid === b.uid) return true;
  if (a.email && b.email && normalizeEmail(a.email) === normalizeEmail(b.email)) return true;
  if (a.wallet && b.wallet && a.wallet === b.wallet) return true;
  return false;
}

export function isImageAvatar(avatar?: string | null) {
  if (!avatar || typeof avatar !== "string") return false;
  const trimmed = avatar.trim();
  if (/["'<>\\\s]/.test(trimmed)) return false;
  return (
    /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed) ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://")
  );
}

/**
 * Resize and compress user avatar to a compact 160x160 WebP/JPEG data URL (~8–15KB)
 * so avatars never bloat localStorage, LiveKit metadata, or backend storage.
 */
export async function compressAvatarFile(file: File, size = 160): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image file."));
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result || ""));
          return;
        }
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        try {
          const webp = canvas.toDataURL("image/webp", 0.82);
          if (webp.startsWith("data:image/webp")) {
            resolve(webp);
            return;
          }
        } catch {
          // Fallback to JPEG below
        }
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

export function initialFromAccount(name?: string, email?: string, wallet?: string) {
  const source = (name && name.trim()) || (email ? email.split("@")[0] : "") || wallet || "?";
  return (source.charAt(0) || "?").toUpperCase();
}

export function readPrimaryAuthFlag(): PrimaryAuth | null {
  if (typeof window === "undefined") return null;
  const flag = localStorage.getItem("dspaces_primary_auth");
  if (flag === "wallet" || flag === "email") return flag;
  return null;
}

export function writePrimaryAuthFlag(value: PrimaryAuth) {
  if (typeof window === "undefined") return;
  localStorage.setItem("dspaces_primary_auth", value);
}

export function accountPrimaryAuth(acc: any): PrimaryAuth | null {
  if (acc?.primary_auth === "wallet" || acc?.primary_auth === "email") return acc.primary_auth;
  if (acc?.primaryAuth === "wallet" || acc?.primaryAuth === "email") return acc.primaryAuth;
  return null;
}

export function withPrimaryAuth(acc: any, value: PrimaryAuth) {
  return { ...acc, primary_auth: value, primaryAuth: value };
}

export function resolvePrimaryAuth(acc: any): PrimaryAuth {
  const stored = accountPrimaryAuth(acc) || readPrimaryAuthFlag();
  if (stored) return stored;
  const sessionId = typeof window !== "undefined" ? localStorage.getItem("dspaces_active_session") : null;
  if (sessionId && acc?.wallet && sessionId === acc.wallet) return "wallet";
  if (sessionId && acc?.email && sessionId === acc.email) return "email";
  if (acc?.wallet && !acc?.email) return "wallet";
  return "email";
}

export function formatPrimaryIdentity(acc: any) {
  if (!acc) return "";
  const primary = resolvePrimaryAuth(acc);
  if (primary === "wallet" && acc.wallet) {
    return `${acc.wallet.substring(0, 4)}...${acc.wallet.substring(acc.wallet.length - 4)}`;
  }
  if (primary === "email" && acc.email) return acc.email;
  if (acc.wallet) return `${acc.wallet.substring(0, 4)}...${acc.wallet.substring(acc.wallet.length - 4)}`;
  return acc.email || "";
}

export function emailTakenByOther(email: string, current?: any) {
  const normalized = normalizeEmail(email);
  if (!normalized) return false;
  return getDb().some(
    (a: any) => a.email && normalizeEmail(a.email) === normalized && !isSameAccount(a, current)
  );
}

export function walletTakenByOther(wallet: string, current?: any) {
  if (!wallet) return false;
  return getDb().some((a: any) => a.wallet && a.wallet === wallet && !isSameAccount(a, current));
}

export async function checkEmailAvailable(
  email: string,
  current?: any
): Promise<{ ok: boolean; error?: string }> {
  const normalized = normalizeEmail(email);
  if (!normalized) return { ok: false, error: "Please enter a valid email address." };
  if (emailTakenByOther(normalized, current)) {
    return { ok: false, error: "This email is already connected to another account." };
  }
  try {
    const res = await fetch("/api/global-db", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CHECK",
        type: "email",
        value: normalized,
        currentEmail: current?.email || null,
        currentWallet: current?.wallet || null,
      }),
    });
    const data = await readJsonSafe(res);
    if (data.isUsed) {
      return { ok: false, error: data.error || "This email is already connected to another account." };
    }
  } catch {
    // Fall back to local check if offline
  }
  return { ok: true };
}

export async function checkWalletAvailable(
  wallet: string,
  current?: any
): Promise<{ ok: boolean; error?: string }> {
  if (!wallet) return { ok: false, error: "Missing wallet address." };
  if (walletTakenByOther(wallet, current)) {
    return { ok: false, error: "This wallet is already used in another account." };
  }
  try {
    const res = await fetch("/api/global-db", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CHECK",
        type: "wallet",
        value: wallet,
        currentEmail: current?.email || null,
        currentWallet: current?.wallet || null,
      }),
    });
    const data = await readJsonSafe(res);
    if (data.isUsed) {
      return { ok: false, error: data.error || "This wallet is already used in another account." };
    }
  } catch {
    // Fall back to local check if offline
  }
  return { ok: true };
}

export async function linkIdentityOnServer(
  type: "email" | "wallet",
  value: string,
  current?: any
): Promise<{ ok: boolean; error?: string; account?: any }> {
  const payload = {
    action: "LINK",
    type,
    value,
    currentEmail: current?.email || null,
    currentWallet: current?.wallet || null,
    primary_auth: accountPrimaryAuth(current),
    name: current?.name,
  };
  try {
    const res = await fetch("/api/global-db", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await readJsonSafe(res);
    if (!res.ok || !data.success) {
      return {
        ok: false,
        error:
          data.error ||
          (type === "email"
            ? "This email is already connected to another account."
            : "This wallet is already used in another account."),
      };
    }
    return { ok: true, account: data.account };
  } catch {
    return { ok: false, error: "Could not verify identity with the server." };
  }
}

export function mergeServerAccount(serverAcc: any, fallback?: any) {
  if (!serverAcc && !fallback) return null;
  const merged = {
    ...(fallback || {}),
    ...(serverAcc || {}),
    uid: serverAcc?.uid || fallback?.uid,
    email: serverAcc?.email || fallback?.email || null,
    wallet: serverAcc?.wallet || fallback?.wallet || null,
    name:
      serverAcc?.name ||
      fallback?.name ||
      (serverAcc?.email ? String(serverAcc.email).split("@")[0] : ""),
    avatar: serverAcc?.avatar || fallback?.avatar || "",
  };
  const primary =
    serverAcc?.primary_auth ||
    fallback?.primary_auth ||
    fallback?.primaryAuth ||
    resolvePrimaryAuth(merged);
  const next = withPrimaryAuth(merged, primary);

  const db = getDb();
  const idx = db.findIndex((a: any) => isSameAccount(a, next));
  if (idx >= 0) {
    db[idx] = { ...db[idx], ...next };
  } else {
    db.unshift(next);
  }
  saveDb(db);
  writePrimaryAuthFlag(primary);
  return next;
}

export async function fetchServerSessionAccount() {
  try {
    const res = await fetch("/api/session", { cache: "no-store" });
    const data = await readJsonSafe(res);
    if (data.authenticated && data.account) {
      return data.account;
    }
    return null;
  } catch {
    return null;
  }
}

export async function clearServerSession() {
  try {
    await fetch("/api/session", { method: "DELETE" });
  } catch {
    // Best-effort server logout
  }
}

export async function fetchServerAccount(opts: { email?: string | null; wallet?: string | null }) {
  const email = opts.email || null;
  const wallet = opts.wallet || null;
  const type = email ? "email" : "wallet";
  const value = email || wallet;
  if (!value) return null;
  try {
    const res = await fetch("/api/global-db", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "GET_ACCOUNT",
        type,
        value,
        currentEmail: email,
        currentWallet: wallet,
      }),
    });
    const data = await readJsonSafe(res);
    const account = data.account || null;
    if (!account) return null;
    return {
      ...account,
      email: account.email ?? email ?? null,
      wallet: account.wallet ?? wallet ?? null,
    };
  } catch {
    return null;
  }
}

export async function readJsonSafe(res: Response) {
  try {
    return await res.json();
  } catch {
    return {};
  }
}
