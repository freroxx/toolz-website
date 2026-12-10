import type { VercelRequest, VercelResponse } from '@vercel/node';
import { Redis } from '@upstash/redis';
import { timingSafeEqualStr } from './_lib/auth.js';
import { clientIp, guardAdminOrigin, methodGuard, sendError, sendJson } from './_lib/http.js';
import { isAuthLocked, recordAuthFailure, clearAuthFailures } from './_lib/ratelimit.js';
import { seedSpecsHandler } from './_lib/seed-specs.js';
import { handleBotAction } from './_lib/device-bot.js';

function buildModelKeys(manufacturer: string, marketName: string, model: string): Array<[string, string]> {
  const fullName = manufacturer ? `${manufacturer} ${marketName}` : marketName;
  const keys: Array<[string, string]> = [];
  if (model) keys.push([`device:${model.toLowerCase()}`, fullName]);
  if (marketName) keys.push([`device:${marketName.toLowerCase()}`, fullName]);
  return keys;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Spec seeding shares this function (Hobby plan caps deployments at 12
  // functions). The daily cron targets /api/sync-devices?action=seed; the
  // seeder handler runs its own identical auth/env gates.
  if (String(req.query.action ?? '') === 'seed') {
    return seedSpecsHandler(req, res);
  }
  if (guardAdminOrigin(req, res)) return;
  if (!methodGuard(req, res, ['GET', 'POST'])) return;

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

  if (!isCron && (await isAuthLocked(redis, 'sync-devices', ip))) {
    return sendError(res, 403, 'Too many failed attempts. Try again later.');
  }

  const providedPw = typeof req.body?.pw === 'string' ? req.body.pw.trim() : '';

  if (!isCron) {
    if (!providedPw || !timingSafeEqualStr(providedPw, SYNC_PASSWORD.trim())) {
      await recordAuthFailure(redis, 'sync-devices', ip);
      return sendError(res, 401, 'Authentication failed');
    }
    await clearAuthFailures(redis, 'sync-devices', ip);
  }

  // Device Finder bot actions (admin page loop). Auth above already passed
  // (cron bearer or password + lockout), so dispatch before the sync cooldown.
  const botAction = String(req.query.action ?? '');
  if (botAction.startsWith('bot-')) {
    if (await handleBotAction(req, res, redis, botAction)) return;
  }

  const cooldown = await redis.get('sync_cooldown');
  if (cooldown) {
    return sendError(res, 429, 'Sync was recently run. Wait 2 minutes.');
  }

  const sourceUrl = 'https://raw.githubusercontent.com/pbakondy/android-device-list/master/devices.json';
  const response = await fetch(sourceUrl);
  if (!response.ok) {
    return sendError(res, 502, 'Failed to fetch device list');
  }

  const rawDevices = (await response.json()) as Array<Record<string, unknown>>;
  let processedKeys = 0;
  let chunkCount = 0;
  let pipe = redis.pipeline();

  for (const item of rawDevices) {
    const manufacturer = String(item.brand || item.manufacturer || '').trim();
    const marketName = String(item.name || item.market_name || '').trim();
    const model = String(item.model || '').trim();
    if (!marketName) continue;

    for (const [key, value] of buildModelKeys(manufacturer, marketName, model)) {
      pipe.set(key, value);
      processedKeys++;
      chunkCount++;
      if (chunkCount >= 2000) {
        await pipe.exec();
        pipe = redis.pipeline();
        chunkCount = 0;
      }
    }
  }
  if (chunkCount > 0) await pipe.exec();
  await redis.set('sync_cooldown', 'active', { ex: 120 });

  return sendJson(res, 200, {
    success: true,
    processedKeys,
    sourceDevices: rawDevices.length,
  });
}
