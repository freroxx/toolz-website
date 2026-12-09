import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import ControlRailNav from "@/components/landing/ControlRailNav";
import ColophonFooter from "@/components/landing/ColophonFooter";
import { allTools, totalTools } from "@/lib/tools-catalog";
import { Symbol } from "@/components/ui/Symbol";

const NotFound = () => {
  const [query, setQuery] = useState("");

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allTools.slice(0, 6);
    return allTools
      .filter(
        (t) =>
          t.name.toLowerCase().includes(q) ||
          t.desc.toLowerCase().includes(q) ||
          t.categoryName.toLowerCase().includes(q),
      )
      .slice(0, 6);
  }, [query]);

  return (
    <div className="min-h-screen w-full bg-surface font-sans text-on-surface">
      <ControlRailNav />

      <main id="main-content" className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
        <div className="rounded-[28px] border border-outline-variant/55 bg-surface-container-low p-6 sm:rounded-[32px] sm:p-10">
          <p className="inline-flex h-8 items-center rounded-full bg-secondary-container px-3.5 text-sm font-semibold tabular-nums text-on-secondary-container">
            404
          </p>
          <h1 className="mt-4 font-display text-3xl font-extrabold leading-tight tracking-tight text-balance text-on-surface sm:text-4xl">
            Page not found
          </h1>
          <p className="mt-2.5 max-w-lg text-pretty text-sm leading-relaxed text-on-surface-variant sm:text-base">
            This route does not exist. Search the {totalTools} tools below or head back home.
          </p>

          <div className="mt-6">
            <label htmlFor="notfound-search" className="sr-only">
              Search Toolz catalog
            </label>
            <div className="flex h-12 items-center gap-2.5 rounded-full border border-outline-variant/60 bg-surface-container-high px-4 transition-shadow duration-200 focus-within:ring-2 focus-within:ring-primary">
              <Symbol name="search" size={20} className="shrink-0 text-on-surface-variant" />
              <input
                id="notfound-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search tools"
                enterKeyHint="search"
                autoComplete="off"
                className="w-full min-w-0 bg-transparent text-[16px] text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
              />
            </div>
          </div>

          {query.trim() && (
            <p className="sr-only" aria-live="polite">
              {matches.length} {matches.length === 1 ? "tool" : "tools"} shown
            </p>
          )}

          {matches.length > 0 ? (
            <div className="mt-5 grid gap-2 sm:grid-cols-2">
              {matches.map((tool) => (
                <Link
                  key={tool.slug}
                  to="/#catalog"
                  className="flex min-h-[56px] items-center gap-3 rounded-[16px] bg-surface-container p-3 no-underline transition-[background-color,transform] duration-200 ease-out hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface-container-low active:scale-[0.99] motion-reduce:active:scale-100"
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
                </Link>
              ))}
            </div>
          ) : (
            <p className="mt-5 rounded-[16px] bg-surface-container px-4 py-3.5 text-sm text-on-surface-variant">
              No tools match &ldquo;{query.trim()}&rdquo;. Try a shorter search.
            </p>
          )}

          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              to="/"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-on-primary no-underline transition-[background-color,transform] duration-200 ease-out hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface active:scale-[0.97] motion-reduce:active:scale-100"
            >
              <Symbol name="home" size={18} />
              <span>Return home</span>
            </Link>
            <Link
              to="/downloads"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-surface-container-high px-5 py-2.5 text-sm font-semibold text-on-surface no-underline transition-[background-color,transform] duration-200 ease-out hover:bg-surface-container-highest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface active:scale-[0.97] motion-reduce:active:scale-100"
            >
              <Symbol name="download" size={18} />
              <span>Downloads</span>
            </Link>
          </div>
        </div>
      </main>

      <ColophonFooter />
    </div>
  );
};

export default NotFound;
