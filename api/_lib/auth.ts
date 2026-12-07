import type { VercelRequest, VercelResponse } from '@vercel/node';
import crypto from 'crypto';

export type AdminScope = 'news' | 'skins';

const IDLE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const ABS_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

interface SessionPayload {
  scope: AdminScope;
  iat: number;
  last: number;
  csrf: string;
}

export function cookieNameForScope(scope: AdminScope, isProd: boolean): string {
  const base = scope === 'news' ? 'toolz_news_admin' : 'toolz_skins_admin';
  return isProd ? `__Host-${base}` : base;
}

export function isProdRequest(req: VercelRequest): boolean {
  const proto = String(req.headers['x-forwarded-proto'] || '');
  return process.env.VERCEL === '1' || proto === 'https';
}

export function parseCookies(req: VercelRequest): Record<string, string> {
  const out: Record<string, string> = {};
  const raw = req.headers.cookie;
  if (!raw) return out;
  for (const part of String(raw).split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function signPayload(payloadB64: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
}

export function createSessionToken(scope: AdminScope, secret: string): { token: string; csrf: string } {
  const now = Date.now();
  const csrf = crypto.randomBytes(18).toString('base64url');
  const payload: SessionPayload = { scope, iat: now, last: now, csrf };
  const b64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  return { token: `${b64}.${signPayload(b64, secret)}`, csrf };
}

export function verifySessionToken(
  token: string | undefined,
  scope: AdminScope,
  secret: string,
): SessionPayload | null {
  if (!token || !secret) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [b64, sig] = parts;
  const expected = signPayload(b64, secret);
  if (!timingSafeEqualStr(sig, expected)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8')) as SessionPayload;
    if (parsed.scope !== scope) return null;
    const now = Date.now();
    if (now - parsed.iat > ABS_TTL_MS) return null;
    if (now - parsed.last > IDLE_TTL_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function setSessionCookie(
  req: VercelRequest,
  res: VercelResponse,
  scope: AdminScope,
  token: string,
): void {
  const prod = isProdRequest(req);
  const name = cookieNameForScope(scope, prod);
  const flags = [
    `${name}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${Math.floor(ABS_TTL_MS / 1000)}`,
  ];
  if (prod) flags.push('Secure');
  res.setHeader('Set-Cookie', flags.join('; '));
}

export function clearSessionCookie(
  req: VercelRequest,
  res: VercelResponse,
  scope: AdminScope,
): void {
  const prod = isProdRequest(req);
  const name = cookieNameForScope(scope, prod);
  const flags = [`${name}=`, 'Path=/', 'HttpOnly', 'SameSite=Strict', 'Max-Age=0'];
  if (prod) flags.push('Secure');
  res.setHeader('Set-Cookie', flags.join('; '));
}

/** Header-only CSRF check (query-string CSRF is rejected). */
export function verifyCsrfHeader(req: VercelRequest, session: SessionPayload): boolean {
  const header = req.headers['x-csrf-token'];
  const token = Array.isArray(header) ? header[0] : header;
  if (!token || typeof token !== 'string') return false;
  return timingSafeEqualStr(token, session.csrf);
}
