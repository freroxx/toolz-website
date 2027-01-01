import { useId, useMemo, useState } from 'react';
import { Symbol } from '@/components/ui/Symbol';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

export interface AuditEntry {
  ts?: string;
  action?: string;
  id?: string | null;
  ip?: string;
  title?: string | null;
}

const FILTERS = [
  { id: 'all', label: 'All', match: (_: string) => true },
  { id: 'content', label: 'Content', match: (a: string) => ['create', 'update', 'publish', 'unpublish', 'archive', 'delete'].includes(a) },
  { id: 'publishes', label: 'Publishes', match: (a: string) => a === 'publish' || a === 'create' },
  { id: 'deletes', label: 'Deletes', match: (a: string) => a === 'delete' },
  { id: 'access', label: 'Access', match: (a: string) => a === 'login' || a.startsWith('repair') },
] as const;

const ACTION_STYLE: Record<string, string> = {
  create: 'border-transparent bg-[hsl(var(--md-primary-container))] text-[hsl(var(--md-on-primary-container))]',
  update: 'border-transparent bg-[hsl(var(--md-tertiary-container))] text-[hsl(var(--md-on-tertiary-container))]',
  publish: 'border-transparent bg-[hsl(var(--md-secondary-container))] text-[hsl(var(--md-on-secondary-container))]',
  unpublish: 'border-transparent bg-[hsl(var(--md-surface-container-high))] text-[hsl(var(--md-on-surface))]',
  archive: 'border-transparent bg-[hsl(var(--md-surface-container))] text-[hsl(var(--md-on-surface-variant))]',
  delete: 'border-transparent bg-[hsl(var(--md-error-container))] text-[hsl(var(--md-on-error-container))]',
  login: 'border-transparent bg-[hsl(var(--md-surface-container-high))] text-[hsl(var(--md-on-surface))]',
};

function relativeTime(iso: string | undefined): string {
  if (!iso) return '';
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const s = Math.max(0, Math.floor((Date.now() - t) / 1000));
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(t).toLocaleDateString();
}

function fullDate(iso: string | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString();
}

export function NewsAuditLog({ audit }: { audit: unknown[] }) {
  const [filter, setFilter] = useState<string>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const panelPrefix = useId().replace(/[^a-zA-Z0-9]/g, '');

  const entries = useMemo(
    () =>
      (audit as AuditEntry[]).filter((a) =>
        (FILTERS.find((f) => f.id === filter) ?? FILTERS[0]).match(String(a.action ?? '')),
      ),
    [audit, filter],
  );

  if (!audit.length) return <p className="rounded-2xl border border-dashed border-[hsl(var(--md-outline-variant)/0.7)] bg-[hsl(var(--md-surface-container-low))] px-4 py-4 text-[13px] leading-snug text-[hsl(var(--md-on-surface-variant))]">No admin activity yet. Logins, publishes and edits will appear here once they happen. If you expected entries, refresh the page and check again.</p>;

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={filter === f.id}
            onClick={() => { setFilter(f.id); setOpenId(null); }}
            className={`min-h-11 rounded-xl border px-3.5 py-1.5 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--md-primary))] focus-visible:ring-offset-2 focus-visible:ring-offset-[hsl(var(--md-surface))] sm:min-h-9 ${filter === f.id ? 'border-transparent bg-primary text-primary-foreground' : 'border-[hsl(var(--md-outline-variant)/0.7)] text-[hsl(var(--md-on-surface-variant))] hover:bg-[hsl(var(--md-surface-container-low))]'}`}
          >
            {f.label}
          </button>
        ))}
        <span className="ml-auto self-center text-xs tabular-nums text-[hsl(var(--md-on-surface-variant))]">
          {entries.length} of {(audit as unknown[]).length}
        </span>
      </div>
      {entries.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-[hsl(var(--md-outline-variant)/0.7)] bg-[hsl(var(--md-surface-container-low))] px-4 py-4 text-[13px] leading-snug text-[hsl(var(--md-on-surface-variant))]">Nothing matches this filter. Pick All above to see every entry.</p>
      ) : (
        <Card className="min-w-0 rounded-2xl border-[hsl(var(--md-outline-variant)/0.5)] bg-[hsl(var(--md-surface-container-low))]">
          <CardContent className="grid max-h-[28rem] gap-1 overflow-y-auto overscroll-contain p-2.5 [scrollbar-gutter:stable] sm:p-3">
            {entries.map((a, i) => {
              const key = `${a.ts ?? ''}-${i}`;
              const panelId = `audit-panel-${panelPrefix}-${i}`;
              const open = openId === key;
              const style = ACTION_STYLE[String(a.action ?? '')] ?? 'border-transparent bg-[hsl(var(--md-surface-container-high))] text-[hsl(var(--md-on-surface-variant))]';
              return (
                <div key={key}>
                  <button
                    type="button"
                    aria-expanded={open}
                    aria-controls={panelId}
                    onClick={() => setOpenId(open ? null : key)}
                    className="flex min-h-11 w-full flex-wrap items-center gap-2 rounded-xl px-3 py-2 text-left text-[13px] transition-colors hover:bg-[hsl(var(--md-surface-container))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[hsl(var(--md-primary))]"
                  >
                    <Badge className={`rounded-full capitalize ${style}`}>{a.action ?? '?'}</Badge>
                    <span className="min-w-0 flex-1 truncate font-medium">
                      {a.title || <span className="font-mono text-xs text-[hsl(var(--md-on-surface-variant))]">{a.id ?? 'No id recorded'}</span>}
                    </span>
                    <span className="text-xs tabular-nums text-[hsl(var(--md-on-surface-variant))]" title={fullDate(a.ts)}>
                      {relativeTime(a.ts)}
                    </span>
                    <Symbol
                      name="expand_more"
                      size={18}
                      className={`shrink-0 text-[hsl(var(--md-on-surface-variant))] transition-transform ${open ? '' : '-rotate-90'}`}
                    />
                  </button>
                  {open && (
                    <div id={panelId} className="mx-3 mb-2 grid min-w-0 gap-1 break-all rounded-xl border border-[hsl(var(--md-outline-variant)/0.6)] bg-[hsl(var(--md-surface-container-lowest))] p-3 font-mono text-xs text-[hsl(var(--md-on-surface-variant))]">
                      {a.title && <div>title: {a.title}</div>}
                      {a.id && <div>id: {a.id}</div>}
                      {a.ip && <div>actor: {a.ip} (hashed)</div>}
                      {a.ts && <div>at: {fullDate(a.ts)}</div>}
                    </div>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
