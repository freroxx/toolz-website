import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  allTools,
  androidVersionLabel,
  appManifest,
  categories,
  totalTools,
} from "@/lib/tools-catalog";
import { listDocs, stripMarkdownInline, type DocEntry } from "@/lib/docs";
import { Symbol } from "@/components/ui/Symbol";
import {
  ExpressiveCard,
  ExpressiveListDetailPaneScaffold,
  ExpressiveMetricTile,
  ExpressiveSearchField,
  ExpressiveSectionHeader,
  ExpressiveShapeMorphChip,
  ExpressiveStateSurface,
  FadingEdgeScroll,
  MorphingStatusPill,
  ToolzWideNavigationRail,
} from "@/components/toolz";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import ControlRailNav from "@/components/landing/ControlRailNav";
import ColophonFooter from "@/components/landing/ColophonFooter";
import {
  ToolDetailPane,
  ToolRow,
  type ToolDocLink,
  type ToolRowTool,
} from "@/components/tools/ToolRows";

type CatalogTool = ToolRowTool;

// Derived once from the synced manifest so the metric tiles can never go stale.
const NETWORK_COUNT = allTools.filter((t) => t.requiresNetwork).length;
const OFFLINE_COUNT = allTools.length - NETWORK_COUNT;
const BETA_COUNT = allTools.filter((t) => t.beta).length;

function normalizeKey(text: string) {
  return text.toLowerCase().replace(/[^a-z0-9]/g, "");
}

const DOCS = listDocs();

interface ReadmeRow {
  key: string;
  desc: string;
}

function buildReadmeRows(): ReadmeRow[] {
  const readme = DOCS.find((d) => d.slug === "readme");
  if (!readme) return [];
  const rows: ReadmeRow[] = [];
  const seen = new Set<string>();
  for (const rawLine of readme.markdown.split("\n")) {
    const match = /^\|\s*\*\*([^*]+)\*\*\s*\|\s*(.+?)\s*\|\s*$/.exec(rawLine.trim());
    if (!match) continue;
    const key = normalizeKey(match[1]);
    if (!key || seen.has(key)) continue;
    const desc = stripMarkdownInline(match[2]);
    if (!desc) continue;
    seen.add(key);
    rows.push({ key, desc });
  }
  return rows;
}

const README_ROWS = buildReadmeRows();
const ENRICHED_DESC_BY_SLUG = new Map<string, string>();
for (const tool of allTools) {
  const key = normalizeKey(tool.name);
  const exact = README_ROWS.find((r) => r.key === key);
  const containing = exact ? [] : README_ROWS.filter((r) => r.key.includes(key));
  const row = exact ?? (containing.length === 1 ? containing[0] : undefined);
  if (row) ENRICHED_DESC_BY_SLUG.set(tool.slug, row.desc);
}

function descFor(tool: Pick<CatalogTool, "slug" | "desc">) {
  return ENRICHED_DESC_BY_SLUG.get(tool.slug) ?? tool.desc;
}

const FEATURE_DOCS = DOCS.filter((d) => d.group === "features");
const DOC_BY_TOOL_SLUG = new Map<string, ToolDocLink>();
for (const tool of allTools) {
  const exactSlugDoc = FEATURE_DOCS.find((d) => d.slug === tool.slug);
  if (exactSlugDoc) {
    DOC_BY_TOOL_SLUG.set(tool.slug, { slug: exactSlugDoc.slug, title: exactSlugDoc.title });
    continue;
  }
  const nameKey = normalizeKey(tool.name);
  const titleDoc = FEATURE_DOCS.find((doc: DocEntry) => {
    const head = doc.title.split(/\s+[—–]\s+/)[0] ?? doc.title;
    return head.split(" + ").some((part) => normalizeKey(part) === nameKey);
  });
  if (titleDoc) DOC_BY_TOOL_SLUG.set(tool.slug, { slug: titleDoc.slug, title: titleDoc.title });
}

function docLinkFor(tool: Pick<CatalogTool, "slug">): ToolDocLink | null {
  return DOC_BY_TOOL_SLUG.get(tool.slug) ?? null;
}

function siblingsFor(tool: CatalogTool): CatalogTool[] {
  return allTools
    .filter((t) => t.categoryId === tool.categoryId && t.slug !== tool.slug)
    .map((t) => ({ ...t, desc: descFor(t) }));
}

