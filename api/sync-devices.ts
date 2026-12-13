import type { VercelRequest, VercelResponse } from '@vercel/node';
import { Redis } from '@upstash/redis';
import {
  clearSyncAdminSession,
  issueSyncAdminSession,
  syncAdminCsrfValid,
  syncPasswordFromRequest,
  timingSafeEqualStr,
  validateSyncAdminSession,
} from './_lib/auth.js';
import { clientIp, guardAdminOrigin, methodGuard, sendError, sendJson } from './_lib/http.js';
import { isAuthLocked, recordAuthFailure, clearAuthFailures } from './_lib/ratelimit.js';
import { seedSpecsHandler } from './_lib/seed-specs.js';
import { handleBotAction } from './_lib/device-bot.js';
import { handleScraperAction } from './_lib/scraper-keys.js';
import { getRawCatalog, parseCatalogDevices, scanKeys } from './_lib/gsmarena.js';

const BRAND_ALIASES: Readonly<Record<string, string>> = {
  lge: 'lg',
  tct: 'alcatel',
  samsung: 'samsung',
  hp: 'hp',
  redmi: 'xiaomi',
  poco: 'xiaomi',
  bqru: 'bq',
  'sony ericsson': 'sony',
};

const EXCLUDED_SUBSTRINGS = [
  'android tv',
  'google tv',
  'fire tv',
  'apple tv',
  'bravia',
  'chromecast',
  'mi tv',
  'shield tv',
  'nvidia shield',
  'wear os',
  'smartwatch',
  'mi band',
  'galaxy fit',
  'fitbit',
  'amazfit band',
  'huawei band',
  'honor band',
  'chromebook',
  'chromebox',
  'chromebase',
  'automotive',
  'android auto',
  'echo dot',
  'echo show',
  'nest hub',
  'nest mini',
  'homepod',
  'google home',
] as const;

export function isPhoneOrTabletDevice(brand: string, name: string, model: string): boolean {
  const combined = `${brand} ${name} ${model}`.toLowerCase();
  if (/\btv\b/.test(combined)) return false;
  if (/\bwatch\b/.test(combined)) return false;
  return !EXCLUDED_SUBSTRINGS.some((needle) => combined.includes(needle));
}

export function normalizeBrandKey(brand: string): string {
  return brand.toLowerCase().trim().replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
}

