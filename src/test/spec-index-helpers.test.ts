import { describe, it, expect } from 'vitest';
import {
  INDEX_PAGE_SIZE,
  buildDevicebotUrl,
  buildSpecApiUrl,
  indexKey,
  isSpecPayload,
  normalizeDeviceName,
  payloadDevId,
  countsAsNewIndexedSheet,
  payloadMatchesIndex,
  shouldAutoEnrich,
  type IndexDeviceEntry,
  type SpecPayload,
} from '@/components/spec/spec-data';

function entry(overrides: Partial<IndexDeviceEntry> = {}): IndexDeviceEntry {
  return {
    name: 'Samsung Galaxy S24 Ultra',
    model: 'Galaxy S24 Ultra',
    image: '',
    sourceUrl: 'https://www.gsmarena.com/samsung-galaxy-s24-ultra-1001.php',
    enriched: true,
    devId: '1001',
    ...overrides,
  };
}

function payload(overrides: Partial<SpecPayload> = {}): SpecPayload {
  return {
    search_query: 'Galaxy S24 Ultra',
    search_name: 'Samsung Galaxy S24 Ultra',
    matched_device: 'Samsung Galaxy S24 Ultra',
    source_url: 'https://www.gsmarena.com/samsung-galaxy-s24-ultra-1001.php',
    image: '',
    specifications: { Network: { Technology: 'GSM / LTE / 5G' } },
    ...overrides,
  };
}

describe('buildSpecApiUrl', () => {
  it('emits q, offset and limit by default and omits brand and index params', () => {
    expect(
      buildSpecApiUrl({ q: 'Pixel 8', brand: 'All', offset: 0, limit: 30 }),
    ).toBe('/api/spec?json=1&q=Pixel%208&offset=0&limit=30');
  });

  it('emits indexOffset and indexLimit only when defined, including zero', () => {
    expect(
      buildSpecApiUrl({ q: 'Pixel 8', brand: 'All', offset: 30, limit: 30 }),
    ).not.toContain('indexOffset');
    expect(
      buildSpecApiUrl({
        q: 'Pixel 8',
        brand: 'All',
        offset: 30,
        limit: 30,
        indexOffset: 0,
        indexLimit: 0,
      }),
    ).toContain('&indexOffset=0');
    expect(
      buildSpecApiUrl({
        q: 'Pixel 8',
        brand: 'All',
        offset: 30,
        limit: 30,
        indexOffset: 120,
        indexLimit: 60,
      }),
    ).toContain('&indexOffset=120');
    expect(
      buildSpecApiUrl({
        q: 'Pixel 8',
        brand: 'All',
        offset: 30,
        limit: 30,
        indexOffset: 120,
        indexLimit: 60,
      }),
    ).toContain('&indexLimit=60');
  });

  it('omits brand for empty string and All, includes it otherwise', () => {
    expect(buildSpecApiUrl({ q: 'x', brand: '', offset: 0, limit: 30 })).not.toContain('brand=');
    expect(buildSpecApiUrl({ q: 'x', brand: 'All', offset: 0, limit: 30 })).not.toContain('brand=');
    expect(buildSpecApiUrl({ q: 'x', brand: 'Samsung', offset: 0, limit: 30 })).toContain(
      '&brand=Samsung',
    );
  });

  it('encodes q and brand', () => {
    const url = buildSpecApiUrl({
      q: 'Galaxy S24 & <Pro>',
      brand: 'A&B',
      offset: 0,
      limit: 30,
    });
    expect(url).toContain(`q=${encodeURIComponent('Galaxy S24 & <Pro>')}`);
    expect(url).toContain('&brand=A%26B');
    expect(url).not.toContain('<Pro>');
  });
});

describe('buildDevicebotUrl', () => {
  it('encodes spaces', () => {
    expect(buildDevicebotUrl('Samsung Galaxy S24 Ultra')).toBe(
      '/api/devicebot?q=Samsung%20Galaxy%20S24%20Ultra',
    );
  });

  it('encodes special characters', () => {
    expect(buildDevicebotUrl('a+b&c=d?e#f')).toBe(
      `/api/devicebot?q=${encodeURIComponent('a+b&c=d?e#f')}`,
    );
    expect(buildDevicebotUrl('a+b&c=d?e#f')).not.toContain('a+b');
  });
});

describe('normalizeDeviceName', () => {
  it('trims, collapses whitespace and lowercases', () => {
    expect(normalizeDeviceName('  Samsung   Galaxy\tS24  ')).toBe('samsung galaxy s24');
    expect(normalizeDeviceName('PIXEL 8')).toBe('pixel 8');
    expect(normalizeDeviceName('')).toBe('');
  });

  it('preserves hyphens (current behavior, no hyphen normalization)', () => {
    expect(normalizeDeviceName('Galaxy-S24')).toBe('galaxy-s24');
    expect(normalizeDeviceName('Galaxy - S24')).toBe('galaxy - s24');
  });

  it('preserves underscores (current behavior, no underscore normalization)', () => {
    expect(normalizeDeviceName('Galaxy_S24')).toBe('galaxy_s24');
  });

  it('returns empty string for nullish input (current behavior)', () => {
    expect(normalizeDeviceName(null as unknown as string)).toBe('');
    expect(normalizeDeviceName(undefined as unknown as string)).toBe('');
  });
});

