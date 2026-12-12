import { describe, it, expect } from 'vitest';
import { syncPasswordFromRequest } from '../../api/_lib/auth';

describe('syncPasswordFromRequest', () => {
  it('reads pw from JSON body', () => {
    expect(syncPasswordFromRequest({ body: { pw: '  secret  ' }, headers: {} })).toBe('secret');
  });

  it('reads pw from x-sync-password header when body has none', () => {
    expect(
      syncPasswordFromRequest({ body: undefined, headers: { 'x-sync-password': 'header-secret' } }),
    ).toBe('header-secret');
  });

  it('body pw wins over header', () => {
    expect(
      syncPasswordFromRequest({
        body: { pw: 'body-secret' },
        headers: { 'x-sync-password': 'header-secret' },
      }),
    ).toBe('body-secret');
  });

  it('takes the first value of an array header', () => {
    expect(syncPasswordFromRequest({ headers: { 'x-sync-password': [' first ', 'second'] } })).toBe(
      'first',
    );
  });

  it('returns empty string when neither source is present', () => {
    expect(syncPasswordFromRequest({ body: {}, headers: {} })).toBe('');
    expect(syncPasswordFromRequest({})).toBe('');
    expect(syncPasswordFromRequest({ body: { pw: 42 }, headers: {} })).toBe('');
  });
});
