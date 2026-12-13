import type { VercelRequest, VercelResponse } from '@vercel/node';
import { Redis } from '@upstash/redis';
import crypto from 'crypto';
import {
  syncAdminCsrfValid,
  syncPasswordFromRequest,
  timingSafeEqualStr,
  validateSyncAdminSession,
} from './auth.js';
import {
  buildCatalogDeviceUrl,
  buildSpecsPayload,
  extractDeviceSpecs,
  extractModelCodes,
  getDeviceId,
  getRawCatalog,
  parseCatalogDevices,
  releaseTokenLock,
  scanKeys,
  writeSpecsCache,
  type ExtractionResult,
} from './gsmarena.js';
import { clientIp, guardAdminOrigin, methodGuard, sendError, sendJson } from './http.js';
import { isAuthLocked, recordAuthFailure, clearAuthFailures } from './ratelimit.js';

const SEED_MUTEX_KEY = 'lock:seed:gsm';
const SEED_MUTEX_TTL_SEC = 30;
const SEED_COOLDOWN_KEY = 'sync_gsm_cooldown';
const SEED_COOLDOWN_SEC = 120;
const CURSOR_KEY = 'sync:gsm_cursor';
const STATS_KEY = 'sync:gsm_stats';
const STATS_TTL_SEC = 86400 * 7;
const INDEX_KEY = 'specs:index';
const INDEX_NAMES_KEY = 'specs:index_names';
const INDEX_COMPLETE_KEY = 'specs:index:complete';
const BACKFILL_CURSOR_KEY = 'specs:index:backfill_cursor';
const DICT_COMPLETE_KEY = 'device:codes:backfilled';
const DICT_CURSOR_KEY = 'device:codes:cursor';
const TIME_BUDGET_MS = 18_000;
const FETCH_TIMEOUT_MS = 7_000;
const USER_LOCK_TTL_SEC = 15;
const POLITE_DELAY_MS = 500;
const EXISTS_PREFETCH = 10;
const BACKFILL_MGET_BATCH = 100;
const BACKFILL_PIPELINE_OPS = 500;
const BACKFILL_TIME_SLICE_MS = 12_000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Mirror of the lib sanity rule: at least 1 section with at least 3 total keys.
function hasEnoughSections(
  specs: Record<string, Record<string, string>> | null,
): boolean {
  if (!specs || typeof specs !== 'object') return false;
  let nonEmptySections = 0;
  let totalKeys = 0;
  for (const section of Object.values(specs)) {
    if (!section || typeof section !== 'object') continue;
    const validKeys = Object.values(section).filter(
      (v) => typeof v === 'string' && v.trim().length > 0,
    ).length;
    if (validKeys > 0) nonEmptySections += 1;
    totalKeys += validKeys;
  }
  return nonEmptySections >= 1 && totalKeys >= 3;
}

function parseStoredPayload(raw: unknown): Record<string, unknown> | null {
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as unknown;
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }
  return raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
}

// One-time index build from previously cached payloads. Idempotent: ZADD and
// HSET overwrite the same member/field with the same values on a re-run.
export async function backfillIndex(redis: Redis): Promise<number> {
  const sliceStartedAt = Date.now();
  const allKeys = (await scanKeys(redis, 'specs:url:*')).filter(Boolean).sort();

  let cursorKey = '';
  try {
    const storedCursor: unknown = await redis.get(BACKFILL_CURSOR_KEY);
    if (typeof storedCursor === 'string') cursorKey = storedCursor;
    else if (storedCursor !== null && storedCursor !== undefined) cursorKey = String(storedCursor);
  } catch { /* start from the beginning on cursor read failure */ }

  let startIdx = 0;
  if (cursorKey) {
    const atCursor = allKeys.indexOf(cursorKey);
    if (atCursor >= 0) {
      startIdx = atCursor + 1;
    } else {
      const firstAfter = allKeys.findIndex((key) => key > cursorKey);
      startIdx = firstAfter >= 0 ? firstAfter : allKeys.length;
    }
  }

  let backfilled = 0;
  let pipe = redis.pipeline();
  let ops = 0;
  let lastProcessedKey = cursorKey;

  const flush = async (): Promise<void> => {
    if (ops === 0) return;
    await pipe.exec();
    pipe = redis.pipeline();
    ops = 0;
  };

  for (let i = startIdx; i < allKeys.length; i += BACKFILL_MGET_BATCH) {
    if (Date.now() - sliceStartedAt > BACKFILL_TIME_SLICE_MS) break;
    const chunk = allKeys.slice(i, i + BACKFILL_MGET_BATCH);
    const rawPayloads = await redis.mget<unknown[]>(...chunk);
    for (const raw of rawPayloads ?? []) {
      const payload = parseStoredPayload(raw);
      if (!payload) continue;
      const matched = payload.matched_device;
      const sourceUrl = payload.source_url;
      if (typeof matched !== 'string' || !matched.trim()) continue;
      if (typeof sourceUrl !== 'string' || !sourceUrl) continue;
      const deviceId = getDeviceId(sourceUrl);
      if (!deviceId || !/^\d+$/.test(deviceId)) continue;

      pipe.zadd(INDEX_KEY, { score: 0, member: `${matched.toLowerCase()}|${deviceId}` });
      pipe.hset(INDEX_NAMES_KEY, { [deviceId]: matched });
      ops += 2;
      backfilled++;
      if (ops >= BACKFILL_PIPELINE_OPS) await flush();
    }
    await flush();
    lastProcessedKey = chunk[chunk.length - 1] ?? lastProcessedKey;
    if (lastProcessedKey) {
      await redis.set(BACKFILL_CURSOR_KEY, lastProcessedKey);
    }
  }

  const scanComplete =
    allKeys.length === 0 ||
    startIdx >= allKeys.length ||
    lastProcessedKey === allKeys[allKeys.length - 1];
  if (scanComplete) {
    await redis.set(INDEX_COMPLETE_KEY, '1');
    await redis.del(BACKFILL_CURSOR_KEY).catch(() => {});
  }
  return backfilled;
}

