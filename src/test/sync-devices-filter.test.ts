import { describe, it, expect } from 'vitest';
import {
  brandAllowedByCatalog,
  isPhoneOrTabletDevice,
  normalizeBrandKey,
} from '../../api/sync-devices';

describe('isPhoneOrTabletDevice', () => {
  it.each([
    ['Samsung', 'Galaxy Tab S9', 'SM-X710'],
    ['Apple', 'iPad Pro 11', ''],
    ['Google', 'Pixel 8', 'G9BQC'],
    ['Xiaomi', 'Pad 6', '23073RPBGC'],
    ['Samsung', 'Galaxy S24 Ultra', 'SM-S928B'],
  ])('keeps phone or tablet %s %s', (brand, name, model) => {
    expect(isPhoneOrTabletDevice(brand, name, model)).toBe(true);
  });

  it.each([
    ['Samsung', 'Galaxy Watch 6', 'SM-R940'],
    ['Sony', 'Bravia 4K TV', 'XR-55X90L'],
    ['Sony', 'KDL-40BX400', 'Bravia TV 40'],
    ['HP', 'Chromebook 14', '14-ca051-go'],
    ['Amazon', 'Echo Dot', ''],
    ['Google', 'Nest Hub', ''],
    ['Xiaomi', 'Mi Band 8', ''],
    ['Garmin', 'Automotive System 52', ''],
    ['Google', 'Chromecast with Google TV', ''],
    ['Samsung', 'Galaxy Fit3', ''],
  ])('excludes non phone or tablet %s %s', (brand, name, model) => {
    expect(isPhoneOrTabletDevice(brand, name, model)).toBe(false);
  });
});

describe('normalizeBrandKey', () => {
  it('strips parenthetical content and lowercases', () => {
    expect(normalizeBrandKey('TCT (Alcatel)')).toBe('tct');
  });

  it('trims and collapses whitespace', () => {
    expect(normalizeBrandKey('  LG   Electronics  ')).toBe('lg electronics');
  });

  it('lowercases plain brands', () => {
    expect(normalizeBrandKey('Samsung')).toBe('samsung');
  });

  it('returns empty string for blank input', () => {
    expect(normalizeBrandKey('   ')).toBe('');
  });
});

describe('brandAllowedByCatalog', () => {
  it('matches a direct lowercased brand', () => {
    expect(brandAllowedByCatalog('LG', new Set(['lg']))).toBe(true);
  });

  it('resolves the LGE alias to LG', () => {
    expect(brandAllowedByCatalog('LGE', new Set(['lg']))).toBe(true);
  });

  it('resolves parenthetical content for TCT (Alcatel)', () => {
    expect(brandAllowedByCatalog('TCT (Alcatel)', new Set(['alcatel']))).toBe(true);
  });

  it('matches the stripped core before the parenthesis', () => {
    expect(brandAllowedByCatalog('TCT (Alcatel)', new Set(['tct']))).toBe(true);
  });

  it('matches HP directly', () => {
    expect(brandAllowedByCatalog('HP', new Set(['hp']))).toBe(true);
  });

  it('resolves sub-brand aliases to the catalog brand', () => {
    expect(brandAllowedByCatalog('Redmi', new Set(['xiaomi']))).toBe(true);
    expect(brandAllowedByCatalog('POCO', new Set(['xiaomi']))).toBe(true);
    expect(brandAllowedByCatalog('BQru', new Set(['bq']))).toBe(true);
  });

  it('rejects unknown brands', () => {
    expect(brandAllowedByCatalog('UnknownBrand', new Set(['lg']))).toBe(false);
  });

  it('rejects blank brands', () => {
    expect(brandAllowedByCatalog('', new Set(['lg']))).toBe(false);
  });
});
