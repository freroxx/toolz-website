import type { VercelRequest, VercelResponse } from '@vercel/node';
import { Redis } from '@upstash/redis';
import { clientIp } from './_lib/http.js';
import { sanitizeDeviceToken } from './_lib/validate.js';
import { lookupSpecByModel } from './_lib/gsmarena.js';
import { verifiedInternalIp } from './_lib/internal-auth.js';

/**
 * Device Specs API: thin handler over the GSMArena resolution pipeline in
 * api/_lib/gsmarena.ts (catalog discovery, spec extraction, Redis tiers).
 * App contract: response fields, statuses, wildcard CORS, and the 502
 * error/url/timing_ms shape stay byte-compatible with the previous handler.
 */

const TOTAL_BUDGET_MS = 20_000;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const startTime = Date.now();
  const controller = new AbortController();
  const budgetTimer = setTimeout(() => controller.abort(), TOTAL_BUDGET_MS);

  try {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') return res.status(200).end();
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method Not Allowed' });

    const rawQuery = req.query.model;
    if (!rawQuery || typeof rawQuery !== 'string') {
      return res.status(400).json({ error: "Missing or invalid 'model' query parameter" });
    }

    const sanitizedModel = sanitizeDeviceToken(rawQuery);
    if (sanitizedModel === null) {
      return res.status(400).json({ error: "Invalid 'model' query parameter" });
    }
    const cleanInput = sanitizedModel;
    const forceRefresh = req.query.refresh === '1';

    let redis: Redis | null = null;
    if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) {
      redis = Redis.fromEnv();
    }

    // Server-to-self calls (api/spec auto-enrichment) carry an HMAC-signed
    // end-user IP so their scrape attempts count against that user's
    // bucket instead of one shared bucket for every user. Unsigned calls
    // keep the edge-derived IP, and the signature cannot be forged without
    // the server secret.
    const rateLimitIp =
      (await verifiedInternalIp(req.headers, cleanInput, redis)) ?? clientIp(req);

    const outcome = await lookupSpecByModel({
      model: cleanInput,
      redis,
      signal: controller.signal,
      forceRefresh,
      rateLimit: redis ? { ip: rateLimitIp, route: 'specs', limit: 60 } : null,
      startTime,
    });

    if (outcome.kind === 'hit') {
      return res.status(200).json({
        ...outcome.payload,
        timing_ms: Date.now() - startTime,
        cached: outcome.payload.cached ?? false,
      });
    }
    if (outcome.kind === 'miss') {
      return res.status(404).json({
        error: 'Device not found in GSMArena catalog',
        query: outcome.query,
        timing_ms: Date.now() - startTime,
      });
    }
    if (outcome.kind === 'rate_limited') {
      return res.status(429).json({ error: 'Too many requests' });
    }
    return res.status(502).json({
      error: 'Failed to extract specifications from device page',
      url: outcome.source_url,
      timing_ms: Date.now() - startTime,
    });
  } catch (err) {
    console.error('[specs] Critical failure:', err);
    return res.status(500).json({ error: 'Internal Server Error' });
  } finally {
    clearTimeout(budgetTimer);
  }
}
