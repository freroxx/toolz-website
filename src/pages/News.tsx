import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import ControlRailNav from "@/components/landing/ControlRailNav";
import ColophonFooter from "@/components/landing/ColophonFooter";
import { usePublicNews } from "@/hooks/usePublicNews";
import { Symbol } from "@/components/ui/Symbol";
import { NewsBody } from "@/components/news/NewsBody";

/** Cover image with reserved space; hides itself if the host is unreachable. */
const NewsImage = ({ src, alt }: { src: string; alt: string }) => {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <div
      className="overflow-hidden rounded-[20px]"
      style={{ background: "hsl(var(--md-surface-container-high))", aspectRatio: "16 / 9" }}
    >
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
  const { items: rawItems, loading: isLoading, unavailable: isError, refresh: refetch } = usePublicNews();
  const [filter, setFilter] = useState<(typeof PRIORITIES)[number]>("all");
  const { hash } = useLocation();
  const scrolledToHash = useRef<string>("");

  // Deep links from the home teaser (/news#<id>): scroll once the target
  // article exists in the rendered feed.
  useEffect(() => {
    const id = hash.replace(/^#/, "");
    if (!id || scrolledToHash.current === id) return;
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

  return (
    <div className="min-h-screen w-full" style={{ background: "hsl(var(--md-surface))" }}>
      <ControlRailNav />

      <main id="main-content" className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:py-16">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-on-surface sm:text-4xl">
              News and changelog
            </h1>
            <p className="mt-2 text-sm text-on-surface-variant sm:text-base">
              The same announcements feed synced into the Toolz Android app.
            </p>
          </div>

          <a
            href="/api/news-rss"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-[16px] px-4 py-2 text-sm font-medium no-underline"
            style={{
              background: "hsl(var(--md-surface-container))",
              color: "hsl(var(--md-on-surface))",
            }}
          >
            <Symbol name="rss_feed" size={18} />
            <span>RSS feed</span>
          </a>
        </div>

        {/* Filter rail */}
        <div
          role="tablist"
          aria-label="Filter news by type"
          className="fade-edge-x mt-6 flex gap-1.5 overflow-x-auto pb-2"
        >
          {PRIORITIES.map((p) => {
            const active = filter === p;
            return (
              <button
                key={p}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(p)}
                className="min-h-[40px] shrink-0 rounded-[32px] px-4 py-1.5 text-sm font-medium capitalize"
                style={{
                  background: active
                    ? "hsl(var(--md-primary-container))"
                    : "hsl(var(--md-surface-container))",
                  color: active
                    ? "hsl(var(--md-on-primary-container))"
                    : "hsl(var(--md-on-surface-variant))",
                }}
              >
                {p}
              </button>
            );
          })}
        </div>

        <div className="mt-6 space-y-4">
          {isLoading ? (
            <div
              className="rounded-[28px] p-8 text-sm text-on-surface-variant"
              style={{ background: "hsl(var(--md-surface-container-low))" }}
            >
              Loading announcements from /api/news...
            </div>
          ) : isError ? (
            <div
              className="flex flex-wrap items-center justify-between gap-4 rounded-[28px] p-8"
              style={{ background: "hsl(var(--md-surface-container-low))" }}
            >
              <div>
                <h2 className="text-base font-semibold text-on-surface">
                  Could not load news
                </h2>
                <p className="mt-1 text-sm text-on-surface-variant">
                  The news endpoint returned an error. Retry in a moment.
                </p>
              </div>
              <button
                type="button"
                onClick={() => refetch()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-[16px] px-4 py-2 text-sm font-semibold"
                style={{
                  background: "hsl(var(--md-primary-container))",
                  color: "hsl(var(--md-on-primary-container))",
                }}
              >
                <Symbol name="refresh" size={18} />
                <span>Retry</span>
              </button>
            </div>
          ) : items.length === 0 ? (
            <div
              className="rounded-[28px] p-8 text-sm text-on-surface-variant"
              style={{ background: "hsl(var(--md-surface-container-low))" }}
            >
              {filter === "all"
                ? "No announcements published yet."
                : `No "${filter}" announcements found. Switch back to All to see everything.`}
            </div>
          ) : (
            <div
              className="divide-y overflow-hidden rounded-[28px]"
              style={{
                background: "hsl(var(--md-surface-container-low))",
                border: "1px solid hsl(var(--md-outline-variant) / 0.55)",
              }}
            >
              {items.map((item) => (
                <article
                  key={item.id}
                  id={item.id}
                  className="p-6 sm:p-8"
                  style={{ borderColor: "hsl(var(--md-outline-variant) / 0.4)" }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className="rounded-[8px] px-2.5 py-0.5 text-xs font-semibold capitalize"
                      style={{
                        background: "hsl(var(--md-surface-container-high))",
                        color: "hsl(var(--md-on-surface-variant))",
                      }}
                    >
                      {item.priority}
                    </span>
                    <time dateTime={item.createdAt} className="text-xs text-on-surface-variant">
                      {new Date(item.createdAt).toLocaleDateString("en-US", {
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                      })}
                    </time>
                  </div>

                  <h2 className="mt-3 text-xl font-bold text-on-surface">{item.title}</h2>

                  {item.imageUrl && (
                    <div className="mt-4">
                      <NewsImage src={item.imageUrl} alt={item.title} />
                    </div>
                  )}

                  <div className="mt-3 text-sm leading-relaxed text-on-surface-variant sm:text-base">
                    <NewsBody body={item.body} />
                  </div>

                  {item.actionUrl && !item.actionUrl.startsWith("toolz://") && (
                    <a
                      href={item.actionUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-4 inline-flex min-h-[40px] items-center gap-1.5 rounded-[14px] px-4 py-2 text-xs font-semibold no-underline"
                      style={{
                        background: "hsl(var(--md-primary-container))",
                        color: "hsl(var(--md-on-primary-container))",
                      }}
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
