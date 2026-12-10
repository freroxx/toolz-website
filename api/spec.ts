import type { VercelRequest, VercelResponse } from '@vercel/node';
import { Redis } from '@upstash/redis';
import { applyPublicCors, clientIp, methodGuard, sendError, sendJson } from './_lib/http.js';
import { rateLimited } from './_lib/ratelimit.js';
import { sanitizeDeviceToken } from './_lib/validate.js';

const DEFAULT_SEED_MODELS = [
  'Samsung Galaxy S24 Ultra',
  'Google Pixel 9 Pro XL',
  'Apple iPhone 15 Pro Max',
  'Xiaomi 14T Pro',
  'OnePlus 12',
  'Nothing Phone (2a)',
];

const SCAN_COUNT = 200;
// Safety cap only: at SCAN_COUNT keys per round trip this allows ~2M keys,
// far above the current index, while still bounding a stuck cursor.
const MAX_SCAN_ITERATIONS = 10000;
const MGET_BATCH = 100;
const DEFAULT_LIMIT = 200;
const MAX_LIMIT = 200;

/**
 * Normalise every plausible SCAN result shape into { cursor, keys }.
 * @upstash/redis 1.38.4 types scan() as Promise<[string, string[]]>:
 * cursor is a numeric STRING (see ScanResultStandard in the client .d.ts,
 * and deserializeScanResponse in the client bundle), so the cursor is
 * kept as a string and never round-tripped through Number(), which could
 * lose precision on large cursors. Also handles numeric cursors and the
 * object shapes { cursor, keys } / { nextCursor, keys } defensively.
 */
function parseScanResult(res: unknown): { cursor: string; keys: string[] } | null {
  let cursorRaw: unknown;
  let keysRaw: unknown;
  if (Array.isArray(res)) {
    if (res.length === 0) return null;
    cursorRaw = res[0];
    keysRaw = res[1];
    // Flattened [cursor, k1, k2, ...] shape.
    if (!Array.isArray(keysRaw) && res.length > 2) keysRaw = res.slice(1);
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
  // Redis cursors are unsigned integers rendered in decimal; anything else
  // is treated as end-of-scan after this batch rather than looping on it.
  const cursor = /^\d+$/.test(cursorStr) ? cursorStr : '0';
  const keys: string[] = [];
  if (Array.isArray(keysRaw)) {
    for (const entry of keysRaw) {
      if (typeof entry === 'string') {
        keys.push(entry);
      } else if (entry && typeof entry === 'object') {
        // withType shape: { key, type }
        const k = (entry as { key?: unknown }).key;
        if (typeof k === 'string') keys.push(k);
      }
    }
  }
  return { cursor, keys };
}

/** Collect keys with SCAN (same pattern as news.ts scanKeys), KEYS only as fallback. */
async function scanKeys(redis: Redis, pattern: string): Promise<string[]> {
  const r = redis as unknown as {
    scan?: (cursor: string | number, opts?: { match?: string; count?: number }) => Promise<unknown>;
    keys?: (p: string) => Promise<string[]>;
  };
  if (typeof r.scan === 'function') {
    const out = new Set<string>();
    let cursor = '0';
    for (let i = 0; i < MAX_SCAN_ITERATIONS; i++) {
      const res = await r.scan(cursor, { match: pattern, count: SCAN_COUNT });
      const parsed = parseScanResult(res);
      if (!parsed) break;
      for (const key of parsed.keys) {
        if (key) out.add(key);
      }
      // '0' ends the scan; a repeated cursor means no progress, so stop
      // instead of spinning to the iteration cap on a stuck cursor.
      if (parsed.cursor === '0' || parsed.cursor === '' || parsed.cursor === cursor) break;
      cursor = parsed.cursor;
    }
    return [...out];
  }
  if (typeof r.keys === 'function') return (await r.keys(pattern)) ?? [];
  return [];
}

// Keep in sync with BRANDS / getBrand / brandMatchesFilter in
// src/components/spec/spec-data.ts. api/* must not import from src/.
const BRANDS = [
  'All',
  'Samsung',
  'Apple',
  'Google',
  'Xiaomi',
  'OnePlus',
  'Nothing',
  'Motorola',
  'Oppo',
  'Vivo',
  'Realme',
  'Honor',
  'Huawei',
  'Sony',
  'Asus',
  'Infinix',
  'Tecno',
] as const;

const BRAND_PATTERN =
  /^(samsung|apple|google|xiaomi|redmi|poco|oneplus|nothing|motorola|oppo|vivo|realme|honor|huawei|sony|asus|infinix|tecno|nokia|lenovo|lg)/i;

const BRAND_NAME_MAP: Record<string, string> = {
  samsung: 'Samsung',
  apple: 'Apple',
  google: 'Google',
  xiaomi: 'Xiaomi',
  redmi: 'Redmi',
  poco: 'Poco',
  oneplus: 'OnePlus',
  nothing: 'Nothing',
  motorola: 'Motorola',
  oppo: 'Oppo',
  vivo: 'Vivo',
  realme: 'Realme',
  honor: 'Honor',
  huawei: 'Huawei',
  sony: 'Sony',
  asus: 'Asus',
  infinix: 'Infinix',
  tecno: 'Tecno',
  nokia: 'Nokia',
  lenovo: 'Lenovo',
  lg: 'LG',
};

function getBrand(deviceName: string): string {
  const m = deviceName.trim().match(BRAND_PATTERN);
  if (!m) return 'Other';
  const raw = m[1].toLowerCase();
  return BRAND_NAME_MAP[raw] ?? m[1];
}

// Redmi and Poco are Xiaomi sub-brands, so they show under the Xiaomi filter.
const XIAOMI_FAMILY = new Set(['Xiaomi', 'Redmi', 'Poco']);

function brandMatchesFilter(brand: string, filter: string): boolean {
  if (filter === 'Xiaomi') return XIAOMI_FAMILY.has(brand);
  return brand === filter;
}

/** Canonical-cased brand filter, or null when empty/"All" (no filter). */
function normalizeBrandFilter(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toLowerCase() === 'all') return null;
  const known = [...BRANDS, 'Redmi', 'Poco', 'Nokia', 'Lenovo', 'LG', 'Other'].find(
    (b) => b.toLowerCase() === trimmed.toLowerCase(),
  );
  return known ?? trimmed;
}

