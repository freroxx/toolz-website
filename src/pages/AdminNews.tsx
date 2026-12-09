import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { ArrowUpRight, ChevronDown, Loader2, Plus, RefreshCw, Search } from 'lucide-react';
import { m as motion, AnimatePresence } from 'framer-motion';
import { ENTRANCE_SPRING } from '@/lib/motion';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useNewsAdmin } from '@/hooks/useNewsAdmin';
import type { NewsItem } from '@/lib/news-schema';
import { duplicateTitles, filterAdminItems, sortAdminItems, type NewsSort } from '@/lib/newsAdminTools';
import { getVisibilityVerdict } from '@/lib/newsVerdict';
import { NewsLoginCard } from '@/components/news-admin/NewsLoginCard';
import { NewsListTable } from '@/components/news-admin/NewsListTable';
import { NewsEditorDialog } from '@/components/news-admin/NewsEditorDialog';
import { NewsAuditLog } from '@/components/news-admin/NewsAuditLog';
import { NewsFeedCheck } from '@/components/news-admin/NewsFeedCheck';
import { NewsTestLab } from '@/components/news-admin/NewsTestLab';
import { NewsStatusDashboard } from '@/components/news-admin/NewsStatusDashboard';
import { appManifest } from '@/lib/tools-catalog';

/* Shared M3 expressive motion: lib/motion ENTRANCE_SPRING, tuned like the
   landing page, one entrance gesture: nothing loops for decoration. */

/**
 * M3 collapsible disclosure for the audit trail. <h2><button> is the proper
 * pattern (valid HTML, one tab stop); chevron mirrors the open state.
 */
function AuditSection({ count, children }: { count: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const panelId = `news-audit-panel-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <section className="mt-6 sm:mt-8">
      <h2>
        <button
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls={panelId}
          className="flex min-h-11 w-full items-center gap-3 rounded-xl py-2 pl-2 pr-3 text-left transition-colors hover:bg-[hsl(var(--md-surface-container-low))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--md-primary))] sm:min-h-9"
        >
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-[hsl(var(--md-on-surface-variant))] transition-transform ${open ? '' : '-rotate-90'}`}
            aria-hidden="true"
          />
          <span className="font-extrabold">Audit log</span>
          <span className="rounded-full bg-[hsl(var(--md-surface-container-high))] px-2 py-0.5 text-xs tabular-nums text-[hsl(var(--md-on-surface-variant))]">{count}</span>
          {!open && (
            <span className="ml-auto hidden text-xs text-[hsl(var(--md-on-surface-variant))] sm:inline">Login, publish and edit history: last 90 days</span>
          )}
        </button>
      </h2>
      {open ? <div id={panelId} className="mt-3">{children}</div> : null}
    </section>
  );
}

/**
 * Consolidated M3 notice banner. Tones come straight from Material roles:
 * ok → secondary container (positive), warn → tertiary container, error →
 * error container, info → surface container high. Enters with one spring.
 */
function Notice({ tone = 'info', children }: { tone?: 'ok' | 'warn' | 'error' | 'info'; children: ReactNode }) {
  const styles: Record<string, string> = {
    ok: 'border-[hsl(var(--md-secondary-container))] bg-[hsl(var(--md-secondary-container))] text-[hsl(var(--md-on-secondary-container))]',
    warn: 'border-[hsl(var(--md-tertiary-container))] bg-[hsl(var(--md-tertiary-container))] text-[hsl(var(--md-on-tertiary-container))]',
    error: 'border-[hsl(var(--md-error-container))] bg-[hsl(var(--md-error-container))] text-[hsl(var(--md-on-error-container))]',
    info: 'border-[hsl(var(--md-outline-variant))] bg-[hsl(var(--md-surface-container-high))] text-[hsl(var(--md-on-surface))]',
  };
  return (
    <motion.div
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={ENTRANCE_SPRING}
      role={tone === 'error' ? 'alert' : 'status'}
      className={`mb-3 break-words rounded-xl border px-4 py-3 text-[13px] font-semibold leading-snug ${styles[tone]}`}
    >
      {children}
    </motion.div>
  );
}

