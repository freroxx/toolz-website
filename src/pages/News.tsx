import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import ControlRailNav from "@/components/landing/ControlRailNav";
import ColophonFooter from "@/components/landing/ColophonFooter";
import { usePublicNews, formatNewsDate } from "@/hooks/usePublicNews";
import { isSafeWebHref, newsPriorityChipStyle } from "@/lib/newsStyle";
import { Symbol } from "@/components/ui/Symbol";
import { NewsBody } from "@/components/news/NewsBody";

const FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface";
const PRESS =
  "transition-[background-color,color,transform] duration-200 ease-out active:scale-[0.97] motion-reduce:active:scale-100";

/** Cover image with reserved space; hides itself if the host is unreachable. */
const NewsImage = ({ src, alt }: { src: string; alt: string }) => {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <div className="aspect-video overflow-hidden rounded-[20px] border border-outline-variant/40 bg-surface-container-high">
      <img
        src={src}
        alt={alt}
        width={1200}
        height={675}
        loading="lazy"
        onError={() => setFailed(true)}
        className="h-full w-full object-cover"
      />
    </div>
  );
};

const PRIORITIES = ["all", "feature", "fix", "info", "promo", "critical"] as const;

const News = () => {
  const { items: rawItems, loading: isLoading, unavailable: isError, refreshing, refresh: refetch } = usePublicNews();
  const [filter, setFilter] = useState<(typeof PRIORITIES)[number]>("all");
  const { hash } = useLocation();
  const scrolledToHash = useRef<string>("");
  // Deep-link id the user has since filtered away from. The scroll effect
  // keys off rawItems identity, so a later poll refresh would otherwise
  // suddenly jump the page to a target the user deliberately hid.
  const hashAbandonedFor = useRef<string>("");

  // Deep links from the home teaser (/news#news-<id>): scroll once the target
  // article exists in the rendered feed.
  useEffect(() => {
    const id = hash.replace(/^#/, "");
    if (!id || scrolledToHash.current === id || hashAbandonedFor.current === id) return;
    const el = document.getElementById(id);
    if (el) {
      scrolledToHash.current = id;
      el.scrollIntoView({ block: "start" });
    }
  }, [hash, rawItems]);

  const items = useMemo(() => {
    if (filter === "all") return rawItems;
    return rawItems.filter((i) => i.priority === filter);
  }, [rawItems, filter]);

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of rawItems) map.set(item.priority, (map.get(item.priority) ?? 0) + 1);
    return map;
  }, [rawItems]);

  // Filtering interacts with a pending deep link two ways: if the new filter
  // hides the target, abandon the auto-scroll (a later poll must not jump);
  // if it reveals the target, scroll once the filtered list has committed.
  const handleFilter = (next: (typeof PRIORITIES)[number]) => {
    setFilter(next);
    const id = hash.replace(/^#/, "");
    if (!id || scrolledToHash.current === id) return;
    const target = rawItems.find((i) => `news-${i.id}` === id);
    if (!target) {
      // The rail is clickable while the initial load is still pending and
      // rawItems is empty then: abandoning now would lose the deep link
      // permanently. Once loaded, the scroll effect and later filter clicks
      // handle the target without this abandon.
      if (!isLoading) hashAbandonedFor.current = id;
      return;
    }
    if (next !== "all" && target.priority !== next) {
      hashAbandonedFor.current = id;
      return;
    }
    hashAbandonedFor.current = "";
    requestAnimationFrame(() => {
      if (scrolledToHash.current === id || hashAbandonedFor.current === id) return;
      const el = document.getElementById(id);
      if (el) {
        scrolledToHash.current = id;
        el.scrollIntoView({ block: "start" });
      } else {
        hashAbandonedFor.current = id;
      }
    });
  };

  return (
    <div className="min-h-screen w-full bg-surface font-sans text-on-surface">
      <ControlRailNav />

      <main id="main-content" className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14 lg:py-16">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-3xl font-extrabold leading-tight tracking-tight text-balance text-on-surface sm:text-4xl">
              News and changelog
            </h1>
            <p className="mt-2.5 max-w-xl text-pretty text-sm leading-relaxed text-on-surface-variant sm:text-base">
              The same announcements feed synced into the Toolz Android app.
            </p>
          </div>

          <a
            href="/api/news-rss"
            className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-full border border-outline-variant/60 bg-surface-container px-5 py-2 text-sm font-medium text-on-surface no-underline [@media(hover:hover)]:hover:bg-surface-container-high ${FOCUS} ${PRESS}`}
          >
            <Symbol name="rss_feed" size={18} />
            <span>RSS feed</span>
          </a>
        </div>

        {/* Filter rail */}
        <div
          role="group"
          aria-label="Filter news by type"
          className="fade-edge-x -mx-4 mt-6 flex gap-1.5 overflow-x-auto px-4 pb-2 pt-1.5 [scrollbar-width:none] sm:-mx-6 sm:px-6 [&::-webkit-scrollbar]:hidden"
        >
          {PRIORITIES.map((p) => {
            const active = filter === p;
            const count = p === "all" ? rawItems.length : (counts.get(p) ?? 0);
            return (
              <button
                key={p}
                type="button"
                aria-pressed={active}
                onClick={() => handleFilter(p)}
                className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium capitalize ${FOCUS} ${PRESS} ${
                  active
                    ? "bg-primary-container text-on-primary-container"
                    : "bg-surface-container text-on-surface-variant [@media(hover:hover)]:hover:bg-surface-container-high [@media(hover:hover)]:hover:text-on-surface"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`grid shrink-0 overflow-hidden transition-[width,opacity] duration-200 ease-out motion-reduce:transition-none ${
                    active ? "w-4 opacity-100" : "w-0 opacity-0"
                  }`}
                >
                  <Symbol name="check" size={16} />
                </span>
                {p}
                {count > 0 && (
                  <span className="text-xs tabular-nums">{count}</span>
                )}
              </button>
            );
          })}
        </div>

        <div className="mt-5 sm:mt-6">
          {isLoading ? (
            <>
              <p className="sr-only">Loading announcements</p>
              <div
                className="divide-y divide-outline-variant/40 overflow-hidden rounded-[28px] border border-outline-variant/55 bg-surface-container-low"
                aria-hidden="true"
              >
                {[0, 1, 2].map((n) => (
                  <div key={n} className="space-y-3 p-6 sm:p-8">
                    <div className="flex items-center justify-between">
                      <div className="h-6 w-16 animate-pulse rounded-full bg-surface-container-high" />
                      <div className="h-4 w-20 animate-pulse rounded-full bg-surface-container-high" />
                    </div>
                    <div className="h-6 w-2/3 animate-pulse rounded-full bg-surface-container-high" />
                    <div className="space-y-2 pt-1">
                      <div className="h-4 w-full animate-pulse rounded-full bg-surface-container-high" />
                      <div className="h-4 w-5/6 animate-pulse rounded-full bg-surface-container-high" />
                      <div className="h-4 w-3/5 animate-pulse rounded-full bg-surface-container-high" />
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : isError ? (
            <div className="flex flex-col gap-5 rounded-[28px] bg-surface-container-low px-6 py-8 sm:flex-row sm:items-center sm:justify-between sm:p-8">
              <div className="flex items-start gap-4">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-error-container text-on-error-container">
                  <Symbol name="error" size={22} />
                </span>
                <div>
                  <h2 className="font-display text-lg font-bold text-on-surface">
                    Could not load news
                  </h2>
                  <p className="mt-1 max-w-md text-sm leading-relaxed text-on-surface-variant">
                    The news endpoint returned an error. Retry in a moment.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => refetch()}
                disabled={refreshing}
                className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 self-start rounded-full bg-primary px-5 py-2 text-sm font-semibold text-on-primary disabled:cursor-not-allowed disabled:opacity-60 sm:self-center ${FOCUS} ${PRESS}`}
              >
                <Symbol
                  name="refresh"
                  size={18}
                  className={refreshing ? "animate-spin motion-reduce:animate-none" : undefined}
                />
                <span>{refreshing ? "Retrying…" : "Retry"}</span>
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-[28px] bg-surface-container-low px-6 py-12 text-center sm:py-16">
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-secondary-container text-on-secondary-container">
                <Symbol name="rss_feed" size={22} />
              </span>
              <h2 className="mt-4 font-display text-lg font-bold text-on-surface">
                {filter === "all" ? "No announcements yet" : `No ${filter} announcements`}
              </h2>
              <p className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-on-surface-variant">
                {filter === "all"
                  ? "Nothing has been published yet. Check back soon."
                  : "Nothing matches this filter right now."}
              </p>
              {filter !== "all" && (
                <button
                  type="button"
                  onClick={() => handleFilter("all")}
                  className={`mt-5 inline-flex min-h-[44px] items-center rounded-full bg-primary px-5 py-2 text-sm font-semibold text-on-primary ${FOCUS} ${PRESS}`}
                >
                  Show all announcements
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-outline-variant/40 overflow-hidden rounded-[24px] border border-outline-variant/55 bg-surface-container-low sm:rounded-[28px]">
              {items.map((item) => (
                <article
                  key={item.id}
                  id={`news-${item.id}`}
                  className="scroll-mt-24 p-5 sm:p-8"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      style={newsPriorityChipStyle(item.priority)}
                      className="inline-flex h-6 shrink-0 items-center rounded-full px-2.5 text-xs font-semibold capitalize"
                    >
                      {item.priority}
                    </span>
                    {formatNewsDate(item.createdAt) ? (
                      <time
                        dateTime={item.createdAt}
                        className="shrink-0 text-xs tabular-nums text-on-surface-variant"
                      >
                        {formatNewsDate(item.createdAt)}
                      </time>
                    ) : null}
                  </div>

                  <h2 className="mt-3.5 text-balance font-display text-xl font-bold leading-snug text-on-surface sm:text-2xl">
                    {item.title}
                  </h2>

                  {item.imageUrl && (
                    <div className="mt-4">
                      <NewsImage key={item.imageUrl} src={item.imageUrl} alt={item.title} />
                    </div>
                  )}

                  <div className="mt-3.5 min-w-0 max-w-[68ch] text-sm leading-relaxed text-on-surface-variant sm:text-[15px]">
                    <NewsBody body={item.body} />
                  </div>

                  {item.actionUrl &&
                    !item.actionUrl.startsWith("toolz://") &&
                    isSafeWebHref(item.actionUrl.trim()) && (
                    <a
                      href={item.actionUrl.trim()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`mt-5 inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-primary px-5 py-2 text-sm font-semibold text-on-primary no-underline [@media(hover:hover)]:hover:bg-primary/90 ${FOCUS} ${PRESS}`}
                    >
                      <span>{item.actionLabel || "Open link"}</span>
                      <Symbol name="open_in_new" size={16} />
                    </a>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      </main>

      <ColophonFooter />
    </div>
  );
};

export default News;
