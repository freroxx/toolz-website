import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createHash } from 'node:crypto';

export function clientIp(req: VercelRequest): string {
  // Prefer the edge-set x-real-ip; otherwise use the LAST X-Forwarded-For
  // entry (appended by the trusted edge). The first entry is client-supplied
  // and spoofable, which would defeat IP ban/rate-limit keying.
  const real = req.headers['x-real-ip'];
  const realStr = (Array.isArray(real) ? real[0] : real || '').trim();
  if (realStr) return realStr;
  const h = req.headers['x-forwarded-for'];
  const s = Array.isArray(h) ? h[0] : (h as string) || '';
  const parts = s.split(',').map((p) => p.trim()).filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1] : 'unknown';
}

/**
 * Reduce an IPv6 address to its /64 prefix for rate-limit and auth-failure
 * keys only. Most clients rotate addresses inside one /64, so keying on the
 * full address lets an attacker reset their budget per address. Tradeoff:
 * unrelated users who share a /64 (same ISP segment) also share one budget.
 * IPv4 and unparseable values pass through unchanged, so IPv4 keying and
 * the clientIp resolution order above are unaffected.
 */
export function bucketIp(ip: string): string {
  let s = String(ip || '').trim().toLowerCase();
  if (!s || s === 'unknown') return s || 'unknown';
  if (s.startsWith('[') && s.includes(']')) s = s.slice(1, s.indexOf(']'));
  const zone = s.indexOf('%');
  if (zone >= 0) s = s.slice(0, zone);
  if (!s.includes(':')) return s;
  // IPv4-mapped IPv6 keeps plain IPv4 keying.
  const mapped = s.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (mapped) return mapped[1];
  // Expand an embedded IPv4 tail (e.g. 64:ff9b::1.2.3.4) into two groups.
  const v4 = s.match(/(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (v4 && s.includes(':')) {
    const octets = v4[1].split('.').map(Number);
    if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return String(ip).trim();
    const hi = ((octets[0] << 8) | octets[1]).toString(16);
    const lo = ((octets[2] << 8) | octets[3]).toString(16);
    s = `${s.slice(0, s.length - v4[1].length)}${hi}:${lo}`;
  }
  if (s.includes(':::') || (s.startsWith(':') && !s.startsWith('::')) || (s.endsWith(':') && !s.endsWith('::'))) {
    return String(ip).trim();
  }
  const halves = s.split('::');
  if (halves.length > 2) return String(ip).trim();
  const head = halves[0] ? halves[0].split(':').filter(Boolean) : [];
  const rest = halves.length === 2 && halves[1] ? halves[1].split(':').filter(Boolean) : [];
  const missing = 8 - head.length - rest.length;
  if (missing < 0 || (halves.length === 1 && missing !== 0)) return String(ip).trim();
  const groups = [...head, ...Array(Math.max(missing, 0)).fill('0'), ...rest];
  if (groups.length !== 8 || groups.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return String(ip).trim();
  const prefix = groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16));
  return `${prefix.join(':')}::/64`;
}

export function computeEtag(body: unknown): string {
  const raw = typeof body === 'string' ? body : JSON.stringify(body);
  const digest = createHash('sha256').update(raw).digest('hex').slice(0, 16);
  return `"${digest}"`;
}

export function matchesIfNoneMatch(req: VercelRequest, etag: string): boolean {
  const header = req.headers['if-none-match'];
  const raw = Array.isArray(header) ? header.join(',') : header;
  if (!raw) return false;
  return raw
    .split(',')
    .map((part) => part.trim().replace(/^W\//, ''))
    .some((tag) => tag === '*' || tag === etag);
}

export function sendJsonWithEtag(
  req: VercelRequest,
  res: VercelResponse,
  status: number,
  body: unknown,
  cacheControl: string,
  etagSource?: unknown,
): void {
  const etag = computeEtag(etagSource !== undefined ? etagSource : body);
  res.setHeader('ETag', etag);
  res.setHeader('Cache-Control', cacheControl);
  if (status === 200 && matchesIfNoneMatch(req, etag)) {
    res.status(304).end();
    return;
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.status(status).json(body);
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
  // Always Vary on Origin so a cached no-ACAO response cannot be served to an
  // allowed origin (and vice versa).
  res.setHeader('Vary', 'Origin');
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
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
