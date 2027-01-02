import type { Redis } from '@upstash/redis';
import * as cheerio from 'cheerio';
import { createHash, randomUUID } from 'node:crypto';
import {
  BRAND_STRIP_RE,
  brandContradictsQuery,
  extractLeadingBrand,
} from './brands.js';
import {
  CODENAME_PREFIX,
  DEVMAP_PREFIX,
  DICT_SCHEMA_VERSION,
  SPECS_ENRICHED_SET,
  TELEMETRY_MISSES_KEY,
  computeIndexScore,
  extractSpecMeta,
  isPayloadStale,
  mergeIdentityCandidates,
  normalizeIdentityKey,
  parseIdentityCandidates,
  type IdentityCandidate,
  type SpecMeta,
} from './device-identity.js';
import { rateLimited } from './ratelimit.js';
import {
  mgetChunked,
  releaseTokenLock,
  scanKeys,
  ttlWithJitter,
} from './redis-utils.js';
import {
  classifyScraperError,
  eligibleKeyDefs,
  getScraperPool,
  isScraperDailyBudgetExhausted,
  recordKeyFailure,
  recordKeySuccess,
  recordScraperCredits,
  sanitizeErrorSnippet,
  type ScraperKeyDef,
} from './scraper-keys.js';

export { brandContradictsQuery, extractLeadingBrand, releaseTokenLock, scanKeys };

export interface SpecPayload {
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

export interface CatalogDevice {
  devId: string;
  brand: string;
  model: string;
  fullName: string;
  searchable: string;
  img: string;
  altName: string;
  slug?: string;
}

export interface QuicksearchMatch {
  matchedUrl: string;
  matchedName: string;
  image: string;
}

export interface ExtractionResult {
  name: string;
  img: string;
  specifications: Record<string, Record<string, string>> | null;
  dataSpecs?: Record<string, string>;
  blocked?: boolean;
}

export interface Suggestion {
  name: string;
  model: string;
  source_url: string;
  image: string;
}

export type LookupOutcome =
  | { kind: 'hit'; payload: SpecPayload }
  | { kind: 'miss'; query: string; suggestions: Suggestion[] }
  | { kind: 'extract_failed'; source_url: string }
  | { kind: 'rate_limited' };

export type SpecsPayloadAlias = SpecPayload;

const TOTAL_BUDGET_MS = 20_000;
const MAX_FETCH_BYTES = 5 * 1024 * 1024;
export const URL_MAP_TTL_SEC: number = 30 * 86400;
const CATALOG_TTL_SEC = 604800;
const QUICKSEARCH_DISCOVERY_TTL_SEC = 86400;
const QMISS_TTL_SEC = 20 * 60;
const CODEMISS_TTL_SEC = 10 * 60;
const DEFAULT_QUICKSEARCH_URL = 'https://www.gsmarena.com/quicksearch-83281.jpg';
const REDIS_QUICKSEARCH_URL_KEY = 'gsm:quicksearch_url';
const REDIS_QUICKSEARCH_DISCOVERED_AT_KEY = 'gsm:quicksearch_url:checked_at';

function payloadContradictsQuery(query: string, payload: SpecPayload): boolean {
  return (
    payloadContradictsCodeQuery(query, payload) ||
    brandContradictsQuery(query, payload.matched_device)
  );
}

const BUILTIN_MODEL_MAP: Record<string, string> = {
  'S948': 'Samsung Galaxy S26 Ultra', 'S947': 'Samsung Galaxy S26+', 'S942': 'Samsung Galaxy S26',
  'S938': 'Samsung Galaxy S25 Ultra', 'S936': 'Samsung Galaxy S25+', 'S931': 'Samsung Galaxy S25',
  'S928': 'Samsung Galaxy S24 Ultra', 'S926': 'Samsung Galaxy S24+', 'S921': 'Samsung Galaxy S24',
  'S918': 'Samsung Galaxy S23 Ultra', 'S916': 'Samsung Galaxy S23+', 'S911': 'Samsung Galaxy S23',
  'S908': 'Samsung Galaxy S22 Ultra', 'S906': 'Samsung Galaxy S22+', 'S901': 'Samsung Galaxy S22',
  'S721': 'Samsung Galaxy S24 FE', 'S711': 'Samsung Galaxy S23 FE',
  'G998': 'Samsung Galaxy S21 Ultra', 'G996': 'Samsung Galaxy S21+', 'G991': 'Samsung Galaxy S21',
  'G780': 'Samsung Galaxy S20 FE', 'G781': 'Samsung Galaxy S20 FE 5G',
  'G988': 'Samsung Galaxy S20 Ultra', 'G986': 'Samsung Galaxy S20+', 'G981': 'Samsung Galaxy S20',
  'G975': 'Samsung Galaxy S10+', 'G973': 'Samsung Galaxy S10', 'G970': 'Samsung Galaxy S10e',

  'A556': 'Samsung Galaxy A55', 'A546': 'Samsung Galaxy A54', 'A536': 'Samsung Galaxy A53', 'A526': 'Samsung Galaxy A52 5G', 'A515': 'Samsung Galaxy A51',
  'A366': 'Samsung Galaxy A36', 'A356': 'Samsung Galaxy A35', 'A346': 'Samsung Galaxy A34', 'A336': 'Samsung Galaxy A33 5G', 'A325': 'Samsung Galaxy A32',
  'A256': 'Samsung Galaxy A25', 'A245': 'Samsung Galaxy A24', 'A236': 'Samsung Galaxy A23 5G',
  'A156': 'Samsung Galaxy A15 5G', 'A155': 'Samsung Galaxy A15', 'A146': 'Samsung Galaxy A14 5G', 'A145': 'Samsung Galaxy A14',
  'A065': 'Samsung Galaxy A06', 'A057': 'Samsung Galaxy A05s', 'A055': 'Samsung Galaxy A05', 'A047': 'Samsung Galaxy A04s',

  'F956': 'Samsung Galaxy Z Fold6', 'F946': 'Samsung Galaxy Z Fold5', 'F936': 'Samsung Galaxy Z Fold4', 'F926': 'Samsung Galaxy Z Fold3',
  'F741': 'Samsung Galaxy Z Flip6', 'F731': 'Samsung Galaxy Z Flip5', 'F721': 'Samsung Galaxy Z Flip4', 'F711': 'Samsung Galaxy Z Flip3',

  'HUSKY': 'Google Pixel 8 Pro', 'SHIBA': 'Google Pixel 8', 'AKITA': 'Google Pixel 8a',
  'CHEETAH': 'Google Pixel 7 Pro', 'PANTHER': 'Google Pixel 7', 'BLUEJAY': 'Google Pixel 6a',
  'ORIOLE': 'Google Pixel 6', 'RAVEN': 'Google Pixel 6 Pro',
  'CAIMAN': 'Google Pixel 9 Pro', 'KOMODO': 'Google Pixel 9 Pro XL', 'TOKAY': 'Google Pixel 9',

  '2201116SG': 'Xiaomi Redmi Note 11 Pro 5G', '2201116PG': 'Xiaomi Poco X4 Pro 5G',
  '2312DRA50G': 'Redmi Note 13 Pro+', '2312DRA50C': 'Redmi Note 13 Pro+',
  '2407FPN8EG': 'Xiaomi 14T Pro', '2311DRK48G': 'Xiaomi Poco X6 Pro',
  '23127PN0CG': 'Xiaomi 14', '24031PN0DC': 'Xiaomi 14 Ultra',

  'CPH2581': 'OnePlus 12', 'CPH2609': 'OnePlus Nord 4', 'CPH2449': 'OnePlus 11', 'CPH2413': 'OnePlus 11R',
  'CPH2573': 'OnePlus 12R', 'CPH2493': 'OnePlus Nord 3', 'CPH2401': 'OnePlus 10T',
};

function samsungMarketName(letter: string, num: string): string | null {
  if (letter === 'S' && num.length === 3) {
    const exact = BUILTIN_MODEL_MAP[`S${num}`];
    if (exact) return exact;
    const genDigit = num[1];
    const variantDigit = num[2];
    const genMap: Record<string, string> = { '2': '24', '1': '23', '0': '22' };
    const gen = genMap[genDigit];
    if (gen) {
      if (variantDigit === '8') return `Samsung Galaxy S${gen} Ultra`;
      if (variantDigit === '6') return `Samsung Galaxy S${gen}+`;
      if (variantDigit === '1') return `Samsung Galaxy S${gen}`;
    }
  }

  if (letter === 'A' && num.length === 3) {
    const modelNum = num.substring(0, 2);
    return `Samsung Galaxy A${modelNum}`;
  }

  if (letter === 'F' && num.length === 3) {
    if (num[0] === '9') {
      const foldGen = ({ '5': '6', '4': '5', '3': '4', '2': '3' } as Record<string, string>)[num[1]];
      if (foldGen) return `Samsung Galaxy Z Fold${foldGen}`;
    } else if (num[0] === '7') {
      const flipGen = ({ '4': '6', '3': '5', '2': '4', '1': '3' } as Record<string, string>)[num[1]];
      if (flipGen) return `Samsung Galaxy Z Flip${flipGen}`;
    }
  }

  if (['M', 'E', 'Z'].includes(letter) && num.length === 3) {
    const modelNum = num.substring(0, 2);
    return `Samsung Galaxy ${letter}${modelNum}`;
  }

  return null;
}

export function parseSamsungDynamic(rawInput: string): string | null {
  const upper = rawInput.trim().toUpperCase();
  const prefix = '(?:SM-|GT-|SCH-|SGH-|SPH-|SCV|SC-|SCG|SHV-|SHW-)';
  const explicit = upper.match(new RegExp(`${prefix}([ASFGMEZT])(\\d{2,3})[0-9A-Z]*`));
  const match = explicit || upper.match(new RegExp(`^${prefix}?([ASFGMEZT])(\\d{2,3})[0-9A-Z]*`));
  if (!match) return null;
  return samsungMarketName(match[1], match[2]);
}

const USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:126.0) Gecko/20100101 Firefox/126.0',
];
const randomUA = () => USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];

export function isTurnstile(html: string): boolean {
  if (!html || typeof html !== 'string') return false;
  const t = html.trim();
  if (t.startsWith('{') || t.startsWith('[')) return false;
  const lo = html.toLowerCase();
  return (
    lo.includes('cf-turnstile') ||
    lo.includes('turnstile-verify') ||
    lo.includes('challenge-form') ||
    lo.includes('verify you are human') ||
    lo.includes('one quick check before you continue')
  );
}

