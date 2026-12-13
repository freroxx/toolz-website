import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Redis } from '@upstash/redis';
import { fetchHtml } from '../../api/_lib/gsmarena.js';
import {
  __resetScraperKeyMemoryForTests,
  applyFailureToState,
  applySuccessToState,
  buildScraperStatus,
  classifyScraperError,
  CREDIT_COOLDOWN_DELAYS_MS,
  deriveKeyStatus,
  discoverScraperKeys,
  eligibleKeyDefs,
  emptyKeyState,
  handleScraperAction,
  probeScraperKey,
  runScraperChecks,
  sanitizeErrorSnippet,
  type ScraperKeyState,
} from '../../api/_lib/scraper-keys.js';

// In-memory Redis stand-in for the sync-devices dispatch tests: the
// handler builds its client via Redis.fromEnv(), so the module is mocked
// once for this file. Lib-level tests below pass their own FakeRedis
// instances directly and never touch fromEnv.
const dispatchMock = vi.hoisted(() => {
  const store = new Map<string, unknown>();
  const parse = (v: string): unknown => {
    try { return JSON.parse(v); } catch { return v; }
  };
  const fake = {
    store,
    async get(key: string): Promise<unknown> {
      return store.has(key) ? store.get(key) : null;
    },
    async set(key: string, value: unknown): Promise<string> {
      store.set(key, typeof value === 'string' ? parse(value) : value);
      return 'OK';
    },
    async del(key: string): Promise<number> {
      return store.delete(key) ? 1 : 0;
    },
    async incr(key: string): Promise<number> {
      const current = typeof store.get(key) === 'number' ? (store.get(key) as number) : 0;
      store.set(key, current + 1);
      return current + 1;
    },
    async expire(): Promise<number> {
      return 1;
    },
    async exists(key: string): Promise<number> {
      return store.has(key) ? 1 : 0;
    },
    async mget(...keys: string[]): Promise<Array<string | null>> {
      return keys.map((k) => (store.has(k) ? JSON.stringify(store.get(k)) : null));
    },
    async scan(
      _cursor: string,
      opts?: { match?: string },
    ): Promise<[string, string[]]> {
      const prefix = (opts?.match ?? '*').replace(/\*$/, '');
      return ['0', [...store.keys()].filter((k) => k.startsWith(prefix))];
    },
  };
  return { Redis: { fromEnv: () => fake }, store };
});
vi.mock('@upstash/redis', () => ({ Redis: dispatchMock.Redis }));

class FakeRedis {
  store = new Map<string, string>();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async get(key: string): Promise<any> {
    const value = this.store.get(key);
    if (value === undefined) return null;
    try { return JSON.parse(value); } catch { return value; }
  }

  async set(key: string, value: unknown): Promise<string> {
    this.store.set(key, typeof value === 'string' ? value : JSON.stringify(value));
    return 'OK';
  }

  async mget(...keys: string[]): Promise<Array<string | null>> {
    return keys.map((key) => this.store.get(key) ?? null);
  }

  async del(key: string): Promise<number> {
    return this.store.delete(key) ? 1 : 0;
  }

  async scan(
    _cursor: string,
    opts?: { match?: string; count?: number },
  ): Promise<[string, string[]]> {
    const prefix = (opts?.match ?? '*').replace(/\*$/, '');
    const keys = [...this.store.keys()].filter((k) => k.startsWith(prefix));
    return ['0', keys];
  }

  asRedis(): Redis {
    return this as unknown as Redis;
  }
}

function seedState(
  fake: FakeRedis,
  def: ReturnType<typeof discoverScraperKeys>[number],
  patch: Partial<ScraperKeyState>,
): void {
  const state = { ...emptyKeyState(def), ...patch };
  fake.store.set(`scraper:key:${def.fingerprint}`, JSON.stringify(state));
}

