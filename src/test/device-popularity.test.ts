import { describe, expect, it } from 'vitest';
import { compareByPopularity, computePopularityScore } from '../../api/_lib/device-popularity';

describe('device popularity ranking', () => {
  it('ranks current tier-1 flagships ahead of niche brands and older phones', () => {
    const devices = [
      { name: 'Doogee S41 Max', devId: '13900' },
      { name: 'Apple Watch Ultra 2', devId: '12553' },
      { name: 'Samsung Galaxy Tab S10 Ultra', devId: '13350' },
      { name: 'Tecno Camon 30S', devId: '13420' },
      { name: 'Apple iPhone 16 Pro Max', devId: '13123' },
      { name: 'Samsung Galaxy S25 Ultra', devId: '13322' },
      { name: 'Google Pixel 9 Pro', devId: '13218' },
      { name: 'Nothing Phone (3a) Pro', devId: '13649' },
    ];

    const sorted = [...devices].sort(compareByPopularity).map((d) => d.name);

    expect(sorted.slice(0, 3)).toEqual(
      expect.arrayContaining([
        'Apple iPhone 16 Pro Max',
        'Samsung Galaxy S25 Ultra',
        'Google Pixel 9 Pro',
      ]),
    );
    expect(sorted.indexOf('Nothing Phone (3a) Pro')).toBeLessThan(sorted.indexOf('Doogee S41 Max'));
    expect(sorted.indexOf('Tecno Camon 30S')).toBeLessThan(sorted.indexOf('Doogee S41 Max'));
    expect(sorted.indexOf('Apple iPhone 16 Pro Max')).toBeLessThan(
      sorted.indexOf('Samsung Galaxy Tab S10 Ultra'),
    );
    expect(sorted.indexOf('Tecno Camon 30S')).toBeLessThan(sorted.indexOf('Apple Watch Ultra 2'));
  });

  it('matches alphanumeric model suffixes like Camon 30S and Pixel 9a', () => {
    expect(computePopularityScore('Tecno Camon 30S', 13420)).toBeGreaterThan(
      computePopularityScore('Tecno Spark 20', 12700),
    );
    expect(computePopularityScore('Google Pixel 9a', 13600)).toBeGreaterThan(
      computePopularityScore('Google Pixel 6a', 11229),
    );
  });

  it('breaks ties by newer devId then name', () => {
    const a = { name: 'Apple iPhone 16 Pro', devId: '13315' };
    const b = { name: 'Apple iPhone 16 Pro', devId: '13320' };
    expect(compareByPopularity(a, b)).toBeGreaterThan(0);
  });
});
