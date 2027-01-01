import { Link } from "react-router-dom";
import { usePublicNews } from "@/hooks/usePublicNews";
import { Symbol } from "@/components/ui/Symbol";
import { stripMarkdown } from "@/lib/stripMarkdown";
import {
  ExpressiveCard,
  ExpressiveStateSurface,
  MorphingStatusPill,
  ToolzTonalExpressiveButton,
} from "@/components/toolz";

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
        <ToolzTonalExpressiveButton asChild size="sm" glass>
          <Link to="/news">
            <span>All news</span>
            <Symbol name="chevron_right" size={18} />
          </Link>
        </ToolzTonalExpressiveButton>
      </div>

      <ExpressiveCard shape="extraLarge" className="mt-6 divide-y divide-outline-variant/35">
        {isLoading ? (
          <ExpressiveStateSurface
            isLoading
            glass="none"
            className="border-0 bg-transparent"
            title="Loading announcements"
            description="Fetching latest updates from /api/news."
          />
        ) : isError ? (
          <ExpressiveStateSurface
            isError
            icon="cloud_off"
            title="Could not load the news feed"
            description="Retry in a moment to fetch recent updates."
            actionLabel="Retry"
            onAction={() => refetch()}
          />
        ) : items.length === 0 ? (
          <ExpressiveStateSurface
            icon="newspaper"
            title="No announcements published yet"
            description="Updates synced to the Android app will appear here."
          />
        ) : (
          items.map((item) => (
            <Link
              key={item.id}
              to={`/news#news-${item.id}`}
              className="flex flex-col justify-between gap-2 px-6 py-5 no-underline transition-colors hover:bg-surface-container sm:flex-row sm:items-center"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2.5">
                  <MorphingStatusPill
                    text={item.priority}
                    tone={item.priority === "critical" ? "error" : item.priority === "feature" ? "primary" : "neutral"}
                    className="capitalize"
                  />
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
                className="shrink-0 text-xs tabular-nums text-on-surface-variant"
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
      </ExpressiveCard>
    </section>
  );
}

export default NewsTeaserSection;
