import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { Redis } from '@upstash/redis';
import { createHash } from 'node:crypto';
import { timingSafeEqualStr } from './auth.js';
import { sendError, sendJson } from './http.js';
import { incrWithExpire } from './redis-utils.js';

// ScraperAPI key pool: unlimited keys discovered from env names matching
// SCRAPER_API_KEY or SCRAPER_API_KEY_<anything>, with remembered cooldowns
// in Redis. A key that reports out-of-credits is parked with an escalating
// delay (1h, 4h, 12h, then 24h) and skipped entirely until it expires or a
// probe proves it healthy again; subsequent requests go straight to the
// next key instead of burning a timeout on a dead one every time.
// Raw key values are never stored in Redis and never leave the server:
// state is keyed by a sha256 fingerprint of the value.

export interface ScraperKeyDef {
  name: string;
  slot: number;
  value: string;
  fingerprint: string;
  masked: string;
}

export type ScraperFailureKind = 'credit' | 'invalid' | 'rate' | 'transient' | 'unknown';
export type ScraperDerivedStatus = 'active' | 'cooldown' | 'due' | 'disabled';

export interface ScraperKeyState {
  name: string;
  fingerprint: string;
  disabled: boolean;
  cooldownUntil: number | null;
  cooldownLevel: number;
  consecutiveFailures: number;
  lastCheckedAt: number | null;
  lastSuccessAt: number | null;
  lastFailureAt: number | null;
  lastError: string | null;
  lastStatus: number | null;
  lastFailureKind: ScraperFailureKind | null;
  creditsRemaining: number | null;
  creditsUsed: number | null;
  planName: string | null;
  checks: number;
  successes: number;
  failures: number;
  creditErrors: number;
}

export type ScraperProbeKind = 'ok' | ScraperFailureKind;

export interface ScraperProbeOutcome {
  kind: ScraperProbeKind;
  status: number | null;
  snippet: string | null;
  creditsRemaining: number | null;
  creditsUsed: number | null;
  planName: string | null;
}

// Escalating park durations for credit exhaustion. Free-plan credits reset
// monthly, so retrying hourly forever would mostly burn probe credits;
// the ladder backs off to a daily recheck and a successful probe (manual,
// cron, or the first real request after expiry) resets it to zero.
export const CREDIT_COOLDOWN_DELAYS_MS = [
  60 * 60 * 1000,
  4 * 60 * 60 * 1000,
  12 * 60 * 60 * 1000,
  24 * 60 * 60 * 1000,
] as const;
const INVALID_KEY_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const RATE_COOLDOWN_BASE_MS = 10 * 60 * 1000;
const TRANSIENT_STRIKES = 3;
const TRANSIENT_COOLDOWN_MS = 5 * 60 * 1000;
const MAX_CHECKS_PER_RUN = 25;
const MAX_DUE_CHECKS_PER_RUN = 12;
// sync-devices maxDuration is 25s; stop probing well inside it so a slow
// upstream returns a truncated result instead of a killed invocation.
const CHECK_RUN_BUDGET_MS = 20_000;
const CHECK_CONCURRENCY = 4;
const STATE_KEY_PREFIX = 'scraper:key:';
const DAILY_CREDITS_PREFIX = 'scraper:credits:';
const DAILY_CREDITS_TTL_SEC = 48 * 3600;
const PROBE_TARGET_URL = 'https://www.gsmarena.com/';
const ACCOUNT_ENDPOINT = 'https://api.scraperapi.com/account/';

