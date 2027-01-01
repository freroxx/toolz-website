import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import ControlRailNav from "@/components/landing/ControlRailNav";
import ColophonFooter from "@/components/landing/ColophonFooter";
import { MarkdownArticle } from "@/components/docs/MarkdownArticle";
import { ExpressiveCard, MorphingStatusPill } from "@/components/toolz";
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
    <div className="toolz-bg-ambient min-h-screen w-full font-sans text-on-surface">
      <ControlRailNav />

      <main id="main-content" className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14 lg:py-16">
        <ExpressiveCard shape="extraLarge" className="px-5 py-8 sm:p-10">
          <article>
          <h1 className="text-balance font-display text-3xl font-extrabold leading-tight tracking-tight text-on-surface sm:text-4xl">
            {title}
          </h1>

          <MorphingStatusPill
            className="mt-4 max-w-full flex-wrap"
            text={
              <>
                Synced from <code title={source} className="font-mono text-[11px] font-medium text-on-surface [overflow-wrap:anywhere]">{source}</code> (v{appManifest.app.versionName})
              </>
            }
          />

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
        </ExpressiveCard>
      </main>

      <ColophonFooter />
    </div>
  );
}

export default LegalDocPage;
