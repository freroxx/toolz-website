import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Symbol } from '@/components/ui/Symbol';
import { m as motion } from 'framer-motion';
import { ENTRANCE_SPRING } from '@/lib/motion';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/*
 * Sync admin console for /api/sync-devices.
 *
 * Cookie session like the other admin pages: login exchanges the sync
 * password for an HttpOnly session cookie plus a CSRF token kept in page
 * memory. Password/cron-bearer auth on the same endpoint keeps working
 * for curl and cron callers; this page prefers the cookie.
 */

type LastSync = {
  at?: string;
  processedKeys: number;
  sourceDevices: number;
  keptDevices: number;
  excludedDevices: number;
} | null;

type SeedStats = {
  seeded?: number;
  processed?: number;
  errors?: number;
  stoppedReason?: string;
  cursorNextDevId?: string;
  catalogSize?: number;
  elapsedMs?: number;
} | null;

type SyncState = {
  lastSync: LastSync;
  seedStats: SeedStats;
  cooldownActive: boolean;
  deviceKeys: number;
  specsIndex: { members: number; complete: boolean };
  csrf: string | null;
};

type Banner = { kind: 'error' | 'success'; text: string } | null;

class SyncApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function postSync(
  action: string,
  body: Record<string, unknown>,
  csrf: string | null,
  method: 'POST' | 'GET' = 'POST',
): Promise<Record<string, unknown>> {
  const res = await fetch(`/api/sync-devices?action=${action}`, {
    method,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(csrf ? { 'x-csrf-token': csrf } : {}),
    },
    body: method === 'POST' ? JSON.stringify(body) : undefined,
  });
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    data = {};
  }
  if (!res.ok) {
    const message = typeof data.error === 'string' ? data.error : `Request failed (${res.status})`;
    throw new SyncApiError(res.status, message);
  }
  return data;
}

function fmtNum(n: number | undefined | null): string {
  return typeof n === 'number' && Number.isFinite(n) ? n.toLocaleString() : 'Unknown';
}

function fmtTime(iso: string | undefined | null): string {
  if (!iso) return 'No sync recorded yet';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? 'Unknown' : d.toLocaleString();
}

