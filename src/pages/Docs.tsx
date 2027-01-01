import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import ControlRailNav from "@/components/landing/ControlRailNav";
import ColophonFooter from "@/components/landing/ColophonFooter";
import { Symbol } from "@/components/ui/Symbol";
import {
  ExpressiveCard,
  ExpressiveSearchField,
  ExpressiveSectionHeader,
  ExpressiveStateSurface,
  ToolzExpressiveButton,
} from "@/components/toolz";
import { docExcerpt, groupedDocs, listDocs } from "@/lib/docs";

export function Docs() {
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const allDocs = useMemo(() => listDocs(), []);
  const excerpts = useMemo(() => {
    const map = new Map<string, string>();
    for (const doc of allDocs) map.set(doc.slug, docExcerpt(doc));
    return map;
  }, [allDocs]);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return groupedDocs()
      .map((group) => ({
        ...group,
        docs: group.docs.filter((doc) => {
          if (!q) return true;
          const haystack = `${doc.title} ${doc.slug} ${doc.source} ${group.label} ${group.group} ${excerpts.get(doc.slug) ?? ""}`.toLowerCase();
          return haystack.includes(q);
        }),
      }))
      .filter((group) => group.docs.length > 0);
  }, [query, excerpts]);

  const hasDocs = allDocs.length > 0;
  const matchCount = groups.reduce((sum, g) => sum + g.docs.length, 0);

  return (
    <div className="toolz-bg-ambient min-h-screen w-full font-sans text-on-surface">
      <ControlRailNav />

      <main id="main-content" className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14 lg:py-16">
        <h1 className="text-balance font-display text-3xl font-extrabold leading-tight tracking-tight text-on-surface sm:text-4xl">
          Documentation
        </h1>
        <p className="mt-2.5 max-w-xl text-pretty text-sm leading-relaxed text-on-surface-variant sm:text-base">
          Project documents, feature notes, and website references, rendered for the web.
        </p>

        {hasDocs && (
          <div className="mt-6">
            <ExpressiveSearchField
              ref={searchRef}
              id="docs-search"
              label="Search documentation"
              value={query}
              onChange={setQuery}
              onClear={() => searchRef.current?.focus()}
              placeholder="Search docs"
            />
            {query.trim() && (
              <p className="mt-2 text-sm text-on-surface-variant" aria-live="polite">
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
            title={`No documents match “${query.trim()}”`}
            description="Try a shorter search, or browse the full list."
            actionLabel="Show all documents"
            onAction={() => {
              setQuery("");
              searchRef.current?.focus();
            }}
          />
        ) : (
          <div className="mt-8 grid gap-10 sm:mt-10">
            {groups.map((group) => (
              <section key={group.group} aria-labelledby={`docs-group-${group.group}`}>
                <ExpressiveSectionHeader
                  id={`docs-group-${group.group}`}
                  title={group.label}
                  trailing={
                    <span className="text-sm tabular-nums text-on-surface-variant">
                      {group.docs.length}
                    </span>
                  }
                />
                <ExpressiveCard shape="extraLarge" className="mt-2 divide-y divide-outline-variant/40">
                  {group.docs.map((doc) => (
                    <Link
                      key={doc.slug}
                      to={`/docs/${doc.slug}`}
                      className="group block px-5 py-5 no-underline transition-colors duration-150 active:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary motion-reduce:transition-none [@media(hover:hover)]:hover:bg-surface-container sm:px-6 sm:py-6"
                    >
                      <span className="flex items-start gap-3">
                        <span className="min-w-0 flex-1">
                          <span className="block text-balance text-base font-semibold leading-snug text-on-surface">
                            {doc.title}
                          </span>
                          {excerpts.get(doc.slug) && (
                            <span className="mt-1.5 line-clamp-2 block text-pretty text-sm leading-relaxed text-on-surface-variant">
                              {excerpts.get(doc.slug)}
                            </span>
                          )}
                          <code
                            title={doc.source}
                            className="mt-2.5 block truncate font-mono text-xs text-on-surface-variant"
                          >
                            {doc.source}
                          </code>
                        </span>
                        <Symbol
                          name="chevron_right"
                          size={20}
                          className="mt-1 shrink-0 text-on-surface-variant/60 transition-colors duration-150 motion-reduce:transition-none [@media(hover:hover)]:group-hover:text-on-surface-variant"
                        />
                      </span>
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
