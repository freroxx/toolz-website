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
import { mgetChunked } from './_lib/redis-utils.js';
import {
  buildCatalogDeviceUrl,
  getRawCatalog,
  isValidPayload,
  lookupSpecById,
  lookupSpecByModel,
  parseCatalogDevices,
  type CatalogDevice,
  type LookupOutcome,
} from './_lib/gsmarena.js';
import type { SpecPayload } from './_lib/gsmarena.js';
import { sanitizeDeviceToken } from './_lib/validate.js';

let cachedCatalogRef: unknown = null;
let cachedCatalogById = new Map<string, CatalogDevice>();

function getCatalogByIdMap(rawCatalog: unknown, entries: CatalogDevice[]): Map<string, CatalogDevice> {
  if (rawCatalog !== null && rawCatalog === cachedCatalogRef && cachedCatalogById.size === entries.length) {
    return cachedCatalogById;
  }
  const map = new Map<string, CatalogDevice>();
  for (const entry of entries) {
    const id = String(entry.devId);
    if (id && !map.has(id)) map.set(id, entry);
  }
  cachedCatalogRef = rawCatalog;
  cachedCatalogById = map;
  return map;
}
const INDEX_EXAMPLES = [
  '/api/devicebot?q=Samsung Galaxy S24 Ultra',
  '/api/devicebot?q=SM-S928B&format=html',
  '/api/devicebot?id=12771',
];

const PAGE_STYLE = `
:root { color-scheme: light dark; --bg: #f7f8fa; --surface: #ffffff; --text: #1b1f24; --muted: #5b6572; --accent: #0b57d0; --border: #d9dee6; }
@media (prefers-color-scheme: dark) { :root { --bg: #121418; --surface: #1c2026; --text: #e8ebef; --muted: #a7b0bc; --accent: #8ab4f8; --border: #343c47; } }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--text); font-family: system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; line-height: 1.6; }
main { max-width: 880px; margin: 0 auto; padding: 48px 20px 72px; }
h1 { font-size: 2rem; line-height: 1.25; margin: 0 0 16px; font-weight: 650; }
h2 { font-size: 1.25rem; line-height: 1.35; margin: 0 0 12px; font-weight: 600; }
p { margin: 0 0 12px; }
a { color: var(--accent); text-decoration: underline; text-underline-offset: 2px; }
.query, .meta { color: var(--muted); }
.spec-group { background: var(--surface); border: 1px solid var(--border); border-radius: 16px; padding: 20px 24px; margin: 20px 0; }
dl { margin: 0; }
.row { display: grid; grid-template-columns: 220px 1fr; gap: 16px; padding: 10px 0; border-top: 1px solid var(--border); }
.row:first-child { border-top: 0; padding-top: 0; }
dt { font-weight: 600; color: var(--muted); }
dd { margin: 0; overflow-wrap: anywhere; }
footer { margin-top: 40px; padding-top: 20px; border-top: 1px solid var(--border); color: var(--muted); }
form { display: flex; flex-wrap: wrap; gap: 12px; align-items: end; margin: 24px 0 32px; }
.field { display: flex; flex-direction: column; gap: 6px; flex: 1 1 260px; }
label { font-weight: 600; }
input[type="text"] { padding: 10px 12px; border: 1px solid var(--border); border-radius: 10px; background: var(--surface); color: var(--text); font: inherit; }
button { padding: 10px 18px; border: 0; border-radius: 999px; background: var(--accent); color: #ffffff; font: inherit; font-weight: 600; cursor: pointer; }
@media (prefers-color-scheme: dark) { button { color: #0b1220; } }
@media (max-width: 640px) { main { padding: 32px 16px 56px; } .row { grid-template-columns: 1fr; gap: 2px; } .spec-group { padding: 16px 18px; } }
`;

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Scraped URLs are rendered as links only over https. Anything else
// (javascript:, data:, protocol-relative) degrades to plain text.
function safeHttpsUrl(value: unknown): string | null {
  const url = String(value ?? '').trim();
  return /^https:\/\//i.test(url) ? url : null;
}

