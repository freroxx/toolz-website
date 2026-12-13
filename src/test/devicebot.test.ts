import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../api/_lib/gsmarena.js', () => ({
  lookupSpecByModel: vi.fn(),
  lookupSpecById: vi.fn(),
  getRawCatalog: vi.fn(),
  parseCatalogDevices: vi.fn(),
  buildCatalogDeviceUrl: vi.fn((entry: { devId: string }) => ({
    url: `https://www.gsmarena.com/device-${entry.devId}.php`,
    image: 'https://fdn2.gsmarena.com/vv/bigpic/device.jpg',
  })),
  isValidPayload: vi.fn(() => true),
}));

import handler from '../../api/devicebot';
import {
  getRawCatalog,
  lookupSpecById,
  lookupSpecByModel,
  parseCatalogDevices,
} from '../../api/_lib/gsmarena.js';
import type { CatalogDevice, SpecPayload } from '../../api/_lib/gsmarena';

const mockedLookup = vi.mocked(lookupSpecByModel);
const mockedLookupById = vi.mocked(lookupSpecById);
const mockedGetRawCatalog = vi.mocked(getRawCatalog);
const mockedParseCatalog = vi.mocked(parseCatalogDevices);

interface MockRes {
  statusCode: number;
  headers: Record<string, string>;
  jsonBody: unknown;
  textBody: string;
  setHeader(name: string, value: string): MockRes;
  status(code: number): MockRes;
  json(body: unknown): MockRes;
  send(body: string): MockRes;
  end(): MockRes;
}

function makeRes(): MockRes {
  const res: MockRes = {
    statusCode: 0,
    headers: {},
    jsonBody: undefined,
    textBody: '',
    setHeader(name: string, value: string) {
      this.headers[name.toLowerCase()] = value;
      return this;
    },
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(body: unknown) {
      this.jsonBody = body;
      return this;
    },
    send(body: string) {
      this.textBody = body;
      return this;
    },
    end() {
      return this;
    },
  };
  return res;
}

function makeReq(overrides: Record<string, unknown> = {}) {
  return {
    method: 'GET',
    headers: {} as Record<string, string>,
    query: {} as Record<string, unknown>,
    body: undefined,
    ...overrides,
  };
}

async function run(reqOverrides: Record<string, unknown> = {}) {
  const req = makeReq(reqOverrides);
  const res = makeRes();
  await handler(req as never, res as never);
  return { req, res };
}

function hitPayload(overrides: Partial<SpecPayload> = {}): SpecPayload {
  return {
    search_query: 'Pixel 8',
    search_name: 'Google Pixel 8',
    matched_device: 'Google Pixel 8',
    source_url: 'https://www.gsmarena.com/google-pixel-8-2001.php',
    image: '',
    specifications: {
      Network: { Technology: 'GSM / LTE / 5G' },
      Display: { Type: 'OLED' },
    },
    timing_ms: 9999,
    cached: false,
    ...overrides,
  };
}

