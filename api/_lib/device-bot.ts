import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { Redis } from '@upstash/redis';
import {
  buildCatalogDeviceUrl,
  buildSpecsPayload,
  extractDeviceSpecs,
  getRawCatalog,
  lookupSpecById,
  parseCatalogDevices,
  releaseTokenLock,
  writeSpecsCache,
  type CatalogDevice,
} from './gsmarena.js';
import { sendError, sendJson } from './http.js';
import { isScraperDailyBudgetExhausted } from './scraper-keys.js';
import { randomUUID } from 'node:crypto';

// Device Finder bot actions (restored device-bot console, modernized).
// Client-driven step loop: the admin page calls bot-step repeatedly, each
// call processes exactly one catalog device (shared sync:gsm_cursor with the
// daily seeder) and persists counters. Auth already passed in sync-devices
// (cron bearer or SYNC_PASSWORD with lockout) before dispatch reaches here.

const BOT_STATE_KEY = 'bot:v2:state';
const BOT_FAILURES_KEY = 'bot:v2:failures';
const LEGACY_BOT_STATE_KEY = 'bot:state';
const LEGACY_BOT_FAILURES_KEY = 'bot:failures';
const GSM_CURSOR_KEY = 'sync:gsm_cursor';
const SINGLE_FETCH_TIMEOUT_MS = 15_000;

interface BotState {
  status: 'running' | 'stopped';
  processed: number;
  seeded: number;
  failed: number;
  updatedAt: string | null;
}

interface BotFailure {
  name: string;
  error: string;
  count: number;
  ts: number;
}

function defaultState(): BotState {
  return { status: 'stopped', processed: 0, seeded: 0, failed: 0, updatedAt: null };
}

async function readState(redis: Redis): Promise<BotState> {
  try {
    const raw: unknown = await redis.get(BOT_STATE_KEY);
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (parsed && typeof parsed === 'object') {
      const s = parsed as Partial<BotState>;
      return {
        status: s.status === 'running' ? 'running' : 'stopped',
        processed: Number(s.processed) || 0,
        seeded: Number(s.seeded) || 0,
        failed: Number(s.failed) || 0,
        updatedAt: typeof s.updatedAt === 'string' ? s.updatedAt : null,
      };
    }
  } catch { /* fall through to defaults */ }
  return defaultState();
}

async function writeState(redis: Redis, state: BotState): Promise<void> {
  state.updatedAt = new Date().toISOString();
  await redis.set(BOT_STATE_KEY, JSON.stringify(state)).catch(() => {});
}

async function loadCatalog(redis: Redis): Promise<CatalogDevice[]> {
  try {
    const raw = await getRawCatalog(redis);
    return parseCatalogDevices(raw);
  } catch {
    return [];
  }
}

async function readCursorDevId(redis: Redis): Promise<string> {
  try {
    const raw: unknown = await redis.get(GSM_CURSOR_KEY);
    return raw == null ? '' : String(raw);
  } catch {
    return '';
  }
}

function cursorIndexOf(entries: CatalogDevice[], cursorDevId: string): number {
  if (!cursorDevId) return 0;
  const idx = entries.findIndex((e) => String(e.devId) === cursorDevId);
  return idx >= 0 ? idx : 0;
}

async function listFailures(
  redis: Redis,
): Promise<Array<BotFailure & { devId: string }>> {
  let all: Record<string, unknown> = {};
  try {
    all = ((await redis.hgetall(BOT_FAILURES_KEY)) ?? {}) as Record<string, unknown>;
  } catch {
    return [];
  }
  const out: Array<BotFailure & { devId: string }> = [];
  for (const [devId, raw] of Object.entries(all)) {
    let parsed: unknown = raw;
    if (typeof raw === 'string') {
      try { parsed = JSON.parse(raw); } catch { parsed = null; }
    }
    if (parsed && typeof parsed === 'object') {
      const f = parsed as Partial<BotFailure>;
      out.push({
        devId,
        name: typeof f.name === 'string' ? f.name : devId,
        error: typeof f.error === 'string' ? f.error : 'Unknown error',
        count: Number(f.count) || 1,
        ts: Number(f.ts) || 0,
      });
    }
  }
  out.sort((a, b) => b.ts - a.ts);
  return out.slice(0, 50);
}