describe('discoverScraperKeys', () => {
  it('finds bare, numbered, and named keys in stable order, ignoring junk and duplicates', () => {
    const defs = discoverScraperKeys({
      SCRAPER_API_KEY_10: 'key-ten-0000',
      SCRAPER_API_KEY: 'key-bare-1111',
      SCRAPER_API_KEY_2: 'key-two-2222',
      SCRAPER_API_KEY_1: 'key-one-3333',
      SCRAPER_API_KEY_BACKUP: 'key-backup-4444',
      SCRAPER_API_KEY_DUP: 'key-one-3333',
      SCRAPER_API_KEY_EMPTY: '   ',
      SCRAPER_OTHER: 'nope',
      UNRELATED: 'nope',
    });
    expect(defs.map((d) => d.name)).toEqual([
      'SCRAPER_API_KEY',
      'SCRAPER_API_KEY_1',
      'SCRAPER_API_KEY_2',
      'SCRAPER_API_KEY_10',
      'SCRAPER_API_KEY_BACKUP',
    ]);
    expect(defs[0].masked).toBe('••••1111');
    expect(new Set(defs.map((d) => d.fingerprint)).size).toBe(defs.length);
    for (const def of defs) {
      expect(def.value).not.toBe(def.fingerprint);
      expect(def.fingerprint).toMatch(/^[0-9a-f]{16}$/);
    }
  });

  it('returns nothing when no keys are configured', () => {
    expect(discoverScraperKeys({})).toEqual([]);
    expect(discoverScraperKeys({ SCRAPER_API_KEY: '' })).toEqual([]);
  });
});

describe('classifyScraperError', () => {
  it('recognizes credit exhaustion, invalid keys, rate limits, and transients', () => {
    expect(classifyScraperError(403, 'You have exceeded your API credit limit')).toBe('credit');
    expect(classifyScraperError(429, 'Monthly quota exceeded')).toBe('credit');
    expect(classifyScraperError(402, '')).toBe('credit');
    expect(classifyScraperError(403, 'Plan limit reached')).toBe('credit');
    expect(classifyScraperError(401, 'Invalid API key')).toBe('invalid');
    expect(classifyScraperError(403, 'Unauthorized: api key not found')).toBe('invalid');
    expect(classifyScraperError(429, 'Too many requests, slow down')).toBe('rate');
    expect(classifyScraperError(429, 'Rate limit exceeded, retry later')).toBe('rate');
    expect(classifyScraperError(403, 'You have exceeded the rate limit for this plan')).toBe('rate');
    expect(classifyScraperError(500, 'Internal error')).toBe('transient');
    expect(classifyScraperError(null, '')).toBe('transient');
    expect(classifyScraperError(403, 'Forbidden')).toBe('unknown');
  });
});

describe('cooldown ladder', () => {
  const defs = discoverScraperKeys({ SCRAPER_API_KEY_1: 'ladder-key-9999' });
  const t0 = 1_700_000_000_000;

  it('escalates 1h, 4h, 12h, 24h, then stays at 24h', () => {
    const state = emptyKeyState(defs[0]);
    applyFailureToState(state, 'credit', 403, 'exceeded', t0);
    expect(state.cooldownUntil).toBe(t0 + CREDIT_COOLDOWN_DELAYS_MS[0]);
    applyFailureToState(state, 'credit', 403, 'exceeded', t0 + 1);
    expect(state.cooldownUntil).toBe(t0 + 1 + CREDIT_COOLDOWN_DELAYS_MS[1]);
    applyFailureToState(state, 'credit', 403, 'exceeded', t0 + 2);
    expect(state.cooldownUntil).toBe(t0 + 2 + CREDIT_COOLDOWN_DELAYS_MS[2]);
    applyFailureToState(state, 'credit', 403, 'exceeded', t0 + 3);
    expect(state.cooldownUntil).toBe(t0 + 3 + CREDIT_COOLDOWN_DELAYS_MS[3]);
    applyFailureToState(state, 'credit', 403, 'exceeded', t0 + 4);
    expect(state.cooldownUntil).toBe(t0 + 4 + CREDIT_COOLDOWN_DELAYS_MS[3]);
    expect(state.creditErrors).toBe(5);
  });

  it('parks invalid keys for 24h and resets everything on success', () => {
    const state = emptyKeyState(defs[0]);
    applyFailureToState(state, 'invalid', 401, 'bad key', t0);
    expect(state.cooldownUntil).toBe(t0 + 24 * 60 * 60 * 1000);
    applySuccessToState(state, t0 + 1000);
    expect(state.cooldownUntil).toBeNull();
    expect(state.cooldownLevel).toBe(0);
    expect(state.consecutiveFailures).toBe(0);
    expect(state.successes).toBe(1);
    expect(state.lastSuccessAt).toBe(t0 + 1000);
  });

  it('cools down only after 3 consecutive transient failures', () => {
    const state = emptyKeyState(defs[0]);
    applyFailureToState(state, 'transient', 500, 'boom', t0);
    applyFailureToState(state, 'transient', null, null, t0 + 1);
    expect(state.cooldownUntil).toBeNull();
    applyFailureToState(state, 'transient', 502, 'boom', t0 + 2);
    expect(state.cooldownUntil).toBe(t0 + 2 + 5 * 60 * 1000);
    expect(state.consecutiveFailures).toBe(0);
  });
});

