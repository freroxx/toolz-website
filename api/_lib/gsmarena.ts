import type { Redis } from '@upstash/redis';
import * as cheerio from 'cheerio';
import { createHash, randomUUID } from 'node:crypto';
import { rateLimited } from './ratelimit.js';

export interface SpecPayload {
  search_query: string;
  search_name: string;
  matched_device: string;
  source_url: string;
  image: string;
  specifications: Record<string, Record<string, string>>;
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
const DEFAULT_QUICKSEARCH_URL = 'https://www.gsmarena.com/quicksearch-82698.jpg';
const REDIS_QUICKSEARCH_URL_KEY = 'gsm:quicksearch_url';

const BUILTIN_MODEL_MAP: Record<string, string> = {
  'S928': 'Samsung Galaxy S24 Ultra', 'S926': 'Samsung Galaxy S24+', 'S921': 'Samsung Galaxy S24',
  'S918': 'Samsung Galaxy S23 Ultra', 'S916': 'Samsung Galaxy S23+', 'S911': 'Samsung Galaxy S23',
  'S908': 'Samsung Galaxy S22 Ultra', 'S906': 'Samsung Galaxy S22+', 'S901': 'Samsung Galaxy S22',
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
  'CAIMAN': 'Google Pixel 9 Pro', 'KOMODO': 'Google Pixel 9 Pro XL', 'TOKY': 'Google Pixel 9',

  '2201116SG': 'Xiaomi Poco X4 Pro 5G', '2201116SI': 'Xiaomi Poco X4 Pro 5G',
  '2312DRA50G': 'Redmi Note 13 Pro+', '2312DRA50C': 'Redmi Note 13 Pro+',
  '2407FPN8EG': 'Xiaomi 14T Pro', '2311DRK48G': 'Xiaomi Poco X6 Pro',
  '23127PN0CG': 'Xiaomi 14', '24031PN0DC': 'Xiaomi 14 Ultra',

  'CPH2581': 'OnePlus 12', 'CPH2609': 'OnePlus Nord 4', 'CPH2449': 'OnePlus 11', 'CPH2413': 'OnePlus 11R',
  'CPH2573': 'OnePlus 12R', 'CPH2493': 'OnePlus Nord 3', 'CPH2401': 'OnePlus 10T',
};

function samsungMarketName(letter: string, num: string): string | null {
  if (letter === 'S' && num.length === 3) {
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

export type FetchResult = { text: string | null; status: number | null; turnstile?: boolean };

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
  options?: { render?: boolean; timeoutMs?: number; forceProxy?: boolean; directOnly?: boolean }
): Promise<FetchResult> {
  const { render = false, timeoutMs = render ? 12_000 : 6_000, forceProxy = false, directOnly = false } = options ?? {};

  const proxyKeys = [
    process.env.SCRAPER_API_KEY,
    process.env.SCRAPER_API_KEY_1,
    process.env.SCRAPER_API_KEY_2,
  ].filter(Boolean) as string[];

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
      const text = await readCappedText(resp);
      if (text === null) return { text: null, status: resp.status };

      if (!resp.ok) return { text: null, status: resp.status };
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

  for (const key of proxyKeys) {
    const pUrl = new URL('https://api.scraperapi.com/');
    pUrl.searchParams.set('api_key', key);
    pUrl.searchParams.set('url', targetUrl);
    if (render) {
      pUrl.searchParams.set('render', 'true');
      pUrl.searchParams.set('premium', 'true');
    }
    const proxyRes = await doFetch(pUrl.toString(), true);
    if (proxyRes.text && !proxyRes.turnstile) return proxyRes;
    if (proxyRes.turnstile) sawTurnstile = true;

    if (proxyRes.turnstile && !render) {
      pUrl.searchParams.set('render', 'true');
      pUrl.searchParams.set('premium', 'true');
      const renderRes = await doFetch(pUrl.toString(), true);
      if (renderRes.text && !renderRes.turnstile) return renderRes;
      if (renderRes.turnstile) sawTurnstile = true;
    }
  }

  return sawTurnstile
    ? { text: null, status: lastStatus, turnstile: true }
    : { text: null, status: lastStatus };
}

function isValidCatalogShape(data: unknown): boolean {
  if (!Array.isArray(data)) return false;
  return (data.length >= 2 && Array.isArray(data[1])) || data.length > 1000;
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

  const cacheKey = `cache:gsm_quicksearch_catalog:${createHash('sha256').update(indexUrl).digest('hex').slice(0, 12)}`;

  if (redis && !opts?.forceRefresh) {
    try {
      const cached = await redis.get<string>(cacheKey);
      if (cached) {
        return typeof cached === 'string' ? JSON.parse(cached) : cached;
      }
    } catch { /* fall through to fetch */ }
  }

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
      await redis.set(cacheKey, JSON.stringify(data), { ex: CATALOG_TTL_SEC }).catch(() => {});
    }
    return data;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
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
    const [brandId, devId, modelName, keywords = '', imgFile = '', altName = ''] = dev;

    const devIdStr = fieldString(devId);
    const cleanModel = fieldString(modelName).trim();
    if (!devIdStr || !cleanModel) continue;

    const brandName = fieldString(brands[fieldString(brandId)]);
    const fullName = brandName ? `${brandName} ${cleanModel}`.trim() : cleanModel;
    const keywordsStr = fieldString(keywords);
    const imgStr = fieldString(imgFile);
    const altStr = fieldString(altName);
    const searchable = `${fullName} ${keywordsStr} ${altStr} ${imgStr}`.toLowerCase();

    catalog.push({
      devId: devIdStr,
      brand: brandName,
      model: cleanModel,
      fullName,
      searchable,
      img: imgStr,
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
  const imgSlug = entry.img.replace('.jpg', '').replace(/-thumb2|-new$/i, '');
  return {
    url: `https://www.gsmarena.com/${imgSlug}-${entry.devId}.php`,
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

function scoreCandidate(dev: CatalogDevice, cleanQ: string, tokens: string[]): number {
  const searchable = dev.searchable.toLowerCase();
  const candidateTokens = searchableTokenSet(searchable);
  for (const t of tokens) {
    if (/\d/.test(t) && !candidateTokens.has(t)) return 0;
  }
  if (!tokens.every((t) => searchable.includes(t))) return 0;

  const fullLower = dev.fullName.toLowerCase();
  let score = (tokens.filter((t) => searchable.includes(t)).length / tokens.length) * 100;

  if (cleanQ === fullLower) {
    score += 2000;
  } else if (fullLower.startsWith(cleanQ)) {
    score += 1000;
  } else if (fullLower.includes(cleanQ)) {
    score += 500;
  } else if (searchable.includes(cleanQ)) {
    score += 200;
  }

  const extraWords = Math.max(0, dev.model.split(/\s+/).length - tokens.length);
  score -= extraWords * 2;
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
  opts?: { catalog?: readonly CatalogDevice[] }
): Promise<{ url: string; matchedName: string; image: string } | null> {
  let catalog: readonly CatalogDevice[];
  if (opts?.catalog) {
    catalog = opts.catalog;
  } else {
    const rawCatalog = await getRawCatalog(redis);
    catalog = parseCatalogDevices(rawCatalog);
  }
  if (catalog.length === 0) return null;

  const cleanInput = inputQuery.trim();
  const candidateQueries: string[] = [];

  const upperRaw = cleanInput.toUpperCase();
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

  if (redis) {
    try {
      const lower = cleanInput.toLowerCase();
      const keysToCheck = [
        `device:${lower}`,
        `device:${lower.replace(/^(samsung|google|xiaomi|poco|redmi|oneplus|oppo|realme|motorola|apple)\s+/, '')}`,
        `device:${lower.split('/')[0]}`,
        `device:${lower.replace(/^(sm-|gt-|sch-|sgh-|sph-)/, '')}`,
      ];
      const uniqueKeys = [...new Set(keysToCheck)];
      const translations = await redis.mget<(string | null)[]>(...uniqueKeys);
      for (const t of translations) {
        if (t && typeof t === 'string' && t.trim().length >= 2) {
          candidateQueries.push(t.trim());
        }
      }
    } catch (e) {
      console.error('[Redis] Model translation lookup failed:', e);
    }
  }

  candidateQueries.push(cleanInput);

  const cleanPunctuation = cleanInput.replace(/[/:,#()[\]{}]/g, ' ').replace(/\s+/g, ' ').trim();
  if (cleanPunctuation !== cleanInput) {
    candidateQueries.push(cleanPunctuation);
  }

  const uniqueCandidates = [...new Set(candidateQueries.filter((q) => q && q.length >= 2))];

  let best: { match: QuicksearchMatch; score: number; candidate: string } | null = null;
  for (const q of uniqueCandidates) {
    const ranked = searchCatalogRanked(catalog, q, 1);
    if (ranked.length === 0) continue;
    const top = ranked[0];
    if (top.score >= 100 && (!best || top.score > best.score)) {
      best = { match: top.match, score: top.score, candidate: q };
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

  return null;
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
  if (img && !img.startsWith('http')) {
    img = `https://www.gsmarena.com/${img.replace(/^\//, '')}`;
  }
  img = img.replace(/^http:\/\//i, 'https://');

  $('#specs-list table').each((_, table) => {
    const ownIn = (root: unknown, selector: string) =>
      $(root as Parameters<typeof $>[0]).find(selector).filter((__, el) => $(el).closest('table').get(0) === table);
    const section = ownIn(table, 'th').first().text().trim();
    if (!section) return;

    const merged: Record<string, string> = { ...(specs[section] ?? {}) };
    let added = 0;
    $(table).find('tr').each((_, tr) => {
      if ($(tr).closest('table').get(0) !== table) return;
      const key = ownIn(tr, '.ttl').first().text().trim();
      const val = ownIn(tr, '.nfo').first().text().replace(/\s+/g, ' ').trim();
      if (key && val) {
        merged[key] = val;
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
  opts?: { directOnly?: boolean }
): Promise<ExtractionResult> {
  const directOnly = opts?.directOnly ?? false;
  let res = await fetchHtml(url, signal, { timeoutMs: 7_000, directOnly });
  let parsed: ExtractionResult | null = res.text && !res.turnstile ? parseSpecPage(res.text) : null;

  if (!hasSpecifications(parsed) && !directOnly && signal && !signal.aborted) {
    const retryRes = await fetchHtml(url, signal, { timeoutMs: 10_000, forceProxy: true, render: false });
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
  return {
    search_query: args.cleanInput,
    search_name: args.matchedDeviceName,
    matched_device: finalDeviceName,
    source_url: args.targetDeviceUrl,
    image: args.extraction.img || args.suggestImage || '',
    specifications: args.extraction.specifications ?? {},
    timing_ms: Date.now() - args.startedAt,
    cached: false,
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidPayload(payload: unknown): payload is SpecPayload {
  if (!isPlainObject(payload)) return false;
  if (typeof payload.matched_device !== 'string' || !payload.matched_device.trim()) return false;
  if (!isPlainObject(payload.specifications)) return false;
  return Object.values(payload.specifications).some(
    (section) => isPlainObject(section) && Object.keys(section).length > 0
  );
}

function passesSanity(specs: Record<string, Record<string, string>>): boolean {
  return (
    Object.values(specs).filter(
      (section) => section && typeof section === 'object' && Object.keys(section).length > 0
    ).length >= 2
  );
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

export async function writeSpecsCache(
  redis: Redis,
  payload: SpecsPayloadAlias,
  targetDeviceUrl: string,
  opts?: { nx?: boolean }
): Promise<void> {
  const deviceId = getDeviceId(targetDeviceUrl);
  const pipe = redis.pipeline();

  if (deviceId) {
    if (opts?.nx) {
      pipe.set(`specs:url:${deviceId}`, JSON.stringify(payload), { nx: true });
    } else {
      pipe.set(`specs:url:${deviceId}`, JSON.stringify(payload));
    }
  }

  const searchQuery = typeof payload.search_query === 'string' ? payload.search_query : '';
  if (searchQuery) {
    pipe.set(`url_map:${searchQuery.toLowerCase()}`, targetDeviceUrl, { ex: URL_MAP_TTL_SEC });
  }

  const matchedDevice = typeof payload.matched_device === 'string' ? payload.matched_device : '';
  if (matchedDevice && matchedDevice.toLowerCase() !== searchQuery.toLowerCase()) {
    pipe.set(`url_map:${matchedDevice.toLowerCase()}`, targetDeviceUrl, { ex: URL_MAP_TTL_SEC });
  }

  if (deviceId && matchedDevice) {
    pipe.zadd('specs:index', { score: 0, member: `${matchedDevice.toLowerCase()}|${deviceId}` });
    pipe.hset('specs:index_names', { [deviceId]: matchedDevice });
  }

  await pipe.exec().catch((e) => console.error('[Cache] Pipeline write failed:', e));
}

export async function scanKeys(redis: Redis, pattern: string): Promise<string[]> {
  const out = new Set<string>();
  let cursor = '0';
  for (let i = 0; i < 10_000; i++) {
    const res = (await redis.scan(cursor, { match: pattern, count: 1000 })) as unknown;
    if (!Array.isArray(res) || res.length < 2) break;
    const next = String(res[0]);
    const batch = res[1];
    if (Array.isArray(batch)) {
      for (const entry of batch) {
        if (typeof entry === 'string' && entry) {
          out.add(entry);
        } else if (entry && typeof entry === 'object' && typeof (entry as { key?: unknown }).key === 'string') {
          out.add((entry as { key: string }).key);
        }
      }
    }
    if (!next || next === '0' || next === cursor) break;
    cursor = next;
  }
  return [...out];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
  const lockToken = redis ? randomUUID() : '';
  let lockAcquired = false;
  let targetDeviceUrl: string | null = null;
  let matchedDeviceName = cleanInput;
  let suggestImage = '';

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
      return { status: 'hit', payload: { ...payload, cached: true } };
    }
    await redis.del(`specs:url:${deviceId}`).catch(() => {});
    console.error('[Cache] Invalid cached payload evicted:', deviceId);
    return { status: 'invalid' };
  }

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
              return { kind: 'hit', payload: cachedRead.payload };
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

    if (redis) {
      let acquireFailed = false;
      try {
        lockAcquired = (await redis.set(lockKey, lockToken, { nx: true, ex: 25 })) === 'OK';
      } catch (e) {
        console.error('[Lock] Redis acquire failed:', e);
        acquireFailed = true;
        lockAcquired = false;
      }

      if (!lockAcquired && !acquireFailed) {
        console.info(`[Lock] Waiting for concurrent scrape: "${cleanInput}"`);
        const deadline = Math.min(Date.now() + 10_000, startTime + TOTAL_BUDGET_MS);
        let delay = 300;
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

    if (!targetDeviceUrl) {
      const discovery = await discoverDeviceUrl(cleanInput, redis);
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
      let suggestions: Suggestion[] = [];
      try {
        const rawCatalog = await getRawCatalog(redis);
        const catalog = parseCatalogDevices(rawCatalog);
        if (catalog.length > 0) {
          suggestions = searchCatalogRanked(catalog, cleanInput, 5)
            .filter((entry) => entry.score > 0)
            .map((entry) => ({
              name: entry.match.matchedName,
              model: entry.match.matchedName,
              source_url: entry.match.matchedUrl,
              image: entry.match.image,
            }));
        }
      } catch {
        suggestions = [];
      }
      return { kind: 'miss', query: cleanInput, suggestions };
    }

    if (redis && !args.forceRefresh) {
      const rechecked = await readCachedPayload(targetDeviceUrl);
      if (rechecked.status === 'hit') {
        await redis.set(urlMapKey, targetDeviceUrl, { ex: URL_MAP_TTL_SEC }).catch(() => {});
        return { kind: 'hit', payload: rechecked.payload };
      }
    }

    console.info(`[Extraction] Fetching: ${targetDeviceUrl}`);
    const extraction = await extractDeviceSpecs(targetDeviceUrl, args.signal);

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
      await writeSpecsCache(redis, payload, targetDeviceUrl);
    }

    return { kind: 'hit', payload };
  } finally {
    if (redis && lockAcquired) {
      try {
        const current = await redis.get<string>(lockKey);
        if (current === lockToken) {
          await redis.del(lockKey);
        }
      } catch { /* lock release is best effort */ }
    }
  }
}
