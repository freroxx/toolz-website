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
