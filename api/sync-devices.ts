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
import {
  discoverLatestQuicksearchUrl,
  getRawCatalog,
  parseCatalogDevices,
} from './_lib/gsmarena.js';
import {
  CATALOG_MANIFEST_KEY,
  CODENAME_PREFIX,
  DEVMAP_PREFIX,
  TELEMETRY_MISSES_KEY,
  decodePlaySupportedDevicesCsv,
  mergeIdentityCandidates,
  normalizeIdentityKey,
  parsePlaySupportedDevicesCsv,
  type IdentityCandidate,
} from './_lib/device-identity.js';
import { extractLeadingBrand } from './_lib/brands.js';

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
    const [lastSync, seedStats, cooldownRaw, quicksearchUrl, manifestRaw] = await Promise.all([
      readJson('sync:stats'),
      readJson('sync:gsm_stats'),
      redis.get('sync_cooldown').catch(() => null),
      redis.get('gsm:quicksearch_url').catch(() => null),
      readJson(CATALOG_MANIFEST_KEY),
    ]);
    // Read precomputed count from sync:stats instead of running SCAN across tens of thousands of keys.
    const lastSyncObj = lastSync && typeof lastSync === 'object' ? (lastSync as Record<string, unknown>) : null;
    const deviceKeys = Number(lastSyncObj?.processedKeys) || 0;
    let specsIndexMembers = 0;
    try {
      specsIndexMembers = Number(await redis.zcard('specs:index')) || 0;
    } catch { /* best effort */ }
    let specsIndexComplete = false;
    try {
      specsIndexComplete = Number(await redis.exists('specs:index:complete')) > 0;
    } catch { /* best effort */ }
    let topMisses: Array<{ query: string; count: number }> = [];
    try {
      if (typeof redis.zrange === 'function') {
        const rawMisses = (await redis.zrange(TELEMETRY_MISSES_KEY, 0, 19, {
          rev: true,
          withScores: true,
        })) as unknown[];
        for (let i = 0; i + 1 < (rawMisses?.length ?? 0); i += 2) {
          topMisses.push({ query: String(rawMisses[i]), count: Number(rawMisses[i + 1]) || 0 });
        }
      }
    } catch { topMisses = []; }
    return sendJson(res, 200, {
      lastSync,
      seedStats,
      cooldownActive: Boolean(cooldownRaw),
      deviceKeys,
      quicksearchUrl: typeof quicksearchUrl === 'string' ? quicksearchUrl : null,
      manifest: manifestRaw,
      topMisses,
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

  // Refresh auto-discovered quicksearch URL before syncing device mappings.
  const discoveredQuicksearch = await discoverLatestQuicksearchUrl(redis).catch(() => null);

  interface RawDeviceEntry {
    manufacturer: string;
    marketName: string;
    device: string;
    model: string;
  }
  const sourceEntries: RawDeviceEntry[] = [];
  let sourceName = 'play_csv';

  // Primary source: Google Play official supported_devices.csv (UTF-16LE, includes ro.product.device).
  try {
    const csvResp = await fetch('https://storage.googleapis.com/play_public/supported_devices.csv', {
      signal: AbortSignal.timeout(10_000),
    });
    if (csvResp.ok) {
      const buf = await csvResp.arrayBuffer();
      const text = decodePlaySupportedDevicesCsv(buf);
      const rows = parsePlaySupportedDevicesCsv(text);
      for (const r of rows) {
        sourceEntries.push({
          manufacturer: r.retailBranding,
          marketName: r.marketingName,
          device: r.device,
          model: r.model,
        });
      }
    }
  } catch { /* fall back to pbakondy mirror below */ }

  if (sourceEntries.length === 0) {
    sourceName = 'pbakondy';
    const sourceUrl = 'https://raw.githubusercontent.com/pbakondy/android-device-list/master/devices.json';
    const response = await fetch(sourceUrl, { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) {
      return sendError(res, 502, 'Failed to fetch device list');
    }
    const rawDevices = (await response.json()) as Array<Record<string, unknown>>;
    for (const item of rawDevices) {
      sourceEntries.push({
        manufacturer: String(item.brand || item.manufacturer || '').trim(),
        marketName: String(item.name || item.market_name || '').trim(),
        device: String(item.device || '').trim(),
        model: String(item.model || '').trim(),
      });
    }
  }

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

  // Group collision-safe candidate lists in memory so lower-authority syncs never clobber gsm_misc or siblings.
  const devmapGroups = new Map<string, IdentityCandidate[]>();
  const codenameGroups = new Map<string, IdentityCandidate[]>();
  const legacyWrites = new Map<string, string>();

  for (const item of sourceEntries) {
    const { manufacturer, marketName, device, model } = item;
    if (!marketName) continue;

    const excluded =
      !isPhoneOrTabletDevice(manufacturer, marketName, model) ||
      (brandFilter !== null && !brandAllowedByCatalog(manufacturer, brandFilter));
    if (excluded) {
      excludedDevices++;
      continue;
    }
    keptDevices++;

    const fullName = manufacturer ? `${manufacturer} ${marketName}` : marketName;
    const brandFamily = extractLeadingBrand(fullName) ?? normalizeBrandKey(manufacturer);
    const candidate: IdentityCandidate = {
      name: fullName,
      brand: brandFamily,
      src: 'play_csv',
      conf: 85,
    };

    if (model) {
      const mKey = normalizeIdentityKey(model);
      if (mKey) {
        const list = devmapGroups.get(mKey) ?? [];
        devmapGroups.set(mKey, mergeIdentityCandidates(list, [candidate]));
      }
    }
    if (device) {
      const dKey = normalizeIdentityKey(device);
      if (dKey) {
        const list = codenameGroups.get(dKey) ?? [];
        codenameGroups.set(dKey, mergeIdentityCandidates(list, [candidate]));
      }
    }
    for (const [key, value] of buildModelKeys(manufacturer, marketName, model)) {
      if (!legacyWrites.has(key)) legacyWrites.set(key, value);
    }
  }

  const flushIfNeeded = async (force = false): Promise<void> => {
    if (chunkCount === 0) return;
    if (!force && chunkCount < 2000) return;
    await pipe.exec();
    pipe = redis.pipeline();
    chunkCount = 0;
  };

  for (const [key, value] of legacyWrites) {
    // NX prevents overwriting authoritative GSMArena-learned mappings.
    pipe.set(key, value, { nx: true });
    processedKeys++;
    chunkCount++;
    await flushIfNeeded();
  }
  for (const [codeKey, candidates] of devmapGroups) {
    pipe.set(`${DEVMAP_PREFIX}${codeKey}`, JSON.stringify(candidates), { nx: true });
    processedKeys++;
    chunkCount++;
    await flushIfNeeded();
  }
  for (const [devKey, candidates] of codenameGroups) {
    pipe.set(`${CODENAME_PREFIX}${devKey}`, JSON.stringify(candidates), { nx: true });
    processedKeys++;
    chunkCount++;
    await flushIfNeeded();
  }
  await flushIfNeeded(true);

  await redis.set('sync_cooldown', 'active', { ex: 120 });
  const stats = {
    at: new Date().toISOString(),
    source: sourceName,
    quicksearchUrl: discoveredQuicksearch,
    processedKeys,
    sourceDevices: sourceEntries.length,
    keptDevices,
    excludedDevices,
    devmapKeys: devmapGroups.size,
    codenameKeys: codenameGroups.size,
  };
  await redis.set('sync:stats', JSON.stringify(stats), { ex: 90 * 86400 }).catch(() => {});

  return sendJson(res, 200, {
    success: true,
    ...stats,
  });
}
