import { useEffect, useState } from 'react';
import { Symbol } from '@/components/ui/Symbol';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { describeTargeting, type NewsItem } from '@/lib/news-schema';
import { getVisibilityVerdict } from '@/lib/newsVerdict';
import { newsPriorityChipStyle } from '@/lib/newsStyle';

/**
 * Copies the stable public anchor (same URL the app's share button hands out).
 * Lives inside the row's overflow menu; keeps the menu open so "Link copied ✓"
 * is actually visible before it closes.
 */
function CopyLinkMenuItem({ id }: { id: string }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!copied && !failed) return;
    const t = setTimeout(() => { setCopied(false); setFailed(false); }, 1600);
    return () => clearTimeout(t);
  }, [copied, failed]);
  return (
    <DropdownMenuItem
      className="min-h-11 gap-2 sm:min-h-9"
      onSelect={async (event) => {
        try {
          await navigator.clipboard.writeText(`${window.location.origin}/news#news-${id}`);
          setCopied(true);
        } catch {
          // Clipboard unavailable (permissions): say so in place instead of
          // failing silently behind a menu that looks like nothing happened.
          setFailed(true);
        }
        event.preventDefault();
      }}
    >
      {copied ? 'Link copied ✓' : failed ? 'Copy failed, try again' : 'Copy public link'}
    </DropdownMenuItem>
  );
}

/**
 * Initial-load skeleton: the real fetch is in flight, so nothing may claim the
 * list is empty. Three rows with the same silhouette as real cards.
 */
