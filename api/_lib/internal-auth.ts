import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Redis } from '@upstash/redis';

// Trusted server-to-self identity for internal fetches (api/spec calling
// /api/specs on the same deployment). The caller signs the end-user IP
// and model it wants rate-limiting attributed to; the callee verifies
// before trusting, so external clients cannot forge another user's
// bucket (or mint unlimited fresh buckets) without the server secret.
//
// Secret hygiene: ONLY the dedicated INTERNAL_AUTH_SECRET counts, and
// only when at least 32 chars after trimming. Human passwords and cron
// bearer tokens are never reused as HMAC keys here (a captured signed
// triple would otherwise be an offline oracle against them). With no
// usable secret both sides stay unsigned and callers fall back to the
// edge-derived client IP, exactly as before. Short skew (60s), model
// binding, and a single-use Redis nonce close the replay window.
const HEADER_IP = 'x-toolz-internal-ip';
const HEADER_TS = 'x-toolz-internal-ts';
const HEADER_SIG = 'x-toolz-internal-sig';
const MAX_SKEW_MS = 60 * 1000;
const PURPOSE = 'toolz-internal-spec';
const MIN_SECRET_LENGTH = 32;

function internalSecret(): string {
  const secret = (process.env.INTERNAL_AUTH_SECRET ?? '').trim();
  return secret.length >= MIN_SECRET_LENGTH ? secret : '';
}

function sign(secret: string, ip: string, model: string, ts: string): string {
  return createHmac('sha256', secret)
    .update(`${PURPOSE}:${ip}:${model}:${ts}`)
    .digest('hex');
}

export function hasInternalAuthSecret(): boolean {
  return internalSecret().length > 0;
}

export function signInternalSpecCall(
  ip: string,
  model: string,
  now: number = Date.now(),
): Record<string, string> {
  const secret = internalSecret();
  if (!secret || !ip) return {};
  const ts = String(now);
  return {
    [HEADER_IP]: ip,
    [HEADER_TS]: ts,
    [HEADER_SIG]: sign(secret, ip, model, ts),
  };
}

function headerValue(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): string {
  const value = headers[name];
  // Fail closed on ambiguous multi-value headers.
  if (Array.isArray(value)) return value.length === 1 ? (value[0] ?? '') : '';
  if (typeof value !== 'string') return '';
  return value.includes(',') ? '' : value;
}

export async function verifiedInternalIp(
  headers: Record<string, string | string[] | undefined>,
  model: string,
  redis?: Redis | null,
  now: number = Date.now(),
): Promise<string | null> {
  const secret = internalSecret();
  if (!secret) return null;
  const ip = headerValue(headers, HEADER_IP).trim();
  const ts = headerValue(headers, HEADER_TS).trim();
  const sig = headerValue(headers, HEADER_SIG).trim();
  if (!ip || !ts || !sig) return null;
  if (!/^\d{10,16}$/.test(ts)) return null;
  const tsMs = Number(ts);
  if (!Number.isFinite(tsMs) || Math.abs(now - tsMs) > MAX_SKEW_MS) return null;
  const expected = sign(secret, ip, model, ts);
  const givenBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (givenBuf.length !== expectedBuf.length) return null;
  if (!timingSafeEqual(givenBuf, expectedBuf)) return null;
  if (redis) {
    try {
      const claimed = await redis.set(`internal:nonce:${sig}`, '1', {
        nx: true,
        ex: 120,
      });
      if (claimed !== 'OK') return null;
    } catch {
      // Fail closed: without the nonce store a captured signature stays
      // replayable for its whole window. Callers fall back to the edge
      // IP bucket, which is the pre-signing behavior.
      return null;
    }
  }
  return ip;
}
