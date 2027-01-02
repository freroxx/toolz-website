import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import type { Redis } from '@upstash/redis';
import {
  brandContradictsQuery,
  buildCatalogDeviceUrl,
  extractDeviceSpecs,
  extractLeadingBrand,
  extractModelCodes,
  getDeviceId,
  getRawCatalog,
  isTurnstile,
  lookupSpecById,
  lookupSpecByModel,
  parseCatalogDevices,
  parseSamsungDynamic,
  parseSpecPage,
  readCappedText,
  scanKeys,
  searchCatalog,
  searchCatalogRanked,
  tokenizeQuery,
  releaseTokenLock,
  writeSpecsCache,
  backfillModelCodes,
  discoverDeviceUrl,
  discoverViaGsmarenaSearch,
  isCodeLikeQuery,
  payloadContradictsCodeQuery,
  URL_MAP_TTL_SEC,
  type CatalogDevice,
} from '../../api/_lib/gsmarena';

function catalogFixture(): CatalogDevice[] {
  return parseCatalogDevices([
    { 1: 'Samsung', 2: 'Google', 3: 'OnePlus' },
    [
      [1, 1002, 'Galaxy S24', 'galaxy s24', 'samsung-galaxy-s24.jpg', ''],
      [1, 1001, 'Galaxy S24 Ultra', 'galaxy s24 ultra', 'samsung-galaxy-s24-ultra.jpg', ''],
      [2, 2002, 'Pixel 8a', 'pixel 8a', 'google-pixel-8a.jpg', ''],
      [2, 2001, 'Pixel 8', 'pixel 8', 'google-pixel-8.jpg', ''],
      [3, 3001, '12R', 'oneplus 12r oppo', 'oneplus-12r.jpg', ''],
    ],
  ]);
}

describe('parseSpecPage', () => {
  it('merges duplicate sections with later keys winning', () => {
    const html = `
      <html><body>
      <h1 class="specs-phone-name-title">Samsung Galaxy S24 Ultra</h1>
      <div id="specs-list">
        <table><tr><th>Network</th></tr>
          <tr><td class="ttl">Technology</td><td class="nfo">GSM</td></tr>
        </table>
        <table><tr><th>Network</th></tr>
          <tr><td class="ttl">Technology</td><td class="nfo">LTE</td></tr>
          <tr><td class="ttl">Bands</td><td class="nfo">5G bands</td></tr>
        </table>
      </div></body></html>`;
    const result = parseSpecPage(html);
    expect(result.name).toBe('Samsung Galaxy S24 Ultra');
    expect(result.specifications).toEqual({
      Network: { Technology: 'LTE', Bands: '5G bands' },
    });
  });

  it('excludes rows from nested tables and omits empty groups', () => {
    const html = `
      <html><body><div id="specs-list">
        <table><tr><th>Display</th></tr>
          <tr><td class="ttl">Type</td>
            <td class="nfo">AMOLED<table><tr><td class="ttl">Nested</td><td class="nfo">bad</td></tr></table></td></tr>
        </table>
        <table><tr><th>Empty</th></tr>
          <tr><td class="ttl">OnlyKey</td><td class="nfo"></td></tr>
        </table>
      </div></body></html>`;
    const result = parseSpecPage(html);
    expect(result.specifications).toBeTruthy();
    expect(Object.keys(result.specifications as object)).toEqual(['Display']);
    const display = (result.specifications as Record<string, Record<string, string>>).Display;
    expect(display.Type).toContain('AMOLED');
    expect(display.Nested).toBeUndefined();
  });

  it('returns null specifications when every group is empty', () => {
    const html = `<div id="specs-list"><table><tr><th>Body</th></tr><tr><td class="ttl">Dims</td><td class="nfo"></td></tr></table></div>`;
    expect(parseSpecPage(html).specifications).toBeNull();
  });

  it('rejects off-host images and upgrades gsmarena http images', () => {
    const evil = parseSpecPage(
      '<div class="specs-photo-main"><img src="https://evil.example.com/vv/bigpic/x.jpg"></div>',
    );
    expect(evil.img).toBe('');
    const good = parseSpecPage(
      '<div class="specs-photo-main"><img src="http://www.gsmarena.com/vv/bigpic/x.jpg"></div>',
    );
    expect(good.img).toBe('https://www.gsmarena.com/vv/bigpic/x.jpg');
  });
});

describe('parseCatalogDevices', () => {
  it('does not throw when brands are null and coerces devId to string', () => {
    const devices = parseCatalogDevices([
      null,
      [[1, 12345, 'Galaxy S24 Ultra', 's24 ultra', 'galaxy-s24-ultra.jpg', '']],
    ]);
    expect(devices).toHaveLength(1);
    expect(devices[0].devId).toBe('12345');
    expect(devices[0].brand).toBe('');
    expect(devices[0].fullName).toBe('Galaxy S24 Ultra');
  });

  it('parses brand names and searchable text for the normal shape', () => {
    const devices = catalogFixture();
    const s24 = devices.find((d) => d.devId === '1001');
    expect(s24?.brand).toBe('Samsung');
    expect(s24?.fullName).toBe('Samsung Galaxy S24 Ultra');
    expect(s24?.searchable).toContain('galaxy s24 ultra');
  });
});

describe('tokenizeQuery and catalog search', () => {
  it('keeps single digit tokens but drops single letters and stop words', () => {
    expect(tokenizeQuery('Pixel 8 a 5G SM')).toEqual(['pixel', '8']);
  });

  it('matches Pixel 8 rather than Pixel 8a', () => {
    const match = searchCatalog(catalogFixture(), 'Pixel 8');
    expect(match?.matchedName).toBe('Google Pixel 8');
    expect(match?.matchedUrl).toContain('-2001.php');
  });

  it('does not match OnePlus 12 when only the 12R exists', () => {
    expect(searchCatalog(catalogFixture(), 'OnePlus 12')).toBeNull();
    expect(searchCatalogRanked(catalogFixture(), 'OnePlus 12')).toEqual([]);
  });

  it('credits a prefix digit token when another digit token matches exactly', () => {
    const catalog = parseCatalogDevices([
      { 1: 'Google' },
      [
        [1, 2001, 'Pixel 8 128GB', 'pixel 8 128gb', 'google-pixel-8-128gb.jpg', ''],
        [1, 2002, 'Pixel 8 256GB', 'pixel 8 256gb', 'google-pixel-8-256gb.jpg', ''],
      ],
    ]);
    const ranked = searchCatalogRanked(catalog, 'Pixel 8 128', 5);
    expect(ranked).toHaveLength(1);
    expect(ranked[0].match.matchedName).toBe('Google Pixel 8 128GB');
    expect(ranked[0].score).toBeGreaterThan(100);
  });

  it('hits the exact Samsung Galaxy S24 Ultra', () => {
    const match = searchCatalog(catalogFixture(), 'Samsung Galaxy S24 Ultra');
    expect(match?.matchedName).toBe('Samsung Galaxy S24 Ultra');
    expect(match?.matchedUrl).toContain('-1001.php');
  });

  it('ranks the exact base model above the Ultra', () => {
    const ranked = searchCatalogRanked(catalogFixture(), 'Samsung Galaxy S24', 5);
    expect(ranked.length).toBeGreaterThanOrEqual(2);
    expect(ranked[0].match.matchedName).toBe('Samsung Galaxy S24');
    expect(ranked[1].match.matchedName).toBe('Samsung Galaxy S24 Ultra');
    expect(ranked[0].score).toBeGreaterThan(ranked[1].score);
  });
});

describe('getDeviceId', () => {
  it('extracts the numeric id ignoring query and hash', () => {
    expect(getDeviceId('https://www.gsmarena.com/google-pixel-8-2001.php?x=1#frag')).toBe('2001');
  });

  it('handles trailing slashes', () => {
    expect(getDeviceId('https://www.gsmarena.com/google-pixel-8-2001.php/')).toBe('2001');
    expect(getDeviceId('https://www.gsmarena.com/google-pixel-8-2001/')).toBe('2001');
  });

  it('returns null for non-numeric endings, null input, and invalid URLs', () => {
    expect(getDeviceId('https://www.gsmarena.com/google-pixel-8a.php')).toBeNull();
    expect(getDeviceId(null)).toBeNull();
    expect(getDeviceId('not a url')).toBeNull();
  });
});

