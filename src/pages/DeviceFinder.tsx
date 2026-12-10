import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Pause, Play, RefreshCw, RotateCcw, StepForward } from 'lucide-react';
import { m as motion } from 'framer-motion';
import { ENTRANCE_SPRING } from '@/lib/motion';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/*
 * Device Finder admin console.
 *
 * Restores the retired device bot console as a client-driven loop: every
 * request goes to POST /api/sync-devices?action=<name> with the password in
 * the JSON body. The password lives in React state (and a ref mirror for
 * the loop) only. It is never written to storage, never put in a URL, and
 * never rendered anywhere except the password input itself.
 */

type Failure = { devId: string; name: string; error: string; count: number };

type BotState = {
  status: 'stopped' | 'running';
  processed: number;
  seeded: number;
  failed: number;
  cursorDevId: string | null;
  catalogSize: number;
  remaining: number | null;
  failures: Failure[];
  updatedAt: string | null;
};

type StepResult =
  | 'seeded'
  | 'skipped-cached'
  | 'skipped-locked'
  | 'failed'
  | 'paused'
  | 'complete';

type StepResponse = {
  result: StepResult;
  devId?: string;
  name?: string;
  error?: string;
  status: 'stopped' | 'running';
  processed: number;
  seeded: number;
  failed: number;
  cursorDevId: string | null;
  remaining: number | null;
};

type RetryResponse = {
  result: 'seeded' | 'failed';
  devId: string;
  name?: string;
  error?: string;
  seeded: number;
  failed: number;
};

type LogEntry = {
  key: number;
  devId: string | null;
  name: string | null;
  result: StepResult;
  error: string | null;
};

class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function isAuthStatus(status: number): boolean {
  return status === 401 || status === 403;
}

