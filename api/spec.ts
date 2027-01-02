import type { VercelRequest, VercelResponse } from '@vercel/node';
import { Redis } from '@upstash/redis';
import {
  applyPublicCors,
  clientIp,
  methodGuard,
  sendError,
  sendJson,
  sendJsonWithEtag,
} from './_lib/http.js';
import { rateLimited } from './_lib/ratelimit.js';
import { sanitizeDeviceToken } from './_lib/validate.js';
import {
  BRAND_STRIP_RE,
  brandContradictsQuery,
  brandMatchesFilter,
  getBrand,
  normalizeBrandFilter,
} from './_lib/brands.js';
import { compareByPopularity } from './_lib/device-popularity.js';
import {
  buildCatalogDeviceUrl,
  getDeviceId,
  getRawCatalog,
  lookupSpecByModel,
  parseCatalogDevices,
  isCodeLikeQuery,
  payloadContradictsCodeQuery,
  type CatalogDevice,
} from './_lib/gsmarena.js';
import {
  CATALOG_MANIFEST_KEY,
  DEVMAP_PREFIX,
  SPECS_ENRICHED_SET,
  normalizeIdentityKey,
  parseIdentityCandidates,
  type SpecMeta,
} from './_lib/device-identity.js';
import { mgetChunked, scanKeys, unwrapPipelineNumber } from './_lib/redis-utils.js';
import { backfillIndex } from './_lib/seed-specs.js';

const DEFAULT_SEED_MODELS = [
  'Samsung Galaxy S24 Ultra',
  'Google Pixel 9 Pro XL',
  'Apple iPhone 15 Pro Max',
  'Xiaomi 14T Pro',
  'OnePlus 12',
  'Nothing Phone (2a)',
];

// Opportunistic index backfill: while specs:index:complete is missing,
// every spec request falls back to SCAN-loading ALL payloads (seconds per
// page). The resumable backfill normally runs inside the daily seed, but
// that depends on cron auth being configured. Instead, the first SCAN
// request in an instance kicks one background backfill (fire-and-forget,
// throttled); once the marker lands, requests take the ZSET slice path.
const INDEX_BACKFILL_RETRY_MS = 60_000;
let indexBackfillInFlight = false;
let indexBackfillLastAttemptAt = 0;

export function shouldTriggerIndexBackfill(args: {
  hasIndexMarker: boolean;
  payloadCount: number;
  lastAttemptAt: number;
  now: number;
  inFlight: boolean;
}): boolean {
  return (
    !args.hasIndexMarker &&
    args.payloadCount > 0 &&
    !args.inFlight &&
    args.now - args.lastAttemptAt >= INDEX_BACKFILL_RETRY_MS
  );
}

export function maybeTriggerIndexBackfill(redis: Redis, hasIndexMarker: boolean, payloadCount: number): void {
  const now = Date.now();
  if (
    !shouldTriggerIndexBackfill({
      hasIndexMarker,
      payloadCount,
      lastAttemptAt: indexBackfillLastAttemptAt,
      now,
      inFlight: indexBackfillInFlight,
    })
  ) {
    return;
  }
  indexBackfillLastAttemptAt = now;
  indexBackfillInFlight = true;
  void backfillIndex(redis)
    .catch(() => { /* next SCAN request retries after the throttle window */ })
    .finally(() => {
      indexBackfillInFlight = false;
    });
}

// Test hook: reset the module-level throttle between cases.
export function __resetIndexBackfillStateForTests(): void {
  indexBackfillInFlight = false;
  indexBackfillLastAttemptAt = 0;
}

const MGET_BATCH = 100;
const DEFAULT_LIMIT = 200;
const MAX_LIMIT = 200;
const MAX_BATCH_IDS = 50;
const MAX_DELTA_LIMIT = 500;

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

function parseIndexOffset(raw: string): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.floor(n));
}

function parseIndexLimit(raw: string): number {
  if (raw.trim() === '') return 0;
  const n = Number(raw);
  if (!Number.isFinite(n)) return 0;
  return Math.min(MAX_LIMIT, Math.max(0, Math.floor(n)));
}

function normalizeSearchText(value: string): string {
  return value.toLowerCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export function compactSearchText(value: string): string {
  return normalizeSearchText(value).replace(/ /g, '');
}

function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let prev: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const cur: number[] = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur.push(Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost));
    }
    prev = cur;
  }
  return prev[b.length];
}

/**
 * forgiving query match for catalog and enriched segments: case, spacing,
 * hyphen variants, missing spaces (compact substring), token prefixes, and
 * one-edit typos on longer tokens all count as guesses users actually type.
 */