function pageShell(title: string, body: string): string {
  return (
    '<!doctype html>\n' +
    '<html lang="en">\n' +
    '<head>\n' +
    '<meta charset="utf-8">\n' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    `<title>${escapeHtml(title)}</title>\n` +
    `<style>${PAGE_STYLE}</style>\n` +
    '</head>\n' +
    '<body>\n' +
    '<main>\n' +
    body +
    '\n</main>\n' +
    '</body>\n' +
    '</html>\n'
  );
}

function sendHtml(res: VercelResponse, html: string, status = 200) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  return res.status(status).send(html);
}

function renderErrorHtml(
  message: string,
  suggestions: Array<{ name: string; model: string }> = [],
): string {
  const parts: string[] = [`<h1>${escapeHtml(message)}</h1>`];
  if (suggestions.length > 0) {
    const items = suggestions
      .map((suggestion) => {
        const model = suggestion.model || suggestion.name;
        const href = `/api/devicebot?q=${encodeURIComponent(model)}&format=html`;
        return `<li><a href="${escapeHtml(href)}">${escapeHtml(suggestion.name || model)}</a></li>`;
      })
      .join('\n');
    parts.push(`<h2>Suggestions</h2>\n<ul>\n${items}\n</ul>`);
  }
  parts.push('<footer><p><a href="/specs">All Toolz devices</a></p></footer>');
  return pageShell(message, parts.join('\n'));
}

function sendHtmlError(
  res: VercelResponse,
  status: number,
  message: string,
  suggestions: Array<{ name: string; model: string }> = [],
) {
  return sendHtml(res, renderErrorHtml(message, suggestions), status);
}

function gsmarenaHttpsUrl(value: unknown): string | null {
  const url = safeHttpsUrl(value);
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.hostname === 'gsmarena.com' || parsed.hostname.endsWith('.gsmarena.com')) {
      return url;
    }
  } catch { /* fall through to plain text */ }
  return null;
}

function renderIndexHtml(): string {
  const examples = INDEX_EXAMPLES.map(
    (example) =>
      `<li><a href="${escapeHtml(example)}">${escapeHtml(example)}</a></li>`,
  ).join('\n');
  const body =
    '<h1>Devicebot</h1>\n' +
    '<p>Look up specifications for a single device by model name or model token.</p>\n' +
    '<form action="/api/devicebot" method="get">\n' +
    '<div class="field"><label for="q">Device model</label>' +
    '<input type="text" id="q" name="q"></div>\n' +
    '<input type="hidden" name="format" value="html">\n' +
    '<button type="submit">Look up device</button>\n' +
    '</form>\n' +
    '<h2>Examples</h2>\n' +
    `<ul>\n${examples}\n</ul>`;
  return pageShell('Devicebot', body);
}

function renderHitHtml(payload: SpecPayload, timingMs: number): string {
  const title = `${payload.matched_device} specifications`;
  const parts: string[] = [`<h1>${escapeHtml(title)}</h1>`];
  if (payload.search_query) {
    parts.push(`<p class="query">Query: ${escapeHtml(payload.search_query)}</p>`);
  }
  if (payload.search_name && payload.search_name !== payload.search_query) {
    parts.push(`<p class="query">Matched as: ${escapeHtml(payload.search_name)}</p>`);
  }
  parts.push(
    `<p class="meta">Cached: ${payload.cached ? 'yes' : 'no'} &middot; Response time: ${escapeHtml(String(timingMs))} ms</p>`,
  );
  const sourceHref = gsmarenaHttpsUrl(payload.source_url);
  parts.push(
    sourceHref
      ? `<p>Source: <a href="${escapeHtml(sourceHref)}">GSMArena</a></p>`
      : `<p>Source: GSMArena</p>`,
  );
  if (payload.image && payload.image.trim().length > 0) {
    const imageHref = safeHttpsUrl(payload.image);
    parts.push(
      imageHref
        ? `<p>Device image: <a href="${escapeHtml(imageHref)}">${escapeHtml(imageHref)}</a></p>`
        : `<p>Device image: ${escapeHtml(payload.image.trim())}</p>`,
    );
  }
  for (const [section, rows] of Object.entries(payload.specifications ?? {})) {
    const rowHtml = Object.entries(rows ?? {})
      .map(
        ([key, value]) =>
          `<div class="row"><dt>${escapeHtml(key)}</dt><dd>${escapeHtml(value)}</dd></div>`,
      )
      .join('\n');
    parts.push(
      `<section class="spec-group"><h2>${escapeHtml(section)}</h2><dl>${rowHtml}</dl></section>`,
    );
  }
  parts.push(
    '<footer><p>Specifications indexed from GSMArena via Toolz cache. ' +
      '<a href="/specs">All Toolz devices</a></p></footer>',
  );
  return pageShell(title, parts.join('\n'));
}

