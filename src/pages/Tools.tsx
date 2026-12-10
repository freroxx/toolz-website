import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  allTools,
  androidVersionLabel,
  appManifest,
  categories,
  totalTools,
} from "@/lib/tools-catalog";
import { listDocs, stripMarkdownInline, type DocEntry } from "@/lib/docs";
import { Symbol } from "@/components/ui/Symbol";
import ControlRailNav from "@/components/landing/ControlRailNav";
import ColophonFooter from "@/components/landing/ColophonFooter";
import {
  ToolDetailPane,
  ToolRow,
  type ToolDocLink,
  type ToolRowTool,
} from "@/components/tools/ToolRows";

type CatalogTool = ToolRowTool;

// Derived once from the synced manifest so the fact strip can never go stale.
const NETWORK_COUNT = allTools.filter((t) => t.requiresNetwork).length;
const OFFLINE_COUNT = allTools.length - NETWORK_COUNT;
const BETA_COUNT = allTools.filter((t) => t.beta).length;

// The manifest description is a short tag ("Countdown", "Laps"). The synced
// README catalog in docs.json carries a fuller sentence per tool name, so it
// is parsed once here and matched back to tools by normalized name: exact
// match first, then a unique row whose name contains the tool name (covers
// "Tip Calc" -> "Tip Calculator", "Encrypter" -> "Smart Encrypter"). Tools
// with no unique row keep their manifest tag. Nothing is invented: a miss
// falls back to the manifest description verbatim.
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

// Doc-link rule, derived from the synced docs payload (never hardcoded
// slugs, so a doc that disappears can never be linked to): only
// feature-group docs count as per-tool notes. A tool links to a doc when
// the doc slug equals the tool slug, or when the doc title head (the part
// before an em/en dash, split on " + ") equals the tool name — the latter
// covers Living Widgets (slug living-widgets, tool slug living-frames) and
// Focus Flow (focus-flow-karaoke). Exact slug wins when both match, so
// Background Remover links to background-remover, not br-models.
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

// Same-category siblings in manifest order, enriched with category fields so
// they satisfy the ToolRowTool contract the pane rows are built from.
function siblingsFor(tool: CatalogTool): CatalogTool[] {
  // Pane sibling rows render `desc`, so carry the enriched sentence there
  // (descFor falls back to the manifest tag when no README row matches).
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
  ...categories.map((cat) => ({ id: cat.id, label: cat.name, icon: cat.icon, count: cat.tools.length })),
];

const FACTS = [
  { value: totalTools, label: "tools" },
  { value: categories.length, label: "categories" },
  { value: OFFLINE_COUNT, label: "no network required to run" },
  { value: NETWORK_COUNT, label: "connect on tap" },
  ...(BETA_COUNT > 0 ? [{ value: BETA_COUNT, label: "in beta" }] : []),
];

// Deep link state. Unknown values are ignored safely: an unknown category
// falls back to "all" and an unknown tool slug is treated as no pick, so a
// hand-edited or stale link still lands on a sensible catalog.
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

// Quiet rail items: the selected item is a tonal primary-container step with
// a check glyph in place of its category icon; unselected items are
// transparent on desktop (tonal fill only on hover) and surface-container-low
// chips on the mobile horizontal rail, where they need a visible boundary.
const railButtonClass = (active: boolean) =>
  `inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm leading-5 transition-[background-color,color] duration-200 motion-reduce:transition-none focus-visible:outline-offset-[-3px] lg:w-full ${
    active
      ? "bg-primary-container font-semibold text-on-primary-container"
      : "bg-surface-container-low font-medium text-on-surface-variant hover:bg-surface-container hover:text-on-surface active:bg-surface-container-high lg:bg-transparent lg:hover:bg-surface-container"
  }`;

