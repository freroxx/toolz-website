import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  clearSyncAdminSession,
  issueSyncAdminSession,
  syncAdminCsrfValid,
  validateSyncAdminSession,
} from '../../api/_lib/auth';
import syncHandler from '../../api/sync-devices';

class FakeRedis {
  store = new Map<string, unknown>();
  async get<T>(key: string): Promise<T | null> {
    return (this.store.has(key) ? this.store.get(key) : null) as T | null;
  }
  async set(key: string, value: unknown): Promise<string> {
    this.store.set(key, value);
    return 'OK';
  }
  async del(key: string): Promise<number> {
    return this.store.delete(key) ? 1 : 0;
  }
  async expire(): Promise<number> {
    return 1;
  }
}

function mockRes() {
  const headers: Record<string, string> = {};
  return {
    headers,
    statusCode: 0,
    jsonBody: undefined as unknown,
    setHeader(name: string, value: string) {
      headers[name.toLowerCase()] = value;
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
    send(body: unknown) {
      this.jsonBody = body;
      return this;
    },
    end() {
      return this;
    },
  };
}

describe('sync admin session helpers', () => {
  beforeEach(() => {
    vi.stubEnv('SYNC_PASSWORD', 'test-secret-password');
    vi.stubEnv('SYNC_SESSION_SECRET', '');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('issues a cookie session and validates it back with csrf', async () => {
    const redis = new FakeRedis();
    const res = mockRes();
    const csrf = await issueSyncAdminSession(
      { headers: { host: 'localhost' } },
      res as never,
      redis as never,
    );
    expect(typeof csrf).toBe('string');
    expect(csrf).toHaveLength(32);
    const cookie = res.headers['set-cookie'];
    expect(cookie).toContain('sync_admin_session=');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');

    const validated = await validateSyncAdminSession(
      { headers: { cookie: cookie.split(';')[0], host: 'localhost' } },
      redis as never,
    );
    expect(validated).toEqual({ ok: true, csrf });
    expect(syncAdminCsrfValid({ headers: { 'x-csrf-token': csrf as string } }, csrf as string)).toBe(true);
    expect(syncAdminCsrfValid({ headers: { 'x-csrf-token': 'wrong' } }, csrf as string)).toBe(false);
  });

  it('rejects a tampered mac', async () => {
    const redis = new FakeRedis();
    const res = mockRes();
    await issueSyncAdminSession({ headers: { host: 'localhost' } }, res as never, redis as never);
    const cookie = res.headers['set-cookie'].split(';')[0];
    const tampered = cookie.replace(/.$/, (c) => (c === 'a' ? 'b' : 'a'));
    const validated = await validateSyncAdminSession(
      { headers: { cookie: tampered, host: 'localhost' } },
      redis as never,
    );
    expect(validated).toEqual({ ok: false });
  });

  it('clear removes the session and expires the cookie', async () => {
    const redis = new FakeRedis();
    const issueRes = mockRes();
    await issueSyncAdminSession(
      { headers: { host: 'localhost' } },
      issueRes as never,
      redis as never,
    );
    const cookie = issueRes.headers['set-cookie'].split(';')[0];
    const clearRes = mockRes();
    await clearSyncAdminSession(
      { headers: { cookie, host: 'localhost' } },
      clearRes as never,
      redis as never,
    );
    expect(clearRes.headers['set-cookie']).toContain('Max-Age=0');
    expect(redis.store.size).toBe(0);
  });
});

describe('sync-devices admin actions env gate', () => {
  beforeEach(() => {
    vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '');
    vi.stubEnv('SYNC_PASSWORD', '');
    vi.stubEnv('CRON_SECRET', '');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('login returns 500 config incomplete without envs', async () => {
    const res = mockRes();
    await syncHandler(
      { method: 'POST', query: { action: 'login' }, headers: {}, body: { pw: 'x' } } as never,
      res as never,
    );
    expect(res.statusCode).toBe(500);
    expect(res.jsonBody).toEqual({ error: 'Server configuration incomplete' });
  });

  it('sync-state returns 500 config incomplete without envs', async () => {
    const res = mockRes();
    await syncHandler(
      { method: 'GET', query: { action: 'sync-state' }, headers: {} } as never,
      res as never,
    );
    expect(res.statusCode).toBe(500);
  });
});
