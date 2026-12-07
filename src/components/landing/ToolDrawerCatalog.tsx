import { useMemo, useState } from "react";
import { allTools, categories, totalTools, type Tool } from "@/lib/tools-catalog";
import { Symbol } from "@/components/ui/Symbol";

export function ToolDrawerCatalog() {
  const [activeCategory, setActiveCategory] = useState<string>("all");
  const [query, setQuery] = useState<string>("");
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allTools.filter((tool) => {
      if (activeCategory !== "all" && tool.categoryId !== activeCategory) {
        return false;
      }
      if (!q) return true;
      return (
        tool.name.toLowerCase().includes(q) ||
        tool.desc.toLowerCase().includes(q) ||
        tool.categoryName.toLowerCase().includes(q)
      );
    });
  }, [activeCategory, query]);

  const selectedTool: (Tool & { categoryName: string }) | null = useMemo(() => {
    if (!selectedSlug) return null;
    return allTools.find((t) => t.slug === selectedSlug) ?? null;
  }, [selectedSlug]);

  return (
    <section
      id="catalog"
      aria-labelledby="catalog-heading"
      className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:py-20"
    >
      <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 id="catalog-heading" className="text-3xl font-bold tracking-tight text-on-surface sm:text-4xl">
            All {totalTools} dashboard tools
          </h2>
          <p className="mt-2 max-w-2xl text-base text-on-surface-variant">
            Every entry below is exported directly from the Android app catalog. Offline tools
            make zero network requests; network tools connect only when you open and trigger them.
          </p>
        </div>

        {/* Search input */}
        <div className="w-full max-w-sm">
          <label htmlFor="tool-catalog-search" className="sr-only">
            Search {totalTools} tools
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
              id="tool-catalog-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${totalTools} tools...`}
              className="w-full bg-transparent text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="grid h-8 w-8 place-items-center rounded-full text-on-surface-variant hover:bg-surface-container-highest"
              >
                <Symbol name="close" size={18} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Category Control Rail */}
      <div
        role="tablist"
        aria-label="Filter tools by category"
        className="mt-6 flex gap-2 overflow-x-auto pb-2"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeCategory === "all"}
          onClick={() => setActiveCategory("all")}
          className="inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-[32px] px-4 py-2 text-sm font-medium transition-colors"
          style={{
            background:
              activeCategory === "all"
                ? "hsl(var(--md-primary-container))"
                : "hsl(var(--md-surface-container))",
            color:
              activeCategory === "all"
                ? "hsl(var(--md-on-primary-container))"
                : "hsl(var(--md-on-surface-variant))",
          }}
        >
          <span>All</span>
          <span className="opacity-75">({totalTools})</span>
        </button>

        {categories.map((cat) => {
          const active = activeCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveCategory(cat.id)}
              className="inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-[32px] px-4 py-2 text-sm font-medium transition-colors"
              style={{
                background: active
                  ? "hsl(var(--md-primary-container))"
                  : "hsl(var(--md-surface-container))",
                color: active
                  ? "hsl(var(--md-on-primary-container))"
                  : "hsl(var(--md-on-surface-variant))",
              }}
            >
              <Symbol name={cat.icon} size={18} filled={active} />
              <span>{cat.name}</span>
              <span className="opacity-75">({cat.tools.length})</span>
            </button>
          );
        })}
      </div>

      {/* Drawer List + Inspector */}
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,0.8fr)]">
        <div
          className="divide-y overflow-hidden rounded-[28px]"
          style={{
            background: "hsl(var(--md-surface-container-low))",
            border: "1px solid hsl(var(--md-outline-variant) / 0.55)",
          }}
        >
          {filtered.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-base font-medium text-on-surface">
                No tools match "{query}".
              </p>
              <p className="mt-1 text-sm text-on-surface-variant">
                Clear the search or switch back to All categories to browse all {totalTools} tools.
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setActiveCategory("all");
                }}
                className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-[16px] px-4 py-2 text-sm font-semibold"
                style={{
                  background: "hsl(var(--md-primary-container))",
                  color: "hsl(var(--md-on-primary-container))",
                }}
              >
                Reset filters
              </button>
            </div>
          ) : (
            filtered.map((tool) => {
              const selected = selectedSlug === tool.slug;
              return (
                <button
                  key={tool.slug}
                  type="button"
                  onClick={() => setSelectedSlug(selected ? null : tool.slug)}
                  aria-expanded={selected}
                  className="flex w-full min-h-[64px] items-center justify-between gap-4 px-5 py-3.5 text-left transition-colors hover:bg-surface-container"
                  style={{
                    background: selected ? "hsl(var(--md-surface-container-high))" : undefined,
                    borderColor: "hsl(var(--md-outline-variant) / 0.35)",
                  }}
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <span
                      className="grid h-10 w-10 shrink-0 place-items-center rounded-[14px]"
                      style={{
                        background: `${tool.accent}20`,
                        color: tool.accent,
                      }}
                    >
                      <Symbol name={tool.icon} size={20} filled={selected} />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-semibold text-on-surface">
                          {tool.name}
                        </span>
                        {tool.beta && (
                          <span
                            className="rounded-[8px] px-2 py-0.5 text-[11px] font-semibold"
                            style={{
                              background: "hsl(var(--md-tertiary-container))",
                              color: "hsl(var(--md-on-tertiary-container))",
                            }}
                          >
                            Beta
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs text-on-surface-variant">{tool.desc}</p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      className="hidden rounded-[32px] px-2.5 py-1 text-xs font-medium sm:inline-block"
                      style={{
                        background: tool.requiresNetwork
                          ? "hsl(var(--md-secondary-container))"
                          : "hsl(var(--md-surface-container-highest))",
                        color: tool.requiresNetwork
                          ? "hsl(var(--md-on-secondary-container))"
                          : "hsl(var(--md-on-surface-variant))",
                      }}
                    >
                      {tool.requiresNetwork ? "Network on tap" : "Offline"}
                    </span>
                    <Symbol
                      name={selected ? "expand_less" : "chevron_right"}
                      size={20}
                      className="text-on-surface-variant"
                    />
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Sticky Detail Drawer */}
        <aside
          aria-label="Selected tool details"
          className="h-fit rounded-[28px] p-6 lg:sticky lg:top-24"
          style={{
            background: "hsl(var(--md-surface-container))",
            border: "1px solid hsl(var(--md-outline-variant) / 0.55)",
          }}
        >
          {selectedTool ? (
            <div>
              <div className="flex items-center gap-3">
                <span
                  className="grid h-12 w-12 place-items-center rounded-[16px]"
                  style={{
                    background: `${selectedTool.accent}24`,
                    color: selectedTool.accent,
                  }}
                >
                  <Symbol name={selectedTool.icon} size={24} filled />
                </span>
                <div>
                  <h3 className="text-lg font-bold text-on-surface">{selectedTool.name}</h3>
                  <p className="text-xs text-on-surface-variant">{selectedTool.categoryName}</p>
                </div>
              </div>

              <p className="mt-4 text-sm leading-relaxed text-on-surface-variant">
                {selectedTool.desc}
              </p>

              <dl
                className="mt-5 space-y-2.5 border-t pt-4 text-xs"
                style={{ borderColor: "hsl(var(--md-outline-variant) / 0.4)" }}
              >
                <div className="flex items-center justify-between">
                  <dt className="text-on-surface-variant">Network behaviour</dt>
                  <dd className="font-semibold text-on-surface">
                    {selectedTool.requiresNetwork ? "Only when triggered" : "100% offline"}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-on-surface-variant">App route</dt>
                  <dd className="font-mono text-on-surface">{selectedTool.route}</dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-on-surface-variant">Release status</dt>
                  <dd className="font-semibold text-on-surface">
                    {selectedTool.beta ? "Beta" : "Stable"}
                  </dd>
                </div>
              </dl>
            </div>
          ) : (
            <div>
              <Symbol name="touch_app" size={28} className="text-on-surface-variant" />
              <h3 className="mt-3 text-base font-semibold text-on-surface">
                Select any tool to inspect
              </h3>
              <p className="mt-1.5 text-sm text-on-surface-variant">
                Pick a row from the list to see its category, network behaviour, and internal app
                route.
              </p>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}

export default ToolDrawerCatalog;
