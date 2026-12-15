import { del as blobDel, get as blobGet, list as blobList, put as blobPut } from "@vercel/blob";

type StorageProvider = "upstash" | "blob" | "kv" | "memory";

type StoredEnvelope<T> = {
  v: T;
  exp?: number;
};

type MemEntry = {
  raw: string;
  exp?: number;
};

const globalMem = globalThis as unknown as {
  __dspacesMemStore?: Map<string, MemEntry>;
  __dspacesDeadKvUntil?: number;
};

function memStore(): Map<string, MemEntry> {
  if (!globalMem.__dspacesMemStore) {
    globalMem.__dspacesMemStore = new Map<string, MemEntry>();
  }
  return globalMem.__dspacesMemStore;
}

function upstashConfig(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token || url === "[SENSITIVE]" || token === "[SENSITIVE]") return null;
  return { url: url.replace(/\/$/, ""), token };
}

function blobConfigured(): boolean {
  const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
  return !!token && token !== "[SENSITIVE]";
}

function legacyKvConfig(): { url: string; token: string } | null {
  const url = process.env.KV_REST_API_URL?.trim();
  const token = process.env.KV_REST_API_TOKEN?.trim();
  if (!url || !token || url === "[SENSITIVE]" || token === "[SENSITIVE]") return null;
  if (globalMem.__dspacesDeadKvUntil && Date.now() < globalMem.__dspacesDeadKvUntil) {
    return null;
  }
  return { url: url.replace(/\/$/, ""), token };
}

export function activeStorageProvider(): StorageProvider {
  if (upstashConfig()) return "upstash";
  if (blobConfigured()) return "blob";
  if (legacyKvConfig()) return "kv";
  return "memory";
}

export function isKvConfigured(): boolean {
  return activeStorageProvider() !== "memory";
}

function safeBlobPath(key: string): string {
  const normalized = key.replace(/[^a-zA-Z0-9._:/-]/g, "_").replace(/\.\.+/g, "_");
  return `dspaces-state/${normalized}.json`;
}

function safeBlobPrefix(prefix: string): string {
  const normalized = prefix.replace(/[^a-zA-Z0-9._:/-]/g, "_").replace(/\.\.+/g, "_");
  return `dspaces-state/${normalized}`;
}

function parseValue<T>(raw: unknown): T | null {
  if (raw == null) return null;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return raw as unknown as T;
    }
  }
  return raw as T;
}

/**
 * Upstash REST API via JSON POST body — avoids URL path length limits (414)
 * and encoding bugs with Base64 avatars, spaces, or large transcripts.
 */
async function upstashCommand<T>(
  cfg: { url: string; token: string },
  command: Array<string | number>
): Promise<{ ok: boolean; result?: T; networkError?: boolean }> {
  try {
    const res = await fetch(cfg.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(command),
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      return { ok: false };
    }
    const data = (await res.json().catch(() => ({}))) as { result?: T };
    return { ok: true, result: data.result };
  } catch {
    return { ok: false, networkError: true };
  }
}

async function blobReadByPathname<T>(pathname: string): Promise<T | null> {
  try {
    const result = await blobGet(pathname, {
      access: "private",
      useCache: false,
    });
    if (!result || result.statusCode !== 200 || !result.stream) return null;
    const text = await new Response(result.stream).text();
    const env = JSON.parse(text) as StoredEnvelope<T>;
    if (env.exp && env.exp <= Date.now()) {
      void blobDel(pathname).catch(() => {});
      return null;
    }
    return env.v ?? null;
  } catch {
    return null;
  }
}

async function blobRead<T>(key: string): Promise<T | null> {
  return blobReadByPathname<T>(safeBlobPath(key));
}

async function blobListValues<T>(prefix: string, limit = 200): Promise<T[]> {
  const fullPrefix = safeBlobPrefix(prefix);
  const allBlobs: Array<{ pathname: string }> = [];
  let cursor: string | undefined;
  let pages = 0;

  while (pages < 5) {
    pages++;
    const page = await blobList({
      prefix: fullPrefix,
      limit: 1000,
      ...(cursor ? { cursor } : {}),
    });
    for (const b of page.blobs) {
      allBlobs.push({ pathname: b.pathname });
    }
    if (!page.hasMore || !page.cursor) break;
    cursor = page.cursor;
  }

  if (allBlobs.length === 0) return [];

  // Lexicographic sort on pathname keeps zero-padded timestamp keys ordered oldest -> newest
  allBlobs.sort((a, b) => a.pathname.localeCompare(b.pathname));
  const target = limit > 0 ? allBlobs.slice(-limit) : allBlobs;

  const out: T[] = [];
  const BATCH_SIZE = 20;
  for (let i = 0; i < target.length; i += BATCH_SIZE) {
    const slice = target.slice(i, i + BATCH_SIZE);
    const values = await Promise.all(slice.map((b) => blobReadByPathname<T>(b.pathname)));
    for (const v of values) {
      if (v != null) out.push(v);
    }
  }
  return out;
}