async function cleanupLegacyBotKeys(redis: Redis): Promise<void> {
  try {
    const failuresExists = Number(await redis.exists(LEGACY_BOT_FAILURES_KEY).catch(() => 0)) > 0;
    const stateExists = Number(await redis.exists(LEGACY_BOT_STATE_KEY).catch(() => 0)) > 0;
    if (!failuresExists && !stateExists) return;
    await redis.del(LEGACY_BOT_FAILURES_KEY, LEGACY_BOT_STATE_KEY);
    console.info('[device-bot] deleted legacy bot keys bot:failures bot:state');
  } catch {
    // Cleanup is best effort. The v2 keys stay isolated either way.
  }
}

async function recordFailure(
  redis: Redis,
  devId: string,
  name: string,
  error: string,
): Promise<void> {
  let count = 1;
  try {
    const existing: unknown = await redis.hget(BOT_FAILURES_KEY, devId);
    const parsed = typeof existing === 'string' ? JSON.parse(existing) : existing;
    if (parsed && typeof parsed === 'object') {
      count = (Number((parsed as Partial<BotFailure>).count) || 0) + 1;
    }
  } catch { /* starting at 1 */ }
  const record: BotFailure = { name, error, count, ts: Date.now() };
  await redis.hset(BOT_FAILURES_KEY, { [devId]: JSON.stringify(record) }).catch(() => {});
}

// Sanity mirror of the lib rule: at least 1 section with at least 3 total keys.
function hasEnoughSectionsLocal(specs: Record<string, Record<string, string>>): boolean {
  let sections = 0;
  let keys = 0;
  for (const section of Object.values(specs)) {
    if (!section || typeof section !== 'object') continue;
    const n = Object.keys(section).length;
    if (n > 0) sections += 1;
    keys += n;
  }
  return sections >= 1 && keys >= 3;
}

async function stateResponse(
  redis: Redis,
  res: VercelResponse,
  state: BotState,
): Promise<void> {
  const [entries, failures, cursorDevId] = await Promise.all([
    loadCatalog(redis),
    listFailures(redis),
    readCursorDevId(redis),
  ]);
  const idx = cursorIndexOf(entries, cursorDevId);
  const catalogSize = entries.length;
  sendJson(res, 200, {
    status: state.status,
    processed: state.processed,
    seeded: state.seeded,
    failed: state.failed,
    cursorDevId: cursorDevId || null,
    catalogSize,
    remaining: catalogSize > 0 ? catalogSize - idx : null,
    failures,
    updatedAt: state.updatedAt,
  });
}