/* Filter tiles: the overview IS the list filter. One purple accent marks the
   active filter; error red stays reserved for the critical count itself. */
const TILES: { id: string; label: string; active: string }[] = [
  { id: 'all', label: 'All', active: 'bg-[hsl(var(--md-primary-container))] text-[hsl(var(--md-on-primary-container))]' },
  { id: 'live', label: 'Live on /news', active: 'bg-[hsl(var(--md-primary-container))] text-[hsl(var(--md-on-primary-container))]' },
  { id: 'published', label: 'Published', active: 'bg-[hsl(var(--md-primary-container))] text-[hsl(var(--md-on-primary-container))]' },
  { id: 'drafts', label: 'Drafts', active: 'bg-[hsl(var(--md-primary-container))] text-[hsl(var(--md-on-primary-container))]' },
  { id: 'scheduled', label: 'Scheduled', active: 'bg-[hsl(var(--md-primary-container))] text-[hsl(var(--md-on-primary-container))]' },
  { id: 'critical', label: 'Critical', active: 'bg-[hsl(var(--md-error-container))] text-[hsl(var(--md-on-error-container))]' },
  { id: 'expired', label: 'Expired', active: 'bg-[hsl(var(--md-primary-container))] text-[hsl(var(--md-on-primary-container))]' },
  { id: 'archived', label: 'Archived', active: 'bg-[hsl(var(--md-primary-container))] text-[hsl(var(--md-on-primary-container))]' },
];

/** Plain-language per-tile empty copy, used when no search term is active. */
const EMPTY_TAB_COPY: Record<string, string> = {
  all: 'No announcements yet. Create the first one to get started.',
  live: 'Nothing is visible on /news right now.',
  published: 'Nothing published right now.',
  drafts: 'No drafts. New items start as drafts.',
  archived: 'Nothing archived.',
  critical: 'No critical announcements. That is usually good news.',
  scheduled: 'Nothing scheduled in the future.',
  expired: 'No expired items.',
};

/** Next step per tile, shown under the empty title when no search is active. */
const EMPTY_TAB_HINT: Record<string, string> = {
  all: 'Create one with the button below. It opens as a draft you can publish when ready.',
  drafts: 'Create a new announcement below, or unpublish an item from All to move it here.',
  live: 'Publish an item with an open time window, or pick another filter above.',
  published: 'Publish a draft, or create a new announcement below.',
  critical: 'Check All above to see every announcement.',
  scheduled: 'Schedule one by setting a future publish time when you create it.',
  expired: 'Expired items still show under All. Extend the expiry from Edit to bring one back.',
  archived: 'Archive an item from its menu and it lands here.',
};

