import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Redis } from '@upstash/redis';
import { signInternalSpecCall, verifiedInternalIp } from '../../api/_lib/internal-auth.js';

const SECRET = '0123456789abcdef0123456789abcdef';
const T0 = 1_700_000_000_000;

function fakeRedis() {
  const claimed = new Set<string>();
  return {
    claimed,
    set: vi.fn(async (key: string) => {
      if (claimed.has(key)) return null;
      claimed.add(key);
      return 'OK';
    }),
  } as unknown as Redis & { claimed: Set<string> };
}

describe('internal spec call signing', () => {
  beforeEach(() => {
    vi.stubEnv('INTERNAL_AUTH_SECRET', SECRET);
    vi.stubEnv('CRON_SECRET', '');
    vi.stubEnv('SYNC_PASSWORD', '');
    vi.stubEnv('SYNC_SESSION_SECRET', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('round-trips a signed caller IP and model', async () => {
    const headers = signInternalSpecCall('203.0.113.9', 'Pixel 8', T0);
    await expect(verifiedInternalIp(headers, 'Pixel 8', null, T0)).resolves.toBe('203.0.113.9');
  });

  it('rejects tampered IP, tampered model, and tampered timestamp', async () => {
    const headers = signInternalSpecCall('203.0.113.9', 'Pixel 8', T0);
    await expect(
      verifiedInternalIp({ ...headers, 'x-toolz-internal-ip': '198.51.100.7' }, 'Pixel 8', null, T0),
    ).resolves.toBeNull();
    await expect(verifiedInternalIp(headers, 'Pixel 9', null, T0)).resolves.toBeNull();
    await expect(
      verifiedInternalIp({ ...headers, 'x-toolz-internal-ts': String(T0 + 1000) }, 'Pixel 8', null, T0),
    ).resolves.toBeNull();
  });

  it('enforces the 60s skew window', async () => {
    const headers = signInternalSpecCall('203.0.113.9', 'Pixel 8', T0);
    await expect(verifiedInternalIp(headers, 'Pixel 8', null, T0 + 59_000)).resolves.toBe('203.0.113.9');
    await expect(verifiedInternalIp(headers, 'Pixel 8', null, T0 + 61_000)).resolves.toBeNull();
  });

  it('rejects signatures made with a different secret', async () => {
    const headers = signInternalSpecCall('203.0.113.9', 'Pixel 8', T0);
    vi.stubEnv('INTERNAL_AUTH_SECRET', 'fedcba9876543210fedcba9876543210');
    await expect(verifiedInternalIp(headers, 'Pixel 8', null, T0)).resolves.toBeNull();
  });

  it('consumes the nonce: a replayed triple verifies once', async () => {
    const headers = signInternalSpecCall('203.0.113.9', 'Pixel 8', T0);
    const redis = fakeRedis();
    await expect(verifiedInternalIp(headers, 'Pixel 8', redis, T0)).resolves.toBe('203.0.113.9');
    await expect(verifiedInternalIp(headers, 'Pixel 8', redis, T0)).resolves.toBeNull();
  });

  it('fails closed when the nonce store throws', async () => {
    const headers = signInternalSpecCall('203.0.113.9', 'Pixel 8', T0);
    const broken = {
      set: vi.fn(async () => {
        throw new Error('redis down');
      }),
    } as unknown as Redis;
    await expect(verifiedInternalIp(headers, 'Pixel 8', broken, T0)).resolves.toBeNull();
  });

  it('rejects malformed timestamps and ambiguous headers', async () => {
    const headers = signInternalSpecCall('203.0.113.9', 'Pixel 8', T0);
    for (const ts of ['1.7e12', '0x18bc', '1700000000.5', 'soon', '123']) {
      await expect(
        verifiedInternalIp({ ...headers, 'x-toolz-internal-ts': ts }, 'Pixel 8', null, T0),
      ).resolves.toBeNull();
    }
    await expect(
      verifiedInternalIp({ ...headers, 'x-toolz-internal-ip': ['203.0.113.9', '198.51.100.7'] }, 'Pixel 8', null, T0),
    ).resolves.toBeNull();
    await expect(
      verifiedInternalIp({ ...headers, 'x-toolz-internal-ip': '203.0.113.9, 198.51.100.7' }, 'Pixel 8', null, T0),
    ).resolves.toBeNull();
  });

  it('signs IPv6 caller IPs verbatim', async () => {
    const headers = signInternalSpecCall('2001:db8::1', 'Pixel 8', T0);
    await expect(verifiedInternalIp(headers, 'Pixel 8', null, T0)).resolves.toBe('2001:db8::1');
  });

  it('stays unsigned without a dedicated secret, even when SYNC_PASSWORD is set', async () => {
    vi.stubEnv('INTERNAL_AUTH_SECRET', '');
    vi.stubEnv('SYNC_PASSWORD', 'admin-pw-secret-that-is-long-enough-1234');
    vi.stubEnv('CRON_SECRET', 'cron-secret-that-is-also-long-enough-1234');
    expect(signInternalSpecCall('203.0.113.9', 'Pixel 8', T0)).toEqual({});
    await expect(
      verifiedInternalIp({ 'x-toolz-internal-ip': '203.0.113.9' }, 'Pixel 8', null, T0),
    ).resolves.toBeNull();
  });

  it('treats a short secret as no secret', async () => {
    vi.stubEnv('INTERNAL_AUTH_SECRET', 'too-short');
    expect(signInternalSpecCall('203.0.113.9', 'Pixel 8', T0)).toEqual({});
  });
});