export function fuzzyTokenMatch(query: string, candidate: string): boolean {
  const qNorm = normalizeSearchText(query);
  if (!qNorm) return true;
  const cNorm = normalizeSearchText(candidate);
  if (!cNorm) return false;
  if (cNorm.includes(qNorm)) return true;
  const qc = qNorm.replace(/ /g, '');
  if (qc.length >= 4 && cNorm.replace(/ /g, '').includes(qc)) return true;
  const qTokens = qNorm.split(' ').filter(Boolean);
  const cTokens = cNorm.split(' ').filter(Boolean);
  const cSet = new Set(cTokens);
  return qTokens.every((t) => {
    if (cSet.has(t)) return true;
    if (cTokens.some((ct) => ct.startsWith(t))) return true;
    // Reverse prefix only for alphabetic tokens of substance: a digit token
    // like "10" must never match candidate token "1" by containment.
    if (!/\d/.test(t) && cTokens.some((ct) => ct.length >= 3 && t.startsWith(ct))) return true;
    if (t.length >= 5) return cTokens.some((ct) => editDistance(t, ct) <= 1);
    return false;
  });
}

function indexMemberName(member: string): string {
  const idx = member.lastIndexOf('|');
  return idx >= 0 ? member.slice(0, idx) : member;
}

function indexMemberDevId(member: string): string {
  const idx = member.lastIndexOf('|');
  return idx >= 0 ? member.slice(idx + 1) : member;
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
  meta?: SpecMeta;
  timing_ms?: number;
  cached?: boolean;
}

/** Load payloads in batched mget calls so one request stays bounded. */
async function loadPayloads(
  redis: Redis,
  keys: string[],
  members?: readonly string[],
): Promise<SpecPayload[]> {
  const out: SpecPayload[] = [];
  const dropped: Array<{ devId: string; member: string | null }> = [];
  for (let i = 0; i < keys.length; i += MGET_BATCH) {
    const chunk = keys.slice(i, i + MGET_BATCH);
    if (chunk.length === 0) continue;
    const rawPayloads = await redis.mget<unknown[]>(...chunk);
    const batch = rawPayloads ?? [];
    for (let idx = 0; idx < chunk.length; idx += 1) {
      const key = chunk[idx];
      const devId = key.startsWith('specs:url:') ? key.slice('specs:url:'.length) : key;
      const member = members ? (members[i + idx] ?? null) : null;
      const p = batch[idx];
      if (!p) {
        if (devId) dropped.push({ devId, member });
        continue;
      }
      let payload: SpecPayload;
      if (typeof p === 'string') {
        try {
          payload = JSON.parse(p) as SpecPayload;
        } catch {
          if (devId) dropped.push({ devId, member });
          continue;
        }
      } else {
        payload = p as SpecPayload;
      }
      if (payload && payload.matched_device && payload.specifications) {
        out.push(payload);
      } else if (devId) {
        dropped.push({ devId, member });
      }
    }
  }

  if (dropped.length > 0) {
    for (const entry of dropped) {
      if (!entry.member && entry.devId && typeof redis.hget === 'function') {
        try {
          const storedName: unknown = await redis.hget('specs:index_names', entry.devId);
          if (typeof storedName === 'string' && storedName) {
            entry.member = `${storedName.toLowerCase()}|${entry.devId}`;
          }
        } catch { /* name lookup for reconcile is best effort */ }
      }
    }
    try {
      const pipe = redis.pipeline();
      let queued = false;
      for (const entry of dropped) {
        if (entry.member && typeof pipe.zrem === 'function') {
          pipe.zrem('specs:index', entry.member);
          queued = true;
        }
        if (entry.devId && typeof pipe.hdel === 'function') {
          pipe.hdel('specs:index_names', entry.devId);
          queued = true;
        }
      }
      if (queued) await pipe.exec();
    } catch { /* dead member reconcile is best effort */ }
  }
  return out;
}

interface IndexDevice {
  devId: string;
  name: string;
  model: string;
  image: string;
  sourceUrl: string;
  enriched: boolean;
}

function compareDevIdsByCatalog(
  aDevId: string,
  bDevId: string,
  catalogOrder: ReadonlyMap<string, number>,
): number {
  const aPos = catalogOrder.get(aDevId) ?? Infinity;
  const bPos = catalogOrder.get(bDevId) ?? Infinity;
  if (aPos !== bPos) return aPos - bPos;
  if (aDevId < bDevId) return -1;
  if (aDevId > bDevId) return 1;
  return 0;
}

/** Map each catalog devId string to its catalog position. First entry wins. */
export function buildCatalogOrderMap(entries: CatalogDevice[]): Map<string, number> {
  const order = new Map<string, number>();
  entries.forEach((entry, index) => {
    const devId = String(entry?.devId ?? '');
    if (!devId || order.has(devId)) return;
    order.set(devId, index);
  });
  return order;
}