describe('indexKey', () => {
  it('is stable for the same entry', () => {
    const e = entry();
    expect(indexKey(e)).toBe(indexKey(e));
    expect(indexKey(e)).toBe(indexKey(entry()));
  });

  it('keys on devId when present, ignoring name and model', () => {
    expect(indexKey(entry())).toBe('id:1001');
    expect(indexKey(entry({ name: 'Other Name', model: 'Other Model' }))).toBe('id:1001');
  });

  it('differs when devId differs', () => {
    expect(indexKey(entry({ devId: '2002' }))).not.toBe(indexKey(entry()));
    expect(indexKey(entry({ devId: '2002' }))).toBe('id:2002');
  });

  it('falls back to normalized name and model when devId is empty or absent', () => {
    expect(indexKey(entry({ devId: '' }))).toBe('samsung galaxy s24 ultra|galaxy s24 ultra');
    expect(indexKey(entry({ devId: undefined as unknown as string }))).toBe(
      'samsung galaxy s24 ultra|galaxy s24 ultra',
    );
    expect(
      indexKey(
        entry({
          devId: '',
          name: '  SAMSUNG   Galaxy S24 Ultra ',
          model: 'GALAXY  S24 ULTRA',
        }),
      ),
    ).toBe(indexKey(entry({ devId: '' })));
  });

  it('differs when name or model differs and devId is absent', () => {
    expect(indexKey(entry({ devId: '', model: 'Galaxy S24' }))).not.toBe(
      indexKey(entry({ devId: '' })),
    );
    expect(indexKey(entry({ devId: '', name: 'Samsung Galaxy S24' }))).not.toBe(
      indexKey(entry({ devId: '' })),
    );
  });
});

describe('payloadDevId', () => {
  it('extracts the trailing numeric id from the source slug', () => {
    expect(payloadDevId(payload())).toBe('1001');
    expect(
      payloadDevId(
        payload({ source_url: 'https://www.gsmarena.com/google-pixel-8-2001.php?x=1#frag' }),
      ),
    ).toBe('2001');
  });

  it('returns empty string when the slug has no trailing numeric id', () => {
    expect(
      payloadDevId(payload({ source_url: 'https://www.gsmarena.com/samsung-galaxy-s24-ultra.php' })),
    ).toBe('');
    expect(payloadDevId(payload({ source_url: '' }))).toBe('');
  });
});

describe('payloadMatchesIndex', () => {
  it('matches on devId first when name, slug and model all differ', () => {
    expect(
      payloadMatchesIndex(
        payload({ matched_device: 'Different Name' }),
        entry({
          name: 'Another Name',
          model: 'Another Model',
          sourceUrl: 'https://www.gsmarena.com/unrelated-9999.php',
        }),
      ),
    ).toBe(true);
  });

  it('does not match on a different devId with no other signal in common', () => {
    expect(
      payloadMatchesIndex(
        payload({ matched_device: 'Different Name' }),
        entry({
          devId: '7777',
          name: 'Another Name',
          model: 'Another Model',
          sourceUrl: 'https://www.gsmarena.com/unrelated-9999.php',
        }),
      ),
    ).toBe(false);
  });

  it('matches on normalized name when devId is absent', () => {
    expect(
      payloadMatchesIndex(
        payload({ matched_device: '  samsung GALAXY s24 ultra ' }),
        entry({ devId: '', sourceUrl: 'https://www.gsmarena.com/other-9999.php' }),
      ),
    ).toBe(true);
  });

  it('matches on sourceUrl slug when names differ and devId is absent', () => {
    expect(
      payloadMatchesIndex(
        payload({ matched_device: 'Different Name' }),
        entry({ devId: '', name: 'Different Name 2' }),
      ),
    ).toBe(true);
    expect(
      payloadMatchesIndex(
        payload({ matched_device: 'Different Name' }),
        entry({
          devId: '',
          name: 'Different Name 2',
          sourceUrl: 'https://www.gsmarena.com/samsung-galaxy-s24-ultra-1001.php?x=1#frag',
        }),
      ),
    ).toBe(true);
  });

  it('matches sourceUrl slug across underscore and hyphen variants', () => {
    expect(
      payloadMatchesIndex(
        payload({
          matched_device: 'Different Name',
          source_url: 'https://www.gsmarena.com/samsung_galaxy_s24_ultra-1001.php',
        }),
        entry({ devId: '', name: 'Different Name 2' }),
      ),
    ).toBe(true);
  });

  it('matches on model slug when name and sourceUrl slug differ', () => {
    expect(
      payloadMatchesIndex(
        payload({
          matched_device: 'Different Name',
          source_url: 'https://www.gsmarena.com/samsung-galaxy-s24-ultra.php',
        }),
        entry({
          devId: '',
          name: 'Different Name 2',
          model: 'Samsung Galaxy S24 Ultra',
          sourceUrl: 'https://www.gsmarena.com/unrelated-9999.php',
        }),
      ),
    ).toBe(true);
  });

  it('returns false on mismatch', () => {
    expect(
      payloadMatchesIndex(
        payload({
          matched_device: 'Google Pixel 8',
          source_url: 'https://www.gsmarena.com/google-pixel-8-2001.php',
        }),
        entry(),
      ),
    ).toBe(false);
  });

  it('returns false for empty or invalid payload and entry fields', () => {
    expect(payloadMatchesIndex(payload({ matched_device: '', source_url: '' }), entry())).toBe(
      false,
    );
    expect(
      payloadMatchesIndex(payload({ matched_device: '   ', source_url: '' }), entry()),
    ).toBe(false);
    expect(payloadMatchesIndex(null as unknown as SpecPayload, entry())).toBe(false);
    expect(payloadMatchesIndex(payload(), null as unknown as IndexDeviceEntry)).toBe(false);
    expect(
      payloadMatchesIndex(
        payload({ matched_device: 'No Match', source_url: '' }),
        entry({ name: 'Other', model: '', sourceUrl: '' }),
      ),
    ).toBe(false);
  });
});

