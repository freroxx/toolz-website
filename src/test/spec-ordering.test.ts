import { describe, it, expect } from 'vitest';
import { buildCatalogOrderMap, orderPayloadsByCatalog } from '../../api/spec';
import type { CatalogDevice } from '../../api/_lib/gsmarena';

function catalogEntry(devId: string): CatalogDevice {
  return {
    devId,
    brand: 'Samsung',
    model: `Model ${devId}`,
    fullName: `Samsung Model ${devId}`,
    searchable: `samsung model ${devId}`,
    img: `samsung-model-${devId}.jpg`,
    altName: '',
  };
}

function payload(devId: string, label = devId) {
  return {
    label,
    source_url: `https://www.gsmarena.com/samsung-model-${devId}-${devId}.php`,
  };
}

describe('buildCatalogOrderMap', () => {
  it('maps devId strings to catalog index', () => {
    const map = buildCatalogOrderMap([catalogEntry('3003'), catalogEntry('1001')]);
    expect(map.get('3003')).toBe(0);
    expect(map.get('1001')).toBe(1);
    expect(map.size).toBe(2);
  });

  it('first index wins on duplicate devId', () => {
    const map = buildCatalogOrderMap([
      catalogEntry('1001'),
      catalogEntry('2002'),
      catalogEntry('1001'),
    ]);
    expect(map.get('1001')).toBe(0);
    expect(map.get('2002')).toBe(1);
    expect(map.size).toBe(2);
  });

  it('keys are strings', () => {
    const map = buildCatalogOrderMap([catalogEntry('42'), catalogEntry('7')]);
    for (const key of map.keys()) expect(typeof key).toBe('string');
    expect(map.has('42')).toBe(true);
  });

  it('empty entries give an empty map', () => {
    expect(buildCatalogOrderMap([]).size).toBe(0);
  });
});

describe('orderPayloadsByCatalog', () => {
  it('puts known devIds first in catalog sequence', () => {
    const catalogOrder = buildCatalogOrderMap([
      catalogEntry('3003'),
      catalogEntry('1001'),
      catalogEntry('2002'),
    ]);
    const input = [payload('2002'), payload('3003'), payload('1001')];
    const ordered = orderPayloadsByCatalog(input, catalogOrder);
    expect(ordered.map((p) => p.label)).toEqual(['3003', '1001', '2002']);
  });

  it('puts unknown devIds last sorted asc by string compare', () => {
    const catalogOrder = buildCatalogOrderMap([catalogEntry('5005')]);
    const input = [payload('999'), payload('5005'), payload('2002'), payload('1001')];
    const ordered = orderPayloadsByCatalog(input, catalogOrder);
    // String compare: 1001 < 2002 < 999.
    expect(ordered.map((p) => p.label)).toEqual(['5005', '1001', '2002', '999']);
  });

  it('empty map falls back to devId asc', () => {
    const input = [payload('2002'), payload('1001'), payload('3003')];
    const ordered = orderPayloadsByCatalog(input, new Map());
    expect(ordered.map((p) => p.label)).toEqual(['1001', '2002', '3003']);
  });

  it('extracts devId from source_url with query string', () => {
    const catalogOrder = buildCatalogOrderMap([catalogEntry('7777')]);
    const withQuery = {
      label: 'query',
      source_url: 'https://www.gsmarena.com/phone-7777.php?foo=bar&x=1',
    };
    const plain = payload('1001');
    const ordered = orderPayloadsByCatalog([plain, withQuery], catalogOrder);
    expect(ordered.map((p) => p.label)).toEqual(['query', '1001']);
  });

  it('extracts devId from source_url with trailing slash', () => {
    const catalogOrder = buildCatalogOrderMap([catalogEntry('8888')]);
    const withSlash = {
      label: 'slash',
      source_url: 'https://www.gsmarena.com/phone-8888.php/',
    };
    const plain = payload('1001');
    const ordered = orderPayloadsByCatalog([plain, withSlash], catalogOrder);
    expect(ordered.map((p) => p.label)).toEqual(['slash', '1001']);
  });

  it('is stable for payloads sharing a devId', () => {
    const catalogOrder = buildCatalogOrderMap([catalogEntry('1001')]);
    const first = payload('1001', 'first');
    const second = payload('1001', 'second');
    const ordered = orderPayloadsByCatalog([first, second], catalogOrder);
    expect(ordered.map((p) => p.label)).toEqual(['first', 'second']);
  });

  it('does not mutate the input array', () => {
    const catalogOrder = buildCatalogOrderMap([catalogEntry('2002')]);
    const input = [payload('1001'), payload('2002')];
    const snapshot = [...input];
    const ordered = orderPayloadsByCatalog(input, catalogOrder);
    expect(input).toEqual(snapshot);
    expect(ordered).not.toBe(input);
    expect(ordered[0]).toBe(input[1]);
  });

  it('empty input gives an empty array', () => {
    expect(orderPayloadsByCatalog([], new Map())).toEqual([]);
  });
});