/** One POST helper for every bot action. Password travels in the body only. */
async function postBot<T>(action: string, pw: string, extra?: Record<string, unknown>): Promise<T> {
  let resp: Response;
  try {
    resp = await fetch(`/api/sync-devices?action=${encodeURIComponent(action)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pw, ...(extra ?? {}) }),
    });
  } catch {
    throw new ApiError(0, 'Network request failed');
  }
  let data: Record<string, unknown> = {};
  try {
    data = (await resp.json()) as Record<string, unknown>;
  } catch {
    data = {};
  }
  if (!resp.ok) {
    const serverMsg = typeof data.error === 'string' && data.error.trim() ? data.error.trim() : `Request failed (${resp.status})`;
    throw new ApiError(resp.status, serverMsg);
  }
  return data as T;
}

/** Cause plus next action, in one sentence pair. */
function failureText(err: unknown, action: string): string {
  const msg = err instanceof ApiError ? err.message : 'Unexpected response from the server';
  const clean = msg.endsWith('.') ? msg.slice(0, -1) : msg;
  const hint =
    err instanceof ApiError && err.status === 429
      ? 'Wait a moment, then try again.'
      : 'Check the connection, then try again.';
  return `${action}: ${clean}. ${hint}`;
}

function isTransientStatus(status: number): boolean {
  return status === 0 || status === 429 || status >= 500;
}

function authText(err: unknown): string {
  const msg = err instanceof ApiError ? err.message : 'Password not accepted';
  const clean = msg.endsWith('.') ? msg.slice(0, -1) : msg;
  const status = err instanceof ApiError ? err.status : 401;
  const hint =
    status === 403
      ? 'Access is locked after too many failed attempts. Wait for the lockout to expire, then try again.'
      : 'Check the password, then try again.';
  return `${clean}. ${hint}`;
}

const RESULT_LABEL: Record<StepResult, string> = {
  seeded: 'Seeded',
  'skipped-cached': 'Already saved',
  'skipped-locked': 'Locked',
  failed: 'Failed',
  paused: 'Paused',
  complete: 'Complete',
};

const RESULT_TONE: Record<StepResult, string> = {
  seeded: 'bg-[hsl(var(--md-secondary-container))] text-[hsl(var(--md-on-secondary-container))]',
  'skipped-cached': 'bg-[hsl(var(--md-primary-container))] text-[hsl(var(--md-on-primary-container))]',
  'skipped-locked': 'bg-[hsl(var(--md-tertiary-container))] text-[hsl(var(--md-on-tertiary-container))]',
  failed: 'bg-[hsl(var(--md-error-container))] text-[hsl(var(--md-on-error-container))]',
  paused: 'bg-[hsl(var(--md-surface-container-high))] text-[hsl(var(--md-on-surface-variant))]',
  complete: 'bg-[hsl(var(--md-surface-container-high))] text-[hsl(var(--md-on-surface-variant))]',
};

function ResultBadge({ result }: { result: StepResult }) {
  return (
    <span className={`inline-flex max-w-full shrink-0 items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold leading-tight ${RESULT_TONE[result]}`}>
      {RESULT_LABEL[result]}
    </span>
  );
}

const STEP_DELAY_MS = 400;
const LOG_CAP = 40;

export default function DeviceFinder() {
  const [pw, setPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [state, setState] = useState<BotState | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [liveMsg, setLiveMsg] = useState('');
  const [log, setLog] = useState<LogEntry[]>([]);
  const [retryingDevId, setRetryingDevId] = useState<string | null>(null);
  const [resetArmed, setResetArmed] = useState(false);
  const [failuresStale, setFailuresStale] = useState(false);
  const [looping, setLooping] = useState(false);

  const pwRef = useRef('');
  const pwInputRef = useRef<HTMLInputElement | null>(null);
  const runningRef = useRef(false);
  const loopActiveRef = useRef(false);
  const loopGenRef = useRef(0);
  const busyRef = useRef<string | null>(null);
  const retryingRef = useRef<string | null>(null);
  const failuresRef = useRef<Failure[]>([]);
  const stateVersionRef = useRef(0);
  const mountedRef = useRef(true);
  const logKeyRef = useRef(0);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sleepRef = useRef<{ id: ReturnType<typeof setTimeout>; done: () => void } | null>(null);

  // Synchronous busy mirror: state updates are async, so a second click in
  // the same tick would otherwise slip past a `busy` guard and double-fire.
  function markBusy(v: string | null) {
    busyRef.current = v;
    setBusy(v);
  }

  function markRetrying(v: string | null) {
    retryingRef.current = v;
    setRetryingDevId(v);
  }

  function markFailuresStale() {
    if (failuresRef.current.length > 0) setFailuresStale(true);
  }

  const running = state?.status === 'running';

  function sleep(ms: number): Promise<void> {
    return new Promise<void>((resolve) => {
      const id = setTimeout(() => {
        sleepRef.current = null;
        resolve();
      }, ms);
      sleepRef.current = { id, done: resolve };
    });
  }

  function appendLog(entry: Omit<LogEntry, 'key'>) {
    logKeyRef.current += 1;
    const key = logKeyRef.current;
    setLog((prev) => [{ ...entry, key }, ...prev].slice(0, LOG_CAP));
  }

  function applyState(next: BotState) {
    setState({
      ...next,
      failures: Array.isArray(next.failures) ? next.failures : [],
    });
  }

  function mergeStepCounters(resp: StepResponse) {
    setState((prev) =>
      prev
        ? {
            ...prev,
            status: resp.status,
            processed: resp.processed,
            seeded: resp.seeded,
            failed: resp.failed,
            cursorDevId: resp.cursorDevId,
            remaining: resp.remaining,
          }
        : prev,
    );
  }

  /** Auth failed mid-session: stop everything and return to the unlock card. */
  function handleAuthFailure(err: unknown) {
    runningRef.current = false;
    disarmReset();
    setAuthed(false);
    setBanner(null);
    setAuthError(authText(err));
    setLiveMsg('Finder locked. Enter the password again to continue.');
  }

  function disarmReset() {
    setResetArmed(false);
    if (resetTimerRef.current) {
      clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
  }

  async function fetchState(): Promise<BotState> {
    const next = await postBot<BotState>('bot-state', pwRef.current);
    if (mountedRef.current) applyState(next);
    return next;
  }

  /*
   * Client-driven step loop. One request in flight at a time: step, refresh
   * state (failures list comes from bot-state), wait 400ms, repeat while the
   * server still says running. Stops on pause, complete, auth failure, or
   * unmount. Never announces per step.
   */
  async function runLoop() {
    if (loopActiveRef.current) return;
    loopActiveRef.current = true;
    try {
      while (runningRef.current && mountedRef.current) {
        let step: StepResponse;
        try {
          step = await postBot<StepResponse>('bot-step', pwRef.current);
        } catch (e) {
          runningRef.current = false;
          if (mountedRef.current && e instanceof ApiError && isAuthStatus(e.status)) {
            handleAuthFailure(e);
          } else if (mountedRef.current) {
            setBanner(failureText(e, 'Step failed'));
            setLiveMsg('Finder stopped. The last step failed.');
          }
          break;
        }
        if (!mountedRef.current) break;
        mergeStepCounters(step);

        if (step.result === 'paused') {
          runningRef.current = false;
          setLiveMsg('Finder paused on the server. It is no longer stepping.');
          break;
        }
        if (step.result === 'complete') {
          runningRef.current = false;
          setLiveMsg('Finder finished the catalog pass. The cursor wrapped to the end.');
          break;
        }
        appendLog({
          devId: step.devId ?? null,
          name: step.name ?? null,
          result: step.result,
          error: step.error ?? null,
        });

        try {
          const fresh = await fetchState();
          if (!mountedRef.current) break;
          if (fresh.status !== 'running') {
            // Server stopped externally. A local pause landing during the
            // fetch already cleared runningRef, so only announce here.
            if (runningRef.current) {
              runningRef.current = false;
              setLiveMsg('Finder stopped. The server is no longer running.');
            }
            break;
          }
          // Still running server-side: keep the local flag as the user left
          // it, so a pause clicked during this fetch wins and the loop exits
          // at the check below instead of being re-armed.
        } catch (e) {
          runningRef.current = false;
          if (mountedRef.current && e instanceof ApiError && isAuthStatus(e.status)) {
            handleAuthFailure(e);
          } else if (mountedRef.current) {
            setBanner(failureText(e, 'State refresh failed'));
            setLiveMsg('Finder stopped. State refresh failed.');
          }
          break;
        }

        if (!runningRef.current) break;
        await sleep(STEP_DELAY_MS);
      }
    } finally {
      loopActiveRef.current = false;
    }
  }

  function startLoop() {
    runningRef.current = true;
    void runLoop();
  }

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    if (busy === 'unlock' || !pw) return;
    markBusy('unlock');
    setAuthError(null);
    setBanner(null);
    pwRef.current = pw;
    try {
      const next = await postBot<BotState>('bot-state', pw);
      if (!mountedRef.current) return;
      applyState(next);
      setAuthed(true);
      setAuthError(null);
      if (next.status === 'running') {
        setLiveMsg('Finder unlocked. Resuming the running loop.');
        startLoop();
      } else {
        setLiveMsg('Finder unlocked.');
      }
    } catch (err) {
      if (!mountedRef.current) return;
      if (err instanceof ApiError && isAuthStatus(err.status)) {
        setAuthError(authText(err));
      } else {
        setAuthError(failureText(err, 'Unlock failed'));
      }
      // Focus stays in the password field so the fix is immediate.
      pwInputRef.current?.focus();
    } finally {
      if (mountedRef.current) markBusy(null);
    }
  }

  async function handleStart() {
    if (busy || running) return;
    markBusy('start');
    setBanner(null);
    try {
      const next = await postBot<BotState>('bot-start', pwRef.current);
      if (!mountedRef.current) return;
      applyState(next);
      if (next.status === 'running') {
        setLiveMsg('Finder started.');
        startLoop();
      }
    } catch (err) {
      if (!mountedRef.current) return;
      if (err instanceof ApiError && isAuthStatus(err.status)) handleAuthFailure(err);
      else setBanner(failureText(err, 'Start failed'));
    } finally {
      if (mountedRef.current) markBusy(null);
    }
  }

  async function handlePause() {
    if (busy || !running) return;
    markBusy('pause');
    setBanner(null);
    // Stop the local loop first so it exits after the in-flight step.
    runningRef.current = false;
    try {
      const next = await postBot<BotState>('bot-pause', pwRef.current);
      if (!mountedRef.current) return;
      applyState(next);
      setLiveMsg('Finder paused.');
    } catch (err) {
      if (!mountedRef.current) return;
      if (err instanceof ApiError && isAuthStatus(err.status)) handleAuthFailure(err);
      else setBanner(failureText(err, 'Pause failed'));
    } finally {
      if (mountedRef.current) markBusy(null);
    }
  }

  async function handleStepOnce() {
    if (busy || running) return;
    markBusy('step');
    setBanner(null);
    try {
      const step = await postBot<StepResponse>('bot-step', pwRef.current);
      if (!mountedRef.current) return;
      mergeStepCounters(step);
      if (step.result === 'paused') {
        setLiveMsg('Finder is paused on the server. Start it to step again.');
      } else if (step.result === 'complete') {
        setLiveMsg('Finder finished the catalog pass. The cursor wrapped to the end.');
      } else {
        appendLog({
          devId: step.devId ?? null,
          name: step.name ?? null,
          result: step.result,
          error: step.error ?? null,
        });
      }
      try {
        await fetchState();
      } catch (err) {
        if (!mountedRef.current) return;
        if (err instanceof ApiError && isAuthStatus(err.status)) handleAuthFailure(err);
        else setBanner(failureText(err, 'State refresh failed'));
        return;
      }
    } catch (err) {
      if (!mountedRef.current) return;
      if (err instanceof ApiError && isAuthStatus(err.status)) handleAuthFailure(err);
      else setBanner(failureText(err, 'Step failed'));
    } finally {
      if (mountedRef.current) markBusy(null);
    }
  }

  async function handleRefresh() {
    if (busy) return;
    markBusy('refresh');
    setBanner(null);
    try {
      const fresh = await fetchState();
      if (!mountedRef.current) return;
      runningRef.current = fresh.status === 'running';
    } catch (err) {
      if (!mountedRef.current) return;
      if (err instanceof ApiError && isAuthStatus(err.status)) handleAuthFailure(err);
      else setBanner(failureText(err, 'State refresh failed'));
    } finally {
      if (mountedRef.current) markBusy(null);
    }
  }

  function handleResetClick() {
    if (busy || running) return;
    if (!resetArmed) {
      setResetArmed(true);
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
      resetTimerRef.current = setTimeout(() => {
        resetTimerRef.current = null;
        if (mountedRef.current) setResetArmed(false);
      }, 3000);
      return;
    }
    disarmReset();
    void (async () => {
      markBusy('reset');
      setBanner(null);
      runningRef.current = false;
      try {
        const next = await postBot<BotState>('bot-reset', pwRef.current);
        if (!mountedRef.current) return;
        applyState(next);
        setLog([]);
        setLiveMsg('Counters reset. Failures cleared.');
      } catch (err) {
        if (!mountedRef.current) return;
        if (err instanceof ApiError && isAuthStatus(err.status)) handleAuthFailure(err);
        else setBanner(failureText(err, 'Reset failed'));
      } finally {
        if (mountedRef.current) markBusy(null);
      }
    })();
  }

  async function handleRetry(failure: Failure) {
    if (busy || retryingDevId) return;
    markRetrying(failure.devId);
    setBanner(null);
    try {
      const resp = await postBot<RetryResponse>('bot-retry', pwRef.current, { devId: failure.devId });
      if (!mountedRef.current) return;
      setState((prev) => (prev ? { ...prev, seeded: resp.seeded, failed: resp.failed } : prev));
      appendLog({
        devId: resp.devId,
        name: resp.name ?? failure.name,
        result: resp.result,
        error: resp.error ?? null,
      });
      try {
        await fetchState();
      } catch (err) {
        if (!mountedRef.current) return;
        if (err instanceof ApiError && isAuthStatus(err.status)) handleAuthFailure(err);
        else setBanner(failureText(err, 'State refresh failed'));
        return;
      }
    } catch (err) {
      if (!mountedRef.current) return;
      if (err instanceof ApiError && isAuthStatus(err.status)) handleAuthFailure(err);
      else setBanner(failureText(err, 'Retry failed'));
    } finally {
      if (mountedRef.current) markRetrying(null);
    }
  }

  // Mounted flag plus loop teardown: stop stepping and release any pending
  // sleep so the loop promise settles instead of leaking past unmount.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      runningRef.current = false;
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
      if (sleepRef.current) {
        clearTimeout(sleepRef.current.id);
        sleepRef.current.done();
        sleepRef.current = null;
      }
    };
  }, []);

  // After an auth failure drops back to the unlock card, put focus in the
  // password field.
  useEffect(() => {
    if (!authed && authError) pwInputRef.current?.focus();
  }, [authed, authError]);

  const failures = state?.failures ?? [];
  const catalogSize = state?.catalogSize ?? 0;
  const remaining = state?.remaining ?? null;
  const showProgress = catalogSize > 0 && remaining != null;
  const progressPct = showProgress ? Math.min(100, Math.max(0, ((catalogSize - remaining) / catalogSize) * 100)) : 0;
  const progressDone = showProgress ? catalogSize - remaining : 0;

  const stats: { label: string; value: string }[] = [
    { label: 'Processed', value: String(state?.processed ?? 0) },
    { label: 'Seed sheets saved', value: String(state?.seeded ?? 0) },
    { label: 'Failed', value: String(state?.failed ?? 0) },
    { label: 'Remaining', value: remaining == null ? 'Catalog unknown' : String(remaining) },
  ];

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl px-3 py-5 sm:px-4 sm:py-8">
      {/* One polite live region: loop start, stop, complete, and auth loss
          only. Per-step results stay silent to avoid announcement spam. */}
      <div aria-live="polite" className="sr-only">
        {liveMsg}
      </div>

      <header className="mb-5 sm:mb-6">
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Device Finder</h1>
        <p className="mt-1 max-w-2xl text-[13px] leading-snug text-[hsl(var(--md-on-surface-variant))]">
          Walks the GSMArena catalog and saves each spec sheet into the index. Pairs with the daily seeder, which shares the same cursor.
        </p>
      </header>

      {!authed ? (
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={ENTRANCE_SPRING}
          className="mx-auto w-full min-w-0 max-w-md"
        >
          <div className="min-w-0 rounded-3xl border border-[hsl(var(--md-outline-variant)/0.6)] bg-[hsl(var(--md-surface-container-low))] p-5 sm:p-6">
            <h2 className="text-xl font-extrabold tracking-tight sm:text-2xl">Unlock Device Finder</h2>
            <p className="mt-1 text-[13px] leading-snug text-[hsl(var(--md-on-surface-variant))]">
              The password stays in this page memory only. It is sent with each request and is never stored.
            </p>
            {authError && (
              <p id="device-finder-auth-error" className="mt-4 break-words rounded-xl bg-[hsl(var(--md-error-container))] px-4 py-3 text-[13px] font-semibold leading-snug text-[hsl(var(--md-on-error-container))]">
                {authError}
              </p>
            )}
            <form onSubmit={handleUnlock} className="mt-4 grid gap-4">
              <div className="grid gap-2">
                <Label htmlFor="device-finder-pw">Admin password</Label>
                <div className="flex min-w-0 gap-2">
                  <Input
                    ref={pwInputRef}
                    id="device-finder-pw"
                    type={showPw ? 'text' : 'password'}
                    value={pw}
                    onChange={(e) => {
                      setPw(e.target.value);
                      pwRef.current = e.target.value;
                    }}
                    placeholder="Admin password"
                    autoFocus
                    required
                    autoComplete="current-password"
                    aria-describedby={authError ? 'device-finder-auth-error' : undefined}
                    aria-invalid={authError ? true : undefined}
                    className="min-h-11 min-w-0 flex-1 rounded-xl"
                  />
                  <Button type="button" variant="outline" aria-pressed={showPw} className="min-h-11 shrink-0 rounded-xl px-4" onClick={() => setShowPw((s) => !s)}>
                    {showPw ? 'Hide' : 'Show'}
                  </Button>
                </div>
              </div>
              <Button type="submit" disabled={busy === 'unlock' || !pw} className="min-h-12 rounded-xl text-base font-bold">
                {busy === 'unlock' ? 'Unlocking…' : 'Unlock'}
              </Button>
            </form>
          </div>
        </motion.div>
      ) : state == null ? (
        <p role="status" className="grid place-items-center gap-3 px-2 py-10 text-center text-[13px] leading-snug text-[hsl(var(--md-on-surface-variant))]">
          <Loader2 className="h-5 w-5 animate-spin text-[hsl(var(--md-primary))]" aria-hidden="true" />
          Loading finder state. If nothing appears, lock and unlock again.
        </p>
      ) : (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={ENTRANCE_SPRING} className="min-w-0">
          {banner && (
            <div role="alert" className="mb-4 break-words rounded-xl bg-[hsl(var(--md-error-container))] px-4 py-3 text-[13px] font-semibold leading-snug text-[hsl(var(--md-on-error-container))]">
              {banner}
            </div>
          )}

          <div role="group" className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3" aria-label="Finder counters">
            {stats.map((s) => (
              <div key={s.label} className="min-w-0 rounded-2xl border border-[hsl(var(--md-outline-variant)/0.5)] bg-[hsl(var(--md-surface-container-high))] p-3 sm:p-4">
                <div className="break-words text-2xl font-extrabold tabular-nums leading-none">{s.value}</div>
                <div className="mt-1.5 break-words text-xs leading-tight text-[hsl(var(--md-on-surface-variant))]">{s.label}</div>
              </div>
            ))}
          </div>

          {showProgress && (
            <div className="mt-3 min-w-0">
              <div
                role="progressbar"
                aria-label="Catalog progress"
                aria-valuemin={0}
                aria-valuemax={catalogSize}
                aria-valuenow={progressDone}
                className="h-2.5 w-full min-w-0 overflow-hidden rounded-full bg-[hsl(var(--md-surface-container-highest))]"
              >
                <div className="h-full rounded-full bg-[hsl(var(--md-primary))] transition-[width] duration-300" style={{ width: `${progressPct}%` }} />
              </div>
              <p className="mt-1.5 text-xs tabular-nums leading-snug text-[hsl(var(--md-on-surface-variant))]">
                {progressDone} of {catalogSize} in the catalog pass
              </p>
            </div>
          )}

          <div className="mt-4 flex min-w-0 flex-wrap items-center gap-2">
            <span className={`inline-flex items-center rounded-full px-3 py-1 text-[11px] font-semibold leading-tight ${running ? 'bg-[hsl(var(--md-secondary-container))] text-[hsl(var(--md-on-secondary-container))]' : 'bg-[hsl(var(--md-surface-container-high))] text-[hsl(var(--md-on-surface-variant))]'}`}>
              {running ? 'Running' : 'Stopped'}
            </span>
            {state.cursorDevId && (
              <span className="min-w-0 break-words text-xs leading-snug text-[hsl(var(--md-on-surface-variant))]">
                Cursor: {state.cursorDevId}
              </span>
            )}
            {state.updatedAt && (
              <span className="text-xs tabular-nums leading-snug text-[hsl(var(--md-on-surface-variant))]">
                Updated {new Date(state.updatedAt).toLocaleString()}
              </span>
            )}
          </div>

          <div className="mt-3 flex min-w-0 flex-wrap gap-2">
            <Button type="button" disabled={busy != null || running} className="min-h-11 rounded-xl px-5 font-bold" onClick={handleStart}>
              <Play className="h-4 w-4" aria-hidden="true" />
              {busy === 'start' ? 'Starting…' : 'Start'}
            </Button>
            <Button type="button" variant="outline" disabled={busy != null || !running} className="min-h-11 rounded-xl px-5 font-semibold" onClick={handlePause}>
              <Pause className="h-4 w-4" aria-hidden="true" />
              {busy === 'pause' ? 'Pausing…' : 'Pause'}
            </Button>
            <Button type="button" variant="outline" disabled={busy != null || running} className="min-h-11 rounded-xl px-5 font-semibold" onClick={handleStepOnce}>
              <StepForward className="h-4 w-4" aria-hidden="true" />
              {busy === 'step' ? 'Stepping…' : 'Step once'}
            </Button>
            <Button type="button" variant="ghost" disabled={busy != null || running} className="min-h-11 rounded-xl px-5 font-semibold" onClick={handleRefresh}>
              <RefreshCw className={`h-4 w-4 ${busy === 'refresh' ? 'animate-spin' : ''}`} aria-hidden="true" />
              {busy === 'refresh' ? 'Refreshing…' : 'Refresh state'}
            </Button>
            <Button
              type="button"
              variant={resetArmed ? 'destructive' : 'outline'}
              disabled={busy != null || running}
              aria-describedby={resetArmed ? 'device-finder-reset-hint' : undefined}
              className="min-h-11 min-w-0 whitespace-normal rounded-xl px-5 text-left font-semibold leading-snug"
              onClick={handleResetClick}
            >
              <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
              {busy === 'reset' ? 'Resetting…' : resetArmed ? 'Reset counters? Click again to confirm' : 'Reset counters'}
            </Button>
          </div>
          {resetArmed && (
            <p id="device-finder-reset-hint" className="mt-2 break-words text-[13px] leading-snug text-[hsl(var(--md-on-surface-variant))]">
              Counters go to zero and the failure list clears. The cursor does not move. This arms for 3 seconds, then disarms on its own.
            </p>
          )}

          <p className="mt-3 max-w-2xl break-words text-[13px] leading-snug text-[hsl(var(--md-on-surface-variant))]">
            Each step processes one device in a single request, so keep this page open while the finder runs. The loop is driven from here and stops when the page closes. The cursor is shared with the daily seeder.
          </p>

          <section aria-labelledby="device-finder-failures-heading" className="mt-6 min-w-0 rounded-2xl border border-[hsl(var(--md-outline-variant)/0.5)] bg-[hsl(var(--md-surface-container-low))] p-4 sm:mt-8">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="device-finder-failures-heading" className="text-base font-bold">Failures</h2>
              <span className="rounded-full bg-[hsl(var(--md-surface-container-high))] px-2 py-0.5 text-xs tabular-nums text-[hsl(var(--md-on-surface-variant))]">{failures.length}</span>
            </div>
            {failures.length === 0 ? (
              <p className="mt-2 text-[13px] leading-snug text-[hsl(var(--md-on-surface-variant))]">No failures recorded.</p>
            ) : (
              <ul className="mt-3 grid min-w-0 gap-2">
                {failures.map((f) => (
                  <li key={f.devId} className="flex min-w-0 flex-col gap-2 rounded-xl bg-[hsl(var(--md-surface-container-lowest))] px-3 py-3 sm:flex-row sm:items-center sm:gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="break-words text-sm font-bold leading-snug" title={f.name}>{f.name}</div>
                      <div className="line-clamp-2 break-words text-xs leading-snug text-[hsl(var(--md-on-surface-variant))]" title={f.error}>{f.error}</div>
                    </div>
                    <span className="shrink-0 text-xs tabular-nums text-[hsl(var(--md-on-surface-variant))]">Failed {f.count} {f.count === 1 ? 'time' : 'times'}</span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={retryingDevId != null}
                      className="min-h-11 shrink-0 rounded-xl font-semibold"
                      aria-label={`Retry ${f.name}`}
                      onClick={() => handleRetry(f)}
                    >
                      {retryingDevId === f.devId ? 'Retrying…' : 'Retry'}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="device-finder-log-heading" className="mt-4 min-w-0 rounded-2xl border border-[hsl(var(--md-outline-variant)/0.5)] bg-[hsl(var(--md-surface-container-low))] p-4 sm:mt-6">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="device-finder-log-heading" className="text-base font-bold">Recent steps</h2>
              {log.length > 0 && (
                <span className="rounded-full bg-[hsl(var(--md-surface-container-high))] px-2 py-0.5 text-xs tabular-nums text-[hsl(var(--md-on-surface-variant))]">{log.length}</span>
              )}
            </div>
            {log.length === 0 ? (
              <p className="mt-2 text-[13px] leading-snug text-[hsl(var(--md-on-surface-variant))]">No steps yet. Start the finder to seed the next device in the catalog.</p>
            ) : (
              <ul className="mt-3 grid min-w-0 gap-0 divide-y divide-[hsl(var(--md-outline-variant)/0.4)]">
                {log.map((entry) => (
                  <li key={entry.key} className="flex min-w-0 flex-col gap-1.5 py-2.5 sm:flex-row sm:items-start sm:gap-3">
                    <ResultBadge result={entry.result} />
                    <div className="min-w-0 flex-1">
                      <div className="break-words text-sm font-semibold leading-snug">{entry.name ?? entry.devId ?? 'Unknown device'}</div>
                      {entry.result === 'failed' && entry.error && (
                        <div className="break-words text-xs leading-snug text-[hsl(var(--md-on-surface-variant))]">{entry.error}</div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <nav aria-label="Device Finder links" className="mt-6 flex min-w-0 flex-wrap items-center gap-x-1 gap-y-1 text-sm font-medium text-[hsl(var(--md-on-surface-variant))]">
            <Link to="/specs" className="inline-flex min-h-11 items-center rounded-full px-3 transition-colors hover:text-[hsl(var(--md-on-surface))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--md-primary))]">
              Open specs catalog
            </Link>
            <Link to="/admin/news" className="inline-flex min-h-11 items-center rounded-full px-3 transition-colors hover:text-[hsl(var(--md-on-surface))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--md-primary))]">
              News admin
            </Link>
            <Link to="/admin/skins" className="inline-flex min-h-11 items-center rounded-full px-3 transition-colors hover:text-[hsl(var(--md-on-surface))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--md-primary))]">
              Skins admin
            </Link>
          </nav>
        </motion.div>
      )}
    </div>
  );
}