function matchesToolQuery(tool: CatalogTool, q: string) {
  return (
    tool.name.toLowerCase().includes(q) ||
    descFor(tool).toLowerCase().includes(q) ||
    tool.desc.toLowerCase().includes(q) ||
    tool.categoryName.toLowerCase().includes(q)
  );
}

function toolWord(n: number) {
  return n === 1 ? "tool" : "tools";
}

const RAIL_ITEMS = [
  { id: "all", label: "All tools", icon: "apps", count: totalTools },
  ...categories.map((cat) => ({
    id: cat.id,
    label: cat.name,
    icon: cat.icon,
    count: cat.tools.length,
  })),
];

function readParam(name: string) {
  return new URLSearchParams(window.location.search).get(name);
}

function initialCategoryId(): string {
  const raw = readParam("cat");
  return raw && categories.some((c) => c.id === raw) ? raw : "all";
}

function initialToolSlug(): string | null {
  const raw = readParam("tool");
  return raw && allTools.some((t) => t.slug === raw) ? raw : null;
}

const DESKTOP_QUERY = "(min-width: 1024px)";

/**
 * Full tool catalog at /tools composed with Toolz M3 Expressive primitives:
 * ExpressiveMetricTile summary, ExpressiveSearchField, ToolzWideNavigationRail
 * (desktop) / FadingEdgeScroll + ExpressiveShapeMorphChip (mobile),
 * ExpressiveListDetailPaneScaffold, ExpressiveSectionHeader, MorphingStatusPill,
 * and a full-screen expressive Dialog sheet with focus return below lg.
 */
