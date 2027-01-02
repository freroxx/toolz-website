import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockedLookup = vi.fn();

vi.mock('@upstash/redis', () => ({
  Redis: { fromEnv: () => mockRedisInstance },
}));

let mockRedisInstance: Record<string, unknown> = {};

vi.mock('../../api/_lib/gsmarena.js', async () => {
  const actual = await vi.importActual<typeof import('../../api/_lib/gsmarena.js')>(
    '../../api/_lib/gsmarena.js',
  );
  return {
    ...actual,
    lookupSpecByModel: (...args: unknown[]) => mockedLookup(...args),
    getRawCatalog: vi.fn(async () => [
      { 1: 'Nothing', 2: 'Samsung' },
      [
        [1, 13649, 'Phone (3a) Pro', '', 'nothing-phone-3a-pro-new.jpg', ''],
        [2, 12548, 'Galaxy A05', '', 'samsung-galaxy-a05.jpg', ''],
      ],
    ]),
  };
});

import specsHandler from '../../api/specs.js';
import specHandler from '../../api/spec.js';

function makeRes() {
  const res = {
    statusCode: 0,
    headers: {} as Record<string, string>,
    body: null as unknown,
    setHeader(name: string, value: string) {
      res.headers[name.toLowerCase()] = value;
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
    send(payload: unknown) {
      res.body = payload;
      return res;
    },
    end() {
      return res;
    },
  };
  return res;
}

describe('api/specs.ts v2 contract', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://redis.example.com');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'tok');
    vi.stubEnv('CRON_SECRET', 'super-cron-secret');
    mockRedisInstance = {
      set: async () => 'OK',
      get: async () => null,
      incr: async () => 1,
      expire: async () => 1,
    };
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('silently ignores refresh=1 for unauthenticated callers and emits ETag on cached hits', async () => {
    mockedLookup.mockResolvedValue({
      kind: 'hit',
      payload: {
        search_query: 'Pixel 8',
        search_name: 'Google Pixel 8',
        matched_device: 'Google Pixel 8',
        source_url: 'https://www.gsmarena.com/google-pixel-8-2001.php',
        image: '',
        specifications: { Display: { Type: 'OLED' } },
        cached: true,
      },
    });
    const res = makeRes();
    await specsHandler(
      { method: 'GET', headers: {}, query: { model: 'Pixel 8', refresh: '1' } } as never,
      res as never,
    );
    expect(res.statusCode).toBe(200);
    expect(res.headers.etag).toMatch(/^"[0-9a-f]{16}"$/);
    expect(mockedLookup.mock.calls[0][0].forceRefresh).toBe(false);

    const res304 = makeRes();
    await specsHandler(
      {
        method: 'GET',
        headers: { 'if-none-match': res.headers.etag },
        query: { model: 'Pixel 8' },
      } as never,
      res304 as never,
    );
    expect(res304.statusCode).toBe(304);
  });

  it('honors refresh=1 with CRON_SECRET bearer', async () => {
    mockedLookup.mockResolvedValue({
      kind: 'hit',
      payload: {
        search_query: 'Pixel 8',
        search_name: 'Google Pixel 8',
        matched_device: 'Google Pixel 8',
        source_url: 'https://www.gsmarena.com/google-pixel-8-2001.php',
        image: '',
        specifications: { Display: { Type: 'OLED' } },
        cached: false,
      },
    });
    const res = makeRes();
    await specsHandler(
      {
        method: 'GET',
        headers: { authorization: 'Bearer super-cron-secret' },
        query: { model: 'Pixel 8', refresh: '1' },
      } as never,
      res as never,
    );
    expect(res.statusCode).toBe(200);
    expect(mockedLookup.mock.calls[0][0].forceRefresh).toBe(true);
  });

  it('includes suggestions on 404 responses', async () => {
    mockedLookup.mockResolvedValue({
      kind: 'miss',
      query: 'A059P',
      suggestions: [
        {
          name: 'Nothing Phone (3a) Pro',
          model: 'Nothing Phone (3a) Pro',
          source_url: 'https://www.gsmarena.com/nothing_phone_(3a)_pro-13649.php',
          image: '',
        },
      ],
    });
    const res = makeRes();
    await specsHandler(
      { method: 'GET', headers: {}, query: { model: 'A059P' } } as never,
      res as never,
    );
    expect(res.statusCode).toBe(404);
    expect((res.body as { suggestions: unknown[] }).suggestions).toHaveLength(1);
  });
});