function todayUtcStamp(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

export function getScraperDailyCreditBudget(
  env: Record<string, string | undefined> = process.env,
): number | null {
  const raw = (env.SCRAPER_DAILY_CREDIT_BUDGET ?? '').trim();
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.floor(n);
}

export async function recordScraperCredits(
  redis: Redis | null,
  credits: number,
  now = Date.now(),
): Promise<void> {
  if (!redis || credits <= 0) return;
  const key = `${DAILY_CREDITS_PREFIX}${todayUtcStamp(now)}`;
  try {
    if (typeof redis.incrby === 'function') {
      const next = await redis.incrby(key, Math.floor(credits));
      if (next === Math.floor(credits)) {
        await redis.expire(key, DAILY_CREDITS_TTL_SEC).catch(() => {});
      }
      return;
    }
    await incrWithExpire(redis, key, DAILY_CREDITS_TTL_SEC);
  } catch { /* credit tracking is best effort */ }
}

export async function getScraperDailyCreditsUsed(
  redis: Redis | null,
  now = Date.now(),
): Promise<number> {
  if (!redis) return 0;
  try {
    const val: unknown = await redis.get(`${DAILY_CREDITS_PREFIX}${todayUtcStamp(now)}`);
    const n = Number(val);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

export async function isScraperDailyBudgetExhausted(
  redis: Redis | null,
  now = Date.now(),
): Promise<boolean> {
  const budget = getScraperDailyCreditBudget();
  if (budget === null || !redis) return false;
  const used = await getScraperDailyCreditsUsed(redis, now);
  return used >= budget;
}

// Fallback store for callers without Redis (matches key discovery order and
// cooldown semantics within one warm serverless instance).
const memoryStates = new Map<string, ScraperKeyState>();

function fingerprintOf(value: string): string {
  return createHash('sha256').update(value).digest('hex').slice(0, 16);
}

function stateRedisKey(fingerprint: string): string {
  return `${STATE_KEY_PREFIX}${fingerprint}`;
}

function slotFor(name: string): number {
  if (name === 'SCRAPER_API_KEY') return 0;
  const suffix = name.slice('SCRAPER_API_KEY_'.length);
  const numeric = Number(suffix);
  if (Number.isInteger(numeric) && numeric > 0) return numeric;
  // Non-numeric suffixes (SCRAPER_API_KEY_BACKUP etc.) sort after numbered
  // keys; exact order among them is by name via the stable tiebreak below.
  return 10_000;
}

export function discoverScraperKeys(
  env: Record<string, string | undefined> = process.env,
): ScraperKeyDef[] {
  const defs: ScraperKeyDef[] = [];
  const seenValues = new Set<string>();
  for (const name of Object.keys(env).sort()) {
    if (!/^SCRAPER_API_KEY(?:_.*)?$/.test(name)) continue;
    const value = (env[name] ?? '').trim();
    if (!value || seenValues.has(value)) continue;
    seenValues.add(value);
    defs.push({
      name,
      slot: slotFor(name),
      value,
      fingerprint: fingerprintOf(value),
      masked: value.length > 4 ? `••••${value.slice(-4)}` : '••••',
    });
  }
  defs.sort((a, b) => a.slot - b.slot || a.name.localeCompare(b.name));
  return defs;
}

export function emptyKeyState(def: ScraperKeyDef): ScraperKeyState {
  return {
    name: def.name,
    fingerprint: def.fingerprint,
    disabled: false,
    cooldownUntil: null,
    cooldownLevel: 0,
    consecutiveFailures: 0,
    lastCheckedAt: null,
    lastSuccessAt: null,
    lastFailureAt: null,
    lastError: null,
    lastStatus: null,
    lastFailureKind: null,
    creditsRemaining: null,
    creditsUsed: null,
    planName: null,
    checks: 0,
    successes: 0,
    failures: 0,
    creditErrors: 0,
  };
}

function sanitizeState(raw: unknown, def: ScraperKeyDef): ScraperKeyState {
  const base = emptyKeyState(def);
  if (!raw || typeof raw !== 'object') return base;
  const s = raw as Partial<ScraperKeyState>;
  return {
    ...base,
    name: def.name,
    fingerprint: def.fingerprint,
    disabled: s.disabled === true,
    cooldownUntil: typeof s.cooldownUntil === 'number' ? s.cooldownUntil : null,
    cooldownLevel: Number(s.cooldownLevel) || 0,
    consecutiveFailures: Number(s.consecutiveFailures) || 0,
    lastCheckedAt: typeof s.lastCheckedAt === 'number' ? s.lastCheckedAt : null,
    lastSuccessAt: typeof s.lastSuccessAt === 'number' ? s.lastSuccessAt : null,
    lastFailureAt: typeof s.lastFailureAt === 'number' ? s.lastFailureAt : null,
    lastError: typeof s.lastError === 'string' ? s.lastError.slice(0, 240) : null,
    lastStatus: typeof s.lastStatus === 'number' ? s.lastStatus : null,
    lastFailureKind:
      s.lastFailureKind === 'credit' ||
      s.lastFailureKind === 'invalid' ||
      s.lastFailureKind === 'rate' ||
      s.lastFailureKind === 'transient' ||
      s.lastFailureKind === 'unknown'
        ? s.lastFailureKind
        : null,
    creditsRemaining:
      typeof s.creditsRemaining === 'number' ? s.creditsRemaining : null,
    creditsUsed: typeof s.creditsUsed === 'number' ? s.creditsUsed : null,
    planName: typeof s.planName === 'string' ? s.planName.slice(0, 60) : null,
    checks: Number(s.checks) || 0,
    successes: Number(s.successes) || 0,
    failures: Number(s.failures) || 0,
    creditErrors: Number(s.creditErrors) || 0,
  };
}

export function sanitizeErrorSnippet(text: string | null | undefined, secret?: string): string {
  if (!text) return '';
  let out = text;
  if (secret) {
    out = out.split(secret).join('•••');
    const encoded = encodeURIComponent(secret);
    if (encoded !== secret) out = out.split(encoded).join('•••');
  }
  out = out.replace(/api_key=[^&\s"' ]+/gi, 'api_key=•••');
  return out.replace(/\s+/g, ' ').trim().slice(0, 240);
}

export function classifyScraperError(
  status: number | null,
  body: string | null | undefined,
): ScraperFailureKind {
  const text = (body ?? '').toLowerCase();
  if (
    status === 401 ||
    /invalid (api )?key|api key (is )?(invalid|not found|missing|incorrect)|unauthori[sz]ed/.test(text)
  ) {
    return 'invalid';
  }
  // Rate-limit wording wins over bare "limit" phrasing: "rate limit
  // exceeded" is a throttle (minutes), not credit exhaustion (hours).
  // Credit requires credit/quota context, or plan-limit context.
  const hasCreditWord = /credit|quota|insufficient|allowance/.test(text);
  if (!hasCreditWord && /rate.?limit|too many|throttl/.test(text)) return 'rate';
  if (
    status === 402 ||
    ((status === 403 || status === 429) &&
      (hasCreditWord || (/\bplan\b/.test(text) && /limit|exceed/.test(text))))
  ) {
    return 'credit';
  }
  if (status === 429) return 'rate';
  if (status === null || status >= 500) return 'transient';
  return 'unknown';
}

export function applySuccessToState(state: ScraperKeyState, now: number): ScraperKeyState {
  state.successes += 1;
  state.consecutiveFailures = 0;
  state.cooldownUntil = null;
  state.cooldownLevel = 0;
  state.lastSuccessAt = now;
  state.lastError = null;
  state.lastStatus = null;
  state.lastFailureKind = null;
  return state;
}

export function applyFailureToState(
  state: ScraperKeyState,
  kind: ScraperFailureKind,
  status: number | null,
  snippet: string | null,
  now: number,
): ScraperKeyState {
  state.failures += 1;
  state.consecutiveFailures += 1;
  state.lastFailureAt = now;
  state.lastStatus = status;
  state.lastFailureKind = kind;
  state.lastError = snippet ? snippet.slice(0, 240) : null;
  if (kind === 'credit') {
    state.creditErrors += 1;
    const idx = Math.min(state.cooldownLevel, CREDIT_COOLDOWN_DELAYS_MS.length - 1);
    state.cooldownUntil = now + CREDIT_COOLDOWN_DELAYS_MS[idx];
    state.cooldownLevel = Math.min(idx + 1, CREDIT_COOLDOWN_DELAYS_MS.length - 1);
  } else if (kind === 'invalid') {
    state.cooldownUntil = now + INVALID_KEY_COOLDOWN_MS;
    state.cooldownLevel = CREDIT_COOLDOWN_DELAYS_MS.length - 1;
  } else if (kind === 'rate') {
    const steps = Math.min(state.consecutiveFailures, 3);
    state.cooldownUntil = now + Math.min(RATE_COOLDOWN_BASE_MS * 2 ** steps, 60 * 60 * 1000);
  } else if (state.consecutiveFailures >= TRANSIENT_STRIKES) {
    state.cooldownUntil = now + TRANSIENT_COOLDOWN_MS;
    state.consecutiveFailures = 0;
  }
  return state;
}

export function deriveKeyStatus(state: ScraperKeyState, now: number): ScraperDerivedStatus {
  if (state.disabled) return 'disabled';
  if (state.cooldownUntil !== null) {
    return state.cooldownUntil > now ? 'cooldown' : 'due';
  }
  return 'active';
}

export interface ScraperPool {
  defs: ScraperKeyDef[];
  states: Map<string, ScraperKeyState>;
}

async function readStates(
  redis: Redis | null,
  defs: ScraperKeyDef[],
): Promise<Map<string, ScraperKeyState>> {
  const states = new Map<string, ScraperKeyState>();
  if (!redis || defs.length === 0) {
    for (const def of defs) {
      states.set(
        def.fingerprint,
        sanitizeState(memoryStates.get(def.fingerprint) ?? null, def),
      );
    }
    return states;
  }
  try {
    const raw = await redis.mget(...defs.map((d) => stateRedisKey(d.fingerprint)));
    defs.forEach((def, i) => {
      const entry: unknown = Array.isArray(raw) ? raw[i] : null;
      let parsed: unknown = entry;
      if (typeof entry === 'string') {
        try { parsed = JSON.parse(entry); } catch { parsed = null; }
      }
      // A missing/unreadable Redis entry must not erase a locally parked
      // key (its save may have failed silently): fall back to memory, and
      // when both exist keep the fresher record.
      const memoryEntry = memoryStates.get(def.fingerprint) ?? null;
      if (parsed === null || parsed === undefined) {
        parsed = memoryEntry;
      }
      const fromRedis = sanitizeState(parsed, def);
      const state = memoryEntry
        ? preferFresher(sanitizeState(memoryEntry, def), fromRedis)
        : fromRedis;
      states.set(def.fingerprint, state);
      memoryStates.set(def.fingerprint, state);
    });
  } catch {
    for (const def of defs) {
      states.set(
        def.fingerprint,
        sanitizeState(memoryStates.get(def.fingerprint) ?? null, def),
      );
    }
  }
  return states;
}

export async function getScraperPool(redis: Redis | null): Promise<ScraperPool> {
  const defs = discoverScraperKeys();
  const states = await readStates(redis, defs);
  return { defs, states };
}

export async function saveKeyState(
  redis: Redis | null,
  def: ScraperKeyDef,
  state: ScraperKeyState,
): Promise<void> {
  memoryStates.set(def.fingerprint, state);
  if (!redis) return;
  // 90d expiry bounds orphan accumulation from rotated-away keys; active
  // keys refresh it on every recorded outcome.
  await redis
    .set(stateRedisKey(def.fingerprint), JSON.stringify(state), { ex: 90 * 86400 })
    .catch(() => {
      console.warn(`[scraper-keys] state save failed for ${def.name}`);
    });
}

function lastActivityAt(state: ScraperKeyState): number {
  return Math.max(
    state.lastFailureAt ?? 0,
    state.lastSuccessAt ?? 0,
    state.lastCheckedAt ?? 0,
  );
}

// When Redis and the in-memory copy disagree (a SET failed silently, or a
// concurrent writer saved newer state), the fresher record wins.
function preferFresher(a: ScraperKeyState, b: ScraperKeyState): ScraperKeyState {
  return lastActivityAt(a) > lastActivityAt(b) ? a : b;
}

// Fresh single-key read for outcome recording. Recording re-reads instead
// of trusting a pool snapshot taken before the attempt, so concurrent
// writers (another in-flight fetch, a probe run) do not clobber each
// other's cooldowns with a stale whole-blob overwrite.
async function loadKeyState(redis: Redis | null, def: ScraperKeyDef): Promise<ScraperKeyState> {
  const memory = memoryStates.get(def.fingerprint) ?? null;
  if (!redis) return sanitizeState(memory, def);
  try {
    const entry: unknown = await redis.get(stateRedisKey(def.fingerprint));
    let parsed: unknown = entry;
    if (typeof entry === 'string') {
      try { parsed = JSON.parse(entry); } catch { parsed = null; }
    }
    if (parsed === null || parsed === undefined) return sanitizeState(memory, def);
    const fromRedis = sanitizeState(parsed, def);
    if (!memory) return fromRedis;
    return preferFresher(sanitizeState(memory, def), fromRedis);
  } catch {
    return sanitizeState(memory, def);
  }
}

// Eligible keys in try-order: healthy keys first (slot order), then keys
// whose cooldown just expired ("due" - one real request acts as the trial).
// Parked and manually disabled keys are skipped entirely.
export function eligibleKeyDefs(pool: ScraperPool, now: number): ScraperKeyDef[] {
  const healthy: ScraperKeyDef[] = [];
  const due: ScraperKeyDef[] = [];
  for (const def of pool.defs) {
    const state = pool.states.get(def.fingerprint);
    if (!state) continue;
    const status = deriveKeyStatus(state, now);
    if (status === 'active') healthy.push(def);
    else if (status === 'due') due.push(def);
  }
  return [...healthy, ...due];
}

export async function recordKeySuccess(
  redis: Redis | null,
  def: ScraperKeyDef,
  // Kept for call-site compatibility; ignored in favor of a fresh read so
  // a stale pool snapshot cannot erase a concurrent writer's cooldown.
  _stateHint?: ScraperKeyState,
  now: number = Date.now(),
): Promise<void> {
  const current = await loadKeyState(redis, def);
  applySuccessToState(current, now);
  await saveKeyState(redis, def, current);
}

export async function recordKeyFailure(
  redis: Redis | null,
  def: ScraperKeyDef,
  _stateHint: ScraperKeyState | undefined,
  kind: ScraperFailureKind,
  status: number | null,
  snippet: string | null,
  now: number = Date.now(),
): Promise<void> {
  const current = await loadKeyState(redis, def);
  applyFailureToState(current, kind, status, snippet, now);
  await saveKeyState(redis, def, current);
}

function extractAccountInfo(data: unknown): {
  remaining: number | null;
  used: number | null;
  plan: string | null;
} {
  let remaining: number | null = null;
  let used: number | null = null;
  let plan: string | null = null;
  const walk = (value: unknown, depth: number): void => {
    if (depth > 3 || !value || typeof value !== 'object') return;
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      const lower = key.toLowerCase();
      if (typeof entry === 'number') {
        // Field naming is not contract-stable (apiCreditsRemaining,
        // creditsLeft, remainingCredits, creditBalance...): accept any
        // credit-adjacent remaining/left/available/balance number, except
        // obvious non-credit fields (bandwidthLeft and friends).
        const excluded = /bandwidth|storage|transfer|session/.test(lower);
        const creditAdjacent =
          lower.includes('credit') || lower.includes('remain') || lower.includes('left');
        if (
          !excluded &&
          remaining === null &&
          creditAdjacent &&
          /(remain|left|available|balance)/.test(lower)
        ) {
          remaining = entry;
        } else if (
          !excluded &&
          used === null &&
          creditAdjacent &&
          /(used|consumed|spent)/.test(lower)
        ) {
          used = entry;
        }
      } else if (typeof entry === 'string' && plan === null && lower.includes('plan')) {
        plan = entry.slice(0, 60);
      } else if (entry && typeof entry === 'object') {
        walk(entry, depth + 1);
      }
    }
  };
  walk(data, 0);
  return { remaining, used, plan };
}

async function timedFetch(
  url: string,
  timeoutMs: number,
  fetchImpl: typeof fetch,
): Promise<{ status: number | null; text: string } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetchImpl(url, { signal: controller.signal });
    const text = await resp.text().catch(() => '');
    return { status: resp.status, text };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// Probe one key without scraping a real page when possible: the account
// endpoint reports remaining credits and costs none. Only an inconclusive
// account answer (200 fields or a 404-style unknown shape) falls back to a
// single real scrape of the GSMArena homepage, which costs one credit but
// proves the key end to end. Definitive account verdicts (invalid, credit,
// rate) and account failures (5xx, timeout, network) never burn a scrape.
// opts.budgetMs caps both requests inside a caller's wall-clock budget.
export async function probeScraperKey(
  def: ScraperKeyDef,
  fetchImpl: typeof fetch = fetch,
  opts?: { budgetMs?: number },
): Promise<ScraperProbeOutcome> {
  const probeStartedAt = Date.now();
  const empty: ScraperProbeOutcome = {
    kind: 'unknown',
    status: null,
    snippet: null,
    creditsRemaining: null,
    creditsUsed: null,
    planName: null,
  };

  const accountUrl = `${ACCOUNT_ENDPOINT}?api_key=${encodeURIComponent(def.value)}`;
  const accountTimeoutMs = opts?.budgetMs
    ? Math.min(8_000, Math.max(250, opts.budgetMs))
    : 8_000;
  const account = await timedFetch(accountUrl, accountTimeoutMs, fetchImpl);
  if (account && account.status !== null && account.status >= 200 && account.status < 300) {
    let parsed: unknown = null;
    try { parsed = JSON.parse(account.text); } catch { parsed = null; }
    const info = extractAccountInfo(parsed);
    if (info.remaining !== null) {
      return {
        kind: info.remaining > 0 ? 'ok' : 'credit',
        status: account.status,
        snippet: sanitizeErrorSnippet(account.text, def.value) || null,
        creditsRemaining: info.remaining,
        creditsUsed: info.used,
        planName: info.plan,
      };
    }
    // 200 but no credit fields: inconclusive, prove it with a real scrape.
  } else if (account && account.status !== null) {
    const kind = classifyScraperError(account.status, account.text);
    if (kind === 'invalid' || kind === 'credit' || kind === 'rate') {
      // Definitive key verdicts: a scrape would hit the same wall.
      return {
        ...empty,
        kind,
        status: account.status,
        snippet: sanitizeErrorSnippet(account.text, def.value) || null,
      };
    }
    if (account.status >= 500) {
      // Account endpoint unhealthy: report transient instead of burning a
      // scrape credit against a possibly-throttled upstream.
      return { ...empty, kind: 'transient', status: account.status };
    }
    // Other non-OK (404 etc.): endpoint shape unknown here, scrape probe
    // below is the proof.
  } else if (!account) {
    // Account request timed out or threw: do not fall through to a paid
    // scrape against the same unreachable upstream.
    return { ...empty, kind: 'transient' };
  }

  const scrapeUrl = `https://api.scraperapi.com/?api_key=${encodeURIComponent(def.value)}&url=${encodeURIComponent(PROBE_TARGET_URL)}`;
  let scrapeTimeoutMs = 10_000;
  if (opts?.budgetMs) {
    const remainingMs = opts.budgetMs - (Date.now() - probeStartedAt);
    if (remainingMs <= 250) {
      return { ...empty, kind: 'transient', status: account?.status ?? null };
    }
    scrapeTimeoutMs = Math.min(10_000, remainingMs);
  }
  const scrape = await timedFetch(scrapeUrl, scrapeTimeoutMs, fetchImpl);
  if (!scrape) return { ...empty, kind: 'transient' };
  if (scrape.status !== null && scrape.status >= 200 && scrape.status < 300) {
    return { ...empty, kind: 'ok', status: scrape.status };
  }
  return {
    ...empty,
    kind: classifyScraperError(scrape.status, scrape.text),
    status: scrape.status,
    snippet: sanitizeErrorSnippet(scrape.text, def.value) || null,
  };
}

export interface ScraperCheckResult {
  id: string;
  name: string;
  result: ScraperProbeKind;
  creditsRemaining: number | null;
}

export async function runScraperChecks(
  redis: Redis | null,
  opts: {
    mode: 'due' | 'all' | 'one';
    fingerprint?: string;
    name?: string;
    budgetMs?: number;
    concurrency?: number;
  },
  fetchImpl: typeof fetch = fetch,
): Promise<{ checked: ScraperCheckResult[]; truncated: boolean }> {
  const budgetMs = opts.budgetMs ?? CHECK_RUN_BUDGET_MS;
  const concurrency = Math.max(1, Math.min(CHECK_CONCURRENCY, Math.floor(opts.concurrency ?? 1)));
  const pool = await getScraperPool(redis);
  const now = Date.now();
  let targets: ScraperKeyDef[] = [];
  let truncated = false;

  if (opts.mode === 'one') {
    const def = pool.defs.find(
      (d) => d.fingerprint === opts.fingerprint || d.name === opts.name,
    );
    if (def) targets = [def];
  } else if (opts.mode === 'all') {
    targets = pool.defs.filter((d) => {
      const state = pool.states.get(d.fingerprint);
      return state ? !state.disabled : true;
    });
    if (targets.length > MAX_CHECKS_PER_RUN) {
      truncated = true;
      targets = targets.slice(0, MAX_CHECKS_PER_RUN);
    }
  } else {
    const due = pool.defs.filter((d) => {
      const state = pool.states.get(d.fingerprint);
      if (!state || state.disabled) return false;
      // Expired cooldowns are due. Never-checked keys are due only with no
      // active cooldown: a traffic park (lastCheckedAt null, cooldown in
      // the future) must not be probed early or its ladder climbs early.
      return (
        deriveKeyStatus(state, now) === 'due' ||
        (state.lastCheckedAt === null && state.cooldownUntil === null)
      );
    });
    targets = due.slice(0, MAX_DUE_CHECKS_PER_RUN);
    truncated = due.length > targets.length;
    if (targets.length === 0) {
      // Nothing due: sample one random active key so silent exhaustion is
      // still noticed between real requests.
      const active = pool.defs.filter((d) => {
        const state = pool.states.get(d.fingerprint);
        return state ? deriveKeyStatus(state, now) === 'active' : true;
      });
      if (active.length > 0) {
        targets = [active[Math.floor(Math.random() * active.length)]];
      }
    }
  }

  const checked: ScraperCheckResult[] = [];
  const runStartedAt = Date.now();
  for (let i = 0; i < targets.length; i += concurrency) {
    const remainingMs = budgetMs - (Date.now() - runStartedAt);
    if (remainingMs <= 0) {
      truncated = true;
      break;
    }
    const batch = targets.slice(i, i + concurrency);
    const batchResults = await Promise.all(
      batch.map(async (def) => {
        const state = pool.states.get(def.fingerprint) ?? emptyKeyState(def);
        const outcome = await probeScraperKey(def, fetchImpl, { budgetMs: remainingMs });
        const at = Date.now();
        state.checks += 1;
        state.lastCheckedAt = at;
        if (outcome.creditsRemaining !== null) state.creditsRemaining = outcome.creditsRemaining;
        if (outcome.creditsUsed !== null) state.creditsUsed = outcome.creditsUsed;
        if (outcome.planName !== null) state.planName = outcome.planName;
        if (outcome.kind === 'ok') {
          applySuccessToState(state, at);
        } else {
          applyFailureToState(state, outcome.kind, outcome.status, outcome.snippet, at);
        }
        await saveKeyState(redis, def, state);
        return {
          id: def.fingerprint,
          name: def.name,
          result: outcome.kind,
          creditsRemaining: outcome.creditsRemaining,
        };
      }),
    );
    checked.push(...batchResults);
  }
  return { checked, truncated };
}

async function scanStateFingerprints(redis: Redis): Promise<string[]> {
  const fingerprints: string[] = [];
  let cursor = '0';
  let iterations = 0;
  const deadline = Date.now() + 5_000;
  do {
    const [nextCursor, keys] = (await redis.scan(cursor, {
      match: `${STATE_KEY_PREFIX}*`,
      count: 100,
    })) as [string, string[]];
    cursor = nextCursor;
    for (const key of keys) fingerprints.push(key.slice(STATE_KEY_PREFIX.length));
    iterations += 1;
  } while (cursor !== '0' && iterations < 200 && Date.now() < deadline);
  return fingerprints;
}

export interface ScraperKeyStatusRow {
  id: string;
  name: string;
  slot: number;
  masked: string;
  status: ScraperDerivedStatus;
  cooldownUntil: number | null;
  cooldownLevel: number;
  nextDelayMs: number;
  disabled: boolean;
  lastCheckedAt: number | null;
  lastSuccessAt: number | null;
  lastFailureAt: number | null;
  lastFailureKind: ScraperFailureKind | null;
  lastError: string | null;
  lastStatus: number | null;
  creditsRemaining: number | null;
  creditsUsed: number | null;
  planName: string | null;
  checks: number;
  successes: number;
  failures: number;
  creditErrors: number;
  consecutiveFailures: number;
}

export async function buildScraperStatus(redis: Redis | null): Promise<{
  generatedAt: number;
  summary: {
    total: number;
    active: number;
    cooldown: number;
    due: number;
    disabled: number;
    neverChecked: number;
    orphans: number;
    dailyCreditsUsed: number;
    dailyCreditBudget: number | null;
  };
  keys: ScraperKeyStatusRow[];
}> {
  const pool = await getScraperPool(redis);
  const now = Date.now();
  const dailyCreditsUsed = await getScraperDailyCreditsUsed(redis, now);
  const dailyCreditBudget = getScraperDailyCreditBudget();
  let orphans = 0;
  if (redis) {
    try {
      const known = new Set(pool.defs.map((d) => d.fingerprint));
      const stored = await scanStateFingerprints(redis);
      orphans = stored.filter((fp) => !known.has(fp)).length;
    } catch { /* orphan count is best effort */ }
  }

  const keys: ScraperKeyStatusRow[] = pool.defs.map((def) => {
    const state = pool.states.get(def.fingerprint) ?? emptyKeyState(def);
    const nextDelayMs =
      state.lastFailureKind === 'credit'
        ? CREDIT_COOLDOWN_DELAYS_MS[
            Math.min(state.cooldownLevel, CREDIT_COOLDOWN_DELAYS_MS.length - 1)
          ]
        : 0;
    return {
      id: def.fingerprint,
      name: def.name,
      slot: def.slot,
      masked: def.masked,
      status: deriveKeyStatus(state, now),
      cooldownUntil: state.cooldownUntil,
      cooldownLevel: state.cooldownLevel,
      nextDelayMs,
      disabled: state.disabled,
      lastCheckedAt: state.lastCheckedAt,
      lastSuccessAt: state.lastSuccessAt,
      lastFailureAt: state.lastFailureAt,
      lastFailureKind: state.lastFailureKind,
      lastError: state.lastError,
      lastStatus: state.lastStatus,
      creditsRemaining: state.creditsRemaining,
      creditsUsed: state.creditsUsed,
      planName: state.planName,
      checks: state.checks,
      successes: state.successes,
      failures: state.failures,
      creditErrors: state.creditErrors,
      consecutiveFailures: state.consecutiveFailures,
    };
  });

  return {
    generatedAt: now,
    summary: {
      total: keys.length,
      active: keys.filter((k) => k.status === 'active').length,
      cooldown: keys.filter((k) => k.status === 'cooldown').length,
      due: keys.filter((k) => k.status === 'due').length,
      disabled: keys.filter((k) => k.status === 'disabled').length,
      neverChecked: keys.filter((k) => k.lastCheckedAt === null).length,
      orphans,
      dailyCreditsUsed,
      dailyCreditBudget,
    },
    keys,
  };
}

function parseBody(req: VercelRequest): Record<string, unknown> {
  const body: unknown = req.body;
  if (body && typeof body === 'object') return body as Record<string, unknown>;
  if (typeof body === 'string' && body.length > 0) {
    try {
      const parsed: unknown = JSON.parse(body);
      if (parsed && typeof parsed === 'object') return parsed as Record<string, unknown>;
    } catch { /* fall through */ }
  }
  return {};
}

function bodyString(body: Record<string, unknown>, key: string): string {
  const value = body[key];
  return typeof value === 'string' ? value : '';
}

async function findDef(
  redis: Redis | null,
  fingerprint: string,
  name: string,
): Promise<{ def: ScraperKeyDef; state: ScraperKeyState } | null> {
  const pool = await getScraperPool(redis);
  const def = pool.defs.find(
    (d) => (fingerprint && d.fingerprint === fingerprint) || (name && d.name === name),
  );
  if (!def) return null;
  return { def, state: pool.states.get(def.fingerprint) ?? emptyKeyState(def) };
}

// Scraper key admin actions, dispatched from sync-devices after its auth,
// lockout, and CSRF gates (same pattern as bot-* actions). The daily cron
// hits scraper-check with mode=due over GET + CRON_SECRET bearer; every
// other call is POST.
export async function handleScraperAction(
  req: VercelRequest,
  res: VercelResponse,
  redis: Redis,
  action: string,
): Promise<boolean> {
  if (action === 'scraper-keys') {
    const status = await buildScraperStatus(redis);
    sendJson(res, 200, status);
    return true;
  }

  if (action === 'scraper-check') {
    const body = parseBody(req);
    const query = req.query ?? {};
    const modeRaw =
      bodyString(body, 'mode') ||
      (typeof query.mode === 'string' ? query.mode : '') ||
      'due';
    const mode: 'due' | 'all' | 'one' =
      modeRaw === 'all' ? 'all' : modeRaw === 'one' ? 'one' : 'due';
    if (req.method === 'GET') {
      const authHeader = req.headers.authorization;
      const isCron = Boolean(
        process.env.CRON_SECRET &&
          typeof authHeader === 'string' &&
          timingSafeEqualStr(authHeader, `Bearer ${process.env.CRON_SECRET}`),
      );
      if (!isCron || mode !== 'due') {
        sendError(res, 405, 'Method not allowed');
        return true;
      }
    }
    const result = await runScraperChecks(redis, {
      mode,
      fingerprint: bodyString(body, 'id') || bodyString(body, 'fingerprint'),
      name: bodyString(body, 'name'),
      concurrency: CHECK_CONCURRENCY,
    });
    const status = await buildScraperStatus(redis);
    sendJson(res, 200, { ok: true, mode, ...result, pool: status });
    return true;
  }

  // Mutations are POST-only: the cookie CSRF gate in sync-devices only
  // covers POST, so a GET here would mutate without CSRF protection.
  if (
    (action === 'scraper-reset' || action === 'scraper-toggle' || action === 'scraper-purge') &&
    req.method !== 'POST'
  ) {
    sendError(res, 405, 'Method not allowed');
    return true;
  }

  if (action === 'scraper-reset') {
    const body = parseBody(req);
    if (body.all === true) {
      const pool = await getScraperPool(redis);
      for (const def of pool.defs) {
        const state = pool.states.get(def.fingerprint) ?? emptyKeyState(def);
        state.cooldownUntil = null;
        state.cooldownLevel = 0;
        state.consecutiveFailures = 0;
        state.lastError = null;
        state.lastFailureKind = null;
        await saveKeyState(redis, def, state);
      }
    } else {
      const found = await findDef(
        redis,
        bodyString(body, 'id') || bodyString(body, 'fingerprint'),
        bodyString(body, 'name'),
      );
      if (!found) {
        sendError(res, 404, 'Key not found');
        return true;
      }
      found.state.cooldownUntil = null;
      found.state.cooldownLevel = 0;
      found.state.consecutiveFailures = 0;
      found.state.lastError = null;
      found.state.lastFailureKind = null;
      await saveKeyState(redis, found.def, found.state);
    }
    sendJson(res, 200, { ok: true, pool: await buildScraperStatus(redis) });
    return true;
  }

  if (action === 'scraper-toggle') {
    const body = parseBody(req);
    const found = await findDef(
      redis,
      bodyString(body, 'id') || bodyString(body, 'fingerprint'),
      bodyString(body, 'name'),
    );
    if (!found) {
      sendError(res, 404, 'Key not found');
      return true;
    }
    found.state.disabled = body.disabled === true;
    if (!found.state.disabled && found.state.cooldownUntil !== null && found.state.cooldownUntil <= Date.now()) {
      found.state.cooldownUntil = null;
    }
    await saveKeyState(redis, found.def, found.state);
    sendJson(res, 200, { ok: true, pool: await buildScraperStatus(redis) });
    return true;
  }

  if (action === 'scraper-purge') {
    const pool = await getScraperPool(redis);
    const known = new Set(pool.defs.map((d) => d.fingerprint));
    let deleted = 0;
    try {
      const stored = await scanStateFingerprints(redis);
      for (const fp of stored) {
        if (!known.has(fp)) {
          await redis.del(stateRedisKey(fp));
          memoryStates.delete(fp);
          deleted += 1;
        }
      }
    } catch { /* best effort */ }
    sendJson(res, 200, { ok: true, deleted, pool: await buildScraperStatus(redis) });
    return true;
  }

  return false;
}

// Test hook: clear the in-memory fallback store between cases.
export function __resetScraperKeyMemoryForTests(): void {
  memoryStates.clear();
}