export default function Tools() {
  const [activeCategory, setActiveCategory] = useState<string>(initialCategoryId);
  const [query, setQuery] = useState<string>(() => readParam("q") ?? "");
  const [selectedSlug, setSelectedSlug] = useState<string | null>(initialToolSlug);
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    window.matchMedia(DESKTOP_QUERY).matches,
  );
  const [detailOpen, setDetailOpen] = useState(false);
  const [searchStuck, setSearchStuck] = useState(false);
  const [navHeight, setNavHeight] = useState(73);
  const searchRef = useRef<HTMLInputElement>(null);
  const searchBarRef = useRef<HTMLDivElement>(null);
  const sheetContentRef = useRef<HTMLDivElement>(null);
  const rowElBySlugRef = useRef(new Map<string, HTMLDivElement>());
  const originSlugRef = useRef<string | null>(null);
  const pendingSheetFocusRef = useRef(false);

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

  const sections = useMemo(
    () =>
      categories
        .map((cat) => {
          const visible = filtered.filter((t) => t.categoryId === cat.id);
          const networkInCategory = cat.tools.filter((t) => t.requiresNetwork).length;
          return {
            cat,
            tools: visible,
            networkInCategory,
            offlineInCategory: cat.tools.length - networkInCategory,
          };
        })
        .filter((s) => s.tools.length > 0),
    [filtered],
  );

  const findFirstVisible = (catId: string, queryRaw: string) => {
    const q = queryRaw.trim().toLowerCase();
    return (
      allTools.find((tool) => {
        if (catId !== "all" && tool.categoryId !== catId) return false;
        if (!q) return true;
        return matchesToolQuery(tool, q);
      }) ?? null
    );
  };

  const pickCategory = (catId: string) => {
    setActiveCategory(catId);
    setSelectedSlug(findFirstVisible(catId, query)?.slug ?? null);
  };

  const resetFilters = () => {
    setQuery("");
    setActiveCategory("all");
    setSelectedSlug(null);
  };

  const inspectorTool =
    filtered.find((t) => t.slug === selectedSlug) ?? filtered[0] ?? null;
  const inspectorDocLink = inspectorTool ? docLinkFor(inspectorTool) : null;
  const inspectorSiblings = inspectorTool ? siblingsFor(inspectorTool) : [];
  const trimmedQuery = query.trim();
  const activeCategoryName =
    activeCategory === "all"
      ? null
      : (categories.find((c) => c.id === activeCategory)?.name ?? activeCategory);

  const selectTool = (tool: ToolRowTool) => {
    setSelectedSlug(tool.slug);
    if (!isDesktop) {
      originSlugRef.current = tool.slug;
      setDetailOpen(true);
    }
  };

  const selectSibling = (tool: ToolRowTool) => {
    setSelectedSlug(tool.slug);
    originSlugRef.current = tool.slug;
    pendingSheetFocusRef.current = true;
  };

  const focusSheetClose = useCallback(() => {
    const root = sheetContentRef.current;
    if (!root) return;
    const buttons = [...root.querySelectorAll<HTMLButtonElement>("button")];
    const closeButton =
      buttons.find((b) => b.textContent?.trim() === "Close") ?? buttons[buttons.length - 1];
    closeButton?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (!detailOpen) {
      pendingSheetFocusRef.current = false;
      return;
    }
    if (pendingSheetFocusRef.current) {
      pendingSheetFocusRef.current = false;
      focusSheetClose();
    }
  }, [detailOpen, inspectorTool?.slug, focusSheetClose]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const trimmed = query.trim();
    if (trimmed) params.set("q", trimmed);
    else params.delete("q");
    if (activeCategory !== "all") params.set("cat", activeCategory);
    else params.delete("cat");
    const visiblePick =
      selectedSlug && filtered.some((t) => t.slug === selectedSlug)
        ? selectedSlug
        : null;
    if (visiblePick) params.set("tool", visiblePick);
    else params.delete("tool");
    const qs = params.toString();
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${qs ? `?${qs}` : ""}`,
    );
  }, [query, activeCategory, selectedSlug, filtered]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (detailOpen) return;
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable === true;
      if (typing || event.isComposing) return;
      const isSearchShortcut =
        (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) ||
        (event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey);
      if (isSearchShortcut) {
        event.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [detailOpen]);

  useEffect(() => {
    const mq = window.matchMedia(DESKTOP_QUERY);
    const onChange = (event: MediaQueryListEvent) => {
      setIsDesktop(event.matches);
      if (event.matches) setDetailOpen(false);
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // Measure ControlRailNav dynamically so the sticky mobile search bar
  // always parks flush beneath it without clipping or leaving a gap.
  useEffect(() => {
    const measure = () => {
      const header = document.querySelector("header");
      if (!header) return;
      const h = Math.round(header.getBoundingClientRect().height);
      if (h > 0) setNavHeight(h);
    };
    measure();
    const header = document.querySelector("header");
    const ro = typeof ResizeObserver === "function" && header ? new ResizeObserver(measure) : null;
    if (header) ro?.observe(header);
    window.addEventListener("resize", measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  useEffect(() => {
    const el = searchBarRef.current;
    if (!el) return;
    let raf = 0;
    const update = () => {
      const stuck =
        !window.matchMedia(DESKTOP_QUERY).matches &&
        el.getBoundingClientRect().top <= navHeight + 1;
      setSearchStuck((prev) => (prev === stuck ? prev : stuck));
    };
    const onScroll = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        update();
      });
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [navHeight]);

  return (
    <div className="toolz-bg-ambient min-h-screen overflow-x-clip font-sans text-on-surface">
      <ControlRailNav />

      <main
        id="main-content"
        className="mx-auto w-full max-w-7xl px-4 pb-16 pt-8 sm:px-6 lg:pt-12"
      >
        {/* Expressive catalog header + derived metric tiles */}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <MorphingStatusPill
              icon="apps"
              text={`v${appManifest.app.versionName}`}
              tone="primary"
            />
            <MorphingStatusPill
              text={androidVersionLabel(appManifest.app.minSdk)}
              tone="neutral"
            />
            {BETA_COUNT > 0 && (
              <MorphingStatusPill
                icon="science"
                text={`${BETA_COUNT} in beta`}
                tone="tertiary"
              />
            )}
          </div>
          <h1 className="mt-4 font-display text-balance text-[2rem] font-extrabold leading-[1.16] tracking-[-0.015em] text-on-surface sm:text-[clamp(2.5rem,5vw,3.5rem)] sm:leading-[1.06] sm:tracking-[-0.02em]">
            <span className="tabular-nums">{totalTools}</span> tools, grouped the way the app
            groups them.
          </h1>
          <p className="m3-body-large mt-3.5 max-w-2xl text-pretty text-on-surface-variant">
            Every entry below is synced from the app catalog. Select a tool to read what it does
            and whether it works offline or connects only when you tap it.
          </p>

          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-3.5">
            <ExpressiveMetricTile icon="apps" label="Total tools" value={totalTools} />
            <ExpressiveMetricTile icon="category" label="Categories" value={categories.length} />
            <ExpressiveMetricTile icon="wifi_off" label="Run offline" value={OFFLINE_COUNT} />
            <ExpressiveMetricTile icon="wifi" label="Connect on tap" value={NETWORK_COUNT} />
          </div>
        </div>

        {/* Sticky mobile search bar (parks flush below ControlRailNav) */}
        <div
          ref={searchBarRef}
          style={{ top: isDesktop ? undefined : `${navHeight}px` }}
          className={`sticky z-30 -mx-4 mt-6 bg-surface px-4 pb-3 pt-3 transition-[box-shadow,border-color] duration-200 motion-reduce:transition-none sm:-mx-6 sm:px-6 lg:static lg:mx-0 lg:mt-8 lg:border-b-0 lg:bg-transparent lg:px-0 lg:pb-0 lg:pt-0 lg:shadow-none ${
            searchStuck
              ? "border-b border-outline-variant/35 shadow-[0_10px_28px_hsl(var(--md-shadow)/0.2)]"
              : "border-b border-transparent shadow-none"
          }`}
        >
          <ExpressiveSearchField
            ref={searchRef}
            id="tools-search"
            label={`Search ${totalTools} tools`}
            aria-describedby="tools-result-count"
            value={query}
            onChange={setQuery}
            onClear={() => searchRef.current?.focus()}
            placeholder={`Search ${totalTools} tools`}
            shortcutHint="/"
          />

          <p
            id="tools-result-count"
            className="mt-2.5 text-sm leading-5 tabular-nums text-on-surface-variant lg:mt-3"
            aria-live="polite"
          >
            Showing {filtered.length} of {totalTools} tools
            {activeCategory !== "all" &&
              ` in ${categories.find((c) => c.id === activeCategory)?.name ?? activeCategory}`}
            {query.trim() && ` matching “${query.trim()}”`}
          </p>
        </div>

        {/* Mobile/tablet horizontal fading category chips */}
        <div className="mt-4 lg:hidden">
          <FadingEdgeScroll
            axis="x"
            edgeSize={20}
            role="group"
            ariaLabel="Filter tools by category"
            className="-mx-4 px-4 pb-1 sm:-mx-6 sm:px-6"
          >
            <div className="flex w-max gap-2">
              {RAIL_ITEMS.map((item) => {
                const active = activeCategory === item.id;
                return (
                  <ExpressiveShapeMorphChip
                    key={item.id}
                    selected={active}
                    label={item.label}
                    count={item.count}
                    leadingIcon={
                      <Symbol name={item.icon} size={17} filled={active} className="shrink-0" />
                    }
                    onClick={() => pickCategory(item.id)}
                  />
                );
              })}
            </div>
          </FadingEdgeScroll>
        </div>

        {/* 3-pane adaptive M3 Expressive scaffold */}
        <ExpressiveListDetailPaneScaffold
          className="mt-6 lg:mt-8"
          navPane={
            <aside className="hidden min-w-0 lg:sticky lg:top-24 lg:block">
              <ExpressiveCard compactGlass shape="extraLarge" className="p-2.5">
                <FadingEdgeScroll
                  axis="y"
                  edgeSize={18}
                  className="max-h-[calc(100dvh-9rem)] pr-0.5"
                >
                  <ToolzWideNavigationRail
                    items={RAIL_ITEMS}
                    selectedId={activeCategory}
                    onSelect={pickCategory}
                    ariaLabel="Filter tools by category"
                  />
                </FadingEdgeScroll>
              </ExpressiveCard>
            </aside>
          }
          listPane={
            filtered.length === 0 ? (
              <ExpressiveStateSurface
                icon="search_off"
                title={
                  trimmedQuery
                    ? `No matching tools for “${trimmedQuery}”`
                    : `No tools in ${activeCategoryName ?? "this category"}`
                }
                description={
                  trimmedQuery
                    ? activeCategoryName
                      ? `Try a different search, or browse ${activeCategoryName} without it.`
                      : "Try a different search or category."
                    : "Try a different category."
                }
                actionLabel="Reset filters"
                onAction={() => {
                  resetFilters();
                  searchRef.current?.focus();
                }}
              />
            ) : (
              <div>
                {sections.map((section, sectionIndex) => (
                  <section
                    key={section.cat.id}
                    aria-labelledby={`tools-cat-${section.cat.id}`}
                    className={sectionIndex > 0 ? "mt-8 sm:mt-10" : undefined}
                  >
                    <ExpressiveSectionHeader
                      id={`tools-cat-${section.cat.id}`}
                      title={section.cat.name}
                      subtitle={
                        `${
                          section.tools.length === section.cat.tools.length
                            ? `${section.cat.tools.length} ${toolWord(section.cat.tools.length)}`
                            : `${section.tools.length} of ${section.cat.tools.length} ${toolWord(section.cat.tools.length)}`
                        }` +
                        `, ${section.offlineInCategory} offline` +
                        (section.networkInCategory > 0
                          ? `, ${section.networkInCategory} connect${section.networkInCategory === 1 ? "s" : ""} on tap`
                          : "")
                      }
                      leadingIcon={section.cat.icon}
                      accent
                      trailing={
                        <MorphingStatusPill text={section.tools.length} tone="neutral" />
                      }
                      className="mb-3"
                    />

                    <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5 sm:grid-cols-[repeat(2,minmax(0,1fr))] sm:gap-3 lg:grid-cols-[minmax(0,1fr)]">
                      {section.tools.map((tool) => {
                        const selected = inspectorTool?.slug === tool.slug;
                        return (
                          <div
                            key={tool.slug}
                            ref={(el: HTMLDivElement | null) => {
                              if (el) rowElBySlugRef.current.set(tool.slug, el);
                              else rowElBySlugRef.current.delete(tool.slug);
                            }}
                            className="min-w-0 [&>*]:h-full"
                          >
                            <ToolRow
                              tool={tool}
                              description={descFor(tool)}
                              selected={selected}
                              onSelect={selectTool}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            )
          }
          detailPane={
            inspectorTool ? (
              <aside
                aria-label={`Details for ${inspectorTool.name}`}
                className="hidden min-w-0 lg:sticky lg:top-24 lg:block"
              >
                <FadingEdgeScroll
                  axis="y"
                  edgeSize={20}
                  className="max-h-[calc(100dvh-7.5rem)] pb-2 pr-0.5"
                >
                  <ToolDetailPane
                    tool={inspectorTool}
                    description={descFor(inspectorTool)}
                    docLink={inspectorDocLink}
                    siblings={inspectorSiblings}
                    onSelectSibling={selectSibling}
                    headingTag="h2"
                  />
                </FadingEdgeScroll>
              </aside>
            ) : undefined
          }
        />

        {/* Expressive full-screen sheet for mobile and tablet */}
        <Dialog
          open={detailOpen && inspectorTool !== null}
          onOpenChange={(open) => {
            if (!open) setDetailOpen(false);
          }}
        >
          {inspectorTool && (
            <DialogContent
              ref={sheetContentRef}
              onOpenAutoFocus={(event) => {
                event.preventDefault();
                focusSheetClose();
              }}
              onCloseAutoFocus={(event) => {
                event.preventDefault();
                const focusRow = (slug: string | null) => {
                  const wrap = slug ? rowElBySlugRef.current.get(slug) : undefined;
                  const btn = wrap?.querySelector<HTMLButtonElement>("button");
                  if (!btn) return false;
                  btn.focus({ preventScroll: true });
                  return true;
                };
                if (
                  focusRow(originSlugRef.current) ||
                  focusRow(inspectorTool.slug)
                ) {
                  return;
                }
                searchRef.current?.focus({ preventScroll: true });
              }}
              className="flex h-[100dvh] max-h-[100dvh] w-full max-w-none flex-col gap-0 overflow-hidden rounded-none border-0 bg-surface p-0 shadow-2xl sm:rounded-none"
            >
              <DialogTitle className="sr-only">
                Details for {inspectorTool.name}
              </DialogTitle>

              <div className="flex h-16 shrink-0 items-center justify-center border-b border-outline-variant/25 bg-surface-container-low">
                <span
                  aria-hidden="true"
                  className="h-1 w-10 rounded-full bg-outline-variant"
                />
              </div>

              <FadingEdgeScroll
                axis="y"
                edgeSize={18}
                className="min-h-0 flex-1 px-4 pb-6 pt-4 sm:px-6 sm:pb-8"
              >
                <ToolDetailPane
                  tool={inspectorTool}
                  description={descFor(inspectorTool)}
                  docLink={inspectorDocLink}
                  siblings={inspectorSiblings}
                  onSelectSibling={selectSibling}
                  headingTag="h2"
                />
              </FadingEdgeScroll>
            </DialogContent>
          )}
        </Dialog>
      </main>

      <ColophonFooter />
    </div>
  );
}