async function blobWrite(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
  const envelope: StoredEnvelope<unknown> = {
    v: value,
    ...(ttlSeconds && ttlSeconds > 0 ? { exp: Date.now() + ttlSeconds * 1000 } : {}),
  };
  await blobPut(safeBlobPath(key), JSON.stringify(envelope), {
    access: "private",
    allowOverwrite: true,
    addRandomSuffix: false,
    contentType: "application/json",
  });
}

async function blobRemove(key: string): Promise<void> {
  try {
    await blobDel(safeBlobPath(key));
  } catch {
    // Ignore missing blob deletions.
  }
}

function memGet<T>(key: string): T | null {
  const entry = memStore().get(key);
  if (!entry) return null;
  if (entry.exp && entry.exp <= Date.now()) {
    memStore().delete(key);
    return null;
  }
  return parseValue<T>(entry.raw);
}

function memSet(key: string, value: unknown, ttlSeconds?: number): void {
  memStore().set(key, {
    raw: JSON.stringify(value),
    ...(ttlSeconds && ttlSeconds > 0 ? { exp: Date.now() + ttlSeconds * 1000 } : {}),
  });
}

export async function kvGet<T>(key: string): Promise<T | null> {
  const provider = activeStorageProvider();

  if (provider === "upstash") {
    const cfg = upstashConfig()!;
    const out = await upstashCommand<unknown>(cfg, ["GET", key]);
    if (out.ok) return parseValue<T>(out.result);
    if (blobConfigured()) return blobRead<T>(key);
    return memGet<T>(key);
  }

  if (provider === "blob") {
    return blobRead<T>(key);
  }

  if (provider === "kv") {
    const cfg = legacyKvConfig()!;
    const out = await upstashCommand<unknown>(cfg, ["GET", key]);
    if (out.ok) return parseValue<T>(out.result);
    if (out.networkError) {
      // Circuit-break dead/uninstalled KV host for 5 minutes to prevent cascading fetch failed errors.
      globalMem.__dspacesDeadKvUntil = Date.now() + 5 * 60 * 1000;
    }
    return memGet<T>(key);
  }

  return memGet<T>(key);
}

export async function kvSet(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
  const provider = activeStorageProvider();
  const serialized = JSON.stringify(value);

  if (provider === "upstash") {
    const cfg = upstashConfig()!;
    const cmd: Array<string | number> =
      ttlSeconds && ttlSeconds > 0 ? ["SET", key, serialized, "EX", Math.ceil(ttlSeconds)] : ["SET", key, serialized];
    const out = await upstashCommand(cfg, cmd);
    if (out.ok) return;
    if (blobConfigured()) {
      await blobWrite(key, value, ttlSeconds);
      return;
    }
    memSet(key, value, ttlSeconds);
    return;
  }

  if (provider === "blob") {
    await blobWrite(key, value, ttlSeconds);
    return;
  }

  if (provider === "kv") {
    const cfg = legacyKvConfig()!;
    const cmd: Array<string | number> =
      ttlSeconds && ttlSeconds > 0 ? ["SET", key, serialized, "EX", Math.ceil(ttlSeconds)] : ["SET", key, serialized];
    const out = await upstashCommand(cfg, cmd);
    if (out.ok) return;
    if (out.networkError) {
      globalMem.__dspacesDeadKvUntil = Date.now() + 5 * 60 * 1000;
    }
    memSet(key, value, ttlSeconds);
    return;
  }

  memSet(key, value, ttlSeconds);
}

export async function kvDel(key: string): Promise<void> {
  const provider = activeStorageProvider();
  if (provider === "upstash") {
    const cfg = upstashConfig()!;
    await upstashCommand(cfg, ["DEL", key]);
    return;
  }
  if (provider === "blob") {
    await blobRemove(key);
    return;
  }
  if (provider === "kv") {
    const cfg = legacyKvConfig()!;
    await upstashCommand(cfg, ["DEL", key]);
    return;
  }
  memStore().delete(key);
}

export async function kvGetJson<T>(key: string, fallback: T): Promise<T> {
  const value = await kvGet<T>(key);
  return value == null ? fallback : value;
}

function redisListKey(prefix: string): string {
  return `list:${prefix.replace(/\/+$/, "")}`;
}

function memListValues<T>(prefix: string, limit = 200): T[] {
  const now = Date.now();
  const matched: Array<[string, MemEntry]> = [];
  for (const [k, entry] of memStore().entries()) {
    if (!k.startsWith(prefix)) continue;
    if (entry.exp && entry.exp <= now) {
      memStore().delete(k);
      continue;
    }
    matched.push([k, entry]);
  }
  matched.sort((a, b) => a[0].localeCompare(b[0]));
  const slice = limit > 0 ? matched.slice(-limit) : matched;
  const out: T[] = [];
  for (const [, entry] of slice) {
    const parsed = parseValue<T>(entry.raw);
    if (parsed != null) out.push(parsed);
  }
  return out;
}