export function brandAllowedByCatalog(
  brand: string,
  catalogBrandsLower: ReadonlySet<string>,
): boolean {
  const lower = brand.toLowerCase().trim().replace(/\s+/g, ' ');
  const normalized = normalizeBrandKey(brand);
  const coreBeforeParen = lower.split('(')[0].trim().replace(/\s+/g, ' ');
  const parenMatch = lower.match(/\(([^)]*)\)/);
  const parenContent = parenMatch ? parenMatch[1].trim().replace(/\s+/g, ' ') : '';
  const candidates = [
    normalized,
    coreBeforeParen,
    parenContent,
    BRAND_ALIASES[normalized],
    BRAND_ALIASES[coreBeforeParen],
  ];
  return candidates.some(
    (candidate) => candidate !== undefined && candidate !== '' && catalogBrandsLower.has(candidate),
  );
}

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
  const action = String(req.query.action ?? '');

  // Logout is idempotent and needs no auth: clear whatever session cookie
  // was presented, then expire it client-side.
  if (action === 'logout') {
    await clearSyncAdminSession(req, res, redis);
    return sendJson(res, 200, { ok: true });
  }

  const authHeader = req.headers.authorization;
  const isCron = Boolean(
    process.env.CRON_SECRET &&
      typeof authHeader === 'string' &&
      timingSafeEqualStr(authHeader, `Bearer ${process.env.CRON_SECRET}`),
  );

  const cookieSession = isCron
    ? null
    : await validateSyncAdminSession(req, redis).catch(() => null);
  const cookieOk = Boolean(cookieSession && cookieSession.ok);
  const cookieCsrf = cookieSession?.ok ? cookieSession.csrf : '';

  if (!isCron && !cookieOk && (await isAuthLocked(redis, 'sync-devices', ip))) {
    return sendError(res, 403, 'Too many failed attempts. Try again later.');
  }

  const providedPw = syncPasswordFromRequest(req);

  if (!isCron && !cookieOk) {
    if (!providedPw || !timingSafeEqualStr(providedPw, SYNC_PASSWORD.trim())) {
      await recordAuthFailure(redis, 'sync-devices', ip);
      return sendError(res, 401, 'Authentication failed');
    }
    await clearAuthFailures(redis, 'sync-devices', ip);
  }

  // Cookie-authenticated mutations require the CSRF header (login exempt:
  // it is the password proof itself). Password/cron paths are unaffected.
  if (
    cookieOk &&
    req.method === 'POST' &&
    action !== 'login' &&
    !syncAdminCsrfValid(req, cookieCsrf)
  ) {
    return sendError(res, 403, 'Invalid CSRF token');
  }

  if (action === 'login') {
    const csrf = cookieOk ? cookieCsrf : await issueSyncAdminSession(req, res, redis);
    if (!csrf) return sendError(res, 500, 'Server configuration incomplete');
    return sendJson(res, 200, { ok: true, csrf });
  }

  if (action === 'sync-state') {
    const readJson = async (key: string): Promise<unknown> => {
      try {
        const raw: unknown = await redis.get(key);
        if (typeof raw === 'string') {
          try { return JSON.parse(raw); } catch { return null; }
        }
        return raw ?? null;
      } catch {
        return null;
      }
    };
    const [lastSync, seedStats, cooldownRaw] = await Promise.all([
      readJson('sync:stats'),
      readJson('sync:gsm_stats'),
      redis.get('sync_cooldown').catch(() => null),
    ]);
    let deviceKeys = 0;
    try {
      deviceKeys = (await scanKeys(redis, 'device:*')).length;
    } catch { /* count is best effort */ }
    let specsIndexMembers = 0;
    try {
      specsIndexMembers = Number(await redis.zcard('specs:index')) || 0;
    } catch { /* best effort */ }
    let specsIndexComplete = false;
    try {
      specsIndexComplete = Number(await redis.exists('specs:index:complete')) > 0;
    } catch { /* best effort */ }
    return sendJson(res, 200, {
      lastSync,
      seedStats,
      cooldownActive: Boolean(cooldownRaw),
      deviceKeys,
      specsIndex: { members: specsIndexMembers, complete: specsIndexComplete },
      csrf: cookieOk ? cookieCsrf : null,
    });
  }

  // Device Finder bot actions (admin page loop). Auth above already passed
  // (cron bearer or password + lockout), so dispatch before the sync cooldown.
  const botAction = String(req.query.action ?? '');
  if (botAction.startsWith('bot-')) {
    if (await handleBotAction(req, res, redis, botAction)) return;
  }

  // ScraperAPI key pool admin (status, check jobs, cooldown reset/toggle).
  // Same auth/CSRF gates as bot-* above; the daily due-check cron calls
  // scraper-check with GET + CRON_SECRET bearer.
  if (botAction.startsWith('scraper-')) {
    if (await handleScraperAction(req, res, redis, botAction)) return;
    return sendError(res, 404, 'Unknown scraper action');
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
  let keptDevices = 0;
  let excludedDevices = 0;
  let chunkCount = 0;
  let pipe = redis.pipeline();

  let brandFilter: ReadonlySet<string> | null = null;
  try {
    const rawCatalog = await getRawCatalog(redis);
    const catalogDevices = parseCatalogDevices(rawCatalog);
    const catalogBrandSet = new Set<string>();
    for (const entry of catalogDevices) {
      const lowered = String(entry.brand).toLowerCase().trim();
      if (lowered) catalogBrandSet.add(lowered);
    }
    if (catalogBrandSet.size > 0) brandFilter = catalogBrandSet;
  } catch {
    brandFilter = null;
  }

  for (const item of rawDevices) {
    const manufacturer = String(item.brand || item.manufacturer || '').trim();
    const marketName = String(item.name || item.market_name || '').trim();
    const model = String(item.model || '').trim();
    if (!marketName) continue;

    const excluded =
      !isPhoneOrTabletDevice(manufacturer, marketName, model) ||
      (brandFilter !== null && !brandAllowedByCatalog(manufacturer, brandFilter));
    if (excluded) {
      excludedDevices++;
      for (const [key] of buildModelKeys(manufacturer, marketName, model)) {
        pipe.del(key);
        chunkCount++;
        if (chunkCount >= 2000) {
          await pipe.exec();
          pipe = redis.pipeline();
          chunkCount = 0;
        }
      }
      continue;
    }
    keptDevices++;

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
  await redis
    .set(
      'sync:stats',
      JSON.stringify({
        at: new Date().toISOString(),
        processedKeys,
        sourceDevices: rawDevices.length,
        keptDevices,
        excludedDevices,
      }),
      { ex: 90 * 86400 },
    )
    .catch(() => {});

  return sendJson(res, 200, {
    success: true,
    processedKeys,
    sourceDevices: rawDevices.length,
    keptDevices,
    excludedDevices,
  });
}