// Seeder logic lives in _lib and runs behind sync-devices?action=seed so the
// deployment stays within the Hobby plan function limit (12 max). Behavior,
// auth, mutex, cooldown, cursor, and stats are unchanged from the former
// standalone /api/seed-specs endpoint.
// One-time codename dictionary build from already-cached payloads: every
// Misc > Models code on a stored spec sheet becomes device:<code> ->
// matched_device, so codename lookups resolve by translation afterwards.
// Resumable via cursor, time-sliced like the index backfill.
async function backfillModelCodes(redis: Redis): Promise<number> {
  const marker: unknown = await redis.get(DICT_COMPLETE_KEY).catch(() => null);
  if (marker !== null && marker !== undefined && marker !== '') return 0;

  const sliceStartedAt = Date.now();
  const allKeys = (await scanKeys(redis, 'specs:url:*')).filter(Boolean).sort();

  let cursorKey = '';
  try {
    const storedCursor: unknown = await redis.get(DICT_CURSOR_KEY);
    if (typeof storedCursor === 'string') cursorKey = storedCursor;
    else if (storedCursor !== null && storedCursor !== undefined) cursorKey = String(storedCursor);
  } catch { /* start from the beginning on cursor read failure */ }

  let startIdx = 0;
  if (cursorKey) {
    const atCursor = allKeys.indexOf(cursorKey);
    if (atCursor >= 0) {
      startIdx = atCursor + 1;
    } else {
      const firstAfter = allKeys.findIndex((key) => key > cursorKey);
      startIdx = firstAfter >= 0 ? firstAfter : allKeys.length;
    }
  }

  let written = 0;
  let pipe = redis.pipeline();
  let ops = 0;
  let lastProcessedKey = cursorKey;

  const flush = async (): Promise<void> => {
    if (ops === 0) return;
    await pipe.exec();
    pipe = redis.pipeline();
    ops = 0;
  };

  for (let i = startIdx; i < allKeys.length; i += BACKFILL_MGET_BATCH) {
    if (Date.now() - sliceStartedAt > BACKFILL_TIME_SLICE_MS) break;
    const chunk = allKeys.slice(i, i + BACKFILL_MGET_BATCH);
    const rawPayloads = await redis.mget<unknown[]>(...chunk);
    for (const raw of rawPayloads ?? []) {
      const payload = parseStoredPayload(raw);
      if (!payload) continue;
      const matched = payload.matched_device;
      if (typeof matched !== 'string' || !matched.trim()) continue;
      const specs = payload.specifications;
      if (!specs || typeof specs !== 'object') continue;
      const codes = extractModelCodes(specs as Record<string, Record<string, string>>);
      for (const code of codes) {
        pipe.set(`device:${code.toLowerCase()}`, matched, { nx: true });
        ops += 1;
        written += 1;
        if (ops >= BACKFILL_PIPELINE_OPS) await flush();
      }
    }
    await flush();
    lastProcessedKey = chunk[chunk.length - 1] ?? lastProcessedKey;
    if (lastProcessedKey) {
      await redis.set(DICT_CURSOR_KEY, lastProcessedKey);
    }
  }

  const scanComplete =
    allKeys.length === 0 ||
    startIdx >= allKeys.length ||
    lastProcessedKey === allKeys[allKeys.length - 1];
  if (scanComplete) {
    await redis.set(DICT_COMPLETE_KEY, '1');
    await redis.del(DICT_CURSOR_KEY).catch(() => {});
  }
  return written;
}