export default function AdminNews() {
  const { authed, restoring, loading, items, audit, login, logout, refresh, refreshAudit, restore, feedHealth, bulk, restoreItem, feedHistory, simulate, exportBackup, importBackup, uploadImage, verifySaved, mutate } = useNewsAdmin();
  const [tab, setTab] = useState('all');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<NewsSort>('updated');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [lastDeleted, setLastDeleted] = useState<{ id: string; title: string } | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<NewsItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [saveNote, setSaveNote] = useState<{ live: boolean; text: string } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // True only after the first list fetch for this session settles. The hook's
  // own `loading` covers the login POST and clears before that first fetch
  // returns, which flashed the empty state right after unlocking.
  const [listReady, setListReady] = useState(false);

  // Headline numbers: what is on /news right now, and how the list splits.
  const counts = useMemo(() => {
    const keys = ['all', 'published', 'drafts', 'archived', 'critical', 'scheduled', 'expired'] as const;
    const base = Object.fromEntries(keys.map((k) => [k, filterAdminItems(items, k, '').length])) as Record<(typeof keys)[number], number>;
    return { ...base, live: items.filter((n) => getVisibilityVerdict(n).live).length };
  }, [items]);

  useEffect(() => {
    restore().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!authed) {
      setListReady(false);
      return;
    }
    refresh()
      .catch((e) => setErr(e instanceof Error ? e.message : 'Load failed'))
      .finally(() => setListReady(true));
    refreshAudit().catch(() => {});
  }, [authed, refresh, refreshAudit]);

  // 'live' is a client-side view over the same time-window rules the feed uses.
  // It must still honour the search box: the old branch skipped `q`, so typing
  // on the Live tile looked broken while the count stayed at the full live set.
  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    const base =
      tab === 'live'
        ? items.filter((n) => getVisibilityVerdict(n).live && (!query || `${n.title} ${n.body}`.toLowerCase().includes(query)))
        : filterAdminItems(items, tab, q);
    return sortAdminItems(base, sort);
  }, [items, tab, q, sort]);

  // Bulk actions act on the intersection with the shown list (see runBulk),
  // so the counters must speak about that same intersection, not every id
  // selected under other filters.
  const shownSelected = useMemo(() => filtered.reduce((n, item) => n + (selected.has(item.id) ? 1 : 0), 0), [filtered, selected]);

  const dupes = useMemo(() => duplicateTitles(items), [items]);

  // Keyboard shortcuts: n = new, / = search. Plain, predictable.
  // Guarded so they never fire while typing, on a focused button, with
  // modifiers held, or while any dialog (e.g. the editor) is open: an
  // unguarded "n" press on a button inside the editor would call
  // setEditing(null) and reset the form, discarding in-progress edits.
  useEffect(() => {
    if (!authed) return;
    const onKey = (e: KeyboardEvent) => {
      if (editorOpen) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector('[role="dialog"][data-state="open"]')) return;
      const target = e.target as HTMLElement | null;
      if (target?.isContentEditable) return;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
      if (e.key === 'n' || e.key === 'N') { setEditing(null); setEditorOpen(true); }
      if (e.key === '/') { e.preventDefault(); document.querySelector<HTMLInputElement>('input[placeholder^="Search"]')?.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [authed, editorOpen]);

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const runBulk = async (action: 'publish' | 'unpublish' | 'archive' | 'delete') => {
    const ids = [...selected].filter((id) => filtered.some((n) => n.id === id));
    if (ids.length === 0) return;
    if (!confirm(`${action} ${ids.length} selected item(s)?`)) return;
    setBulkBusy(true);
    setErr(null);
    try {
      const r = await bulk(action, ids);
      const failed = (r.results ?? []).filter((x) => !x.ok);
      if (failed.length > 0) setErr(`Bulk ${action}: ${failed.length} failed (${failed.slice(0, 3).map((f) => f.id).join(', ')})`);
      if (action === 'delete') setLastDeleted(null);
      setSelected(new Set());
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Bulk action failed');
      // The banner sits at the top of the page; bring it into view instead
      // of failing silently offscreen while the user is scrolled deep.
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setBulkBusy(false);
    }
  };

  if (restoring) {
    return (
      <div className="mx-auto flex min-h-[70vh] w-full max-w-md items-center justify-center px-4">
        <div className="flex max-w-sm flex-col items-center gap-3 text-center">
          <Loader2 className="h-6 w-6 animate-spin text-[hsl(var(--md-primary))]" aria-hidden="true" />
          <p role="status" className="text-sm leading-snug text-[hsl(var(--md-on-surface-variant))]">Checking session. If this takes more than a few seconds, reload the page and sign in again.</p>
        </div>
      </div>
    );
  }

  if (!authed) return <NewsLoginCard onLogin={login} loading={loading} />;

  return (
    <div className="mx-auto w-full min-w-0 max-w-7xl px-3 pb-12 sm:px-4 sm:pb-16">
      {/* Header: identity + live pulse + global actions */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-3 py-5 sm:py-6">
        <div className="min-w-0">
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">News admin</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-[hsl(var(--md-on-surface-variant))]">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ background: 'hsl(var(--md-secondary))' }}
                aria-hidden="true"
              />
              <a
                href="/news"
                target="_blank"
                rel="noreferrer"
                title="Open the public /news feed"
                className="inline-flex min-h-11 items-center gap-1 rounded-md underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--md-primary))] sm:min-h-0"
              >
                <span className="tabular-nums">{counts.live}</span> live on /news
                <ArrowUpRight className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
              </a>
            </span>
            <span className="tabular-nums">{counts.published} published</span>
            <span className="tabular-nums">{counts.drafts} drafts</span>
            <span>apps pick up changes within ~1 min</span>
          </p>
        </div>
        <div className="flex w-full flex-wrap gap-2 min-[640px]:ml-auto min-[640px]:w-auto">
          <Button variant="outline" size="sm" className="min-h-11 rounded-xl font-semibold sm:min-h-9" onClick={() => window.open(`/api/news?appVersion=${appManifest.app.versionName}`, '_blank')}>
            Public JSON (app)
          </Button>
          <Button variant="outline" size="sm" className="min-h-11 rounded-xl font-semibold sm:min-h-9" onClick={() => logout()}>
            Lock
          </Button>
          <Button
            size="sm"
            className="min-h-11 rounded-xl font-bold max-sm:basis-full sm:min-h-9"
            onClick={() => {
              setEditing(null);
              setEditorOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New announcement
          </Button>
        </div>
      </div>

      {/* Notices */}
      {err && <Notice tone="error">{err}</Notice>}
      {saveNote && <Notice tone={saveNote.live ? 'ok' : 'warn'}>{saveNote.text}</Notice>}
      {dupes.length > 0 && (
        <Notice tone="warn">
          Duplicate titles: {dupes.slice(0, 3).join(' · ')}{dupes.length > 3 ? ` +${dupes.length - 3} more` : ''}. Consider renaming before publishing.
        </Notice>
      )}
      {lastDeleted && (
        <Notice tone="info">
          <span className="flex flex-wrap items-center gap-2">
            <span>
              Deleted “{lastDeleted.title}”. Undo within 7 days?
            </span>
            <span className="ml-auto flex gap-2">
              <Button
                size="sm"
                variant="outline"
                className="min-h-11 rounded-xl font-semibold sm:min-h-9"
                onClick={async () => {
                  setErr(null);
                  try {
                    await restoreItem(lastDeleted.id);
                    setLastDeleted(null);
                  } catch (e) {
                    setErr(e instanceof Error ? e.message : 'Restore failed');
                  }
                }}
              >
                Undo delete
              </Button>
              <Button size="sm" variant="ghost" className="min-h-11 rounded-xl font-semibold sm:min-h-9" onClick={() => setLastDeleted(null)}>Dismiss</Button>
            </span>
          </span>
        </Notice>
      )}

      {/* Overview tiles = one-click filters */}
      <div className="mb-3 grid grid-cols-4 gap-1.5 sm:mb-4 sm:gap-2 xl:grid-cols-8">
        {TILES.map((t, i) => {
          const active = tab === t.id;
          const value = counts[t.id as keyof typeof counts] ?? 0;
          return (
            <motion.button
              key={t.id}
              type="button"
              aria-pressed={active}
              onClick={() => setTab(t.id)}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...ENTRANCE_SPRING, delay: Math.min(i * 0.04, 0.28) }}
              whileTap={{ scale: 0.97 }}
              className={`min-h-11 min-w-0 rounded-xl border p-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--md-primary))] focus-visible:ring-offset-2 focus-visible:ring-offset-[hsl(var(--md-surface))] sm:rounded-2xl sm:p-3 ${
                active
                  ? `${t.active} border-transparent`
                  : 'border-[hsl(var(--md-outline-variant)/0.5)] bg-[hsl(var(--md-surface-container-lowest))] text-[hsl(var(--md-on-surface))] hover:bg-[hsl(var(--md-surface-container-low))]'
              }`}
            >
              <span className={`block text-lg font-extrabold tabular-nums leading-none sm:text-2xl ${!active && t.id === 'critical' && value > 0 ? 'text-[hsl(var(--md-error))]' : ''}`}>
                {value}
              </span>
              <span className={`mt-1 block text-[11px] leading-tight sm:text-xs ${active ? 'opacity-80' : 'text-[hsl(var(--md-on-surface-variant))]'}`}>{t.label}</span>
            </motion.button>
          );
        })}
      </div>

      {/* Sticky command bar: search / sort / refresh stay reachable, bulk bar
          slides in under them so selections made deep in the list stay actionable. */}
      <div className="sticky top-0 z-30 -mx-3 mb-4 border-b border-[hsl(var(--md-outline-variant)/0.5)] bg-[hsl(var(--md-surface)/0.92)] px-3 py-2.5 backdrop-blur-xl sm:-mx-4 sm:px-4 sm:py-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 basis-full sm:w-full sm:max-w-sm sm:flex-none sm:basis-auto">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[hsl(var(--md-on-surface-variant))]" aria-hidden="true" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Search announcements"
              placeholder="Search title/body… (/ focuses)"
              className="min-h-11 w-full min-w-0 rounded-xl border-[hsl(var(--md-outline-variant)/0.6)] bg-[hsl(var(--md-surface-container-low))] pl-9 sm:min-h-10"
            />
          </div>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as NewsSort)}
            aria-label="Sort"
            className="h-10 min-h-11 min-w-0 rounded-xl border border-[hsl(var(--md-outline-variant)/0.6)] bg-[hsl(var(--md-surface-container-low))] px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--md-primary))] max-sm:flex-1 sm:min-h-10"
          >
            <option value="updated">Updated</option>
            <option value="published">Publish date</option>
            <option value="title">Title</option>
          </select>
          <Button variant="outline" size="sm" className="min-h-11 rounded-xl font-semibold sm:min-h-10" disabled={refreshing} onClick={async () => { setRefreshing(true); try { await refresh(); await refreshAudit(); } catch { /* list keeps its last state */ } finally { setRefreshing(false); } }}>
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </Button>
          <span className="tabular-nums text-xs text-[hsl(var(--md-on-surface-variant))]">
            {filtered.length}/{items.length}
            {selected.size > 0 ? (shownSelected === selected.size ? ` · ${selected.size} selected` : ` · ${shownSelected} of ${selected.size} selected shown`) : ''}
          </span>
        </div>

        <AnimatePresence initial={false}>
          {selected.size > 0 && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={ENTRANCE_SPRING}
              className="overflow-hidden"
            >
              {/* One row on phones: the actions scroll sideways instead of
                  wrapping into a second full-width row inside the sticky bar. */}
              <div className="mt-2.5 flex items-center gap-2 overflow-x-auto border-t border-[hsl(var(--md-outline-variant)/0.5)] px-1 pb-1 pt-2.5 text-sm scrollbar-none max-sm:-mx-1 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
                <span className="shrink-0 whitespace-nowrap font-bold tabular-nums">{shownSelected === selected.size ? `${selected.size} selected` : `${shownSelected} of ${selected.size} selected shown`}</span>
                <Button size="sm" variant="ghost" className="min-h-11 shrink-0 rounded-xl font-semibold sm:min-h-10" onClick={() => setSelected(new Set(filtered.map((n) => n.id)))}>Select shown</Button>
                <Button size="sm" variant="ghost" className="min-h-11 shrink-0 rounded-xl font-semibold sm:min-h-10" onClick={() => setSelected(new Set())}>Clear</Button>
                <span className="flex shrink-0 gap-2 sm:ml-auto sm:flex-wrap">
                  {(['publish', 'unpublish', 'archive', 'delete'] as const).map((a) => (
                    <Button key={a} size="sm" variant={a === 'publish' ? 'default' : a === 'delete' ? 'destructive' : 'outline'} className="min-h-11 rounded-xl font-semibold capitalize sm:min-h-10" disabled={bulkBusy || shownSelected === 0} onClick={() => runBulk(a)}>
                      {bulkBusy ? 'Working…' : a}
                    </Button>
                  ))}
                </span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Main dashboard: list first, tools in the rail; stacks on small screens. */}
      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-6">
        <div className="min-w-0">
          <NewsListTable
            items={filtered}
            loading={!listReady}
            selected={selected}
            onToggleSelect={toggleSelect}
            emptyTitle={q.trim() ? `No matches for “${q.trim().slice(0, 60)}”` : (EMPTY_TAB_COPY[tab] ?? 'No announcements here')}
            emptyHint={q.trim() ? 'Try another filter or clear the search.' : EMPTY_TAB_HINT[tab]}
            onClearSearch={q.trim() ? () => setQ('') : undefined}
            onCreate={() => {
              setEditing(null);
              setEditorOpen(true);
            }}
            onEdit={(n) => {
              setEditing(n);
              setEditorOpen(true);
            }}
            onClone={(n) => {
              const { id: _drop, ...rest } = n;
              void _drop;
              setEditing({ ...rest, id: '', title: `${n.title} (copy)`, status: 'draft', createdAt: '', updatedAt: '' } as NewsItem);
              setEditorOpen(true);
            }}
            onAction={async (action, id) => {
              setErr(null);
              try {
                const target = items.find((n) => n.id === id);
                await mutate(action, { id });
                if (action === 'delete' && target) setLastDeleted({ id, title: target.title });
              } catch (e) {
                setErr(e instanceof Error ? e.message : 'Action failed');
                // Same as bulk: surface the page-top banner instead of failing offscreen.
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }
            }}
          />

          <AuditSection count={audit.length}>
            <NewsAuditLog audit={audit} />
          </AuditSection>
        </div>

        {/* No sticky rail here: the three cards together are taller than most
            viewports, so pinning the top would strand the lower cards. */}
        <aside className="grid min-w-0 content-start gap-3 sm:gap-4">
          <NewsFeedCheck
            onCheck={feedHealth}
            onRepair={async () => {
              const data = await mutate('repair-index', {});
              return { removed: Number((data as Record<string, unknown>).removed ?? 0) };
            }}
          />
          <NewsTestLab items={items} onSimulate={simulate} />
          <NewsStatusDashboard onHistory={feedHistory} onExport={exportBackup} onImport={importBackup} />
        </aside>
      </div>

      <NewsEditorDialog
        open={editorOpen}
        initial={editing}
        saving={saving}
        onClose={() => setEditorOpen(false)}
        onUploadImage={uploadImage}
        onSave={async (form) => {
          setSaving(true);
          setSaveNote(null);
          try {
            let res: Record<string, unknown>;
            if (editing && editing.id) res = (await mutate('update', { id: editing.id, patch: form })) as Record<string, unknown>;
            else res = (await mutate('create', { item: form })) as Record<string, unknown>;
            const vis = res.visibility as { liveOnPublicFeed?: boolean; reason?: string } | undefined;
            const savedItem = (res.item ?? {}) as { id?: unknown; status?: unknown; title?: unknown; imageUrl?: unknown; publishAt?: unknown; expiresAt?: unknown };
            const serverLive = !!vis?.liveOnPublicFeed;
            if (!vis || !serverLive) {
              setSaveNote({ live: false, text: `Saved, but not live on /news: ${String(vis?.reason ?? 'unknown reason')}. Check the status and time window, then publish again.` });
            } else {
              // Server says live: confirm against the actual public feed.
              const check = await verifySaved(String(savedItem.id ?? ''), {
                status: savedItem.status,
                title: savedItem.title,
                imageUrl: savedItem.imageUrl,
                publishAt: savedItem.publishAt,
                expiresAt: savedItem.expiresAt,
              });
              setSaveNote(
                check.confirmed
                  ? { live: true, text: 'Saved & verified live on /news.' }
                  : { live: false, text: `Saved (server: live), but the public feed has not caught up yet: ${check.detail}. Apps auto-sync within minutes on change. Refresh in a moment if it still does not appear.` },
              );
            }
            setEditorOpen(false);
          } finally {
            setSaving(false);
          }
        }}
      />
    </div>
  );
}
