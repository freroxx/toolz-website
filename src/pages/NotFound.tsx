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
    <div className="min-h-screen w-full" style={{ background: "hsl(var(--md-surface))" }}>
      <ControlRailNav />

      <main id="main-content" className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <div
          className="rounded-[32px] p-8 sm:p-10"
          style={{
            background: "hsl(var(--md-surface-container-low))",
            border: "1px solid hsl(var(--md-outline-variant) / 0.55)",
          }}
        >
          <p className="text-sm font-semibold text-primary-ink">404</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-on-surface sm:text-4xl">
            Page not found
          </h1>
          <p className="mt-2 text-sm text-on-surface-variant sm:text-base">
            This route does not exist. Search the {totalTools} tools below or head back home.
          </p>

          <div className="mt-6">
            <label htmlFor="notfound-search" className="sr-only">
              Search Toolz catalog
            </label>
            <div
              className="flex min-h-[46px] items-center gap-2 rounded-[16px] px-3.5"
              style={{
                background: "hsl(var(--md-surface-container-high))",
                border: "1px solid hsl(var(--md-outline-variant) / 0.6)",
              }}
            >
              <Symbol name="search" size={20} className="text-on-surface-variant" />
              <input
                id="notfound-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search tools..."
                className="w-full bg-transparent text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none"
              />
            </div>
          </div>

          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            {matches.map((tool) => (
              <Link
                key={tool.slug}
                to="/#catalog"
                className="flex items-center gap-3 rounded-[16px] p-3 no-underline transition-colors hover:bg-surface-container-high"
                style={{ background: "hsl(var(--md-surface-container))" }}
              >
                <span
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-[12px]"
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

          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              to="/"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-[16px] px-5 py-2.5 text-sm font-semibold no-underline"
              style={{
                background: "hsl(var(--md-primary))",
                color: "hsl(var(--md-on-primary))",
              }}
            >
              <Symbol name="home" size={18} />
              <span>Return home</span>
            </Link>
            <Link
              to="/downloads"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-[16px] px-5 py-2.5 text-sm font-semibold no-underline"
              style={{
                background: "hsl(var(--md-surface-container-high))",
                color: "hsl(var(--md-on-surface))",
              }}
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
