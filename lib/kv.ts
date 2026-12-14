import { del as blobDel, get as blobGet, put as blobPut } from "@vercel/blob";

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

async function blobRead<T>(key: string): Promise<T | null> {
  try {
    const result = await blobGet(safeBlobPath(key), {
      access: "private",
      useCache: false,
    });
    if (!result || result.statusCode !== 200 || !result.stream) return null;
    const text = await new Response(result.stream).text();
    const env = JSON.parse(text) as StoredEnvelope<T>;
    if (env.exp && env.exp <= Date.now()) {
      void blobDel(safeBlobPath(key)).catch(() => {});
      return null;
    }
    return env.v ?? null;
  } catch {
    return null;
  }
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