/**
 * Concurrency-safe append to a prefixed collection:
 * - On Vercel Blob: writes an immutable per-item blob (`<prefix><itemKey>`) with zero read-modify-write races.
 * - On Upstash / KV Redis: atomic `RPUSH` + `LTRIM` + `EXPIRE`.
 * - In memory: stores under `<prefix><itemKey>`.
 */
export async function kvAppendToPrefix<T>(
  prefix: string,
  itemKey: string,
  value: T,
  options?: { ttlSeconds?: number; maxItems?: number }
): Promise<void> {
  const ttlSeconds = options?.ttlSeconds;
  const maxItems = options?.maxItems ?? 200;
  const fullKey = `${prefix}${itemKey}`;
  const provider = activeStorageProvider();

  if (provider === "upstash") {
    const cfg = upstashConfig()!;
    const listKey = redisListKey(prefix);
    const push = await upstashCommand(cfg, ["RPUSH", listKey, JSON.stringify(value)]);
    if (push.ok) {
      if (maxItems > 0) {
        void upstashCommand(cfg, ["LTRIM", listKey, -maxItems, -1]);
      }
      if (ttlSeconds && ttlSeconds > 0) {
        void upstashCommand(cfg, ["EXPIRE", listKey, Math.ceil(ttlSeconds)]);
      }
      return;
    }
    if (blobConfigured()) {
      await blobWrite(fullKey, value, ttlSeconds);
      return;
    }
    memSet(fullKey, value, ttlSeconds);
    return;
  }

  if (provider === "blob") {
    await blobWrite(fullKey, value, ttlSeconds);
    return;
  }

  if (provider === "kv") {
    const cfg = legacyKvConfig()!;
    const listKey = redisListKey(prefix);
    const push = await upstashCommand(cfg, ["RPUSH", listKey, JSON.stringify(value)]);
    if (push.ok) {
      if (maxItems > 0) {
        void upstashCommand(cfg, ["LTRIM", listKey, -maxItems, -1]);
      }
      if (ttlSeconds && ttlSeconds > 0) {
        void upstashCommand(cfg, ["EXPIRE", listKey, Math.ceil(ttlSeconds)]);
      }
      return;
    }
    if (push.networkError) {
      globalMem.__dspacesDeadKvUntil = Date.now() + 5 * 60 * 1000;
    }
    memSet(fullKey, value, ttlSeconds);
    return;
  }

  memSet(fullKey, value, ttlSeconds);
}

/**
 * Lists up to `limit` latest entries stored under `prefix` via `kvAppendToPrefix`.
 */
export async function kvListByPrefix<T>(prefix: string, limit = 200): Promise<T[]> {
  const provider = activeStorageProvider();

  if (provider === "upstash") {
    const cfg = upstashConfig()!;
    const listKey = redisListKey(prefix);
    const start = limit > 0 ? -limit : 0;
    const out = await upstashCommand<unknown[]>(cfg, ["LRANGE", listKey, start, -1]);
    if (out.ok && Array.isArray(out.result)) {
      return out.result
        .map((item) => parseValue<T>(item))
        .filter((item): item is T => item != null);
    }
    if (blobConfigured()) {
      return blobListValues<T>(prefix, limit);
    }
    return memListValues<T>(prefix, limit);
  }

  if (provider === "blob") {
    return blobListValues<T>(prefix, limit);
  }

  if (provider === "kv") {
    const cfg = legacyKvConfig()!;
    const listKey = redisListKey(prefix);
    const start = limit > 0 ? -limit : 0;
    const out = await upstashCommand<unknown[]>(cfg, ["LRANGE", listKey, start, -1]);
    if (out.ok && Array.isArray(out.result)) {
      return out.result
        .map((item) => parseValue<T>(item))
        .filter((item): item is T => item != null);
    }
    if (out.networkError) {
      globalMem.__dspacesDeadKvUntil = Date.now() + 5 * 60 * 1000;
    }
    return memListValues<T>(prefix, limit);
  }

  return memListValues<T>(prefix, limit);
}

export async function checkStorageHealth(): Promise<{
  provider: StorageProvider;
  durable: boolean;
  healthy: boolean;
}> {
  const provider = activeStorageProvider();
  if (provider === "upstash") {
    const cfg = upstashConfig()!;
    const ping = await upstashCommand(cfg, ["PING"]);
    return { provider, durable: true, healthy: ping.ok };
  }
  if (provider === "blob") {
    return { provider, durable: true, healthy: true };
  }
  if (provider === "kv") {
    const cfg = legacyKvConfig()!;
    const ping = await upstashCommand(cfg, ["PING"]);
    return { provider, durable: true, healthy: ping.ok };
  }
  return { provider: "memory", durable: false, healthy: true };
}
