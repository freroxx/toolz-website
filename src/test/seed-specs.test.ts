import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import handler from '../../api/sync-devices';

interface MockRes {
  statusCode: number;
  headers: Record<string, string>;
  jsonBody: unknown;
  textBody: string;
  setHeader(name: string, value: string): MockRes;
  status(code: number): MockRes;
  json(body: unknown): MockRes;
  send(body: string): MockRes;
  end(): MockRes;
}

function makeRes(): MockRes {
  const res: MockRes = {
    statusCode: 0,
    headers: {},
    jsonBody: undefined,
    textBody: '',
    setHeader(name: string, value: string) {
      this.headers[name.toLowerCase()] = value;
      return this;
    },
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(body: unknown) {
      this.jsonBody = body;
      return this;
    },
    send(body: string) {
      this.textBody = body;
      return this;
    },
    end() {
      return this;
    },
  };
  return res;
}

function makeReq(overrides: Record<string, unknown> = {}) {
  return {
    method: 'GET',
    headers: {} as Record<string, string>,
    query: { action: 'seed' } as Record<string, unknown>,
    body: undefined,
    ...overrides,
  };
}

async function run(reqOverrides: Record<string, unknown> = {}) {
  const req = makeReq(reqOverrides);
  const res = makeRes();
  await handler(req as never, res as never);
  return { req, res };
}

function stubNoConfig() {
  vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
  vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '');
  vi.stubEnv('SYNC_PASSWORD', '');
  vi.stubEnv('CRON_SECRET', '');
}

// Gate order in the handler: guardAdminOrigin, methodGuard, then the env
// completeness check (UPSTASH url + token + SYNC_PASSWORD) before Redis.fromEnv().
// CRON_SECRET is not part of that gate; it only affects the later auth branch,
// which is never reached when the gate fails. Password success paths are not
// tested here because they construct a real Redis client and hit the network.
describe('seed-specs env gates', () => {
  beforeEach(() => {
    stubNoConfig();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('returns 500 config incomplete when no envs are set', async () => {
    const { res } = await run();
    expect(res.statusCode).toBe(500);
    expect(res.jsonBody).toEqual({ error: 'Server configuration incomplete' });
  });

  it('returns 500 config incomplete with only UPSTASH envs set and no SYNC_PASSWORD or CRON_SECRET', async () => {
    vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://fake.example.com');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'fake-token');
    const { res } = await run();
    expect(res.statusCode).toBe(500);
    expect(res.jsonBody).toEqual({ error: 'Server configuration incomplete' });
  });

  it('returns 500 config incomplete when the token is missing despite URL and password', async () => {
    vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://fake.example.com');
    vi.stubEnv('SYNC_PASSWORD', 'secret-password');
    const { res } = await run();
    expect(res.statusCode).toBe(500);
    expect(res.jsonBody).toEqual({ error: 'Server configuration incomplete' });
  });

  it('returns 500 config incomplete when UPSTASH is missing despite password and cron secret', async () => {
    vi.stubEnv('SYNC_PASSWORD', 'secret-password');
    vi.stubEnv('CRON_SECRET', 'cron-secret');
    const { res } = await run();
    expect(res.statusCode).toBe(500);
    expect(res.jsonBody).toEqual({ error: 'Server configuration incomplete' });
  });

  it('returns 500 config incomplete for POST when no envs are set', async () => {
    const { res } = await run({ method: 'POST', body: { pw: 'secret-password' } });
    expect(res.statusCode).toBe(500);
    expect(res.jsonBody).toEqual({ error: 'Server configuration incomplete' });
  });

  it('returns 500 config incomplete for bot-state when no envs are set', async () => {
    const { res } = await run({
      method: 'POST',
      query: { action: 'bot-state' },
      body: { pw: 'secret-password' },
    });
    expect(res.statusCode).toBe(500);
    expect(res.jsonBody).toEqual({ error: 'Server configuration incomplete' });
  });

  it('returns 500 config incomplete for bot-step when no envs are set', async () => {
    const { res } = await run({
      method: 'POST',
      query: { action: 'bot-step' },
      body: { pw: 'secret-password' },
    });
    expect(res.statusCode).toBe(500);
    expect(res.jsonBody).toEqual({ error: 'Server configuration incomplete' });
  });
});