/**
 * The full tool catalog at /tools: a searchable directory grouped by the
 * app's own categories. This page owns all data wiring (README-enriched
 * descriptions, query matching, doc-link derivation, siblings, and the URL
 * sync below) and passes plain strings/objects to the contracted
 * ToolRow/ToolDetailPane components in src/components/tools/ToolRows.tsx,
 * which own row and pane rendering (including the pane's swap motion).
 *
 * Layout: below lg the category rail is a horizontal chip rail, the list
 * stacks in one column (two row-cards from sm to lg), and the reading pane
 * sits in flow directly after the selected row. At lg+ the rail becomes a
 * sticky vertical index with counts, the list is the center column, and
 * the reading pane is a sticky side pane (its own instance of the same
 * content; the in-flow instance is hidden at lg). There is no inner scroll
 * trap for the list at any width; only the sticky desktop rail/pane scroll
 * internally when a short landscape viewport cannot fit them.
 *
 * URL contract, synced with replaceState (never push):
 *   ?q=<trimmed search>   omitted when empty
 *   ?cat=<categoryId>     omitted for "all"
 *   ?tool=<slug>          only an explicit pick that is currently visible
 * Filters define the visible set. A tool pick outside that set is not
 * written (but stays in state) and the preview falls back to the first
 * visible tool, so a shared link always describes what is on screen.
 * replaceState keeps the back button sane: it leaves the page instead of
 * stepping through every keystroke and row tap. Bare /tools stays bare.
 *
 * Motion note: rows deliberately carry no `layout` animation. With grouped
 * sections and up to 51 rows re-filtering on every keystroke, layout
 * springs would trail the typed query and make search feel laggy; only the
 * press scale (inside ToolRow) and the detail swap (inside
 * ToolDetailPane) animate. This page adds no motion of its own.
 */
