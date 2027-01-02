import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyPublicCors, methodGuard, sendJson } from './_lib/http.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  applyPublicCors(req, res);
  if ((req.method || '').toUpperCase() === 'OPTIONS') {
    return res.status(204).end();
  }
  if (!methodGuard(req, res, ['GET'])) return;

  return sendJson(
    res,
    200,
    {
      service: 'toolz-website-api',
      version: '5.0.0',
      endpoints: [
        { path: '/api/releases', method: 'GET', description: 'Cached GitHub releases and update manifest' },
        { path: '/api/spec', method: 'GET', description: 'Device specs catalog, search, manifest, delta, batch, facets, and sheet download (?action=...)' },
        { path: '/api/specs', method: 'GET', description: 'Single-device specs lookup with 404 suggestions (?model=...)' },
        { path: '/api/devicebot', method: 'GET', description: 'Device lookup by id, query, or brand catalog (JSON or HTML)' },
        { path: '/api/models', method: 'GET', description: 'AI model catalog' },
        { path: '/api/news', method: 'GET', description: 'Public Toolz news feed' },
        { path: '/api/news-rss', method: 'GET', description: 'RSS 2.0 feed for Toolz news' },
        { path: '/api/skins', method: 'GET/POST', description: 'Public skins feed and community submissions' },
      ],
    },
    'public, max-age=300, s-maxage=3600',
  );
}
