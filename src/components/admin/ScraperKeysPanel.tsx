import { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface ScraperKeyRow {
  id: string;
  name: string;
  slot: number;
  masked: string;
  status: 'active' | 'cooldown' | 'due' | 'disabled';
  cooldownUntil: number | null;
  cooldownLevel: number;
  nextDelayMs: number;
  disabled: boolean;
  lastCheckedAt: number | null;
  lastSuccessAt: number | null;
  lastFailureAt: number | null;
  lastFailureKind: 'credit' | 'invalid' | 'rate' | 'transient' | 'unknown' | null;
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

interface ScraperPoolStatus {
  generatedAt: number;
  summary: { total: number; active: number; cooldown: number; due: number; disabled: number; neverChecked: number; orphans: number };
  keys: ScraperKeyRow[];
}

interface PoolResponse {
  ok?: boolean;
  pool: ScraperPoolStatus;
}

interface ScraperKeysPanelProps {
  pw: string;
  onAuthFailure: (err?: unknown) => void;
  locked?: boolean;
}

function checkedPool(value: unknown): ScraperPoolStatus {
  const pool = value as ScraperPoolStatus | null;
  if (!pool || !Array.isArray(pool.keys) || !pool.summary) {
    throw new ScraperApiError(0, 'Unexpected response from the server');
  }
  return pool;
}

class ScraperApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function isAuthStatus(status: number): boolean {
  return status === 401 || status === 403;
}

/** One POST helper for every scraper action. Password travels in the body only. */
async function postScraper<T>(action: string, pw: string, extra?: Record<string, unknown>): Promise<T> {
  let resp: Response;
  try {
    resp = await fetch(`/api/sync-devices?action=${encodeURIComponent(action)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pw, ...(extra ?? {}) }),
    });
  } catch {
    throw new ScraperApiError(0, 'Network request failed');
  }
  let data: Record<string, unknown> = {};
  try {
    data = (await resp.json()) as Record<string, unknown>;
  } catch {
    data = {};
  }
  if (!resp.ok) {
    const serverMsg = typeof data.error === 'string' && data.error.trim() ? data.error.trim() : `Request failed (${resp.status})`;
    throw new ScraperApiError(resp.status, serverMsg);
  }
  return data as T;
}

/** Cause plus next action, in one sentence pair. */
function actionErrorText(err: unknown, actionLabel: string): string {
  const msg = err instanceof ScraperApiError ? err.message : 'Unexpected response from the server';
  const clean = msg.endsWith('.') ? msg.slice(0, -1) : msg;
  const hint =
    err instanceof ScraperApiError && err.status === 429
      ? 'Wait a moment, then try again.'
      : 'Check the connection, then try again.';
  return `${actionLabel}: ${clean}. ${hint}`;
}

const STATUS_LABEL: Record<ScraperKeyRow['status'], string> = {
  active: 'Active',
  cooldown: 'Cooling down',
  due: 'Due for check',
  disabled: 'Disabled',
};

function formatWhen(ts: number | null): string {
  return ts == null ? 'never' : new Date(ts).toLocaleString();
}

function formatDurationMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0m';
  const totalSeconds = Math.ceil(ms / 1000);
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const totalMinutes = Math.ceil(totalSeconds / 60);
  if (totalMinutes < 60) return `${totalMinutes}m`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours < 24) return minutes ? `${hours}h ${minutes}m` : `${hours}h`;
  const days = Math.floor(hours / 24);
  const remainingHours = hours % 24;
  return remainingHours ? `${days}d ${remainingHours}h` : `${days}d`;
}

export function ScraperKeysPanel({ pw, onAuthFailure, locked = false }: ScraperKeysPanelProps) {
  const [pool, setPool] = useState<ScraperPoolStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pwRef = useRef(pw);
  const authFailureRef = useRef(onAuthFailure);
  const mountedRef = useRef(false);
  const busyRef = useRef<string | null>(null);
  const loadStatusRef = useRef<() => Promise<void>>(async () => {});
  const prevLockedRef = useRef(locked);

  useEffect(() => {
    pwRef.current = pw;
  }, [pw]);

  useEffect(() => {
    authFailureRef.current = onAuthFailure;
  }, [onAuthFailure]);

  function markBusy(v: string | null) {
    busyRef.current = v;
    setBusy(v);
  }

  /** Auth failures go to the page; everything else stays a local note. */
  function reportError(err: unknown, actionLabel: string) {
    if (err instanceof ScraperApiError && isAuthStatus(err.status)) {
      authFailureRef.current(err);
      return;
    }
    setError(actionErrorText(err, actionLabel));
  }

  useEffect(() => {
    mountedRef.current = true;
    async function loadInitial() {
      markBusy('refresh');
      try {
        const next = await postScraper<ScraperPoolStatus>('scraper-keys', pwRef.current);
        if (!mountedRef.current) return;
        setPool(checkedPool(next));
      } catch (err) {
        if (!mountedRef.current) return;
        reportError(err, 'Loading scraper keys failed');
      } finally {
        if (mountedRef.current) {
          markBusy(null);
          setLoading(false);
        }
      }
    }
    void loadInitial();
    return () => {
      mountedRef.current = false;
    };
    // Mount-only load. Later loads go through Refresh and the mutations,
    // which read the password and auth callback from refs.
  }, []);

  async function loadStatus() {
    if (busyRef.current) return;
    markBusy('refresh');
    setError(null);
    try {
      const next = await postScraper<ScraperPoolStatus>('scraper-keys', pwRef.current);
      if (!mountedRef.current) return;
      setPool(checkedPool(next));
    } catch (err) {
      if (!mountedRef.current) return;
      reportError(err, 'Refresh failed');
    } finally {
      if (mountedRef.current) markBusy(null);
    }
  }

  useEffect(() => {
    loadStatusRef.current = loadStatus;
  });

  // The panel stays mounted behind the locked console across auth loss.
  // Reload on the unlock transition so it never shows pre-lock data as
  // current after re-login.
  useEffect(() => {
    const wasLocked = prevLockedRef.current;
    prevLockedRef.current = locked;
    if (!locked && wasLocked) {
      void loadStatusRef.current();
    }
  }, [locked]);

  async function runMutation(busyKey: string, actionLabel: string, apiAction: string, extra?: Record<string, unknown>) {
    if (busyRef.current) return;
    markBusy(busyKey);
    setError(null);
    try {
      const resp = await postScraper<PoolResponse>(apiAction, pwRef.current, extra);
      if (!mountedRef.current) return;
      setPool(checkedPool(resp.pool));
    } catch (err) {
      if (!mountedRef.current) return;
      reportError(err, actionLabel);
    } finally {
      if (mountedRef.current) markBusy(null);
    }
  }

  function handleCheckDue() {
    void runMutation('check-due', 'Checking due keys failed', 'scraper-check', { mode: 'due' });
  }

  function handleCheckAll() {
    void runMutation('check-all', 'Checking all keys failed', 'scraper-check', { mode: 'all' });
  }

  function handleCheckOne(key: ScraperKeyRow) {
    void runMutation(`check:${key.id}`, 'Check failed', 'scraper-check', { mode: 'one', id: key.id });
  }

  function handleReset(key: ScraperKeyRow) {
    void runMutation(`reset:${key.id}`, 'Reset failed', 'scraper-reset', { id: key.id });
  }

  function handleToggle(key: ScraperKeyRow) {
    void runMutation(`toggle:${key.id}`, 'Update failed', 'scraper-toggle', { id: key.id, disabled: !key.disabled });
  }

  function handlePurge() {
    void runMutation('purge', 'Removing stale records failed', 'scraper-purge');
  }

  const nowMs = Date.now();
  const summaryText = pool
    ? `${pool.summary.total} ${pool.summary.total === 1 ? 'key' : 'keys'} · ${pool.summary.active} active · ${pool.summary.cooldown} cooling · ${pool.summary.due} due for a check`
    : null;

  const rowButtonClass = 'min-h-11 shrink-0 rounded-xl px-4 font-semibold';
  // While the console is locked the panel sits behind the dimmed wrapper:
  // controls must also leave the tab order and stay inert, matching the
  // rest of the locked console.
  const uiDisabled = busy != null || locked;
  const lockedTab = locked ? -1 : undefined;

  return (
    <section aria-labelledby="scraper-keys-heading" className="mt-5 min-w-0 rounded-2xl border border-[hsl(var(--md-outline-variant)/0.5)] bg-[hsl(var(--md-surface-container-low))] p-4">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <h2 id="scraper-keys-heading" className="text-base font-bold">
          Scraper API keys
        </h2>
        {summaryText && <span className="min-w-0 break-words text-xs tabular-nums leading-snug text-[hsl(var(--md-on-surface-variant))]">{summaryText}</span>}
        <Button type="button" variant="outline" disabled={uiDisabled} tabIndex={lockedTab} className={`${rowButtonClass} ml-auto`} onClick={loadStatus}>
          <RefreshCw className={`h-4 w-4 ${busy === 'refresh' ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden="true" />
          {busy === 'refresh' ? 'Refreshing…' : 'Refresh'}
        </Button>
      </div>

      {error && (
        <div role="alert" className="mt-3 break-words rounded-xl bg-[hsl(var(--md-error-container))] px-4 py-3 text-[13px] font-semibold leading-snug text-[hsl(var(--md-on-error-container))]">
          {error}
        </div>
      )}

      <div className="mt-3 flex min-w-0 flex-wrap gap-2">
        <Button type="button" disabled={uiDisabled} tabIndex={lockedTab} className="min-h-11 rounded-xl px-5 font-bold" onClick={handleCheckDue}>
          {busy === 'check-due' ? 'Checking…' : 'Check due keys'}
        </Button>
        <Button type="button" variant="outline" disabled={uiDisabled} tabIndex={lockedTab} className="min-h-11 rounded-xl px-5 font-semibold" onClick={handleCheckAll}>
          {busy === 'check-all' ? 'Checking…' : 'Check all keys'}
        </Button>
        {pool && pool.summary.orphans > 0 && (
          <Button
            type="button"
            variant="outline"
            disabled={uiDisabled} tabIndex={lockedTab}
            className="min-h-11 min-w-0 whitespace-normal rounded-xl px-5 text-left font-semibold leading-snug"
            onClick={handlePurge}
          >
            {busy === 'purge' ? 'Removing…' : `Remove stale records (${pool.summary.orphans})`}
          </Button>
        )}
      </div>
      <p className="mt-2 break-words text-[13px] leading-snug text-[hsl(var(--md-on-surface-variant))]">
        Checking may spend credits when the account endpoint is unavailable.
      </p>

      {loading && pool == null ? (
        <p role="status" className="mt-3 text-[13px] leading-snug text-[hsl(var(--md-on-surface-variant))]">
          Loading scraper keys…
        </p>
      ) : pool && pool.keys.length === 0 ? (
        <p className="mt-3 text-[13px] leading-snug text-[hsl(var(--md-on-surface-variant))]">No SCRAPER_API_KEY* secrets configured.</p>
      ) : pool ? (
        <ul className="mt-1 grid min-w-0 gap-0">
          {pool.keys.map((key) => {
            const details = [
              { label: 'Last checked', value: formatWhen(key.lastCheckedAt) },
              { label: 'Last success', value: formatWhen(key.lastSuccessAt) },
              { label: 'Last failure', value: formatWhen(key.lastFailureAt) },
              { label: 'Checks', value: String(key.checks) },
              { label: 'Success attempts', value: String(key.successes) },
              { label: 'Failed attempts', value: String(key.failures) },
              { label: 'Credit hits', value: String(key.creditErrors) },
            ];
            const showMeta =
              (key.status === 'cooldown' && key.cooldownUntil != null) ||
              (key.status === 'cooldown' && key.lastFailureKind === 'credit') ||
              key.creditsRemaining != null;
            return (
              <li key={key.id} className="min-w-0 border-b border-[hsl(var(--md-outline-variant)/0.4)] py-3 last:border-b-0">
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span className="min-w-0 break-all text-sm font-bold leading-snug">{key.name}</span>
                  <span className="text-xs tabular-nums leading-snug text-[hsl(var(--md-on-surface-variant))]">{key.masked}</span>
                  <span className="text-xs font-semibold leading-snug">{STATUS_LABEL[key.status]}</span>
                </div>
                {showMeta && (
                  <p className="mt-1 flex min-w-0 flex-wrap gap-x-4 gap-y-1 text-xs leading-snug text-[hsl(var(--md-on-surface-variant))]">
                    {key.status === 'cooldown' && key.cooldownUntil != null && (
                      <span className="tabular-nums">Back in {formatDurationMs(Math.max(0, key.cooldownUntil - nowMs))}</span>
                    )}
                    {key.status === 'cooldown' && key.lastFailureKind === 'credit' && (
                      <span className="tabular-nums">Next delay {formatDurationMs(key.nextDelayMs)}</span>
                    )}
                    {key.creditsRemaining != null && (
                      <span className="tabular-nums">
                        {key.creditsRemaining} credits left{key.planName ? ` · ${key.planName}` : ''}
                      </span>
                    )}
                  </p>
                )}
                <dl className="mt-1.5 flex min-w-0 flex-wrap gap-x-5 gap-y-1.5" aria-label={`${key.name} details`}>
                  {details.map((d) => (
                    <div key={d.label} className="flex min-w-0 items-baseline gap-1.5">
                      <dt className="text-xs leading-tight text-[hsl(var(--md-on-surface-variant))]">{d.label}</dt>
                      <dd className="text-sm font-semibold tabular-nums leading-tight">{d.value}</dd>
                    </div>
                  ))}
                </dl>
                {key.lastError && (
                  <p className="mt-1.5 line-clamp-2 break-words text-xs leading-snug text-[hsl(var(--md-on-surface-variant))]" title={key.lastError}>
                    {key.lastError}
                  </p>
                )}
                <div className="mt-2 flex min-w-0 flex-wrap gap-2">
                  <Button type="button" variant="outline" disabled={uiDisabled} tabIndex={lockedTab} className={rowButtonClass} onClick={() => handleCheckOne(key)}>
                    {busy === `check:${key.id}` ? 'Checking…' : 'Check now'}
                  </Button>
                  {(key.status === 'cooldown' || key.status === 'due') && (
                    <Button type="button" variant="outline" disabled={uiDisabled} tabIndex={lockedTab} className={rowButtonClass} onClick={() => handleReset(key)}>
                      {busy === `reset:${key.id}` ? 'Resetting…' : 'Reset cooldown'}
                    </Button>
                  )}
                  <Button type="button" variant="outline" disabled={uiDisabled} tabIndex={lockedTab} className={rowButtonClass} onClick={() => handleToggle(key)}>
                    {busy === `toggle:${key.id}` ? (key.disabled ? 'Enabling…' : 'Disabling…') : key.disabled ? 'Enable' : 'Disable'}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}

export default ScraperKeysPanel;