describe('devicebot handler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedLookup.mockReset();
    mockedLookupById.mockReset();
    mockedGetRawCatalog.mockReset();
    mockedParseCatalog.mockReset();
    vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('GET without q returns the JSON index and does not call lookup', async () => {
    const { res } = await run();
    expect(res.statusCode).toBe(200);
    const body = res.jsonBody as { name: string; examples: unknown };
    expect(body.name).toBe('devicebot');
    expect(Array.isArray(body.examples)).toBe(true);
    expect(res.headers['content-type']).toContain('application/json');
    expect(mockedLookup).not.toHaveBeenCalled();
  });

  it('GET format=html without q returns the HTML form with no script tag', async () => {
    const { res } = await run({ query: { format: 'html' } });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.textBody).toContain('<form action="/api/devicebot"');
    expect(res.textBody.toLowerCase()).not.toContain('<script');
    expect(mockedLookup).not.toHaveBeenCalled();
  });

  it('GET format=xml returns 400', async () => {
    const { res } = await run({ query: { format: 'xml' } });
    expect(res.statusCode).toBe(400);
    expect(res.jsonBody).toEqual({ error: 'Invalid format parameter' });
    expect(mockedLookup).not.toHaveBeenCalled();
  });

  it('GET with a one character q returns 400', async () => {
    const { res } = await run({ query: { q: 'x' } });
    expect(res.statusCode).toBe(400);
    expect(res.jsonBody).toEqual({ error: 'Invalid device query' });
    expect(mockedLookup).not.toHaveBeenCalled();
  });

  it('GET with an array q returns 400', async () => {
    const { res } = await run({ query: { q: ['Pixel 8', 'Pixel 9'] } });
    expect(res.statusCode).toBe(400);
    expect(res.jsonBody).toEqual({ error: 'Invalid device query' });
    expect(mockedLookup).not.toHaveBeenCalled();
  });

  it('POST returns 405', async () => {
    const { res } = await run({ method: 'POST', query: { q: 'Pixel 8' } });
    expect(res.statusCode).toBe(405);
    expect(res.jsonBody).toEqual({ error: 'Method not allowed' });
    expect(res.headers.allow).toBe('GET');
    expect(mockedLookup).not.toHaveBeenCalled();
  });

  it('mocked hit returns 200 with timing_ms overwritten and cached false passthrough', async () => {
    mockedLookup.mockResolvedValue({ kind: 'hit', payload: hitPayload({ cached: false }) });
    const { res } = await run({ query: { q: 'Pixel 8' } });
    expect(res.statusCode).toBe(200);
    const body = res.jsonBody as SpecPayload;
    expect(body.matched_device).toBe('Google Pixel 8');
    expect(typeof body.timing_ms).toBe('number');
    expect(body.timing_ms).not.toBe(9999);
    expect(body.cached).toBe(false);
    expect(mockedLookup).toHaveBeenCalledTimes(1);
    const arg = (mockedLookup.mock.calls[0] as unknown[])[0] as {
      model: string;
      redis: unknown;
    };
    expect(arg.model).toBe('Pixel 8');
    expect(arg.redis).toBeNull();
  });

  it('mocked hit returns 200 with cached true passthrough', async () => {
    mockedLookup.mockResolvedValue({ kind: 'hit', payload: hitPayload({ cached: true }) });
    const { res } = await run({ query: { q: 'Pixel 8' } });
    expect(res.statusCode).toBe(200);
    const body = res.jsonBody as SpecPayload;
    expect(body.cached).toBe(true);
    expect(typeof body.timing_ms).toBe('number');
    expect(body.timing_ms).not.toBe(9999);
  });

  it('mocked miss returns 404 with suggestions verbatim', async () => {
    const suggestions = [
      {
        name: 'Google Pixel 8',
        model: 'Pixel 8',
        source_url: 'https://www.gsmarena.com/google-pixel-8-2001.php',
        image: '',
      },
    ];
    mockedLookup.mockResolvedValue({ kind: 'miss', query: 'Pixel 88', suggestions });
    const { res } = await run({ query: { q: 'Pixel 88' } });
    expect(res.statusCode).toBe(404);
    const body = res.jsonBody as { error: string; query: string; suggestions: unknown; timing_ms: unknown };
    expect(body.error).toBe('Device not found in GSMArena catalog');
    expect(body.query).toBe('Pixel 88');
    expect(body.suggestions).toEqual(suggestions);
    expect(typeof body.timing_ms).toBe('number');
  });

  it('mocked extract_failed returns 502 with source_url', async () => {
    mockedLookup.mockResolvedValue({
      kind: 'extract_failed',
      source_url: 'https://www.gsmarena.com/google-pixel-8-2001.php',
    });
    const { res } = await run({ query: { q: 'Pixel 8' } });
    expect(res.statusCode).toBe(502);
    const body = res.jsonBody as { error: string; source_url: string };
    expect(body.error).toBe('Failed to extract specifications from device page');
    expect(body.source_url).toBe('https://www.gsmarena.com/google-pixel-8-2001.php');
  });

  it('mocked rate_limited returns 429 with Retry-After 60', async () => {
    mockedLookup.mockResolvedValue({ kind: 'rate_limited' });
    const { res } = await run({ query: { q: 'Pixel 8' } });
    expect(res.statusCode).toBe(429);
    expect(res.jsonBody).toEqual({ error: 'Too many requests' });
    expect(res.headers['retry-after']).toBe('60');
  });

  it('mocked unknown outcome returns 500 Device lookup failed', async () => {
    mockedLookup.mockResolvedValue({ kind: 'unknown' } as never);
    const { res } = await run({ query: { q: 'Pixel 8' } });
    expect(res.statusCode).toBe(500);
    expect(res.jsonBody).toEqual({ error: 'Device lookup failed' });
  });

  it('mock lookup throwing returns 500 Internal Server Error', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockedLookup.mockRejectedValue(new Error('boom'));
    const { res } = await run({ query: { q: 'Pixel 8' } });
    expect(res.statusCode).toBe(500);
    expect(res.jsonBody).toEqual({ error: 'Internal Server Error' });
  });

  it('uses the shared specs rate limit bucket when redis is configured', async () => {
    vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://fake.example.com');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'fake-token');
    mockedLookup.mockResolvedValue({ kind: 'hit', payload: hitPayload() });
    const { res } = await run({ query: { q: 'Pixel 8' } });
    expect(res.statusCode).toBe(200);
    const arg = (mockedLookup.mock.calls[0] as unknown[])[0] as {
      redis: unknown;
      rateLimit: { route: string } | null;
    };
    expect(arg.redis).not.toBeNull();
    expect(arg.rateLimit?.route).toBe('specs');
  });

  it('HTML miss returns 404 shell with suggestion links and home link', async () => {
    mockedLookup.mockResolvedValue({
      kind: 'miss',
      query: 'Pixel 88',
      suggestions: [
        {
          name: 'Google Pixel 8',
          model: 'Google Pixel 8',
          source_url: 'https://www.gsmarena.com/google-pixel-8-2001.php',
          image: '',
        },
      ],
    });
    const { res } = await run({ query: { q: 'Pixel 88', format: 'html' } });
    expect(res.statusCode).toBe(404);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.textBody).toContain('Device not found in GSMArena catalog');
    expect(res.textBody).toContain('/api/devicebot?q=Google%20Pixel%208&amp;format=html');
    expect(res.textBody).toContain('href="/specs"');
  });

  it('HTML extract_failed returns 502 shell', async () => {
    mockedLookup.mockResolvedValue({
      kind: 'extract_failed',
      source_url: 'https://www.gsmarena.com/google-pixel-8-2001.php',
    });
    const { res } = await run({ query: { q: 'Pixel 8', format: 'html' } });
    expect(res.statusCode).toBe(502);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.textBody).toContain('Failed to extract specifications from device page');
    expect(res.textBody).toContain('href="/specs"');
  });

  it('HTML rate_limited returns 429 shell with Retry-After', async () => {
    mockedLookup.mockResolvedValue({ kind: 'rate_limited' });
    const { res } = await run({ query: { q: 'Pixel 8', format: 'html' } });
    expect(res.statusCode).toBe(429);
    expect(res.headers['retry-after']).toBe('60');
    expect(res.textBody).toContain('Too many requests');
    expect(res.textBody).toContain('href="/specs"');
  });

  it('HTML invalid query returns 400 shell', async () => {
    const { res } = await run({ query: { q: 'x', format: 'html' } });
    expect(res.statusCode).toBe(400);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.textBody).toContain('Invalid device query');
    expect(res.textBody).toContain('href="/specs"');
    expect(mockedLookup).not.toHaveBeenCalled();
  });

  it('HTML hit pins the source anchor to gsmarena hosts only', async () => {
    mockedLookup.mockResolvedValue({
      kind: 'hit',
      payload: hitPayload({ source_url: 'https://example.com/google-pixel-8-2001.php' }),
    });
    const { res } = await run({ query: { q: 'Pixel 8', format: 'html' } });
    expect(res.statusCode).toBe(200);
    expect(res.textBody).toContain('<p>Source: GSMArena</p>');
    expect(res.textBody).not.toContain('href="https://example.com');
  });

  it('HTML hit escapes payload markup and blocks javascript source URLs', async () => {
    mockedLookup.mockResolvedValue({
      kind: 'hit',
      payload: hitPayload({
        matched_device: '<script>alert(1)</script>',
        search_query: 'Pixel 8',
        search_name: '<script>alert(1)</script>',
        source_url: 'javascript:alert(1)',
        image: '',
        specifications: { Display: { Type: '<b>OLED</b>' } },
      }),
    });
    const { res } = await run({ query: { q: 'Pixel 8', format: 'html' } });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.textBody).toContain('&lt;script&gt;');
    expect(res.textBody.toLowerCase()).not.toContain('<script');
    expect(res.textBody).toContain('&lt;b&gt;OLED&lt;/b&gt;');
    expect(res.textBody).not.toContain('<b>OLED</b>');
    expect(res.textBody).not.toContain('href="javascript:');
    expect(res.textBody).toContain('<p>Source: GSMArena</p>');
  });
});

