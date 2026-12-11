import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Redis } from '@upstash/redis';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { handleBotAction } from '../../api/_lib/device-bot';

interface BotFailureView {
  devId: string;
  name: string;
  error: string;
  count: number;
  ts?: number;
}

interface BotBody {
  status?: string;
  processed?: number;
  seeded?: number;
  failed?: number;
  cursorDevId?: string | null;
  catalogSize?: number;
  remaining?: number | null;
  result?: string;
  outcome?: string;
  devId?: string;
  name?: string;
  error?: string;
  failures?: BotFailureView[];
  updatedAt?: string | null;
  [key: string]: unknown;
}

function tryParseJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

class FakePipeline {
  ops: Array<() => void> = [];
  opNames: string[] = [];

  constructor(private fake: FakeRedis) {}

  set(key: string, value: unknown, opts?: { nx?: boolean; ex?: number; px?: number }) {
    this.opNames.push(`set:${key}:nx=${String(Boolean(opts?.nx))}:ex=${String(opts?.ex ?? '')}`);
    this.ops.push(() => {
      this.fake.recordSet(key, value, opts);
    });
    return this;
  }

  zadd(key: string, scoreMember: { score: number; member: string }) {
    this.opNames.push(`zadd:${key}`);
    this.ops.push(() => {
      this.fake.recordZadd(key, scoreMember);
    });
    return this;
  }

  zrem(key: string, ...members: string[]) {
    this.opNames.push(`zrem:${key}`);
    this.ops.push(() => {
      this.fake.recordZrem(key, ...members);
    });
    return this;
  }

  hset(key: string, kv: Record<string, string>) {
    this.opNames.push(`hset:${key}`);
    this.ops.push(() => {
      this.fake.recordHset(key, kv);
    });
    return this;
  }

  async exec() {
    for (const op of this.ops) op();
    this.fake.pipelineOps.push(...this.opNames);
    return this.ops.map(() => 'OK');
  }
}

class FakeRedis {
  store = new Map<string, unknown>();
  exByKey = new Map<string, number>();
  zsets = new Map<string, Map<string, number>>();
  hashes = new Map<string, Map<string, string>>();
  evalCalls: Array<{ script: string; keys: string[]; args: unknown[] }> = [];
  delCalls: string[][] = [];
  pipelineOps: string[] = [];
  autoParse = false;

  private maybeParse(value: unknown): unknown {
    if (this.autoParse && typeof value === 'string') return tryParseJson(value);
    return value;
  }

  recordSet(key: string, value: unknown, opts?: { nx?: boolean; ex?: number; px?: number }): string | null {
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
    if (zset.size === 0) this.zsets.delete(key);
  }

  async get<T>(key: string): Promise<T | null> {
    if (!this.store.has(key)) return null;
    return this.maybeParse(this.store.get(key)) as T;
  }

  async set(key: string, value: unknown, opts?: { nx?: boolean; ex?: number; px?: number }): Promise<string | null> {
    return this.recordSet(key, value, opts);
  }

  async del(...keys: string[]): Promise<number> {
    this.delCalls.push([...keys]);
    let removed = 0;
    for (const key of keys) {
      const existed = this.store.has(key) || this.hashes.has(key) || this.zsets.has(key);
      this.store.delete(key);
      this.hashes.delete(key);
      this.zsets.delete(key);
      this.exByKey.delete(key);
      if (existed) removed += 1;
    }
    return removed;
  }

  async exists(...keys: string[]): Promise<number> {
    let found = 0;
    for (const key of keys) {
      if (this.store.has(key) || this.hashes.has(key) || this.zsets.has(key)) found += 1;
    }
    return found;
  }

  async mget(...keys: string[]): Promise<unknown[]> {
    return Promise.all(keys.map((key) => this.get(key)));
  }

  async hget(key: string, field: string): Promise<unknown> {
    const value = this.hashes.get(key)?.get(field);
    return value === undefined ? null : this.maybeParse(value);
  }

  async hgetall(key: string): Promise<Record<string, unknown>> {
    const hash = this.hashes.get(key);
    if (!hash) return {};
    const out: Record<string, unknown> = {};
    for (const [field, value] of hash.entries()) {
      out[field] = this.maybeParse(value);
    }
    return out;
  }

