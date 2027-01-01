import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import ControlRailNav from "@/components/landing/ControlRailNav";
import ColophonFooter from "@/components/landing/ColophonFooter";
import { usePublicNews, formatNewsDate } from "@/hooks/usePublicNews";
import { isSafeWebHref } from "@/lib/newsStyle";
import { Symbol } from "@/components/ui/Symbol";
import { NewsBody } from "@/components/news/NewsBody";
import {
  ExpressiveCard,
  ExpressiveShapeMorphChip,
  ExpressiveStateSurface,
  FadingEdgeScroll,
  MorphingStatusPill,
  ToolzExpressiveButton,
  ToolzOutlinedExpressiveButton,
} from "@/components/toolz";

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
    <div className="toolz-bg-ambient min-h-screen w-full font-sans text-on-surface">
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

          <ToolzOutlinedExpressiveButton asChild size="sm" glass>
            <a href="/api/news-rss">
              <Symbol name="rss_feed" size={18} />
              <span>RSS feed</span>
            </a>
          </ToolzOutlinedExpressiveButton>
        </div>

        {/* Filter rail with scroll-aware horizontal fading edges */}
        <FadingEdgeScroll axis="x" edgeSize={18} className="-mx-4 mt-6 px-4 pb-2 pt-1.5 sm:-mx-6 sm:px-6">
          <div role="group" aria-label="Filter news by type" className="flex items-center gap-2">
            {PRIORITIES.map((p) => {
              const active = filter === p;
              const count = p === "all" ? rawItems.length : (counts.get(p) ?? 0);
              return (
                <ExpressiveShapeMorphChip
                  key={p}
                  selected={active}
                  label={<span className="capitalize">{p}</span>}
                  count={count}
                  onClick={() => handleFilter(p)}
                />
              );
            })}
          </div>
        </FadingEdgeScroll>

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
            <ExpressiveStateSurface
              isError
              icon="error"
              title="Could not load news"
              description="The news endpoint returned an error. Retry in a moment."
              actionLabel={refreshing ? "Retrying" : "Retry"}
              onAction={() => refetch()}
            />
          ) : items.length === 0 ? (
            <ExpressiveStateSurface
              icon="rss_feed"
              title={filter === "all" ? "No announcements yet" : `No ${filter} announcements`}
              description={
                filter === "all"
                  ? "Nothing has been published yet. Check back soon."
                  : "Nothing matches this filter right now."
              }
              actionLabel={filter !== "all" ? "Show all announcements" : undefined}
              onAction={filter !== "all" ? () => handleFilter("all") : undefined}
            />
          ) : (
            <ExpressiveCard shape="extraLarge" className="divide-y divide-outline-variant/40">
              {items.map((item) => (
                <article
                  key={item.id}
                  id={`news-${item.id}`}
                  className="scroll-mt-24 p-5 sm:p-8"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <MorphingStatusPill
                      text={item.priority}
                      tone={
                        item.priority === "critical"
                          ? "error"
                          : item.priority === "feature"
                            ? "primary"
                            : item.priority === "fix"
                              ? "secondary"
                              : item.priority === "promo"
                                ? "tertiary"
                                : "neutral"
                      }
                      className="capitalize"
                    />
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
                    <ToolzExpressiveButton asChild size="sm" glass className="mt-5">
                      <a
                        href={item.actionUrl.trim()}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <span>{item.actionLabel || "Open link"}</span>
                        <Symbol name="open_in_new" size={16} />
                      </a>
                    </ToolzExpressiveButton>
                  )}
                </article>
              ))}
            </ExpressiveCard>
          )}
        </div>
      </main>

      <ColophonFooter />
    </div>
  );
};

export default News;
