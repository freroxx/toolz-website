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
