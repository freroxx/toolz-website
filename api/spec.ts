import type { VercelRequest, VercelResponse } from '@vercel/node';
import { Redis } from '@upstash/redis';
import { applyPublicCors, clientIp, methodGuard, sendError, sendJson } from './_lib/http.js';
import { rateLimited } from './_lib/ratelimit.js';
import { sanitizeDeviceToken } from './_lib/validate.js';
import {
  brandContradictsQuery,
  buildCatalogDeviceUrl,
  getDeviceId,
  getRawCatalog,
  parseCatalogDevices,
  isCodeLikeQuery,
  payloadContradictsCodeQuery,
  type CatalogDevice,
} from './_lib/gsmarena.js';
import { backfillIndex } from './_lib/seed-specs.js';
import { hasInternalAuthSecret, signInternalSpecCall } from './_lib/internal-auth.js';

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
function brandMatchesFilter(brand: string, filter: string): boolean {
  const normalizedBrand = String(brand ?? '').trim().toLowerCase();
  const normalizedFilter = String(filter ?? '').trim().toLowerCase();
  if (normalizedFilter === 'xiaomi') {
    return (
      normalizedBrand === 'xiaomi' || normalizedBrand === 'redmi' || normalizedBrand === 'poco'
    );
  }
  return normalizedBrand === normalizedFilter;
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

function unwrapExistsResult(result: unknown): number {
  let val: unknown = (result as { result?: unknown } | null)?.result ?? result;
  if (Array.isArray(val)) val = val[val.length - 1];
  return Number(val) || 0;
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

  // Codename searches (SM-S928B, device codes) resolve through the device
  // dictionary synced by sync-devices, mirroring specs discovery variants.
  const translatedNames: string[] = [];
  if (args.redis && args.activeQuery) {
    const rawLower = args.activeQuery.toLowerCase();
    const variants = new Set([
      rawLower,
      rawLower.replace(/^(samsung|google|xiaomi|poco|redmi|oneplus|oppo|realme|motorola|apple)\s+/, ''),
      rawLower.split('/')[0],
      rawLower.replace(/^(sm-|gt-|sch-|sgh-|sph-)/, ''),
    ]);
    const dictKeys = [...variants].filter(Boolean).map((v) => `device:${v}`);
    if (dictKeys.length > 0) {
      try {
        const vals = (await args.redis.mget(...dictKeys)) as unknown[];
        for (const v of vals ?? []) {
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
    for (let start = 0; start < slice.length; start += MAX_LIMIT) {
      const chunk = slice.slice(start, start + MAX_LIMIT);
      try {
        const pipe = redis.pipeline();
        for (const entry of chunk) pipe.exists(`specs:url:${String(entry.devId)}`);
        const rawResults = (await pipe.exec()) as unknown[];
        rawResults.forEach((r, idx) => {
          enrichedFlags[start + idx] = unwrapExistsResult(r) > 0;
        });
      } catch {
        // Enriched flags stay false for this chunk on pipeline failure.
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

/**
 * Fetch one spec from /api/specs on this deployment.
 * Never build the internal URL from Host/x-forwarded-proto headers: both
 * are attacker-controlled and would turn this into an SSRF to an arbitrary
 * host. VERCEL_URL is set by Vercel per deployment.
 */
let internalFetchWarned = false;

async function fetchSpecByModel(model: string, callerIp: string): Promise<SpecPayload | null> {
  const selfDeployment = Boolean(
    process.env.VERCEL_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL,
  );
  const internalBase = `https://${process.env.VERCEL_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL || 'toolz-app.vercel.app'}`;
  try {
    // Sign the end-user IP so /api/specs rate-limits this scrape against
    // that user, not one bucket shared by every internal caller. Only
    // sign toward this deployment: the hard-coded production fallback
    // would reject signatures from any other secret and silently degrade
    // to the shared bucket, so it stays unsigned (and warned once).
    const headers = selfDeployment ? signInternalSpecCall(callerIp, model) : {};
    if (!selfDeployment && !internalFetchWarned) {
      internalFetchWarned = true;
      console.warn('[spec] internal spec fetch: no deployment URL env, calling production unsigned');
    } else if (selfDeployment && !hasInternalAuthSecret() && !internalFetchWarned) {
      internalFetchWarned = true;
      console.warn('[spec] internal spec fetch: INTERNAL_AUTH_SECRET unset/weak, calls unsigned');
    }
    const fetchResp = await fetch(`${internalBase}/api/specs?model=${encodeURIComponent(model)}`, {
      headers,
      signal: AbortSignal.timeout(10_000),
    });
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

  let devices: SpecPayload[] = [];
  let total = 0;
  let totalInRedis = 0;
  let autoEnriched = false;

  try {
    let zcard = 0;
    let hasIndexMarker = false;
    if (redis) {
      try {
        const marker: unknown = await redis.get('specs:index:complete');
        hasIndexMarker =
          marker !== null && marker !== undefined && String(marker) !== '';
      } catch {
        hasIndexMarker = false;
      }
      if (hasIndexMarker) {
        zcard = await redis.zcard('specs:index').catch(() => 0);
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
      const newSpec = await fetchSpecByModel(activeQuery, ip);
      if (!newSpec) return [];
      autoEnriched = true;
      const deviceId = getDeviceId(newSpec.source_url || null);
      const alreadyIndexed =
        deviceId !== null && knownDevIds.has(String(deviceId));
      if (!alreadyIndexed) totalInRedis += 1;
      return matchesBrand(newSpec) ? [newSpec] : [];
    };

    if (redis && useSpecsIndex && !isFiltered) {
      // Unfiltered: order by catalog position when the catalog is available,
      // else keep the ZSET lex slice. Only the slice payloads are loaded.
      // Frontend dedupes rows, so only ordering changes on this path.
      total = totalInRedis;
      const catalogOrder = await getCatalogOrderMap(redis);
      let sliceMembers: string[];
      if (catalogOrder.size > 0) {
        const allMembers = (
          (await redis.zrange<string[]>('specs:index', 0, -1)) ?? []
        ).map((m) => String(m));
        const orderedMembers = [...allMembers].sort((a, b) =>
          compareDevIdsByCatalog(indexMemberDevId(a), indexMemberDevId(b), catalogOrder),
        );
        sliceMembers = orderedMembers.slice(offset, offset + limit);
      } else {
        sliceMembers = (
          (await redis.zrange<string[]>('specs:index', offset, offset + limit - 1)) ?? []
        ).map((m) => String(m));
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
      // No q/brand filter: load every valid payload (batched mget), order by
      // catalog position with unknowns last by devId, then slice. This loads
      // all payloads per origin hit; the s-maxage edge cache absorbs repeats.
      // Total semantics stay as before: raw key count.
      total = totalInRedis;
      const allPayloads = await loadPayloads(redis, sortedKeys);
      const catalogOrder = await getCatalogOrderMap(redis);
      devices = orderPayloadsByCatalog(allPayloads, catalogOrder).slice(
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
      // Seed fallback: Redis entirely empty (or absent) and no query.
      const seedDevices: SpecPayload[] = [];
      for (const model of DEFAULT_SEED_MODELS) {
        const seedSpec = await fetchSpecByModel(model, ip);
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
        ...(catalogIndex
          ? { indexTotal: catalogIndex.indexTotal, indexDevices: catalogIndex.indexDevices }
          : {}),
      },
      hasIndexLimit || autoEnriched
        ? 'no-store'
        : 'public, max-age=30, s-maxage=120, stale-while-revalidate=300',
    );
  } catch {
    return sendError(res, 500, 'Catalog loading error');
  }
}
