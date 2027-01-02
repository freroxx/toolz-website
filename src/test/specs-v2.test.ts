import { describe, it, expect, vi, afterEach } from 'vitest';
import type { Redis } from '@upstash/redis';
import {
  computeIndexScore,
  decodePlaySupportedDevicesCsv,
  extractSpecMeta,
  isPayloadStale,
  mergeIdentityCandidates,
  parsePlaySupportedDevicesCsv,
} from '../../api/_lib/device-identity.js';
import {
  buildCatalogDeviceUrl,
  discoverDeviceUrl,
  extractQuicksearchUrlFromHtml,
  fetchHtml,
  parseCatalogDevices,
  parseSamsungDynamic,
  parseSpecPage,
  payloadContradictsCodeQuery,
  searchCatalogRanked,
} from '../../api/_lib/gsmarena.js';
import { ttlWithJitter } from '../../api/_lib/redis-utils.js';

describe('specs v2 matching & wrong-device regressions', () => {
  it('resolves Samsung FE, S25, and S26 codes correctly', () => {
    expect(parseSamsungDynamic('SM-S721B')).toBe('Samsung Galaxy S24 FE');
    expect(parseSamsungDynamic('SM-S711B')).toBe('Samsung Galaxy S23 FE');
    expect(parseSamsungDynamic('SM-S938B')).toBe('Samsung Galaxy S25 Ultra');
    expect(parseSamsungDynamic('SM-S936B')).toBe('Samsung Galaxy S25+');
    expect(parseSamsungDynamic('SM-S931B')).toBe('Samsung Galaxy S25');
    expect(parseSamsungDynamic('SM-S948B')).toBe('Samsung Galaxy S26 Ultra');
    expect(parseSamsungDynamic('SM-S947B')).toBe('Samsung Galaxy S26+');
    expect(parseSamsungDynamic('SM-S942B')).toBe('Samsung Galaxy S26');
  });

  it('rejects sibling Xiaomi/Poco model collisions (2201116SG vs 2201116PG)', () => {
    const pocoPayload = {
      search_query: '2201116PG',
      search_name: 'Xiaomi Poco X4 Pro 5G',
      matched_device: 'Xiaomi Poco X4 Pro 5G',
      source_url: 'https://www.gsmarena.com/xiaomi_poco_x4_pro_5g-11371.php',
      image: '',
      specifications: { Misc: { Models: '2201116PG, 2201116PI' } },
    };
    expect(payloadContradictsCodeQuery('2201116SG', pocoPayload)).toBe(true);
    expect(payloadContradictsCodeQuery('2201116PG', pocoPayload)).toBe(false);
  });

  it('still allows Samsung SM-X###Y regional pairs', () => {
    const s24Payload = {
      search_query: 'SM-A556B',
      search_name: 'Samsung Galaxy A55',
      matched_device: 'Samsung Galaxy A55',
      source_url: 'https://www.gsmarena.com/samsung_galaxy_a55-12824.php',
      image: '',
      specifications: { Misc: { Models: 'SM-A556B, SM-A556B/DS' } },
    };
    expect(payloadContradictsCodeQuery('SM-A556E', s24Payload)).toBe(false);
  });

  it('fixes Xiaomi 2201116SG and Pixel 9 TOKAY mappings', async () => {
    const catalog = parseCatalogDevices([
      { 1: 'Xiaomi', 2: 'Google' },
      [
        [1, 11333, 'Redmi Note 11 Pro 5G', '', 'xiaomi-redmi-note-11-pro-5g.jpg', ''],
        [1, 11371, 'Poco X4 Pro 5G', '', 'xiaomi-poco-x4-pro-5g.jpg', ''],
        [2, 13219, 'Pixel 9', '', 'google-pixel-9.jpg', ''],
      ],
    ]);
    const redmi = await discoverDeviceUrl('2201116SG', null, { catalog });
    expect(redmi?.matchedName).toBe('Xiaomi Redmi Note 11 Pro 5G');
    const poco = await discoverDeviceUrl('2201116PG', null, { catalog });
    expect(poco?.matchedName).toBe('Xiaomi Poco X4 Pro 5G');
    const pixel = await discoverDeviceUrl('TOKAY', null, { catalog });
    expect(pixel?.matchedName).toBe('Google Pixel 9');
  });

  it('keeps image filenames out of compact matching and handles 12-token queries without float drift', () => {
    const catalog = parseCatalogDevices([
      { 1: 'Samsung' },
      [
        [
          1,
          12548,
          'Galaxy Alpha Beta Gamma Delta Epsilon Zeta Eta Theta Iota Kappa',
          'extra',
          'samsung-secretimgtoken.jpg',
          '',
        ],
      ],
    ]);
    expect(searchCatalogRanked(catalog, 'secretimgtoken')).toHaveLength(0);
    const ranked12 = searchCatalogRanked(
      catalog,
      'Samsung Galaxy Alpha Beta Gamma Delta Epsilon Zeta Eta Theta Iota Kappa',
    );
    expect(ranked12.length).toBe(1);
    expect(ranked12[0].score).toBeGreaterThanOrEqual(100);
  });

  it('prefers canonical slug over image filename when present', () => {
    const built = buildCatalogDeviceUrl({
      devId: '13649',
      brand: 'Nothing',
      model: 'Phone (3a) Pro',
      fullName: 'Nothing Phone (3a) Pro',
      searchable: '',
      img: 'nothing-phone-3a-pro-new.jpg',
      altName: '',
      slug: 'nothing_phone_(3a)_pro-13649',
    });
    expect(built.url).toBe('https://www.gsmarena.com/nothing_phone_(3a)_pro-13649.php');
  });

  it('does not call res.php3 when ENABLE_GSMARENA_SITE_SEARCH is unset', async () => {
    const fetchMock = vi.fn(async () => new Response('<html></html>', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const result = await discoverDeviceUrl('UNLISTED99Z', null, { catalog: [] });
      expect(result).toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('parseSpecPage & extractSpecMeta', () => {
  it('preserves <br> lines, appends blank-ttl continuation rows, and extracts data-spec meta', () => {
    const html = `
      <html><body>
        <h1 class="specs-phone-name-title">Nothing Phone (3a) Pro</h1>
        <div id="specs-list">
          <table>
            <tr><th>Launch</th></tr>
            <tr><td class="ttl">Announced</td><td class="nfo" data-spec="year">2025, March 04</td></tr>
            <tr><td class="ttl">Status</td><td class="nfo" data-spec="status">Available. Released 2025, March 11</td></tr>
          </table>
          <table>
            <tr><th>Display</th></tr>
            <tr><td class="ttl">Type</td><td class="nfo" data-spec="displaytype">AMOLED, 120Hz, HDR10+</td></tr>
            <tr><td class="ttl">Size</td><td class="nfo" data-spec="displaysize">6.77 inches, 111.5 cm2</td></tr>
            <tr><td class="ttl">Resolution</td><td class="nfo" data-spec="displayresolution">1080 x 2392 pixels</td></tr>
          </table>
          <table>
            <tr><th>Memory</th></tr>
            <tr><td class="ttl">Internal</td><td class="nfo" data-spec="internalmemory">128GB 8GB RAM<br>256GB 12GB RAM</td></tr>
            <tr><td class="ttl">&nbsp;</td><td class="nfo">UFS 2.2</td></tr>
          </table>
          <table>
            <tr><th>Platform</th></tr>
            <tr><td class="ttl">Chipset</td><td class="nfo" data-spec="chipset">Qualcomm Snapdragon 7s Gen 3 (4 nm)</td></tr>
          </table>
          <table>
            <tr><th>Battery</th></tr>
            <tr><td class="ttl">Type</td><td class="nfo" data-spec="batdescription1">Li-Ion 5000 mAh</td></tr>
          </table>
          <table>
            <tr><th>Body</th></tr>
            <tr><td class="ttl">Weight</td><td class="nfo" data-spec="weight">211 g (7.44 oz)</td></tr>
            <tr><td class="ttl"></td><td class="nfo" data-spec="bodyother">IP64 dust tight</td></tr>
          </table>
          <table>
            <tr><th>Main Camera</th></tr>
            <tr><td class="ttl">Triple</td><td class="nfo" data-spec="cam1modules">50 MP, f/1.9</td></tr>
          </table>
          <table>
            <tr><th>Network</th></tr>
            <tr><td class="ttl">Technology</td><td class="nfo" data-spec="nettech">GSM / HSPA / LTE / 5G</td></tr>
          </table>
          <table>
            <tr><th>Comms</th></tr>
            <tr><td class="ttl">NFC</td><td class="nfo" data-spec="nfc">Yes</td></tr>
          </table>
          <table>
            <tr><th>Misc</th></tr>
            <tr><td class="ttl">Models</td><td class="nfo" data-spec="models">A059P</td></tr>
          </table>
        </div>
      </body></html>
    `;
    const parsed = parseSpecPage(html);
    expect(parsed.specifications?.Memory.Internal).toBe('128GB 8GB RAM\n256GB 12GB RAM\nUFS 2.2');
    expect(parsed.dataSpecs?.models).toBe('A059P');

    const meta = extractSpecMeta({
      devId: '13649',
      slug: 'nothing_phone_(3a)_pro-13649',
      matchedDevice: parsed.name,
      rawDataSpecs: parsed.dataSpecs,
      specifications: parsed.specifications,
      models: ['A059P'],
      nowMs: 1_700_000_000_000,
    });
    expect(meta.year).toBe(2025);
    expect(meta.status).toBe('Available');
    expect(meta.displayInches).toBe(6.77);
    expect(meta.displayRes).toBe('1080x2392');
    expect(meta.refreshHz).toBe(120);
    expect(meta.ramGb).toEqual([8, 12]);
    expect(meta.storageGb).toEqual([128, 256]);
    expect(meta.batteryMah).toBe(5000);
    expect(meta.weightG).toBe(211);
    expect(meta.cameraMpMain).toBe(50);
    expect(meta.has5g).toBe(true);
    expect(meta.hasNfc).toBe(true);
    expect(meta.ipRating).toBe('IP64');
  });
});

describe('device-identity helpers', () => {
  it('decodes UTF-16LE Google Play CSV with BOM and parses columns', () => {
    const csv = 'Retail Branding,Marketing Name,Device,Model\nNothing,"Phone (3a) Pro",asteroids,A059P\n';
    const utf16 = new Uint8Array(2 + csv.length * 2);
    utf16[0] = 0xff;
    utf16[1] = 0xfe;
    for (let i = 0; i < csv.length; i += 1) {
      const code = csv.charCodeAt(i);
      utf16[2 + i * 2] = code & 0xff;
      utf16[2 + i * 2 + 1] = code >> 8;
    }
    const decoded = decodePlaySupportedDevicesCsv(utf16);
    const rows = parsePlaySupportedDevicesCsv(decoded);
    expect(rows).toEqual([
      {
        retailBranding: 'Nothing',
        marketingName: 'Phone (3a) Pro',
        device: 'asteroids',
        model: 'A059P',
      },
    ]);
  });

  it('merges candidates by authority without clobbering siblings', () => {
    const merged = mergeIdentityCandidates(
      [{ name: 'Samsung Galaxy A06', brand: 'samsung', devId: '13265', src: 'gsm_misc', conf: 100 }],
      [
        { name: 'Nothing Phone (2)', brand: 'nothing', src: 'play_csv', conf: 85 },
        { name: 'Wrong Samsung', brand: 'samsung', devId: '13265', src: 'heuristic', conf: 40 },
      ],
    );
    expect(merged).toHaveLength(2);
    expect(merged[0].name).toBe('Samsung Galaxy A06');
    expect(merged[1].name).toBe('Nothing Phone (2)');
  });

  it('applies status-aware staleness refresh rules', () => {
    const now = 1_767_350_000_000;
    const day = 86_400_000;
    expect(isPayloadStale({ status: 'Rumored', updatedAt: now - 12 * day }, undefined, now)).toBe(true);
    expect(isPayloadStale({ status: 'Rumored', updatedAt: now - 2 * day }, undefined, now)).toBe(false);
    expect(isPayloadStale({ status: 'Available', updatedAt: now - 30 * day }, undefined, now)).toBe(false);
    expect(isPayloadStale({ status: 'Available', updatedAt: now - 200 * day }, undefined, now)).toBe(true);
    expect(isPayloadStale({ status: 'Discontinued', updatedAt: now - 900 * day }, undefined, now)).toBe(false);
  });

  it('computes stable -devId index scores and bounded TTL jitter', () => {
    expect(computeIndexScore('13649')).toBe(-13649);
    expect(computeIndexScore('12548')).toBe(-12548);
    expect(computeIndexScore('13649')).toBeLessThan(computeIndexScore('12548'));
    for (let i = 0; i < 20; i += 1) {
      const ttl = ttlWithJitter(1000, 0.1);
      expect(ttl).toBeGreaterThanOrEqual(900);
      expect(ttl).toBeLessThanOrEqual(1100);
    }
  });

  it('extracts latest quicksearch URL from homepage HTML', () => {
    expect(extractQuicksearchUrlFromHtml('<script>var u="/quicksearch-83281.jpg";</script>')).toBe(
      'https://www.gsmarena.com/quicksearch-83281.jpg',
    );
  });
});

describe('ScraperAPI escalation order', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('escalates plain -> premium -> render+premium without stopping on Turnstile', async () => {
    vi.stubEnv('SCRAPER_API_KEY', 'test-key-9999');
    const seen: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: unknown) => {
        const u = String(url);
        seen.push(u);
        if (!u.includes('api.scraperapi.com')) {
          return new Response('<div>cf-turnstile</div>', { status: 200 });
        }
        if (u.includes('render=true') && u.includes('premium=true')) {
          return new Response('<html>rendered-ok</html>', { status: 200 });
        }
        return new Response('<div>cf-turnstile</div>', { status: 200 });
      }),
    );

    const mockRedis = {
      mget: async () => [null],
      get: async () => null,
      set: async () => 'OK',
      incrby: async () => 1,
      expire: async () => 1,
    } as unknown as Redis;

    const res = await fetchHtml('https://www.gsmarena.com/x-1.php', null, { redis: mockRedis });
    expect(res.text).toContain('rendered-ok');
    const proxyCalls = seen.filter((u) => u.includes('api.scraperapi.com'));
    expect(proxyCalls).toHaveLength(3);
    expect(proxyCalls[0]).not.toContain('premium=true');
    expect(proxyCalls[1]).toContain('premium=true');
    expect(proxyCalls[1]).not.toContain('render=true');
    expect(proxyCalls[2]).toContain('premium=true');
    expect(proxyCalls[2]).toContain('render=true');
  });
});