describe('parseSamsungDynamic', () => {
  it('prefers an explicit SM code anywhere in the string', () => {
    expect(parseSamsungDynamic('handset SM-S928B unit')).toBe('Samsung Galaxy S24 Ultra');
  });

  it('accepts an anchored bare code', () => {
    expect(parseSamsungDynamic('S928B')).toBe('Samsung Galaxy S24 Ultra');
    expect(parseSamsungDynamic('SM-A556B')).toBe('Samsung Galaxy A55');
    expect(parseSamsungDynamic('A556B')).toBe('Samsung Galaxy A55');
  });

  it('rejects unanchored bare codes without a prefix and unknown generations', () => {
    expect(parseSamsungDynamic('phone A556B')).toBeNull();
    expect(parseSamsungDynamic('SM-S998B')).toBeNull();
  });
});

describe('discoverDeviceUrl with a supplied catalog', () => {
  it('resolves SM-S928B through the trailing-letter stripped builtin lookup', async () => {
    const found = await discoverDeviceUrl('SM-S928B', null, { catalog: catalogFixture() });
    expect(found?.matchedName).toBe('Samsung Galaxy S24 Ultra');
    expect(found?.url).toContain('-1001.php');
  });

  it('resolves an unanchored bare Samsung code as a last candidate', async () => {
    const catalog = parseCatalogDevices([
      { 1: 'Samsung' },
      [[1, 1055, 'Galaxy A55', 'galaxy a55', 'samsung-galaxy-a55.jpg', '']],
    ]);
    const found = await discoverDeviceUrl('phone A556B', null, { catalog });
    expect(found?.matchedName).toBe('Samsung Galaxy A55');
    expect(found?.url).toContain('-1055.php');
  });
});

describe('buildCatalogDeviceUrl', () => {
  const base: CatalogDevice = {
    devId: '1001',
    brand: 'Samsung',
    model: 'Galaxy S24 Ultra',
    fullName: 'Samsung Galaxy S24 Ultra',
    searchable: '',
    img: 'samsung-galaxy-s24-ultra.jpg',
    altName: '',
  };

  it('builds the plain variant', () => {
    expect(buildCatalogDeviceUrl(base)).toEqual({
      url: 'https://www.gsmarena.com/samsung-galaxy-s24-ultra-1001.php',
      image: 'https://fdn2.gsmarena.com/vv/bigpic/samsung-galaxy-s24-ultra.jpg',
    });
  });

  it('strips -thumb2 and -new from the slug but keeps the image file', () => {
    expect(buildCatalogDeviceUrl({ ...base, devId: '2001', img: 'google-pixel-8-thumb2.jpg' }).url)
      .toBe('https://www.gsmarena.com/google-pixel-8-2001.php');
    expect(buildCatalogDeviceUrl({ ...base, devId: '2001', img: 'google-pixel-8-new.jpg' }).url)
      .toBe('https://www.gsmarena.com/google-pixel-8-2001.php');
    expect(buildCatalogDeviceUrl({ ...base, img: 'google-pixel-8-thumb2.jpg' }).image)
      .toBe('https://fdn2.gsmarena.com/vv/bigpic/google-pixel-8-thumb2.jpg');
  });

  it('returns an empty image when the entry has no image file', () => {
    expect(buildCatalogDeviceUrl({ ...base, img: '' }).image).toBe('');
  });
});

describe('isTurnstile', () => {
  it('detects challenge markers and ignores plain pages and JSON', () => {
    expect(isTurnstile('<div class="cf-turnstile"></div>')).toBe(true);
    expect(isTurnstile('<p>Please verify you are human</p>')).toBe(true);
    expect(isTurnstile('<html><body>Phone specs</body></html>')).toBe(false);
    expect(isTurnstile('{"ok":true}')).toBe(false);
    expect(isTurnstile('')).toBe(false);
  });
});

