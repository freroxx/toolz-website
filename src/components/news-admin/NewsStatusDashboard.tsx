import { useEffect, useRef, useState } from 'react';
import { Symbol } from '@/components/ui/Symbol';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { exportFilename } from '@/lib/newsAdminTools';

type HistoryEntry = { ts?: unknown; action?: unknown; id?: unknown; title?: unknown };

/**
 * Status: feed-health snapshot + persistent change history + backup tools.
 * History comes from the audit trail (no new storage); export is a full dump.
 */
export function NewsStatusDashboard({
  onHistory,
  onExport,
  onImport,
}: {
  onHistory: () => Promise<unknown[]>;
  onExport: () => Promise<{ items?: unknown[]; count?: number; v?: number; exportedAt?: string }>;
  onImport: (items: unknown[]) => Promise<{ written?: number; errors?: string[] }>;
}) {
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const importRef = useRef<HTMLInputElement>(null);

  const load = async () => {
    setLoading(true);
    setErr(null);
    try {
      const h = await onHistory();
      setHistory((h as HistoryEntry[]).slice(0, 50));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'History failed');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const download = async () => {
    setErr(null);
    setNote(null);
    try {
      const data = await onExport();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = exportFilename();
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setNote(`Exported ${data.count ?? 0} items (feed v${data.v ?? '?'}).`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Export failed');
    }
  };

  const upload = async (file: File) => {
    setErr(null);
    setNote(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { items?: unknown[] };
      const arr = Array.isArray(parsed.items) ? parsed.items : Array.isArray(parsed) ? (parsed as unknown[]) : null;
      if (!arr) throw new Error('Backup must be {items:[…]} from Export.');
      if (!confirm(`Import ${arr.length} item(s)? Existing ids are overwritten.`)) return;
      const r = await onImport(arr);
      setNote(`Imported ${r.written ?? 0}${r.errors?.length ? `; ${r.errors.length} rejected: ${r.errors.slice(0, 3).join(' | ')}` : ''}.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Import failed');
    }
  };

  return (
    <Card className="min-w-0 rounded-2xl border-[hsl(var(--md-outline-variant)/0.5)] bg-[hsl(var(--md-surface-container-low))]">
      <CardHeader className="flex flex-row flex-wrap items-center gap-3 p-4 pb-3 sm:p-5 sm:pb-3">
        <div className="min-w-0 basis-full">
          <CardTitle className="text-base font-extrabold">Status and backups</CardTitle>
          <p className="mt-1 text-xs leading-snug text-[hsl(var(--md-on-surface-variant))]">Last 50 feed changes from the audit trail, plus a full JSON backup.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" className="min-h-11 rounded-xl sm:min-h-9" disabled={loading} onClick={load}>
            {loading ? 'Loading…' : history.length ? 'Refresh history' : 'Load history'}
          </Button>
          <Button size="sm" variant="outline" className="min-h-11 rounded-xl sm:min-h-9" onClick={download}>Export backup</Button>
          {/* Real button (keyboard-focusable) that opens the picker; the
              input stays sr-only (not display:none) so it remains in the
              accessibility tree, with tabIndex -1 to avoid a second,
              invisible tab stop next to the button. */}
          <Button type="button" size="sm" variant="outline" className="min-h-11 rounded-xl sm:min-h-9" onClick={() => importRef.current?.click()}>
            Import
          </Button>
          <input
            ref={importRef}
            type="file"
            accept="application/json"
            className="sr-only"
            tabIndex={-1}
            aria-label="Import backup file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) upload(f).catch(() => {});
            }}
          />
        </div>
      </CardHeader>
      <CardContent className="grid gap-2 px-4 pb-4 text-[13px] sm:px-5 sm:pb-5">
          {err && <div role="alert" className="break-words rounded-xl border border-transparent bg-[hsl(var(--md-error-container))] px-4 py-3 font-semibold leading-snug text-[hsl(var(--md-on-error-container))]">{err} Try the history or backup action again.</div>}
          {note && <div role="status" className="break-words rounded-xl border border-transparent bg-[hsl(var(--md-secondary-container))] px-4 py-3 font-semibold leading-snug text-[hsl(var(--md-on-secondary-container))]">{note}</div>}
          {loading && history.length === 0 && (
            <p role="status" className="flex items-center gap-2 text-xs text-[hsl(var(--md-on-surface-variant))]">
              <Symbol name="progress_activity" size={16} className="shrink-0 animate-spin" />
              Loading history from the audit trail. Entries appear here when the load finishes.
            </p>
          )}
          <div className="grid max-h-64 min-w-0 gap-0 overflow-y-auto overscroll-contain pr-1 [scrollbar-gutter:stable]">
          {history.map((h, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2 border-b border-[hsl(var(--md-outline-variant)/0.6)] py-1.5 text-xs last:border-0">
              <Badge variant="outline" className="rounded-full capitalize">{String(h.action ?? 'Unknown action')}</Badge>
              <span className="min-w-0 flex-1 truncate font-medium">{String(h.title ?? h.id ?? '')}</span>
              <span className="font-mono tabular-nums text-[hsl(var(--md-on-surface-variant))]">{String(h.ts ?? '').slice(0, 16).replace('T', ' ')}</span>
            </div>
          ))}
          </div>
          {history.length === 0 && !loading && <p className="text-xs leading-snug text-[hsl(var(--md-on-surface-variant))]">No feed changes recorded yet. Publish, edit or delete an item and the change appears here, or choose Load history above to reload.</p>}
      </CardContent>
    </Card>
  );
}
