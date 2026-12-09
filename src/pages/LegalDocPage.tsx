import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import ControlRailNav from "@/components/landing/ControlRailNav";
import ColophonFooter from "@/components/landing/ColophonFooter";
import { MarkdownArticle } from "@/components/docs/MarkdownArticle";
import { getDoc, stripMarkdownInline } from "@/lib/docs";
import { appManifest } from "@/lib/tools-catalog";

interface LegalDocPageProps {
  kind: "security" | "privacy";
}

export function LegalDocPage({ kind }: LegalDocPageProps) {
  const doc = getDoc(kind);
  const source =
    doc?.source ?? `freroxx/toolz/${kind === "security" ? "SECURITY.md" : "PRIVACY.md"}`;
  const fallbackTitle = kind === "security" ? "Security Policy" : "Privacy Policy";
  const title = doc ? stripMarkdownInline(doc.title) || doc.title : fallbackTitle;
  const { hash } = useLocation();

  // Mirror DocPage: /security and /privacy are sibling routes rendering this
  // same component, so a kind switch must reset scroll, and a cold load
  // carrying a heading hash must land on that heading once it renders.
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
  }, [kind, hash, doc]);

  return (
    <div className="min-h-screen w-full bg-surface font-sans text-on-surface">
      <ControlRailNav />

      <main id="main-content" className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14 lg:py-16">
        <article className="rounded-[24px] border border-outline-variant/50 bg-surface-container-low px-5 py-8 sm:rounded-[28px] sm:p-10">
          <h1 className="text-balance font-display text-3xl font-extrabold leading-tight tracking-tight text-on-surface sm:text-4xl">
            {title}
          </h1>

          <div className="mt-4 inline-flex max-w-full flex-wrap items-baseline gap-x-1.5 rounded-full border border-outline-variant/50 bg-surface-container px-4 py-2 text-xs leading-relaxed text-on-surface-variant">
            <span>Synced from</span>
            <code
              title={source}
              className="min-w-0 font-mono text-[12px] font-medium text-on-surface [overflow-wrap:anywhere]"
            >
              {source}
            </code>
            <span>(v{appManifest.app.versionName})</span>
          </div>

          {!doc ? (
            <p className="mt-6 text-sm leading-relaxed text-on-surface-variant sm:text-[15px]">
              This document has not been published yet.
            </p>
          ) : (
            <div className="mt-6 min-w-0 sm:mt-8">
              <MarkdownArticle markdown={doc.markdown} title={title} headings={doc.headings} />
              {!doc.markdown.trim() && (
                <p className="text-sm leading-relaxed text-on-surface-variant sm:text-[15px]">
                  This document has not been published yet.
                </p>
              )}
            </div>
          )}
        </article>
      </main>

      <ColophonFooter />
    </div>
  );
}

export default LegalDocPage;
