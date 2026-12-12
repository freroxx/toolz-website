import crypto from 'crypto';

/**
 * Timing-safe string comparison via fixed-length digests.
 * Admin sessions are server-side (Redis) in news-admin.ts / skins.ts;
 * this module intentionally holds no session issuance logic.
 */
export function timingSafeEqualStr(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

/**
 * Sync admin session cookie (mirrors the news-admin pattern): an HMAC-signed
 * token id stored server-side in Redis with a CSRF secret. Secret derives
 * from SYNC_SESSION_SECRET when set, else SYNC_PASSWORD. Six hour TTL.
 */
export const SYNC_ADMIN_COOKIE = 'sync_admin_session';
const SYNC_ADMIN_TTL_SEC = 6 * 3600;
const SYNC_ADMIN_SESSION_PREFIX = 'sync_admin_session:';

interface SyncSessionStore {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown, opts?: { ex?: number }): Promise<unknown>;
  del(key: string): Promise<unknown>;
  expire?(key: string, seconds: number): Promise<unknown>;
}

interface SyncSessionRequest {
  headers?: Record<string, string | string[] | undefined>;
}

interface SyncSessionResponse {
  setHeader(name: string, value: string): unknown;
}

function syncAdminSecret(): string {
  return process.env.SYNC_SESSION_SECRET || process.env.SYNC_PASSWORD || '';
}

function syncAdminMac(tokenId: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(tokenId).digest('hex');
}

function syncAdminCookieString(value: string, maxAge: number, req: SyncSessionRequest): string {
  const proto = String(req.headers?.['x-forwarded-proto'] ?? '');
  const hostHeader = req.headers?.host;
  const hostname = String(Array.isArray(hostHeader) ? hostHeader[0] ?? '' : hostHeader ?? '')
    .split(':')[0]
    .toLowerCase();
  const isLocal =
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname.endsWith('.localhost') ||
    process.env.NODE_ENV === 'development';
  const secure =
    !isLocal && (proto.includes('https') || process.env.NODE_ENV === 'production' || proto === '');
  return `${SYNC_ADMIN_COOKIE}=${value}; HttpOnly; ${secure ? 'Secure; ' : ''}SameSite=Strict; Path=/; Max-Age=${maxAge}`;
}

function parseSyncAdminCookie(req: SyncSessionRequest): { tokenId: string; mac: string } | null {
  const header = req.headers?.cookie;
  const raw = Array.isArray(header) ? header[0] : header;
  if (!raw) return null;
  for (const part of raw.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === SYNC_ADMIN_COOKIE) {
      const value = rest.join('=').trim();
      const dot = value.indexOf('.');
      if (dot <= 0) return null;
      return { tokenId: value.slice(0, dot), mac: value.slice(dot + 1) };
    }
  }
  return null;
}

export async function issueSyncAdminSession(
  req: SyncSessionRequest,
  res: SyncSessionResponse,
  redis: SyncSessionStore,
): Promise<string | null> {
  const secret = syncAdminSecret();
  if (!secret) return null;
  const tokenId = crypto.randomBytes(32).toString('hex');
  const mac = syncAdminMac(tokenId, secret);
  const csrf = crypto.randomBytes(16).toString('hex');
  await redis.set(
    `${SYNC_ADMIN_SESSION_PREFIX}${tokenId}`,
    JSON.stringify({ csrf }),
    { ex: SYNC_ADMIN_TTL_SEC },
  );
  res.setHeader('Set-Cookie', syncAdminCookieString(`${tokenId}.${mac}`, SYNC_ADMIN_TTL_SEC, req));
  return csrf;
}

export async function validateSyncAdminSession(
  req: SyncSessionRequest,
  redis: SyncSessionStore,
): Promise<{ ok: true; csrf: string } | { ok: false }> {
  const secret = syncAdminSecret();
  if (!secret) return { ok: false };
  const parsed = parseSyncAdminCookie(req);
  if (!parsed) return { ok: false };
  if (!timingSafeEqualStr(parsed.mac, syncAdminMac(parsed.tokenId, secret))) {
    return { ok: false };
  }
  let stored: unknown = null;
  try {
    stored = await redis.get(`${SYNC_ADMIN_SESSION_PREFIX}${parsed.tokenId}`);
  } catch {
    return { ok: false };
  }
  let parsedSession: unknown = stored;
  if (typeof stored === 'string') {
    try {
      parsedSession = JSON.parse(stored);
    } catch {
      return { ok: false };
    }
  }
  const csrf = (parsedSession as { csrf?: unknown } | null)?.csrf;
  if (typeof csrf !== 'string' || !csrf) return { ok: false };
  try {
    await redis.expire?.(`${SYNC_ADMIN_SESSION_PREFIX}${parsed.tokenId}`, SYNC_ADMIN_TTL_SEC);
  } catch { /* sliding refresh is best effort */ }
  return { ok: true, csrf };
}

export async function clearSyncAdminSession(
  req: SyncSessionRequest,
  res: SyncSessionResponse,
  redis: SyncSessionStore,
): Promise<void> {
  const parsed = parseSyncAdminCookie(req);
  if (parsed) {
    try {
      await redis.del(`${SYNC_ADMIN_SESSION_PREFIX}${parsed.tokenId}`);
    } catch { /* best effort */ }
  }
  res.setHeader('Set-Cookie', syncAdminCookieString('', 0, req));
}

export function syncAdminCsrfValid(req: SyncSessionRequest, expectedCsrf: string): boolean {
  const header = req.headers?.['x-csrf-token'];
  const value = Array.isArray(header) ? header[0] : header;
  return typeof value === 'string' && timingSafeEqualStr(value, expectedCsrf);
}

/**
 * Sync password from a JSON body {pw} or the X-Sync-Password header.
 * Header support lets plain GET calls (curl, cron-adjacent tooling)
 * authenticate without a request body. Returns '' when absent.
 */
export function syncPasswordFromRequest(req: {
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
}): string {
  const bodyPw = (req.body as { pw?: unknown } | null | undefined)?.pw;
  if (typeof bodyPw === 'string' && bodyPw.trim()) return bodyPw.trim();
  const headerPw = req.headers?.['x-sync-password'];
  const headerValue = Array.isArray(headerPw) ? headerPw[0] : headerPw;
  return typeof headerValue === 'string' ? headerValue.trim() : '';
}
