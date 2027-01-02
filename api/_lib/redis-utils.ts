import type { Redis } from '@upstash/redis';

export const DEFAULT_SCAN_COUNT = 1000;
const MAX_SCAN_ITERATIONS = 10_000;
const SCAN_DEADLINE_MS = 10_000;

// Upstash key-level locking keeps unrelated Redis clients unblocked during Lua eval.
export const RELEASE_LOCK_LUA =
  "#!lua flags=allow-key-locking\nif redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) else return 0 end";

export const INCR_WITH_EXPIRE_LUA =
  "#!lua flags=allow-key-locking\nlocal n = redis.call('incr', KEYS[1])\nif n == 1 then redis.call('expire', KEYS[1], tonumber(ARGV[1])) end\nreturn n";

export function ttlWithJitter(baseSec: number, ratio = 0.1): number {
  const safeBase = Math.max(1, Math.floor(baseSec));
  const spread = Math.max(1, Math.floor(safeBase * Math.max(0, Math.min(0.5, ratio))));
  const offset = Math.floor((Math.random() * 2 - 1) * spread);
  return Math.max(1, safeBase + offset);
}

export function parseScanResult(res: unknown): { cursor: string; keys: string[] } | null {
  let cursorRaw: unknown;
  let keysRaw: unknown;
  if (Array.isArray(res)) {
    if (res.length === 0) return null;
    cursorRaw = res[0];
    if (Array.isArray(res[1])) {
      keysRaw = res[1];
    } else if (res.length > 2) {
      keysRaw = res.slice(1);
    } else if (typeof res[1] === 'string') {
      keysRaw = [res[1]];
    }
  } else if (res && typeof res === 'object') {
    const obj = res as Record<string, unknown>;
    cursorRaw = obj.cursor ?? obj.nextCursor ?? obj.next_cursor;
    keysRaw = obj.keys ?? obj.result ?? obj.data;
  } else {
    return null;
  }
  if (cursorRaw === undefined && keysRaw === undefined) return null;
  const cursorStr =
    cursorRaw === undefined || cursorRaw === null ? '0' : String(cursorRaw).trim();
  const cursor = /^\d+$/.test(cursorStr) ? cursorStr : '0';
  const keys: string[] = [];
  if (Array.isArray(keysRaw)) {
    for (const entry of keysRaw) {
      if (typeof entry === 'string' && entry) {
        keys.push(entry);
      } else if (entry && typeof entry === 'object') {
        const k = (entry as { key?: unknown }).key;
        if (typeof k === 'string' && k) keys.push(k);
      }
    }
  }
  return { cursor, keys };
}

export async function scanKeys(
  redis: Redis,
  pattern: string,
  opts?: { count?: number; deadlineMs?: number },
): Promise<string[]> {
  const r = redis as unknown as {
    scan?: (cursor: string | number, scanOpts?: { match?: string; count?: number }) => Promise<unknown>;
    keys?: (p: string) => Promise<string[]>;
  };
  if (typeof r.scan !== 'function') {
    if (typeof r.keys === 'function') return (await r.keys(pattern)) ?? [];
    return [];
  }
  const out = new Set<string>();
  const visited = new Set<string>(['0']);
  const startedAt = Date.now();
  const count = opts?.count ?? DEFAULT_SCAN_COUNT;
  const deadlineMs = opts?.deadlineMs ?? SCAN_DEADLINE_MS;
  let cursor = '0';

  for (let i = 0; i < MAX_SCAN_ITERATIONS; i += 1) {
    if (Date.now() - startedAt > deadlineMs) break;
    const res = await r.scan(cursor, { match: pattern, count });
    const parsed = parseScanResult(res);
    if (!parsed) break;
    for (const key of parsed.keys) {
      if (key) out.add(key);
    }
    if (parsed.cursor === '0' || parsed.cursor === '' || visited.has(parsed.cursor)) break;
    visited.add(parsed.cursor);
    cursor = parsed.cursor;
  }
  return [...out];
}

export async function mgetChunked<T = unknown>(
  redis: Redis,
  keys: readonly string[],
  chunkSize = 100,
): Promise<Array<T | null>> {
  if (keys.length === 0) return [];
  const results: Array<T | null> = [];
  for (let i = 0; i < keys.length; i += chunkSize) {
    const chunk = keys.slice(i, i + chunkSize);
    const raw = (await redis.mget<Array<T | null>>(...chunk)) ?? [];
    for (let j = 0; j < chunk.length; j += 1) {
      results.push(raw[j] ?? null);
    }
  }
  return results;
}

export async function releaseTokenLock(redis: Redis, key: string, token: string): Promise<void> {
  try {
    if (typeof redis.eval !== 'function') throw new Error('eval unavailable');
    await redis.eval(RELEASE_LOCK_LUA, [key], [token]);
    return;
  } catch {
    try {
      const current: unknown = await redis.get(key);
      if (current === token) await redis.del(key);
    } catch { /* best effort release */ }
  }
}

export async function incrWithExpire(
  redis: Redis,
  key: string,
  ttlSec: number,
): Promise<number> {
  if (typeof redis.eval === 'function') {
    try {
      const res = await redis.eval(INCR_WITH_EXPIRE_LUA, [key], [String(Math.max(1, Math.floor(ttlSec)))]);
      const n = Number(res);
      // INCR always returns >= 1; lower values mean the runtime/mock did not execute the Lua script.
      if (Number.isFinite(n) && n >= 1) return n;
    } catch { /* fall through to non-Lua fallback for mocks */ }
  }
  const count = await redis.incr(key);
  if (count === 1) {
    await redis.expire(key, Math.max(1, Math.floor(ttlSec))).catch(() => {});
  }
  return count;
}

export function unwrapPipelineNumber(result: unknown): number {
  let val: unknown = (result as { result?: unknown } | null)?.result ?? result;
  if (Array.isArray(val)) val = val[val.length - 1];
  return Number(val) || 0;
}
