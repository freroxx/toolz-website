import { describe, it, expect } from 'vitest';
import { fuzzyTokenMatch, compactSearchText } from '../../api/spec';

describe('compactSearchText', () => {
  it('lowercases, unifies separators, and removes spaces', () => {
    expect(compactSearchText('Samsung-Galaxy_S24  Ultra')).toBe('samsunggalaxys24ultra');
  });
});

describe('fuzzyTokenMatch', () => {
  it('matches exact text regardless of case and spacing', () => {
    expect(fuzzyTokenMatch('galaxy s24 ultra', 'Samsung Galaxy S24 Ultra')).toBe(true);
    expect(fuzzyTokenMatch('GALAXY  S24', 'Samsung Galaxy S24 Ultra')).toBe(true);
    expect(fuzzyTokenMatch('Galaxy-S24', 'Samsung Galaxy S24')).toBe(true);
  });

  it('matches spacing-free input by compact containment', () => {
    expect(fuzzyTokenMatch('galaxys24ultra', 'Samsung Galaxy S24 Ultra')).toBe(true);
    expect(fuzzyTokenMatch('iphone16', 'Apple iPhone 16')).toBe(true);
    expect(fuzzyTokenMatch('pixel8pro', 'Google Pixel 8 Pro')).toBe(true);
  });

  it('matches when every query token is a prefix of a candidate token', () => {
    expect(fuzzyTokenMatch('samsung galax s24 ult', 'Samsung Galaxy S24 Ultra')).toBe(true);
  });

  it('tolerates a one-edit typo on longer tokens', () => {
    expect(fuzzyTokenMatch('galxy s24', 'Samsung Galaxy S24')).toBe(true);
    expect(fuzzyTokenMatch('samsng galaxy', 'Samsung Galaxy S24')).toBe(true);
  });

  it('keeps single digit tokens meaningful', () => {
    expect(fuzzyTokenMatch('xperia 1', 'Sony Xperia 1 VI')).toBe(true);
    expect(fuzzyTokenMatch('xperia 10', 'Sony Xperia 1 VI')).toBe(false);
  });

  it('does not match unrelated text', () => {
    expect(fuzzyTokenMatch('np05j', 'ZTE RedMagic Tablet 3 Pro')).toBe(false);
    expect(fuzzyTokenMatch('oneplus 12', 'Google Pixel 8')).toBe(false);
  });

  it('empty query matches everything (no-filter case)', () => {
    expect(fuzzyTokenMatch('', 'Samsung Galaxy S24')).toBe(true);
  });
});