describe('status derivation and eligibility', () => {
  const defs = discoverScraperKeys({
    SCRAPER_API_KEY_1: 'sel-key-1-aaaa',
    SCRAPER_API_KEY_2: 'sel-key-2-bbbb',
    SCRAPER_API_KEY_3: 'sel-key-3-cccc',
    SCRAPER_API_KEY_4: 'sel-key-4-dddd',
  });
  const now = 1_700_000_100_000;

  it('skips cooling and disabled keys, tries due keys after healthy ones', () => {
    const states = new Map<string, ScraperKeyState>();
    const put = (i: number, patch: Partial<ScraperKeyState>) =>
      states.set(defs[i].fingerprint, { ...emptyKeyState(defs[i]), ...patch });
    put(0, { cooldownUntil: now + 60_000, lastFailureKind: 'credit', cooldownLevel: 1 });
    put(1, {});
    put(2, { cooldownUntil: now - 1000, lastFailureKind: 'credit', cooldownLevel: 2 });
    put(3, { disabled: true });

    expect(deriveKeyStatus(states.get(defs[0].fingerprint)!, now)).toBe('cooldown');
    expect(deriveKeyStatus(states.get(defs[1].fingerprint)!, now)).toBe('active');
    expect(deriveKeyStatus(states.get(defs[2].fingerprint)!, now)).toBe('due');
    expect(deriveKeyStatus(states.get(defs[3].fingerprint)!, now)).toBe('disabled');

    const eligible = eligibleKeyDefs({ defs, states }, now);
    expect(eligible.map((d) => d.name)).toEqual(['SCRAPER_API_KEY_2', 'SCRAPER_API_KEY_3']);
  });
});

describe('sanitizeErrorSnippet', () => {
  it('strips percent-encoded echoes of the secret', () => {
    const secret = 's3cr3t key+/&=?';
    const encoded = encodeURIComponent(secret);
    expect(encoded).not.toBe(secret);
    const out = sanitizeErrorSnippet(`failed with key ${encoded} and ${secret}`, secret);
    expect(out).not.toContain(secret);
    expect(out).not.toContain(encoded);
  });

  it('strips the raw secret and api_key query values', () => {
    const out = sanitizeErrorSnippet(
      'GET https://api.scraperapi.com/?api_key=rawsecretvalue&url=x failed for rawsecretvalue',
      'rawsecretvalue',
    );
    expect(out).not.toContain('rawsecretvalue');
    expect(out).toContain('api_key=•••');
  });
});

