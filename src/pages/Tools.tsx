import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  allTools,
  categories,
  totalTools,
} from "@/lib/tools-catalog";
import { listDocs, stripMarkdownInline, type DocEntry } from "@/lib/docs";
import { Symbol } from "@/components/ui/Symbol";
import {
  ExpressiveCard,
  ExpressiveListDetailPaneScaffold,
  ExpressiveSearchField,
  ExpressiveSectionHeader,
  ExpressiveShapeMorphChip,
  ExpressiveStateSurface,
  FadingEdgeScroll,
  ToolzConnectedButtonGroup,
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
type AccessFilter = "all" | "offline" | "network";

const NETWORK_COUNT = allTools.filter((t) => t.requiresNetwork).length;
const OFFLINE_COUNT = allTools.length - NETWORK_COUNT;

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

const RAIL_ITEMS = [
  { id: "all", label: "All", icon: "apps", count: totalTools },
  ...categories.map((cat) => ({
    id: cat.id,
    label: cat.name,
    icon: cat.icon,
    count: cat.tools.length,
  })),
];

const ACCESS_OPTIONS = [
  { value: "all", label: "All", count: totalTools },
  { value: "offline", label: "Offline", icon: "wifi_off", count: OFFLINE_COUNT },
  { value: "network", label: "On tap", icon: "wifi", count: NETWORK_COUNT },
] as const;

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
 * Calm, Toolz-native /tools directory.
 * Clean title -> search + connected All/Offline/On tap toggle -> adaptive
 * rail + tool cards + detail reading pane.
 */
export default function Tools() {
  const [activeCategory, setActiveCategory] = useState<string>(initialCategoryId);
  const [accessFilter, setAccessFilter] = useState<AccessFilter>("all");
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
      if (activeCategory !== "all" && tool.categoryId !== activeCategory) return false;
      if (accessFilter === "offline" && tool.requiresNetwork) return false;
      if (accessFilter === "network" && !tool.requiresNetwork) return false;
      if (!q) return true;
      return matchesToolQuery(tool, q);
    });
  }, [activeCategory, accessFilter, query]);

  const sections = useMemo(
    () =>
      categories
        .map((cat) => ({
          cat,
          tools: filtered.filter((t) => t.categoryId === cat.id),
        }))
        .filter((s) => s.tools.length > 0),
    [filtered],
  );

  const pickCategory = (catId: string) => {
    setActiveCategory(catId);
    const q = query.trim().toLowerCase();
    const first = allTools.find((tool) => {
      if (catId !== "all" && tool.categoryId !== catId) return false;
      if (accessFilter === "offline" && tool.requiresNetwork) return false;
      if (accessFilter === "network" && !tool.requiresNetwork) return false;
      if (!q) return true;
      return matchesToolQuery(tool, q);
    });
    setSelectedSlug(first?.slug ?? null);
  };

  const resetFilters = () => {
    setQuery("");
    setActiveCategory("all");
    setAccessFilter("all");
    setSelectedSlug(null);
  };

  const inspectorTool =
    filtered.find((t) => t.slug === selectedSlug) ?? filtered[0] ?? null;
  const inspectorDocLink = inspectorTool ? docLinkFor(inspectorTool) : null;
  const inspectorSiblings = inspectorTool ? siblingsFor(inspectorTool) : [];
  const trimmedQuery = query.trim();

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
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="m3-display-small m3-display-small-emphasized text-on-surface">
              Tools
            </h1>
            <p className="m3-body-medium mt-1 tabular-nums text-on-surface-variant">
              {filtered.length} of {totalTools} · {OFFLINE_COUNT} offline
            </p>
          </div>

          <ToolzConnectedButtonGroup
            options={ACCESS_OPTIONS}
            value={accessFilter}
            onChange={(val) => setAccessFilter(val as AccessFilter)}
            ariaLabel="Filter by network requirement"
            layoutId="tools-access-pill"
            size="sm"
          />
        </div>

        {/* Sticky mobile search bar */}
        <div
          ref={searchBarRef}
          style={{ top: isDesktop ? undefined : `${navHeight}px` }}
          className={`sticky z-30 -mx-4 mt-5 bg-surface px-4 pb-3 pt-2.5 transition-[box-shadow,border-color] duration-200 motion-reduce:transition-none sm:-mx-6 sm:px-6 lg:static lg:mx-0 lg:mt-6 lg:border-b-0 lg:bg-transparent lg:px-0 lg:pb-0 lg:pt-0 lg:shadow-none ${
            searchStuck
              ? "border-b border-outline-variant/35 shadow-[0_10px_28px_hsl(var(--md-shadow)/0.2)]"
              : "border-b border-transparent shadow-none"
          }`}
        >
          <ExpressiveSearchField
            ref={searchRef}
            id="tools-search"
            label={`Search ${totalTools} tools`}
            value={query}
            onChange={setQuery}
            onClear={() => searchRef.current?.focus()}
            placeholder={`Search ${totalTools} tools`}
            shortcutHint="/"
          />
        </div>

        {/* Mobile/tablet horizontal fading category chips */}
        <div className="mt-3 lg:hidden">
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

        <ExpressiveListDetailPaneScaffold
          className="mt-5 lg:mt-7"
          navPane={
            <aside className="hidden min-w-0 lg:sticky lg:top-24 lg:block">
              <ExpressiveCard compactGlass shape="extraLarge" className="p-2">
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
                title={trimmedQuery ? `No tools match “${trimmedQuery}”` : "No tools here"}
                description="Clear filters to see the full catalog."
                actionLabel="Reset filters"
                onAction={() => {
                  resetFilters();
                  searchRef.current?.focus();
                }}
              />
            ) : (
              <div className="grid gap-7">
                {sections.map((section) => (
                  <section
                    key={section.cat.id}
                    aria-labelledby={`tools-cat-${section.cat.id}`}
                  >
                    <ExpressiveSectionHeader
                      id={`tools-cat-${section.cat.id}`}
                      title={section.cat.name}
                      leadingIcon={section.cat.icon}
                      accent
                      trailing={
                        <span className="m3-label-medium tabular-nums text-on-surface-variant">
                          {section.tools.length}
                        </span>
                      }
                      className="mb-2"
                    />

                    <div className="grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-[repeat(2,minmax(0,1fr))] sm:gap-2.5 lg:grid-cols-[minmax(0,1fr)]">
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

              <div className="flex h-14 shrink-0 items-center justify-center border-b border-outline-variant/25 bg-surface-container-low">
                <span
                  aria-hidden="true"
                  className="h-1 w-9 rounded-full bg-outline-variant"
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