export default function Tools() {
  const [activeCategory, setActiveCategory] = useState<string>(initialCategoryId);
  const [query, setQuery] = useState<string>(() => readParam("q") ?? "");
  const [selectedSlug, setSelectedSlug] = useState<string | null>(initialToolSlug);
  const searchRef = useRef<HTMLInputElement>(null);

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

  // Visible tools grouped under their manifest category, in manifest order.
  // Offline/network counts in a section header always describe the whole
  // category from the manifest, not the current filter result.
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

  // Pick the first tool visible under the new category and the current
  // search, so an explicit filter click never stores a hidden selection.
  const pickCategory = (catId: string) => {
    setActiveCategory(catId);
    setSelectedSlug(findFirstVisible(catId, query)?.slug ?? null);
  };

  // Reset returns to the bare catalog: no query, no category, and no
  // explicit pick, so the URL clears too and the preview is the first tool.
  const resetFilters = () => {
    setQuery("");
    setActiveCategory("all");
    setSelectedSlug(null);
  };

  // The detail preview follows the first visible result when a search or
  // filter hides the picked tool, so the preview never contradicts the
  // list. An empty result set previews nothing rather than a stale pick.
  const inspectorTool =
    filtered.find((t) => t.slug === selectedSlug) ?? filtered[0] ?? null;
  const inspectorDocLink = inspectorTool ? docLinkFor(inspectorTool) : null;
  const inspectorSiblings = inspectorTool ? siblingsFor(inspectorTool) : [];
  const trimmedQuery = query.trim();
  const activeCategoryName =
    activeCategory === "all"
      ? null
      : (categories.find((c) => c.id === activeCategory)?.name ?? activeCategory);

  // Selection never scrolls the page, for pointer or keyboard alike. The
  // reading pane moves to the pick in place (in flow below lg, the sticky
  // pane above), so a keyboard activation (event.detail 0) keeps focus and
  // scroll position on the row instead of travelling to a detached panel.
  const selectTool = (tool: ToolRowTool) => {
    setSelectedSlug(tool.slug);
  };

  // Keep the current filters shareable without remounting the route,
  // following the Spec page pattern. Params this page does not own are
  // left untouched.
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

  // "/" or Cmd/Ctrl+K focuses the catalog search. Never steal focus while
  // the user is typing in a field (there are no dialogs on this page).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable === true;
      if (typing || event.isComposing) return;
      // Plain "/" only: Cmd/Ctrl/Alt combos (e.g. browser quick find) keep
      // their native meaning instead of being hijacked into search focus.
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
  }, []);

  return (
    <div className="min-h-screen overflow-x-clip bg-surface font-sans text-on-surface">
      <ControlRailNav />

      <main
        id="main-content"
        className="mx-auto w-full max-w-[80rem] px-4 pb-16 pt-10 sm:px-6 lg:pt-14"
      >
        {/* Header zone: headline > ledger facts > search > result count.
            The count number inherits the headline color and the facts are a
            single quiet tabular line, so no second accent competes with the
            title; the search bar stays tonal (no border) and is the one
            interactive emphasis in this zone. */}
        <div>
          <h1 className="m3-display-small text-balance text-on-surface">
            <span className="tabular-nums">{totalTools}</span> tools, grouped the way the app
            groups them.
          </h1>
          <p className="mt-4 max-w-2xl text-pretty text-base leading-7 text-on-surface-variant">
            Every entry below is synced from the app catalog. Open a tool to read what it does,
            which category it belongs to, and whether it works offline or connects only when you
            tap it. This page describes the tools; use the Android app to run them.
          </p>
          <ul
            className="mt-6 flex flex-wrap items-baseline gap-x-6 gap-y-2 border-t pt-4"
            style={{ borderColor: "hsl(var(--md-outline-variant) / 0.35)" }}
          >
            {FACTS.map((fact) => (
              <li key={fact.label} className="flex items-baseline gap-1.5">
                <span className="text-base font-semibold leading-5 tabular-nums text-on-surface">
                  {fact.value}
                </span>
                <span className="text-sm leading-5 text-on-surface-variant">{fact.label}</span>
              </li>
            ))}
            <li className="flex items-baseline gap-1.5">
              <span className="text-base font-semibold leading-5 tabular-nums text-on-surface">
                v{appManifest.app.versionName}
              </span>
              <span className="text-sm leading-5 text-on-surface-variant">
                {androidVersionLabel(appManifest.app.minSdk)}
              </span>
            </li>
          </ul>
        </div>

        <div className="mt-8">
          <label htmlFor="tools-search" className="sr-only">
            Search {totalTools} tools
          </label>
          <div className="group flex h-14 min-h-[56px] items-center gap-3 rounded-full bg-surface-container-high px-5 transition-[background-color,box-shadow] duration-200 focus-within:bg-surface-container-highest focus-within:shadow-[0_0_0_2px_hsl(var(--md-primary)/0.45)] motion-reduce:transition-none">
            <Symbol
              name="search"
              size={20}
              className="shrink-0 text-on-surface-variant transition-colors group-focus-within:text-on-surface"
            />
            <input
              ref={searchRef}
              id="tools-search"
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              spellCheck={false}
              aria-describedby="tools-result-count"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${totalTools} tools…`}
              className="min-w-0 w-full bg-transparent text-base text-on-surface placeholder:text-on-surface-variant focus:outline-none sm:text-sm [&::-webkit-search-cancel-button]:hidden"
            />
            {query ? (
              <button
                type="button"
                onClick={(event) => {
                  setQuery("");
                  // The button unmounts once the query is empty; a keyboard
                  // user would lose focus to the body without this.
                  if (event.detail === 0) searchRef.current?.focus();
                }}
                aria-label="Clear search"
                className="-mr-3 grid h-11 w-11 shrink-0 place-items-center rounded-full text-on-surface-variant transition-[background-color,color,transform] duration-150 hover:bg-surface-container-highest hover:text-on-surface active:scale-90 motion-reduce:transition-none"
              >
                <Symbol name="close" size={16} />
              </button>
            ) : (
              <kbd
                aria-hidden="true"
                className="mr-1 hidden shrink-0 rounded-md bg-surface-container-highest px-1.5 py-0.5 font-sans text-[11px] font-medium leading-4 text-on-surface-variant sm:block"
              >
                /
              </kbd>
            )}
          </div>
        </div>

        <p
          id="tools-result-count"
          className="mt-4 text-sm leading-5 tabular-nums text-on-surface-variant"
          aria-live="polite"
        >
          Showing {filtered.length} of {totalTools} tools
          {activeCategory !== "all" &&
            ` in ${categories.find((c) => c.id === activeCategory)?.name ?? activeCategory}`}
          {query.trim() && ` matching “${query.trim()}”`}
        </p>

        <div className="mt-8 grid gap-8 lg:grid-cols-[200px_minmax(0,1fr)_340px] lg:items-start xl:grid-cols-[216px_minmax(0,1fr)_360px]">
          <div
            role="group"
            aria-label="Filter tools by category"
            className="fade-edge-x scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:px-1 lg:sticky lg:top-24 lg:mx-0 lg:max-h-[calc(100dvh-7.5rem)] lg:flex-col lg:gap-1 lg:overflow-y-auto lg:overflow-x-hidden lg:px-0 lg:pb-2 lg:pr-2 lg:[mask-image:none] lg:[-webkit-mask-image:none]"
          >
            {RAIL_ITEMS.map((item) => {
              const active = activeCategory === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => pickCategory(item.id)}
                  className={railButtonClass(active)}
                >
                  <Symbol name={active ? "check" : item.icon} size={16} filled={active} />
                  <span>{item.label}</span>
                  <span className="ml-1 tabular-nums lg:ml-auto">{item.count}</span>
                </button>
              );
            })}
          </div>

          <div className="min-w-0">
            {filtered.length === 0 ? (
              <div className="rounded-[28px] bg-surface-container-low px-6 py-12 text-center">
                <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-surface-container-high text-on-surface-variant">
                  <Symbol name="search_off" size={24} />
                </span>
                <p className="mt-4 text-base font-semibold text-on-surface">
                  {trimmedQuery
                    ? `No matching tools for “${trimmedQuery}”`
                    : `No tools in ${activeCategoryName ?? "this category"}`}
                </p>
                <p className="mt-1 text-sm leading-5 text-on-surface-variant">
                  {trimmedQuery
                    ? activeCategoryName
                      ? `Try a different search, or browse ${activeCategoryName} without it.`
                      : "Try a different search or category."
                    : "Try a different category."}
                </p>
                <button
                  type="button"
                  onClick={(event) => {
                    resetFilters();
                    // Same focus loss as Clear search: this button unmounts
                    // when results return.
                    if (event.detail === 0) searchRef.current?.focus();
                  }}
                  className="mt-5 min-h-[44px] rounded-full px-4 py-2 text-sm font-semibold leading-5 transition-[transform,border-radius] duration-150 active:scale-[0.97] motion-reduce:transition-none focus-visible:outline-offset-[-3px]"
                  style={{
                    background: "hsl(var(--md-primary-container))",
                    color: "hsl(var(--md-on-primary-container))",
                  }}
                >
                  Reset filters
                </button>
              </div>
            ) : (
              sections.map((section, sectionIndex) => (
                <section
                  key={section.cat.id}
                  aria-labelledby={`tools-cat-${section.cat.id}`}
                  className={sectionIndex > 0 ? "mt-12" : undefined}
                >
                  <div className="flex items-center gap-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] bg-surface-container-high text-on-surface-variant">
                      <Symbol name={section.cat.icon} size={20} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h2
                        id={`tools-cat-${section.cat.id}`}
                        className="text-lg font-bold leading-snug tracking-tight text-on-surface sm:text-xl"
                      >
                        {section.cat.name}
                      </h2>
                      <p className="mt-0.5 text-sm leading-5 text-on-surface-variant">
                        {section.tools.length === section.cat.tools.length
                          ? `${section.cat.tools.length} ${toolWord(section.cat.tools.length)}`
                          : `${section.tools.length} of ${section.cat.tools.length} ${toolWord(section.cat.tools.length)}`}
                        {`, ${section.offlineInCategory} offline`}
                        {section.networkInCategory > 0 &&
                          `, ${section.networkInCategory} connect${section.networkInCategory === 1 ? "s" : ""} on tap`}
                      </p>
                    </div>
                  </div>

                  {/* Tablet (sm–lg) shows two row-cards per section row; at
                      lg+ the sticky pane joins, so the list returns to one
                      column. The wrapper div is the grid cell: ToolRow's
                      own root stays a full-width button, stretched to the
                      cell height here so paired tablet cards align. The
                      selected tool's in-flow pane spans the full row. */}
                  <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-[repeat(2,minmax(0,1fr))] lg:grid-cols-[minmax(0,1fr)]">
                    {section.tools.map((tool) => {
                      const selected = inspectorTool?.slug === tool.slug;
                      return (
                        <Fragment key={tool.slug}>
                          <div className="min-w-0 [&>*]:h-full">
                            <ToolRow
                              tool={tool}
                              description={descFor(tool)}
                              selected={selected}
                              onSelect={selectTool}
                            />
                          </div>

                          {selected && inspectorTool && (
                            <div className="min-w-0 sm:col-span-2 lg:hidden">
                              {/* Not a live region: it re-renders on every
                                  search keystroke that changes the first
                                  result, and the result count above already
                                  announces filters. */}
                              <ToolDetailPane
                                tool={inspectorTool}
                                description={descFor(inspectorTool)}
                                docLink={inspectorDocLink}
                                siblings={inspectorSiblings}
                                onSelectSibling={selectTool}
                                headingTag="h3"
                              />
                            </div>
                          )}
                        </Fragment>
                      );
                    })}
                  </div>
                </section>
              ))
            )}
          </div>

          {inspectorTool && (
            <aside
              aria-label={`Details for ${inspectorTool.name}`}
              className="hidden min-w-0 lg:sticky lg:top-24 lg:block lg:max-h-[calc(100dvh-7.5rem)] lg:overflow-y-auto lg:pb-2 lg:pr-1"
            >
              <ToolDetailPane
                tool={inspectorTool}
                description={descFor(inspectorTool)}
                docLink={inspectorDocLink}
                siblings={inspectorSiblings}
                onSelectSibling={selectTool}
                headingTag="h2"
              />
            </aside>
          )}
        </div>
      </main>

      <ColophonFooter />
    </div>
  );
}