describe('probeScraperKey', () => {
  const def = discoverScraperKeys({ SCRAPER_API_KEY_1: 'probe-key-5555' })[0];

  it('reads remaining credits from the account endpoint without spending a scrape', async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ apiCreditsRemaining: 0, apiCreditsUsed: 1000, planName: 'Free' }), { status: 200 }),
    );
    const outcome = await probeScraperKey(def, fetchImpl as unknown as typeof fetch);
    expect(outcome.kind).toBe('credit');
    expect(outcome.creditsRemaining).toBe(0);
    expect(outcome.planName).toBe('Free');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('reports ok when credits remain', async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ creditsRemaining: 42 }), { status: 200 }),
    );
    const outcome = await probeScraperKey(def, fetchImpl as unknown as typeof fetch);
    expect(outcome.kind).toBe('ok');
    expect(outcome.creditsRemaining).toBe(42);
  });

  it('falls back to a real scrape probe when the account endpoint is inconclusive', async () => {
    const fetchImpl = vi.fn(async (url: string) =>
      url.includes('/account/')
        ? new Response('not found', { status: 404 })
        : new Response('<html>gsmarena</html>', { status: 200 }),
    );
    const outcome = await probeScraperKey(def, fetchImpl as unknown as typeof fetch);
    expect(outcome.kind).toBe('ok');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('short-circuits a throttled account endpoint instead of burning a scrape', async () => {
    const fetchImpl = vi.fn(async () => new Response('Rate limit exceeded', { status: 429 }));
    const outcome = await probeScraperKey(def, fetchImpl as unknown as typeof fetch);
    expect(outcome.kind).toBe('rate');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('reports transient without scraping when the account request throws', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error('socket hang up');
    });
    const outcome = await probeScraperKey(def, fetchImpl as unknown as typeof fetch);
    expect(outcome.kind).toBe('transient');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('does not waste a scrape on an invalid key', async () => {
    const fetchImpl = vi.fn(async () => new Response('Invalid API key', { status: 401 }));
    const outcome = await probeScraperKey(def, fetchImpl as unknown as typeof fetch);
    expect(outcome.kind).toBe('invalid');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe('runScraperChecks', () => {
  let fake: FakeRedis;

  beforeEach(() => {
    __resetScraperKeyMemoryForTests();
    fake = new FakeRedis();
    vi.stubEnv('SCRAPER_API_KEY_1', 'job-key-1-6666');
    vi.stubEnv('SCRAPER_API_KEY_2', 'job-key-2-7777');
    vi.stubEnv('SCRAPER_API_KEY', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('due mode rechecks expired cooldowns and clears healthy keys', async () => {
    const defs = discoverScraperKeys();
    const now = Date.now();
    seedState(fake, defs[0], {
      cooldownUntil: now - 1000,
      cooldownLevel: 2,
      lastFailureKind: 'credit',
      creditErrors: 3,
      checks: 2,
    });
    seedState(fake, defs[1], { lastCheckedAt: now - 60_000, cooldownUntil: null });

    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ apiCreditsRemaining: 500 }), { status: 200 }),
    );
    const { checked } = await runScraperChecks(
      fake.asRedis(),
      { mode: 'due' },
      fetchImpl as unknown as typeof fetch,
    );
    expect(checked).toHaveLength(1);
    expect(checked[0].name).toBe('SCRAPER_API_KEY_1');
    expect(checked[0].result).toBe('ok');

    const saved = JSON.parse(fake.store.get(`scraper:key:${defs[0].fingerprint}`)!) as ScraperKeyState;
    expect(saved.cooldownUntil).toBeNull();
    expect(saved.cooldownLevel).toBe(0);
    expect(saved.creditsRemaining).toBe(500);
    expect(saved.checks).toBe(3);
  });

  it('stops at the wall-clock budget and reports truncation', async () => {
    vi.stubEnv('SCRAPER_API_KEY_3', 'job-key-3-1212');
    const defs = discoverScraperKeys();
    const now = Date.now();
    for (const def of defs) {
      seedState(fake, def, { cooldownUntil: now - 1000, lastFailureKind: 'credit' });
    }
    const fetchImpl = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
      return new Response(JSON.stringify({ apiCreditsRemaining: 500 }), { status: 200 });
    });
    const { checked, truncated } = await runScraperChecks(
      fake.asRedis(),
      { mode: 'due', budgetMs: 90 },
      fetchImpl as unknown as typeof fetch,
    );
    expect(truncated).toBe(true);
    expect(checked.length).toBeGreaterThanOrEqual(1);
    expect(checked.length).toBeLessThan(3);
  });

  it('due mode samples exactly one random active key when nothing is due', async () => {
    const defs = discoverScraperKeys();
    const now = Date.now();
    for (const def of defs) seedState(fake, def, { lastCheckedAt: now - 60_000 });
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ apiCreditsRemaining: 500 }), { status: 200 }),
    );
    const { checked } = await runScraperChecks(
      fake.asRedis(),
      { mode: 'due' },
      fetchImpl as unknown as typeof fetch,
    );
    expect(checked).toHaveLength(1);
    expect(['SCRAPER_API_KEY_1', 'SCRAPER_API_KEY_2']).toContain(checked[0].name);
  });

  it('does not probe a traffic-parked key before its cooldown expires', async () => {
    const defs = discoverScraperKeys();
    const now = Date.now();
    // Parked by real traffic: cooldown in the future, never probe-checked.
    seedState(fake, defs[0], {
      cooldownUntil: now + 3_600_000,
      cooldownLevel: 1,
      lastFailureKind: 'credit',
      creditErrors: 1,
      lastCheckedAt: null,
    });
    seedState(fake, defs[1], { lastCheckedAt: now - 60_000 });

    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ apiCreditsRemaining: 500 }), { status: 200 }),
    );
    const { checked } = await runScraperChecks(
      fake.asRedis(),
      { mode: 'due' },
      fetchImpl as unknown as typeof fetch,
    );
    expect(checked.map((c) => c.name)).not.toContain('SCRAPER_API_KEY_1');
    const saved = JSON.parse(fake.store.get(`scraper:key:${defs[0].fingerprint}`)!) as ScraperKeyState;
    expect(saved.cooldownLevel).toBe(1);
    expect(saved.creditErrors).toBe(1);
    expect(saved.checks).toBe(0);
  });

  it('parks a key again when the due recheck still reports no credits', async () => {
    const defs = discoverScraperKeys();
    const now = Date.now();
    seedState(fake, defs[0], {
      cooldownUntil: now - 1000,
      cooldownLevel: 1,
      lastFailureKind: 'credit',
    });
    seedState(fake, defs[1], { lastCheckedAt: now - 60_000 });

    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ apiCreditsRemaining: 0 }), { status: 200 }),
    );
    await runScraperChecks(fake.asRedis(), { mode: 'due' }, fetchImpl as unknown as typeof fetch);
    const saved = JSON.parse(fake.store.get(`scraper:key:${defs[0].fingerprint}`)!) as ScraperKeyState;
    expect(saved.cooldownUntil).toBeGreaterThan(Date.now());
    expect(saved.cooldownLevel).toBe(2);
    expect(saved.lastFailureKind).toBe('credit');
  });
});