  async hset(key: string, kv: Record<string, string>): Promise<number> {
    const before = this.hashes.get(key)?.size ?? 0;
    this.recordHset(key, kv);
    return (this.hashes.get(key)?.size ?? 0) - before;
  }

  async hdel(key: string, ...fields: string[]): Promise<number> {
    const hash = this.hashes.get(key);
    if (!hash) return 0;
    let removed = 0;
    for (const field of fields) {
      if (hash.delete(field)) removed += 1;
    }
    if (hash.size === 0) this.hashes.delete(key);
    return removed;
  }

  async zadd(key: string, scoreMember: { score: number; member: string }): Promise<number> {
    this.recordZadd(key, scoreMember);
    return 1;
  }

  async zrem(key: string, ...members: string[]): Promise<number> {
    const zset = this.zsets.get(key);
    if (!zset) return 0;
    let removed = 0;
    for (const member of members) {
      if (zset.delete(member)) removed += 1;
    }
    if (zset.size === 0) this.zsets.delete(key);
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

  pipeline(): FakePipeline {
    return new FakePipeline(this);
  }
}

function asRedis(fake: FakeRedis): Redis {
  return fake as unknown as Redis;
}

interface MockRes {
  statusCode: number;
  headers: Record<string, string>;
  body: BotBody;
  setHeader(name: string, value: string): MockRes;
  status(code: number): MockRes;
  json(payload: BotBody): MockRes;
  end(): MockRes;
}

function makeRes(): MockRes {
  const res: MockRes = {
    statusCode: 0,
    headers: {},
    body: {},
    setHeader(name: string, value: string) {
      this.headers[name.toLowerCase()] = value;
      return this;
    },
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: BotBody) {
      this.body = payload;
      return this;
    },
    end() {
      return this;
    },
  };
  return res;
}

const fetchState = { fail2002: true };

function makeResponse(body: string, finalUrl: string): Response {
  const resp = new Response(body, { status: 200 });
  Object.defineProperty(resp, 'url', { value: finalUrl });
  return resp;
}

function specHtml(name: string): string {
  return (
    `<html><body><h1 class="specs-phone-name-title">${name}</h1>` +
    '<div id="specs-list">' +
    '<table><tr><th>Display</th></tr>' +
    '<tr><td class="ttl">Type</td><td class="nfo">OLED</td></tr>' +
    '<tr><td class="ttl">Size</td><td class="nfo">6.2 inches</td></tr>' +
    '<tr><td class="ttl">Resolution</td><td class="nfo">1080 x 2400</td></tr></table>' +
    '<table><tr><th>Platform</th></tr>' +
    '<tr><td class="ttl">Chipset</td><td class="nfo">Test Chip</td></tr></table>' +
    '</div></body></html>'
  );
}

const CATALOG_JSON = JSON.stringify([
  { 1: 'Google', 2: 'Samsung' },
  [
    [1, 2001, 'Pixel 8', 'pixel 8', 'google-pixel-8.jpg', ''],
    [1, 2002, 'Pixel 8a', 'pixel 8a', 'google-pixel-8a.jpg', ''],
    [2, 2003, 'Galaxy S24', 'galaxy s24', 'samsung-galaxy-s24.jpg', ''],
  ],
]);

function installFetchStub(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: unknown) => {
      const url = String(input);
      if (url.includes('quicksearch')) {
        return makeResponse(CATALOG_JSON, 'https://www.gsmarena.com/quicksearch-82698.jpg');
      }
      if (url.includes('-2001.php')) return makeResponse(specHtml('Google Pixel 8'), url);
      if (url.includes('-2002.php')) {
        if (fetchState.fail2002) {
          return makeResponse(
            '<html><body><div class="cf-turnstile">verify you are human</div></body></html>',
            url,
          );
        }
        return makeResponse(specHtml('Google Pixel 8a'), url);
      }
      if (url.includes('-2003.php')) return makeResponse(specHtml('Samsung Galaxy S24'), url);
      return new Response('not found', { status: 404 });
    }),
  );
}

