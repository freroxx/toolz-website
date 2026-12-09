import { useMemo, useRef, useState, type MouseEvent } from "react";
import { m, useReducedMotion } from "framer-motion";
import { allTools, categories, totalTools } from "@/lib/tools-catalog";
import { Symbol } from "@/components/ui/Symbol";
import { ExpressiveReveal } from "@/components/expressive/ExpressiveReveal";
import { DASH_MOTION } from "@/lib/motion";

function matchesToolQuery(
  tool: { name: string; desc: string; categoryName: string },
  q: string,
) {
  return (
    tool.name.toLowerCase().includes(q) ||
    tool.desc.toLowerCase().includes(q) ||
    tool.categoryName.toLowerCase().includes(q)
  );
}

/**
 * The full tool directory, always visible: search, category filters, the
 * 51-tool list synced from the app manifest, and an inspector for the
 * selected tool. No collapsed drawer to discover.
 */
export function ToolDrawerCatalog() {
  const [activeCategory, setActiveCategory] = useState<string>("all");
  const [query, setQuery] = useState<string>("");
  const [selectedSlug, setSelectedSlug] = useState<string | null>(() => allTools[0]?.slug ?? null);
  const inspectorRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const reduceMotion = useReducedMotion();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allTools.filter((tool) => {
      if (activeCategory !== "all" && tool.categoryId !== activeCategory) {
        return false;
      }
      if (!q) return true;
      return matchesToolQuery(tool, q);
    });
  }, [activeCategory, query]);

  // Pick the first tool visible under the new category and the current
  // search, so an explicit filter click never stores a hidden selection.
  // The override lets Reset clear the query and the selection together.
  const chooseCategory = (catId: string, queryOverride?: string) => {
    setActiveCategory(catId);
    const q = (queryOverride ?? query).trim().toLowerCase();
    const first = allTools.find((tool) => {
      if (catId !== "all" && tool.categoryId !== catId) return false;
      if (!q) return true;
      return matchesToolQuery(tool, q);
    });
    setSelectedSlug(first?.slug ?? null);
  };

  // The inspector follows the first visible result when a search or filter
  // hides the picked tool, so the preview never contradicts the list. An
  // empty result set previews nothing rather than a stale pick.
  const inspectorTool = filtered.find((t) => t.slug === selectedSlug) ?? filtered[0] ?? null;

  const chooseTool = (slug: string, event: MouseEvent<HTMLButtonElement>) => {
    setSelectedSlug(slug);
    // Keyboard activation reports detail 0: keep focus and scroll position
    // in the list instead of travelling to the inspector mid-tabbing.
    if (event.detail === 0) return;
    // On small screens the inspector sits below the list; align it to the
    // top (scroll-mt clears the header) so the tap lands intentionally.
    if (window.matchMedia("(max-width: 1023px)").matches) {
      const inspector = inspectorRef.current;
      if (!inspector) return;
      // Already fully visible after a tap near the end of the list: scrolling
      // it to the top would move the page for no benefit.
      const rect = inspector.getBoundingClientRect();
      if (rect.top >= 0 && rect.bottom <= window.innerHeight) return;
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      inspector.scrollIntoView({
        behavior: reduceMotion ? "auto" : "smooth",
        block: "start",
      });
    }
  };

  return (
    <section
      id="catalog"
      tabIndex={-1}
      aria-labelledby="catalog-heading"
      className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 focus:outline-none sm:px-6 lg:py-24"
    >
      <ExpressiveReveal>
        <div>
          <h2
            id="catalog-heading"
            className="text-balance text-3xl font-extrabold leading-tight tracking-tight text-on-surface sm:text-4xl"
          >
            <span className="tabular-nums">{totalTools}</span> tools, one dashboard.
          </h2>
          <p className="mt-3 max-w-2xl text-pretty text-base leading-relaxed text-on-surface-variant">
            The full catalog, synced from the app. Pick any tool to see what it does and whether
            it ever touches the network.
          </p>
        </div>
      </ExpressiveReveal>

      {/* Search and filters */}
      <ExpressiveReveal delay={0.05}>
        <div className="mt-8 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div
            role="group"
            aria-label="Filter tools by category"
            className="fade-edge-x scrollbar-none -mx-4 flex gap-1.5 overflow-x-auto px-4 py-1 sm:mx-0 sm:px-2"
          >
            <button
              type="button"
              aria-pressed={activeCategory === "all"}
              onClick={() => chooseCategory("all")}
              className={`min-h-[44px] shrink-0 rounded-full px-4 py-2 text-[13px] font-semibold leading-5 tabular-nums transition-[background-color,color,transform] duration-150 active:scale-[0.97] focus-visible:outline-offset-[-3px] ${
                activeCategory === "all"
                  ? ""
                  : "bg-surface-container text-on-surface-variant hover:bg-surface-container-high active:bg-surface-container-highest"
              }`}
              style={
                activeCategory === "all"
                  ? {
                      background: "hsl(var(--md-primary))",
                      color: "hsl(var(--md-on-primary))",
                    }
                  : undefined
              }
            >
              All ({totalTools})
            </button>
            {categories.map((cat) => {
              const active = activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => chooseCategory(cat.id)}
                  className={`min-h-[44px] shrink-0 rounded-full px-4 py-2 text-[13px] font-semibold leading-5 transition-[background-color,color,transform] duration-150 active:scale-[0.97] focus-visible:outline-offset-[-3px] ${
                    active
                      ? ""
                      : "bg-surface-container text-on-surface-variant hover:bg-surface-container-high active:bg-surface-container-highest"
                  }`}
                  style={
                    active
                      ? {
                          background: "hsl(var(--md-primary))",
                          color: "hsl(var(--md-on-primary))",
                        }
                      : undefined
                  }
                >
                  {cat.name}
                </button>
              );
            })}
          </div>

          <div className="w-full lg:w-72 lg:shrink-0">
            <label htmlFor="tool-catalog-search" className="sr-only">
              Search {totalTools} tools
            </label>
            <div
              className="group flex min-h-[48px] items-center gap-2 rounded-full bg-surface-container-high px-4 transition-[background-color,box-shadow] duration-150 focus-within:bg-surface-container-highest focus-within:shadow-[0_0_0_2px_hsl(var(--md-outline))]"
              style={{
                border: "1px solid hsl(var(--md-outline-variant) / 0.45)",
              }}
            >
              <Symbol
                name="search"
                size={18}
                className="text-on-surface-variant transition-colors group-focus-within:text-on-surface"
              />
              <input
                ref={searchRef}
                id="tool-catalog-search"
                type="search"
                enterKeyHint="search"
                aria-describedby="catalog-result-count"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Search ${totalTools} tools…`}
                className="min-w-0 w-full bg-transparent text-base text-on-surface placeholder:text-on-surface-variant focus:outline-none sm:text-sm [&::-webkit-search-cancel-button]:hidden"
              />
              {query && (
                <button
                  type="button"
                  onClick={(event) => {
                    setQuery("");
                    // The button unmounts once the query is empty; a keyboard
                    // user would lose focus to the body without this.
                    if (event.detail === 0) searchRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  className="-mr-3 grid h-11 w-11 shrink-0 place-items-center rounded-full text-on-surface-variant transition-[background-color,color,transform] duration-150 hover:bg-surface-container-highest hover:text-on-surface active:scale-90"
                >
                  <Symbol name="close" size={16} />
                </button>
              )}
            </div>
          </div>
        </div>
      </ExpressiveReveal>

      <p
        id="catalog-result-count"
        className="mt-4 text-[13px] leading-5 tabular-nums text-on-surface-variant"
        aria-live="polite"
      >
        Showing {filtered.length} of {totalTools} tools
        {activeCategory !== "all" &&
          ` in ${categories.find((c) => c.id === activeCategory)?.name ?? activeCategory}`}
        {query.trim() && ` matching “${query.trim()}”`}
      </p>

      {/* Directory + inspector */}
      <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid grid-cols-1 content-start gap-2 pr-1 sm:max-h-[520px] sm:grid-cols-2 sm:overflow-y-auto sm:[mask-image:linear-gradient(to_bottom,transparent_0,#000_16px,#000_calc(100%-16px),transparent_100%)] sm:[-webkit-mask-image:linear-gradient(to_bottom,transparent_0,#000_16px,#000_calc(100%-16px),transparent_100%)]">
          {filtered.length === 0 ? (
            <div
              className="col-span-full rounded-[20px] border border-dashed px-6 py-10 text-center"
              style={{ borderColor: "hsl(var(--md-outline-variant) / 0.6)" }}
            >
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-surface-container-high text-on-surface-variant">
                <Symbol name="search_off" size={24} />
              </span>
              <p className="mt-3 text-sm font-semibold text-on-surface">
                No matching tools for &ldquo;{query}&rdquo;
              </p>
              <p className="mt-1 text-sm text-on-surface-variant">
                Try a different search or category.
              </p>
              <button
                type="button"
                onClick={(event) => {
                  setQuery("");
                  chooseCategory("all", "");
                  // Same focus loss as Clear search: this button unmounts
                  // when results return.
                  if (event.detail === 0) searchRef.current?.focus();
                }}
                className="mt-4 min-h-[44px] rounded-full px-4 py-2 text-[13px] font-semibold leading-5 transition-transform duration-150 active:scale-[0.97] focus-visible:outline-offset-[-3px]"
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
              const selected = inspectorTool?.slug === tool.slug;
              return (
                <button
                  key={tool.slug}
                  type="button"
                  aria-pressed={selected}
                  onClick={(event) => chooseTool(tool.slug, event)}
                  className={`flex min-h-[56px] min-w-0 items-center gap-3 px-3.5 py-2.5 text-left transition-[background-color,color,transform,border-radius] duration-150 active:scale-[0.99] focus-visible:outline-offset-[-3px] ${
                    selected
                      ? "rounded-[20px]"
                      : "rounded-[16px] bg-surface-container text-on-surface hover:bg-surface-container-high active:bg-surface-container-highest"
                  }`}
                  style={
                    selected
                      ? {
                          background: "hsl(var(--md-primary-container))",
                          color: "hsl(var(--md-on-primary-container))",
                        }
                      : undefined
                  }
                >
                  <span
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-[12px]"
                    style={{
                      background: `${tool.accent}22`,
                      color: tool.accent,
                    }}
                  >
                    <Symbol name={tool.icon} size={18} filled={selected} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold tracking-[-0.01em]">
                      {tool.name}
                    </div>
                    <div className="mt-0.5 truncate text-xs leading-4 opacity-75">
                      {tool.categoryName}
                    </div>
                  </div>
                  {tool.beta && (
                    <span
                      className="inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold leading-4"
                      style={{
                        background: "hsl(var(--md-tertiary-container))",
                        color: "hsl(var(--md-on-tertiary-container))",
                      }}
                    >
                      Beta
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Tool inspector. Not a live region: it re-renders on every search
            keystroke that changes the first result, and the result count
            above already announces filter changes. */}
        <div
          ref={inspectorRef}
          className="scroll-mt-24 rounded-[20px] p-5 lg:sticky lg:top-24 lg:self-start"
          style={{
            background: "hsl(var(--md-surface-container))",
            border: "1px solid hsl(var(--md-outline-variant) / 0.4)",
          }}
        >
          {inspectorTool ? (
            <m.div
              key={inspectorTool.slug}
              initial={reduceMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ y: DASH_MOTION.fast, opacity: DASH_MOTION.fastEffects }}
            >
              <div className="flex items-center gap-3">
                <span
                  className="grid h-12 w-12 shrink-0 place-items-center rounded-[16px]"
                  style={{
                    background: `${inspectorTool.accent}22`,
                    color: inspectorTool.accent,
                  }}
                >
                  <Symbol name={inspectorTool.icon} size={24} filled />
                </span>
                <div className="min-w-0">
                  <h3 className="truncate text-lg font-bold leading-snug tracking-tight text-on-surface">
                    {inspectorTool.name}
                  </h3>
                  <p className="mt-0.5 text-[13px] leading-5 text-on-surface-variant">
                    {inspectorTool.categoryName}
                  </p>
                </div>
              </div>

              <p className="mt-4 text-pretty text-[15px] leading-6 text-on-surface-variant">
                {inspectorTool.desc}
              </p>

              <div
                className="mt-5 flex flex-wrap gap-2 pt-4"
                style={{
                  borderTop: "1px solid hsl(var(--md-outline-variant) / 0.35)",
                }}
              >
                <span
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold leading-4"
                  style={{
                    background: "hsl(var(--md-surface-container-high))",
                    color: "hsl(var(--md-on-surface))",
                  }}
                >
                  <Symbol
                    name={inspectorTool.requiresNetwork ? "wifi" : "wifi_off"}
                    size={14}
                    filled={!inspectorTool.requiresNetwork}
                  />
                  {inspectorTool.requiresNetwork ? "Connects on tap" : "Offline"}
                </span>
                {inspectorTool.beta && (
                  <span
                    className="inline-flex min-h-[32px] items-center rounded-full px-3 py-1.5 text-xs font-semibold leading-4"
                    style={{
                      background: "hsl(var(--md-tertiary-container))",
                      color: "hsl(var(--md-on-tertiary-container))",
                    }}
                  >
                    Beta
                  </span>
                )}
              </div>
              <p className="mt-3 text-[13px] leading-5 text-on-surface-variant">
                {inspectorTool.requiresNetwork
                  ? "Connects to the network only when you use it."
                  : "Works entirely on your phone, no connection needed."}
              </p>
            </m.div>
          ) : (
            <m.div
              key="empty"
              initial={reduceMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ y: DASH_MOTION.fast, opacity: DASH_MOTION.fastEffects }}
            >
              <span className="grid h-12 w-12 place-items-center rounded-full bg-surface-container-high text-on-surface-variant">
                <Symbol name="search_off" size={24} />
              </span>
              <p className="mt-3 text-sm font-semibold text-on-surface">No tool to preview</p>
              <p className="mt-1 text-pretty text-sm leading-relaxed text-on-surface-variant">
                Try a different search or category and a matching tool appears here.
              </p>
            </m.div>
          )}
        </div>
      </div>
    </section>
  );
}

export default ToolDrawerCatalog;