export async function seedSpecsHandler(req: VercelRequest, res: VercelResponse) {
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

  const cookieSession = isCron
    ? null
    : await validateSyncAdminSession(req, redis).catch(() => null);
  const cookieOk = Boolean(cookieSession && cookieSession.ok);
  const cookieCsrf = cookieSession?.ok ? cookieSession.csrf : '';

  if (!isCron && !cookieOk && (await isAuthLocked(redis, 'sync-specs', ip))) {
    return sendError(res, 403, 'Too many failed attempts. Try again later.');
  }

  const providedPw = syncPasswordFromRequest(req);

  if (!isCron && !cookieOk) {
    if (!providedPw || !timingSafeEqualStr(providedPw, SYNC_PASSWORD.trim())) {
      console.error(
        `[seed-specs] auth failed cronSecretSet=${Boolean(process.env.CRON_SECRET)} providedPasswordMissing=${!providedPw} authHeaderPresent=${typeof authHeader === 'string' && authHeader.length > 0}`,
      );
      await recordAuthFailure(redis, 'sync-specs', ip);
      return sendError(res, 401, 'Authentication failed');
    }
    await clearAuthFailures(redis, 'sync-specs', ip);
  }

  if (cookieOk && req.method === 'POST' && !syncAdminCsrfValid(req, cookieCsrf)) {
    return sendError(res, 403, 'Invalid CSRF token');
  }

  const startedAt = Date.now();
  const mutexToken = crypto.randomUUID();
  let mutexAcquired = false;

  try {
    const existingCooldown: unknown = await redis.get(SEED_COOLDOWN_KEY);
    if (existingCooldown) {
      return sendError(res, 429, 'Seed was recently run. Wait 2 minutes.');
    }

    const mutexRes = await redis.set(SEED_MUTEX_KEY, mutexToken, {
      nx: true,
      ex: SEED_MUTEX_TTL_SEC,
    });
    if (mutexRes !== 'OK') {
      return sendError(res, 429, 'Seed run already in progress');
    }
    mutexAcquired = true;

    const rawCatalog = await getRawCatalog(redis, { forceRefresh: true });
    const catalog = parseCatalogDevices(rawCatalog);
    if (!rawCatalog || catalog.length <= 1000) {
      return sendError(res, 500, 'Catalog unavailable');
    }
    await redis.set(SEED_COOLDOWN_KEY, 'active', { ex: SEED_COOLDOWN_SEC });

    let backfilled = 0;
    const indexMarker: unknown = await redis.get(INDEX_COMPLETE_KEY);
    if (indexMarker === null || indexMarker === undefined || indexMarker === '') {
      backfilled = await backfillIndex(redis);
    }
    try {
      await backfillModelCodes(redis);
    } catch (e) {
      console.error('[seed-specs] model code backfill failed:', e);
    }

    const cursorRaw: unknown = await redis.get(CURSOR_KEY);
    const cursorDevId =
      cursorRaw === null || cursorRaw === undefined ? '' : String(cursorRaw).trim();
    const foundIdx = cursorDevId
      ? catalog.findIndex((d) => String(d.devId) === cursorDevId)
      : -1;
    const startIdx = foundIdx >= 0 ? foundIdx : 0;

    let idx = startIdx;
    let steps = 0;
    let wrapped = false;
    let retrySame = false;
    let cursorNextDevId = String(catalog[startIdx].devId);
    let processed = 0;
    let seeded = 0;
    let skippedCached = 0;
    let skippedLocked = 0;
    let errors = 0;
    let blocked = 0;
    let consecutiveBlocked = 0;
    let consecutiveErrors = 0;
    let stoppedReason: string | null = null;

    // Prefetch EXISTS for the next 10 candidates in walk order. The queue is
    // consumed in walk order; a blocked retry rechecks the same devId without
    // consuming the next slot, so alignment is preserved.
    let existsQueue: boolean[] = [];
    const nextExists = async (): Promise<boolean> => {
      if (existsQueue.length === 0) {
        const pipe = redis.pipeline();
        for (let k = 0; k < EXISTS_PREFETCH; k++) {
          const candIdx = (idx + k) % catalog.length;
          pipe.exists(`specs:url:${String(catalog[candIdx].devId)}`);
        }
        const rawResults = await pipe.exec();
        existsQueue = (rawResults as unknown[]).map((r) => {
          const v = (r as { result?: unknown })?.result ?? r;
          return v === 1 || v === true || v === '1';
        });
        while (existsQueue.length < EXISTS_PREFETCH) existsQueue.push(false);
      }
      return existsQueue.shift() ?? false;
    };

    const advance = async (nextIdx: number, nextDevId: string): Promise<void> => {
      await redis.set(CURSOR_KEY, nextDevId);
      cursorNextDevId = nextDevId;
      idx = nextIdx;
      steps++;
    };

    while (steps < catalog.length) {
      if (steps > 0 && startIdx > 0 && idx === 0) wrapped = true;
      if (Date.now() - startedAt > TIME_BUDGET_MS) {
        stoppedReason = 'time_budget';
        break;
      }

      const entry = catalog[idx];
      const nextIdx = idx + 1 >= catalog.length ? 0 : idx + 1;
      const nextDevId = String(catalog[nextIdx].devId);
      cursorNextDevId = String(entry.devId);
      processed++;

      let isCached = false;
      if (retrySame) {
        retrySame = false;
      } else {
        isCached = await nextExists();
      }
      if (isCached) {
        skippedCached++;
        await advance(nextIdx, nextDevId);
        continue;
      }

      const lockKey = `lock:specs:${entry.fullName.toLowerCase()}`;
      const lockToken = crypto.randomUUID();
      const lockRes = await redis.set(lockKey, lockToken, {
        nx: true,
        ex: USER_LOCK_TTL_SEC,
      });
      if (lockRes !== 'OK') {
        skippedLocked++;
        await advance(nextIdx, nextDevId);
        continue;
      }

      let shouldDelay = false;
      let retry = false;
      let stopReason: string | null = null;
      try {
        const { url, image } = buildCatalogDeviceUrl(entry);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
        let extraction: ExtractionResult | null = null;
        let fetchFailed = false;
        try {
          extraction = await extractDeviceSpecs(url, controller.signal, { directOnly: true, redis });
        } catch (err) {
          fetchFailed = true;
          console.error('[seed-specs] extraction failed:', err);
        } finally {
          clearTimeout(timer);
        }

        if (!fetchFailed && extraction && extraction.blocked) {
          blocked++;
          consecutiveBlocked++;
          if (consecutiveBlocked >= 2) {
            stopReason = 'blocked';
          } else {
            // Do not advance past this devId; the next iteration retries it.
            retry = true;
            shouldDelay = true;
          }
        } else if (
          fetchFailed ||
          !extraction ||
          !extraction.specifications ||
          !hasEnoughSections(extraction.specifications)
        ) {
          errors++;
          consecutiveErrors++;
          consecutiveBlocked = 0;
          await advance(nextIdx, nextDevId);
          if (consecutiveErrors >= 3) {
            stopReason = 'errors';
          } else {
            shouldDelay = true;
          }
        } else {
          const payload = buildSpecsPayload({
            cleanInput: entry.fullName,
            matchedDeviceName: entry.fullName,
            extraction,
            targetDeviceUrl: url,
            suggestImage: image,
            startedAt,
          });
          const cacheWrite = await writeSpecsCache(redis, payload, url, { nx: true });
          if (cacheWrite.written) {
            seeded++;
          } else {
            skippedCached++;
          }
          consecutiveBlocked = 0;
          consecutiveErrors = 0;
          await advance(nextIdx, nextDevId);
          shouldDelay = true;
        }
      } finally {
        await releaseTokenLock(redis, lockKey, lockToken);
      }

      if (retry) retrySame = true;
      if (stopReason) {
        stoppedReason = stopReason;
        break;
      }
      if (shouldDelay && steps < catalog.length) await sleep(POLITE_DELAY_MS);
    }

    if (!stoppedReason) {
      stoppedReason = wrapped ? 'complete_pass' : 'catalog_end';
    }
    const passComplete = wrapped || steps >= catalog.length;

    const stats = {
      success: true,
      catalogSize: catalog.length,
      processed,
      seeded,
      skippedCached,
      skippedLocked,
      errors,
      blocked,
      backfilled,
      stoppedReason,
      cursorNextDevId,
      passComplete,
      elapsedMs: Date.now() - startedAt,
    };

    await redis.set(STATS_KEY, JSON.stringify(stats), { ex: STATS_TTL_SEC }).catch((err) => {
      console.error('[seed-specs] stats persist failed:', err);
    });

    return sendJson(res, 200, stats);
  } catch (err) {
    console.error('[seed-specs] run failed:', err);
    return sendError(res, 500, 'Seed run failed');
  } finally {
    if (mutexAcquired) {
      await releaseTokenLock(redis, SEED_MUTEX_KEY, mutexToken);
    }
  }
}
