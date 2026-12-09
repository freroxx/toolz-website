import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import type { NewsItem } from '@/lib/news-schema';
import { describeTargeting, versionEligible } from '@/lib/news-schema';
import { describeWhen, getVisibilityVerdict } from '@/lib/newsVerdict';
import { appManifest } from '@/lib/tools-catalog';

/**
 * Testing tools: dry-run "would version X see this?" without touching prod.
 * Local rules first (instant), server `simulate` on demand (authoritative).
 */
export function NewsTestLab({
  items,
  onSimulate,
}: {
  items: NewsItem[];
  onSimulate: (item: unknown, appVersion: string) => Promise<{ live?: boolean; verdict?: string; reasons?: string[] }>;
}) {
  const [itemId, setItemId] = useState('');
  const [version, setVersion] = useState(appManifest.app.versionName);
  const [serverResult, setServerResult] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  // If the selected item is deleted (or a refresh drops it), reset the
  // select instead of leaving its value pointing at a missing option.
  useEffect(() => {
    if (itemId && !items.some((n) => n.id === itemId)) {
      setItemId('');
      setServerResult(null);
    }
  }, [items, itemId]);

  const item = useMemo(() => items.find((n) => n.id === itemId) ?? null, [items, itemId]);
  const local = useMemo(() => {
    if (!item) return null;
    const v = version.trim() || '0.0.0';
    const verdict = getVisibilityVerdict(item);
    const eligible = versionEligible(item, v);
    const timeline: { label: string; at: string }[] = [];
    if (item.publishAt && Date.parse(item.publishAt) > Date.now()) timeline.push({ label: 'goes live', at: item.publishAt });
    if (item.expiresAt) timeline.push({ label: item.disappearing ? 'auto-deleted' : 'expires', at: item.expiresAt });
    timeline.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    return { verdict, eligible, live: verdict.live && eligible, timeline };
  }, [item, version]);

  return (
    <Card className="min-w-0 rounded-2xl border-[hsl(var(--md-outline-variant)/0.5)] bg-[hsl(var(--md-surface-container-low))]">
      <CardHeader className="p-4 pb-3 sm:p-5 sm:pb-3">
        <CardTitle className="text-base font-extrabold">Test lab: dry run, no writes</CardTitle>
        <p className="mt-1 text-xs leading-snug text-[hsl(var(--md-on-surface-variant))]">Pick an item and app version. Local rules answer instantly; the server check is authoritative.</p>
      </CardHeader>
      <CardContent className="grid gap-3 px-4 pb-4 text-[13px] sm:px-5 sm:pb-5">
        {/* Two columns only while this card spans the page width; in the
            narrow desktop rail the controls stack so titles stay readable. */}
        <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-1">
          <div className="grid min-w-0 gap-2">
            <Label htmlFor="testlab-item">Item</Label>
            <select
              id="testlab-item"
              value={itemId}
              onChange={(e) => { setItemId(e.target.value); setServerResult(null); }}
              className="h-10 min-h-11 min-w-0 rounded-xl border border-[hsl(var(--md-outline-variant)/0.6)] bg-[hsl(var(--md-surface-container-low))] px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--md-primary))] sm:min-h-10"
            >
              <option value="">Select an item…</option>
              {items.map((n) => (
                <option key={n.id} value={n.id}>{n.title.slice(0, 60)} · {n.status}</option>
              ))}
            </select>
          </div>
          <div className="grid min-w-0 gap-2">
            <Label htmlFor="testlab-version">App version</Label>
            <Input id="testlab-version" value={version} onChange={(e) => { setVersion(e.target.value); setServerResult(null); }} placeholder={appManifest.app.versionName} className="min-h-11 min-w-0 rounded-xl sm:min-h-10" />
          </div>
        </div>
        {!item && <p className="text-[hsl(var(--md-on-surface-variant))]">No item selected yet. Choose an item above to see whether that version would see it, then confirm with the server if you need the authoritative answer.</p>}
        {item && local && (
          <>
            <div className="flex flex-wrap gap-2">
              <Badge variant="outline" className="max-w-full rounded-full [overflow-wrap:anywhere]">{describeTargeting(item)}</Badge>
              <Badge className={`rounded-full border-transparent ${local.live ? 'bg-[hsl(var(--md-secondary-container))] text-[hsl(var(--md-on-secondary-container))]' : 'bg-[hsl(var(--md-tertiary-container))] text-[hsl(var(--md-on-tertiary-container))]'}`}>
                {local.live ? 'Would see' : 'Hidden'}
              </Badge>
              {!local.verdict.live && <Badge variant="outline" className="rounded-full">{local.verdict.reason}</Badge>}
              {!local.eligible && <Badge variant="outline" className="rounded-full">version-blocked</Badge>}
              {item.notify === false && <Badge variant="outline" className="rounded-full">silent (no notification)</Badge>}
              {item.priority === 'critical' && <Badge variant="outline" className="rounded-full">critical bypasses toggles</Badge>}
            </div>
            {local.timeline.length > 0 && (
              <p className="text-xs text-[hsl(var(--md-on-surface-variant))]">
                Timeline: {local.timeline.map((t) => `${t.label} ${describeWhen(t.at)}`).join(' → ')}
              </p>
            )}
            <div>
              <Button
                size="sm"
                variant="outline"
                className="min-h-11 rounded-xl sm:min-h-9"
                disabled={checking}
                onClick={async () => {
                  setChecking(true);
                  setServerResult(null);
                  try {
                    const r = await onSimulate(item, version.trim() || '0.0.0');
                    setServerResult(r.live ? `Server: live (${r.verdict ?? 'live'}).` : `Server: hidden, ${(r.reasons ?? []).join('; ') || r.verdict || 'no reason given'}.`);
                  } catch (e) {
                    setServerResult(`Server check failed: ${e instanceof Error ? e.message : 'unknown error'}. Try Confirm with server again.`);
                  } finally {
                    setChecking(false);
                  }
                }}
              >
                {checking ? 'Checking…' : 'Confirm with server'}
              </Button>
              {serverResult && <p role="status" className="mt-2 break-words rounded-xl bg-[hsl(var(--md-surface-container-high))] px-3 py-2 text-xs font-medium leading-snug text-[hsl(var(--md-on-surface))]">{serverResult}</p>}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