function firstQueryValue(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return typeof value === 'string' ? value : '';
}

function parseOffset(raw: string): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.floor(n));
}

function parseLimit(raw: string): number {
  if (raw.trim() === '') return DEFAULT_LIMIT;
  const n = Number(raw);
  if (!Number.isFinite(n)) return DEFAULT_LIMIT;
  return Math.min(MAX_LIMIT, Math.max(1, Math.floor(n)));
}

function compareDevices(
  a: { matched_device?: string; source_url?: string },
  b: { matched_device?: string; source_url?: string },
): number {
  const byName = (a.matched_device ?? '').localeCompare(b.matched_device ?? '');
  if (byName !== 0) return byName;
  return (a.source_url ?? '').localeCompare(b.source_url ?? '');
}

interface SpecPayload {
  search_query: string;
  search_name: string;
  matched_device: string;
  source_url: string;
  image: string;
  specifications: Record<string, Record<string, string>>;
  timing_ms?: number;
  cached?: boolean;
}

/** Load payloads in batched mget calls so one request stays bounded. */
async function loadPayloads(redis: Redis, keys: string[]): Promise<SpecPayload[]> {
  const out: SpecPayload[] = [];
  for (let i = 0; i < keys.length; i += MGET_BATCH) {
    const chunk = keys.slice(i, i + MGET_BATCH);
    if (chunk.length === 0) continue;
    const rawPayloads = await redis.mget<unknown[]>(...chunk);
    for (const p of rawPayloads ?? []) {
      if (!p) continue;
      let payload: SpecPayload;
      if (typeof p === 'string') {
        try {
          payload = JSON.parse(p) as SpecPayload;
        } catch {
          continue;
        }
      } else {
        payload = p as SpecPayload;
      }
      if (payload && payload.matched_device && payload.specifications) {
        out.push(payload);
      }
    }
  }
  return out;
}

/**
 * Fetch one spec from /api/specs on this deployment.
 * Never build the internal URL from Host/x-forwarded-proto headers: both
 * are attacker-controlled and would turn this into an SSRF to an arbitrary
 * host. VERCEL_URL is set by Vercel per deployment.
 */
