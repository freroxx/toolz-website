import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import ControlRailNav from "@/components/landing/ControlRailNav";
import ColophonFooter from "@/components/landing/ColophonFooter";
import { MarkdownArticle } from "@/components/docs/MarkdownArticle";
import { Symbol } from "@/components/ui/Symbol";
import {
  ExpressiveCard,
  ExpressiveDisclosure,
  ExpressiveSectionHeader,
  ExpressiveStateSurface,
  ExpressiveSupportingPaneScaffold,
  FadingEdgeScroll,
  ToolzExpressiveButton,
  ToolzExpressiveTextButton,
  ToolzTonalExpressiveButton,
} from "@/components/toolz";
import {
  GROUP_LABELS,
  docTocHeadings,
  getDoc,
  stripMarkdownInline,
  type DocHeading,
} from "@/lib/docs";
import { appManifest } from "@/lib/tools-catalog";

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
              className={`flex min-h-[44px] items-center rounded-full px-3 py-1.5 text-sm leading-snug no-underline transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary motion-reduce:transition-none ${
                active
                  ? "bg-primary-container font-semibold text-on-primary-container"
                  : heading.depth === 1
                    ? "font-medium text-on-surface [@media(hover:hover)]:hover:bg-surface-container-high/70"
                    : "text-on-surface-variant [@media(hover:hover)]:hover:bg-surface-container-high/70 [@media(hover:hover)]:hover:text-on-surface"
              }`}
              style={{ paddingLeft: `${12 + Math.max(0, heading.depth - 1) * 12}px` }}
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
  const tocHeadings = useMemo(() => (doc ? docTocHeadings(doc) : []), [doc]);
  const [activeId, setActiveId] = useState<string | undefined>(undefined);
  const [mobileTocOpen, setMobileTocOpen] = useState(false);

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
      <div className="toolz-bg-ambient min-h-screen w-full font-sans text-on-surface">
        <ControlRailNav />
        <main id="main-content" className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
          <ExpressiveStateSurface
            icon="menu_book"
            title="Document not found"
            description={`No document matches “${slug}”. It may have been renamed, or the docs have not synced yet.`}
            secondaryAction={
              <div className="flex flex-wrap justify-center gap-3">
                <ToolzExpressiveButton asChild size="sm" glass>
                  <Link to="/docs">
                    <Symbol name="menu_book" size={18} />
                    <span>Browse all docs</span>
                  </Link>
                </ToolzExpressiveButton>
                <ToolzTonalExpressiveButton asChild size="sm" glass>
                  <Link to="/">
                    <Symbol name="home" size={18} />
                    <span>Return home</span>
                  </Link>
                </ToolzTonalExpressiveButton>
              </div>
            }
          />
        </main>
        <ColophonFooter />
      </div>
    );
  }

  const title = stripMarkdownInline(doc.title) || doc.title;

  return (
    <div className="toolz-bg-ambient min-h-screen w-full font-sans text-on-surface">
      <ControlRailNav />

      <main id="main-content" className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        <ToolzTonalExpressiveButton asChild size="sm" glass>
          <Link to="/docs">
            <Symbol name="arrow_back" size={18} />
            <span>All docs</span>
          </Link>
        </ToolzTonalExpressiveButton>

        {/* Clean document header */}
        <header className="mt-5">
          <p className="m3-label-large text-primary-ink">
            {GROUP_LABELS[doc.group]}
          </p>
          <h1 className="mt-1 max-w-3xl text-balance font-display text-3xl font-extrabold leading-tight tracking-tight text-on-surface sm:text-4xl">
            {title}
          </h1>
          <p className="mt-2 font-mono text-xs text-on-surface-variant">
            {doc.source} · v{appManifest.app.versionName}
          </p>
        </header>

        {/* Mobile TOC disclosure */}
        {tocHeadings.length > 0 && (
          <ExpressiveDisclosure
            asCard
            compactGlass
            shape="large"
            open={mobileTocOpen}
            onOpenChange={setMobileTocOpen}
            className="mt-5 lg:hidden"
            summary={
              <span className="flex items-center gap-2.5 text-sm font-semibold text-on-surface">
                <Symbol name="toc" size={18} className="text-primary-ink" />
                <span>On this page</span>
              </span>
            }
          >
            <nav aria-label="Table of contents">
              <TocList
                headings={tocHeadings}
                idPrefix="mobile"
                activeId={activeId}
                onNavigate={() => setMobileTocOpen(false)}
              />
            </nav>
          </ExpressiveDisclosure>
        )}

        <ExpressiveSupportingPaneScaffold
          className="mt-6"
          mainPane={
            <ExpressiveCard shape="extraLarge" className="min-w-0 p-5 sm:p-8 lg:p-10">
              <article className="min-w-0">
                <MarkdownArticle markdown={doc.markdown} title={title} headings={doc.headings} />
                {!doc.markdown.trim() && (
                  <p className="text-sm leading-relaxed text-on-surface-variant sm:text-[15px]">
                    This document has no content yet.
                  </p>
                )}
                <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-outline-variant/40 pt-6">
                  <ToolzTonalExpressiveButton asChild size="sm" glass>
                    <Link to="/docs">
                      <Symbol name="arrow_back" size={18} />
                      <span>Back to all docs</span>
                    </Link>
                  </ToolzTonalExpressiveButton>
                  <ToolzExpressiveTextButton
                    size="sm"
                    onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
                  >
                    <Symbol name="arrow_upward" size={16} />
                    <span>Top</span>
                  </ToolzExpressiveTextButton>
                </div>
              </article>
            </ExpressiveCard>
          }
          supportingPane={
            tocHeadings.length > 0 ? (
              <aside className="hidden min-w-0 lg:block" aria-label="On this page">
                <ExpressiveCard compactGlass shape="extraLarge" className="sticky top-24 p-3">
                  <ExpressiveSectionHeader
                    as="h2"
                    title="On this page"
                    leadingIcon="toc"
                    accent
                    className="mb-1 px-2"
                  />
                  <FadingEdgeScroll
                    axis="y"
                    edgeSize={18}
                    className="max-h-[calc(100dvh-11rem)] pr-0.5"
                  >
                    <nav aria-label="Table of contents">
                      <TocList headings={tocHeadings} idPrefix="desktop" activeId={activeId} />
                    </nav>
                  </FadingEdgeScroll>
                </ExpressiveCard>
              </aside>
            ) : undefined
          }
        />
      </main>

      <ColophonFooter />
    </div>
  );
}

export default DocPage;