export async function handleBotAction(
  req: VercelRequest,
  res: VercelResponse,
  redis: Redis,
  action: string,
): Promise<boolean> {
  if (action === 'bot-start') {
    await cleanupLegacyBotKeys(redis);
  }

  if (action === 'bot-state') {
    await stateResponse(redis, res, await readState(redis));
    return true;
  }

  if (action === 'bot-start' || action === 'bot-pause') {
    const state = await readState(redis);
    state.status = action === 'bot-start' ? 'running' : 'stopped';
    await writeState(redis, state);
    await stateResponse(redis, res, state);
    return true;
  }

  if (action === 'bot-reset') {
    const state = defaultState();
    await redis.del(BOT_FAILURES_KEY).catch(() => {});
    await writeState(redis, state);
    await stateResponse(redis, res, state);
    return true;
  }

  if (action === 'bot-retry') {
    const devIdRaw = typeof req.body?.devId === 'string' ? req.body.devId.trim() : '';
    if (!/^\d{1,10}$/.test(devIdRaw)) {
      sendError(res, 400, 'Invalid device id');
      return true;
    }
    const entries = await loadCatalog(redis);
    const entry = entries.find((e) => String(e.devId) === devIdRaw);
    if (!entry) {
      sendError(res, 404, 'Device not found in catalog');
      return true;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    try {
      const outcome = await lookupSpecById({
        entry,
        redis,
        signal: controller.signal,
        rateLimit: null,
        startTime: Date.now(),
      });
      const state = await readState(redis);
      if (outcome.kind === 'hit') {
        const wasFailure = (await listFailures(redis)).some((f) => f.devId === devIdRaw);
        if (wasFailure) {
          await redis.hdel(BOT_FAILURES_KEY, devIdRaw).catch(() => {});
        }
        if (!outcome.payload.cached) state.seeded += 1;
        await writeState(redis, state);
        sendJson(res, 200, {
          result: 'seeded',
          devId: devIdRaw,
          name: outcome.payload.matched_device,
          seeded: state.seeded,
          failed: state.failed,
        });
        return true;
      }
      const errorText =
        outcome.kind === 'extract_failed'
          ? 'Failed to extract specifications from device page'
          : 'Device lookup busy. Try again.';
      await recordFailure(redis, devIdRaw, entry.fullName, errorText);
      state.failed += 1;
      await writeState(redis, state);
      sendJson(res, 200, {
        result: 'failed',
        devId: devIdRaw,
        name: entry.fullName,
        error: errorText,
        seeded: state.seeded,
        failed: state.failed,
      });
      return true;
    } catch (err) {
      console.error('[device-bot] retry failed:', err);
      sendError(res, 500, 'Internal Server Error');
      return true;
    } finally {
      clearTimeout(timer);
    }
  }

  if (action === 'bot-step') {
    const state = await readState(redis);
    if (state.status !== 'running') {
      const cursorDevId = await readCursorDevId(redis);
      sendJson(res, 200, {
        result: 'paused',
        status: state.status,
        processed: state.processed,
        seeded: state.seeded,
        failed: state.failed,
        cursorDevId: cursorDevId || null,
        remaining: null,
      });
      return true;
    }

    const entries = await loadCatalog(redis);
    if (entries.length === 0) {
      state.status = 'stopped';
      await writeState(redis, state);
      sendError(res, 502, 'Catalog unavailable');
      return true;
    }

    const cursorDevId = await readCursorDevId(redis);
    const idx = cursorIndexOf(entries, cursorDevId);
    const entry = entries[idx];
    const devId = String(entry.devId);
    const { url, image } = buildCatalogDeviceUrl(entry);

    let result: 'seeded' | 'skipped-cached' | 'skipped-locked' | 'failed' = 'failed';
    let errorText: string | undefined;
    let lockToken = '';

    const alreadyCached = Number(await redis.exists(`specs:url:${devId}`).catch(() => 0)) > 0;
    if (alreadyCached) {
      result = 'skipped-cached';
    } else {
      const lockKey = `lock:specs:id:${devId}`;
      lockToken = randomUUID();
      let locked = false;
      try {
        locked = (await redis.set(lockKey, lockToken, { nx: true, ex: 25 })) === 'OK';
      } catch {
        locked = false;
      }
      try {
        if (!locked) {
          result = 'skipped-locked';
        } else {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), SINGLE_FETCH_TIMEOUT_MS);
          const budgetExhausted = await isScraperDailyBudgetExhausted(redis);
          try {
            const extraction = await extractDeviceSpecs(url, controller.signal, {
              redis,
              directOnly: budgetExhausted,
            });
            if (!extraction.specifications || !hasEnoughSectionsLocal(extraction.specifications)) {
              result = 'failed';
              errorText = extraction.blocked
                ? 'Blocked by GSMArena challenge'
                : 'Failed to extract specifications from device page';
            } else {
              const payload = buildSpecsPayload({
                cleanInput: entry.fullName,
                matchedDeviceName: entry.fullName,
                extraction,
                targetDeviceUrl: url,
                suggestImage: image,
                startedAt: Date.now(),
              });
              const { written } = await writeSpecsCache(redis, payload, url, { nx: true });
              result = written ? 'seeded' : 'skipped-cached';
            }
          } catch (err) {
            result = 'failed';
            errorText = err instanceof Error ? err.message.slice(0, 200) : 'Extraction failed';
          } finally {
            clearTimeout(timer);
          }
        }
      } finally {
        if (locked) {
          await releaseTokenLock(redis, lockKey, lockToken).catch(() => {});
        }
      }
    }

    state.processed += 1;
    if (result === 'seeded') state.seeded += 1;
    if (result === 'failed') {
      state.failed += 1;
      await recordFailure(redis, devId, entry.fullName, errorText ?? 'Extraction failed');
    }

    const wrapped = idx + 1 >= entries.length;
    const nextDevId = wrapped ? String(entries[0].devId) : String(entries[idx + 1].devId);
    await redis.set(GSM_CURSOR_KEY, nextDevId).catch(() => {});
    if (wrapped) state.status = 'stopped';
    await writeState(redis, state);

    sendJson(res, 200, {
      result: wrapped ? 'complete' : result,
      outcome: result,
      devId,
      name: entry.fullName,
      ...(errorText ? { error: errorText } : {}),
      status: state.status,
      processed: state.processed,
      seeded: state.seeded,
      failed: state.failed,
      cursorDevId: nextDevId,
      remaining: wrapped ? 0 : entries.length - (idx + 1),
    });
    return true;
  }

  return false;
}
