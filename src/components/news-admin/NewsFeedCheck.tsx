import { useEffect, useState } from 'react';
import { Symbol } from '@/components/ui/Symbol';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

export interface FeedHealthData {
  indexSize: number;
  payloadCount: number;
  liveCount: number;
  feedVersion: number;
  nextTransitionAt: string | null;
  orphanIds: string[];
  items: { id: string; title: string; status: string; liveOnPublicFeed: boolean; reason: string }[];
}

/**
 * Feed diagnostics: is /news actually serving anything, and if not, why.
 * Uses the authed ?action=feed-health endpoint (same rules as the public feed).
 */
export function NewsFeedCheck({
  onCheck,
  onRepair,
  autoRun = true,
}: {
  onCheck: () => Promise<FeedHealthData>;
  onRepair: () => Promise<{ removed: number }>;
  autoRun?: boolean;
}) {
  const [data, setData] = useState<FeedHealthData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [repairing, setRepairing] = useState(false);
  const [repaired, setRepaired] = useState<number | null>(null);

  const runCheck = async () => {
    setChecking(true);
    setErr(null);
    // A fresh check supersedes the last repair note; keeping it would claim
    // removals long after the counts next to it have moved on.
    setRepaired(null);
    try {
      setData(await onCheck());
    } catch (e) {
      setErr(`${e instanceof Error ? e.message : 'Feed check failed'}. Try Re-check again.`);
    } finally {
      setChecking(false);
    }
  };

  // Auto-run once on mount so deletes/edits are visible without manual clicks.
  useEffect(() => {
    if (autoRun) runCheck().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRun]);

  return (
    <Card className="min-w-0 rounded-2xl border-[hsl(var(--md-outline-variant)/0.5)] bg-[hsl(var(--md-surface-container-low))]">
      <CardHeader className="flex flex-row flex-wrap items-center gap-3 p-4 pb-3 sm:p-5 sm:pb-3">
        <div className="min-w-0 basis-full">
          <CardTitle className="text-base font-extrabold">Feed check: will /news show anything?</CardTitle>
          <p className="mt-1 text-xs leading-snug text-[hsl(var(--md-on-surface-variant))]">Same status and time rules as the public feed. Version targeting is per-device.</p>
        </div>
        <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          className="min-h-11 rounded-xl sm:min-h-9"
          disabled={checking}
          onClick={runCheck}
        >
          {checking ? 'Checking…' : data ? 'Re-check' : 'Run feed check'}
        </Button>
        <Button size="sm" variant="ghost" className="min-h-11 rounded-xl sm:min-h-9" onClick={() => window.open('/api/news?all=1', '_blank')}>
          Public JSON (all)
        </Button>
        {(data?.orphanIds?.length ?? 0) > 0 && (
          <Button
            size="sm"
            variant="destructive"
            className="min-h-11 rounded-xl sm:min-h-9"
            disabled={repairing}
            onClick={async () => {
              setRepairing(true);
              setErr(null);
              try {
                const r = await onRepair();
                setRepaired(r.removed);
                setData(await onCheck());
              } catch (e) {
                setErr(`${e instanceof Error ? e.message : 'Repair failed'}. Try the repair again.`);
              } finally {
                setRepairing(false);
              }
            }}
          >
            {repairing ? 'Repairing…' : `Repair index (${data?.orphanIds?.length ?? 0})`}
          </Button>
        )}
        </div>
      </CardHeader>
      {(err || data || checking) && (
        <CardContent className="grid gap-2 px-4 pb-4 text-[13px] sm:px-5 sm:pb-5">
          {checking && !data && (
            <p role="status" className="flex items-center gap-2 text-[hsl(var(--md-on-surface-variant))]">
              <Symbol name="progress_activity" size={16} className="shrink-0 animate-spin" />
              Checking the feed rules against every item. Results appear here when the check finishes.
            </p>
          )}
          {err && <div role="alert" className="break-words rounded-xl border border-transparent bg-[hsl(var(--md-error-container))] px-4 py-3 font-semibold leading-snug text-[hsl(var(--md-on-error-container))]">{err}</div>}
          {repaired !== null && !err && (
            <p role="status" className="rounded-xl bg-[hsl(var(--md-secondary-container))] px-4 py-3 font-semibold leading-snug text-[hsl(var(--md-on-secondary-container))]">Removed {repaired} orphan index {repaired === 1 ? 'entry' : 'entries'}.</p>
          )}
          {data && (
            <>
              <div className="flex flex-wrap gap-2">
                <Badge variant="outline" className="rounded-full tabular-nums">Index: {data.indexSize}</Badge>
                <Badge variant="outline" className="rounded-full tabular-nums">Payloads: {data.payloadCount}</Badge>
                <Badge variant="outline" className="rounded-full tabular-nums" title="Feed generation: devices sync when this changes">Generation: {data.feedVersion}</Badge>
                {data.nextTransitionAt && (
                  <Badge variant="outline" className="rounded-full tabular-nums" title={`Next scheduled change: ${data.nextTransitionAt}`}>
                    Next: {data.nextTransitionAt.slice(0, 16).replace('T', ' ')}
                  </Badge>
                )}
                <Badge className={`rounded-full border-transparent tabular-nums ${data.liveCount > 0 ? 'bg-[hsl(var(--md-secondary-container))] text-[hsl(var(--md-on-secondary-container))]' : 'bg-[hsl(var(--md-tertiary-container))] text-[hsl(var(--md-on-tertiary-container))]'}`}>
                  Live on /news: {data.liveCount}
                </Badge>
                {data.orphanIds?.length > 0 && (
                  <Badge variant="destructive" className="rounded-full tabular-nums">Orphans: {data.orphanIds.length}</Badge>
                )}
              </div>
              {data.liveCount === 0 && (
                <p className="text-[hsl(var(--md-on-surface-variant))]">
                  Nothing would render on /news right now. Publish an item with an open time window,
                  or check the per-item reasons below (draft / scheduled / expired / orphan).
                </p>
              )}
              {data.orphanIds?.length > 0 && (
                <p className="break-all font-mono text-xs text-[hsl(var(--md-on-surface-variant))]">Orphan index ids (no payload): {data.orphanIds.join(', ')}</p>
              )}
              <div className="grid max-h-64 min-w-0 gap-1 overflow-y-auto overscroll-contain pr-1 [scrollbar-gutter:stable]">
                {(data.items ?? []).map((it) => (
                  <div key={it.id} className="flex flex-wrap items-center gap-2 border-b border-[hsl(var(--md-outline-variant)/0.6)] py-1.5 last:border-0">
                    <span className="min-w-0 flex-1 truncate font-medium">{it.title}</span>
                    {it.liveOnPublicFeed ? (
                      <Badge className="rounded-full border-transparent bg-[hsl(var(--md-secondary-container))] text-[hsl(var(--md-on-secondary-container))]">Live</Badge>
                    ) : (
                      <Badge variant="outline" className="rounded-full" title={it.reason}>{it.reason}</Badge>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </CardContent>
      )}
    </Card>
  );
}