export default function AdminSync() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [pw, setPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [csrf, setCsrf] = useState<string | null>(null);
  const [state, setState] = useState<SyncState | null>(null);
  const [banner, setBanner] = useState<Banner>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const pwRef = useRef<HTMLInputElement>(null);

  const applyState = useCallback((data: Record<string, unknown>) => {
    setState(data as unknown as SyncState);
    if (typeof data.csrf === 'string' && data.csrf) setCsrf(data.csrf);
  }, []);

  const refreshState = useCallback(async () => {
    const data = await postSync('sync-state', {}, csrf, 'GET');
    applyState(data);
  }, [applyState, csrf]);

  // Initial probe: a valid session cookie restores the console after reload.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await postSync('sync-state', {}, null, 'GET');
        if (cancelled) return;
        setAuthed(true);
        applyState(data);
      } catch {
        if (!cancelled) setAuthed(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // Initial probe only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    setBusy('login');
    setAuthError(null);
    setBanner(null);
    try {
      const data = await postSync('login', { pw }, null);
      if (typeof data.csrf === 'string') setCsrf(data.csrf);
      setAuthed(true);
      setPw('');
      await refreshState();
    } catch (err) {
      const status = err instanceof SyncApiError ? err.status : 0;
      setAuthed(false);
      setAuthError(
        status === 403
          ? 'Too many failed attempts. Wait a few minutes, then try again.'
          : 'Unlock failed. Check the password, then try again.',
      );
      pwRef.current?.focus();
    } finally {
      setBusy(null);
    }
  }

  async function handleLogout() {
    setBusy('logout');
    try {
      await postSync('logout', {}, csrf);
    } catch {
      // Session is cleared client-side either way.
    } finally {
      setCsrf(null);
      setAuthed(false);
      setPw('');
      setBanner(null);
      setBusy(null);
      pwRef.current?.focus();
    }
  }

  async function handleRun(action: 'sync' | 'seed') {
    setBusy(action);
    setBanner(null);
    try {
      const data = await postSync(action, {}, csrf);
      if (action === 'sync') {
        setBanner({
          kind: 'success',
          text: `Device sync finished. Kept ${fmtNum(data.keptDevices as number)} devices, excluded ${fmtNum(data.excludedDevices as number)}, wrote ${fmtNum(data.processedKeys as number)} keys.`,
        });
      } else {
        setBanner({
          kind: 'success',
          text: `Seed batch finished. Seeded ${fmtNum(data.seeded as number)}, skipped ${fmtNum(data.skippedCached as number)}, errors ${fmtNum(data.errors as number)}. Stopped: ${String(data.stoppedReason ?? 'unknown')}.`,
        });
      }
      await refreshState();
    } catch (err) {
      if (err instanceof SyncApiError && (err.status === 401 || err.status === 403)) {
        setAuthed(false);
        setBanner({ kind: 'error', text: 'Session expired. Enter the password again to continue. Your last known stats stay visible below.' });
      } else {
        setBanner({
          kind: 'error',
          text: err instanceof Error ? err.message : 'Request failed. Check the connection, then try again.',
        });
      }
    } finally {
      setBusy(null);
    }
  }

  const lastSync = state?.lastSync ?? null;
  const seedStats = state?.seedStats ?? null;

  const statRows: Array<{ label: string; value: string }> = [
    { label: 'Device dictionary keys', value: fmtNum(state?.deviceKeys) },
    { label: 'Last sync', value: fmtTime(lastSync?.at) },
    {
      label: 'Last sync result',
      value: lastSync
        ? `${fmtNum(lastSync.keptDevices)} kept, ${fmtNum(lastSync.excludedDevices)} excluded, ${fmtNum(lastSync.sourceDevices)} source devices`
        : 'No sync recorded yet',
    },
    {
      label: 'Sync cooldown',
      value: state?.cooldownActive ? 'Active, wait 2 minutes between runs' : 'Idle',
    },
    {
      label: 'Spec index',
      value: state
        ? `${fmtNum(state.specsIndex.members)} sheets indexed, backfill ${state.specsIndex.complete ? 'complete' : 'in progress'}`
        : 'Unknown',
    },
    {
      label: 'Last seed run',
      value: seedStats
        ? `${fmtNum(seedStats.seeded)} seeded, ${fmtNum(seedStats.errors)} errors, stopped (${String(seedStats.stoppedReason ?? 'unknown')})`
        : 'No seed run recorded yet',
    },
  ];

  if (authed === null) {
    return (
      <div className="mx-auto w-full min-w-0 max-w-6xl px-3 py-5 sm:px-4 sm:py-8">
        <p className="text-sm text-[hsl(var(--md-on-surface-variant))]" role="status">
          Checking session…
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl px-3 py-5 sm:px-4 sm:py-8">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={ENTRANCE_SPRING}
      >
        <div className="mb-4 flex flex-wrap items-start gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Sync Admin</h1>
            <p className="mt-0.5 text-[13px] leading-snug text-[hsl(var(--md-on-surface-variant))]">
              Device dictionary sync and spec seeding for the Toolz backend.
            </p>
          </div>
          {authed && (
            <div className="flex w-full flex-wrap gap-2 min-[640px]:ml-auto min-[640px]:w-auto">
              <Button
                variant="outline"
                size="sm"
                className="min-h-11 rounded-xl font-semibold sm:min-h-9"
                onClick={handleLogout}
                disabled={busy !== null}
              >
                <Symbol name="logout" size={16} className="mr-1.5" />
                Log out
              </Button>
            </div>
          )}
        </div>

        {banner && (
          <div
            role="alert"
            className={
              banner.kind === 'error'
                ? 'mb-4 break-words rounded-xl bg-[hsl(var(--md-error-container))] px-4 py-3 text-[13px] font-semibold leading-snug text-[hsl(var(--md-on-error-container))]'
                : 'mb-4 break-words rounded-xl bg-[hsl(var(--md-primary-container))] px-4 py-3 text-[13px] font-semibold leading-snug text-[hsl(var(--md-on-primary-container))]'
            }
          >
            {banner.text}
          </div>
        )}

        {!authed && (
          <motion.form
            onSubmit={handleUnlock}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={ENTRANCE_SPRING}
            className="mx-auto mb-6 w-full max-w-md rounded-[28px] bg-[hsl(var(--md-surface-container))] p-5 sm:p-6"
          >
            <h2 className="text-xl font-extrabold tracking-tight sm:text-2xl">Unlock Sync Admin</h2>
            <p className="mt-1 text-[13px] leading-snug text-[hsl(var(--md-on-surface-variant))]">
              The password is checked server-side and exchanged for an HttpOnly session cookie. It is never stored on this device.
            </p>
            {authError && (
              <div
                role="alert"
                className="mt-3 break-words rounded-xl bg-[hsl(var(--md-error-container))] px-4 py-3 text-[13px] font-semibold leading-snug text-[hsl(var(--md-on-error-container))]"
              >
                {authError}
              </div>
            )}
            <div className="mt-4">
              <Label htmlFor="sync-admin-password">Admin password</Label>
              <div className="mt-1.5 flex gap-2">
                <Input
                  ref={pwRef}
                  id="sync-admin-password"
                  type={showPw ? 'text' : 'password'}
                  value={pw}
                  onChange={(e) => setPw(e.target.value)}
                  autoComplete="current-password"
                  aria-invalid={authError ? true : undefined}
                  aria-describedby={authError ? 'sync-admin-password-error' : undefined}
                  className="min-h-11 flex-1"
                />
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 shrink-0 rounded-xl"
                  aria-pressed={showPw}
                  onClick={() => setShowPw((v) => !v)}
                >
                  {showPw ? 'Hide' : 'Show'}
                </Button>
              </div>
              {authError && (
                <p id="sync-admin-password-error" className="sr-only">
                  {authError}
                </p>
              )}
            </div>
            <Button type="submit" className="mt-4 min-h-11 w-full rounded-full font-bold" disabled={busy !== null}>
              {busy === 'login' ? <Symbol name="progress_activity" size={16} className="mr-2 animate-spin" /> : null}
              Unlock
            </Button>
          </motion.form>
        )}

        <div className={!authed && state ? 'pointer-events-none opacity-60' : undefined}>
          <div className="mb-4 rounded-[28px] bg-[hsl(var(--md-surface-container))] p-4 sm:p-5">
            <h2 className="text-base font-bold">Status</h2>
            <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 min-[640px]:grid-cols-2">
              {statRows.map((row) => (
                <div key={row.label} className="flex min-w-0 items-baseline justify-between gap-3 border-b border-[hsl(var(--md-outline-variant)/0.35)] py-1.5">
                  <dt className="shrink-0 text-[13px] text-[hsl(var(--md-on-surface-variant))]">{row.label}</dt>
                  <dd className="min-w-0 truncate text-right text-[13px] font-semibold tabular-nums" title={row.value}>
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="mb-4 flex flex-wrap gap-2">
            <Button
              onClick={() => handleRun('sync')}
              disabled={!authed || busy !== null}
              className="min-h-11 rounded-full px-5 font-bold"
            >
              {busy === 'sync' ? <Symbol name="progress_activity" size={16} className="mr-2 animate-spin" /> : <Symbol name="refresh" size={16} className="mr-2" />}
              Run device sync
            </Button>
            <Button
              variant="outline"
              onClick={() => handleRun('seed')}
              disabled={!authed || busy !== null}
              className="min-h-11 rounded-full px-5 font-semibold"
            >
              {busy === 'seed' ? <Symbol name="progress_activity" size={16} className="mr-2 animate-spin" /> : <Symbol name="play_arrow" size={16} className="mr-2" />}
              Run seed batch
            </Button>
          </div>
          <p className="mb-4 max-w-2xl text-[13px] leading-snug text-[hsl(var(--md-on-surface-variant))]">
            Device sync rewrites the codename dictionary from the public Android device list, keeping phones and tablets only. A seed batch processes the next catalog devices into the spec index. Both actions respect server cooldowns.
          </p>

          <nav aria-label="Related admin pages" className="flex flex-wrap gap-2">
            <Link to="/admin/device-finder" tabIndex={!authed ? -1 : undefined} className="inline-flex min-h-11 items-center rounded-full bg-[hsl(var(--md-surface-container))] px-4 text-sm font-semibold no-underline">
              Device Finder
            </Link>
            <Link to="/specs" className="inline-flex min-h-11 items-center rounded-full bg-[hsl(var(--md-surface-container))] px-4 text-sm font-semibold no-underline">
              Specs catalog
            </Link>
            <Link to="/admin/news" tabIndex={!authed ? -1 : undefined} className="inline-flex min-h-11 items-center rounded-full bg-[hsl(var(--md-surface-container))] px-4 text-sm font-semibold no-underline">
              News admin
            </Link>
            <Link to="/admin/skins" tabIndex={!authed ? -1 : undefined} className="inline-flex min-h-11 items-center rounded-full bg-[hsl(var(--md-surface-container))] px-4 text-sm font-semibold no-underline">
              Skins admin
            </Link>
          </nav>
        </div>
      </motion.div>
    </div>
  );
}
