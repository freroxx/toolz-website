import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Pause, Play, RefreshCw, RotateCcw, StepForward } from 'lucide-react';
import { m as motion } from 'framer-motion';
import { ENTRANCE_SPRING } from '@/lib/motion';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScraperKeysPanel } from '@/components/admin/ScraperKeysPanel';

/*
 * Device Finder admin console.
 *
 * Restores the retired device bot console as a client-driven loop: every
 * request goes to POST /api/sync-devices?action=<name> with the password in
 * the JSON body. The password lives in React state (and a ref mirror for
 * the loop) only. It is never written to storage, never put in a URL, and
 * never rendered anywhere except the password input itself.
 *
 * Reliability rules owned here:
 * - Counters and the failures list only ever come from server payloads.
 *   The failures list is replaced only by a bot-state payload that carries
 *   a failures array; a failed refresh keeps the last known list.
 * - Transient loop errors (network, 429, 5xx) back off 1s, 2s, then 4s.
 *   After 3 in a row the loop stops and offers Retry loop instead of
 *   dying silently or spinning.
 * - The loop parks while the tab is hidden and resumes on return.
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

/** 'error' marks a local transient note (no device was processed). */
type LogResult = StepResult | 'error';

type LogEntry = {
  key: number;
  devId: string | null;
  name: string | null;
  result: LogResult;
  error: string | null;
  stepNo: number | null;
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

const RESULT_LABEL: Record<LogResult, string> = {
  seeded: 'Seeded',
  'skipped-cached': 'Already saved',
  'skipped-locked': 'Locked',
  failed: 'Failed',
  paused: 'Paused',
  complete: 'Complete',
  error: 'Interrupted',
};

const STEP_DELAY_MS = 400;
const LOG_CAP = 40;
const MAX_CONSECUTIVE_ERRORS = 3;

function backoffMs(consecutive: number): number {
  return Math.min(1000 * 2 ** (consecutive - 1), 4000);
}

export default function DeviceFinder() {
  const [pw, setPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [state, setState] = useState<BotState | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [loopFailed, setLoopFailed] = useState<string | null>(null);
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
  const consecutiveErrorsRef = useRef(0);
  const busyRef = useRef<string | null>(null);
  const retryingRef = useRef<string | null>(null);
  const failuresRef = useRef<Failure[]>([]);
  const mountedRef = useRef(true);
  const logKeyRef = useRef(0);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sleepRef = useRef<{ id: ReturnType<typeof setTimeout>; done: () => void } | null>(null);
  const hiddenWaitRef = useRef<{ done: () => void } | null>(null);

  // Synchronous busy mirror: state updates are async, so a second click in
  // the same tick would otherwise slip past a `busy` guard and double-fire.
  // Every handler guard below reads busyRef, not the async state.
  function markBusy(v: string | null) {
    busyRef.current = v;
    setBusy(v);
  }

  function markRetrying(v: string | null) {
    retryingRef.current = v;
    setRetryingDevId(v);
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

  function wakeSleep() {
    const pending = sleepRef.current;
    if (pending) {
      sleepRef.current = null;
      clearTimeout(pending.id);
      pending.done();
    }
  }

  function wakeHiddenWait() {
    const pending = hiddenWaitRef.current;
    if (pending) {
      hiddenWaitRef.current = null;
      pending.done();
    }
  }

  /** Park the loop while the tab is hidden. Resolves on visible or wake. */
  async function waitUntilVisible(): Promise<void> {
    if (!document.hidden) return;
    await new Promise<void>((resolve) => {
      hiddenWaitRef.current = { done: resolve };
    });
  }

  function appendLog(entry: Omit<LogEntry, 'key'>) {
    logKeyRef.current += 1;
    const key = logKeyRef.current;
    setLog((prev) => [{ ...entry, key }, ...prev].slice(0, LOG_CAP));
  }

  /*
   * Replace state from a server payload. The failures list moves only when
   * the payload actually carries a failures array; a malformed payload
   * keeps the last known list instead of blanking it.
   */
  function applyState(next: BotState) {
    const hasFailures = Array.isArray(next.failures);
    const failures = hasFailures ? next.failures : failuresRef.current;
    failuresRef.current = failures;
    if (hasFailures) setFailuresStale(false);
    setState({ ...next, failures });
  }

  /** Step counters come from the step payload verbatim. Failures stay put. */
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

  function disarmReset() {
    setResetArmed(false);
    if (resetTimerRef.current) {
      clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
  }

  /*
   * Auth failed mid-session: stop the loop and show the unlock card, but
   * keep the last server state rendered behind it. Nothing is cleared, so
   * a re-unlock refetches authoritative state over the same numbers.
   */
  function handleAuthFailure(err: unknown) {
    runningRef.current = false;
    consecutiveErrorsRef.current = 0;
    wakeSleep();
    wakeHiddenWait();
    disarmReset();
    setAuthed(false);
    setLoopFailed(null);
    setBanner(null);
    setAuthError(authText(err));
    setLiveMsg('Finder locked. Enter the password again to continue.');
  }

  /*
   * A bot-state fetch. Success replaces state (and clears the stale hint
   * when the payload carries failures). Failure marks the failures list
   * stale and rethrows so the caller can route auth vs transient handling.
   * The last known failures list is never touched here.
   */
  async function fetchState(): Promise<BotState> {
    try {
      const next = await postBot<BotState>('bot-state', pwRef.current);
      if (mountedRef.current) applyState(next);
      return next;
    } catch (e) {
      if (mountedRef.current && !(e instanceof ApiError && isAuthStatus(e.status))) {
        setFailuresStale(true);
      }
      throw e;
    }
  }

  /*
   * One loop error. Auth stops at once. A pause clicked during the flight
   * wins silently. Transient errors back off and continue, leaving a note
   * in the log. The 3rd consecutive error stops the loop with a banner
   * and a Retry loop button. Returns true when the loop should continue.
   */
  async function handleLoopError(err: unknown, action: string): Promise<boolean> {
    if (!mountedRef.current) return false;
    if (err instanceof ApiError && isAuthStatus(err.status)) {
      handleAuthFailure(err);
      return false;
    }
    if (!runningRef.current) return false;
    const status = err instanceof ApiError ? err.status : 0;
    if (!isTransientStatus(status)) {
      runningRef.current = false;
      setLoopFailed(failureText(err, action));
      setLiveMsg('Finder stopped. Use Retry loop to continue.');
      return false;
    }
    consecutiveErrorsRef.current += 1;
    const count = consecutiveErrorsRef.current;
    if (count >= MAX_CONSECUTIVE_ERRORS) {
      runningRef.current = false;
      setLoopFailed(failureText(err, action));
      setLiveMsg('Finder stopped after repeated errors. Use Retry loop to continue.');
      return false;
    }
    appendLog({
      devId: null,
      name: null,
      result: 'error',
      error: failureText(err, action),
      stepNo: null,
    });
    await sleep(backoffMs(count));
    return runningRef.current && mountedRef.current;
  }

  /*
   * Client-driven step loop. One request in flight at a time: step, refresh
   * state (failures list comes from bot-state), wait 400ms, repeat while the
   * server still says running. Parks while the tab is hidden. Stops on
   * pause, complete, auth failure, repeated errors, or unmount. Never
   * announces per step.
   */
  async function runLoop() {
    if (loopActiveRef.current || !mountedRef.current) return;
    loopActiveRef.current = true;
    setLooping(true);
    try {
      while (runningRef.current && mountedRef.current) {
        if (document.hidden) {
          await waitUntilVisible();
          continue;
        }
        let step: StepResponse;
        try {
          step = await postBot<StepResponse>('bot-step', pwRef.current);
        } catch (e) {
          if (await handleLoopError(e, 'Step failed')) continue;
          break;
        }
        if (!mountedRef.current) break;
        mergeStepCounters(step);

        if (step.result === 'paused') {
          runningRef.current = false;
          setLiveMsg('Finder paused.');
          break;
        }
        if (step.result === 'complete') {
          runningRef.current = false;
          setLiveMsg('Finder finished the catalog pass.');
          break;
        }
        appendLog({
          devId: step.devId ?? null,
          name: step.name ?? null,
          result: step.result,
          error: step.error ?? null,
          stepNo: typeof step.processed === 'number' ? step.processed : null,
        });

        try {
          const fresh = await fetchState();
          if (!mountedRef.current) break;
          if (fresh.status !== 'running') {
            // Server stopped externally. A local pause landing during the
            // fetch already cleared runningRef, so only announce here.
            if (runningRef.current) {
              runningRef.current = false;
              setLiveMsg('Finder paused.');
            }
            break;
          }
          // A full step plus state refresh succeeded, so the consecutive
          // error streak is over.
          consecutiveErrorsRef.current = 0;
          // Still running server-side: keep the local flag as the user left
          // it, so a pause clicked during this fetch wins and the loop exits
          // at the check below instead of being re-armed.
        } catch (e) {
          if (await handleLoopError(e, 'State refresh failed')) continue;
          break;
        }

        if (!runningRef.current) break;
        await sleep(STEP_DELAY_MS);
      }
    } finally {
      loopActiveRef.current = false;
      if (mountedRef.current) setLooping(false);
    }
  }

  function startLoop() {
    consecutiveErrorsRef.current = 0;
    setLoopFailed(null);
    runningRef.current = true;
    void runLoop();
  }

  /** Manual restart after the loop stopped on repeated errors. */
  function handleRetryLoop() {
    if (busyRef.current || retryingRef.current || !pwRef.current) return;
    setBanner(null);
    setLiveMsg('Finder started.');
    startLoop();
  }

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    if (busyRef.current === 'unlock' || !pw) return;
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
      consecutiveErrorsRef.current = 0;
      setLoopFailed(null);
      if (next.status === 'running') {
        setLiveMsg('Finder started.');
        startLoop();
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
    if (busyRef.current || running || loopActiveRef.current) return;
    markBusy('start');
    setBanner(null);
    setLoopFailed(null);
    try {
      const next = await postBot<BotState>('bot-start', pwRef.current);
      if (!mountedRef.current) return;
      applyState(next);
      if (next.status === 'running') {
        setLiveMsg('Finder started.');
        startLoop();
      } else {
        setBanner('Start failed. The server is not running. Use Refresh state to check again.');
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
    if (busyRef.current || !running) return;
    markBusy('pause');
    setBanner(null);
    // Stop the local loop first so it exits after the in-flight step.
    runningRef.current = false;
    wakeSleep();
    wakeHiddenWait();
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
    if (busyRef.current || running || loopActiveRef.current) return;
    markBusy('step');
    setBanner(null);
    try {
      const step = await postBot<StepResponse>('bot-step', pwRef.current);
      if (!mountedRef.current) return;
      mergeStepCounters(step);
      if (step.result === 'paused') {
        setLiveMsg('Finder paused.');
      } else if (step.result === 'complete') {
        setLiveMsg('Finder finished the catalog pass.');
      } else {
        appendLog({
          devId: step.devId ?? null,
          name: step.name ?? null,
          result: step.result,
          error: step.error ?? null,
          stepNo: typeof step.processed === 'number' ? step.processed : null,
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
    if (busyRef.current || loopActiveRef.current) return;
    markBusy('refresh');
    setBanner(null);
    try {
      const fresh = await fetchState();
      if (!mountedRef.current) return;
      runningRef.current = fresh.status === 'running';
      // Server says running but no loop is driving it (for example after
      // the loop stopped on errors). Restart instead of setting a flag
      // nothing reads.
      if (fresh.status === 'running') {
        setLiveMsg('Finder started.');
        startLoop();
      }
    } catch (err) {
      if (!mountedRef.current) return;
      if (err instanceof ApiError && isAuthStatus(err.status)) handleAuthFailure(err);
      else setBanner(failureText(err, 'State refresh failed'));
    } finally {
      if (mountedRef.current) markBusy(null);
    }
  }

  function handleResetClick() {
    if (busyRef.current || running || loopActiveRef.current) return;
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
      consecutiveErrorsRef.current = 0;
      try {
        const next = await postBot<BotState>('bot-reset', pwRef.current);
        if (!mountedRef.current) return;
        applyState(next);
        setLoopFailed(null);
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
    if (busyRef.current || retryingRef.current || running || loopActiveRef.current) return;
    markRetrying(failure.devId);
    setBanner(null);
    try {
      const resp = await postBot<RetryResponse>('bot-retry', pwRef.current, { devId: failure.devId });
      if (!mountedRef.current) return;
      // Counts from the retry payload, then a bot-state refetch replaces
      // counters and the failures list with the authoritative server view.
      setState((prev) => (prev ? { ...prev, seeded: resp.seeded, failed: resp.failed } : prev));
      appendLog({
        devId: resp.devId,
        name: resp.name ?? failure.name,
        result: resp.result,
        error: resp.error ?? null,
        stepNo: null,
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
  // sleep or hidden park so the loop promise settles past unmount.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      runningRef.current = false;
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
      const pendingSleep = sleepRef.current;
      if (pendingSleep) {
        sleepRef.current = null;
        clearTimeout(pendingSleep.id);
        pendingSleep.done();
      }
      const pendingHidden = hiddenWaitRef.current;
      if (pendingHidden) {
        hiddenWaitRef.current = null;
        pendingHidden.done();
      }
    };
  }, []);

  // Returning to the tab releases a parked loop. The loop itself parks at
  // the top of its next iteration while document.hidden is true.
  useEffect(() => {
    const onVisibilityChange = () => {
      if (!document.hidden) {
        const pending = hiddenWaitRef.current;
        if (pending) {
          hiddenWaitRef.current = null;
          pending.done();
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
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
    { label: 'Seeded', value: String(state?.seeded ?? 0) },
    { label: 'Failed', value: String(state?.failed ?? 0) },
    { label: 'Remaining', value: remaining == null ? 'Catalog unknown' : String(remaining) },
    { label: 'Status', value: running ? 'Running' : 'Stopped' },
  ];

  const consoleLocked = !authed;

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl px-3 py-5 sm:px-4 sm:py-8">
      {/* One polite live region: start, pause, complete, auth loss, and
          repeated loop errors only. Per-step results stay silent. */}
      <div aria-live="polite" className="sr-only">
        {liveMsg}
      </div>

      <header className="mb-5 sm:mb-6">
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Device Finder</h1>
        <p className="mt-1 max-w-2xl text-[13px] leading-snug text-[hsl(var(--md-on-surface-variant))]">
          Walks the GSMArena catalog and saves each spec sheet into the index. Pairs with the daily seeder, which shares the same cursor.
        </p>
      </header>

      {!authed && (
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={ENTRANCE_SPRING}
          className="mx-auto mb-5 w-full min-w-0 max-w-md"
        >
          <div className="min-w-0 rounded-2xl border border-[hsl(var(--md-outline-variant)/0.6)] bg-[hsl(var(--md-surface-container-low))] p-5 sm:p-6">
            <h2 className="text-xl font-extrabold tracking-tight sm:text-2xl">Unlock Device Finder</h2>
            <p id="device-finder-pw-hint" className="mt-1 text-[13px] leading-snug text-[hsl(var(--md-on-surface-variant))]">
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
                    aria-describedby={authError ? 'device-finder-auth-error device-finder-pw-hint' : 'device-finder-pw-hint'}
                    aria-invalid={authError ? true : undefined}
                    className="min-h-11 min-w-0 flex-1 rounded-xl"
                  />
                  <Button type="button" variant="outline" aria-pressed={showPw} aria-label={showPw ? 'Hide password' : 'Show password'} className="min-h-11 shrink-0 rounded-xl px-4" onClick={() => setShowPw((s) => !s)}>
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
      )}

      {authed && state == null ? (
        <p role="status" className="grid place-items-center gap-3 px-2 py-10 text-center text-[13px] leading-snug text-[hsl(var(--md-on-surface-variant))]">
          <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none text-[hsl(var(--md-primary))]" aria-hidden="true" />
          Loading finder state. If nothing appears, lock and unlock again.
        </p>
      ) : state != null ? (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={ENTRANCE_SPRING} className="min-w-0">
          {/* Last known console stays visible behind the unlock card after
              auth loss. Locked means dimmed, non-interactive, and out of
              the tab order until a successful unlock refetches state. */}
          <div className={consoleLocked ? 'pointer-events-none opacity-50' : undefined} aria-disabled={consoleLocked || undefined}>
            {banner && (
              <div role="alert" className="mb-4 break-words rounded-xl bg-[hsl(var(--md-error-container))] px-4 py-3 text-[13px] font-semibold leading-snug text-[hsl(var(--md-on-error-container))]">
                {banner}
              </div>
            )}
            {loopFailed && (
              <div role="alert" className="mb-4 flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-[hsl(var(--md-error-container))] px-4 py-3">
                <p className="min-w-0 flex-1 break-words text-[13px] font-semibold leading-snug text-[hsl(var(--md-on-error-container))]">{loopFailed}</p>
                <Button
                  type="button"
                  variant="outline"
                  disabled={consoleLocked || busy != null || retryingDevId != null}
                  className="min-h-11 shrink-0 rounded-xl font-semibold"
                  onClick={handleRetryLoop}
                >
                  Retry loop
                </Button>
              </div>
            )}

            <dl className="flex min-w-0 flex-wrap gap-x-6 gap-y-2 border-y border-[hsl(var(--md-outline-variant)/0.5)] py-3" aria-label="Finder counters">
              {stats.map((s) => (
                <div key={s.label} className="flex min-w-0 items-baseline gap-1.5">
                  <dt className="text-xs leading-tight text-[hsl(var(--md-on-surface-variant))]">{s.label}</dt>
                  <dd className="text-base font-bold tabular-nums leading-tight">{s.value}</dd>
                </div>
              ))}
            </dl>

            {(state.cursorDevId || state.updatedAt) && (
              <p className="mt-2 flex min-w-0 flex-wrap gap-x-4 gap-y-1 text-xs leading-snug text-[hsl(var(--md-on-surface-variant))]">
                {state.cursorDevId && <span className="min-w-0 break-all">Cursor {state.cursorDevId}</span>}
                {state.updatedAt && <span className="tabular-nums">Updated {new Date(state.updatedAt).toLocaleString()}</span>}
              </p>
            )}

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
                  <div
                    className="h-full w-full origin-left rounded-full bg-[hsl(var(--md-primary))] transition-transform duration-300 motion-reduce:transition-none"
                    style={{ transform: `scaleX(${progressPct / 100})` }}
                  />
                </div>
                <p className="mt-1.5 text-xs tabular-nums leading-snug text-[hsl(var(--md-on-surface-variant))]">
                  {progressDone} of {catalogSize} in the catalog pass
                </p>
              </div>
            )}

            <div className="mt-4 flex min-w-0 flex-wrap gap-2">
              <Button type="button" disabled={consoleLocked || busy != null || running || looping} className="min-h-11 rounded-xl px-5 font-bold" onClick={handleStart}>
                <Play className="h-4 w-4" aria-hidden="true" />
                {busy === 'start' ? 'Starting…' : 'Start'}
              </Button>
              <Button type="button" variant="outline" disabled={consoleLocked || busy != null || !running} className="min-h-11 rounded-xl px-5 font-semibold" onClick={handlePause}>
                <Pause className="h-4 w-4" aria-hidden="true" />
                {busy === 'pause' ? 'Pausing…' : 'Pause'}
              </Button>
              <Button type="button" variant="outline" disabled={consoleLocked || busy != null || running || looping} className="min-h-11 rounded-xl px-5 font-semibold" onClick={handleStepOnce}>
                <StepForward className="h-4 w-4" aria-hidden="true" />
                {busy === 'step' ? 'Stepping…' : 'Step once'}
              </Button>
              <Button type="button" variant="ghost" disabled={consoleLocked || busy != null || looping} className="min-h-11 rounded-xl px-5 font-semibold" onClick={handleRefresh}>
                <RefreshCw className={`h-4 w-4 ${busy === 'refresh' ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden="true" />
                {busy === 'refresh' ? 'Refreshing…' : 'Refresh state'}
              </Button>
              <Button
                type="button"
                variant={resetArmed ? 'destructive' : 'outline'}
                disabled={consoleLocked || busy != null || running || looping}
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

            <ScraperKeysPanel pw={pw} onAuthFailure={handleAuthFailure} locked={consoleLocked} />

            <div className="mt-5 grid min-w-0 items-start gap-4 lg:grid-cols-2">
              <section aria-labelledby="device-finder-failures-heading" className="min-w-0 rounded-2xl border border-[hsl(var(--md-outline-variant)/0.5)] bg-[hsl(var(--md-surface-container-low))] p-4">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <h2 id="device-finder-failures-heading" className="text-base font-bold">Failures</h2>
                  <span className="text-xs tabular-nums text-[hsl(var(--md-on-surface-variant))]">{failures.length}</span>
                </div>
                {failuresStale && (
                  <p className="mt-1 break-words text-xs leading-snug text-[hsl(var(--md-on-surface-variant))]">
                    Failure list could not be refreshed. Showing the last list from the server.
                  </p>
                )}
                {failures.length === 0 ? (
                  <p className="mt-2 text-[13px] leading-snug text-[hsl(var(--md-on-surface-variant))]">No failures recorded.</p>
                ) : (
                  <ul className="mt-2 grid max-h-[22rem] min-w-0 gap-0 overflow-y-auto pr-1">
                    {failures.map((f) => (
                      <li key={f.devId} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-[hsl(var(--md-outline-variant)/0.4)] py-2.5 last:border-b-0">
                        <div className="min-w-0 flex-1 basis-40">
                          <div className="break-words text-sm font-bold leading-snug" title={f.name}>{f.name}</div>
                          <div className="line-clamp-2 break-words text-xs leading-snug text-[hsl(var(--md-on-surface-variant))]" title={f.error}>{f.error}</div>
                        </div>
                        <span className="shrink-0 text-xs tabular-nums text-[hsl(var(--md-on-surface-variant))]">Failed {f.count} {f.count === 1 ? 'time' : 'times'}</span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={consoleLocked || busy != null || running || looping || retryingDevId != null}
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

              <section aria-labelledby="device-finder-log-heading" className="min-w-0 rounded-2xl border border-[hsl(var(--md-outline-variant)/0.5)] bg-[hsl(var(--md-surface-container-low))] p-4">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <h2 id="device-finder-log-heading" className="text-base font-bold">Recent steps</h2>
                  {log.length > 0 && (
                    <span className="text-xs tabular-nums text-[hsl(var(--md-on-surface-variant))]">{log.length}</span>
                  )}
                </div>
                {log.length === 0 ? (
                  <p className="mt-2 text-[13px] leading-snug text-[hsl(var(--md-on-surface-variant))]">No steps yet.</p>
                ) : (
                  <ul className="mt-2 grid max-h-[22rem] min-w-0 gap-0 overflow-y-auto pr-1">
                    {log.map((entry) => (
                      <li key={entry.key} className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 border-b border-[hsl(var(--md-outline-variant)/0.4)] py-2 last:border-b-0">
                        {entry.stepNo != null && (
                          <span className="shrink-0 text-xs tabular-nums leading-snug text-[hsl(var(--md-on-surface-variant))]">#{entry.stepNo}</span>
                        )}
                        <span className="min-w-0 flex-1 break-words text-sm font-semibold leading-snug" title={entry.name ?? entry.devId ?? undefined}>
                          {entry.name ?? entry.devId ?? (entry.result === 'error' ? 'Finder loop' : 'Unknown device')}
                        </span>
                        <span className={`shrink-0 text-xs font-semibold leading-snug ${(entry.result === 'failed' || entry.result === 'error') ? 'text-[hsl(var(--md-error))]' : 'text-[hsl(var(--md-on-surface-variant))]'}`}>
                          {RESULT_LABEL[entry.result]}
                        </span>
                        {(entry.result === 'failed' || entry.result === 'error') && entry.error && (
                          <span className="min-w-0 basis-full break-words text-xs leading-snug text-[hsl(var(--md-on-surface-variant))]">{entry.error}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            <nav aria-label="Device Finder links" className="mt-5 flex min-w-0 flex-wrap items-center gap-x-1 gap-y-1 text-sm font-medium text-[hsl(var(--md-on-surface-variant))]">
              <Link to="/specs" tabIndex={consoleLocked ? -1 : undefined} className="inline-flex min-h-11 items-center rounded-full px-3 transition-colors hover:text-[hsl(var(--md-on-surface))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--md-primary))]">
                Open specs catalog
              </Link>
              <Link to="/admin/news" tabIndex={consoleLocked ? -1 : undefined} className="inline-flex min-h-11 items-center rounded-full px-3 transition-colors hover:text-[hsl(var(--md-on-surface))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--md-primary))]">
                News admin
              </Link>
              <Link to="/admin/skins" tabIndex={consoleLocked ? -1 : undefined} className="inline-flex min-h-11 items-center rounded-full px-3 transition-colors hover:text-[hsl(var(--md-on-surface))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--md-primary))]">
                Skins admin
              </Link>
            </nav>
          </div>
        </motion.div>
      ) : null}
    </div>
  );
}