/**
 * Order payloads by catalog position (front = catalog front), with devIds
 * missing from the catalog last in ascending string order. Stable and
 * non-mutating: payloads sharing a devId keep their input order.
 */
export function orderPayloadsByCatalog<T extends { source_url?: string }>(
  payloads: T[],
  catalogOrder: ReadonlyMap<string, number>,
): T[] {
  const decorated = payloads.map((payload, index) => ({
    payload,
    devId: getDeviceId(payload.source_url ?? null) ?? '',
    index,
  }));
  decorated.sort((a, b) => {
    const byCatalog = compareDevIdsByCatalog(a.devId, b.devId, catalogOrder);
    return byCatalog !== 0 ? byCatalog : a.index - b.index;
  });
  return decorated.map((entry) => entry.payload);
}

const CATALOG_MEMO_TTL_MS = 60_000;
let catalogMemo: {
  at: number;
  entries: CatalogDevice[];
  orderMap: Map<string, number>;
} | null = null;
let indexOrderMemo: {
  at: number;
  zcard: number;
  members: string[];
} | null = null;

/**
 * Load catalog entries through the 60s instance memo (backed by the 7d TTL
 * cache key in getRawCatalog). Null signals catalog load failure so callers
 * can fall back to their previous ordering.
 */
async function loadCatalogEntries(
  redis: Redis | null,
): Promise<CatalogDevice[] | null> {
  if (catalogMemo && Date.now() - catalogMemo.at < CATALOG_MEMO_TTL_MS) {
    return catalogMemo.entries;
  }
  let rawCatalog: unknown = null;
  try {
    rawCatalog = await getRawCatalog(redis);
  } catch {
    rawCatalog = null;
  }
  if (!rawCatalog) return null;

  let entries: CatalogDevice[];
  try {
    const parsed = parseCatalogDevices(rawCatalog);
    entries = Array.isArray(parsed) ? parsed : [];
  } catch {
    return null;
  }
  catalogMemo = { at: Date.now(), entries, orderMap: buildCatalogOrderMap(entries) };
  return entries;
}

/** Catalog order map for unfiltered ordering. Failures give an empty map. */
async function getCatalogOrderMap(
  redis: Redis | null,
): Promise<Map<string, number>> {
  try {
    const entries = await loadCatalogEntries(redis);
    if (!entries) return new Map();
    if (catalogMemo && Date.now() - catalogMemo.at < CATALOG_MEMO_TTL_MS) {
      return catalogMemo.orderMap;
    }
    return buildCatalogOrderMap(entries);
  } catch {
    return new Map();
  }
}

/**
 * Resolve one catalog index page. A null return signals full catalog
 * failure so the handler omits both index fields. An empty but valid
 * catalog returns a zero total with no entries.
 */
