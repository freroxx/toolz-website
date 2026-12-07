import type { VercelRequest, VercelResponse } from '@vercel/node';
import { Redis } from '@upstash/redis';
import crypto from 'crypto';
import { applyPublicCors, methodGuard, sendError, sendJson } from './_lib/http.js';

const RELEASES_URL = 'https://api.github.com/repos/freroxx/toolz/releases?per_page=15';
const MANIFEST_URL = 'https://raw.githubusercontent.com/freroxx/toolz/master/update_manifest.json';
const CACHE_KEY = 'toolz:releases:cache:v1';
const CACHE_TTL_SEC = 300;

function getRedis(): Redis | null {
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) return null;
  return Redis.fromEnv();
}

function computeEtag(body: unknown): string {
  const hash = crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex').slice(0, 16);
  return `"${hash}"`;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  applyPublicCors(req, res);
  if ((req.method || '').toUpperCase() === 'OPTIONS') {
    return res.status(204).end();
  }
  if (!methodGuard(req, res, ['GET'])) return;

  const redis = getRedis();
  let cached: { releases: unknown[]; manifest: unknown | null; cachedAt: string } | null = null;

  if (redis) {
    try {
      cached = await redis.get(CACHE_KEY);
    } catch {
      /* ignore */
    }
  }

  if (cached) {
    const etag = computeEtag(cached);
    res.setHeader('ETag', etag);
    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }
    return sendJson(res, 200, cached, 'public, max-age=60, s-maxage=300, stale-while-revalidate=600');
  }

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'toolz-website/1.0',
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  try {
    const [relRes, manRes] = await Promise.all([
      fetch(RELEASES_URL, { headers }),
      fetch(MANIFEST_URL, { headers }),
    ]);

    if (!relRes.ok) {
      throw new Error(`GitHub releases returned ${relRes.status}`);
    }

    const releases = (await relRes.json()) as unknown[];
    const manifest = manRes.ok ? await manRes.json() : null;
    const payload = {
      releases,
      manifest,
      cachedAt: new Date().toISOString(),
    };

    if (redis) {
      await redis.set(CACHE_KEY, payload, { ex: CACHE_TTL_SEC }).catch(() => {});
    }

    const etag = computeEtag(payload);
    res.setHeader('ETag', etag);
    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }
    return sendJson(res, 200, payload, 'public, max-age=60, s-maxage=300, stale-while-revalidate=600');
  } catch (err) {
    return sendError(res, 502, 'Unable to fetch releases from GitHub', {
      detail: err instanceof Error ? err.message : 'unknown error',
    });
  }
}
