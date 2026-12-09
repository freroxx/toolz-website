import type { VercelRequest, VercelResponse } from '@vercel/node';

export function clientIp(req: VercelRequest): string {
  const h = req.headers['x-forwarded-for'];
  const s = Array.isArray(h) ? h[0] : (h as string) || '';
  return s.split(',')[0].trim() || 'unknown';
}

export function sendJson(
  res: VercelResponse,
  status: number,
  body: unknown,
  cacheControl = 'no-store',
): void {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', cacheControl);
  res.status(status).json(body);
}

export function sendError(
  res: VercelResponse,
  status: number,
  message: string,
  extra?: Record<string, unknown>,
): void {
  sendJson(res, status, { error: message, ...(extra ?? {}) }, 'no-store');
}

export function methodGuard(
  req: VercelRequest,
  res: VercelResponse,
  allowed: readonly string[],
): boolean {
  const method = (req.method || 'GET').toUpperCase();
  if (!allowed.includes(method)) {
    res.setHeader('Allow', allowed.join(', '));
    sendError(res, 405, 'Method not allowed');
    return false;
  }
  return true;
}

const ALLOWED_ORIGINS = new Set([
  'https://toolz-app.vercel.app',
  'http://localhost:8080',
  'http://localhost:5173',
  'http://127.0.0.1:8080',
]);

/** Public read-only routes: explicit origin allowlist when Origin is present. */
export function applyPublicCors(req: VercelRequest, res: VercelResponse): void {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

/**
 * Admin routes: never emit wildcard CORS and reject cross-origin preflight.
 * Returns true if the request was handled (e.g. OPTIONS) and caller should return.
 */
export function guardAdminOrigin(req: VercelRequest, res: VercelResponse): boolean {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
  const fwdHost = typeof req.headers['x-forwarded-host'] === 'string' ? req.headers['x-forwarded-host'] : '';
  const host = fwdHost || (typeof req.headers.host === 'string' ? req.headers.host : '');
  const sameHostOrigin =
    origin &&
    (origin === `https://${host}` ||
      origin === `http://${host}` ||
      ALLOWED_ORIGINS.has(origin));

  if (origin && !sameHostOrigin) {
    sendError(res, 403, 'Cross-origin request rejected');
    return true;
  }

  if ((req.method || '').toUpperCase() === 'OPTIONS') {
    if (origin && !sameHostOrigin) {
      sendError(res, 403, 'Cross-origin preflight rejected');
      return true;
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-CSRF-Token');
    res.status(204).end();
    return true;
  }

  return false;
}