describe('devicebot id and brand modes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedLookup.mockReset();
    mockedLookupById.mockReset();
    mockedGetRawCatalog.mockReset();
    mockedParseCatalog.mockReset();
    vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  const samsungEntry: CatalogDevice = {
    devId: '12771',
    brand: 'Samsung',
    model: 'Galaxy S24 Ultra',
    fullName: 'Samsung Galaxy S24 Ultra',
    searchable: 'samsung galaxy s24 ultra',
    img: 'samsung-galaxy-s24-ultra.jpg',
    altName: '',
  };
  const samsungEntry2: CatalogDevice = {
    ...samsungEntry,
    devId: '1001',
    model: 'Galaxy S24',
    fullName: 'Samsung Galaxy S24',
    searchable: 'samsung galaxy s24',
    img: 'samsung-galaxy-s24.jpg',
  };

  it('rejects a non-numeric id with 400 and calls no lookup', async () => {
    const { res } = await run({ query: { id: 'abc' } });
    expect(res.statusCode).toBe(400);
    expect(mockedLookupById).not.toHaveBeenCalled();
    expect(mockedLookup).not.toHaveBeenCalled();
  });

  it('routes a valid id to lookupSpecById and returns its payload', async () => {
    mockedGetRawCatalog.mockResolvedValue({} as never);
    mockedParseCatalog.mockReturnValue([samsungEntry]);
    mockedLookupById.mockResolvedValue({
      kind: 'hit',
      payload: hitPayload({ matched_device: 'Samsung Galaxy S24 Ultra' }),
    });
    const { res } = await run({ query: { id: '12771' } });
    expect(res.statusCode).toBe(200);
    expect((res.jsonBody as SpecPayload).matched_device).toBe('Samsung Galaxy S24 Ultra');
    expect(mockedLookupById).toHaveBeenCalledTimes(1);
    expect(mockedLookupById.mock.calls[0]?.[0]?.entry.devId).toBe('12771');
    expect(mockedLookup).not.toHaveBeenCalled();
  });

  it('returns 404 with empty suggestions for an unknown id', async () => {
    mockedGetRawCatalog.mockResolvedValue({} as never);
    mockedParseCatalog.mockReturnValue([samsungEntry]);
    // (parse mock returns the entry list; id 999999999 is absent from it)
    const { res } = await run({ query: { id: '999999999' } });
    expect(res.statusCode).toBe(404);
    expect((res.jsonBody as { suggestions: unknown[] }).suggestions).toEqual([]);
    expect(mockedLookupById).not.toHaveBeenCalled();
  });

  it('brand query lists brand devices and enriches uncached entries', async () => {
    mockedGetRawCatalog.mockResolvedValue({} as never);
    mockedParseCatalog.mockReturnValue([samsungEntry2, samsungEntry]);
    mockedLookupById
      .mockResolvedValueOnce({
        kind: 'hit',
        payload: hitPayload({
          matched_device: 'Samsung Galaxy S24',
          source_url: 'https://www.gsmarena.com/device-1001.php',
          cached: false,
        }),
      })
      .mockResolvedValueOnce({ kind: 'extract_failed', source_url: 'https://www.gsmarena.com/device-12771.php' });
    const { res } = await run({ query: { q: 'samsung', limit: '5' } });
    expect(res.statusCode).toBe(200);
    const body = res.jsonBody as {
      mode: string;
      brand: string;
      total: number;
      enrichedThisRequest: number;
      devices: Array<{ devId: string; enriched: boolean; specifications?: unknown }>;
    };
    expect(body.mode).toBe('brand');
    expect(body.brand).toBe('Samsung');
    expect(body.total).toBe(2);
    expect(body.enrichedThisRequest).toBe(1);
    expect(body.devices[0]?.enriched).toBe(true);
    expect(body.devices[0]?.specifications).toBeDefined();
    expect(body.devices[1]?.enriched).toBe(false);
    expect(mockedLookup).not.toHaveBeenCalled();
  });
});