export type FetchResult = {
  text: string | null;
  status: number | null;
  turnstile?: boolean;
  // Short slice of an error body (proxy failures only), used to classify
  // why a ScraperAPI key failed. Never contains the key value.
  errorSnippet?: string | null;
};

export async function readCappedText(resp: Response, maxBytes = MAX_FETCH_BYTES): Promise<string | null> {
  const len = Number(resp.headers?.get?.('content-length') || '');
  if (Number.isFinite(len) && len > maxBytes) {
    try { await resp.body?.cancel(); } catch { /* body may already be disturbed */ }
    return null;
  }
  if (!resp.body || typeof resp.body.getReader !== 'function') return null;
  const reader = resp.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  } finally {
    try { reader.releaseLock(); } catch { /* lock may be released on cancel */ }
  }
  const buf = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { buf.set(c, off); off += c.byteLength; }
  return new TextDecoder('utf-8').decode(buf);
}

export async function fetchHtml(
  targetUrl: string,
  signal?: AbortSignal | null,
  options?: {
    render?: boolean;
    timeoutMs?: number;
    forceProxy?: boolean;
    directOnly?: boolean;
    redis?: Redis | null;
  }
): Promise<FetchResult> {
  const { render = false, timeoutMs = render ? 12_000 : 6_000, forceProxy = false, directOnly = false } = options ?? {};
  const redis = options?.redis ?? null;

  let lastStatus: number | null = null;
  let sawTurnstile = false;

  const doFetch = async (url: string, isProxy: boolean): Promise<FetchResult> => {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);

    let combinedSignal: AbortSignal = ac.signal;
    if (signal) {
      try {
        const anySignal = (AbortSignal as { any?: (signals: AbortSignal[]) => AbortSignal }).any;
        if (typeof anySignal === 'function') {
          combinedSignal = anySignal([ac.signal, signal]);
        } else {
          signal.addEventListener('abort', () => ac.abort(), { once: true });
        }
      } catch { /* use ac.signal */ }
    }

    try {
      const headers: Record<string, string> = {};
      if (!isProxy) {
        headers['User-Agent'] = randomUA();
        headers['Accept-Language'] = 'en-US,en;q=0.9';
        headers['Referer'] = 'https://www.gsmarena.com/';
        headers['Accept'] = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';
      }

      const resp = await fetch(url, { headers, signal: combinedSignal });
      if (typeof resp.status === 'number') lastStatus = resp.status;
      if (resp.url) {
        try {
          const finalUrl = new URL(resp.url);
          const isGsmarenaHost =
            finalUrl.hostname === 'gsmarena.com' || finalUrl.hostname.endsWith('.gsmarena.com');
          const isProxyApiHost = isProxy && finalUrl.hostname === 'api.scraperapi.com';
          if (!isGsmarenaHost && !isProxyApiHost) {
            try { await resp.body?.cancel(); } catch { /* body may already be disturbed */ }
            sawTurnstile = true;
            return { text: null, status: resp.status, turnstile: true };
          }
        } catch { /* unparseable final url: keep prior tolerant behavior */ }
      }
      const text = await readCappedText(resp);
      if (text === null) return { text: null, status: resp.status };

      if (!resp.ok) {
        return { text: null, status: resp.status, errorSnippet: text.slice(0, 500) };
      }
      if (isTurnstile(text)) {
        sawTurnstile = true;
        return { text, status: resp.status, turnstile: true };
      }
      return { text, status: resp.status };
    } catch {
      return { text: null, status: null };
    } finally {
      clearTimeout(timer);
    }
  };

  if (!forceProxy) {
    const direct = await doFetch(targetUrl, false);
    if (directOnly) return direct;
    if (direct.text && !direct.turnstile) return direct;
  } else if (directOnly) {
    return { text: null, status: null };
  }

  // Key pool: every SCRAPER_API_KEY* env secret is a candidate, but keys
  // parked in Redis cooldown (out of credits, invalid, rate-limited) are
  // skipped entirely instead of burning a timeout on each request. Each
  // attempt's outcome is recorded back so the pool learns (see
  // scraper-keys.ts). Without Redis the pool still remembers within this
  // warm instance.
  const pool = await getScraperPool(redis);
  // One outcome per key per fetch, but a differing render-retry verdict
  // overrides the plain attempt's: a 200 turnstile page proves the key
  // works, yet a render-mode credit failure right after must still park it.
  const recordedCategory = new Map<string, 'ok' | 'fail'>();
  const recordTransport = async (def: ScraperKeyDef, res: FetchResult): Promise<void> => {
    // Caller aborted: the failure is ours, not the key's. Recording it
    // would park healthy keys on transient strikes.
    if (signal?.aborted) return;
    const category =
      res.status !== null && res.status >= 200 && res.status < 300 ? 'ok' : 'fail';
    if (recordedCategory.get(def.fingerprint) === category) return;
    recordedCategory.set(def.fingerprint, category);
    const now = Date.now();
    const state = pool.states.get(def.fingerprint);
    if (res.status !== null && res.status >= 200 && res.status < 300) {
      // ScraperAPI accepted the key (even if GSMArena then served a
      // challenge page): the key itself is healthy.
      await recordKeySuccess(redis, def, state, now);
    } else {
      await recordKeyFailure(
        redis,
        def,
        state,
        classifyScraperError(res.status, res.errorSnippet),
        res.status,
        sanitizeErrorSnippet(res.errorSnippet, def.value) || null,
        now,
      );
    }
  };

  if (await isScraperDailyBudgetExhausted(redis)) {
    return sawTurnstile
      ? { text: null, status: lastStatus, turnstile: true }
      : { text: null, status: lastStatus };
  }

  for (const def of eligibleKeyDefs(pool, Date.now())) {
    if (signal?.aborted) break;
    const pUrl = new URL('https://api.scraperapi.com/');
    pUrl.searchParams.set('api_key', def.value);
    pUrl.searchParams.set('url', targetUrl);
    if (render) {
      pUrl.searchParams.set('render', 'true');
      pUrl.searchParams.set('premium', 'true');
    }
    const proxyRes = await doFetch(pUrl.toString(), true);
    await recordScraperCredits(redis, render ? 25 : 1);
    await recordTransport(def, proxyRes);
    if (proxyRes.text && !proxyRes.turnstile) return proxyRes;
    if (proxyRes.turnstile) sawTurnstile = true;

    if (proxyRes.turnstile && !render) {
      // Escalate premium without render first (10 credits), then render+premium (25 credits) only if still blocked.
      const premUrl = new URL('https://api.scraperapi.com/');
      premUrl.searchParams.set('api_key', def.value);
      premUrl.searchParams.set('url', targetUrl);
      premUrl.searchParams.set('premium', 'true');
      const premRes = await doFetch(premUrl.toString(), true);
      await recordScraperCredits(redis, 10);
      await recordTransport(def, premRes);
      if (premRes.text && !premRes.turnstile) return premRes;
      if (premRes.turnstile) sawTurnstile = true;

      if (premRes.turnstile && !signal?.aborted) {
        premUrl.searchParams.set('render', 'true');
        const renderRes = await doFetch(premUrl.toString(), true);
        await recordScraperCredits(redis, 25);
        await recordTransport(def, renderRes);
        if (renderRes.text && !renderRes.turnstile) return renderRes;
        if (renderRes.turnstile) sawTurnstile = true;
      }
    }
  }

  return sawTurnstile
    ? { text: null, status: lastStatus, turnstile: true }
    : { text: null, status: lastStatus };
}

function isValidCatalogShape(data: unknown): boolean {
  if (!Array.isArray(data)) return false;
  const pairDevices = data.length >= 2 && Array.isArray(data[1]) ? data[1].length : 0;
  return pairDevices > 1000 || data.length > 1000;
}

let catalogInFlight: Promise<unknown> | null = null;

export function extractQuicksearchUrlFromHtml(html: string): string | null {
  const match = html.match(/quicksearch-(\d+)\.jpg/i);
  if (!match) return null;
  return `https://www.gsmarena.com/quicksearch-${match[1]}.jpg`;
}

