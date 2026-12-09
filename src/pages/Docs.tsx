import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import ControlRailNav from "@/components/landing/ControlRailNav";
import ColophonFooter from "@/components/landing/ColophonFooter";
import { Symbol } from "@/components/ui/Symbol";
import { docExcerpt, groupedDocs, listDocs } from "@/lib/docs";

const FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface";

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
    <div className="min-h-screen w-full bg-surface font-sans text-on-surface">
      <ControlRailNav />

      <main id="main-content" className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14 lg:py-16">
        <h1 className="text-balance font-display text-3xl font-extrabold leading-tight tracking-tight text-on-surface sm:text-4xl">
          Documentation
        </h1>
        <p className="mt-2.5 max-w-xl text-pretty text-sm leading-relaxed text-on-surface-variant sm:text-base">
          Project documents and feature notes synced from the Toolz repository and rendered for the web.
        </p>

        {hasDocs && (
          <div className="mt-6">
            <label htmlFor="docs-search" className="sr-only">
              Search documentation
            </label>
            <div className="flex h-12 items-center gap-2.5 rounded-full border border-outline-variant/60 bg-surface-container-high px-4 transition-shadow duration-200 focus-within:ring-2 focus-within:ring-primary">
              <Symbol name="search" size={20} className="shrink-0 text-on-surface-variant" />
              <input
                ref={searchRef}
                id="docs-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search docs"
                enterKeyHint="search"
                autoComplete="off"
                className="min-w-0 flex-1 bg-transparent text-[16px] text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setQuery("");
                    searchRef.current?.focus();
                  }}
                  className={`-mr-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-on-surface-variant transition-colors duration-150 active:bg-surface-container-highest motion-reduce:transition-none [@media(hover:hover)]:hover:bg-surface-container-highest [@media(hover:hover)]:hover:text-on-surface ${FOCUS}`}
                >
                  <Symbol name="close" size={20} />
                </button>
              )}
            </div>
            {query.trim() && (
              <p className="mt-2 text-sm text-on-surface-variant" aria-live="polite">
                {matchCount} of {allDocs.length}{" "}
                {allDocs.length === 1 ? "document" : "documents"} shown
              </p>
            )}
          </div>
        )}

        {!hasDocs ? (
          <div className="mt-8 rounded-[28px] bg-surface-container-low px-6 py-12 text-center sm:py-16">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-secondary-container text-on-secondary-container">
              <Symbol name="menu_book" size={22} />
            </span>
            <h2 className="mt-4 font-display text-lg font-bold text-on-surface">
              Documentation is not synced yet
            </h2>
            <p className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-on-surface-variant">
              The synced docs payload is empty. Run the app sync and rebuild to publish the project
              documents here.
            </p>
            <Link
              to="/"
              className={`mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-primary px-5 py-2 text-sm font-semibold text-on-primary no-underline [@media(hover:hover)]:hover:bg-primary/90 ${FOCUS}`}
            >
              <Symbol name="home" size={18} />
              <span>Return home</span>
            </Link>
          </div>
        ) : groups.length === 0 ? (
          <div className="mt-8 rounded-[28px] bg-surface-container-low px-6 py-12 text-center sm:py-16">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-secondary-container text-on-secondary-container">
              <Symbol name="search_off" size={22} />
            </span>
            <h2 className="mt-4 font-display text-lg font-bold text-on-surface">
              No documents match &ldquo;{query.trim()}&rdquo;
            </h2>
            <p className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-on-surface-variant">
              Try a shorter search, or browse the full list.
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery("");
                searchRef.current?.focus();
              }}
              className={`mt-5 inline-flex min-h-[44px] items-center rounded-full bg-primary px-5 py-2 text-sm font-semibold text-on-primary [@media(hover:hover)]:hover:bg-primary/90 ${FOCUS}`}
            >
              Show all documents
            </button>
          </div>
        ) : (
          <div className="mt-8 grid gap-10 sm:mt-10">
            {groups.map((group) => (
              <section key={group.group} aria-labelledby={`docs-group-${group.group}`}>
                <div className="flex items-baseline gap-2.5">
                  <h2
                    id={`docs-group-${group.group}`}
                    className="font-display text-lg font-bold tracking-tight text-on-surface sm:text-xl"
                  >
                    {group.label}
                  </h2>
                  <span className="text-sm tabular-nums text-on-surface-variant">{group.docs.length}</span>
                </div>
                <div className="mt-3 divide-y divide-outline-variant/40 overflow-hidden rounded-[24px] border border-outline-variant/55 bg-surface-container-low sm:rounded-[28px]">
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
                </div>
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