async function resolveCatalogIndex(args: {
  redis: Redis | null;
  brandFilter: string | null;
  activeQuery: string;
  normalizedQuery: string;
  indexOffset: number;
  indexLimit: number;
}): Promise<{ indexTotal: number; indexDevices: IndexDevice[] } | null> {
  const entries = await loadCatalogEntries(args.redis);
  if (!entries) return null;

  const translatedNames: string[] = [];
  if (args.redis && args.activeQuery) {
    const rawLower = args.activeQuery.toLowerCase();
    const variants = [...new Set([
      rawLower,
      rawLower.replace(BRAND_STRIP_RE, ''),
      rawLower.split('/')[0],
      rawLower.replace(/^(sm-|gt-|sch-|sgh-|sph-)/, ''),
      normalizeIdentityKey(rawLower),
    ].filter(Boolean))];
    const v2Keys = variants.map((v) => `${DEVMAP_PREFIX}${v}`);
    const legacyKeys = variants.map((v) => `device:${v}`);
    if (variants.length > 0) {
      try {
        const vals = await mgetChunked<unknown>(args.redis, [...v2Keys, ...legacyKeys], 100);
        for (let i = 0; i < v2Keys.length; i += 1) {
          for (const c of parseIdentityCandidates(vals[i])) {
            if (!brandContradictsQuery(args.activeQuery, `${c.brand} ${c.name}`)) {
              translatedNames.push(c.name);
            }
          }
        }
        for (let i = v2Keys.length; i < vals.length; i += 1) {
          const v = vals[i];
          if (typeof v === 'string' && v.trim()) translatedNames.push(v.trim());
        }
      } catch { /* dictionary translation is best effort */ }
    }
  }

  const filtered = entries.filter((entry) => {
    if (!entry || typeof entry !== 'object') return false;
    if (args.brandFilter && !brandMatchesFilter(String(entry.brand ?? ''), args.brandFilter)) {
      return false;
    }
    if (!args.activeQuery) return true;
    const trimmedQuery = args.activeQuery.trim();
    if (/^\d{1,10}$/.test(trimmedQuery) && String(entry.devId ?? '') === trimmedQuery) {
      return true;
    }
    const candidateText = `${String(entry.fullName ?? '')} ${String(entry.searchable ?? '')}`;
    if (fuzzyTokenMatch(args.activeQuery, candidateText)) return true;
    // Dictionary translations (codename to market name) match fuzzily too:
    // the dictionary value may be the page name while the catalog name
    // differs (ZTE RedMagic Astra vs RedMagic Tablet 3 Pro), with the
    // shared tokens living in searchable/altName text.
    return translatedNames.some((t) => fuzzyTokenMatch(t, candidateText));
  });

  if (args.activeQuery) {
    filtered.sort((a, b) => {
      const an = String(a.fullName ?? '').toLowerCase();
      const bn = String(b.fullName ?? '').toLowerCase();
      if (an < bn) return -1;
      if (an > bn) return 1;
      const ad = String(a.devId ?? '');
      const bd = String(b.devId ?? '');
      if (ad < bd) return -1;
      if (ad > bd) return 1;
      return 0;
    });
  } else {
    filtered.sort((a, b) =>
      compareByPopularity(
        { name: String(a.fullName ?? ''), devId: a.devId },
        { name: String(b.fullName ?? ''), devId: b.devId },
      ),
    );
  }

  const seen = new Set<string>();
  const deduped: CatalogDevice[] = [];
  for (const entry of filtered) {
    const devId = String(entry.devId ?? '');
    if (seen.has(devId)) continue;
    seen.add(devId);
    deduped.push(entry);
  }

  const indexTotal = deduped.length;
  const slice = deduped.slice(args.indexOffset, args.indexOffset + args.indexLimit);
  const enrichedFlags = slice.map(() => false);

  if (args.redis && slice.length > 0) {
    const redis = args.redis;
    const ids = slice.map((entry) => String(entry.devId));
    let usedSet = false;
    if (typeof redis.smismember === 'function') {
      try {
        const hasSet = Number(await redis.scard(SPECS_ENRICHED_SET).catch(() => 0)) > 0;
        if (hasSet) {
          const flags = await redis.smismember(SPECS_ENRICHED_SET, ids);
          flags.forEach((f, idx) => {
            enrichedFlags[idx] = Number(f) > 0;
          });
          usedSet = true;
        }
      } catch { usedSet = false; }
    }
    if (!usedSet) {
      for (let start = 0; start < slice.length; start += MAX_LIMIT) {
        const chunk = slice.slice(start, start + MAX_LIMIT);
        try {
          const pipe = redis.pipeline();
          for (const entry of chunk) pipe.exists(`specs:url:${String(entry.devId)}`);
          const rawResults = (await pipe.exec()) as unknown[];
          rawResults.forEach((r, idx) => {
            enrichedFlags[start + idx] = unwrapPipelineNumber(r) > 0;
          });
        } catch {
          // Enriched flags stay false for this chunk on pipeline failure.
        }
      }
    }
  }

  const indexDevices = slice.map((entry, idx) => {
    const { url, image } = buildCatalogDeviceUrl(entry);
    return {
      devId: String(entry.devId),
      name: entry.fullName,
      model: entry.fullName,
      image,
      sourceUrl: url,
      enriched: enrichedFlags[idx] ?? false,
    };
  });

  return { indexTotal, indexDevices };
}