async function callBot(
  fake: FakeRedis,
  action: string,
  body: Record<string, unknown> = {},
): Promise<{ statusCode: number; body: BotBody }> {
  const req = {
    query: { action },
    body,
    headers: {},
  } as unknown as VercelRequest;
  const res = makeRes();
  const handled = await handleBotAction(req, res as unknown as VercelResponse, asRedis(fake), action);
  expect(handled).toBe(true);
  return { statusCode: res.statusCode, body: res.body };
}

describe('device-bot handleBotAction', () => {
  beforeEach(() => {
    fetchState.fail2002 = true;
    vi.stubEnv('SCRAPER_API_KEY', '');
    vi.stubEnv('SCRAPER_API_KEY_1', '');
    vi.stubEnv('SCRAPER_API_KEY_2', '');
    installFetchStub();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('runs the full pass: state, paused step, seed, fail persists, retry, pause, reset', async () => {
    const fake = new FakeRedis();

    const initial = await callBot(fake, 'bot-state');
    expect(initial.statusCode).toBe(200);
    expect(initial.body).toMatchObject({
      status: 'stopped',
      processed: 0,
      seeded: 0,
      failed: 0,
      cursorDevId: null,
      catalogSize: 3,
      remaining: 3,
      failures: [],
    });

    const pausedStep = await callBot(fake, 'bot-step');
    expect(pausedStep.body).toMatchObject({ result: 'paused', status: 'stopped', processed: 0 });
    expect(pausedStep.body.cursorDevId ?? null).toBeNull();
    expect(await fake.get('sync:gsm_cursor')).toBeNull();

    const started = await callBot(fake, 'bot-start');
    expect(started.body.status).toBe('running');
    expect(fake.store.has('bot:v2:state')).toBe(true);

    const step2001 = await callBot(fake, 'bot-step');
    expect(step2001.body).toMatchObject({
      result: 'seeded',
      outcome: 'seeded',
      devId: '2001',
      processed: 1,
      seeded: 1,
      failed: 0,
      cursorDevId: '2002',
      remaining: 2,
    });
    expect(fake.store.has('specs:url:2001')).toBe(true);
    expect(fake.zsets.get('specs:index')?.has('google pixel 8|2001')).toBe(true);

    const step2002 = await callBot(fake, 'bot-step');
    expect(step2002.body.result).toBe('failed');
    expect(step2002.body.outcome).toBe('failed');
    expect(step2002.body).toMatchObject({
      devId: '2002',
      processed: 2,
      seeded: 1,
      failed: 1,
      cursorDevId: '2003',
      remaining: 1,
    });
    expect(typeof step2002.body.error).toBe('string');
    expect(step2002.body.error?.length).toBeGreaterThan(0);

    const afterFail = await callBot(fake, 'bot-state');
    expect(afterFail.body.failed).toBe(1);
    expect(afterFail.body.failures).toHaveLength(1);
    expect(afterFail.body.failures?.[0]).toMatchObject({
      devId: '2002',
      name: 'Google Pixel 8a',
      count: 1,
    });
    expect(afterFail.body.failures?.[0].error).toBe(step2002.body.error);

    const step2003 = await callBot(fake, 'bot-step');
    expect(step2003.body.outcome).toBe('seeded');
    expect(step2003.body).toMatchObject({
      devId: '2003',
      processed: 3,
      seeded: 2,
      failed: 1,
    });
    expect(fake.store.has('specs:url:2003')).toBe(true);

    fetchState.fail2002 = false;
    const retried = await callBot(fake, 'bot-retry', { devId: '2002' });
    expect(retried.body).toMatchObject({ result: 'seeded', devId: '2002', seeded: 3, failed: 1 });
    expect(fake.store.has('specs:url:2002')).toBe(true);

    const afterRetry = await callBot(fake, 'bot-state');
    expect(afterRetry.body.failures).toEqual([]);

    await callBot(fake, 'bot-start');
    const paused = await callBot(fake, 'bot-pause');
    expect(paused.body.status).toBe('stopped');
    const cursorBeforePausedStep = await fake.get('sync:gsm_cursor');
    const processedBeforePausedStep = paused.body.processed;
    const stepWhilePaused = await callBot(fake, 'bot-step');
    expect(stepWhilePaused.body.result).toBe('paused');
    expect(stepWhilePaused.body.processed).toBe(processedBeforePausedStep);
    expect(await fake.get('sync:gsm_cursor')).toBe(cursorBeforePausedStep);

    const reset = await callBot(fake, 'bot-reset');
    expect(reset.body).toMatchObject({
      status: 'stopped',
      processed: 0,
      seeded: 0,
      failed: 0,
      failures: [],
    });
    expect(String(await fake.get('sync:gsm_cursor'))).toBe(String(cursorBeforePausedStep));
    expect(reset.body.cursorDevId).toBe(String(cursorBeforePausedStep));
  });

  it('ignores legacy bot keys in state and deletes them once on bot-start', async () => {
    const fake = new FakeRedis();
    fake.store.set(
      'bot:state',
      JSON.stringify({ status: 'running', processed: 8, seeded: 5, failed: 0, updatedAt: '2026-01-01T00:00:00.000Z' }),
    );
    fake.hashes.set(
      'bot:failures',
      new Map([
        ['001DL', JSON.stringify({ count: 1, errors: ['Device not found in GSMArena catalog'] })],
        ['002DL', JSON.stringify({ count: 3, errors: ['Device not found in GSMArena catalog'] })],
      ]),
    );

    const before = await callBot(fake, 'bot-state');
    expect(before.body).toMatchObject({
      status: 'stopped',
      processed: 0,
      seeded: 0,
      failed: 0,
      failures: [],
    });
    expect(await fake.exists('bot:failures')).toBe(1);
    expect(await fake.exists('bot:state')).toBe(1);

    const started = await callBot(fake, 'bot-start');
    expect(started.body.status).toBe('running');
    expect(await fake.exists('bot:failures')).toBe(0);
    expect(await fake.exists('bot:state')).toBe(0);
    expect(fake.store.has('bot:v2:state')).toBe(true);

    const legacyDelCalls = fake.delCalls.filter((keys) => keys.includes('bot:failures') || keys.includes('bot:state'));
    expect(legacyDelCalls).toHaveLength(1);
    expect([...legacyDelCalls[0]].sort()).toEqual(['bot:failures', 'bot:state']);

    await callBot(fake, 'bot-start');
    const legacyDelCallsAfterSecond = fake.delCalls.filter(
      (keys) => keys.includes('bot:failures') || keys.includes('bot:state'),
    );
    expect(legacyDelCallsAfterSecond).toHaveLength(1);
  });

  it('persists failures and increments count with auto-parsed hash values', async () => {
    const fake = new FakeRedis();
    fake.autoParse = true;
    await callBot(fake, 'bot-start');
    fake.store.set('sync:gsm_cursor', '2002');

    const failedStep = await callBot(fake, 'bot-step');
    expect(failedStep.body).toMatchObject({ result: 'failed', devId: '2002', failed: 1 });

    const failedRetry = await callBot(fake, 'bot-retry', { devId: '2002' });
    expect(failedRetry.body).toMatchObject({ result: 'failed', devId: '2002', failed: 2 });

    const state = await callBot(fake, 'bot-state');
    expect(state.body.failures).toHaveLength(1);
    expect(state.body.failures?.[0]).toMatchObject({
      devId: '2002',
      name: 'Google Pixel 8a',
      count: 2,
    });
    expect(typeof state.body.failures?.[0].error).toBe('string');
    expect(fake.hashes.has('bot:v2:failures')).toBe(true);
  });

  it('returns complete and stopped when the cursor is at the last entry', async () => {
    const fake = new FakeRedis();
    fake.store.set('sync:gsm_cursor', '2003');
    await callBot(fake, 'bot-start');

    const step = await callBot(fake, 'bot-step');
    expect(step.body).toMatchObject({
      result: 'complete',
      outcome: 'seeded',
      devId: '2003',
      status: 'stopped',
      processed: 1,
      seeded: 1,
      failed: 0,
      cursorDevId: '2001',
      remaining: 0,
    });
    expect(fake.store.has('specs:url:2003')).toBe(true);

    const state = await callBot(fake, 'bot-state');
    expect(state.body.status).toBe('stopped');
  });
});
