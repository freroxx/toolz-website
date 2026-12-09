import { Link } from "react-router-dom";
import { usePublicNews } from "@/hooks/usePublicNews";
import { Symbol } from "@/components/ui/Symbol";
import { stripMarkdown } from "@/lib/stripMarkdown";

export function NewsTeaserSection() {
  const { items: rawItems, loading: isLoading, unavailable: isError, refresh: refetch } = usePublicNews();
  const items = rawItems.slice(0, 3);

  return (
    <section
      aria-labelledby="news-teaser-heading"
      className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:py-16"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="news-teaser-heading" className="scroll-mt-28 text-2xl font-bold tracking-tight text-on-surface sm:text-3xl">
            Latest news
          </h2>
          <p className="mt-1 text-sm text-on-surface-variant">
            The same feed shown inside Toolz on Android.
          </p>
        </div>
        <Link
          to="/news"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[16px] px-4 py-2 text-sm font-medium no-underline"
          style={{
            background: "hsl(var(--md-surface-container))",
            color: "hsl(var(--md-on-surface))",
          }}
        >
          <span>All news</span>
          <Symbol name="chevron_right" size={18} />
        </Link>
      </div>

      <div
        className="mt-6 divide-y overflow-hidden rounded-[28px]"
        style={{
          background: "hsl(var(--md-surface-container-low))",
          border: "1px solid hsl(var(--md-outline-variant) / 0.55)",
        }}
      >
        {isLoading ? (
          <div className="px-6 py-8 text-sm text-on-surface-variant">
            Loading announcements from /api/news...
          </div>
        ) : isError ? (
          <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-8">
            <p className="text-sm text-on-surface-variant">
              Could not load the news feed right now.
            </p>
            <button
              type="button"
              onClick={() => refetch()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[16px] px-4 py-2 text-sm font-semibold"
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
          <div className="px-6 py-8 text-sm text-on-surface-variant">
            No announcements published yet.
          </div>
        ) : (
          items.map((item) => (
            <Link
              key={item.id}
              to={`/news#news-${item.id}`}
              className="flex flex-col justify-between gap-2 px-6 py-5 no-underline transition-colors hover:bg-surface-container sm:flex-row sm:items-center"
              style={{ borderColor: "hsl(var(--md-outline-variant) / 0.4)" }}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="rounded-[8px] px-2 py-0.5 text-xs font-medium capitalize" style={{ background: "hsl(var(--md-surface-container-high))", color: "hsl(var(--md-on-surface-variant))" }}>
                    {item.priority}
                  </span>
                  <h3 className="truncate text-base font-semibold text-on-surface">
                    {item.title}
                  </h3>
                </div>
                <p className="mt-1 line-clamp-1 text-sm text-on-surface-variant">
                  {stripMarkdown(item.body).replace(/\n/g, " ")}
                </p>
              </div>
              <time
                dateTime={item.createdAt}
                className="shrink-0 text-xs text-on-surface-variant"
              >
                {new Date(item.createdAt).toLocaleDateString("en-US", {
                  year: "numeric",
                  month: "short",
                  day: "numeric",
                })}
              </time>
            </Link>
          ))
        )}
      </div>
    </section>
  );
}

export default NewsTeaserSection;
