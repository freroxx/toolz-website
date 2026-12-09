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

/** Collect keys with SCAN (same pattern as news.ts scanKeys), KEYS only as fallback. */
async function scanKeys(redis: Redis, pattern: string): Promise<string[]> {
  const r = redis as unknown as {
    scan?: (cursor: number, opts?: { match?: string; count?: number }) => Promise<unknown>;
    keys?: (p: string) => Promise<string[]>;
  };
  if (typeof r.scan === 'function') {
    const out: string[] = [];
    let cursor = 0;
    for (let i = 0; i < 1000; i++) {
      const res = (await r.scan(cursor, { match: pattern, count: 200 })) as unknown;
      let next = 0;
      let batch: string[] = [];
      if (Array.isArray(res) && res.length >= 2) {
        next = Number(res[0]);
        batch = (res[1] as string[]) ?? [];
      }
      out.push(...batch);
      if (!Number.isFinite(next) || next === 0) break;
      cursor = next;
    }
    return out;
  }
  if (typeof r.keys === 'function') return (await r.keys(pattern)) ?? [];
  return [];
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

  let redis: Redis | null = null;
  if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) {
    redis = Redis.fromEnv();
  }

  const ip = clientIp(req);
  if (await rateLimited(redis, ip, 'spec', 60)) {
    return sendError(res, 429, 'Too many requests');
  }

  let devices: SpecPayload[] = [];
  let totalInRedis = 0;
  let autoEnriched = false;

  try {
    if (redis) {
      const keys = await scanKeys(redis, 'specs:url:*');
      if (Array.isArray(keys) && keys.length > 0) {
        totalInRedis = keys.length;
        const rawPayloads = await redis.mget<unknown[]>(...keys);
        devices = rawPayloads
          .filter(Boolean)
          .map((p) => (typeof p === 'string' ? JSON.parse(p) : p) as SpecPayload)
          .filter((p) => p && p.matched_device && p.specifications);
      }
    }

    if (searchedModel && searchedModel.length >= 2) {
      const cleanQ = searchedModel.toLowerCase();
      let matched = devices.filter((dev) => {
        const title = (dev.matched_device || '').toLowerCase();
        const queryStr = (dev.search_query || '').toLowerCase();
        return title.includes(cleanQ) || queryStr.includes(cleanQ);
      });

      if (matched.length === 0) {
        // Never build the internal URL from Host/x-forwarded-proto headers:
        // both are attacker-controlled and would turn this into an SSRF to an
        // arbitrary host. VERCEL_URL is set by Vercel per deployment.
        const internalBase = `https://${process.env.VERCEL_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL || 'toolz-app.vercel.app'}`;
        const specsApiUrl = `${internalBase}/api/specs?model=${encodeURIComponent(searchedModel)}`;
        try {
          const fetchResp = await fetch(specsApiUrl);
          if (fetchResp.ok) {
            const newSpec = (await fetchResp.json()) as SpecPayload;
            if (newSpec && newSpec.specifications) {
              devices.unshift(newSpec);
              autoEnriched = true;
              totalInRedis += 1;
              matched = [newSpec];
            }
          }
        } catch {
          /* upstream lookup failed */
        }
      }

      if (matched.length > 0) {
        devices = matched;
      }
    }

    if (devices.length === 0 && !searchedModel) {
      const internalBase = `https://${process.env.VERCEL_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL || 'toolz-app.vercel.app'}`;
      for (const model of DEFAULT_SEED_MODELS) {
        try {
          const fetchResp = await fetch(`${internalBase}/api/specs?model=${encodeURIComponent(model)}`);
          if (fetchResp.ok) {
            const seedSpec = (await fetchResp.json()) as SpecPayload;
            if (seedSpec && seedSpec.specifications) {
              devices.push(seedSpec);
            }
          }
        } catch {
          /* ignore seed failure */
        }
      }
      totalInRedis = devices.length;
    }

    return sendJson(
      res,
      200,
      {
        totalInRedis,
        count: devices.length,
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
