import type { Redis } from '@upstash/redis';
import { bucketIp } from './http.js';

export async function rateLimited(
  redis: Redis | null,
  ip: string,
  route: string,
  limit = 60,
  windowSeconds = 60,
): Promise<boolean> {
  if (!redis) return false;
  try {
    const bucket = Math.floor(Date.now() / (windowSeconds * 1000));
    const key = `rl:${route}:${bucketIp(ip)}:${bucket}`;
    const count = await redis.incr(key);
    if (count === 1) {
      await redis.expire(key, windowSeconds + 30).catch(() => {});
    }
    return count > limit;
  } catch {
    return false;
  }
}

const LOCKOUT_LIMIT = 5;
const LOCKOUT_TTL_SEC = 900; // 15 minutes

export async function isAuthLocked(
  redis: Redis | null,
  scope: string,
  ip: string,
): Promise<boolean> {
  if (!redis) return false;
  try {
    const n = await redis.get<number>(`auth:fail:${scope}:${bucketIp(ip)}`);
    return typeof n === 'number' && n >= LOCKOUT_LIMIT;
  } catch {
    return false;
  }
}

export async function recordAuthFailure(
  redis: Redis | null,
  scope: string,
  ip: string,
): Promise<number> {
  if (!redis) return 0;
  try {
    const k = `auth:fail:${scope}:${bucketIp(ip)}`;
    const n = await redis.incr(k);
    if (n === 1) {
      await redis.expire(k, LOCKOUT_TTL_SEC).catch(() => {});
    }
    return n;
  } catch {
    return 0;
  }
}

export async function clearAuthFailures(
  redis: Redis | null,
  scope: string,
  ip: string,
): Promise<void> {
  if (!redis) return;
  try {
    await redis.del(`auth:fail:${scope}:${bucketIp(ip)}`);
  } catch {
    /* ignore */
  }
}
