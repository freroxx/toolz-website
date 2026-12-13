import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Redis } from '@upstash/redis';
import {
  __resetIndexBackfillStateForTests,
  maybeTriggerIndexBackfill,
  shouldTriggerIndexBackfill,
} from '../../api/spec.js';

class FakePipeline {
  ops: Array<() => void> = [];
  constructor(private fake: FakeRedis) {}
  zadd(key: string, entry: { score: number; member: string }) {
    this.ops.push(() => this.fake.zadd(key, entry.member));
    return this;
  }
  hset(key: string, fields: Record<string, string>) {
    this.ops.push(() => this.fake.hset(key, fields));
    return this;
  }
  async exec(): Promise<unknown[]> {
    const ops = this.ops;
    this.ops = [];
    for (const op of ops) op();
    return [];
  }
}

class FakeRedis {
  store = new Map<string, string>();
  zsets = new Map<string, Set<string>>();
  hashes = new Map<string, Map<string, string>>();

  async get(key: string): Promise<unknown> {
    const value = this.store.get(key);
    if (value === undefined) return null;
    try { return JSON.parse(value); } catch { return value; }
  }

  async set(key: string, value: unknown): Promise<string> {
    this.store.set(key, typeof value === 'string' ? value : JSON.stringify(value));
    return 'OK';
  }

  async del(key: string): Promise<number> {
    return this.store.delete(key) ? 1 : 0;
  }

  async mget(...keys: string[]): Promise<Array<string | null>> {
    return keys.map((k) => this.store.get(k) ?? null);
  }

  async scan(
    _cursor: string,
    opts?: { match?: string; count?: number },
  ): Promise<[string, string[]]> {
    const prefix = (opts?.match ?? '*').replace(/\*$/, '');
    const keys = [...this.store.keys()].filter((k) => k.startsWith(prefix));
    return ['0', keys];
  }

  zadd(key: string, member: string): void {
    if (!this.zsets.has(key)) this.zsets.set(key, new Set());
    this.zsets.get(key)!.add(member);
  }

  hset(key: string, fields: Record<string, string>): void {
    if (!this.hashes.has(key)) this.hashes.set(key, new Map());
    const hash = this.hashes.get(key)!;
    for (const [field, value] of Object.entries(fields)) hash.set(field, value);
  }

  pipeline(): FakePipeline {
    return new FakePipeline(this);
  }

  asRedis(): Redis {
    return this as unknown as Redis;
  }
}

function seedPayload(fake: FakeRedis, devId: string, name: string): void {
  fake.store.set(
    `specs:url:${devId}`,
    JSON.stringify({
      search_query: name,
      search_name: name,
      matched_device: name,
      source_url: `https://www.gsmarena.com/device-${devId}.php`,
      image: '',
      specifications: { Network: { Technology: 'GSM' } },
    }),
  );
}

describe('shouldTriggerIndexBackfill', () => {
  const base = { hasIndexMarker: false, payloadCount: 10, lastAttemptAt: 0, now: 100_000, inFlight: false };

  it('triggers when the marker is missing, payloads exist, and the throttle window passed', () => {
    expect(shouldTriggerIndexBackfill(base)).toBe(true);
  });

  it('never triggers with the marker present, no payloads, in flight, or inside the throttle window', () => {
    expect(shouldTriggerIndexBackfill({ ...base, hasIndexMarker: true })).toBe(false);
    expect(shouldTriggerIndexBackfill({ ...base, payloadCount: 0 })).toBe(false);
    expect(shouldTriggerIndexBackfill({ ...base, inFlight: true })).toBe(false);
    expect(shouldTriggerIndexBackfill({ ...base, lastAttemptAt: 99_000, now: 100_000 })).toBe(false);
  });
});

describe('maybeTriggerIndexBackfill', () => {
  let fake: FakeRedis;

  beforeEach(() => {
    __resetIndexBackfillStateForTests();
    fake = new FakeRedis();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('backfills specs:index and sets the complete marker in the background', async () => {
    seedPayload(fake, '111', 'Apple iPhone 16');
    seedPayload(fake, '222', 'Samsung Galaxy S24');

    maybeTriggerIndexBackfill(fake.asRedis(), false, 2);

    await vi.waitFor(
      () => {
        expect(fake.store.get('specs:index:complete')).toBe('1');
      },
      { timeout: 5000, interval: 20 },
    );
    expect(fake.zsets.get('specs:index')).toEqual(
      new Set(['apple iphone 16|111', 'samsung galaxy s24|222']),
    );
    expect(fake.hashes.get('specs:index_names')?.get('111')).toBe('Apple iPhone 16');
  });

  it('does nothing when the marker already exists', async () => {
    seedPayload(fake, '111', 'Apple iPhone 16');
    maybeTriggerIndexBackfill(fake.asRedis(), true, 1);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(fake.store.has('specs:index:complete')).toBe(false);
    expect(fake.zsets.has('specs:index')).toBe(false);
  });
});