describe('readCappedText', () => {
  it('cancels the body before returning null on an oversized content-length', async () => {
    const cancel = vi.fn(async () => undefined);
    const resp = {
      headers: { get: (name: string) => (name === 'content-length' ? String(50 * 1024 * 1024) : null) },
      body: { cancel, getReader: vi.fn() },
    } as unknown as Response;
    await expect(readCappedText(resp, 1024)).resolves.toBeNull();
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});

describe('extractDeviceSpecs', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('marks turnstile pages as blocked under directOnly without a second sweep', async () => {
    const fetchMock = vi.fn(async () => new Response('<div>cf-turnstile verify you are human</div>', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const result = await extractDeviceSpecs('https://www.gsmarena.com/x-1.php', new AbortController().signal, { directOnly: true });
    expect(result.blocked).toBe(true);
    expect(result.specifications).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('marks 403 responses as blocked under directOnly', async () => {
    const fetchMock = vi.fn(async () => new Response('forbidden', { status: 403 }));
    vi.stubGlobal('fetch', fetchMock);
    const result = await extractDeviceSpecs('https://www.gsmarena.com/x-1.php', new AbortController().signal, { directOnly: true });
    expect(result.blocked).toBe(true);
    expect(result.specifications).toBeNull();
  });

  it('does not run sweep 2 for a parsed empty normal 200 page', async () => {
    vi.stubEnv('SCRAPER_API_KEY', 'test-key');
    const fetchMock = vi.fn(async () => new Response('<html><body>No specs here</body></html>', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const result = await extractDeviceSpecs('https://www.gsmarena.com/x-1.php', new AbortController().signal);
    expect(result.specifications).toBeNull();
    expect(result.blocked).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

class FakePipeline {
  ops: Array<() => void> = [];
  constructor(private fake: FakeRedis) {}
  set(key: string, value: unknown, opts?: { nx?: boolean; ex?: number }) {
    this.ops.push(() => {
      this.fake.recordSet(key, value, opts);
    });
    return this;
  }
  zadd(key: string, scoreMember: { score: number; member: string }) {
    this.ops.push(() => {
      this.fake.recordZadd(key, scoreMember);
    });
    return this;
  }
  zrem(key: string, ...members: string[]) {
    this.ops.push(() => {
      this.fake.recordZrem(key, ...members);
    });
    return this;
  }
  hset(key: string, kv: Record<string, string>) {
    this.ops.push(() => {
      this.fake.recordHset(key, kv);
    });
    return this;
  }
  async exec() {
    for (const op of this.ops) op();
    return this.ops.map(() => 'OK');
  }
}

class FakeRedis {
  store = new Map<string, unknown>();
  exByKey = new Map<string, number>();
  zsets = new Map<string, Map<string, number>>();
  hashes = new Map<string, Map<string, string>>();
  evalCalls: Array<{ script: string; keys: string[]; args: unknown[] }> = [];

  recordSet(key: string, value: unknown, opts?: { nx?: boolean; ex?: number }): string | null {
    if (opts?.nx && this.store.has(key)) return null;
    this.store.set(key, value);
    if (opts?.ex) this.exByKey.set(key, opts.ex);
    return 'OK';
  }
  recordZadd(key: string, scoreMember: { score: number; member: string }) {
    if (!this.zsets.has(key)) this.zsets.set(key, new Map());
    (this.zsets.get(key) as Map<string, number>).set(scoreMember.member, scoreMember.score);
  }
  recordHset(key: string, kv: Record<string, string>) {
    if (!this.hashes.has(key)) this.hashes.set(key, new Map());
    for (const [field, value] of Object.entries(kv)) {
      (this.hashes.get(key) as Map<string, string>).set(field, value);
    }
  }
  recordZrem(key: string, ...members: string[]) {
    const zset = this.zsets.get(key);
    if (!zset) return;
    for (const member of members) zset.delete(member);
  }
  async hget(key: string, field: string): Promise<string | null> {
    return this.hashes.get(key)?.get(field) ?? null;
  }
  async hdel(key: string, ...fields: string[]): Promise<number> {
    const hash = this.hashes.get(key);
    if (!hash) return 0;
    let removed = 0;
    for (const field of fields) {
      if (hash.delete(field)) removed += 1;
    }
    return removed;
  }
  async zrem(key: string, ...members: string[]): Promise<number> {
    const zset = this.zsets.get(key);
    if (!zset) return 0;
    let removed = 0;
    for (const member of members) {
      if (zset.delete(member)) removed += 1;
    }
    return removed;
  }
  async eval(script: string, keys: string[], args: unknown[]): Promise<number> {
    this.evalCalls.push({ script, keys: [...keys], args: [...args] });
    const key = keys[0] ?? '';
    if (this.store.get(key) === args[0]) {
      this.store.delete(key);
      return 1;
    }
    return 0;
  }
  async get<T>(key: string): Promise<T | null> {
    return (this.store.has(key) ? this.store.get(key) : null) as T | null;
  }
  async set(key: string, value: unknown, opts?: { nx?: boolean; ex?: number }): Promise<string | null> {
    return this.recordSet(key, value, opts);
  }
  async del(...keys: string[]): Promise<number> {
    let removed = 0;
    for (const key of keys) {
      if (this.store.delete(key)) removed += 1;
    }
    return removed;
  }
  async mget(...keys: string[]): Promise<unknown[]> {
    return keys.map((key) => (this.store.has(key) ? this.store.get(key) : null));
  }
  async incr(key: string): Promise<number> {
    const next = Number(this.store.get(key) ?? 0) + 1;
    this.store.set(key, next);
    return next;
  }
  async expire(): Promise<number> {
    return 1;
  }
  async scan(cursor: string | number, opts?: { match?: string; count?: number }): Promise<[string, string[]]> {
    const pattern = opts?.match ?? '*';
    const prefix = pattern.endsWith('*') ? pattern.slice(0, -1) : pattern;
    const all = [...this.store.keys()].filter((key) => key.startsWith(prefix));
    const start = Number(cursor);
    const pageSize = 2;
    const batch = all.slice(start, start + pageSize);
    const next = start + pageSize >= all.length ? '0' : String(start + pageSize);
    return [next, batch];
  }
  pipeline(): FakePipeline {
    return new FakePipeline(this);
  }
}

function asRedis(fake: FakeRedis): Redis {
  return fake as unknown as Redis;
}

const PIXEL_URL = 'https://www.gsmarena.com/google-pixel-8-2001.php';

function validPayload(overrides: Record<string, unknown> = {}) {
  return {
    search_query: 'Pixel 8',
    search_name: 'Google Pixel 8',
    matched_device: 'Google Pixel 8',
    source_url: PIXEL_URL,
    image: '',
    specifications: {
      Network: { Technology: 'GSM / LTE / 5G' },
      Display: { Type: 'OLED' },
    },
    timing_ms: 42,
    cached: false,
    ...overrides,
  };
}

describe('lookupSpecByModel Tier 1 paths with fake redis', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('offline');
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('serves a valid cached payload and preserves its original search fields', async () => {
    const fake = new FakeRedis();
    fake.store.set('url_map:pixel 8 alt', PIXEL_URL);
    fake.store.set('specs:url:2001', JSON.stringify(validPayload()));
    const outcome = await lookupSpecByModel({
      model: 'Pixel 8 alt',
      redis: asRedis(fake),
      signal: new AbortController().signal,
    });
    expect(outcome.kind).toBe('hit');
    if (outcome.kind === 'hit') {
      expect(outcome.payload.search_query).toBe('Pixel 8');
      expect(outcome.payload.cached).toBe(true);
      expect(outcome.payload.specifications.Display.Type).toBe('OLED');
    }
  });

  it('evicts an invalid cached payload and falls through to a miss with no suggestions', async () => {
    const fake = new FakeRedis();
    fake.store.set('url_map:pixel 8', PIXEL_URL);
    fake.store.set('specs:url:2001', JSON.stringify({ matched_device: '', specifications: {} }));
    const outcome = await lookupSpecByModel({
      model: 'Pixel 8',
      redis: asRedis(fake),
      signal: new AbortController().signal,
    });
    expect(outcome).toEqual({ kind: 'miss', query: 'Pixel 8', suggestions: [] });
    expect(fake.store.has('specs:url:2001')).toBe(false);
    expect(fake.store.has('lock:specs:pixel 8')).toBe(false);
  });

  it('evicts a url_map pointing off gsmarena and falls through to discovery', async () => {
    const fake = new FakeRedis();
    fake.store.set('url_map:pixel 8', 'https://evil.example.com/google-pixel-8-2001.php');
    fake.store.set('specs:url:2001', JSON.stringify(validPayload()));
    const outcome = await lookupSpecByModel({
      model: 'Pixel 8',
      redis: asRedis(fake),
      signal: new AbortController().signal,
    });
    expect(outcome.kind).toBe('miss');
    expect(fake.store.has('url_map:pixel 8')).toBe(false);
  });

  it('returns rate_limited before discovery when the limiter trips', async () => {
    const fake = new FakeRedis();
    fake.incr = vi.fn(async () => 61);
    const outcome = await lookupSpecByModel({
      model: 'Pixel 8',
      redis: asRedis(fake),
      signal: new AbortController().signal,
      rateLimit: { ip: '203.0.113.9', route: 'specs', limit: 60 },
    });
    expect(outcome).toEqual({ kind: 'rate_limited' });
    expect(fake.store.has('lock:specs:pixel 8')).toBe(false);
  });
});

describe('code-query contradiction guard', () => {
  function payloadWithCodes(models: string) {
    return validPayload({
      specifications: {
        Misc: { Models: models },
        Display: { Type: 'OLED' },
      },
    }) as Parameters<typeof payloadContradictsCodeQuery>[1];
  }

  it('classifies codename-shaped queries only', () => {
    expect(isCodeLikeQuery('NP05J')).toBe(true);
    expect(isCodeLikeQuery('SM-S928B')).toBe(true);
    expect(isCodeLikeQuery('2201123G')).toBe(true);
    expect(isCodeLikeQuery('ZTE RedMagic Astra')).toBe(false);
    expect(isCodeLikeQuery('Pixel 8')).toBe(false);
    expect(isCodeLikeQuery('12345')).toBe(false);
    expect(isCodeLikeQuery('')).toBe(false);
  });

  it('blocks a payload whose Misc codes exclude the queried code', () => {
    expect(payloadContradictsCodeQuery('NP05J', payloadWithCodes('NP06J'))).toBe(true);
  });

  it('accepts exact, hyphenated, and shorthand-contained codes', () => {
    expect(payloadContradictsCodeQuery('NP06J', payloadWithCodes('NP06J'))).toBe(false);
    expect(payloadContradictsCodeQuery('SM-S928B', payloadWithCodes('SM-S928B, SM-S928U'))).toBe(false);
    expect(payloadContradictsCodeQuery('S928', payloadWithCodes('SM-S928B'))).toBe(false);
    expect(payloadContradictsCodeQuery('2201123G', payloadWithCodes('2201123G'))).toBe(false);
  });

  it('never blocks spaced name queries or payloads without listed codes', () => {
    expect(payloadContradictsCodeQuery('ZTE RedMagic Astra', payloadWithCodes('NP06J'))).toBe(false);
    const noCodes = validPayload({
      specifications: { Display: { Type: 'OLED' } },
    }) as Parameters<typeof payloadContradictsCodeQuery>[1];
    expect(payloadContradictsCodeQuery('NP05J', noCodes)).toBe(false);
  });

  it('normalizes slash, space, underscore, and parenthetical variants', () => {
    expect(isCodeLikeQuery('SM-S928B/DS')).toBe(true);
    expect(isCodeLikeQuery('NP05J (5G)')).toBe(true);
    expect(isCodeLikeQuery('SM_S928B')).toBe(true);
    expect(payloadContradictsCodeQuery('NP05J (5G)', payloadWithCodes('NP06J'))).toBe(true);
    expect(payloadContradictsCodeQuery('SM_S928B', payloadWithCodes('SM-S928B'))).toBe(false);
    expect(payloadContradictsCodeQuery('SM-S928B/DS', payloadWithCodes('SM-S928B'))).toBe(false);
  });

  it('blocks near-miss single-segment codes, accepts regional variants', () => {
    expect(payloadContradictsCodeQuery('NP05J', payloadWithCodes('NP05JA'))).toBe(true);
    expect(payloadContradictsCodeQuery('SM-A556E', payloadWithCodes('SM-A556B, SM-A556U'))).toBe(false);
  });

  it('extracts codes packed with slashes and spaces', () => {
    const payload = payloadWithCodes('SM-S928B/DS, SM-S928U NP06J');
    expect(extractModelCodes(payload.specifications)).toEqual(
      expect.arrayContaining(['SM-S928B', 'SM-S928U', 'NP06J']),
    );
    expect(extractModelCodes(payload.specifications)).not.toContain('DS');
  });

  it('drops parenthetical qualifier tails instead of learning them as codes', () => {
    const payload = payloadWithCodes('NP06J (5G)');
    expect(extractModelCodes(payload.specifications)).toEqual(['NP06J']);
  });

  it('spaced name queries starting with code-like tokens are not codename queries', () => {
    expect(isCodeLikeQuery('G7 Power')).toBe(false);
    expect(isCodeLikeQuery('E7 Power')).toBe(false);
    expect(payloadContradictsCodeQuery('G7 Power', payloadWithCodes('XT1941'))).toBe(false);
  });
});

describe('lookupSpecByModel codename contradiction', () => {
  const ASTRA2_URL = 'https://www.gsmarena.com/zte-redmagic-astra2-14762.php';
  const catalogRaw = [
    { 62: 'ZTE' },
    [
      [62, '13939', 'RedMagic Tablet 3 Pro', 'redmagic tablet 3 pro astra', 'zte-nubia-red-magic-tablet-3-pro.jpg', 'RedMagic Astra'],
      [62, '14762', 'RedMagic Gaming Tablet 5 Pro', 'redmagic gaming tablet 5 pro', 'zte-redmagic-astra2.jpg', 'RedMagic Astra 2'],
    ],
  ];

  function astra2Payload() {
    return {
      search_query: 'ZTE RedMagic Astra 2',
      search_name: 'ZTE RedMagic Astra 2',
      matched_device: 'ZTE RedMagic Astra 2',
      source_url: ASTRA2_URL,
      image: '',
      specifications: {
        Misc: { Models: 'NP06J' },
        Display: { Type: 'OLED', Size: '10.9 inches' },
      },
      timing_ms: 5,
      cached: false,
    };
  }

  function specPageHtml(): string {
    return `<html><body><h1 class="specs-phone-name-title">ZTE RedMagic Astra 2</h1><div id="specs-list"><table><tr><th>Misc</th></tr><tr><td class="ttl">Models</td><td class="nfo">NP06J</td></tr><tr><td class="ttl">Price</td><td class="nfo">500 EUR</td></tr><tr><td class="ttl">Rating</td><td class="nfo">8.1</td></tr></table></div></body></html>`;
  }

    function installFetchStub() {
    vi.stubEnv('ENABLE_GSMARENA_SITE_SEARCH', '1');
    let siteSearchCalls = 0;
    let deviceCalls = 0;
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const u = String(url);
      if (u.includes('quicksearch')) {
        return new Response(JSON.stringify(catalogRaw), { status: 200 });
      }
      if (u.includes('res.php3')) {
        siteSearchCalls += 1;
        return new Response('<html><body><a href="zte-redmagic-astra2-14762.php">ZTE RedMagic Astra 2</a></body></html>', { status: 200 });
      }
      deviceCalls += 1;
      return new Response(specPageHtml(), { status: 200 });
    }));
    return {
      siteSearchCalls: () => siteSearchCalls,
      deviceCalls: () => deviceCalls,
    };
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('drops a poisoned url_map binding instead of serving the wrong sibling', async () => {
    const fake = new FakeRedis();
    fake.store.set('url_map:np05j', ASTRA2_URL);
    fake.store.set('specs:url:14762', JSON.stringify(astra2Payload()));
    installFetchStub();
    const outcome = await lookupSpecByModel({
      model: 'NP05J',
      redis: asRedis(fake),
      signal: new AbortController().signal,
    });
    expect(outcome.kind).toBe('miss');
    expect(fake.store.has('url_map:np05j')).toBe(false);
    // The payload itself is valid for its own device and stays cached.
    expect(fake.store.has('specs:url:14762')).toBe(true);
  });

  it('caches the extracted sheet under its own devId but refuses the codename binding and the hit', async () => {
    const fake = new FakeRedis();
    const stub = installFetchStub();
    const outcome = await lookupSpecByModel({
      model: 'NP05J',
      redis: asRedis(fake),
      signal: new AbortController().signal,
    });
    expect(outcome.kind).toBe('miss');
    expect(fake.store.has('specs:url:14762')).toBe(true);
    expect(fake.store.has('url_map:np05j')).toBe(false);
    expect(fake.store.get('device:np06j')).toBe('ZTE RedMagic Astra 2');
    expect(fake.store.has('device:np05j')).toBe(false);

    // Negative marker: the repeat request short-circuits to miss without
    // another site-search discovery round or device fetch.
    const searchesAfterFirst = stub.siteSearchCalls();
    const deviceAfterFirst = stub.deviceCalls();
    const second = await lookupSpecByModel({
      model: 'NP05J',
      redis: asRedis(fake),
      signal: new AbortController().signal,
    });
    expect(second.kind).toBe('miss');
    expect(stub.siteSearchCalls()).toBe(searchesAfterFirst);
    expect(stub.deviceCalls()).toBe(deviceAfterFirst);

    // forceRefresh bypasses the marker and re-resolves from scratch.
    const forced = await lookupSpecByModel({
      model: 'NP05J',
      redis: asRedis(fake),
      signal: new AbortController().signal,
      forceRefresh: true,
    });
    expect(forced.kind).toBe('miss');
    expect(stub.deviceCalls()).toBeGreaterThan(deviceAfterFirst);
  });

  it('a healed dictionary entry bypasses the negative marker', async () => {
    const fake = new FakeRedis();
    fake.store.set('codemiss:np05j', '1');
    fake.store.set('device:np05j', 'ZTE RedMagic Astra');
    const stub = installFetchStub();
    const outcome = await lookupSpecByModel({
      model: 'NP05J',
      redis: asRedis(fake),
      signal: new AbortController().signal,
    });
    // Proceeded past the marker into discovery+extraction (the stub page
    // is the Astra 2 page, so the contradiction still ends in miss).
    expect(stub.deviceCalls()).toBeGreaterThan(0);
    expect(outcome.kind).toBe('miss');
  });

  it('backfillModelCodes claims codenames with NX and never steals an owned code', async () => {
    const fake = new FakeRedis();
    fake.store.set('device:np06j', 'Wrong Name');
    fake.store.set('specs:url:14762', JSON.stringify(astra2Payload()));
    await backfillModelCodes(asRedis(fake));
    expect(fake.store.get('device:np06j')).toBe('Wrong Name');
  });

  it('plain fuzzy writes cannot steal a foreign-owned codename', async () => {
    const fake = new FakeRedis();
    fake.store.set('device:np06j', 'ZTE RedMagic Astra');
    installFetchStub();
    const outcome = await lookupSpecByModel({
      model: 'NP06J',
      redis: asRedis(fake),
      signal: new AbortController().signal,
    });
    expect(outcome.kind).toBe('hit');
    expect(fake.store.get('device:np06j')).toBe('ZTE RedMagic Astra');
  });

  it('by-id writes are authoritative and overwrite a foreign codename', async () => {
    const fake = new FakeRedis();
    fake.store.set('device:np06j', 'Wrong Name');
    installFetchStub();
    const outcome = await lookupSpecById({
      entry: {
        devId: '14762',
        brand: 'ZTE',
        model: 'RedMagic Gaming Tablet 5 Pro',
        fullName: 'ZTE RedMagic Gaming Tablet 5 Pro',
        searchable: '',
        img: 'zte-redmagic-astra2.jpg',
        altName: 'RedMagic Astra 2',
      },
      redis: asRedis(fake),
      signal: new AbortController().signal,
    });
    expect(outcome.kind).toBe('hit');
    expect(fake.store.get('device:np06j')).toBe('ZTE RedMagic Astra 2');
  });

  it('forceRefresh still refuses a contradicted codename', async () => {
    const fake = new FakeRedis();
    installFetchStub();
    const outcome = await lookupSpecByModel({
      model: 'NP05J',
      redis: asRedis(fake),
      signal: new AbortController().signal,
      forceRefresh: true,
    });
    expect(outcome.kind).toBe('miss');
    expect(fake.store.has('url_map:np05j')).toBe(false);
  });

  it('poll-loop contradiction deletes the binding and returns miss instead of rate_limited', async () => {
    const fake = new FakeRedis();
    fake.store.set('lock:specs:np05j', 'other-holder-token');
    fake.store.set('specs:url:14762', JSON.stringify(astra2Payload()));
    installFetchStub();
    const origGet = fake.get.bind(fake);
    let urlMapReads = 0;
    fake.get = (async (key: string) => {
      if (key === 'url_map:np05j') {
        urlMapReads += 1;
        return urlMapReads === 1 ? null : ASTRA2_URL;
      }
      return origGet(key);
    }) as typeof fake.get;
    const outcome = await lookupSpecByModel({
      model: 'NP05J',
      redis: asRedis(fake),
      signal: new AbortController().signal,
    });
    expect(outcome.kind).toBe('miss');
  });

  it('serves the hit when the queried code matches the payload codes', async () => {
    const fake = new FakeRedis();
    installFetchStub();
    const outcome = await lookupSpecByModel({
      model: 'NP06J',
      redis: asRedis(fake),
      signal: new AbortController().signal,
    });
    expect(outcome.kind).toBe('hit');
    expect(fake.store.has('url_map:np06j')).toBe(true);
  });
});

describe('lookupSpecByModel sanity thresholds', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function specPage(rows: Array<[string, string]>): string {
    const rowHtml = rows
      .map(([key, value]) => `<tr><td class="ttl">${key}</td><td class="nfo">${value}</td></tr>`)
      .join('');
    return `<html><body><h1 class="specs-phone-name-title">Google Pixel 8</h1><div id="specs-list"><table><tr><th>Display</th></tr>${rowHtml}</table></div></body></html>`;
  }

  it('passes sanity for one section with three keys', async () => {
    const fake = new FakeRedis();
    fake.store.set('url_map:pixel 8', PIXEL_URL);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(specPage([
      ['Type', 'OLED'],
      ['Size', '6.2 inches'],
      ['Resolution', '1080 x 2400'],
    ]), { status: 200 })));
    const outcome = await lookupSpecByModel({
      model: 'Pixel 8',
      redis: asRedis(fake),
      signal: new AbortController().signal,
    });
    expect(outcome.kind).toBe('hit');
    if (outcome.kind === 'hit') {
      expect(Object.keys(outcome.payload.specifications.Display)).toHaveLength(3);
    }
  });

  it('fails sanity for one section with one key', async () => {
    const fake = new FakeRedis();
    fake.store.set('url_map:pixel 8', PIXEL_URL);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(specPage([
      ['Type', 'OLED'],
    ]), { status: 200 })));
    const outcome = await lookupSpecByModel({
      model: 'Pixel 8',
      redis: asRedis(fake),
      signal: new AbortController().signal,
    });
    expect(outcome).toEqual({ kind: 'extract_failed', source_url: PIXEL_URL });
  });
});

describe('writeSpecsCache', () => {
  it('writes specs, both url_map aliases, and the index in one pipeline', async () => {
    const fake = new FakeRedis();
    const payload = validPayload() as never;
    await writeSpecsCache(asRedis(fake), payload, PIXEL_URL);
    const stored = JSON.parse(String(fake.store.get('specs:url:2001')));
    expect(stored.search_query).toBe('Pixel 8');
    expect(fake.store.get('url_map:pixel 8')).toBe(PIXEL_URL);
    expect(fake.store.get('url_map:google pixel 8')).toBe(PIXEL_URL);
    const mapTtl = fake.exByKey.get('url_map:pixel 8') ?? 0;
    expect(mapTtl).toBeGreaterThanOrEqual(Math.floor(URL_MAP_TTL_SEC * 0.9));
    expect(mapTtl).toBeLessThanOrEqual(Math.ceil(URL_MAP_TTL_SEC * 1.1));
    expect(fake.zsets.get('specs:index')?.get('google pixel 8|2001')).toBe(-2001);
    expect(fake.hashes.get('specs:index_names')?.get('2001')).toBe('Google Pixel 8');
  });

  it('honours nx for the specs key', async () => {
    const fake = new FakeRedis();
    fake.store.set('specs:url:2001', 'original');
    const result = await writeSpecsCache(asRedis(fake), validPayload() as never, PIXEL_URL, { nx: true });
    expect(fake.store.get('specs:url:2001')).toBe('original');
    expect(fake.store.get('url_map:pixel 8')).toBe(PIXEL_URL);
    expect(result.written).toBe(false);
    expect(fake.zsets.get('specs:index')?.has('google pixel 8|2001')).toBeFalsy();
    expect(fake.hashes.get('specs:index_names')?.has('2001')).toBeFalsy();
  });

  it('returns written true when the nx write wins', async () => {
    const fake = new FakeRedis();
    const result = await writeSpecsCache(asRedis(fake), validPayload() as never, PIXEL_URL, { nx: true });
    expect(result.written).toBe(true);
    expect(fake.zsets.get('specs:index')?.get('google pixel 8|2001')).toBe(-2001);
    expect(fake.hashes.get('specs:index_names')?.get('2001')).toBe('Google Pixel 8');
  });

  it('removes the orphaned index member when the matched name changes', async () => {
    const fake = new FakeRedis();
    fake.zsets.set('specs:index', new Map([['google pixel 8 old|2001', 0]]));
    fake.hashes.set('specs:index_names', new Map([['2001', 'Google Pixel 8 Old']]));
    await writeSpecsCache(asRedis(fake), validPayload() as never, PIXEL_URL);
    expect(fake.zsets.get('specs:index')?.has('google pixel 8 old|2001')).toBe(false);
    expect(fake.zsets.get('specs:index')?.get('google pixel 8|2001')).toBe(-2001);
    expect(fake.hashes.get('specs:index_names')?.get('2001')).toBe('Google Pixel 8');
  });
});

describe('scanKeys', () => {
  it('walks every page and collects the full specs keyspace', async () => {
    const fake = new FakeRedis();
    for (let i = 0; i < 1765; i++) {
      fake.store.set(`specs:url:${1000 + i}`, 'x');
    }
    fake.store.set('url_map:other', PIXEL_URL);
    const keys = await scanKeys(asRedis(fake), 'specs:url:*');
    expect(keys).toHaveLength(1765);
    expect(new Set(keys).size).toBe(1765);
  });

  it('breaks on a repeated cursor instead of looping', async () => {
    const fake = new FakeRedis();
    const pages: Record<string, [string, string[]]> = {
      '0': ['1', ['specs:url:1']],
      '1': ['2', ['specs:url:2']],
      '2': ['1', ['specs:url:3']],
    };
    fake.scan = vi.fn(async (cursor: string | number) => pages[String(cursor)] ?? (['0', []] as [string, string[]]));
    const keys = await scanKeys(asRedis(fake), 'specs:url:*');
    expect(new Set(keys)).toEqual(new Set(['specs:url:1', 'specs:url:2', 'specs:url:3']));
    expect(fake.scan).toHaveBeenCalledTimes(3);
  });

  it('breaks on a non-numeric cursor after collecting the batch', async () => {
    const fake = new FakeRedis();
    fake.scan = vi.fn(async () => ['bogus', ['specs:url:1']] as [string, string[]]);
    const keys = await scanKeys(asRedis(fake), 'specs:url:*');
    expect(keys).toEqual(['specs:url:1']);
    expect(fake.scan).toHaveBeenCalledTimes(1);
  });

  it('treats flattened scan results as cursor plus keys', async () => {
    const fake = new FakeRedis();
    fake.scan = vi.fn(
      async () => ['0', 'specs:url:9', 'specs:url:10'] as unknown as [string, string[]],
    );
    const keys = await scanKeys(asRedis(fake), 'specs:url:*');
    expect(new Set(keys)).toEqual(new Set(['specs:url:9', 'specs:url:10']));
  });
});

describe('releaseTokenLock', () => {
  it('releases through the CAS eval script only for the matching token', async () => {
    const fake = new FakeRedis();
    fake.store.set('lock:specs:pixel 8', 'token-a');
    await releaseTokenLock(asRedis(fake), 'lock:specs:pixel 8', 'token-b');
    expect(fake.store.get('lock:specs:pixel 8')).toBe('token-a');
    expect(fake.evalCalls).toHaveLength(1);
    expect(fake.evalCalls[0].script).toContain("redis.call('get',KEYS[1])==ARGV[1]");
    expect(fake.evalCalls[0].keys).toEqual(['lock:specs:pixel 8']);
    expect(fake.evalCalls[0].args).toEqual(['token-b']);
    await releaseTokenLock(asRedis(fake), 'lock:specs:pixel 8', 'token-a');
    expect(fake.store.has('lock:specs:pixel 8')).toBe(false);
  });

  it('falls back to get compare del when eval fails', async () => {
    const del = vi.fn(async () => 1);
    const fallbackRedis = {
      eval: vi.fn(async () => {
        throw new Error('eval unavailable');
      }),
      get: vi.fn(async () => 'token-a'),
      del,
    } as unknown as Redis;
    await releaseTokenLock(fallbackRedis, 'lock:specs:pixel 8', 'token-a');
    expect(del).toHaveBeenCalledWith('lock:specs:pixel 8');
  });
});

describe('getRawCatalog cache shape and singleflight', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function largeCatalogResponse(): Response {
    const devices = Array.from({ length: 1001 }, (_, i) => [
      1,
      1000 + i,
      `Model ${i}`,
      '',
      `model-${i}.jpg`,
      '',
    ]);
    const resp = new Response(JSON.stringify([{ 1: 'Samsung' }, devices]), { status: 200 });
    Object.defineProperty(resp, 'url', {
      value: 'https://www.gsmarena.com/quicksearch-82698.jpg',
    });
    return resp;
  }

  it('treats a cached catalog with too few devices as a miss', async () => {
    const fake = new FakeRedis();
    const indexUrl = 'https://www.gsmarena.com/quicksearch-82698.jpg';
    const cacheKey = `cache:gsm_quicksearch_catalog:${createHash('sha256').update(indexUrl).digest('hex').slice(0, 12)}`;
    fake.store.set(cacheKey, JSON.stringify([[{ 1: 'Samsung' }], [[1, 1, 'Tiny', '', 'tiny.jpg', '']]]));
    const fetchMock = vi.fn(async () => largeCatalogResponse());
    vi.stubGlobal('fetch', fetchMock);
    const data = await getRawCatalog(asRedis(fake));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(Array.isArray(data?.[1])).toBe(true);
    expect((data[1] as unknown[]).length).toBe(1001);
  });

  it('shares one in-flight fetch across concurrent calls', async () => {
    const fetchMock = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      return largeCatalogResponse();
    });
    vi.stubGlobal('fetch', fetchMock);
    const [first, second] = await Promise.all([getRawCatalog(null), getRawCatalog(null)]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((first[1] as unknown[]).length).toBe(1001);
    expect(second).toBe(first);
  });
});

describe('lookupSpecById', () => {
  const pixelEntry = catalogFixture().find((d) => d.devId === '2001') as CatalogDevice;

  function byIdPageHtml(): string {
    return (
      '<html><body><h1 class="specs-phone-name-title">Google Pixel 8</h1>' +
      '<div id="specs-list">' +
      '<table><tr><th>Display</th></tr>' +
      '<tr><td class="ttl">Type</td><td class="nfo">OLED</td></tr>' +
      '<tr><td class="ttl">Size</td><td class="nfo">6.2 inches</td></tr>' +
      '<tr><td class="ttl">Resolution</td><td class="nfo">1080 x 2400</td></tr></table>' +
      '<table><tr><th>Platform</th></tr>' +
      '<tr><td class="ttl">Chipset</td><td class="nfo">Google Tensor G3</td></tr></table>' +
      '</div></body></html>'
    );
  }

  it('serves a valid cached payload by devId without fetching', async () => {
    const fake = new FakeRedis();
    fake.store.set('specs:url:2001', JSON.stringify(validPayload()));
    const fetchMock = vi.fn(async () => {
      throw new Error('fetch must not run on a cache hit');
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const outcome = await lookupSpecById({
        entry: pixelEntry,
        redis: asRedis(fake),
        signal: new AbortController().signal,
      });
      expect(outcome.kind).toBe('hit');
      if (outcome.kind === 'hit') {
        expect(outcome.payload.cached).toBe(true);
        expect(outcome.payload.matched_device).toBe('Google Pixel 8');
      }
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('learns codename dictionary entries on a cache hit', async () => {
    const fake = new FakeRedis();
    fake.store.set(
      'specs:url:2001',
      JSON.stringify(
        validPayload({
          matched_device: 'ZTE RedMagic Astra',
          specifications: {
            Misc: { Models: 'NP05J' },
            Display: { Type: 'OLED' },
          },
        }),
      ),
    );
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('fetch must not run on a cache hit');
      }),
    );
    try {
      const outcome = await lookupSpecById({
        entry: pixelEntry,
        redis: asRedis(fake),
        signal: new AbortController().signal,
      });
      expect(outcome.kind).toBe('hit');
      expect(fake.store.get('device:np05j')).toBe('ZTE RedMagic Astra');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('extracts on a cache miss and writes payload plus index entry', async () => {
    const fake = new FakeRedis();
    const fetchMock = vi.fn(async () => new Response(byIdPageHtml(), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const outcome = await lookupSpecById({
        entry: pixelEntry,
        redis: asRedis(fake),
        signal: new AbortController().signal,
      });
      expect(outcome.kind).toBe('hit');
      if (outcome.kind === 'hit') {
        expect(outcome.payload.cached).toBe(false);
        expect(outcome.payload.matched_device).toBe('Google Pixel 8');
        expect(outcome.payload.specifications.Platform?.Chipset).toBe('Google Tensor G3');
      }
      expect(fetchMock).toHaveBeenCalled();
      const stored = JSON.parse(String(fake.store.get('specs:url:2001')));
      expect(stored.matched_device).toBe('Google Pixel 8');
      const members = [...(fake.zsets.get('specs:index')?.keys() ?? [])];
      expect(members).toEqual(['google pixel 8|2001']);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('evicts an invalid cached payload then extracts fresh', async () => {
    const fake = new FakeRedis();
    fake.store.set('specs:url:2001', JSON.stringify({ matched_device: '', specifications: {} }));
    vi.stubGlobal('fetch', vi.fn(async () => new Response(byIdPageHtml(), { status: 200 })));
    try {
      const outcome = await lookupSpecById({
        entry: pixelEntry,
        redis: asRedis(fake),
        signal: new AbortController().signal,
      });
      expect(outcome.kind).toBe('hit');
      const stored = JSON.parse(String(fake.store.get('specs:url:2001')));
      expect(stored.matched_device).toBe('Google Pixel 8');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('extractModelCodes + dictionary writes', () => {
  it('extracts letter+digit codes from Misc Models', () => {
    expect(
      extractModelCodes({
        Misc: { Colors: 'Eclipse Black, Starfrost', Models: 'NP05J, NP05JX', Price: 'About 500 EUR' },
      }),
    ).toEqual(['NP05J', 'NP05JX']);
  });

  it('ignores codes without digits or letters and other sections', () => {
    expect(
      extractModelCodes({
        Misc: { Models: 'Black, 12345, SM-S928B', Colors: 'NP05J' },
        Network: { Models: 'XX1' },
      }),
    ).toEqual(['SM-S928B', 'XX1']);
  });

  it('writeSpecsCache stores device:<code> dictionary entries', async () => {
    const fake = new FakeRedis();
    const payload = validPayload({
      matched_device: 'ZTE RedMagic Astra',
      search_query: 'NP05J',
      specifications: {
        Misc: { Models: 'NP05J', Colors: 'Black' },
        Display: { Type: 'OLED' },
      },
    }) as never;
    await writeSpecsCache(
      asRedis(fake),
      payload,
      'https://www.gsmarena.com/zte-nubia-red-magic-tablet-3-pro-13939.php',
    );
    expect(fake.store.get('device:np05j')).toBe('ZTE RedMagic Astra');
  });
});

describe('compact search matching', () => {
  it('finds Galaxy S24 Ultra from spacing-free input', () => {
    const match = searchCatalog(catalogFixture(), 'galaxys24ultra');
    expect(match?.matchedName).toBe('Samsung Galaxy S24 Ultra');
  });

  it('finds iPhone 16 from iphone16 input', () => {
    const catalog = parseCatalogDevices([
      { 1: 'Apple' },
      [[1, '13317', 'iPhone 16', 'iphone16 apple', 'apple-iphone-16.jpg', '']],
    ]);
    const match = searchCatalog(catalog, 'iphone16');
    expect(match?.matchedName).toBe('Apple iPhone 16');
  });

  it('prefers the exact alt-name device over a newer sibling (Astra vs Astra 2)', () => {
    const catalog = parseCatalogDevices([
      { 62: 'ZTE' },
      [
        [62, '14762', 'RedMagic Gaming Tablet 5 Pro', 'redmagic tablet5pro astra2', 'zte-redmagic-astra2.jpg', 'RedMagic Astra 2'],
        [62, '13939', 'RedMagic Tablet 3 Pro', 'redmagic tablet3pro rmt3p', 'zte-nubia-red-magic-tablet-3-pro.jpg', 'RedMagic Astra'],
      ],
    ]);
    const match = searchCatalog(catalog, 'ZTE RedMagic Astra');
    expect(match?.matchedName).toBe('ZTE RedMagic Tablet 3 Pro');
    expect(match?.matchedUrl).toContain('-13939.php');
  });
});

describe('discoverViaGsmarenaSearch + codename lookup', () => {
  const searchHtml = [
    '<html><body><div class="makers"><ul>',
    '<li><a href="zte-nubia-red-magic-tablet-3-pro-13939.php"><img src="https://fdn2.gsmarena.com/vv/bigpic/zte-nubia-red-magic-tablet-3-pro.jpg" />ZTE nubia RedMagic Tablet 3 Pro</a></li>',
    '<li><a href="zte-axon-40-ultra-11500.php">ZTE Axon 40 Ultra</a></li>',
    '</ul></div></body></html>',
  ].join('');

  const codenameCatalogJson = JSON.stringify([
    { 62: 'ZTE' },
    [[62, '13939', 'RedMagic Tablet 3 Pro', 'redmagic tablet3pro rmt3p', 'zte-nubia-red-magic-tablet-3-pro.jpg', 'RedMagic Astra']],
  ]);

  function devicePageHtml(): string {
    return (
      '<html><body><h1 class="specs-phone-name-title">ZTE RedMagic Astra</h1>' +
      '<div id="specs-list">' +
      '<table><tr><th>Display</th></tr>' +
      '<tr><td class="ttl">Type</td><td class="nfo">OLED</td></tr>' +
      '<tr><td class="ttl">Size</td><td class="nfo">9.06 inches</td></tr>' +
      '<tr><td class="ttl">Resolution</td><td class="nfo">2056 x 2368</td></tr></table>' +
      '<table><tr><th>Platform</th></tr>' +
      '<tr><td class="ttl">Chipset</td><td class="nfo">Snapdragon 8 Elite</td></tr></table>' +
      '</div></body></html>'
    );
  }

  function routedFetch() {
    vi.stubEnv('ENABLE_GSMARENA_SITE_SEARCH', '1');
    return vi.fn(async (url: unknown) => {
      const u = String(url);
      if (u.includes('quicksearch')) {
        return new Response(codenameCatalogJson, { status: 200 });
      }
      if (u.includes('res.php3')) {
        return new Response(searchHtml, { status: 200 });
      }
      if (u.includes('13939')) {
        return new Response(devicePageHtml(), { status: 200 });
      }
      return new Response('not found', { status: 404 });
    });
  }

  it('returns the first device result for a codename with no catalog tokens', async () => {
    vi.stubGlobal('fetch', routedFetch());
    try {
      const found = await discoverViaGsmarenaSearch('NP05J');
      expect(found?.url).toBe('https://www.gsmarena.com/zte-nubia-red-magic-tablet-3-pro-13939.php');
      expect(found?.matchedName).toContain('RedMagic Tablet 3 Pro');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('looks up NP05J end to end and indexes it under its devId', async () => {
    const fake = new FakeRedis();
    vi.stubGlobal('fetch', routedFetch());
    try {
      const outcome = await lookupSpecByModel({
        model: 'NP05J',
        redis: asRedis(fake),
        signal: new AbortController().signal,
      });
      expect(outcome.kind).toBe('hit');
      if (outcome.kind === 'hit') {
        expect(outcome.payload.matched_device).toBe('ZTE RedMagic Astra');
        expect(outcome.payload.specifications.Platform?.Chipset).toBe('Snapdragon 8 Elite');
      }
      const stored = JSON.parse(String(fake.store.get('specs:url:13939')));
      expect(stored.matched_device).toBe('ZTE RedMagic Astra');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('scores a full-token dictionary translation at or above threshold', () => {
    const catalog = parseCatalogDevices([
      { 62: 'ZTE' },
      [[62, '13939', 'RedMagic Tablet 3 Pro', 'redmagic tablet3pro rmt3p', 'zte-nubia-red-magic-tablet-3-pro.jpg', 'RedMagic Astra']],
    ]);
    const match = searchCatalog(catalog, 'ZTE RedMagic Astra');
    expect(match?.matchedName).toBe('ZTE RedMagic Tablet 3 Pro');
  });

  it('lazy-backfills codenames on a dictionary miss and resolves NP05J', async () => {
    const fake = new FakeRedis();
    fake.store.set(
      'specs:url:13939',
      JSON.stringify(
        validPayload({
          matched_device: 'ZTE RedMagic Astra',
          specifications: {
            Misc: { Models: 'NP05J' },
            Display: { Type: 'OLED' },
            Platform: { Chipset: 'Snapdragon 8 Elite' },
          },
        }),
      ),
    );
    vi.stubGlobal('fetch', routedFetch());
    try {
      const outcome = await lookupSpecByModel({
        model: 'NP05J',
        redis: asRedis(fake),
        signal: new AbortController().signal,
      });
      expect(outcome.kind).toBe('hit');
      if (outcome.kind === 'hit') {
        expect(outcome.payload.matched_device).toBe('ZTE RedMagic Astra');
      }
      expect(fake.store.get('device:np05j')).toBe('ZTE RedMagic Astra');
      expect(fake.store.get('device:codes:backfilled')).toBe('1');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('learns codenames on a Tier 1 cache hit', async () => {
    const fake = new FakeRedis();
    fake.store.set('url_map:np05j', 'https://www.gsmarena.com/zte-nubia-red-magic-tablet-3-pro-13939.php');
    fake.store.set(
      'specs:url:13939',
      JSON.stringify(
        validPayload({
          matched_device: 'ZTE RedMagic Astra',
          specifications: {
            Misc: { Models: 'NP05J' },
            Display: { Type: 'OLED' },
          },
        }),
      ),
    );
    vi.stubGlobal('fetch', routedFetch());
    try {
      const outcome = await lookupSpecByModel({
        model: 'NP05J',
        redis: asRedis(fake),
        signal: new AbortController().signal,
      });
      expect(outcome.kind).toBe('hit');
      expect(fake.store.get('device:np05j')).toBe('ZTE RedMagic Astra');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('brand conflict guard and Nothing A059P regression', () => {
  const mixedCatalog = () =>
    parseCatalogDevices([
      { 1: 'Samsung', 2: 'Nothing' },
      [
        [1, 12548, 'Galaxy A05', 'galaxy a05', 'samsung-galaxy-a05.jpg', ''],
        [1, 13265, 'Galaxy A06', 'galaxy a06', 'samsung-galaxy-a06.jpg', ''],
        [2, 13649, 'Phone (3a) Pro', 'phone 3a pro', 'nothing-phone-3a-pro.jpg', ''],
      ],
    ]);

  const a05Html =
    '<html><body><h1 class="specs-phone-name-title">Samsung Galaxy A05</h1>' +
    '<div id="specs-list"><table><tr><th>Misc</th></tr>' +
    '<tr><td class="ttl">Models</td><td class="nfo">SM-A055F, SM-A055F/DS, SM-A055M</td></tr>' +
    '<tr><td class="ttl">Colors</td><td class="nfo">Black</td></tr>' +
    '<tr><td class="ttl">SAR</td><td class="nfo">1.0</td></tr></table></div></body></html>';

  const nothing3aProHtml =
    '<html><body><h1 class="specs-phone-name-title">Nothing Phone (3a) Pro</h1>' +
    '<div id="specs-list"><table><tr><th>Misc</th></tr>' +
    '<tr><td class="ttl">Models</td><td class="nfo">A059P</td></tr>' +
    '<tr><td class="ttl">Colors</td><td class="nfo">Black, Gray</td></tr>' +
    '<tr><td class="ttl">SAR</td><td class="nfo">0.9</td></tr></table></div></body></html>';

  const nothingSearchHtml =
    '<html><body><div class="makers"><ul>' +
    '<li><a href="nothing-phone-3a-pro-13649.php">Nothing Phone (3a) Pro</a></li>' +
    '</ul></div></body></html>';

  it('extracts canonical brand families and flags only cross-family conflicts', () => {
    expect(extractLeadingBrand('Nothing A059P')).toBe('nothing');
    expect(extractLeadingBrand('CMF Phone 1')).toBe('nothing');
    expect(extractLeadingBrand('Redmi Note 13')).toBe('xiaomi');
    expect(brandContradictsQuery('Nothing A059P', 'Samsung Galaxy A05')).toBe(true);
    expect(brandContradictsQuery('Xiaomi Redmi Note 13', 'Redmi Note 13')).toBe(false);
    expect(brandContradictsQuery('Nothing CMF Phone 1', 'CMF Phone 1')).toBe(false);
    expect(brandContradictsQuery('ZTE RedMagic Astra', 'nubia RedMagic Astra')).toBe(false);
    expect(brandContradictsQuery('Vivo iQOO 12', 'iQOO 12')).toBe(false);
    expect(brandContradictsQuery('Motorola Edge 50', 'Moto Edge 50')).toBe(false);
    expect(brandContradictsQuery('A059P', 'Samsung Galaxy A05')).toBe(false);
    expect(brandContradictsQuery('phone A556B', 'Samsung Galaxy A55')).toBe(false);
  });

  it('never applies Samsung heuristics to explicit non-Samsung brand queries', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html></html>', { status: 200 })));
    try {
      expect(await discoverDeviceUrl('Nothing A059P', null, { catalog: mixedCatalog() })).toBeNull();
      expect(await discoverDeviceUrl('Nothing A065', null, { catalog: mixedCatalog() })).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('resolves Nothing A059P through the device dictionary when learned', async () => {
    const fake = new FakeRedis();
    fake.store.set('device:a059p', 'Nothing Phone (3a) Pro');
    const found = await discoverDeviceUrl('Nothing A059P', asRedis(fake), { catalog: mixedCatalog() });
    expect(found?.matchedName).toBe('Nothing Phone (3a) Pro');
    expect(found?.url).toContain('-13649.php');
  });

  it('refuses to bind a cross-brand url_map alias in writeSpecsCache', async () => {
    const fake = new FakeRedis();
    const wrongPayload = validPayload({
      search_query: 'Nothing A059P',
      matched_device: 'Samsung Galaxy A05',
      specifications: {
        Misc: { Models: 'SM-A055F' },
        Display: { Type: 'PLS LCD' },
      },
    });
    await writeSpecsCache(
      asRedis(fake),
      wrongPayload,
      'https://www.gsmarena.com/samsung-galaxy-a05-12548.php',
    );
    expect(fake.store.has('url_map:nothing a059p')).toBe(false);
    expect(fake.store.get('url_map:samsung galaxy a05')).toBe(
      'https://www.gsmarena.com/samsung-galaxy-a05-12548.php',
    );
  });

  it('evicts a poisoned url_map:nothing a059p binding and resolves via site search', async () => {
    vi.stubEnv('ENABLE_GSMARENA_SITE_SEARCH', '1');
    const fake = new FakeRedis();
    fake.store.set('url_map:nothing a059p', 'https://www.gsmarena.com/samsung-galaxy-a05-12548.php');
    fake.store.set(
      'specs:url:12548',
      JSON.stringify(
        validPayload({
          search_query: 'Nothing A059P',
          matched_device: 'Samsung Galaxy A05',
          specifications: {
            Misc: { Models: 'SM-A055F' },
            Display: { Type: 'PLS LCD' },
          },
        }),
      ),
    );
    const catalogJson = JSON.stringify([
      { 1: 'Samsung', 2: 'Nothing' },
      [
        [1, '12548', 'Galaxy A05', 'galaxy a05', 'samsung-galaxy-a05.jpg', ''],
        [2, '13649', 'Phone (3a) Pro', 'phone 3a pro', 'nothing-phone-3a-pro.jpg', ''],
      ],
    ]);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: unknown) => {
        const u = String(url);
        if (u.includes('quicksearch')) return new Response(catalogJson, { status: 200 });
        if (u.includes('res.php3')) return new Response(nothingSearchHtml, { status: 200 });
        if (u.includes('13649')) return new Response(nothing3aProHtml, { status: 200 });
        return new Response('not found', { status: 404 });
      }),
    );
    try {
      const outcome = await lookupSpecByModel({
        model: 'Nothing A059P',
        redis: asRedis(fake),
        signal: new AbortController().signal,
      });
      expect(outcome.kind).toBe('hit');
      if (outcome.kind === 'hit') {
        expect(outcome.payload.matched_device).toBe('Nothing Phone (3a) Pro');
      }
      expect(fake.store.get('url_map:nothing a059p')).toBe(
        'https://www.gsmarena.com/nothing-phone-3a-pro-13649.php',
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('falls back to GSMArena site search when bare A059P heuristic contradicts Misc models', async () => {
    vi.stubEnv('ENABLE_GSMARENA_SITE_SEARCH', '1');
    const fake = new FakeRedis();
    const catalogJson = JSON.stringify([
      { 1: 'Samsung', 2: 'Nothing' },
      [
        [1, '12548', 'Galaxy A05', 'galaxy a05', 'samsung-galaxy-a05.jpg', ''],
        [2, '13649', 'Phone (3a) Pro', 'phone 3a pro', 'nothing-phone-3a-pro.jpg', ''],
      ],
    ]);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: unknown) => {
        const u = String(url);
        if (u.includes('quicksearch')) return new Response(catalogJson, { status: 200 });
        if (u.includes('12548')) return new Response(a05Html, { status: 200 });
        if (u.includes('res.php3')) return new Response(nothingSearchHtml, { status: 200 });
        if (u.includes('13649')) return new Response(nothing3aProHtml, { status: 200 });
        return new Response('not found', { status: 404 });
      }),
    );
    try {
      const outcome = await lookupSpecByModel({
        model: 'A059P',
        redis: asRedis(fake),
        signal: new AbortController().signal,
      });
      expect(outcome.kind).toBe('hit');
      if (outcome.kind === 'hit') {
        expect(outcome.payload.matched_device).toBe('Nothing Phone (3a) Pro');
      }
      expect(fake.store.get('url_map:a059p')).toBe(
        'https://www.gsmarena.com/nothing-phone-3a-pro-13649.php',
      );
      expect(fake.store.get('device:a059p')).toBe('Nothing Phone (3a) Pro');
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });
});
