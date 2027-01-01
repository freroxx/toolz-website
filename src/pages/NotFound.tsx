import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import ControlRailNav from "@/components/landing/ControlRailNav";
import ColophonFooter from "@/components/landing/ColophonFooter";
import { allTools, totalTools } from "@/lib/tools-catalog";
import { Symbol } from "@/components/ui/Symbol";
import {
  ExpressiveCard,
  ExpressiveSearchField,
  MorphingStatusPill,
  ToolzExpressiveButton,
  ToolzTonalExpressiveButton,
} from "@/components/toolz";

const NotFound = () => {
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const { matches, totalMatches } = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return { matches: allTools.slice(0, 6), totalMatches: allTools.length };
    const qSlug = q.replace(/-/g, " ");
    const all = allTools.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.desc.toLowerCase().includes(q) ||
        t.categoryName.toLowerCase().includes(q) ||
        t.slug.replace(/-/g, " ").includes(qSlug),
    );
    return { matches: all.slice(0, 6), totalMatches: all.length };
  }, [query]);

  return (
    <div className="toolz-bg-ambient min-h-screen w-full font-sans text-on-surface">
      <ControlRailNav />

      <main id="main-content" className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
        <ExpressiveCard shape="largeIncreased" className="p-6 sm:p-10">
          <MorphingStatusPill text="404" tone="secondary" />
          <h1 className="mt-4 font-display text-3xl font-extrabold leading-tight tracking-tight text-balance text-on-surface sm:text-4xl">
            Page not found
          </h1>
          <p className="mt-2.5 max-w-lg text-pretty text-sm leading-relaxed text-on-surface-variant sm:text-base">
            That page is not here. The link may have a typo, or the page may have moved. Search the{" "}
            {totalTools} tools below, or jump to a section instead.
          </p>

          <ExpressiveSearchField
            ref={inputRef}
            id="notfound-search"
            label="Search Toolz catalog"
            value={query}
            onChange={setQuery}
            onClear={() => inputRef.current?.focus()}
            placeholder="Search tools"
            containerClassName="mt-6"
          />

          <p aria-live="polite" className="mt-3 text-sm tabular-nums text-on-surface-variant">
            {query.trim()
              ? `${totalMatches} ${totalMatches === 1 ? "tool" : "tools"} match your search${totalMatches > matches.length ? `, showing first ${matches.length}` : ""}`
              : "Start with these tools, or type to search the full catalog."}
          </p>

          {matches.length > 0 ? (
            <div className="mt-5 grid gap-2 sm:grid-cols-2">
              {matches.map((tool) => (
                <Link
                  key={tool.slug}
                  to={`/tools?tool=${tool.slug}`}
                  className="block rounded-[16px] no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <ExpressiveCard
                    compactGlass
                    shape="medium"
                    interactive
                    className="flex min-h-[56px] w-full items-center gap-3 p-3"
                  >
                    <span
                      aria-hidden="true"
                      className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px]"
                      style={{ background: `${tool.accent}22`, color: tool.accent }}
                    >
                      <Symbol name={tool.icon} size={18} />
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-on-surface">{tool.name}</div>
                      <div className="truncate text-xs text-on-surface-variant">{tool.desc}</div>
                    </div>
                  </ExpressiveCard>
                </Link>
              ))}
            </div>
          ) : (
            <ExpressiveCard compactGlass shape="medium" className="mt-5 px-4 py-3.5 text-sm text-on-surface-variant">
              No tools match &ldquo;{query.trim()}&rdquo;. Try a shorter search.
            </ExpressiveCard>
          )}

          <div className="mt-8 flex flex-wrap gap-3">
            <ToolzExpressiveButton asChild size="sm" glass>
              <Link to="/">
                <Symbol name="home" size={18} />
                <span>Return home</span>
              </Link>
            </ToolzExpressiveButton>
            <ToolzTonalExpressiveButton asChild size="sm" glass>
              <Link to="/downloads">
                <Symbol name="download" size={18} />
                <span>Downloads</span>
              </Link>
            </ToolzTonalExpressiveButton>
            <ToolzTonalExpressiveButton asChild size="sm" glass>
              <Link to="/spec">
                <Symbol name="smartphone" size={18} />
                <span>Phone specs</span>
              </Link>
            </ToolzTonalExpressiveButton>
            <ToolzTonalExpressiveButton asChild size="sm" glass>
              <Link to="/news">
                <Symbol name="rss_feed" size={18} />
                <span>News</span>
              </Link>
            </ToolzTonalExpressiveButton>
          </div>
        </ExpressiveCard>
      </main>

      <ColophonFooter />
    </div>
  );
};

export default NotFound;
