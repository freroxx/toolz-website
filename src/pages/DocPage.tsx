import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import ControlRailNav from "@/components/landing/ControlRailNav";
import ColophonFooter from "@/components/landing/ColophonFooter";
import { MarkdownArticle } from "@/components/docs/MarkdownArticle";
import { Symbol } from "@/components/ui/Symbol";
import {
  GROUP_LABELS,
  docTocHeadings,
  getDoc,
  stripMarkdownInline,
  type DocHeading,
} from "@/lib/docs";
import { appManifest } from "@/lib/tools-catalog";

const FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface";

function TocList({
  headings,
  idPrefix,
  activeId,
  onNavigate,
}: {
  headings: DocHeading[];
  idPrefix: string;
  activeId?: string;
  onNavigate?: () => void;
}) {
  return (
    <ul className="grid gap-0.5">
      {headings.map((heading, idx) => {
        const active = activeId === heading.id;
        return (
          <li key={`${idPrefix}-${heading.id}-${idx}`}>
            <a
              href={`#${heading.id}`}
              onClick={onNavigate}
              aria-current={active ? "true" : undefined}
              className={`flex min-h-[44px] items-center rounded-[10px] px-2.5 py-1.5 text-sm leading-snug no-underline transition-colors duration-150 active:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary motion-reduce:transition-none [@media(hover:hover)]:hover:bg-surface-container ${
                active
                  ? "bg-surface-container font-semibold text-on-surface"
                  : heading.depth === 1
                    ? "font-medium text-on-surface"
                    : "text-on-surface-variant"
              } [@media(hover:hover)]:hover:text-on-surface`}
              style={{ paddingLeft: `${10 + Math.max(0, heading.depth - 1) * 14}px` }}
            >
              <span className="line-clamp-2 min-w-0">
                {stripMarkdownInline(heading.text) || heading.id}
              </span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

export function DocPage() {
  const { slug = "" } = useParams();
  const { hash } = useLocation();
  const doc = useMemo(() => getDoc(slug), [slug]);
  // Depth 1-3 from the synced headings, minus a leading h1 that merely
  // repeats the page title already rendered above the article.
  const tocHeadings = useMemo(() => (doc ? docTocHeadings(doc) : []), [doc]);
  const [activeId, setActiveId] = useState<string | undefined>(undefined);
  const mobileTocRef = useRef<HTMLDetailsElement>(null);

  // Scrollspy: highlight the last TOC entry whose heading has scrolled
  // above the sticky nav offset (headings carry scroll-mt-24).
  useEffect(() => {
    if (tocHeadings.length === 0) {
      setActiveId(undefined);
      return;
    }
    let raf = 0;
    const update = () => {
      raf = 0;
      let current: string | undefined;
      for (const heading of tocHeadings) {
        const el = document.getElementById(heading.id);
        if (el && el.getBoundingClientRect().top <= 120) current = heading.id;
      }
      // A short final section may never cross the threshold line because the
      // page cannot scroll far enough; pin the last heading once the bottom
      // is reached (guarded so a page shorter than the viewport is exempt).
      const scroller = document.documentElement;
      const maxScroll = scroller.scrollHeight - window.innerHeight;
      if (maxScroll > 4 && window.scrollY >= maxScroll - 4) {
        current = tocHeadings[tocHeadings.length - 1].id;
      }
      setActiveId(current);
    };
    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [tocHeadings]);

  // Same-route navigation (/docs/a to /docs/b) keeps the old scroll
  // position; reset to the top unless the URL carries a heading anchor.
  useEffect(() => {
    if (hash) {
      let id = hash.slice(1);
      try {
        id = decodeURIComponent(id);
      } catch {
        id = hash.slice(1);
      }
      const el = document.getElementById(id);
      if (el) {
        el.scrollIntoView({ block: "start" });
        return;
      }
    }
    window.scrollTo(0, 0);
  }, [slug, hash, doc]);

  if (!doc) {
    return (
      <div className="min-h-screen w-full bg-surface font-sans text-on-surface">
        <ControlRailNav />
        <main id="main-content" className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
          <div className="rounded-[28px] border border-outline-variant/55 bg-surface-container-low p-6 text-center sm:rounded-[32px] sm:p-10">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-secondary-container text-on-secondary-container">
              <Symbol name="menu_book" size={22} />
            </span>
            <h1 className="mt-4 font-display text-3xl font-extrabold leading-tight tracking-tight text-balance text-on-surface sm:text-4xl">
              Document not found
            </h1>
            <p className="mx-auto mt-2.5 max-w-md text-pretty text-sm leading-relaxed text-on-surface-variant sm:text-base">
              No document matches &ldquo;{slug}&rdquo;. It may have been renamed, or the docs have
              not synced yet.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link
                to="/docs"
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-on-primary no-underline transition-[background-color,transform] duration-200 ease-out active:scale-[0.97] motion-reduce:active:scale-100 [@media(hover:hover)]:hover:bg-primary/90 ${FOCUS}`}
              >
                <Symbol name="menu_book" size={18} />
                <span>Browse all docs</span>
              </Link>
              <Link
                to="/"
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-full bg-surface-container-high px-5 py-2.5 text-sm font-semibold text-on-surface no-underline transition-[background-color,transform] duration-200 ease-out active:scale-[0.97] motion-reduce:active:scale-100 [@media(hover:hover)]:hover:bg-surface-container-highest ${FOCUS}`}
              >
                <Symbol name="home" size={18} />
                <span>Return home</span>
              </Link>
            </div>
          </div>
        </main>
        <ColophonFooter />
      </div>
    );
  }

  const title = stripMarkdownInline(doc.title) || doc.title;

  return (
    <div className="min-h-screen w-full bg-surface font-sans text-on-surface">
      <ControlRailNav />

      <main id="main-content" className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        <Link
          to="/docs"
          className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-2 text-sm font-medium text-on-surface-variant no-underline transition-colors active:text-on-surface [@media(hover:hover)]:hover:text-on-surface ${FOCUS}`}
        >
          <Symbol name="arrow_back" size={18} />
          <span>All docs</span>
        </Link>

        <p className="mt-3 text-sm font-medium text-on-surface-variant">
          {GROUP_LABELS[doc.group]}
        </p>
        <h1 className="mt-1.5 max-w-3xl text-balance font-display text-3xl font-extrabold leading-tight tracking-tight text-on-surface sm:text-4xl">
          {title}
        </h1>

        <div className="mt-3 flex max-w-full flex-wrap items-baseline gap-x-1.5 text-sm leading-relaxed text-on-surface-variant">
          <span>Synced from</span>
          <code
            title={doc.source}
            className="min-w-0 font-mono text-[12px] font-medium text-on-surface [overflow-wrap:anywhere]"
          >
            {doc.source}
          </code>
          <span>(v{appManifest.app.versionName})</span>
        </div>

        {tocHeadings.length > 0 && (
          <details ref={mobileTocRef} className="group mt-6 rounded-[20px] border border-outline-variant/50 bg-surface-container-low px-4 lg:hidden">
            <summary
              className={`flex min-h-[44px] cursor-pointer list-none items-center justify-between rounded-sm text-sm font-semibold text-on-surface [&::-webkit-details-marker]:hidden ${FOCUS}`}
            >
              <span>On this page</span>
              <Symbol
                name="expand_more"
                size={20}
                className="text-on-surface-variant transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
              />
            </summary>
            <nav aria-label="Table of contents" className="pb-3 pt-1">
              <TocList
                headings={tocHeadings}
                idPrefix="mobile"
                activeId={activeId}
                onNavigate={() => {
                  if (mobileTocRef.current) mobileTocRef.current.open = false;
                }}
              />
            </nav>
          </details>
        )}

        <div
          className={`mt-6 grid gap-10 sm:mt-8 ${
            tocHeadings.length > 0 ? "lg:grid-cols-[minmax(0,1fr)_250px]" : ""
          }`}
        >
          <article className="min-w-0">
            <MarkdownArticle markdown={doc.markdown} title={title} headings={doc.headings} />
            {!doc.markdown.trim() && (
              <p className="text-sm leading-relaxed text-on-surface-variant sm:text-[15px]">
                This document has no content yet.
              </p>
            )}
            <div className="mt-10 border-t border-outline-variant/50 pt-6">
              <Link
                to="/docs"
                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-2 text-sm font-medium text-on-surface-variant no-underline transition-colors active:text-on-surface [@media(hover:hover)]:hover:text-on-surface ${FOCUS}`}
              >
                <Symbol name="arrow_back" size={18} />
                <span>Back to all docs</span>
              </Link>
            </div>
          </article>

          {tocHeadings.length > 0 && (
            <aside className="hidden min-w-0 lg:block" aria-label="On this page">
              <nav className="sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto border-l border-outline-variant/40 pb-4 pl-3 pr-1">
                <h2 className="px-2.5 text-sm font-semibold text-on-surface">On this page</h2>
                <div className="mt-2">
                  <TocList headings={tocHeadings} idPrefix="desktop" activeId={activeId} />
                </div>
              </nav>
            </aside>
          )}
        </div>
      </main>

      <ColophonFooter />
    </div>
  );
}

export default DocPage;
