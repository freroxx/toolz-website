import { useMemo, useState } from "react";
import { AnimatePresence, m } from "framer-motion";
import { allTools, categories, totalTools, type Tool } from "@/lib/tools-catalog";
import { Symbol } from "@/components/ui/Symbol";
import { ExpressiveReveal } from "@/components/expressive/ExpressiveReveal";
import { DASH_MOTION } from "@/lib/motion";

const CATEGORY_ICONS: Record<string, string> = {
  "smart-flow": "auto_awesome",
  "time-agenda": "schedule",
  "media-audio": "graphic_eq",
  "utilities-math": "calculate",
  "sensors-vision": "sensors",
  "system-health": "monitoring",
};

export function ToolDrawerCatalog() {
  const [drawerOpen, setDrawerOpen] = useState(false);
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

  const openCategoryInDrawer = (catId: string) => {
    setActiveCategory(catId);
    setDrawerOpen(true);
    const first = allTools.find((t) => catId === "all" || t.categoryId === catId);
    if (first) setSelectedSlug(first.slug);
  };

  return (
    <section
      id="catalog"
      aria-labelledby="catalog-heading"
      className="mx-auto max-w-6xl scroll-mt-20 px-4 py-14 sm:px-6 lg:py-20"
    >
      {/* Header */}
      <ExpressiveReveal className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <div>
          <h2
            id="catalog-heading"
            className="text-3xl font-extrabold tracking-tight text-on-surface sm:text-4xl"
          >
            {categories.length} families, {totalTools} focused tools.
          </h2>
          <p className="mt-2 max-w-2xl text-base text-on-surface-variant">
            Explore by category or open the full directory. Offline tools make zero network
            requests.
          </p>
        </div>

        <m.button
          type="button"
          whileHover={{ y: -2 }}
          whileTap={{ scale: 0.96 }}
          transition={DASH_MOTION.fast}
          onClick={() => {
            if (!drawerOpen) {
              setActiveCategory("all");
            }
            setDrawerOpen((v) => !v);
          }}
          aria-expanded={drawerOpen}
          className="inline-flex min-h-[46px] shrink-0 items-center gap-2 self-start rounded-[22px] px-5 py-2.5 text-sm font-bold md:self-auto"
          style={{
            background: drawerOpen
              ? "hsl(var(--md-primary))"
              : "hsl(var(--md-primary-container))",
            color: drawerOpen
              ? "hsl(var(--md-on-primary))"
              : "hsl(var(--md-on-primary-container))",
          }}
        >
          <Symbol name={drawerOpen ? "expand_less" : "apps"} size={19} />
          <span>{drawerOpen ? "Hide full directory" : `Browse all ${totalTools} tools`}</span>
        </m.button>
      </ExpressiveReveal>

      {/* Inviting 6-Category Showcase Grid */}
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {categories.map((cat, idx) => {
          const leadAccent = cat.tools[0]?.accent ?? "#8E24AA";
          const iconName = CATEGORY_ICONS[cat.id] ?? "category";
          const isSelectedInDrawer = drawerOpen && activeCategory === cat.id;

          return (
            <ExpressiveReveal key={cat.id} delay={idx * 0.04}>
              <m.button
                type="button"
                whileHover={{ y: -3, scale: 1.01 }}
                whileTap={{ scale: 0.97 }}
                transition={DASH_MOTION.fast}
                onClick={() => openCategoryInDrawer(cat.id)}
                className="group flex h-full w-full flex-col justify-between rounded-[28px] p-6 text-left transition-colors"
              style={{
                background: isSelectedInDrawer
                  ? "hsl(var(--md-primary-container))"
                  : "hsl(var(--md-surface-container))",
                color: isSelectedInDrawer
                  ? "hsl(var(--md-on-primary-container))"
                  : "hsl(var(--md-on-surface))",
                border: isSelectedInDrawer
                  ? "1px solid hsl(var(--md-primary) / 0.5)"
                  : "1px solid hsl(var(--md-outline-variant) / 0.35)",
              }}
            >
              <div>
                <div className="flex items-center justify-between gap-3">
                  <span
                    className="grid h-12 w-12 place-items-center rounded-[18px] transition-transform group-hover:scale-105"
                    style={{
                      background: `${leadAccent}22`,
                      color: leadAccent,
                    }}
                  >
                    <Symbol name={iconName} size={24} filled />
                  </span>
                  <span
                    className="rounded-full px-3 py-1 text-xs font-bold"
                    style={{
                      background: isSelectedInDrawer
                        ? "hsl(var(--md-surface) / 0.25)"
                        : "hsl(var(--md-surface-container-high))",
                      color: isSelectedInDrawer
                        ? "hsl(var(--md-on-primary-container))"
                        : "hsl(var(--md-on-surface-variant))",
                    }}
                  >
                    {cat.tools.length} tools
                  </span>
                </div>

                <h3 className="mt-5 text-lg font-bold tracking-tight">{cat.name}</h3>
                <p
                  className="mt-1.5 text-sm leading-relaxed"
                  style={{
                    color: isSelectedInDrawer
                      ? "hsl(var(--md-on-primary-container) / 0.85)"
                      : "hsl(var(--md-on-surface-variant))",
                  }}
                >
                  {cat.tools
                    .slice(0, 3)
                    .map((t) => t.name)
                    .join(", ")}
                  {cat.tools.length > 3 ? ` +${cat.tools.length - 3} more` : ""}
                </p>
              </div>

              <div className="mt-5 flex items-center gap-1.5 text-xs font-semibold text-primary-ink">
                <span>Inspect category</span>
                <Symbol name="arrow_forward" size={16} />
              </div>
              </m.button>
            </ExpressiveReveal>
          );
        })}
      </div>

      {/* Expandable Full Searchable Directory */}
      <AnimatePresence>
        {drawerOpen && (
          <m.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={DASH_MOTION.spatial}
            className="mt-8 rounded-[32px] p-5 sm:p-8"
            style={{
              background: "hsl(var(--md-surface-container-low))",
              border: "1px solid hsl(var(--md-outline-variant) / 0.45)",
            }}
          >
            {/* Search & Filter Bar */}
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div
                role="tablist"
                aria-label="Filter tools by category"
                className="fade-edge-x flex gap-1.5 overflow-x-auto px-2 pb-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeCategory === "all"}
                  onClick={() => setActiveCategory("all")}
                  className="min-h-[40px] shrink-0 rounded-[20px] px-4 py-1.5 text-xs font-bold transition-colors"
                  style={{
                    background:
                      activeCategory === "all"
                        ? "hsl(var(--md-primary))"
                        : "hsl(var(--md-surface-container))",
                    color:
                      activeCategory === "all"
                        ? "hsl(var(--md-on-primary))"
                        : "hsl(var(--md-on-surface-variant))",
                  }}
                >
                  All ({totalTools})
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
                      className="min-h-[40px] shrink-0 rounded-[20px] px-3.5 py-1.5 text-xs font-bold transition-colors"
                      style={{
                        background: active
                          ? "hsl(var(--md-primary))"
                          : "hsl(var(--md-surface-container))",
                        color: active
                          ? "hsl(var(--md-on-primary))"
                          : "hsl(var(--md-on-surface-variant))",
                      }}
                    >
                      {cat.name}
                    </button>
                  );
                })}
              </div>

              <div className="w-full lg:w-72">
                <label htmlFor="tool-catalog-search" className="sr-only">
                  Search {totalTools} tools
                </label>
                <div
                  className="flex min-h-[44px] items-center gap-2 rounded-[18px] px-3.5"
                  style={{
                    background: "hsl(var(--md-surface-container-high))",
                    border: "1px solid hsl(var(--md-outline-variant) / 0.45)",
                  }}
                >
                  <Symbol name="search" size={18} className="text-on-surface-variant" />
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
                      <Symbol name="close" size={16} />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Directory Grid + Detail */}
            <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
              <div className="grid grid-cols-1 gap-2 py-2 pr-1 sm:max-h-[420px] sm:grid-cols-2 sm:overflow-y-auto sm:[mask-image:linear-gradient(to_bottom,transparent_0,#000_16px,#000_calc(100%-16px),transparent_100%)] sm:[-webkit-mask-image:linear-gradient(to_bottom,transparent_0,#000_16px,#000_calc(100%-16px),transparent_100%)]">
                {filtered.length === 0 ? (
                  <div className="col-span-full rounded-[20px] p-8 text-center">
                    <Symbol name="search_off" size={30} className="text-on-surface-variant" />
                    <p className="mt-2 text-sm font-semibold text-on-surface">
                      No matching tools for &ldquo;{query}&rdquo;
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setQuery("");
                        setActiveCategory("all");
                      }}
                      className="mt-3 min-h-[40px] rounded-[16px] px-4 py-1.5 text-xs font-bold"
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
                    const selected = selectedTool?.slug === tool.slug;
                    return (
                      <button
                        key={tool.slug}
                        type="button"
                        onClick={() => setSelectedSlug(tool.slug)}
                        className="flex min-h-[56px] items-center gap-3 rounded-[18px] px-3.5 py-2.5 text-left transition-colors"
                        style={{
                          background: selected
                            ? "hsl(var(--md-primary-container))"
                            : "hsl(var(--md-surface-container))",
                          color: selected
                            ? "hsl(var(--md-on-primary-container))"
                            : "hsl(var(--md-on-surface))",
                        }}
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
                          <div className="truncate text-sm font-semibold">{tool.name}</div>
                          <div className="truncate text-xs opacity-75">{tool.categoryName}</div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              {/* Tool Inspector Card */}
              <div
                className="rounded-[24px] p-5"
                style={{
                  background: "hsl(var(--md-surface-container))",
                  border: "1px solid hsl(var(--md-outline-variant) / 0.4)",
                }}
              >
                {selectedTool ? (
                  <div>
                    <div className="flex items-center gap-3">
                      <span
                        className="grid h-12 w-12 shrink-0 place-items-center rounded-[16px]"
                        style={{
                          background: `${selectedTool.accent}22`,
                          color: selectedTool.accent,
                        }}
                      >
                        <Symbol name={selectedTool.icon} size={24} filled />
                      </span>
                      <div>
                        <h3 className="text-base font-bold text-on-surface">
                          {selectedTool.name}
                        </h3>
                        <p className="text-xs text-on-surface-variant">
                          {selectedTool.categoryName}
                        </p>
                      </div>
                    </div>

                    <p className="mt-4 text-sm leading-relaxed text-on-surface-variant">
                      {selectedTool.desc}
                    </p>

                    <div className="mt-4 flex flex-wrap gap-2">
                      <span
                        className="rounded-full px-3 py-1 text-xs font-semibold"
                        style={{
                          background: "hsl(var(--md-surface-container-high))",
                          color: "hsl(var(--md-on-surface))",
                        }}
                      >
                        {selectedTool.requiresNetwork ? "On-tap network" : "100% offline"}
                      </span>
                      {selectedTool.beta && (
                        <span
                          className="rounded-full px-3 py-1 text-xs font-semibold"
                          style={{
                            background: "hsl(var(--md-tertiary-container))",
                            color: "hsl(var(--md-on-tertiary-container))",
                          }}
                        >
                          Beta
                        </span>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-on-surface-variant">
                    Select any tool to inspect its description and network behaviour.
                  </p>
                )}
              </div>
            </div>
          </m.div>
        )}
      </AnimatePresence>
    </section>
  );
}

export default ToolDrawerCatalog;
