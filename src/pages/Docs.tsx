import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import ControlRailNav from "@/components/landing/ControlRailNav";
import ColophonFooter from "@/components/landing/ColophonFooter";
import { Symbol } from "@/components/ui/Symbol";
import {
  ExpressiveCard,
  ExpressiveSearchField,
  ExpressiveSectionHeader,
  ExpressiveShapeMorphChip,
  ExpressiveStateSurface,
  FadingEdgeScroll,
  MorphingStatusPill,
  ToolzExpressiveButton,
} from "@/components/toolz";
import { docExcerpt, groupedDocs, listDocs } from "@/lib/docs";

function groupIcon(group: string): string {
  switch (group) {
    case "project":
      return "folder_special";
    case "features":
      return "auto_awesome";
    case "web":
      return "public";
    default:
      return "description";
  }
}

export function Docs() {
  const [query, setQuery] = useState("");
  const [activeGroup, setActiveGroup] = useState<string>("all");
  const searchRef = useRef<HTMLInputElement>(null);
  const allDocs = useMemo(() => listDocs(), []);
  const allGroups = useMemo(() => groupedDocs(), []);
  const excerpts = useMemo(() => {
    const map = new Map<string, string>();
    for (const doc of allDocs) map.set(doc.slug, docExcerpt(doc));
    return map;
  }, [allDocs]);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allGroups
      .filter((group) => activeGroup === "all" || group.group === activeGroup)
      .map((group) => ({
        ...group,
        docs: group.docs.filter((doc) => {
          if (!q) return true;
          const haystack = `${doc.title} ${doc.slug} ${doc.source} ${group.label} ${group.group} ${excerpts.get(doc.slug) ?? ""}`.toLowerCase();
          return haystack.includes(q);
        }),
      }))
      .filter((group) => group.docs.length > 0);
  }, [allGroups, activeGroup, query, excerpts]);

  const hasDocs = allDocs.length > 0;
  const matchCount = groups.reduce((sum, g) => sum + g.docs.length, 0);

  return (
    <div className="toolz-bg-ambient min-h-screen w-full font-sans text-on-surface">
      <ControlRailNav />

      <main id="main-content" className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14 lg:py-16">
        <div className="flex flex-wrap items-center gap-2">
          <MorphingStatusPill
            icon="menu_book"
            text={`${allDocs.length} ${allDocs.length === 1 ? "document" : "documents"}`}
            tone="primary"
          />
          {allGroups.length > 0 && (
            <MorphingStatusPill
              icon="category"
              text={`${allGroups.length} ${allGroups.length === 1 ? "section" : "sections"}`}
              tone="neutral"
            />
          )}
        </div>
        <h1 className="mt-3.5 text-balance font-display text-3xl font-extrabold leading-tight tracking-tight text-on-surface sm:text-4xl">
          Documentation
        </h1>
        <p className="mt-2.5 max-w-2xl text-pretty text-sm leading-relaxed text-on-surface-variant sm:text-base">
          Project documents, feature notes, and website references synced straight from the Toolz repository.
        </p>

        {hasDocs && (
          <div className="mt-6 grid gap-4">
            <ExpressiveSearchField
              ref={searchRef}
              id="docs-search"
              label="Search documentation"
              value={query}
              onChange={setQuery}
              onClear={() => searchRef.current?.focus()}
              placeholder={`Search ${allDocs.length} docs`}
            />

            {allGroups.length > 1 && (
              <FadingEdgeScroll axis="x" edgeSize={18} role="group" ariaLabel="Filter docs by section">
                <div className="flex w-max gap-2 pb-1">
                  <ExpressiveShapeMorphChip
                    selected={activeGroup === "all"}
                    label="All docs"
                    count={allDocs.length}
                    leadingIcon={<Symbol name="apps" size={16} filled={activeGroup === "all"} />}
                    onClick={() => setActiveGroup("all")}
                  />
                  {allGroups.map((group) => {
                    const selected = activeGroup === group.group;
                    return (
                      <ExpressiveShapeMorphChip
                        key={group.group}
                        selected={selected}
                        label={group.label}
                        count={group.docs.length}
                        leadingIcon={
                          <Symbol name={groupIcon(group.group)} size={16} filled={selected} />
                        }
                        onClick={() => setActiveGroup(group.group)}
                      />
                    );
                  })}
                </div>
              </FadingEdgeScroll>
            )}

            {(query.trim() || activeGroup !== "all") && (
              <p className="text-sm tabular-nums text-on-surface-variant" aria-live="polite">
                {matchCount} of {allDocs.length}{" "}
                {allDocs.length === 1 ? "document" : "documents"} shown
              </p>
            )}
          </div>
        )}

        {!hasDocs ? (
          <ExpressiveStateSurface
            className="mt-8"
            icon="menu_book"
            title="Documentation is not synced yet"
            description="The synced docs payload is empty. Run the app sync and rebuild to publish the project documents here."
            secondaryAction={
              <ToolzExpressiveButton asChild size="sm" glass>
                <Link to="/">
                  <Symbol name="home" size={18} />
                  <span>Return home</span>
                </Link>
              </ToolzExpressiveButton>
            }
          />
        ) : groups.length === 0 ? (
          <ExpressiveStateSurface
            className="mt-8"
            icon="search_off"
            title={
              query.trim()
                ? `No documents match “${query.trim()}”`
                : "No documents in this section"
            }
            description="Try a shorter search, or browse all sections."
            actionLabel="Show all documents"
            onAction={() => {
              setQuery("");
              setActiveGroup("all");
              searchRef.current?.focus();
            }}
          />
        ) : (
          <div className="mt-8 grid gap-9 sm:mt-10">
            {groups.map((group) => (
              <section key={group.group} aria-labelledby={`docs-group-${group.group}`}>
                <ExpressiveSectionHeader
                  id={`docs-group-${group.group}`}
                  title={group.label}
                  leadingIcon={groupIcon(group.group)}
                  accent
                  trailing={
                    <MorphingStatusPill text={group.docs.length} tone="neutral" />
                  }
                />
                <ExpressiveCard
                  shape="extraLarge"
                  className="mt-2.5 divide-y divide-outline-variant/35"
                >
                  {group.docs.map((doc) => (
                    <Link
                      key={doc.slug}
                      to={`/docs/${doc.slug}`}
                      className="group flex items-start gap-3.5 px-5 py-4 no-underline transition-colors duration-150 active:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary motion-reduce:transition-none [@media(hover:hover)]:hover:bg-surface-container-high/55 sm:px-6 sm:py-5"
                    >
                      <span
                        aria-hidden="true"
                        className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-[12px] bg-surface-container-high text-primary-ink transition-transform duration-150 [@media(hover:hover)]:group-hover:scale-105"
                      >
                        <Symbol name={groupIcon(group.group)} size={20} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-balance text-base font-semibold leading-snug text-on-surface">
                          {doc.title}
                        </span>
                        {excerpts.get(doc.slug) && (
                          <span className="mt-1 line-clamp-2 block text-pretty text-sm leading-relaxed text-on-surface-variant">
                            {excerpts.get(doc.slug)}
                          </span>
                        )}
                        <span className="mt-2.5 flex flex-wrap items-center gap-2">
                          <code
                            title={doc.source}
                            className="inline-flex max-w-full items-center gap-1 truncate rounded-full border border-outline-variant/35 bg-surface-container-highest px-2.5 py-0.5 font-mono text-[11px] font-medium text-on-surface-variant"
                          >
                            {doc.source}
                          </code>
                        </span>
                      </span>
                      <Symbol
                        name="chevron_right"
                        size={20}
                        className="mt-2 shrink-0 text-on-surface-variant/60 transition-[color,transform] duration-150 motion-reduce:transition-none [@media(hover:hover)]:group-hover:translate-x-0.5 [@media(hover:hover)]:group-hover:text-on-surface"
                      />
                    </Link>
                  ))}
                </ExpressiveCard>
              </section>
            ))}
          </div>
        )}
      </main>

      <ColophonFooter />
    </div>
  );
}

export default Docs;