export async function discoverLatestQuicksearchUrl(
  redis: Redis | null,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  if (redis) {
    try {
      const checkedAt = Number(await redis.get(REDIS_QUICKSEARCH_DISCOVERED_AT_KEY));
      if (Number.isFinite(checkedAt) && Date.now() - checkedAt < QUICKSEARCH_DISCOVERY_TTL_SEC * 1000) {
        const saved = await redis.get<string>(REDIS_QUICKSEARCH_URL_KEY);
        if (saved && /^https:\/\/www\.gsmarena\.com\/quicksearch-\d+\.jpg$/i.test(saved)) {
          return saved;
        }
      }
    } catch { /* proceed to discovery */ }
  }
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 6_000);
  try {
    const resp = await fetchImpl('https://www.gsmarena.com/', {
      headers: { 'User-Agent': randomUA(), Accept: 'text/html' },
      signal: ac.signal,
    });
    if (!resp.ok) return null;
    const html = await readCappedText(resp, 1024 * 1024);
    const found = html ? extractQuicksearchUrlFromHtml(html) : null;
    if (found && redis) {
      await redis.set(REDIS_QUICKSEARCH_URL_KEY, found).catch(() => {});
      await redis
        .set(REDIS_QUICKSEARCH_DISCOVERED_AT_KEY, String(Date.now()), {
          ex: ttlWithJitter(QUICKSEARCH_DISCOVERY_TTL_SEC),
        })
        .catch(() => {});
    }
    return found;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function getRawCatalog(redis: Redis | null, opts?: { forceRefresh?: boolean }): Promise<any | null> {
  let indexUrl = DEFAULT_QUICKSEARCH_URL;
  if (redis) {
    try {
      const customUrl = await redis.get<string>(REDIS_QUICKSEARCH_URL_KEY);
      if (customUrl) {
        try {
          const u = new URL(customUrl);
          if (
            u.protocol === 'https:' &&
            (u.hostname === 'gsmarena.com' || u.hostname.endsWith('.gsmarena.com')) &&
            u.pathname.includes('quicksearch')
          ) {
            indexUrl = customUrl;
          }
        } catch { /* keep default */ }
      }
    } catch { /* keep default */ }
  }

  if (opts?.forceRefresh) {
    const discovered = await discoverLatestQuicksearchUrl(redis).catch(() => null);
    if (discovered) indexUrl = discovered;
  }

  const cacheKey = `cache:gsm_quicksearch_catalog:${createHash('sha256').update(indexUrl).digest('hex').slice(0, 12)}`;

  if (redis && !opts?.forceRefresh) {
    try {
      const cached = await redis.get<string>(cacheKey);
      if (cached) {
        let parsed: unknown = null;
        try {
          parsed = typeof cached === 'string' ? JSON.parse(cached) : cached;
        } catch {
          parsed = null;
        }
        if (isValidCatalogShape(parsed)) return parsed;
      }
    } catch { /* fall through to fetch */ }
  }

  const fetchCatalog = async (): Promise<unknown> => {
    console.info(`[Quicksearch] Fetching catalog index from ${indexUrl}`);
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 8_000);
    try {
      const resp = await fetch(indexUrl, {
        headers: { 'User-Agent': randomUA() },
        signal: ac.signal,
      });
      if (!resp.ok) return null;

      try {
        const finalUrl = new URL(resp.url || '');
        if (finalUrl.hostname !== 'gsmarena.com' && !finalUrl.hostname.endsWith('.gsmarena.com')) {
          return null;
        }
      } catch {
        return null;
      }

      const raw = await readCappedText(resp);
      if (raw === null) return null;
      const data = JSON.parse(raw);
      if (redis && isValidCatalogShape(data)) {
        await redis
          .set(cacheKey, JSON.stringify(data), { ex: ttlWithJitter(CATALOG_TTL_SEC) })
          .catch(() => {});
      }
      return data;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  if (opts?.forceRefresh) return fetchCatalog();
  if (catalogInFlight) return catalogInFlight;
  const inFlight = fetchCatalog();
  catalogInFlight = inFlight;
  try {
    return await inFlight;
  } finally {
    if (catalogInFlight === inFlight) catalogInFlight = null;
  }
}

function fieldString(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function parseCatalogDevices(rawCatalog: any): CatalogDevice[] {
  if (!rawCatalog) return [];

  let brands: Record<string, unknown> = {};
  let rawDevices: unknown[] = [];

  if (Array.isArray(rawCatalog) && rawCatalog.length >= 2) {
    const rawBrands = rawCatalog[0];
    brands = rawBrands && typeof rawBrands === 'object' && !Array.isArray(rawBrands)
      ? (rawBrands as Record<string, unknown>)
      : {};
    rawDevices = Array.isArray(rawCatalog[1]) ? rawCatalog[1] : [];
  } else if (Array.isArray(rawCatalog)) {
    rawDevices = rawCatalog;
  }

  const catalog: CatalogDevice[] = [];

  for (const dev of rawDevices) {
    if (!Array.isArray(dev) || dev.length < 4) continue;
    const [brandId, devId, modelName, keywords = '', imgFile = '', altName = '', slug = ''] = dev;

    const devIdStr = fieldString(devId);
    const cleanModel = fieldString(modelName).trim();
    if (!devIdStr || !cleanModel) continue;

    const brandName = fieldString(brands[fieldString(brandId)]);
    const fullName = brandName ? `${brandName} ${cleanModel}`.trim() : cleanModel;
    const keywordsStr = fieldString(keywords);
    const imgStr = fieldString(imgFile);
    const altStr = fieldString(altName);
    const slugStr = fieldString(slug);
    // Keep image filename out of searchable text so compact queries never match "jpg" or "-new".
    const searchable = `${fullName} ${keywordsStr} ${altStr}`.toLowerCase();

    catalog.push({
      devId: devIdStr,
      brand: brandName,
      model: cleanModel,
      fullName,
      searchable,
      img: imgStr,
      altName: altStr,
      ...(slugStr ? { slug: slugStr } : {}),
    });
  }

  return catalog;
}

const STOP_WORDS = new Set(['5g', '4g', 'lte', 'sm', 'gt', 'sch', 'sgh', 'sph']);

export function tokenizeQuery(q: string): string[] {
  return q
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/)
    .filter((t) => (t.length >= 2 || /\d/.test(t)) && !STOP_WORDS.has(t));
}

export function buildCatalogDeviceUrl(entry: CatalogDevice): { url: string; image: string } {
  const canonicalSlug = entry.slug
    ? entry.slug.replace(/^\/+/, '').replace(/\.php$/i, '')
    : '';
  const imgSlug = entry.img.replace('.jpg', '').replace(/-thumb2|-new$/i, '');
  const slugPart = canonicalSlug || `${imgSlug}-${entry.devId}`;
  return {
    url: `https://www.gsmarena.com/${slugPart}.php`,
    image: entry.img ? `https://fdn2.gsmarena.com/vv/bigpic/${entry.img}` : '',
  };
}

function toQuicksearchMatch(dev: CatalogDevice): QuicksearchMatch {
  const built = buildCatalogDeviceUrl(dev);
  return {
    matchedUrl: built.url,
    matchedName: dev.fullName,
    image: built.image,
  };
}

function searchableTokenSet(searchable: string): Set<string> {
  return new Set(
    searchable.toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(/\s+/).filter(Boolean)
  );
}

const candidateTokenCache = new WeakMap<CatalogDevice, Set<string>>();

function cachedCandidateTokenSet(dev: CatalogDevice): Set<string> {
  let set = candidateTokenCache.get(dev);
  if (!set) {
    set = searchableTokenSet(dev.searchable);
    candidateTokenCache.set(dev, set);
  }
  return set;
}

const candidateCompactCache = new WeakMap<CatalogDevice, string>();

function cachedCompactSearchable(dev: CatalogDevice): string {
  let compact = candidateCompactCache.get(dev);
  if (!compact) {
    compact = dev.searchable.toLowerCase().replace(/[^a-z0-9]+/g, '');
    candidateCompactCache.set(dev, compact);
  }
  return compact;
}

function scoreCandidate(dev: CatalogDevice, cleanQ: string, tokens: string[]): number {
  if (brandContradictsQuery(cleanQ, dev.fullName)) return 0;
  const searchable = dev.searchable.toLowerCase();
  const candidateTokens = cachedCandidateTokenSet(dev);
  // Track exact integer units (4 units = 1 full token, 1 unit = 0.25 prefix match) to avoid IEEE-754 drift at n=12.
  let matchedUnits = 0;
  const fullUnits = tokens.length * 4;
  let exactDigitMatches = 0;

  for (const t of tokens) {
    const isDigitToken = /\d/.test(t);
    if (candidateTokens.has(t)) {
      matchedUnits += 4;
      if (isDigitToken) exactDigitMatches += 1;
      continue;
    }
    let prefixMatch = false;
    if (isDigitToken) {
      for (const candidateToken of candidateTokens) {
        if (candidateToken.startsWith(t) || t.startsWith(candidateToken)) {
          prefixMatch = true;
          break;
        }
      }
    }
    if (prefixMatch) {
      matchedUnits += 1;
    } else if (searchable.includes(t)) {
      matchedUnits += 4;
    } else {
      return 0;
    }
  }

  const hasDigitToken = tokens.some((t) => /\d/.test(t));
  const compactQuery = tokens.join('');
  const compactContains =
    tokens.length === 1 &&
    compactQuery.length >= 4 &&
    cachedCompactSearchable(dev).includes(compactQuery);
  if (hasDigitToken && exactDigitMatches === 0 && !compactContains) return 0;
  if (compactContains && matchedUnits < fullUnits) matchedUnits = fullUnits;

  const fullMatch = fullUnits > 0 && matchedUnits >= fullUnits;
  let score = fullMatch ? 100 : fullUnits > 0 ? Math.floor((matchedUnits * 100) / fullUnits) : 0;
  if (compactContains) score += 200;

  const altNorm = dev.altName
    ? dev.altName.toLowerCase().replace(/\s+/g, ' ').trim()
    : '';
  if (altNorm) {
    const qBrandStripped =
      tokens[0] && tokens[0] === dev.brand.toLowerCase()
        ? tokens.slice(1).join(' ')
        : cleanQ;
    if (altNorm === qBrandStripped || altNorm === cleanQ) {
      score += 2000;
    } else if (
      qBrandStripped &&
      (altNorm.includes(qBrandStripped) || qBrandStripped.includes(altNorm))
    ) {
      score += 500;
    }
  }

  const fullLower = dev.fullName.toLowerCase();
  if (cleanQ === fullLower) {
    score += 2000;
  } else if (fullLower.startsWith(cleanQ)) {
    score += 1000;
  } else if (fullLower.includes(cleanQ)) {
    score += 500;
  } else if (searchable.includes(cleanQ)) {
    score += 200;
  }

  const qWithoutBrand =
    tokens[0] && tokens[0] === dev.brand.toLowerCase() ? tokens.length - 1 : tokens.length;
  const extraWords = Math.max(0, dev.model.split(/\s+/).length - qWithoutBrand);
  score -= extraWords * 2;
  if (fullMatch) score = Math.max(score, 100);
  return score;
}

export function searchCatalogRanked(
  catalog: readonly CatalogDevice[],
  queryStr: string,
  limit = 5
): Array<{ match: QuicksearchMatch; score: number }> {
  const cleanQ = queryStr.trim().toLowerCase();
  if (!cleanQ || cleanQ.length < 2) return [];
  const tokens = tokenizeQuery(cleanQ);
  if (tokens.length === 0) return [];

  const results: Array<{ match: QuicksearchMatch; score: number }> = [];
  for (const dev of catalog) {
    const score = scoreCandidate(dev, cleanQ, tokens);
    if (score >= 100) {
      results.push({ match: toQuicksearchMatch(dev), score });
    }
  }
  results.sort((a, b) => b.score - a.score);
  return results.slice(0, Math.max(0, limit));
}

export function searchCatalog(catalog: readonly CatalogDevice[], queryStr: string): QuicksearchMatch | null {
  const ranked = searchCatalogRanked(catalog, queryStr, 1);
  return ranked.length > 0 ? ranked[0].match : null;
}

export async function discoverDeviceUrl(
  inputQuery: string,
  redis: Redis | null,
  opts?: { catalog?: readonly CatalogDevice[]; signal?: AbortSignal }
): Promise<{ url: string; matchedName: string; image: string } | null> {
  let catalog: readonly CatalogDevice[];
  if (opts?.catalog) {
    catalog = opts.catalog;
  } else {
    const rawCatalog = await getRawCatalog(redis);
    catalog = parseCatalogDevices(rawCatalog);
  }
  // Empty catalog: candidate scoring below simply finds nothing, and the
  // GSMArena site-search fallback at the end still gets its chance.

  const cleanInput = inputQuery.trim();
  const candidateQueries: string[] = [];
  const candidateDevIds: string[] = [];
  const queryBrand = extractLeadingBrand(cleanInput);
  const allowSamsungHeuristics = !queryBrand || queryBrand === 'samsung';

  if (redis) {
    try {
      const lower = cleanInput.toLowerCase();
      const brandStripped = lower.replace(BRAND_STRIP_RE, '');
      const baseVariants = [...new Set([
        lower,
        brandStripped,
        lower.split('/')[0],
        lower.replace(/^(sm-|gt-|sch-|sgh-|sph-)/, ''),
        normalizeIdentityKey(cleanInput),
        normalizeIdentityKey(brandStripped),
      ].filter(Boolean))];

      const v2Keys = [
        ...baseVariants.map((v) => `${DEVMAP_PREFIX}${v}`),
        ...baseVariants.map((v) => `${CODENAME_PREFIX}${v}`),
      ];
      const legacyKeys = baseVariants.map((v) => `device:${v}`);
      const allVals = await mgetChunked<unknown>(redis, [...v2Keys, ...legacyKeys], 100);
      let foundTranslation = false;

      const v2Candidates: IdentityCandidate[] = [];
      for (let i = 0; i < v2Keys.length; i += 1) {
        const parsed = parseIdentityCandidates(allVals[i]);
        for (const c of parsed) {
          if (queryBrand && c.brand && brandContradictsQuery(cleanInput, `${c.brand} ${c.name}`)) {
            continue;
          }
          v2Candidates.push(c);
        }
      }
      const mergedV2 = mergeIdentityCandidates([], v2Candidates);
      for (const c of mergedV2) {
        if (c.devId && /^\d+$/.test(c.devId)) candidateDevIds.push(c.devId);
        if (c.name.trim().length >= 2) {
          candidateQueries.push(c.name.trim());
          foundTranslation = true;
        }
      }

      for (let i = v2Keys.length; i < allVals.length; i += 1) {
        const t = allVals[i];
        if (typeof t === 'string' && t.trim().length >= 2) {
          if (!queryBrand || !brandContradictsQuery(cleanInput, t.trim())) {
            candidateQueries.push(t.trim());
            foundTranslation = true;
          }
        }
      }

      const isCodenameToken = (s: string): boolean =>
        /^[A-Za-z0-9][A-Za-z0-9-]{2,19}$/.test(s) && /\d/.test(s) && /[A-Za-z]/.test(s);
      const codenameLike = isCodenameToken(cleanInput) || isCodenameToken(brandStripped);
      if (!foundTranslation && codenameLike) {
        await backfillModelCodes(redis).catch(() => 0);
        const retryVals = await mgetChunked<unknown>(redis, legacyKeys, 50);
        for (const t of retryVals) {
          if (typeof t === 'string' && t.trim().length >= 2) {
            if (!queryBrand || !brandContradictsQuery(cleanInput, t.trim())) {
              candidateQueries.push(t.trim());
            }
          }
        }
      }
    } catch (e) {
      console.error('[Redis] Model translation lookup failed:', e);
    }
  }

  // Exact devId match from devmap:v2 / codename:v2 outranks heuristic and fuzzy scoring.
  for (const devId of candidateDevIds) {
    const entry = catalog.find((d) => d.devId === devId);
    if (!entry) continue;
    if (queryBrand && brandContradictsQuery(cleanInput, entry.fullName)) continue;
    const built = buildCatalogDeviceUrl(entry);
    console.info(`[Discovery] Query "${inputQuery}" matched via devId ${devId} → ${entry.fullName}`);
    return {
      url: built.url,
      matchedName: entry.fullName,
      image: built.image,
    };
  }

  const upperRaw = cleanInput.toUpperCase();
  if (allowSamsungHeuristics) {
    if (BUILTIN_MODEL_MAP[upperRaw]) {
      candidateQueries.push(BUILTIN_MODEL_MAP[upperRaw]);
    }
    const strippedCode = upperRaw.replace(/^(?:SM-|GT-|SCH-|SGH-|SPH-)?([A-Z0-9]+)$/, '$1');
    if (BUILTIN_MODEL_MAP[strippedCode]) {
      candidateQueries.push(BUILTIN_MODEL_MAP[strippedCode]);
    }
    const trailingStrippedCode = strippedCode.replace(/(\d)[A-Z]+$/, '$1');
    if (trailingStrippedCode !== strippedCode && BUILTIN_MODEL_MAP[trailingStrippedCode]) {
      candidateQueries.push(BUILTIN_MODEL_MAP[trailingStrippedCode]);
    }

    const samsungParsed = parseSamsungDynamic(cleanInput);
    if (samsungParsed) {
      candidateQueries.push(samsungParsed);
    }
  }

  candidateQueries.push(cleanInput);

  const cleanPunctuation = cleanInput.replace(/[/:,#()[\]{}]/g, ' ').replace(/\s+/g, ' ').trim();
  if (cleanPunctuation !== cleanInput) {
    candidateQueries.push(cleanPunctuation);
  }

  const unanchoredMatch = allowSamsungHeuristics
    ? upperRaw.match(/\b([ASFGMEZT])(\d{2,3})[0-9A-Z]*\b/)
    : null;
  if (unanchoredMatch) {
    const unanchoredParsed = samsungMarketName(unanchoredMatch[1], unanchoredMatch[2]);
    if (unanchoredParsed) candidateQueries.push(unanchoredParsed);
  }

  const uniqueCandidates = [...new Set(candidateQueries.filter((q) => q && q.length >= 2))];

  let best: { match: QuicksearchMatch; score: number; candidate: string } | null = null;
  for (const q of uniqueCandidates) {
    const ranked = searchCatalogRanked(catalog, q, 1);
    if (ranked.length === 0) continue;
    const top = ranked[0];
    if (queryBrand && brandContradictsQuery(cleanInput, top.match.matchedName)) continue;
    if (top.score >= 100 && (!best || top.score > best.score)) {
      best = { match: top.match, score: top.score, candidate: q };
      if (best.score >= 2100) break;
    }
  }

  if (best) {
    console.info(`[Discovery] Query "${inputQuery}" matched via candidate "${best.candidate}" → ${best.match.matchedName}`);
    return {
      url: best.match.matchedUrl,
      matchedName: best.match.matchedName,
      image: best.match.image,
    };
  }

  // GSMArena res.php3 is disallowed in robots.txt and Turnstile-gated; disabled by default unless opted in.
  if (process.env.ENABLE_GSMARENA_SITE_SEARCH === '1') {
    const viaSearch = await discoverViaGsmarenaSearch(cleanInput, opts?.signal ?? null, { redis });
    if (viaSearch) {
      console.info(`[Discovery] Query "${inputQuery}" matched via GSMArena site search → ${viaSearch.matchedName}`);
      return viaSearch;
    }
  }

  return null;
}

/**
 * Last-resort discovery through GSMArena's site search (res.php3?sSearch=).
 * Returns the first device result, preferring one whose link text or slug
 * shares the normalized query. Null on challenge pages, fetch failures,
 * or when no device-shaped result links are present.
 */
export async function discoverViaGsmarenaSearch(
  input: string,
  signal?: AbortSignal | null,
  opts?: { redis?: Redis | null },
): Promise<{ url: string; matchedName: string; image: string } | null> {
  const q = input.trim();
  if (q.length < 2) return null;
  let result: FetchResult;
  try {
    result = await fetchHtml(
      `https://www.gsmarena.com/res.php3?sSearch=${encodeURIComponent(q)}`,
      signal ?? null,
      { timeoutMs: 8_000, redis: opts?.redis ?? null },
    );
  } catch {
    return null;
  }
  if (!result.text || result.turnstile) return null;

  const $ = cheerio.load(result.text);
  interface SearchCandidate {
    url: string;
    name: string;
    image: string;
  }
  const seen = new Set<string>();
  const candidates: SearchCandidate[] = [];
  $('a[href]').each((_, el) => {
    const href = $(el).attr('href') ?? '';
    const pathPart = href.split(/[?#]/)[0].replace(/^\.\//, '').replace(/^\//, '');
    if (!/^[a-z0-9-]+-\d+\.php$/i.test(pathPart)) return;
    const url = `https://www.gsmarena.com/${pathPart}`;
    if (!getDeviceId(url) || seen.has(url)) return;
    seen.add(url);
    const text = $(el).text().replace(/\s+/g, ' ').trim();
    const imgSrc = $(el).find('img').first().attr('src') ?? '';
    const image = imgSrc.startsWith('http')
      ? imgSrc
      : imgSrc.startsWith('//')
        ? `https:${imgSrc}`
        : imgSrc
          ? `https://www.gsmarena.com/${imgSrc.replace(/^\//, '')}`
          : '';
    candidates.push({ url, name: text, image });
  });
  if (candidates.length === 0) return null;

  const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const qn = norm(q);
  const preferred =
    candidates.find((c) => qn && norm(`${c.name} ${c.url}`).includes(qn)) ?? candidates[0];
  return {
    url: preferred.url,
    matchedName: preferred.name || preferred.url,
    image: preferred.image,
  };
}

export function parseSpecPage(html: string): ExtractionResult {
  const $ = cheerio.load(html);
  const specs: Record<string, Record<string, string>> = {};

  const name = (
    $('h1.specs-phone-name-title').first().text().trim() ||
    $('.specs-phone-name-title').first().text().trim() ||
    $('meta[property="og:title"]').attr('content')
      ?.replace(/- full phone specifications$/i, '')
      ?.replace(/full phone specifications$/i, '')
      ?.trim() ||
    ''
  );

  let img = '';
  const bigpicEl = $('img[src*="/bigpic/"], .specs-photo-main img, #specs-cp-pic img').first();
  if (bigpicEl.length) {
    img = bigpicEl.attr('src') || '';
  }
  if (img) {
    const trimmedImg = img.trim();
    let candidate = '';
    if (/^https?:\/\//i.test(trimmedImg)) {
      candidate = trimmedImg;
    } else if (trimmedImg.startsWith('//')) {
      candidate = `https:${trimmedImg}`;
    } else if (/^[a-z][a-z0-9+.-]*:/i.test(trimmedImg)) {
      candidate = '';
    } else {
      candidate = `https://www.gsmarena.com/${trimmedImg.replace(/^\//, '')}`;
    }
    img = '';
    if (candidate) {
      try {
        const parsedImg = new URL(candidate);
        if (
          (parsedImg.protocol === 'https:' || parsedImg.protocol === 'http:') &&
          (parsedImg.hostname === 'gsmarena.com' || parsedImg.hostname.endsWith('.gsmarena.com'))
        ) {
          parsedImg.protocol = 'https:';
          img = parsedImg.toString();
        }
      } catch {
        img = '';
      }
    }
  }

  const dataSpecs: Record<string, string> = {};

  const extractCellText = (el: ReturnType<typeof $>): string => {
    const clone = el.clone();
    clone.find('table').remove();
    clone.find('br').replaceWith('\n');
    return clone
      .text()
      .replace(/\u00a0/g, ' ')
      .split('\n')
      .map((line) => line.replace(/[ \t]+/g, ' ').trim())
      .filter(Boolean)
      .join('\n');
  };

  $('#specs-list table').each((_, table) => {
    const ownIn = (root: unknown, selector: string) =>
      $(root as Parameters<typeof $>[0]).find(selector).filter((__, el) => $(el).closest('table').get(0) === table);
    const section = ownIn(table, 'th').first().text().trim();
    if (!section) return;

    const merged: Record<string, string> = { ...(specs[section] ?? {}) };
    let added = 0;
    let lastKey = '';
    $(table).find('tr').each((_, tr) => {
      if ($(tr).closest('table').get(0) !== table) return;
      const key = ownIn(tr, '.ttl').first().text().replace(/\u00a0/g, ' ').trim();
      const nfoEl = ownIn(tr, '.nfo').first();
      const val = nfoEl.length ? extractCellText(nfoEl) : '';
      const dataSpecName = nfoEl.attr('data-spec')?.trim();
      if (dataSpecName && val) {
        dataSpecs[dataSpecName] = dataSpecs[dataSpecName]
          ? `${dataSpecs[dataSpecName]}\n${val}`
          : val;
      }
      if (key && val) {
        merged[key] = val;
        lastKey = key;
        added += 1;
      } else if (!key && val && lastKey) {
        merged[lastKey] = `${merged[lastKey]}\n${val}`;
        added += 1;
      }
    });

    if (added > 0) {
      specs[section] = merged;
    }
  });

  return {
    name,
    img,
    specifications: Object.keys(specs).length > 0 ? specs : null,
    ...(Object.keys(dataSpecs).length > 0 ? { dataSpecs } : {}),
  };
}

function hasSpecifications(extraction: ExtractionResult | null): boolean {
  if (!extraction?.specifications) return false;
  return Object.values(extraction.specifications).some(
    (section) => section && typeof section === 'object' && Object.keys(section).length > 0
  );
}

export async function extractDeviceSpecs(
  url: string,
  signal: AbortSignal,
  opts?: { directOnly?: boolean; redis?: Redis | null }
): Promise<ExtractionResult> {
  const directOnly = opts?.directOnly ?? false;
  const redis = opts?.redis ?? null;
  let res = await fetchHtml(url, signal, { timeoutMs: 7_000, directOnly, redis });
  let parsed: ExtractionResult | null = res.text && !res.turnstile ? parseSpecPage(res.text) : null;

  const sweep1Blocked = Boolean(
    res.turnstile ||
    (res.text && isTurnstile(res.text)) ||
    res.status === 403 ||
    res.status === 429
  );
  const needsSweep2 =
    !hasSpecifications(parsed) &&
    !directOnly &&
    signal &&
    !signal.aborted &&
    (sweep1Blocked || res.text === null);
  if (needsSweep2) {
    const retryRes = await fetchHtml(url, signal, { timeoutMs: 10_000, forceProxy: true, render: false, redis });
    const retryParsed = retryRes.text && !retryRes.turnstile ? parseSpecPage(retryRes.text) : null;
    if (hasSpecifications(retryParsed)) return retryParsed as ExtractionResult;
    if (retryParsed) parsed = retryParsed;
    res = retryRes;
  }

  const result: ExtractionResult = parsed ?? { name: '', img: '', specifications: null };
  const blocked = Boolean(
    res.turnstile ||
    (res.text && isTurnstile(res.text)) ||
    res.status === 403 ||
    res.status === 429
  );
  if (blocked) result.blocked = true;
  return result;
}

export function getDeviceId(url: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const pathname = parsed.pathname.replace(/\/+$/, '');
    const segment = pathname.split('/').pop() ?? '';
    const slug = segment.replace(/\.php$/i, '');
    const parts = slug.split('-');
    const id = parts[parts.length - 1];
    return /^\d+$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

export function buildSpecsPayload(args: {
  cleanInput: string;
  matchedDeviceName: string;
  extraction: ExtractionResult;
  targetDeviceUrl: string;
  suggestImage?: string;
  startedAt: number;
}): SpecPayload {
  const finalDeviceName = (args.extraction.name || args.matchedDeviceName || args.cleanInput).trim();
  const deviceId = getDeviceId(args.targetDeviceUrl);
  let slug: string | null = null;
  try {
    const u = new URL(args.targetDeviceUrl);
    const seg = u.pathname.split('/').pop() ?? '';
    slug = seg.replace(/\.php$/i, '') || null;
  } catch {
    slug = null;
  }
  const codes = args.extraction.specifications
    ? extractModelCodes(args.extraction.specifications, args.extraction.dataSpecs)
    : [];
  const meta = extractSpecMeta({
    devId: deviceId,
    slug,
    matchedDevice: finalDeviceName,
    rawDataSpecs: args.extraction.dataSpecs,
    specifications: args.extraction.specifications,
    models: codes,
  });
  return {
    search_query: args.cleanInput,
    search_name: args.matchedDeviceName,
    matched_device: finalDeviceName,
    source_url: args.targetDeviceUrl,
    image: args.extraction.img || args.suggestImage || '',
    specifications: args.extraction.specifications ?? {},
    meta,
    timing_ms: Date.now() - args.startedAt,
    cached: false,
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isValidPayload(payload: unknown): payload is SpecPayload {
  if (!isPlainObject(payload)) return false;
  if (typeof payload.matched_device !== 'string' || !payload.matched_device.trim()) return false;
  if (!isPlainObject(payload.specifications)) return false;
  return Object.values(payload.specifications).some(
    (section) => isPlainObject(section) && Object.keys(section).length > 0
  );
}

function passesSanity(specs: Record<string, Record<string, string>>): boolean {
  let nonEmptySections = 0;
  let totalKeys = 0;
  for (const section of Object.values(specs)) {
    if (!section || typeof section !== 'object') continue;
    const keyCount = Object.keys(section).length;
    if (keyCount > 0) nonEmptySections += 1;
    totalKeys += keyCount;
  }
  return nonEmptySections >= 1 && totalKeys >= 3;
}

function parseCachedPayload(cached: unknown): unknown {
  if (typeof cached === 'string') {
    try {
      return JSON.parse(cached);
    } catch {
      return null;
    }
  }
  return cached ?? null;
}

function isValidTargetUrl(url: unknown): url is string {
  if (typeof url !== 'string' || !url) return false;
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'gsmarena.com' || parsed.hostname.endsWith('.gsmarena.com'))
    );
  } catch {
    return false;
  }
}

/**
 * Model codenames declared on the spec page itself (Misc > Models), e.g.
 * NP05J for the ZTE RedMagic Astra. These feed the device:* dictionary so
 * codename lookups (app Build.MODEL, /specs search) resolve by translation
 * instead of fuzzy token search. Only letter+digit tokens qualify.
 */
export function extractModelCodes(
  specifications: Record<string, Record<string, string>> | null | undefined,
  dataSpecs?: Record<string, string> | null,
): string[] {
  const codes = new Set<string>();
  const collectFromValue = (value: string): void => {
    const stripped = String(value).replace(/\([^)]*\)/g, ' ');
    for (const part of stripped.split(/[,;/\s]+/)) {
      const token = part.trim().replace(/\.$/, '');
      if (
        /^[A-Za-z0-9][A-Za-z0-9.-]{2,23}$/.test(token) &&
        /\d/.test(token) &&
        /[A-Za-z]/.test(token)
      ) {
        codes.add(token);
      }
    }
  };
  if (dataSpecs?.models) {
    collectFromValue(dataSpecs.models);
  }
  if (specifications) {
    for (const rows of Object.values(specifications)) {
      if (!rows) continue;
      for (const [key, value] of Object.entries(rows)) {
        if (!/^models?$/i.test(key.trim()) && !/model\s*(number|name|code)/i.test(key)) continue;
        collectFromValue(value);
      }
    }
  }
  return [...codes];
}

function normalizeCodeToken(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Fold a user-typed codename to its canonical token: first
 * whitespace/slash segment, parenthetical dropped, underscores and
 * unicode dashes folded to '-'. "NP05J (5G)" -> "NP05J",
 * "SM-S928B/DS" -> "SM-S928B", "SM_S928B" -> "SM-S928B".
 */
export function normalizeCodeQuery(query: string): string {
  const firstToken = query.trim().split(/\s+/)[0] ?? '';
  const slashPart = firstToken.split('/')[0] ?? '';
  const parenPart = slashPart.split('(')[0] ?? '';
  return parenPart.replace(/[_‐-―]/g, '-').replace(/^-+|-+$/g, '');
}

/**
 * Codename-shaped query (NP05J, SM-S928B, 2201123G): single normalized
 * token with a digit and a letter. Spaced name queries never qualify, so
 * ordinary fuzzy discovery is untouched by the contradiction guard below.
 */
export function isCodeLikeQuery(query: string): boolean {
  // Spaced name queries are never codename queries, even when the first
  // token looks like one ("G7 Power", "E7 Power"): after dropping
  // parentheticals the query must be a single whitespace-free token.
  const stripped = query.trim().replace(/\([^)]*\)/g, '').trim();
  if (!stripped || /\s/.test(stripped)) return false;
  const q = normalizeCodeQuery(query);
  return /^[A-Za-z0-9][A-Za-z0-9-]{0,23}$/.test(q) && /\d/.test(q) && /[A-Za-z]/.test(q);
}

function codeSegments(raw: string): string[] {
  return raw.toLowerCase().split('-').filter(Boolean);
}

function isSamsungRegionalPair(a: string, b: string): boolean {
  const re = /^(sm[a-z]\d{3})[a-z0-9]{0,2}$/;
  const ma = a.match(re);
  const mb = b.match(re);
  return Boolean(ma && mb && ma[1] === mb[1]);
}

export function payloadContradictsCodeQuery(query: string, payload: SpecPayload): boolean {
  if (!isCodeLikeQuery(query)) return false;
  const codes = extractModelCodes(payload.specifications);
  if (codes.length === 0) return false;
  const wantedRaw = normalizeCodeQuery(query);
  const wanted = normalizeCodeToken(wantedRaw);
  const wantedSegs = codeSegments(wantedRaw);
  return !codes.some((code) => {
    const normalized = normalizeCodeToken(code);
    if (normalized === wanted) return true;
    // Allow regional variant suffix only on Samsung SM-X###Y codes; never allow prefix collisions like 2201116SG vs 2201116PG.
    if (isSamsungRegionalPair(wanted, normalized)) return true;
    const segs = codeSegments(code);
    if (wantedSegs.length > 1 || segs.length > 1) {
      const matchRun = (haystack: string[], needle: string[]): boolean => {
        for (let i = 0; i + needle.length <= haystack.length; i += 1) {
          let ok = true;
          for (let j = 0; j < needle.length; j += 1) {
            const seg = haystack[i + j];
            const want = needle[j];
            if (seg !== want && !(want.length >= 3 && seg.startsWith(want))) {
              ok = false;
              break;
            }
          }
          if (ok) return true;
        }
        return false;
      };
      if (matchRun(segs, wantedSegs) || matchRun(wantedSegs, segs)) return true;
    }
    return false;
  });
}

const learnedDevIdsByRedis = new WeakMap<Redis, Set<string>>();

function getLearnedSet(redis: Redis): Set<string> {
  let set = learnedDevIdsByRedis.get(redis);
  if (!set) {
    set = new Set<string>();
    learnedDevIdsByRedis.set(redis, set);
  }
  return set;
}

export async function learnModelCodes(redis: Redis, payload: SpecPayload): Promise<void> {
  try {
    if (!payload.matched_device) return;
    const devId = getDeviceId(payload.source_url || null);
    const learned = getLearnedSet(redis);
    if (devId && (payload.meta?.dict_v === DICT_SCHEMA_VERSION || learned.has(devId))) {
      return;
    }
    const codes = extractModelCodes(payload.specifications);
    if (codes.length === 0) {
      if (devId) learned.add(devId);
      return;
    }
    const pipe = redis.pipeline();
    for (const code of codes) {
      pipe.set(`device:${code.toLowerCase()}`, payload.matched_device, { nx: true });
    }
    await pipe.exec();
    if (devId) learned.add(devId);
  } catch { /* dictionary learning is best effort */ }
}

const DICT_COMPLETE_KEY = 'device:codes:backfilled';
const DICT_CURSOR_KEY = 'device:codes:cursor';
let dictBackfillInFlight: Promise<number> | null = null;

/**
 * One-time resumable dictionary build from already-cached payloads.
 * Singleflight per warm instance; marker-gated across instances.
 */
export function backfillModelCodes(redis: Redis): Promise<number> {
  if (!dictBackfillInFlight) {
    dictBackfillInFlight = backfillModelCodesInner(redis).finally(() => {
      dictBackfillInFlight = null;
    });
  }
  return dictBackfillInFlight;
}

async function backfillModelCodesInner(redis: Redis): Promise<number> {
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

  for (let i = startIdx; i < allKeys.length; i += 100) {
    if (Date.now() - sliceStartedAt > 12_000) break;
    const chunk = allKeys.slice(i, i + 100);
    const rawPayloads = await redis.mget<unknown[]>(...chunk);
    for (const raw of rawPayloads ?? []) {
      const parsed = parseCachedPayload(raw);
      if (!isValidPayload(parsed)) continue;
      for (const code of extractModelCodes(parsed.specifications)) {
        pipe.set(`device:${code.toLowerCase()}`, parsed.matched_device, { nx: true });
        ops += 1;
        written += 1;
        if (ops >= 500) await flush();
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

export async function writeSpecsCache(
  redis: Redis,
  payload: SpecsPayloadAlias,
  targetDeviceUrl: string,
  opts?: { nx?: boolean }
): Promise<{ written: boolean }> {
  const deviceId = getDeviceId(targetDeviceUrl);
  const searchQuery = typeof payload.search_query === 'string' ? payload.search_query : '';
  const matchedDevice = typeof payload.matched_device === 'string' ? payload.matched_device : '';
  const newMember =
    deviceId && matchedDevice ? `${matchedDevice.toLowerCase()}|${deviceId}` : null;

  let oldMember: string | null = null;
  if (deviceId && matchedDevice && typeof redis.hget === 'function') {
    try {
      const oldName: unknown = await redis.hget('specs:index_names', deviceId);
      if (typeof oldName === 'string' && oldName && oldName.toLowerCase() !== matchedDevice.toLowerCase()) {
        oldMember = `${oldName.toLowerCase()}|${deviceId}`;
      }
    } catch { /* orphan cleanup is best effort */ }
  }

  // Dictionary claiming rules: NX writes (by-id/seed/bot, identity known
  // exactly) are authoritative and may overwrite. Plain by-model writes
  // come from fuzzy discovery, so they claim codenames atomically with
  // SET NX: unclaimed codes are learned, foreign-owned codes stay put,
  // and concurrent writers cannot race past each other.
  const dictCodes = matchedDevice ? extractModelCodes(payload.specifications, payload.meta?.models ? { models: payload.meta.models.join(', ') } : undefined) : [];
  const existingV2Map = new Map<string, IdentityCandidate[]>();
  if (dictCodes.length > 0 && typeof redis.mget === 'function') {
    try {
      const v2Keys = dictCodes.map((c) => `${DEVMAP_PREFIX}${normalizeIdentityKey(c)}`);
      const existingVals = await mgetChunked<unknown>(redis, v2Keys, 100);
      dictCodes.forEach((c, idx) => {
        existingV2Map.set(c.toLowerCase(), parseIdentityCandidates(existingVals[idx]));
      });
    } catch { /* merge falls back to incoming candidates only */ }
  }

  const addUrlMapWrites = (pipe: ReturnType<Redis['pipeline']>): void => {
    if (searchQuery && !payloadContradictsQuery(searchQuery, payload)) {
      pipe.set(`url_map:${searchQuery.toLowerCase()}`, targetDeviceUrl, { ex: ttlWithJitter(URL_MAP_TTL_SEC) });
    }
    if (matchedDevice && matchedDevice.toLowerCase() !== searchQuery.toLowerCase()) {
      pipe.set(`url_map:${matchedDevice.toLowerCase()}`, targetDeviceUrl, { ex: ttlWithJitter(URL_MAP_TTL_SEC) });
    }
  };

  const addIndexWrites = (pipe: ReturnType<Redis['pipeline']>): void => {
    if (deviceId && matchedDevice && newMember) {
      pipe.zadd('specs:index', { score: computeIndexScore(deviceId), member: newMember });
      if (oldMember && typeof pipe.zrem === 'function') {
        pipe.zrem('specs:index', oldMember);
      }
      pipe.hset('specs:index_names', { [deviceId]: matchedDevice });
      if (typeof pipe.sadd === 'function') {
        pipe.sadd(SPECS_ENRICHED_SET, deviceId);
      }
    }
  };

  const addDictionaryWrites = (pipe: ReturnType<Redis['pipeline']>): void => {
    if (!matchedDevice) return;
    const brand = extractLeadingBrand(matchedDevice) ?? '';
    for (const code of dictCodes) {
      const codeLower = code.toLowerCase();
      if (opts?.nx) {
        pipe.set(`device:${codeLower}`, matchedDevice);
      } else {
        pipe.set(`device:${codeLower}`, matchedDevice, { nx: true });
      }
      const normKey = `${DEVMAP_PREFIX}${normalizeIdentityKey(code)}`;
      const merged = mergeIdentityCandidates(existingV2Map.get(codeLower) ?? [], [
        {
          name: matchedDevice,
          brand,
          ...(deviceId ? { devId: deviceId } : {}),
          src: 'gsm_misc',
          conf: 100,
        },
      ]);
      // Persistent mapping (no TTL) so trusted gsm_misc identities never expire silently.
      pipe.set(normKey, JSON.stringify(merged));
    }
  };

  if (opts?.nx && deviceId) {
    let won = false;
    try {
      won = (await redis.set(`specs:url:${deviceId}`, JSON.stringify(payload), { nx: true })) === 'OK';
    } catch (e) {
      console.error('[Cache] NX write failed:', e);
      won = false;
    }
    if (!won) {
      const pipe = redis.pipeline();
      addUrlMapWrites(pipe);
      await pipe.exec().catch((e) => console.error('[Cache] Pipeline write failed:', e));
      return { written: false };
    }
    const pipe = redis.pipeline();
    addUrlMapWrites(pipe);
    addIndexWrites(pipe);
    addDictionaryWrites(pipe);
    await pipe.exec().catch((e) => console.error('[Cache] Pipeline write failed:', e));
    return { written: true };
  }

  const pipe = redis.pipeline();
  if (deviceId) {
    pipe.set(`specs:url:${deviceId}`, JSON.stringify(payload));
  }
  addUrlMapWrites(pipe);
  addIndexWrites(pipe);
  addDictionaryWrites(pipe);
  await pipe.exec().catch((e) => console.error('[Cache] Pipeline write failed:', e));
  return { written: true };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function recordTelemetryMiss(redis: Redis | null, query: string): Promise<void> {
  if (!redis) return;
  const norm = query.trim().toLowerCase().slice(0, 80);
  if (norm.length < 2) return;
  try {
    if (typeof redis.zincrby === 'function') {
      await redis.zincrby(TELEMETRY_MISSES_KEY, 1, norm);
    }
    if (typeof redis.zremrangebyrank === 'function') {
      await redis.zremrangebyrank(TELEMETRY_MISSES_KEY, 0, -501);
    }
  } catch { /* telemetry is best effort */ }
}

export async function lookupSpecByModel(args: {
  model: string;
  redis: Redis | null;
  signal: AbortSignal;
  forceRefresh?: boolean;
  rateLimit?: { ip: string; route: string; limit?: number } | null;
  startTime?: number;
}): Promise<LookupOutcome> {
  const cleanInput = args.model;
  const redis = args.redis;
  const startTime = args.startTime ?? Date.now();
  const urlMapKey = `url_map:${cleanInput.toLowerCase()}`;
  const lockKey = `lock:specs:${cleanInput.toLowerCase()}`;
  let lockKeyRef = lockKey;
  const lockToken = redis ? randomUUID() : '';
  let lockAcquired = false;
  let targetDeviceUrl: string | null = null;
  let matchedDeviceName = cleanInput;
  let suggestImage = '';
  let loadedCatalog: CatalogDevice[] | null = null;

  type CacheRead =
    | { status: 'hit'; payload: SpecPayload }
    | { status: 'invalid' }
    | { status: 'miss' };

  async function readCachedPayload(urlStr: string): Promise<CacheRead> {
    if (!redis) return { status: 'miss' };
    const deviceId = getDeviceId(urlStr);
    if (!deviceId) return { status: 'miss' };
    const cached = await redis.get<unknown>(`specs:url:${deviceId}`);
    if (!cached) return { status: 'miss' };
    const payload = parseCachedPayload(cached);
    if (isValidPayload(payload)) {
      if (!args.forceRefresh && isPayloadStale(payload.meta, payload.specifications)) {
        return { status: 'miss' };
      }
      await learnModelCodes(redis, payload);
      return { status: 'hit', payload: { ...payload, cached: true } };
    }
    await redis.del(`specs:url:${deviceId}`).catch(() => {});
    if (typeof redis.srem === 'function') {
      await redis.srem(SPECS_ENRICHED_SET, deviceId).catch(() => {});
    }
    const evictedName =
      isPlainObject(payload) && typeof payload.matched_device === 'string'
        ? payload.matched_device
        : '';
    if (evictedName && typeof redis.zrem === 'function') {
      try {
        await redis.zrem('specs:index', `${evictedName.toLowerCase()}|${deviceId}`);
      } catch { /* index cleanup is best effort */ }
    }
    if (typeof redis.hdel === 'function') {
      try {
        await redis.hdel('specs:index_names', deviceId);
      } catch { /* index cleanup is best effort */ }
    }
    console.error('[Cache] Invalid cached payload evicted:', deviceId);
    return { status: 'invalid' };
  }

  async function loadCatalogOnce(): Promise<CatalogDevice[]> {
    if (loadedCatalog !== null) return loadedCatalog;
    try {
      const rawCatalog = await getRawCatalog(redis);
      loadedCatalog = parseCatalogDevices(rawCatalog);
    } catch {
      loadedCatalog = [];
    }
    return loadedCatalog;
  }

  const buildSuggestions = async (): Promise<Suggestion[]> => {
    try {
      const catalog = await loadCatalogOnce();
      if (catalog.length > 0) {
        let ranked = searchCatalogRanked(catalog, cleanInput, 5)
          .filter((entry) => entry.score > 0);
        if (ranked.length === 0 && redis && isCodeLikeQuery(cleanInput)) {
          // Codename queries share no tokens with catalog text, so rank by
          // the dictionary translation instead when one is known.
          const dictKeys = [
            ...new Set(
              [cleanInput, normalizeCodeQuery(cleanInput)].map(
                (q) => `device:${q.trim().toLowerCase()}`,
              ),
            ),
          ];
          for (const dictKey of dictKeys) {
            const dictName: unknown = await redis.get(dictKey).catch(() => null);
            const dictStr =
              typeof dictName === 'string'
                ? dictName
                : dictName != null && typeof dictName !== 'object'
                  ? String(dictName)
                  : '';
            if (dictStr.trim()) {
              ranked = searchCatalogRanked(catalog, dictStr, 5)
                .filter((entry) => entry.score > 0);
              if (ranked.length > 0) break;
            }
          }
        }
        return ranked.map((entry) => ({
          name: entry.match.matchedName,
          model: entry.match.matchedName,
          source_url: entry.match.matchedUrl,
          image: entry.match.image,
        }));
      }
    } catch { /* fall through to empty */ }
    return [];
  };

  const codeMissKey = `codemiss:${normalizeCodeQuery(cleanInput).toLowerCase()}`;
  const qMissKey = `qmiss:${createHash('sha1').update(cleanInput.toLowerCase()).digest('hex').slice(0, 16)}`;
  const noteCodeMiss = async (): Promise<void> => {
    if (!redis || !isCodeLikeQuery(cleanInput)) return;
    await redis.set(codeMissKey, '1', { ex: ttlWithJitter(CODEMISS_TTL_SEC) }).catch(() => {});
  };
  const noteQueryMiss = async (): Promise<void> => {
    if (!redis) return;
    await redis.set(qMissKey, '1', { ex: ttlWithJitter(QMISS_TTL_SEC) }).catch(() => {});
    await recordTelemetryMiss(redis, cleanInput);
  };

  // Optional opt-in res.php3 retry when explicitly enabled (disabled by default per robots.txt / Turnstile).
  const trySiteSearchFallback = async (excludedUrl: string): Promise<SpecPayload | null> => {
    if (process.env.ENABLE_GSMARENA_SITE_SEARCH !== '1') return null;
    if (args.signal.aborted || !isCodeLikeQuery(cleanInput)) return null;
    const fallback = await discoverViaGsmarenaSearch(cleanInput, args.signal, { redis });
    if (!fallback || !isValidTargetUrl(fallback.url) || fallback.url === excludedUrl) {
      return null;
    }
    if (redis && !args.forceRefresh) {
      const cached = await readCachedPayload(fallback.url);
      if (cached.status === 'hit' && !payloadContradictsQuery(cleanInput, cached.payload)) {
        await redis.set(urlMapKey, fallback.url, { ex: URL_MAP_TTL_SEC }).catch(() => {});
        return cached.payload;
      }
    }
    if (args.signal.aborted) return null;
    const fallbackExtraction = await extractDeviceSpecs(fallback.url, args.signal, { redis });
    if (!fallbackExtraction.specifications || !passesSanity(fallbackExtraction.specifications)) {
      return null;
    }
    const fallbackPayload = buildSpecsPayload({
      cleanInput,
      matchedDeviceName: fallback.matchedName,
      extraction: fallbackExtraction,
      targetDeviceUrl: fallback.url,
      suggestImage: fallback.image,
      startedAt: startTime,
    });
    if (redis) {
      await writeSpecsCache(redis, fallbackPayload, fallback.url);
    }
    return payloadContradictsQuery(cleanInput, fallbackPayload) ? null : fallbackPayload;
  };

  try {
    if (redis && !args.forceRefresh) {
      try {
        const mapped = await redis.get<string>(urlMapKey);
        if (mapped) {
          if (!isValidTargetUrl(mapped)) {
            await redis.del(urlMapKey).catch(() => {});
            console.error('[Cache] Invalid cached device URL evicted:', mapped);
          } else {
            targetDeviceUrl = mapped;
            const cachedRead = await readCachedPayload(mapped);
            if (cachedRead.status === 'hit') {
              if (payloadContradictsQuery(cleanInput, cachedRead.payload)) {
                // Poisoned codename or brand binding: drop it and
                // re-resolve from scratch instead of serving the wrong device.
                await redis.del(urlMapKey).catch(() => {});
                targetDeviceUrl = null;
              } else {
                return { kind: 'hit', payload: cachedRead.payload };
              }
            }
            if (cachedRead.status === 'invalid') {
              targetDeviceUrl = null;
            }
          }
        }
      } catch (e) {
        console.error('[Cache] Redis lookup failed:', e);
      }
    }

    if (args.rateLimit && redis) {
      const limited = await rateLimited(
        redis,
        args.rateLimit.ip,
        args.rateLimit.route,
        args.rateLimit.limit ?? 60
      );
      if (limited) return { kind: 'rate_limited' };
    }

    // forceRefresh skips lock acquisition and polling entirely.
    if (redis && !args.forceRefresh) {
      try {
        lockAcquired = (await redis.set(lockKey, lockToken, { nx: true, ex: 25 })) === 'OK';
      } catch (e) {
        console.error('[Lock] Redis acquire failed:', e);
        lockAcquired = false;
      }

      if (!lockAcquired) {
        console.info(`[Lock] Waiting for concurrent scrape: "${cleanInput}"`);
        const deadline = Math.min(Date.now() + 10_000, startTime + TOTAL_BUDGET_MS);
        let delay = 300;
        let pollContradiction = false;
        while (Date.now() < deadline && !args.signal.aborted) {
          const remaining = deadline - Date.now();
          if (remaining <= 0) break;
          await sleep(Math.min(delay, remaining));
          delay = Math.min(delay * 2, 1000);

          try {
            const polledUrl = await redis.get<string>(urlMapKey);
            if (polledUrl) {
              if (!isValidTargetUrl(polledUrl)) {
                await redis.del(urlMapKey).catch(() => {});
              } else {
                const polled = await readCachedPayload(polledUrl);
                if (polled.status === 'hit') {
                  if (payloadContradictsQuery(cleanInput, polled.payload)) {
                    await redis.del(urlMapKey).catch(() => {});
                    pollContradiction = true;
                    break;
                  }
                  return { kind: 'hit', payload: polled.payload };
                }
              }
            }
          } catch { /* keep polling until deadline */ }

          try {
            const reacquired = await redis.set(lockKey, lockToken, { nx: true, ex: 25 });
            if (reacquired === 'OK') {
              lockAcquired = true;
              break;
            }
          } catch (e) {
            console.error('[Lock] Redis acquire failed:', e);
            break;
          }
        }
        if (pollContradiction) {
          await noteCodeMiss();
          return { kind: 'miss', query: cleanInput, suggestions: await buildSuggestions() };
        }
        if (!lockAcquired) {
          if (args.signal.aborted) {
            return { kind: 'extract_failed', source_url: targetDeviceUrl ?? '' };
          }
          return { kind: 'rate_limited' };
        }
      }
    }

    if (args.signal.aborted) {
      return { kind: 'extract_failed', source_url: targetDeviceUrl ?? '' };
    }

    if (!targetDeviceUrl) {
      if (redis && !args.forceRefresh && isCodeLikeQuery(cleanInput)) {
        // A healed dictionary entry (seed/by-id since the marker) wins:
        // drop the marker and resolve normally. forceRefresh always
        // bypasses the marker, mirroring the cache skips above.
        const dictNow: unknown = await redis
          .get(`device:${normalizeCodeQuery(cleanInput).toLowerCase()}`)
          .catch(() => null);
        if (dictNow) {
          await redis.del(codeMissKey).catch(() => {});
        } else {
          const missMarker: unknown = await redis.get(codeMissKey).catch(() => null);
          if (missMarker) {
            return { kind: 'miss', query: cleanInput, suggestions: await buildSuggestions() };
          }
        }
      } else if (redis && !args.forceRefresh) {
        const generalMiss: unknown = await redis.get(qMissKey).catch(() => null);
        if (generalMiss) {
          return { kind: 'miss', query: cleanInput, suggestions: await buildSuggestions() };
        }
      }
      const catalog = await loadCatalogOnce();
      const discovery = await discoverDeviceUrl(cleanInput, redis, {
        catalog,
        signal: args.signal,
      });
      if (discovery) {
        targetDeviceUrl = discovery.url;
        matchedDeviceName = discovery.matchedName;
        suggestImage = discovery.image;
        if (!isValidTargetUrl(targetDeviceUrl)) {
          if (redis) await redis.del(urlMapKey).catch(() => {});
          targetDeviceUrl = null;
        }
      }
    }

    if (!targetDeviceUrl) {
      await noteQueryMiss();
      return { kind: 'miss', query: cleanInput, suggestions: await buildSuggestions() };
    }

    // Re-key onto unified devId lock once resolved so by-model, by-id, seed, and bot cannot race on the same phone.
    if (redis && lockAcquired && !args.forceRefresh) {
      const resolvedDevId = getDeviceId(targetDeviceUrl);
      if (resolvedDevId) {
        const idLockKey = `lock:specs:id:${resolvedDevId}`;
        const idLockAcquired =
          (await redis.set(idLockKey, lockToken, { nx: true, ex: 25 }).catch(() => null)) === 'OK';
        if (idLockAcquired) {
          await releaseTokenLock(redis, lockKey, lockToken);
          lockKeyRef = idLockKey;
        } else {
          const waitDeadline = Math.min(Date.now() + 6_000, startTime + TOTAL_BUDGET_MS);
          let waitDelay = 300;
          while (Date.now() < waitDeadline && !args.signal.aborted) {
            await sleep(Math.min(waitDelay, waitDeadline - Date.now()));
            waitDelay = Math.min(waitDelay * 2, 1000);
            const polled = await readCachedPayload(targetDeviceUrl);
            if (polled.status === 'hit') {
              if (!payloadContradictsQuery(cleanInput, polled.payload)) {
                await redis.set(urlMapKey, targetDeviceUrl, { ex: ttlWithJitter(URL_MAP_TTL_SEC) }).catch(() => {});
                return { kind: 'hit', payload: polled.payload };
              }
              break;
            }
            const retriedLock =
              (await redis.set(idLockKey, lockToken, { nx: true, ex: 25 }).catch(() => null)) === 'OK';
            if (retriedLock) {
              await releaseTokenLock(redis, lockKey, lockToken);
              lockKeyRef = idLockKey;
              break;
            }
          }
        }
      }
    }

    if (redis && !args.forceRefresh) {
      const rechecked = await readCachedPayload(targetDeviceUrl);
      if (rechecked.status === 'hit') {
        if (payloadContradictsQuery(cleanInput, rechecked.payload)) {
          if (payloadContradictsCodeQuery(cleanInput, rechecked.payload)) {
            const fallbackHit = await trySiteSearchFallback(targetDeviceUrl);
            if (fallbackHit) return { kind: 'hit', payload: fallbackHit };
          }
          await redis.del(urlMapKey).catch(() => {});
          await noteCodeMiss();
          return { kind: 'miss', query: cleanInput, suggestions: await buildSuggestions() };
        }
        await redis.set(urlMapKey, targetDeviceUrl, { ex: URL_MAP_TTL_SEC }).catch(() => {});
        return { kind: 'hit', payload: rechecked.payload };
      }
    }

    if (args.signal.aborted) {
      return { kind: 'extract_failed', source_url: targetDeviceUrl ?? '' };
    }

    console.info(`[Extraction] Fetching: ${targetDeviceUrl}`);
    const extraction = await extractDeviceSpecs(targetDeviceUrl, args.signal, { redis });

    if (!extraction.specifications || !passesSanity(extraction.specifications)) {
      return { kind: 'extract_failed', source_url: targetDeviceUrl };
    }

    const payload = buildSpecsPayload({
      cleanInput,
      matchedDeviceName,
      extraction,
      targetDeviceUrl,
      suggestImage,
      startedAt: startTime,
    });

    if (redis) {
      // Filed under its own devId either way; writeSpecsCache itself
      // refuses the query binding when the codes contradict it.
      await writeSpecsCache(redis, payload, targetDeviceUrl);
    }

    if (payloadContradictsQuery(cleanInput, payload)) {
      if (payloadContradictsCodeQuery(cleanInput, payload)) {
        const fallbackHit = await trySiteSearchFallback(targetDeviceUrl);
        if (fallbackHit) return { kind: 'hit', payload: fallbackHit };
      }
      if (redis) await redis.del(urlMapKey).catch(() => {});
      await noteCodeMiss();
      return { kind: 'miss', query: cleanInput, suggestions: await buildSuggestions() };
    }

    return { kind: 'hit', payload };
  } finally {
    if (redis && lockAcquired) {
      await releaseTokenLock(redis, lockKeyRef, lockToken);
    }
  }
}

/**
 * Direct lookup by catalog devId (devicebot ?id= and frontend index-row
 * enrichment). The catalog entry already knows the exact device page URL,
 * so this skips fuzzy name discovery entirely: cache check by devId, lock by
 * devId, extract from the built URL, NX-write under the same devId. That
 * guarantees a successful scrape is indexed under the id the catalog uses.
 */
export async function lookupSpecById(args: {
  entry: CatalogDevice;
  redis: Redis | null;
  signal: AbortSignal;
  rateLimit?: { ip: string; route: string; limit?: number } | null;
  startTime?: number;
}): Promise<LookupOutcome> {
  const redis = args.redis;
  const startTime = args.startTime ?? Date.now();
  const devId = String(args.entry.devId);
  const { url, image } = buildCatalogDeviceUrl(args.entry);
  const lockKey = `lock:specs:id:${devId}`;
  const lockToken = redis ? randomUUID() : '';
  let lockAcquired = false;

  async function readDirect(): Promise<SpecPayload | null> {
    if (!redis) return null;
    let cached: unknown = null;
    try {
      cached = await redis.get<unknown>(`specs:url:${devId}`);
    } catch {
      return null;
    }
    if (cached == null) return null;
    const parsed = parseCachedPayload(cached);
    if (isValidPayload(parsed)) {
      if (isPayloadStale(parsed.meta, parsed.specifications)) {
        return null;
      }
      await learnModelCodes(redis, parsed);
      return { ...parsed, cached: true };
    }
    await redis.del(`specs:url:${devId}`).catch(() => {});
    if (typeof redis.srem === 'function') {
      await redis.srem(SPECS_ENRICHED_SET, devId).catch(() => {});
    }
    const evictedName =
      isPlainObject(parsed) && typeof parsed.matched_device === 'string'
        ? parsed.matched_device
        : '';
    if (evictedName && typeof redis.zrem === 'function') {
      try {
        await redis.zrem('specs:index', `${evictedName.toLowerCase()}|${devId}`);
      } catch { /* index cleanup is best effort */ }
    }
    if (typeof redis.hdel === 'function') {
      try {
        await redis.hdel('specs:index_names', devId);
      } catch { /* index cleanup is best effort */ }
    }
    console.error('[Cache] Invalid cached payload evicted:', devId);
    return null;
  }

  try {
    const cachedHit = await readDirect();
    if (cachedHit) return { kind: 'hit', payload: cachedHit };

    if (args.rateLimit && redis) {
      const limited = await rateLimited(
        redis,
        args.rateLimit.ip,
        args.rateLimit.route,
        args.rateLimit.limit ?? 60
      );
      if (limited) return { kind: 'rate_limited' };
    }

    if (redis) {
      try {
        lockAcquired = (await redis.set(lockKey, lockToken, { nx: true, ex: 25 })) === 'OK';
      } catch (e) {
        console.error('[Lock] Redis acquire failed:', e);
        lockAcquired = false;
      }

      if (!lockAcquired) {
        console.info(`[Lock] Waiting for concurrent scrape by id: "${devId}"`);
        const deadline = Math.min(Date.now() + 10_000, startTime + TOTAL_BUDGET_MS);
        let delay = 300;
        while (Date.now() < deadline && !args.signal.aborted) {
          const remaining = deadline - Date.now();
          if (remaining <= 0) break;
          await sleep(Math.min(delay, remaining));
          delay = Math.min(delay * 2, 1000);
          const polled = await readDirect();
          if (polled) return { kind: 'hit', payload: polled };
          try {
            const reacquired = await redis.set(lockKey, lockToken, { nx: true, ex: 25 });
            if (reacquired === 'OK') {
              lockAcquired = true;
              break;
            }
          } catch (e) {
            console.error('[Lock] Redis acquire failed:', e);
            break;
          }
        }
        if (!lockAcquired) {
          if (args.signal.aborted) {
            return { kind: 'extract_failed', source_url: url };
          }
          return { kind: 'rate_limited' };
        }
      }
    }

    if (args.signal.aborted) {
      return { kind: 'extract_failed', source_url: url };
    }

    // One orchestrator-level retry on failure only: egress challenges and
    // generator hiccups are transient, and a second extraction attempt is
    // cheap insurance before surfacing extract_failed to the caller.
    let extraction: ExtractionResult | null = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      console.info(`[Extraction] Fetching by id ${devId}: ${url}`);
      extraction = await extractDeviceSpecs(url, args.signal, { redis });
      if (extraction.specifications && passesSanity(extraction.specifications)) break;
      if (args.signal.aborted) break;
      if (Date.now() - startTime > TOTAL_BUDGET_MS - 6_000) break;
    }

    if (!extraction || !extraction.specifications || !passesSanity(extraction.specifications)) {
      return { kind: 'extract_failed', source_url: url };
    }

    const payload = buildSpecsPayload({
      cleanInput: args.entry.fullName,
      matchedDeviceName: args.entry.fullName,
      extraction,
      targetDeviceUrl: url,
      suggestImage: image,
      startedAt: startTime,
    });

    if (redis) {
      const { written } = await writeSpecsCache(redis, payload, url, { nx: true });
      if (!written) {
        const raced = await readDirect();
        if (raced) return { kind: 'hit', payload: raced };
        return { kind: 'hit', payload: { ...payload, cached: true } };
      }
    }

    return { kind: 'hit', payload };
  } finally {
    if (redis && lockAcquired) {
      await releaseTokenLock(redis, lockKey, lockToken);
    }
  }
}

export function __resetLearnedDevIdsForTests(): void {
  // WeakMap entries clear automatically when each test's Redis mock is discarded.
}