describe('buildScraperStatus + handleScraperAction', () => {
  let fake: FakeRedis;

  beforeEach(() => {
    __resetScraperKeyMemoryForTests();
    fake = new FakeRedis();
    vi.stubEnv('SCRAPER_API_KEY_1', 'admin-key-1-8888');
    vi.stubEnv('SCRAPER_API_KEY_2', 'admin-key-2-9999');
    vi.stubEnv('SCRAPER_API_KEY', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('builds a status payload with no raw key material', async () => {
    const defs = discoverScraperKeys();
    seedState(fake, defs[0], {
      cooldownUntil: Date.now() + 3_600_000,
      cooldownLevel: 1,
      lastFailureKind: 'credit',
      lastError: 'exceeded',
    });
    fake.store.set('scraper:key:deadbeefdeadbeef', JSON.stringify({ name: 'SCRAPER_API_KEY_9' }));

    const status = await buildScraperStatus(fake.asRedis());
    expect(status.summary).toMatchObject({ total: 2, cooldown: 1, active: 1, orphans: 1 });
    expect(status.keys[0].masked).toBe('••••8888');
    const serialized = JSON.stringify(status);
    expect(serialized).not.toContain('admin-key-1-8888');
    expect(serialized).not.toContain('admin-key-2-9999');
  });

  function makeRes() {
    const res = {
      headers: {} as Record<string, string>,
      statusCode: 0,
      body: null as unknown,
      setHeader(name: string, value: string) {
        res.headers[name] = value;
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
    };
    return res;
  }

  it('scraper-reset clears a cooldown via the action handler', async () => {
    const defs = discoverScraperKeys();
    seedState(fake, defs[0], {
      cooldownUntil: Date.now() + 3_600_000,
      cooldownLevel: 2,
      lastFailureKind: 'credit',
      consecutiveFailures: 4,
    });
    const req = {
      method: 'POST',
      query: { action: 'scraper-reset' },
      headers: {},
      body: { id: defs[0].fingerprint },
    };
    const res = makeRes();
    const handled = await handleScraperAction(
      req as never,
      res as never,
      fake.asRedis(),
      'scraper-reset',
    );
    expect(handled).toBe(true);
    expect(res.statusCode).toBe(200);
    const saved = JSON.parse(fake.store.get(`scraper:key:${defs[0].fingerprint}`)!) as ScraperKeyState;
    expect(saved.cooldownUntil).toBeNull();
    expect(saved.cooldownLevel).toBe(0);
  });

  it('rejects GET on mutation actions (POST-only CSRF surface)', async () => {
    const req = {
      method: 'GET',
      query: {},
      headers: {},
      body: { all: true },
    };
    const res = makeRes();
    await handleScraperAction(req as never, res as never, fake.asRedis(), 'scraper-reset');
    expect(res.statusCode).toBe(405);
  });

  it('rejects cron GET check in mode=all (cron may only run mode=due)', async () => {
    vi.stubEnv('CRON_SECRET', 'cron-secret-test');
    const req = {
      method: 'GET',
      query: { mode: 'all' },
      headers: { authorization: 'Bearer cron-secret-test' },
      body: {},
    };
    const res = makeRes();
    await handleScraperAction(req as never, res as never, fake.asRedis(), 'scraper-check');
    expect(res.statusCode).toBe(405);
  });

  it('scraper-keys GET shape matches the admin panel contract', async () => {
    const req = { method: 'GET', query: {}, headers: {}, body: {} };
    const res = makeRes();
    await handleScraperAction(req as never, res as never, fake.asRedis(), 'scraper-keys');
    expect(res.statusCode).toBe(200);
    const body = res.body as { keys: Array<Record<string, unknown>>; summary: Record<string, unknown> };
    expect(body.keys).toHaveLength(2);
    expect(body.keys[0]).toMatchObject({ name: 'SCRAPER_API_KEY_1', status: 'active' });
    expect(body.summary).toMatchObject({ total: 2 });
  });
});

describe('sync-devices routing', () => {
  it('gates scraper actions behind the same env/auth configuration', async () => {
    vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '');
    vi.stubEnv('SYNC_PASSWORD', '');
    try {
      const { default: handler } = await import('../../api/sync-devices.js');
      const res = {
        headers: {} as Record<string, string>,
        statusCode: 0,
        body: null as unknown,
        setHeader(name: string, value: string) {
          res.headers[name] = value;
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
      };
      const req = {
        method: 'GET',
        query: { action: 'scraper-keys' },
        headers: {},
        body: {},
      };
      await handler(req as never, res as never);
      expect(res.statusCode).toBe(500);
      expect(res.body).toMatchObject({ error: 'Server configuration incomplete' });
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe('sync-devices scraper dispatch', () => {
  function makeRes() {
    const res = {
      headers: {} as Record<string, string>,
      statusCode: 0,
      body: null as unknown,
      setHeader(name: string, value: string) {
        res.headers[name] = value;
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
      end() {
        return res;
      },
    };
    return res;
  }

  beforeEach(() => {
    dispatchMock.store.clear();
    vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://mock-redis.invalid');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'mock-token');
    vi.stubEnv('SYNC_PASSWORD', 'pw-test');
    vi.stubEnv('CRON_SECRET', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('returns 404 for an unknown scraper-* action after auth', async () => {
    const { default: handler } = await import('../../api/sync-devices.js');
    const res = makeRes();
    const req = {
      method: 'POST',
      query: { action: 'scraper-zzz' },
      headers: { host: 'localhost' },
      body: { pw: 'pw-test' },
    };
    await handler(req as never, res as never);
    expect(res.statusCode).toBe(404);
    expect(res.body).toMatchObject({ error: 'Unknown scraper action' });
  });

  it('returns 401 for scraper actions without valid credentials', async () => {
    const { default: handler } = await import('../../api/sync-devices.js');
    const res = makeRes();
    const req = {
      method: 'POST',
      query: { action: 'scraper-keys' },
      headers: { host: 'localhost' },
      body: {},
    };
    await handler(req as never, res as never);
    expect(res.statusCode).toBe(401);
    expect(res.body).toMatchObject({ error: 'Authentication failed' });
  });
});

describe('fetchHtml key pool integration', () => {
  let fake: FakeRedis;

  beforeEach(() => {
    __resetScraperKeyMemoryForTests();
    fake = new FakeRedis();
    vi.stubEnv('SCRAPER_API_KEY', '');
    vi.stubEnv('SCRAPER_API_KEY_1', 'dead-key-1111');
    vi.stubEnv('SCRAPER_API_KEY_2', 'good-key-2222');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('parks the exhausted key and never calls it again while cooling', async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (url: string) => {
      calls.push(url);
      if (url.startsWith('https://api.scraperapi.com/')) {
        if (url.includes('api_key=dead-key-1111')) {
          return new Response('You have exceeded your API credit limit for this month', { status: 403 });
        }
        if (url.includes('api_key=good-key-2222')) {
          return new Response('<html>spec page</html>', { status: 200 });
        }
        return new Response('unexpected proxy key', { status: 500 });
      }
      // Direct GSMArena fetch hits the challenge page.
      return new Response('<div>cf-turnstile verify you are human</div>', { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const redis = fake.asRedis();
    const first = await fetchHtml('https://www.gsmarena.com/some-phone-123.php', null, { redis });
    expect(first.text).toContain('spec page');

    const defs = discoverScraperKeys();
    const deadState = JSON.parse(
      fake.store.get(`scraper:key:${defs[0].fingerprint}`) ?? 'null',
    ) as ScraperKeyState | null;
    expect(deadState).not.toBeNull();
    expect(deadState!.creditErrors).toBe(1);
    expect(deadState!.lastFailureKind).toBe('credit');
    expect(deadState!.cooldownUntil).toBeGreaterThan(Date.now());
    expect(deadState!.lastError).toContain('exceeded');

    const deadCallsAfterFirst = calls.filter((u) => u.includes('api_key=dead-key-1111')).length;
    expect(deadCallsAfterFirst).toBe(1);

    const second = await fetchHtml('https://www.gsmarena.com/some-phone-123.php', null, { redis });
    expect(second.text).toContain('spec page');
    const deadCallsAfterSecond = calls.filter((u) => u.includes('api_key=dead-key-1111')).length;
    expect(deadCallsAfterSecond).toBe(1);
  });

  it('records nothing and calls no proxy when the caller signal is aborted', async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (url: string) => {
      calls.push(url);
      if (url.startsWith('https://api.scraperapi.com/')) {
        return new Response('<html>via proxy</html>', { status: 200 });
      }
      return new Response('<div>cf-turnstile verify you are human</div>', { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();
    controller.abort();
    const result = await fetchHtml('https://www.gsmarena.com/x-1.php', controller.signal, {
      redis: fake.asRedis(),
    });
    expect(result.text).toBeNull();
    expect(calls.filter((u) => u.includes('api.scraperapi.com'))).toHaveLength(0);
    expect([...fake.store.keys()].filter((k) => k.startsWith('scraper:key:'))).toHaveLength(0);
  });

  it('parks a key whose render-mode retry reports credit exhaustion', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.startsWith('https://api.scraperapi.com/')) {
        const rendered = url.includes('render=true');
        if (url.includes('api_key=dead-key-1111')) {
          return rendered
            ? new Response('You have exceeded your API credit limit', { status: 403 })
            : new Response('<div>cf-turnstile verify you are human</div>', { status: 200 });
        }
        return new Response('<html>rendered specs</html>', { status: 200 });
      }
      return new Response('<div>cf-turnstile verify you are human</div>', { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await fetchHtml('https://www.gsmarena.com/x-1.php', null, {
      redis: fake.asRedis(),
    });
    expect(result.text).toContain('rendered specs');

    const defs = discoverScraperKeys();
    const deadState = JSON.parse(
      fake.store.get(`scraper:key:${defs[0].fingerprint}`) ?? 'null',
    ) as ScraperKeyState | null;
    expect(deadState).not.toBeNull();
    expect(deadState!.lastFailureKind).toBe('credit');
    expect(deadState!.creditErrors).toBe(1);
    expect(deadState!.cooldownUntil).toBeGreaterThan(Date.now());
  });

  it('tries keys in discovered order when none are parked', async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (url: string) => {
      calls.push(url);
      if (url.startsWith('https://api.scraperapi.com/')) {
        return new Response('<html>via proxy</html>', { status: 200 });
      }
      return new Response('<div>cf-turnstile</div>', { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const result = await fetchHtml('https://www.gsmarena.com/x-1.php', null, { redis: null });
    expect(result.text).toContain('via proxy');
    const proxyCalls = calls.filter((u) => u.includes('api.scraperapi.com'));
    expect(proxyCalls).toHaveLength(1);
    expect(proxyCalls[0]).toContain('api_key=dead-key-1111');
  });
});
