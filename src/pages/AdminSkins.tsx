import { useEffect, useId, useMemo, useState } from 'react';
import { ChevronDown, Loader2, Search } from 'lucide-react';
import { m as motion } from 'framer-motion';
import { ENTRANCE_SPRING } from '@/lib/motion';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useSkinsAdmin } from '@/hooks/useSkinsAdmin';
import { SkinsLoginCard } from '@/components/skins-admin/SkinsLoginCard';
import { paletteFor } from '@/lib/icon-palette';
import type { SkinItem } from '@/lib/skin-schema';

function argbToCss(n: number | null | undefined): string {
  if (n == null) return 'transparent';
  const a = (n >>> 24) & 0xff;
  const r = (n >>> 16) & 0xff;
  const g = (n >>> 8) & 0xff;
  const b = n & 0xff;
  return `rgba(${r},${g},${b},${(a / 255).toFixed(2)})`;
}

function argbToHex(n: number | null | undefined): string {
  if (n == null) return 'None';
  return `#${(n & 0xffffff).toString(16).toUpperCase().padStart(6, '0')}`;
}

function skinDateLabel(s: SkinItem): string {
  const v = s.updatedAt || s.createdAt;
  if (!v) return '';
  const t = Date.parse(v);
  return Number.isFinite(t) ? new Date(t).toLocaleDateString() : '';
}

/** Mirrors skinFingerprint() in api/skins.ts: identical looks share a key. */
function skinFingerprint(s: SkinItem): string {
  const shape = String(s.iconShape || 'HEXAGON').toUpperCase();
  const canon = shape === 'HEXAGON' ? 'OCTAGON' : shape === 'PILL' ? 'CIRCLE' : shape;
  return [
    String(s.themeMode || 'SYSTEM').toUpperCase(),
    String(!!s.dynamicColor),
    String(s.primary ?? -1),
    String(s.secondary ?? -1),
    String(s.gradient !== false),
    String(s.iconPresetId || ''),
    String(s.iconAdaptTheme !== false),
    String(s.iconFollowDynamic !== false),
    canon,
    String(s.iconGradient !== false),
    String(s.iconBg ?? -1),
    String(s.iconFg ?? -1),
    String(s.iconStroke ?? -1),
    String(s.fontId || 'system').trim().toLowerCase() || 'system',
  ].join('|');
}

function Chip({ children, tone = 'default' }: { children: React.ReactNode; tone?: 'default' | 'green' | 'amber' | 'blue' }) {
  const tones: Record<string, string> = {
    default: 'bg-[hsl(var(--md-surface-container-high))] text-[hsl(var(--md-on-surface-variant))]',
    green: 'bg-[hsl(var(--md-secondary-container))] text-[hsl(var(--md-on-secondary-container))]',
    amber: 'bg-[hsl(var(--md-tertiary-container))] text-[hsl(var(--md-on-tertiary-container))]',
    blue: 'bg-[hsl(var(--md-primary-container))] text-[hsl(var(--md-on-primary-container))]',
  };
  return <span className={`max-w-full break-words rounded-full px-2 py-0.5 text-[11px] font-semibold leading-tight ${tones[tone]}`}>{children}</span>;
}

function Swatch({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5" title={label}>
      <span className="h-5 w-5 shrink-0 rounded-full border border-[hsl(var(--md-outline-variant)/0.7)]" style={{ background: color }} />
      <span className="font-mono text-[11px] tabular-nums text-[hsl(var(--md-on-surface-variant))]">{label}</span>
    </span>
  );
}

/** Mini mark preview drawn from the shipped preset palette + skin overrides. */
function SkinIconPreview({ skin }: { skin: SkinItem }) {
  const p = paletteFor(skin.iconPresetId);
  // useId, not the skin id: two ids that differ only in punctuation would
  // sanitize to the same gradient id and paint with the first card palette.
  const reactId = useId();
  const gid = `g-${reactId.replace(/[^a-zA-Z0-9]/g, '')}`;
  const circle = String(skin.iconShape || '').toUpperCase() === 'CIRCLE';
  const bg = skin.iconBg != null ? argbToCss(skin.iconBg) : p.bodyStart;
  const disc = skin.iconFg != null ? argbToCss(skin.iconFg) : p.disc;
  const rim = skin.iconStroke != null ? argbToCss(skin.iconStroke) : p.rim;
  return (
    <svg viewBox="0 0 48 48" className="h-12 w-12 shrink-0" aria-hidden="true">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={bg} />
          <stop offset="100%" stopColor={skin.iconGradient !== false ? p.bodyEnd : bg} />
        </linearGradient>
      </defs>
      {circle ? (
        <>
          <circle cx="24" cy="24" r="22" fill={rim} />
          <circle cx="24" cy="24" r="17" fill={`url(#${gid})`} />
        </>
      ) : (
        <>
          <polygon points="24,2 38,6 44,12 46,24 44,36 38,42 24,46 10,42 4,36 2,24 4,12 10,6" fill={rim} />
          <polygon points="24,7 35,10 40,15 41,24 40,33 35,38 24,41 13,38 8,33 7,24 8,15 13,10" fill={`url(#${gid})`} />
        </>
      )}
      <ellipse cx="24" cy="24" rx="11" ry="11" fill={disc} opacity="0.95" />
    </svg>
  );
}

function ConfigRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2 py-1">
      <span className="w-16 shrink-0 pt-0.5 text-[11px] font-semibold leading-tight text-[hsl(var(--md-on-surface-variant))] sm:w-20">{label}</span>
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 text-xs">{children}</span>
    </div>
  );
}

export default function AdminSkins() {
  const skins = useSkinsAdmin();
  const [tab, setTab] = useState<'all' | 'published' | 'draft' | 'archived'>('all');
  const [q, setQ] = useState('');
  const [err, setErr] = useState<string | null>(null);
  // Settled after the first list fetch of this session. The hook clears its
  // own `loading` when the login POST returns, before the list fetch lands,
  // which flashed the empty state right after unlocking.
  const [listReady, setListReady] = useState(false);

  useEffect(() => {
    skins.restore().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (skins.authed) {
      skins.refresh()
        .catch((e) => setErr(e instanceof Error ? e.message : 'Load failed'))
        .finally(() => setListReady(true));
    } else {
      setListReady(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skins.authed]);

  const duplicates = useMemo(() => {
    const byFp = new Map<string, string[]>();
    for (const s of skins.items) {
      const fp = skinFingerprint(s);
      byFp.set(fp, [...(byFp.get(fp) ?? []), s.id]);
    }
    const dup = new Set<string>();
    for (const ids of byFp.values()) if (ids.length > 1) ids.forEach((id) => dup.add(id));
    return dup;
  }, [skins.items]);

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return skins.items.filter((s) => {
      if (tab !== 'all' && s.status !== tab) return false;
      if (query && !`${s.name} ${s.author || ''} ${s.id}`.toLowerCase().includes(query)) return false;
      return true;
    });
  }, [skins.items, tab, q]);

  if (skins.restoring) {
    return (
      <div className="mx-auto flex min-h-[70vh] w-full max-w-md items-center justify-center px-4">
        <div className="flex max-w-sm flex-col items-center gap-3 text-center">
          <Loader2 className="h-6 w-6 animate-spin text-[hsl(var(--md-primary))]" aria-hidden="true" />
          <p role="status" className="text-sm leading-snug text-[hsl(var(--md-on-surface-variant))]">Checking session. If this takes more than a few seconds, reload the page and sign in again.</p>
        </div>
      </div>
    );
  }

  if (!skins.authed) {
    return (
      <SkinsLoginCard
        onLogin={async (password: string) => {
          // Own SKINS_ADMIN_PASSWORD session (set it on Vercel), then load skins.
          await skins.login(password);
          await skins.refresh();
        }}
        loading={skins.loading}
      />
    );
  }

  const setStatus = async (action: 'publish' | 'unpublish' | 'archive' | 'delete', id: string) => {
    setErr(null);
    try {
      await skins.mutate(action === 'unpublish' ? 'unpublish' : action, action === 'delete' ? { id } : { ids: [id] });
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Action failed');
    }
  };

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl px-3 py-5 sm:px-4 sm:py-8">
      <div className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-3 sm:mb-6">
        <div className="min-w-0">
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Toolz Skins Admin</h1>
          <p className="mt-0.5 text-[13px] tabular-nums leading-snug text-[hsl(var(--md-on-surface-variant))]">
            {skins.items.filter((i) => i.status === 'published').length} published · {skins.items.filter((i) => i.status === 'draft').length} drafts · community submits land here as drafts
          </p>
        </div>
        <div className="flex w-full flex-wrap gap-2 min-[640px]:ml-auto min-[640px]:w-auto">
          <Button variant="outline" size="sm" className="min-h-11 rounded-xl font-semibold sm:min-h-9" onClick={() => window.open('/api/skins', '_blank')}>Public JSON</Button>
          <Button variant="outline" size="sm" className="min-h-11 rounded-xl font-semibold sm:min-h-9" onClick={() => window.open('/admin/news', '_self')}>News admin</Button>
          <Button variant="outline" size="sm" className="min-h-11 rounded-xl font-semibold sm:min-h-9" onClick={() => window.open('/admin/device-finder', '_self')}>Device Finder</Button>
          <Button variant="outline" size="sm" className="min-h-11 rounded-xl font-semibold sm:min-h-9" onClick={() => window.open('/admin/sync', '_self')}>Sync admin</Button>
          <Button variant="outline" size="sm" className="min-h-11 rounded-xl font-semibold sm:min-h-9" onClick={() => skins.refresh().catch((e) => setErr(e instanceof Error ? e.message : 'Refresh failed'))}>Refresh</Button>
        </div>
      </div>

      {err && <div role="alert" className="mb-4 break-words rounded-xl bg-[hsl(var(--md-error-container))] px-4 py-3 text-[13px] font-semibold leading-snug text-[hsl(var(--md-on-error-container))]">{err} Check the connection, then try the action again.</div>}

      <div className="mb-4 flex min-w-0 flex-wrap items-center gap-2">
        {(['all', 'published', 'draft', 'archived'] as const).map((t) => (
          <Button key={t} size="sm" variant={tab === t ? 'default' : 'outline'} aria-pressed={tab === t} className="min-h-11 rounded-xl font-semibold capitalize sm:min-h-10" onClick={() => setTab(t)}>
            {t === 'draft' ? 'Drafts' : t}
          </Button>
        ))}
        {/* Search and its count share one row on phones: a basis-full search
            used to strand the count on its own line underneath. */}
        <div className="flex min-w-0 basis-full items-center gap-2 sm:basis-auto">
          <div className="relative min-w-0 flex-1 sm:w-72 sm:flex-none">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[hsl(var(--md-on-surface-variant))]" aria-hidden="true" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search skins" placeholder="Search name, author or id…" className="min-h-11 w-full min-w-0 rounded-xl pl-9 sm:min-h-10" />
          </div>
          <span className="shrink-0 text-xs tabular-nums text-[hsl(var(--md-on-surface-variant))]">{filtered.length}/{skins.items.length}</span>
        </div>
      </div>

      <div className="grid min-w-0 gap-3 md:grid-cols-2">
        {filtered.map((s: SkinItem, i) => (
          <motion.div
            key={s.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...ENTRANCE_SPRING, delay: Math.min(i * 0.03, 0.24) }}
            className="min-w-0 rounded-2xl border border-[hsl(var(--md-outline-variant)/0.5)] bg-[hsl(var(--md-surface-container-low))] p-3.5 sm:p-4"
          >
            <div className="flex min-w-0 items-center gap-3">
              <SkinIconPreview skin={s} />
              <div className="min-w-0 flex-1">
                <div className="line-clamp-2 break-words text-[15px] font-bold leading-snug" title={s.name}>{s.name}</div>
                <div className="truncate text-xs tabular-nums text-[hsl(var(--md-on-surface-variant))]" title={`${s.author || 'community'} · ${s.iconPresetId}${skinDateLabel(s) ? ` · ${skinDateLabel(s)}` : ''}`}>
                  by {s.author || 'community'} · {s.iconPresetId}{skinDateLabel(s) ? ` · ${skinDateLabel(s)}` : ''}
                </div>
              </div>
              <span className="flex shrink-0 flex-col items-end gap-1">
                <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize leading-tight ${s.status === 'published' ? 'bg-[hsl(var(--md-secondary-container))] text-[hsl(var(--md-on-secondary-container))]' : s.status === 'draft' ? 'bg-[hsl(var(--md-tertiary-container))] text-[hsl(var(--md-on-tertiary-container))]' : 'bg-[hsl(var(--md-surface-container-high))] text-[hsl(var(--md-on-surface-variant))]'}`}>
                  {s.status}
                </span>
                {duplicates.has(s.id) && <Chip tone="amber">Duplicate look</Chip>}
              </span>
            </div>

            <div className="mt-3 min-w-0 divide-y divide-[hsl(var(--md-outline-variant)/0.4)] rounded-xl bg-[hsl(var(--md-surface-container-lowest))] px-3 py-1">
              <ConfigRow label="Theme">
                <Chip tone="blue">{s.themeMode.toLowerCase()}</Chip>
                <Chip>{s.dynamicColor ? 'dynamic colors' : 'custom colors'}</Chip>
                <Chip>{s.gradient !== false ? 'gradient bg' : 'flat bg'}</Chip>
              </ConfigRow>
              <ConfigRow label="Colors">
                {s.dynamicColor ? (
                  <span className="text-[hsl(var(--md-on-surface-variant))]">Follows wallpaper</span>
                ) : (
                  <>
                    <Swatch color={argbToCss(s.primary)} label={argbToHex(s.primary)} />
                    <Swatch color={argbToCss(s.secondary)} label={argbToHex(s.secondary)} />
                  </>
                )}
              </ConfigRow>
              <ConfigRow label="Icon">
                <Chip>{s.iconPresetId}</Chip>
                <Chip>{String(s.iconShape || 'HEXAGON').toLowerCase()}</Chip>
                {s.iconAdaptTheme !== false && <Chip tone="green">adapt</Chip>}
                {s.iconFollowDynamic !== false && <Chip tone="green">follow-dynamic</Chip>}
                {s.iconGradient !== false && <Chip tone="green">gradient</Chip>}
                {s.iconBg != null && <Swatch color={argbToCss(s.iconBg)} label={`bg ${argbToHex(s.iconBg)}`} />}
                {s.iconFg != null && <Swatch color={argbToCss(s.iconFg)} label={`fg ${argbToHex(s.iconFg)}`} />}
                {s.iconStroke != null && <Swatch color={argbToCss(s.iconStroke)} label={`rim ${argbToHex(s.iconStroke)}`} />}
              </ConfigRow>
              <ConfigRow label="Font">
                <Chip>{s.fontId || 'system'}</Chip>
              </ConfigRow>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="ml-auto flex flex-wrap justify-end gap-2">
                {s.status !== 'published' && (
                  <Button size="sm" className="min-h-11 rounded-xl font-semibold sm:min-h-9" onClick={() => setStatus('publish', s.id)}>Approve</Button>
                )}
                {s.status === 'published' && (
                  <Button size="sm" variant="outline" className="min-h-11 rounded-xl font-semibold sm:min-h-9" onClick={() => setStatus('unpublish', s.id)}>Unpublish</Button>
                )}
                {s.status !== 'archived' && (
                  <Button size="sm" variant="ghost" className="min-h-11 rounded-xl font-semibold sm:min-h-9" onClick={() => setStatus('archive', s.id)}>Archive</Button>
                )}
                <Button size="sm" variant="destructive" className="min-h-11 rounded-xl font-semibold sm:min-h-9" onClick={() => { if (confirm(`Delete ${s.name}?`)) setStatus('delete', s.id); }}>Delete</Button>
              </span>
            </div>
            <details className="mt-2 min-w-0">
              <summary className="-ml-2 inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-lg px-2 text-xs font-semibold text-[hsl(var(--md-on-surface-variant))] transition-colors hover:text-[hsl(var(--md-on-surface))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--md-primary))] sm:min-h-9 [list-style:none] [&::-webkit-details-marker]:hidden">
                <ChevronDown className="h-4 w-4 shrink-0 -rotate-90 transition-transform [details[open]_&]:rotate-0" aria-hidden="true" />
                Raw JSON
              </summary>
              <pre className="mt-1 max-h-32 min-w-0 overflow-auto overscroll-contain rounded-xl bg-[hsl(var(--md-surface-container-lowest))] p-3 text-[11px] leading-snug text-[hsl(var(--md-on-surface-variant))] [scrollbar-gutter:stable]">{JSON.stringify(s, null, 2)}</pre>
            </details>
          </motion.div>
        ))}
      </div>

      {(skins.loading || !listReady) && skins.items.length === 0 && (
        <p role="status" className="grid place-items-center gap-3 px-2 py-10 text-center text-[13px] leading-snug text-[hsl(var(--md-on-surface-variant))]">
          <Loader2 className="h-5 w-5 animate-spin text-[hsl(var(--md-primary))]" aria-hidden="true" />
          Loading skins. If nothing appears, choose Refresh above.
        </p>
      )}

      {filtered.length === 0 && !skins.loading && listReady && (
        <div className="mt-6 rounded-2xl border border-dashed border-[hsl(var(--md-outline-variant)/0.7)] bg-[hsl(var(--md-surface-container-low))] p-6 text-center sm:mt-10 sm:p-10">
          {q.trim() ? (
            <>
              <p className="text-[15px] font-bold">No matches for “{q.trim().slice(0, 60)}”</p>
              <p className="mx-auto mt-1 max-w-md text-[13px] leading-snug text-[hsl(var(--md-on-surface-variant))]">No skin name or author matches that search in this view. {tab === 'all' ? 'Clear the search to see every skin.' : 'Clear the search, or pick another tab above to see skins in other states.'}</p>
              <Button variant="outline" size="sm" className="mt-3 min-h-11 rounded-xl font-semibold sm:min-h-9" onClick={() => setQ('')}>Clear search</Button>
            </>
          ) : skins.items.length === 0 ? (
            <>
              <p className="text-[15px] font-bold">No skins here yet</p>
              <p className="mx-auto mt-1 max-w-md text-[13px] leading-snug text-[hsl(var(--md-on-surface-variant))]">Community submits from the app appear here as drafts. The app always ships 6 legacy presets offline.</p>
            </>
          ) : (
            <>
              <p className="text-[15px] font-bold">Nothing {tab === 'draft' ? 'drafted' : tab} right now</p>
              <p className="mx-auto mt-1 max-w-md text-[13px] leading-snug text-[hsl(var(--md-on-surface-variant))]">There are skins in other states. Pick another tab above to see them.</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
