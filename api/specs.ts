import type { VercelRequest, VercelResponse } from '@vercel/node';
import { Redis } from '@upstash/redis';
import {
  syncPasswordFromRequest,
  timingSafeEqualStr,
  validateSyncAdminSession,
} from './_lib/auth.js';
import { clientIp, sendJsonWithEtag } from './_lib/http.js';
import { sanitizeDeviceToken } from './_lib/validate.js';
import { lookupSpecByModel } from './_lib/gsmarena.js';
import { verifiedInternalIp } from './_lib/internal-auth.js';

const TOTAL_BUDGET_MS = 20_000;

async function canForceRefresh(req: VercelRequest, redis: Redis | null): Promise<boolean> {
  const authHeader = req.headers.authorization;
  if (
    process.env.CRON_SECRET &&
    typeof authHeader === 'string' &&
    timingSafeEqualStr(authHeader, `Bearer ${process.env.CRON_SECRET}`)
  ) {
    return true;
  }
  const syncPw = process.env.SYNC_PASSWORD?.trim();
  const providedPw = syncPasswordFromRequest(req);
  if (syncPw && providedPw && timingSafeEqualStr(providedPw, syncPw)) {
    return true;
  }
  if (redis) {
    try {
      const session = await validateSyncAdminSession(req, redis);
      if (session.ok) return true;
    } catch { /* fall through to public cache mode */ }
  }
  return false;
}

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
    const requestedRefresh = req.query.refresh === '1';

    let redis: Redis | null = null;
    if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) {
      redis = Redis.fromEnv();
    }

    // Honor ?refresh=1 only for admin/cron callers; silently ignore for public clients so shipped APKs keep working.
    const forceRefresh = requestedRefresh ? await canForceRefresh(req, redis) : false;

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
      const cacheControl =
        outcome.payload.cached && !forceRefresh
          ? 'public, max-age=60, s-maxage=3600, stale-while-revalidate=86400'
          : 'no-store';
      const body = {
        ...outcome.payload,
        timing_ms: Date.now() - startTime,
        cached: outcome.payload.cached ?? false,
      };
      if (cacheControl !== 'no-store') {
        sendJsonWithEtag(req, res, 200, body, cacheControl, outcome.payload);
        return;
      }
      return res.status(200).json(body);
    }
    if (outcome.kind === 'miss') {
      return res.status(404).json({
        error: 'Device not found in GSMArena catalog',
        query: outcome.query,
        suggestions: outcome.suggestions,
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