interface BrandDeviceEntry {
  devId: string;
  name: string;
  image: string;
  sourceUrl: string;
  enriched: boolean;
}

function renderBrandHtml(
  brand: string,
  total: number,
  enrichedInPage: number,
  devices: BrandDeviceEntry[],
): string {
  const title = `${brand} phones`;
  const rows = devices
    .map((d) => {
      const href = `/api/devicebot?id=${encodeURIComponent(d.devId)}&format=html`;
      const status = d.enriched ? 'Spec sheet loaded' : 'Spec sheet not loaded yet';
      return `<div class="row"><dt><a href="${escapeHtml(href)}">${escapeHtml(d.name)}</a></dt><dd>${status}</dd></div>`;
    })
    .join('\n');
  const body =
    `<h1>${escapeHtml(title)}</h1>` +
    `<p class="meta">${total} devices from ${escapeHtml(brand)} in the catalog &middot; ${enrichedInPage} with spec sheets on this page</p>` +
    `<section class="spec-group"><dl>${rows}</dl></section>` +
    '<footer><p>Specifications indexed from GSMArena via Toolz cache. ' +
    '<a href="/specs">All Toolz devices</a></p></footer>';
  return pageShell(title, body);
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  applyPublicCors(req, res);
  if ((req.method || '').toUpperCase() === 'OPTIONS') {
    return res.status(204).end();
  }
  if (!methodGuard(req, res, ['GET'])) return;

  const startTime = Date.now();

  const rawFormat = req.query.format;
  let format: 'json' | 'html' = 'json';
  if (rawFormat !== undefined) {
    if (rawFormat === 'html') {
      format = 'html';
    } else if (rawFormat === 'json') {
      format = 'json';
    } else {
      return sendError(res, 400, 'Invalid format parameter');
    }
  }

  const rawQ = req.query.q;
  if (Array.isArray(rawQ)) {
    if (format === 'html') return sendHtmlError(res, 400, 'Invalid device query');
    return sendError(res, 400, 'Invalid device query');
  }
  const hasQ = typeof rawQ === 'string' && rawQ.trim().length > 0;

  // Direct lookup by GSMArena catalog id (used by /specs index-row
  // enrichment). Takes precedence over q when valid.
  const rawId = req.query.id;
  if (Array.isArray(rawId)) {
    if (format === 'html') return sendHtmlError(res, 400, 'Invalid device id');
    return sendError(res, 400, 'Invalid device id');
  }
  const idValue = typeof rawId === 'string' ? rawId.trim() : '';
  const hasId = idValue.length > 0;
  if (hasId && !/^\d{1,10}$/.test(idValue)) {
    if (format === 'html') return sendHtmlError(res, 400, 'Invalid device id');
    return sendError(res, 400, 'Invalid device id');
  }

  if (!hasQ && !hasId) {
    if (format === 'html') {
      return sendHtml(res, renderIndexHtml());
    }
    return sendJson(
      res,
      200,
      {
        name: 'devicebot',
        description:
          'Single device specification lookup. Responses reuse the /api/specs payload shape.',
        usage: 'GET /api/devicebot?q=Samsung Galaxy S24 Ultra',
        parameters: {
          q: 'Device model token, 2 to 80 characters. URLs and HTML characters are rejected. A single brand word such as samsung lists that brand instead of one device.',
          id: 'GSMArena numeric device id from the catalog. Takes precedence over q.',
          limit: 'Brand mode page size, 1 to 100, default 20.',
          offset: 'Brand mode page offset, default 0.',
          format: 'json (default) or html',
        },
        examples: INDEX_EXAMPLES,
        attribution: 'Specifications indexed from GSMArena via Toolz cache.',
      },
      'public, max-age=30, s-maxage=120, stale-while-revalidate=300',
    );
  }

  const sanitizedRaw = hasId ? '' : sanitizeDeviceToken(rawQ);
  if (!hasId && (!sanitizedRaw || sanitizedRaw.trim().length < 2)) {
    if (format === 'html') return sendHtmlError(res, 400, 'Invalid device query');
    return sendError(res, 400, 'Invalid device query');
  }
  const sanitized = sanitizedRaw ?? '';

  let redis: Redis | null = null;
  if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) {
    redis = Redis.fromEnv();
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);

  // Brand mode: a single-token alphabetic q that exactly matches a catalog
  // brand (for example "samsung") lists that brand's phones instead of
  // running a single-device lookup. Bounded on-demand enrichment fills
  // spec sheets for not-yet-indexed entries in the requested page.
  let brandEntries: CatalogDevice[] | null = null;
  let brandCanon = '';
  if (!hasId && /^[a-z]+$/i.test(sanitized.trim())) {
    try {
      const catalog = parseCatalogDevices(await getRawCatalog(redis));
      const target = sanitized.trim().toLowerCase();
      const match = catalog.find(
        (e) => String(e.brand ?? '').toLowerCase() === target,
      );
      if (match) {
        brandCanon = String(match.brand);
        brandEntries = catalog
          .filter((e) => String(e.brand ?? '').toLowerCase() === target)
          .sort((a, b) => {
            const an = String(a.fullName).toLowerCase();
            const bn = String(b.fullName).toLowerCase();
            if (an < bn) return -1;
            if (an > bn) return 1;
            return String(a.devId) < String(b.devId) ? -1 : 1;
          });
      }
    } catch {
      brandEntries = null;
    }
  }

  try {
    if (brandEntries) {
      const rawLimit = req.query.limit;
      const rawOffset = req.query.offset;
      if (Array.isArray(rawLimit) || Array.isArray(rawOffset)) {
        return sendError(res, 400, 'Invalid pagination parameter');
      }
      const parsedLimit = Number.parseInt(String(rawLimit ?? ''), 10);
      const limit = Number.isFinite(parsedLimit)
        ? Math.min(100, Math.max(1, parsedLimit))
        : 20;
      const parsedOffset = Number.parseInt(String(rawOffset ?? ''), 10);
      const offset = Number.isFinite(parsedOffset)
        ? Math.max(0, parsedOffset)
        : 0;
      const total = brandEntries.length;
      const page = brandEntries.slice(offset, offset + limit);
      const cachedPayloads: Array<SpecPayload | null> = page.map(() => null);
      if (redis && page.length > 0) {
        try {
          const keys = page.map((e) => `specs:url:${String(e.devId)}`);
          const rawVals = await mgetChunked<unknown>(redis, keys, 100);
          rawVals.forEach((cachedRaw, idx) => {
            if (cachedRaw == null) return;
            try {
              const parsedCached =
                typeof cachedRaw === 'string' ? JSON.parse(cachedRaw) : cachedRaw;
              if (isValidPayload(parsedCached)) {
                cachedPayloads[idx] = { ...parsedCached, cached: true };
              }
            } catch { /* treat unreadable entry as uncached */ }
          });
        } catch { /* fall through to per-entry enrichment */ }
      }
      const devices: Array<Record<string, unknown>> = [];
      let enrichedThisRequest = 0;
      let consecutiveFailures = 0;
      let stopEnriching = false;
      for (let i = 0; i < page.length; i += 1) {
        const entry = page[i];
        const devId = String(entry.devId);
        let enrichedPayload: SpecPayload | null = cachedPayloads[i] ?? null;
        if (!enrichedPayload && !stopEnriching) {
          const elapsed = Date.now() - startTime;
          if (enrichedThisRequest >= 10 || elapsed > 12_000) {
            stopEnriching = true;
          } else {
            const byId = await lookupSpecById({
              entry,
              redis,
              signal: controller.signal,
              rateLimit: redis
                ? { ip: clientIp(req), route: 'specs', limit: 60 }
                : null,
              startTime,
            });
            if (byId.kind === 'hit') {
              enrichedPayload = byId.payload;
              if (!byId.payload.cached) enrichedThisRequest += 1;
              consecutiveFailures = 0;
            } else if (byId.kind === 'extract_failed') {
              consecutiveFailures += 1;
              if (consecutiveFailures >= 2) stopEnriching = true;
            } else {
              stopEnriching = true;
            }
          }
        }
        if (enrichedPayload) {
          devices.push({
            ...enrichedPayload,
            devId,
            name: enrichedPayload.matched_device,
            enriched: true,
          });
        } else {
          const built = buildCatalogDeviceUrl(entry);
          devices.push({
            devId,
            name: entry.fullName,
            image: built.image,
            source_url: built.url,
            enriched: false,
          });
        }
      }
      const enrichedInPage = devices.filter((d) => d.enriched === true).length;
      if (format === 'html') {
        return sendHtml(
          res,
          renderBrandHtml(
            brandCanon,
            total,
            enrichedInPage,
            devices.map((d) => ({
              devId: String(d.devId),
              name: String(d.name),
              image: String(d.image ?? ''),
              sourceUrl: String(d.source_url ?? ''),
              enriched: d.enriched === true,
            })),
          ),
        );
      }
      return sendJson(res, 200, {
        brand: brandCanon,
        mode: 'brand',
        total,
        offset,
        limit,
        enriched: enrichedInPage,
        enrichedThisRequest,
        complete: offset + page.length >= total,
        devices,
      });
    }

    let outcome: LookupOutcome;
    if (hasId) {
      const catalogRaw = await getRawCatalog(redis);
      const catalogEntries = parseCatalogDevices(catalogRaw);
      const entry = getCatalogByIdMap(catalogRaw, catalogEntries).get(idValue);
      if (!entry) {
        const missTiming = Date.now() - startTime;
        if (format === 'html') {
          return sendHtmlError(res, 404, 'Device not found in GSMArena catalog', []);
        }
        return sendJson(res, 404, {
          error: 'Device not found in GSMArena catalog',
          query: idValue,
          suggestions: [],
          timing_ms: missTiming,
        });
      }
      outcome = await lookupSpecById({
        entry,
        redis,
        signal: controller.signal,
        rateLimit: redis
          ? { ip: clientIp(req), route: 'specs', limit: 60 }
          : null,
        startTime,
      });
    } else {
      outcome = await lookupSpecByModel({
        model: sanitized,
        redis,
        signal: controller.signal,
        rateLimit: redis
          ? { ip: clientIp(req), route: 'specs', limit: 60 }
          : null,
        startTime,
      });
    }
    const timingMs = Date.now() - startTime;
    switch (outcome.kind) {
      case 'hit': {
        if (format === 'html') {
          return sendHtml(res, renderHitHtml(outcome.payload, timingMs));
        }
        const body = {
          ...outcome.payload,
          timing_ms: timingMs,
          cached: outcome.payload.cached ?? false,
        };
        if (outcome.payload.cached) {
          sendJsonWithEtag(
            req,
            res,
            200,
            body,
            'public, max-age=60, s-maxage=3600, stale-while-revalidate=86400',
            outcome.payload,
          );
          return;
        }
        return sendJson(res, 200, body);
      }
      case 'miss':
        if (format === 'html') {
          return sendHtmlError(
            res,
            404,
            'Device not found in GSMArena catalog',
            outcome.suggestions,
          );
        }
        return sendJson(res, 404, {
          error: 'Device not found in GSMArena catalog',
          query: outcome.query,
          suggestions: outcome.suggestions,
          timing_ms: timingMs,
        });
      case 'extract_failed':
        if (format === 'html') {
          return sendHtmlError(
            res,
            502,
            'Failed to extract specifications from device page',
          );
        }
        return sendJson(res, 502, {
          error: 'Failed to extract specifications from device page',
          source_url: outcome.source_url,
          timing_ms: timingMs,
        });
      case 'rate_limited':
        res.setHeader('Retry-After', '60');
        if (format === 'html') return sendHtmlError(res, 429, 'Too many requests');
        return sendError(res, 429, 'Too many requests');
    }
    return sendError(res, 500, 'Device lookup failed');
  } catch (err) {
    console.error('[devicebot] Lookup failed:', err);
    return sendError(res, 500, 'Internal Server Error');
  } finally {
    clearTimeout(timeout);
  }
}
