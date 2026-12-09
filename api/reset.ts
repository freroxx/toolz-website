import type { VercelRequest, VercelResponse } from '@vercel/node';
import { Redis } from '@upstash/redis';
import { timingSafeEqualStr } from './_lib/auth.js';
import { clientIp, guardAdminOrigin, methodGuard, sendError, sendJson } from './_lib/http.js';
import { clearAuthFailures, isAuthLocked, recordAuthFailure } from './_lib/ratelimit.js';
import { sanitizeDeviceToken } from './_lib/validate.js';

async function purgePattern(redis: Redis, pattern: string): Promise<number> {
  try {
    const keys = await redis.keys(pattern);
    if (!Array.isArray(keys) || keys.length === 0) return 0;
    let deletedCount = 0;
    for (let i = 0; i < keys.length; i += 100) {
      const chunk = keys.slice(i, i + 100);
      if (chunk.length > 0) {
        await redis.del(...chunk);
        deletedCount += chunk.length;
      }
    }
    return deletedCount;
  } catch {
    return 0;
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (guardAdminOrigin(req, res)) return;
  if (!methodGuard(req, res, ['POST'])) return;

  const SYNC_PASSWORD = process.env.SYNC_PASSWORD;
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN || !SYNC_PASSWORD) {
    return sendError(res, 500, 'Server configuration incomplete');
  }

  const redis = Redis.fromEnv();
  const ip = clientIp(req);

  const authHeader = req.headers.authorization;
  const isCron = Boolean(
    process.env.CRON_SECRET &&
      typeof authHeader === 'string' &&
      timingSafeEqualStr(authHeader, `Bearer ${process.env.CRON_SECRET}`),
  );

  if (!isCron && (await isAuthLocked(redis, 'reset', ip))) {
    return sendError(res, 403, 'Too many failed attempts. Try again later.');
  }

  const providedPw = typeof req.body?.pw === 'string' ? req.body.pw.trim() : '';

  if (!isCron) {
    if (!providedPw || !timingSafeEqualStr(providedPw, SYNC_PASSWORD.trim())) {
      await recordAuthFailure(redis, 'reset', ip);
      return sendError(res, 401, 'Authentication failed');
    }
    await clearAuthFailures(redis, 'reset', ip);
  }

  const resetType = typeof req.body?.type === 'string' ? req.body.type : 'all';
  const rawModel = typeof req.body?.model === 'string' ? req.body.model : '';
  const targetModel = rawModel ? sanitizeDeviceToken(rawModel) : null;
  if (rawModel && !targetModel) {
    return sendError(res, 400, 'Invalid device token');
  }

  let clearedKeysCount = 0;
  const details: string[] = [];

  if (targetModel) {
    const query = targetModel.toLowerCase();
    const targetUrl = await redis.get<string>(`url_map:${query}`);
    await redis.del(`url_map:${query}`);
    clearedKeysCount++;
    details.push(`Invalidated url_map:${query}`);

    if (targetUrl) {
      const slug = targetUrl.split('/').pop()?.replace('.php', '') ?? '';
      const deviceId = slug.split('-').pop();
      if (deviceId) {
        await redis.del(`specs:url:${deviceId}`);
        clearedKeysCount++;
        details.push(`Invalidated specs:url:${deviceId}`);
      }
    }
    return sendJson(res, 200, { success: true, clearedKeysCount, details });
  }

  if (resetType === 'all' || resetType === 'specs') {
    const count = await purgePattern(redis, 'specs:*');
    clearedKeysCount += count;
    details.push(`Purged ${count} specs keys`);
  }
  if (resetType === 'all' || resetType === 'urls') {
    const count = await purgePattern(redis, 'url_map:*');
    clearedKeysCount += count;
    details.push(`Purged ${count} url_map keys`);
  }
  if (resetType === 'all' || resetType === 'catalog') {
    await redis.del('cache:gsm_quicksearch_catalog');
    clearedKeysCount++;
    details.push('Purged catalog cache');
  }

  return sendJson(res, 200, { success: true, resetType, clearedKeysCount, details });
}