async function fetchSpecByModel(model: string): Promise<SpecPayload | null> {
  const internalBase = `https://${process.env.VERCEL_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL || 'toolz-app.vercel.app'}`;
  try {
    const fetchResp = await fetch(`${internalBase}/api/specs?model=${encodeURIComponent(model)}`);
    if (!fetchResp.ok) return null;
    const spec = (await fetchResp.json()) as SpecPayload;
    return spec && spec.specifications ? spec : null;
  } catch {
    return null;
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  applyPublicCors(req, res);
  if ((req.method || '').toUpperCase() === 'OPTIONS') {
    return res.status(204).end();
  }
  if (!methodGuard(req, res, ['GET'])) return;

  const rawQuery = req.query.q || req.query.model || req.query.search || '';
  const hasQuery = typeof rawQuery === 'string' && rawQuery.trim().length > 0;
  const searchedModel = hasQuery ? sanitizeDeviceToken(rawQuery) : '';
  if (hasQuery && searchedModel === null) {
    return sendError(res, 400, 'Invalid device query');
  }

  const offset = parseOffset(firstQueryValue(req.query.offset));
  const limit = parseLimit(firstQueryValue(req.query.limit));
  const brandFilter = normalizeBrandFilter(firstQueryValue(req.query.brand));
  // Legacy gate: a 1-character query never filtered and never auto-enriched.
  const activeQuery =
    searchedModel && searchedModel.length >= 2 ? searchedModel : '';

  let redis: Redis | null = null;
  if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) {
    redis = Redis.fromEnv();
  }

  const ip = clientIp(req);
  if (await rateLimited(redis, ip, 'spec', 60)) {
    return sendError(res, 429, 'Too many requests');
  }

  let devices: SpecPayload[] = [];
  let total = 0;
  let totalInRedis = 0;
  let autoEnriched = false;

  try {
    const keys = redis ? await scanKeys(redis, 'specs:url:*') : [];
    const sortedKeys = [...keys].sort();
    totalInRedis = sortedKeys.length;
    const isFiltered = Boolean(activeQuery || brandFilter);
    const cleanQ = activeQuery.toLowerCase();

    const matchesQuery = (dev: SpecPayload): boolean => {
      if (!activeQuery) return true;
      const title = (dev.matched_device || '').toLowerCase();
      const queryStr = (dev.search_query || '').toLowerCase();
      return title.includes(cleanQ) || queryStr.includes(cleanQ);
    };
    const matchesBrand = (dev: SpecPayload): boolean =>
      !brandFilter ||
      brandMatchesFilter(getBrand(dev.matched_device || ''), brandFilter);

    // Fetch a missed query via /api/specs (which caches specs:url:*), then
    // apply the brand filter. totalInRedis only grows when the fetched
    // device is not already present under its specs:url key.
    const autoEnrichFiltered = async (): Promise<SpecPayload[]> => {
      const newSpec = await fetchSpecByModel(activeQuery);
      if (!newSpec) return [];
      autoEnriched = true;
      const slug = (newSpec.source_url || '').split('/').pop()?.replace('.php', '') ?? '';
      const parts = slug.split('-');
      const last = parts[parts.length - 1] ?? '';
      const deviceId = /^\d+$/.test(last) ? last : slug;
      const alreadyIndexed =
        deviceId !== '' && sortedKeys.includes(`specs:url:${deviceId}`);
      if (!alreadyIndexed) totalInRedis += 1;
      return matchesBrand(newSpec) ? [newSpec] : [];
    };

    if (redis && sortedKeys.length > 0 && !isFiltered) {
      // No q/brand filter: page over sorted keys and fetch only this slice.
      total = totalInRedis;
      devices = await loadPayloads(redis, sortedKeys.slice(offset, offset + limit));
    } else if (redis && sortedKeys.length > 0) {
      const allDevices = await loadPayloads(redis, sortedKeys);
      const queryMatched = allDevices.filter(matchesQuery);
      let filtered = queryMatched.filter(matchesBrand);
      if (activeQuery && queryMatched.length === 0) {
        filtered = await autoEnrichFiltered();
      }
      filtered.sort(compareDevices);
      total = filtered.length;
      devices = filtered.slice(offset, offset + limit);
    } else if (activeQuery) {
      const filtered = await autoEnrichFiltered();
      total = filtered.length;
      devices = filtered.slice(offset, offset + limit);
    } else if (!searchedModel) {
      // Seed fallback: Redis entirely empty (or absent) and no query.
      const seedDevices: SpecPayload[] = [];
      for (const model of DEFAULT_SEED_MODELS) {
        const seedSpec = await fetchSpecByModel(model);
        if (seedSpec) seedDevices.push(seedSpec);
      }
      totalInRedis = seedDevices.length;
      if (brandFilter) {
        const filteredSeeds = seedDevices.filter(matchesBrand);
        filteredSeeds.sort(compareDevices);
        total = filteredSeeds.length;
        devices = filteredSeeds.slice(offset, offset + limit);
      } else {
        total = seedDevices.length;
        devices = seedDevices.slice(offset, offset + limit);
      }
    } else {
      // 1-character query with an empty/absent index: legacy empty page.
      total = 0;
      devices = [];
    }

    return sendJson(
      res,
      200,
      {
        totalInRedis,
        count: devices.length,
        total,
        offset,
        limit,
        query: searchedModel || '',
        autoEnriched,
        attribution: 'Specifications indexed from GSMArena via Toolz cache.',
        devices,
      },
      'public, max-age=30, s-maxage=120, stale-while-revalidate=300',
    );
  } catch {
    return sendError(res, 500, 'Catalog loading error');
  }
}