describe('api/spec.ts folded offline actions', () => {
  const sheet1 = {
    search_query: 'Nothing Phone (3a) Pro',
    search_name: 'Nothing Phone (3a) Pro',
    matched_device: 'Nothing Phone (3a) Pro',
    source_url: 'https://www.gsmarena.com/nothing_phone_(3a)_pro-13649.php',
    image: '',
    specifications: { Misc: { Models: 'A059P' } },
    meta: { updatedAt: 1000 },
  };
  const sheet2 = {
    search_query: 'Samsung Galaxy A05',
    search_name: 'Samsung Galaxy A05',
    matched_device: 'Samsung Galaxy A05',
    source_url: 'https://www.gsmarena.com/samsung-galaxy-a05-12548.php',
    image: '',
    specifications: { Misc: { Models: 'SM-A055F' } },
    meta: { updatedAt: 2000 },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://redis.example.com');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'tok');
    const store = new Map<string, string>([
      ['specs:url:13649', JSON.stringify(sheet1)],
      ['specs:url:12548', JSON.stringify(sheet2)],
    ]);
    mockRedisInstance = {
      get: async (k: string) => store.get(k) ?? null,
      mget: async (...keys: string[]) => keys.map((k) => store.get(k) ?? null),
      incr: async () => 1,
      expire: async () => 1,
      zcard: async () => 2,
      scan: async () => ['0', ['specs:url:12548', 'specs:url:13649']],
    };
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('serves manifest, facets, batch, download, and delta actions', async () => {
    const manifestRes = makeRes();
    await specHandler({ method: 'GET', headers: {}, query: { action: 'manifest' } } as never, manifestRes as never);
    expect(manifestRes.statusCode).toBe(200);
    expect((manifestRes.body as { schemaVersion: number }).schemaVersion).toBe(2);

    const facetsRes = makeRes();
    await specHandler({ method: 'GET', headers: {}, query: { action: 'facets' } } as never, facetsRes as never);
    expect(facetsRes.statusCode).toBe(200);
    expect((facetsRes.body as { totalCatalog: number }).totalCatalog).toBe(2);

    const batchRes = makeRes();
    await specHandler(
      { method: 'GET', headers: {}, query: { action: 'batch', ids: '13649,99999' } } as never,
      batchRes as never,
    );
    expect(batchRes.statusCode).toBe(200);
    const batchBody = batchRes.body as { count: number; missingIds: string[] };
    expect(batchBody.count).toBe(1);
    expect(batchBody.missingIds).toEqual(['99999']);

    const downloadRes = makeRes();
    await specHandler(
      { method: 'GET', headers: {}, query: { action: 'download', devId: '13649' } } as never,
      downloadRes as never,
    );
    expect(downloadRes.statusCode).toBe(200);
    expect(downloadRes.headers['content-disposition']).toContain('nothing-phone-3a-pro-13649.json');

    const deltaRes = makeRes();
    await specHandler(
      { method: 'GET', headers: {}, query: { action: 'delta', since: '1500' } } as never,
      deltaRes as never,
    );
    expect(deltaRes.statusCode).toBe(200);
    const deltaBody = deltaRes.body as { count: number; items: Array<{ devId: string }> };
    expect(deltaBody.count).toBe(1);
    expect(deltaBody.items[0].devId).toBe('12548');
  });

  it('rejects unknown action with 400', async () => {
    const res = makeRes();
    await specHandler({ method: 'GET', headers: {}, query: { action: 'bogus' } } as never, res as never);
    expect(res.statusCode).toBe(400);
  });
});