function LoadingRows() {
  return (
    <div className="grid gap-3" aria-busy="true" aria-label="Loading announcements">
      {[0, 1, 2].map((i) => (
        <Card key={i} className="rounded-2xl border-[hsl(var(--md-outline-variant)/0.5)] bg-[hsl(var(--md-surface-container-low))]">
          <CardContent className="flex flex-col gap-3 p-4 md:flex-row md:items-center">
            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="flex flex-wrap gap-2">
                <Skeleton className="h-5 w-20 rounded-full" />
                <Skeleton className="h-5 w-16 rounded-full" />
                <Skeleton className="h-5 w-28 rounded-full" />
              </div>
              <Skeleton className="h-5 w-2/3 max-w-md" />
              <Skeleton className="h-4 w-1/2 max-w-sm" />
            </div>
            <div className="flex gap-2">
              <Skeleton className="h-11 w-16 rounded-xl sm:h-9" />
              <Skeleton className="h-11 w-20 rounded-xl sm:h-9" />
              <Skeleton className="h-11 w-11 rounded-full sm:h-9 sm:w-9" />
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export function NewsListTable({
  items,
  selected,
  onToggleSelect,
  onEdit,
  onClone,
  onAction,
  loading = false,
  emptyTitle = 'No announcements here',
  emptyHint,
  onCreate,
  onClearSearch,
}: {
  items: NewsItem[];
  selected?: Set<string>;
  onToggleSelect?: (id: string) => void;
  onEdit: (item: NewsItem) => void;
  onClone: (item: NewsItem) => void;
  onAction: (action: string, id: string) => Promise<void>;
  /** True while the first fetch after login is in flight (list still empty). */
  loading?: boolean;
  emptyTitle?: string;
  emptyHint?: string;
  onCreate?: () => void;
  /** When set (a search is active), this replaces the create button: the
      next action for a no-match search is clearing it, not creating. */
  onClearSearch?: () => void;
}) {
  if (loading && items.length === 0) return <LoadingRows />;

  if (items.length === 0) {
    return (
      <Card className="rounded-2xl border-[hsl(var(--md-outline-variant)/0.5)] bg-[hsl(var(--md-surface-container-low))]">
        <CardContent className="grid place-items-center gap-2 p-6 text-center sm:p-10">
          <p className="text-[15px] font-bold">{emptyTitle}</p>
          {emptyHint ? <p className="max-w-md text-[13px] leading-snug text-[hsl(var(--md-on-surface-variant))]">{emptyHint}</p> : <p className="max-w-md text-[13px] leading-snug text-[hsl(var(--md-on-surface-variant))]">Nothing matches this view right now. Switch filter above, or create a new announcement to get started.</p>}
          {onClearSearch ? (
            <Button className="mt-2 min-h-11 rounded-xl font-bold sm:min-h-10" onClick={onClearSearch}>
              Clear search
            </Button>
          ) : onCreate ? (
            <Button className="mt-2 min-h-11 rounded-xl font-bold sm:min-h-10" onClick={onCreate}>
              + New announcement
            </Button>
          ) : null}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid gap-3">
      {items.map((n) => {
        const verdict = getVisibilityVerdict(n);
        const checked = selected?.has(n.id) ?? false;
        return (
          <Card
            key={n.id}
            className={`rounded-2xl border-[hsl(var(--md-outline-variant)/0.5)] bg-[hsl(var(--md-surface-container-low))] transition-colors hover:border-[hsl(var(--md-outline-variant))] hover:bg-[hsl(var(--md-surface-container))] ${checked ? 'border-[hsl(var(--md-primary)/0.5)] bg-[hsl(var(--md-primary)/0.07)] ring-1 ring-inset ring-[hsl(var(--md-primary)/0.4)]' : ''}`}
          >
            <CardContent className="flex flex-col gap-3 p-3.5 sm:p-4 md:flex-row md:items-center">
              {onToggleSelect && (
                <label className="flex min-h-11 min-w-11 items-center gap-2 self-start md:justify-center md:self-center">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggleSelect(n.id)}
                    aria-label={`Select ${n.title}`}
                    className="h-5 w-5 shrink-0 accent-[hsl(var(--md-primary))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--md-primary))] focus-visible:ring-offset-2 focus-visible:ring-offset-[hsl(var(--md-surface-container-low))]"
                  />
                  <span className="text-xs font-semibold text-[hsl(var(--md-on-surface-variant))] md:sr-only">Select</span>
                </label>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={n.status === 'published' ? 'default' : n.status === 'archived' ? 'outline' : 'secondary'} className={`rounded-full capitalize ${n.status === 'archived' ? 'border-transparent bg-[hsl(var(--md-surface-container-high))] text-[hsl(var(--md-on-surface-variant))]' : ''}`}>{n.status}</Badge>
                  <Badge variant="outline" className="rounded-full border-transparent capitalize" style={newsPriorityChipStyle(n.priority)}>{n.priority}</Badge>
                  {n.pinned ? <Badge variant="outline" className="rounded-full">Pinned</Badge> : null}
                  {n.notify === false ? <Badge variant="outline" className="rounded-full">Silent</Badge> : null}
                  {n.disappearing ? <Badge variant="outline" className="rounded-full">Disappearing</Badge> : null}
                  {n.actionUrl ? (
                    <Badge variant="outline" className="max-w-[180px] rounded-full" title={`Action: ${n.actionUrl}`}>
                      <span className="min-w-0 truncate">↗ {n.actionLabel || 'Action'}</span>
                    </Badge>
                  ) : null}
                  {verdict.live ? (
                    <Badge className="rounded-full border-transparent bg-[hsl(var(--md-secondary-container))] text-[hsl(var(--md-on-secondary-container))]">Live on /news</Badge>
                  ) : (
                    <Badge variant="outline" className="rounded-full" title={verdict.reason}>
                      {verdict.reason.length > 40 ? `${verdict.reason.slice(0, 40)}…` : verdict.reason}
                    </Badge>
                  )}
                </div>
                <div className="mt-1.5 line-clamp-2 break-words text-[15px] font-bold leading-snug" title={n.title}>{n.title}</div>
                <div className="mt-0.5 break-words text-xs tabular-nums leading-snug text-[hsl(var(--md-on-surface-variant))]" title={`Updated ${n.updatedAt ? new Date(n.updatedAt).toLocaleString() : 'unknown'} local · publish ${n.publishAt ? new Date(n.publishAt).toLocaleString() : 'now'} · expiry ${n.expiresAt ? new Date(n.expiresAt).toLocaleString() : 'never'}`}>
                  {describeTargeting(n)} · {n.frequency}{n.frequency === 'interval' ? `/${n.intervalHours}h` : ''} · updated {n.updatedAt?.slice(0, 16).replace('T', ' ') || 'unknown'}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" className="min-h-11 rounded-xl sm:min-h-9" onClick={() => onEdit(n)}>Edit</Button>
                {n.status !== 'published' ? (
                  <Button size="sm" className="min-h-11 rounded-xl sm:min-h-9" onClick={() => onAction('publish', n.id)}>Publish</Button>
                ) : (
                  <Button size="sm" variant="secondary" className="min-h-11 rounded-xl sm:min-h-9" onClick={() => onAction('unpublish', n.id)}>Unpublish</Button>
                )}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="ml-auto h-11 w-11 rounded-full px-0 sm:h-9 sm:w-9"
                      aria-label={`More actions for ${n.title}`}
                    >
                      <Symbol name="more_vert" size={18} />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" collisionPadding={8} sideOffset={6} className="rounded-xl">
                    <CopyLinkMenuItem id={n.id} />
                    <DropdownMenuItem className="min-h-11 gap-2 sm:min-h-9" onClick={() => onClone(n)}>Clone</DropdownMenuItem>
                    {n.status !== 'archived' ? (
                      <DropdownMenuItem className="min-h-11 gap-2 sm:min-h-9" onClick={() => onAction('archive', n.id)}>Archive</DropdownMenuItem>
                    ) : null}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className="min-h-11 gap-2 text-[hsl(var(--md-error))] focus:bg-[hsl(var(--md-error-container))] focus:text-[hsl(var(--md-on-error-container))] sm:min-h-9"
                      onClick={async () => {
                        if (confirm(`Delete "${n.title}"?`)) await onAction('delete', n.id);
                      }}
                    >
                      Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
