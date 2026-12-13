import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lookupSpecByModel } from '../../api/_lib/gsmarena.js';
import { signInternalSpecCall } from '../../api/_lib/internal-auth.js';

vi.mock('@upstash/redis', () => ({
  Redis: { fromEnv: () => ({ set: async () => 'OK' }) },
}));

vi.mock('../../api/_lib/gsmarena.js', () => ({
  lookupSpecByModel: vi.fn(async () => ({
    kind: 'hit',
    payload: {
      search_query: 'Pixel 8',
      search_name: 'Google Pixel 8',
      matched_device: 'Google Pixel 8',
      source_url: 'https://www.gsmarena.com/google-pixel-8-2001.php',
      image: '',
      specifications: { Display: { Type: 'OLED' } },
    },
  })),
}));

import handler from '../../api/specs.js';

const mockedLookup = vi.mocked(lookupSpecByModel);

function makeRes() {
  const res = {
    headers: {} as Record<string, string>,
    statusCode: 0,
    body: null as unknown,
    setHeader(name: string, value: string) {
      res.headers[name] = value;
      return res;
    },
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(payload: unknown) {
      res.body = payload;
      return res;
    },
    end() {
      return res;
    },
  };
  return res;
}

async function runWithHeaders(headers: Record<string, string>) {
  const req = {
    method: 'GET',
    query: { model: 'Pixel 8' },
    headers,
  };
  const res = makeRes();
  await handler(req as never, res as never);
  expect(res.statusCode).toBe(200);
  const args = mockedLookup.mock.calls[0]?.[0] as { rateLimit?: { ip: string } | null };
  return args.rateLimit?.ip;
}

describe('specs handler internal rate-limit identity', () => {
  beforeEach(() => {
    mockedLookup.mockClear();
    vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://mock-redis.invalid');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'mock-token');
    vi.stubEnv('INTERNAL_AUTH_SECRET', '0123456789abcdef0123456789abcdef');
    vi.stubEnv('CRON_SECRET', '');
    vi.stubEnv('SYNC_PASSWORD', '');
    vi.stubEnv('SYNC_SESSION_SECRET', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('attributes signed internal calls to the signed end-user IP', async () => {
    const ip = await runWithHeaders({
      ...signInternalSpecCall('203.0.113.9', 'Pixel 8'),
      'x-real-ip': '198.51.100.99',
    });
    expect(ip).toBe('203.0.113.9');
  });

  it('ignores a tampered internal IP and falls back to the edge IP', async () => {
    const signed = signInternalSpecCall('203.0.113.9', 'Pixel 8');
    const ip = await runWithHeaders({
      ...signed,
      'x-toolz-internal-ip': '192.0.2.55',
      'x-real-ip': '198.51.100.99',
    });
    expect(ip).toBe('198.51.100.99');
  });

  it('uses the edge IP for ordinary unsigned calls', async () => {
    const ip = await runWithHeaders({ 'x-real-ip': '198.51.100.99' });
    expect(ip).toBe('198.51.100.99');
  });
});