// In-process lookup avoids a redundant HTTP self-call and preserves the full serverless time budget.
async function fetchSpecByModel(
  model: string,
  callerIp: string,
  redis: Redis | null,
): Promise<SpecPayload | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 16_000);
  try {
    const outcome = await lookupSpecByModel({
      model,
      redis,
      signal: controller.signal,
      rateLimit: redis ? { ip: callerIp, route: 'specs', limit: 60 } : null,
      startTime: Date.now(),
    });
    if (outcome.kind === 'hit' && outcome.payload.specifications) {
      return outcome.payload;
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function handleSpecAction(
  req: VercelRequest,
  res: VercelResponse,
  redis: Redis | null,
  action: string,
): Promise<boolean> {
  if (action === 'manifest') {
    let manifest: unknown = null;
    if (redis) {
      try {
        const raw: unknown = await redis.get(CATALOG_MANIFEST_KEY);
        manifest = typeof raw === 'string' ? JSON.parse(raw) : raw;
      } catch {
        manifest = null;
      }
    }
    if (manifest && typeof manifest === 'object') {
      sendJsonWithEtag(
        req,
        res,
        200,
        manifest,
        'public, max-age=300, s-maxage=900, stale-while-revalidate=3600',
      );
      return true;
    }
    const entries = await loadCatalogEntries(redis);
    let enriched = 0;
    if (redis) {
      enriched = Number(await redis.zcard('specs:index').catch(() => 0)) || 0;
    }
    sendJsonWithEtag(
      req,
      res,
      200,
      {
        schemaVersion: 2,
        dataVersion: null,
        generatedAt: null,
        counts: {
          catalog: entries?.length ?? 0,
          enriched,
          identityMappings: 0,
        },
        tiers: {
          identity: null,
          summary: null,
          full: null,
          brands: {},
        },
        delta: {
          endpoint: '/api/spec?action=delta&since=<epochMs>&limit=500',
        },
      },
      'public, max-age=60, s-maxage=300, stale-while-revalidate=600',
    );
    return true;
  }

  if (action === 'facets') {
    const entries = (await loadCatalogEntries(redis)) ?? [];
    const brandCounts = new Map<string, number>();
    for (const e of entries) {
      const b = String(e.brand || 'Other').trim() || 'Other';
      brandCounts.set(b, (brandCounts.get(b) ?? 0) + 1);
    }
    const brands = [...brandCounts.entries()]
      .map(([brand, count]) => ({ brand, count }))
      .sort((a, b) => b.count - a.count || a.brand.localeCompare(b.brand));
    const enriched = redis ? Number(await redis.zcard('specs:index').catch(() => 0)) || 0 : 0;
    sendJsonWithEtag(
      req,
      res,
      200,
      {
        totalCatalog: entries.length,
        totalEnriched: enriched,
        brands,
      },
      'public, max-age=300, s-maxage=1800, stale-while-revalidate=3600',
    );
    return true;
  }

  if (action === 'batch') {
    const rawIds = firstQueryValue(req.query.ids);
    const ids = [...new Set(
      rawIds
        .split(',')
        .map((s) => s.trim())
        .filter((s) => /^\d{1,10}$/.test(s)),
    )].slice(0, MAX_BATCH_IDS);
    if (ids.length === 0) {
      sendError(res, 400, 'Missing or invalid ids parameter');
      return true;
    }
    const devices: SpecPayload[] = [];
    const missingIds: string[] = [];
    if (!redis) {
      sendJson(res, 200, { count: 0, devices: [], missingIds: ids }, 'no-store');
      return true;
    }
    const rawVals = await mgetChunked<unknown>(
      redis,
      ids.map((id) => `specs:url:${id}`),
      MAX_BATCH_IDS,
    );
    ids.forEach((id, idx) => {
      const raw = rawVals[idx];
      if (!raw) {
        missingIds.push(id);
        return;
      }
      let payload: SpecPayload | null = null;
      try {
        payload = (typeof raw === 'string' ? JSON.parse(raw) : raw) as SpecPayload;
      } catch {
        payload = null;
      }
      if (payload && payload.matched_device && payload.specifications) {
        devices.push({ ...payload, cached: true });
      } else {
        missingIds.push(id);
      }
    });
    sendJsonWithEtag(
      req,
      res,
      200,
      { count: devices.length, devices, missingIds },
      'public, max-age=60, s-maxage=600, stale-while-revalidate=1800',
    );
    return true;
  }

  if (action === 'download') {
    const devId = firstQueryValue(req.query.devId).trim();
    if (!/^\d{1,10}$/.test(devId)) {
      sendError(res, 400, 'Invalid devId parameter');
      return true;
    }
    if (!redis) {
      sendError(res, 404, 'Device not cached');
      return true;
    }
    const raw: unknown = await redis.get(`specs:url:${devId}`).catch(() => null);
    let payload: SpecPayload | null = null;
    if (raw) {
      try {
        payload = (typeof raw === 'string' ? JSON.parse(raw) : raw) as SpecPayload;
      } catch {
        payload = null;
      }
    }
    if (!payload || !payload.matched_device || !payload.specifications) {
      sendError(res, 404, 'Device sheet not found in cache');
      return true;
    }
    const safeName = payload.matched_device.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || devId;
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}-${devId}.json"`);
    sendJsonWithEtag(
      req,
      res,
      200,
      payload,
      'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400',
    );
    return true;
  }

  if (action === 'delta') {
    const sinceRaw = firstQueryValue(req.query.since).trim();
    let sinceMs = 0;
    if (sinceRaw) {
      const asNum = Number(sinceRaw);
      if (Number.isFinite(asNum) && asNum >= 0) {
        sinceMs = Math.floor(asNum);
      } else {
        const parsed = Date.parse(sinceRaw);
        if (!Number.isFinite(parsed)) {
          sendError(res, 400, 'Invalid since parameter');
          return true;
        }
        sinceMs = parsed;
      }
    }
    const limitRaw = Number(firstQueryValue(req.query.limit) || '200');
    const limit = Number.isFinite(limitRaw)
      ? Math.min(MAX_DELTA_LIMIT, Math.max(1, Math.floor(limitRaw)))
      : 200;
    if (!redis) {
      sendJson(res, 200, { since: sinceMs, nextSince: sinceMs, hasMore: false, count: 0, items: [] });
      return true;
    }
    const keys = (await scanKeys(redis, 'specs:url:*')).sort();
    const rawVals = await mgetChunked<unknown>(redis, keys, MGET_BATCH);
    const matched: Array<{ devId: string; updatedAt: number; payload: SpecPayload }> = [];
    keys.forEach((key, idx) => {
      const raw = rawVals[idx];
      if (!raw) return;
      let payload: SpecPayload | null = null;
      try {
        payload = (typeof raw === 'string' ? JSON.parse(raw) : raw) as SpecPayload;
      } catch {
        payload = null;
      }
      if (!payload || !payload.matched_device || !payload.specifications) return;
      const devId = key.slice('specs:url:'.length);
      const updatedAt = Number(payload.meta?.updatedAt) || 0;
      if (sinceMs === 0 || updatedAt > sinceMs) {
        matched.push({ devId, updatedAt, payload });
      }
    });
    matched.sort((a, b) => a.updatedAt - b.updatedAt || a.devId.localeCompare(b.devId));
    const slice = matched.slice(0, limit);
    const last = slice[slice.length - 1];
    sendJson(
      res,
      200,
      {
        since: sinceMs,
        nextSince: last ? last.updatedAt : sinceMs,
        hasMore: matched.length > limit,
        count: slice.length,
        items: slice.map((item) => ({ devId: item.devId, updatedAt: item.updatedAt, ...item.payload })),
      },
      'public, max-age=60, s-maxage=300, stale-while-revalidate=600',
    );
    return true;
  }

  return false;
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

  const sortMode = firstQueryValue(req.query.sort).trim().toLowerCase() || 'popular';
  const offset = parseOffset(firstQueryValue(req.query.offset));
  const limit = parseLimit(firstQueryValue(req.query.limit));
  const brandFilter = normalizeBrandFilter(firstQueryValue(req.query.brand));
  // Legacy gate: a 1-character query never filtered and never auto-enriched.
  const activeQuery =
    searchedModel && searchedModel.length >= 2 ? searchedModel : '';
  const rawIndexLimit = firstQueryValue(req.query.indexLimit);
  const hasIndexLimit =
    rawIndexLimit.trim() !== '' && Number.isFinite(Number(rawIndexLimit));
  const indexOffset = parseIndexOffset(firstQueryValue(req.query.indexOffset));
  const indexLimit = hasIndexLimit ? parseIndexLimit(rawIndexLimit) : 0;

  let redis: Redis | null = null;
  if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) {
    redis = Redis.fromEnv();
  }

  const ip = clientIp(req);
  if (await rateLimited(redis, ip, 'spec', 60)) {
    return sendError(res, 429, 'Too many requests');
  }

  const action = firstQueryValue(req.query.action).trim().toLowerCase();
  if (action) {
    const handled = await handleSpecAction(req, res, redis, action);
    if (handled) return;
    return sendError(res, 400, 'Unknown action parameter');
  }

  let devices: SpecPayload[] = [];
  let total = 0;
  let totalInRedis = 0;
  let autoEnriched = false;

  try {
    let zcard = 0;
    let hasIndexMarker = false;
    if (redis) {
      try {
        const pipe = redis.pipeline();
        pipe.get('specs:index:complete');
        pipe.zcard('specs:index');
        const results = (await pipe.exec()) as unknown[];
        const marker = (results[0] as { result?: unknown } | null)?.result ?? results[0];
        hasIndexMarker =
          marker !== null && marker !== undefined && String(marker) !== '';
        if (hasIndexMarker) {
          zcard = unwrapPipelineNumber(results[1]);
        }
      } catch {
        hasIndexMarker = false;
        zcard = 0;
      }
    }
    const useSpecsIndex = Boolean(redis && hasIndexMarker && zcard > 0);
    const keys = redis && !useSpecsIndex ? await scanKeys(redis, 'specs:url:*') : [];
    if (redis && !useSpecsIndex) {
      maybeTriggerIndexBackfill(redis, hasIndexMarker, keys.length);
    }
    const sortedKeys = [...keys].sort();
    totalInRedis = useSpecsIndex ? zcard : sortedKeys.length;
    const scanKnownDevIds = new Set(
      sortedKeys.map((k) =>
        k.startsWith('specs:url:') ? k.slice('specs:url:'.length) : k,
      ),
    );
    const isFiltered = Boolean(activeQuery || brandFilter);
    const cleanQ = activeQuery.toLowerCase();
    const normalizedQ = normalizeSearchText(activeQuery);

    const codeLikeActiveQuery = isCodeLikeQuery(activeQuery);
    const matchesQuery = (dev: SpecPayload): boolean => {
      if (!activeQuery) return true;
      // A payload filed under its own devId can still carry a poisoned
      // search_query from the fuzzy write that created it; never serve a
      // sheet whose own Misc codes contradict a codename query. The
      // code-like gate is hoisted so name queries pay no extraction scan.
      if (codeLikeActiveQuery && payloadContradictsCodeQuery(activeQuery, dev)) return false;
      return fuzzyTokenMatch(activeQuery, `${dev.matched_device || ''} ${dev.search_query || ''}`);
    };
    const matchesBrand = (dev: SpecPayload): boolean =>
      !brandFilter ||
      brandMatchesFilter(getBrand(dev.matched_device || ''), brandFilter);
    const matchesBrandByName = (name: string): boolean =>
      !brandFilter || brandMatchesFilter(getBrand(name), brandFilter);
    const matchesQueryByName = (name: string): boolean =>
      !activeQuery || fuzzyTokenMatch(activeQuery, name);

    // Fetch a missed query via /api/specs (which caches specs:url:*), then
    // apply the brand filter. totalInRedis only grows when the fetched
    // device is not already present under its specs:url key. A null
    // device id from getDeviceId counts as not present, so the count grows.
    const autoEnrichFiltered = async (
      knownDevIds: ReadonlySet<string>,
    ): Promise<SpecPayload[]> => {
      const newSpec = await fetchSpecByModel(activeQuery, ip, redis);
      if (!newSpec) return [];
      autoEnriched = true;
      const deviceId = getDeviceId(newSpec.source_url || null);
      const alreadyIndexed =
        deviceId !== null && knownDevIds.has(String(deviceId));
      if (!alreadyIndexed) totalInRedis += 1;
      return matchesBrand(newSpec) ? [newSpec] : [];
    };

    if (redis && useSpecsIndex && !isFiltered) {
      total = totalInRedis;
      let sliceMembers: string[];
      if (sortMode === 'newest') {
        sliceMembers = (
          (await redis.zrange<string[]>('specs:index', offset, offset + limit - 1)) ?? []
        ).map((m) => String(m));
      } else if (
        indexOrderMemo &&
        Date.now() - indexOrderMemo.at < CATALOG_MEMO_TTL_MS &&
        indexOrderMemo.zcard === totalInRedis
      ) {
        sliceMembers = indexOrderMemo.members.slice(offset, offset + limit);
      } else {
        const allMembers = (
          (await redis.zrange<string[]>('specs:index', 0, -1)) ?? []
        ).map((m) => String(m));
        const orderedMembers =
          sortMode === 'az'
            ? [...allMembers].sort((a, b) => indexMemberName(a).localeCompare(indexMemberName(b)))
            : [...allMembers].sort((a, b) =>
                compareByPopularity(
                  { name: indexMemberName(a), devId: indexMemberDevId(a) },
                  { name: indexMemberName(b), devId: indexMemberDevId(b) },
                ),
              );
        if (sortMode === 'popular') {
          indexOrderMemo = { at: Date.now(), zcard: allMembers.length, members: orderedMembers };
        }
        sliceMembers = orderedMembers.slice(offset, offset + limit);
      }
      devices = await loadPayloads(
        redis,
        sliceMembers.map((m) => `specs:url:${indexMemberDevId(m)}`),
        sliceMembers,
      );
    } else if (redis && useSpecsIndex) {
      const allMembers = (
        (await redis.zrange<string[]>('specs:index', 0, -1)) ?? []
      ).map((m) => String(m));
      const indexKnownDevIds = new Set(allMembers.map((m) => indexMemberDevId(m)));
      const qMatchedMembers = allMembers.filter((m) =>
        matchesQueryByName(indexMemberName(m)),
      );
      const filteredMembers = qMatchedMembers.filter((m) =>
        matchesBrandByName(indexMemberName(m)),
      );
      if (!activeQuery && sortMode !== 'az') {
        filteredMembers.sort((a, b) =>
          compareByPopularity(
            { name: indexMemberName(a), devId: indexMemberDevId(a) },
            { name: indexMemberName(b), devId: indexMemberDevId(b) },
          ),
        );
      }
      if (activeQuery && qMatchedMembers.length === 0) {
        // Probe the alias map first: a mapped cached payload counts as the
        // enriched result and avoids the /api/specs fetch entirely.
        let probedList: SpecPayload[] = [];
        try {
          const mappedUrl: unknown = await redis.get(`url_map:${cleanQ}`);
          if (typeof mappedUrl === 'string' && mappedUrl) {
            let mappedIsGsmarena = false;
            try {
              const parsedMapped = new URL(mappedUrl);
              mappedIsGsmarena =
                parsedMapped.hostname === 'gsmarena.com' ||
                parsedMapped.hostname.endsWith('.gsmarena.com');
            } catch {
              mappedIsGsmarena = false;
            }
            const probedDevId = mappedIsGsmarena ? getDeviceId(mappedUrl) : null;
            if (probedDevId) {
              const loaded = await loadPayloads(redis, [`specs:url:${probedDevId}`]);
              if (
                loaded.length > 0 &&
                (payloadContradictsCodeQuery(activeQuery, loaded[0]) ||
                  brandContradictsQuery(activeQuery, loaded[0].matched_device))
              ) {
                // Poisoned alias binding: heal it here and let the
                // guarded /api/specs path re-resolve the query.
                await redis.del(`url_map:${cleanQ}`).catch(() => {});
              } else if (loaded.length > 0 && matchesBrand(loaded[0])) {
                probedList = [loaded[0]];
              }
            }
          }
        } catch {
          probedList = [];
        }
        if (probedList.length > 0) {
          autoEnriched = true;
          total = probedList.length;
          devices = probedList.slice(offset, offset + limit);
        } else {
          // Mirrors the SCAN q-miss path: the fetched spec replaces the
          // empty filtered list, then offset/limit slicing applies.
          const autoList = await autoEnrichFiltered(indexKnownDevIds);
          total = autoList.length;
          devices = autoList.slice(offset, offset + limit);
        }
      } else {
        total = filteredMembers.length;
        const sliceMembers = filteredMembers.slice(offset, offset + limit);
        devices = await loadPayloads(
          redis,
          sliceMembers.map((m) => `specs:url:${indexMemberDevId(m)}`),
          sliceMembers,
        );
      }
    } else if (redis && sortedKeys.length > 0 && !isFiltered) {
      total = totalInRedis;
      const allPayloads = await loadPayloads(redis, sortedKeys);
      devices =
        sortMode === 'popular'
          ? [...allPayloads]
              .sort((a, b) =>
                compareByPopularity(
                  { name: a.matched_device ?? '', devId: getDeviceId(a.source_url ?? null) },
                  { name: b.matched_device ?? '', devId: getDeviceId(b.source_url ?? null) },
                ),
              )
              .slice(offset, offset + limit)
          : orderPayloadsByCatalog(allPayloads, await getCatalogOrderMap(redis)).slice(
              offset,
              offset + limit,
            );
    } else if (redis && sortedKeys.length > 0) {
      const allDevices = await loadPayloads(redis, sortedKeys);
      const queryMatched = allDevices.filter(matchesQuery);
      let filtered = queryMatched.filter(matchesBrand);
      if (activeQuery && queryMatched.length === 0) {
        filtered = await autoEnrichFiltered(scanKnownDevIds);
      }
      filtered.sort(compareDevices);
      total = filtered.length;
      devices = filtered.slice(offset, offset + limit);
    } else if (activeQuery) {
      const filtered = await autoEnrichFiltered(scanKnownDevIds);
      total = filtered.length;
      devices = filtered.slice(offset, offset + limit);
    } else if (!searchedModel) {
      // Seed fallback: fetch in bounded parallel batches so cold misses stay inside the function timeout.
      const seedDevices: SpecPayload[] = [];
      for (let i = 0; i < DEFAULT_SEED_MODELS.length; i += 3) {
        const batch = DEFAULT_SEED_MODELS.slice(i, i + 3);
        const settled = await Promise.allSettled(
          batch.map((model) => fetchSpecByModel(model, ip, redis)),
        );
        for (const r of settled) {
          if (r.status === 'fulfilled' && r.value) seedDevices.push(r.value);
        }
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

    const catalogIndex = hasIndexLimit
      ? await resolveCatalogIndex({
          redis,
          brandFilter,
          activeQuery,
          normalizedQuery: normalizedQ,
          indexOffset,
          indexLimit,
        }).catch(() => null)
      : null;

    const responseBody = {
      totalInRedis,
      count: devices.length,
      total,
      offset,
      limit,
      query: searchedModel || '',
      autoEnriched,
      attribution: 'Specifications indexed from GSMArena via Toolz cache.',
      devices,
      ...(catalogIndex
        ? { indexTotal: catalogIndex.indexTotal, indexDevices: catalogIndex.indexDevices }
        : {}),
    };
    if (hasIndexLimit || autoEnriched) {
      return sendJson(res, 200, responseBody, 'no-store');
    }
    return sendJsonWithEtag(
      req,
      res,
      200,
      responseBody,
      'public, max-age=30, s-maxage=120, stale-while-revalidate=300',
    );
  } catch {
    return sendError(res, 500, 'Catalog loading error');
  }
}