describe('isSpecPayload', () => {
  it('accepts a valid payload', () => {
    expect(
      isSpecPayload({
        matched_device: 'Google Pixel 8',
        specifications: { Network: { Technology: 'GSM' } },
      }),
    ).toBe(true);
  });

  it('rejects missing specifications', () => {
    expect(isSpecPayload({ matched_device: 'Google Pixel 8' })).toBe(false);
  });

  it('rejects empty specifications', () => {
    expect(
      isSpecPayload({ matched_device: 'Google Pixel 8', specifications: {} }),
    ).toBe(false);
  });

  it('rejects non-object and null input', () => {
    expect(isSpecPayload(null)).toBe(false);
    expect(isSpecPayload(undefined)).toBe(false);
    expect(isSpecPayload('Google Pixel 8')).toBe(false);
    expect(isSpecPayload(42)).toBe(false);
    expect(isSpecPayload([])).toBe(false);
  });

  it('rejects missing, blank or non-string matched_device', () => {
    expect(isSpecPayload({ specifications: { Network: { Technology: 'GSM' } } })).toBe(false);
    expect(
      isSpecPayload({ matched_device: '   ', specifications: { Network: { Technology: 'GSM' } } }),
    ).toBe(false);
    expect(
      isSpecPayload({ matched_device: 42, specifications: { Network: { Technology: 'GSM' } } }),
    ).toBe(false);
  });

  it('rejects array or null specifications', () => {
    expect(isSpecPayload({ matched_device: 'X', specifications: [] })).toBe(false);
    expect(isSpecPayload({ matched_device: 'X', specifications: null })).toBe(false);
  });

  it('documents current behavior: a specs key with empty inner record still passes', () => {
    expect(
      isSpecPayload({ matched_device: 'X', specifications: { Network: {} } }),
    ).toBe(true);
  });
});

describe('shouldAutoEnrich', () => {
  it('skips rows the server already reports as enriched', () => {
    expect(shouldAutoEnrich(entry({ enriched: true }))).toBe(false);
  });

  it('enqueues sheet-less rows', () => {
    expect(shouldAutoEnrich(entry({ enriched: false }))).toBe(true);
  });

  it('enqueues rows with no enriched flag (legacy shapes)', () => {
    const legacy = entry({ enriched: false });
    delete (legacy as Partial<IndexDeviceEntry>).enriched;
    expect(shouldAutoEnrich(legacy)).toBe(true);
  });
});

describe('countsAsNewIndexedSheet', () => {
  it('counts fresh writes (cached explicitly false or absent)', () => {
    expect(countsAsNewIndexedSheet(payload({ cached: false }), false)).toBe(true);
    expect(countsAsNewIndexedSheet(payload(), false)).toBe(true);
  });

  it('does not count cache hits', () => {
    expect(countsAsNewIndexedSheet(payload({ cached: true }), false)).toBe(false);
  });

  it('does not double-count payloads already loaded', () => {
    expect(countsAsNewIndexedSheet(payload({ cached: false }), true)).toBe(false);
  });
});

describe('INDEX_PAGE_SIZE', () => {
  it('equals the current page size', () => {
    expect(INDEX_PAGE_SIZE).toBe(120);
  });
});
