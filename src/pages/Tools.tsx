import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { m } from "framer-motion";
import {
  allTools,
  androidVersionLabel,
  appManifest,
  categories,
  totalTools,
} from "@/lib/tools-catalog";
import { listDocs, stripMarkdownInline, type DocEntry } from "@/lib/docs";
import { DASH_MOTION } from "@/lib/motion";
import { Symbol } from "@/components/ui/Symbol";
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

const DESKTOP_QUERY = "(min-width: 1024px)";
// ControlRailNav is a sticky header about 65px tall (44px row plus py-2.5
// and its border), so a stuck mobile search bar parks flush under it.
const NAV_HEIGHT = 65;

/**
 * The full tool catalog at /tools: a searchable directory grouped by the
 * app's own categories, composed after the Material 3 Expressive site.
 * This page owns all data wiring (README-enriched descriptions, query
 * matching, doc-link derivation, siblings, and the URL sync below) and
 * passes plain strings/objects to the contracted ToolRow/ToolDetailPane
 * components in src/components/tools/ToolRows.tsx, which own row and pane
 * rendering (including the pane's swap motion).
 *
 * Composition: a giant display headline over one quiet ledger line of
 * manifest facts, then a full-width search bar with the result count
 * under it. Below lg (mobile and tablet) the search block sticks under
 * the site header with elevation only while stuck, categories are a
 * horizontal row of 56px chips with fade edges, and picking a row opens
 * the detail as a full-screen sheet Dialog. At lg+ the same category nav
 * becomes a sticky 240px (260px at xl) left rail of large pill buttons,
 * the list is the center column, and the detail is a sticky reading pane
 * (340px, 380px at xl) at the right. Tablet keeps a two-column row grid
 * above the sheet. There is no inner scroll trap for the list at any
 * width; only the sticky desktop rail/pane scroll internally when a
 * short landscape viewport cannot fit them.
 *
 * Sheet mechanics: row picks below lg record the originating row wrapper
 * keyed by slug, open the Dialog, and land focus on its close button.
 * Radix traps Tab inside and Escape closes. Picking a sibling inside the
 * sheet swaps the pane in place; because the pane remounts per tool, the
 * page then returns focus to the sheet close button. On close, focus
 * goes back to the originating row (or the displayed tool's row, or the
 * search input) without scrolling. A deep-linked ?tool= pick never opens
 * the sheet on load: it only selects, like a desktop pick.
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
 * springs would trail the typed query and make search feel laggy; only
 * the press scale (inside ToolRow), the detail swap (inside
 * ToolDetailPane), the category indicator morph (the fast spatial preset
 * below), and the Dialog's own mount animation move. The mobile field
 * stays still while typing.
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

  // Selection never scrolls the page, for pointer or keyboard alike. On
  // desktop the sticky pane moves to the pick in place; below lg the pick
  // opens the sheet and records its row as the focus-return origin, so a
  // keyboard activation (event.detail 0) keeps its place in the list
  // instead of travelling to a detached panel.
  const selectTool = (tool: ToolRowTool) => {
    setSelectedSlug(tool.slug);
    if (!isDesktop) {
      originSlugRef.current = tool.slug;
      setDetailOpen(true);
    }
  };

  // A sibling pick inside the sheet or desktop pane swaps the preview in
  // place. Below lg the pane remounts per tool, which drops focus from
  // the activated sibling button, so the sheet re-finds its close button
  // after the swap (see the effect below).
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

  // After a sibling swap inside the open sheet, focus the close button
  // again instead of leaving it on the unmounted sibling row. On desktop
  // (sheet closed) the flag is simply cleared.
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
  // the user is typing in a field, and never reach behind the open sheet:
  // its modal trap owns focus until it closes.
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
  }, [detailOpen]);

  // Viewport zone for the detail: below lg a pick opens the sheet, at lg+
  // it moves the sticky pane. Growing past lg closes an open sheet.
  useEffect(() => {
    const mq = window.matchMedia(DESKTOP_QUERY);
    const onChange = (event: MediaQueryListEvent) => {
      setIsDesktop(event.matches);
      if (event.matches) setDetailOpen(false);
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // Elevation for the sticky mobile search block, only while it is stuck
  // under the site header. Desktop keeps the block static, so the flag
  // clears at lg and above.
  useEffect(() => {
    const el = searchBarRef.current;
    if (!el) return;
    let raf = 0;
    const update = () => {
      const stuck =
        !window.matchMedia(DESKTOP_QUERY).matches &&
        el.getBoundingClientRect().top <= NAV_HEIGHT;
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
  }, []);

  return (
    <div className="min-h-screen overflow-x-clip bg-surface font-sans text-on-surface">
      <ControlRailNav />

      <main
        id="main-content"
        className="mx-auto w-full max-w-7xl px-4 pb-16 pt-10 sm:px-6 lg:pt-16"
      >
        {/* Hero: one giant display headline, two lines of subcopy, then a
            single quiet ledger line of derived facts under a hairline.
            No pill above the headline and no stat cards: the counts are
            a footnote, not a second headline competing with the title. */}
        <div>
          <h1 className="font-display text-balance text-[2rem] font-bold leading-[1.25] tracking-[-0.01em] text-on-surface sm:text-[clamp(2.75rem,6vw,4.5rem)] sm:leading-[1.05] sm:tracking-[-0.02em] lg:text-[clamp(3.5rem,6.5vw,5.75rem)] lg:leading-[1.02]">
            <span className="tabular-nums">{totalTools}</span> tools, grouped the way the app
            groups them.
          </h1>
          <p className="m3-body-large mt-5 max-w-2xl text-pretty text-on-surface-variant">
            Every entry below is synced from the app catalog. Open a tool to read what it does,
            and whether it works offline or connects only when you tap it.
          </p>
          <ul className="mt-7 flex flex-wrap items-baseline gap-x-6 gap-y-2 border-t border-outline-variant/35 pt-4">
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

        {/* Search block: the full-width bar with its result count under
            it. Below lg the whole block sticks under the site header and
            gains elevation only while stuck; rows scrolling beneath it
            stay masked by the surface background across the full bleed. */}
        <div
          ref={searchBarRef}
          className={`sticky top-[65px] z-30 -mx-4 mt-4 bg-surface px-4 pb-3 pt-3 transition-[box-shadow] duration-200 motion-reduce:transition-none sm:-mx-6 sm:px-6 lg:static lg:mx-0 lg:mt-10 lg:bg-transparent lg:px-0 lg:pb-0 lg:pt-0 lg:shadow-none ${
            searchStuck ? "shadow-[0_10px_28px_hsl(var(--md-shadow)/0.25)]" : "shadow-none"
          }`}
        >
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
                className="-mr-3 grid h-11 w-11 shrink-0 place-items-center rounded-full text-on-surface-variant transition-[background-color,color,transform] duration-150 hover:bg-surface-container-highest hover:text-on-surface active:scale-90 motion-reduce:transition-none motion-reduce:active:scale-100"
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

          <p
            id="tools-result-count"
            className="mt-3 text-sm leading-5 tabular-nums text-on-surface-variant lg:mt-4"
            aria-live="polite"
          >
            Showing {filtered.length} of {totalTools} tools
            {activeCategory !== "all" &&
              ` in ${categories.find((c) => c.id === activeCategory)?.name ?? activeCategory}`}
            {query.trim() && ` matching “${query.trim()}”`}
          </p>
        </div>

        <div className="mt-6 grid items-start gap-6 sm:gap-8 lg:mt-10 lg:grid-cols-[240px_minmax(0,1fr)_340px] lg:gap-8 xl:grid-cols-[260px_minmax(0,1fr)_380px]">
          {/* Category nav: one control in two shapes. Below lg it is a
              horizontal row of 56px chips that scrolls under fade edges;
              at lg+ the same buttons stack into a sticky rail. The
              active tonal pill is one shared-layout indicator, so the
              selection morphs between buttons on the fast spatial
              preset instead of repainting in place. */}
          <div
            role="group"
            aria-label="Filter tools by category"
            className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 pb-2 pt-1 [mask-image:linear-gradient(to_right,transparent_0,#000_18px,#000_calc(100%_-_18px),transparent_100%)] [-webkit-mask-image:linear-gradient(to_right,transparent_0,#000_18px,#000_calc(100%_-_18px),transparent_100%)] sm:-mx-6 sm:px-6 lg:sticky lg:top-24 lg:mx-0 lg:max-h-[calc(100dvh-7.5rem)] lg:flex-col lg:gap-1.5 lg:overflow-y-auto lg:overflow-x-hidden lg:px-0 lg:pb-3 lg:pr-2 lg:[mask-image:none] lg:[-webkit-mask-image:none]"
          >
            {RAIL_ITEMS.map((item) => {
              const active = activeCategory === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => pickCategory(item.id)}
                  className={`relative inline-flex min-h-[56px] shrink-0 items-center rounded-full px-5 py-3 text-left text-base leading-6 transition-[background-color,color] duration-200 focus-visible:outline-offset-[-3px] motion-reduce:transition-none lg:w-full lg:px-4 xl:px-5 ${
                    active
                      ? "font-semibold text-on-primary-container"
                      : "bg-surface-container-low font-medium text-on-surface-variant hover:bg-surface-container hover:text-on-surface active:bg-surface-container-high lg:bg-transparent lg:hover:bg-surface-container"
                  }`}
                >
                  {active && (
                    <m.span
                      aria-hidden="true"
                      layoutId="tools-category-active"
                      transition={DASH_MOTION.fast}
                      className="absolute inset-0 rounded-full bg-primary-container"
                    />
                  )}
                  <span className="relative z-10 flex w-full min-w-0 items-center gap-2.5">
                    <Symbol name={item.icon} size={20} filled={active} className="shrink-0" />
                    <span className="truncate">{item.label}</span>
                    {active && <Symbol name="check" size={18} className="shrink-0" />}
                    <span
                      className={`ml-1 shrink-0 rounded-full px-2 py-0.5 text-[13px] font-semibold leading-5 tabular-nums lg:ml-auto ${
                        active ? "" : "bg-surface-container-high text-on-surface-variant"
                      }`}
                      style={
                        active
                          ? { background: "hsl(var(--md-on-primary-container) / 0.16)" }
                          : undefined
                      }
                    >
                      {item.count}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="min-w-0">
            {filtered.length === 0 ? (
              <div className="rounded-[32px] bg-surface-container-low px-6 py-12 text-center sm:py-14">
                <span className="mx-auto grid h-14 w-14 place-items-center rounded-[20px] bg-surface-container-high text-on-surface-variant">
                  <Symbol name="search_off" size={28} />
                </span>
                <p className="mt-5 text-balance text-base font-semibold text-on-surface">
                  {trimmedQuery
                    ? `No matching tools for “${trimmedQuery}”`
                    : `No tools in ${activeCategoryName ?? "this category"}`}
                </p>
                <p className="mx-auto mt-1.5 max-w-sm text-pretty text-sm leading-5 text-on-surface-variant">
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
                  className="mt-6 min-h-[48px] rounded-full px-5 py-2.5 text-sm font-semibold leading-5 transition-[transform,border-radius] duration-150 active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-offset-[-3px]"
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
                  className={sectionIndex > 0 ? "mt-12 sm:mt-14" : undefined}
                >
                  {/* Tonal category header: a big icon tile, the category
                      name, and one counts line. New categories get more
                      air (mt-12/14 above) than rows get between each
                      other, so the section rhythm reads before the rows
                      do. */}
                  <div className="flex items-center gap-3.5">
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-surface-container-high text-on-surface-variant">
                      <Symbol name={section.cat.icon} size={22} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h2
                        id={`tools-cat-${section.cat.id}`}
                        className="m3-headline-small m3-headline-small-emphasized truncate text-on-surface"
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

                  {/* Tablet (sm to lg) shows two rows per section row; at
                      lg+ the sticky pane joins, so the list returns to one
                      column. The wrapper div is the grid cell and the
                      focus-return anchor: ToolRow's own root stays a
                      full-width button, stretched to the cell height here
                      so paired tablet rows align. */}
                  <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-[repeat(2,minmax(0,1fr))] sm:gap-3 lg:grid-cols-[minmax(0,1fr)]">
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
                onSelectSibling={selectSibling}
                headingTag="h2"
              />
            </aside>
          )}
        </div>

        {/* Detail sheet for mobile and tablet. Below lg a row pick opens
            this full-screen Dialog instead of an in-flow panel; the pane
            inside is the same contracted content the desktop aside
            shows. Radix owns the trap and Escape; the pinned strip holds
        the drag handle zone clear of the built-in close button, and
            only the pane scrolls. */}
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
                // The sheet opens from state, not a Radix Trigger, so the
                // default focus return lands on the body. Send focus back
                // to the row that opened it, then the displayed tool's
                // row, then search, always without scrolling.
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
              className="flex h-[100dvh] max-h-[100dvh] w-full max-w-none flex-col gap-0 overflow-hidden rounded-none border-0 bg-surface-container-low p-0 shadow-2xl sm:rounded-none"
            >
              <DialogTitle className="sr-only">
                Details for {inspectorTool.name}
              </DialogTitle>

              <div className="flex h-16 shrink-0 items-center justify-center">
                <span
                  aria-hidden="true"
                  className="h-1 w-9 rounded-full bg-outline-variant"
                />
              </div>

              <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto px-4 pb-6 sm:px-6 sm:pb-8">
                <ToolDetailPane
                  tool={inspectorTool}
                  description={descFor(inspectorTool)}
                  docLink={inspectorDocLink}
                  siblings={inspectorSiblings}
                  onSelectSibling={selectSibling}
                  headingTag="h2"
                />
              </div>
            </DialogContent>
          )}
        </Dialog>
      </main>

      <ColophonFooter />
    </div>
  );
}
