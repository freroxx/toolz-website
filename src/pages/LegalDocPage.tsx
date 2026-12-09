import ControlRailNav from "@/components/landing/ControlRailNav";
import ColophonFooter from "@/components/landing/ColophonFooter";
import { Inline } from "@/components/news/NewsBody";
import legalDocs from "@/generated/legal-docs.json";
import { appManifest } from "@/lib/tools-catalog";

interface LegalDocPageProps {
  kind: "security" | "privacy";
}

function renderMarkdownBlocks(markdown: string) {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: Array<
    | { type: "h1" | "h2" | "h3"; text: string }
    | { type: "p"; text: string }
    | { type: "ul"; items: string[] }
  > = [];

  let listItems: string[] = [];
  const flushList = () => {
    if (listItems.length > 0) {
      blocks.push({ type: "ul", items: listItems });
      listItems = [];
    }
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      flushList();
      continue;
    }
    if (line.startsWith("# ")) {
      flushList();
      blocks.push({ type: "h1", text: line.slice(2) });
    } else if (line.startsWith("## ")) {
      flushList();
      blocks.push({ type: "h2", text: line.slice(3) });
    } else if (line.startsWith("### ")) {
      flushList();
      blocks.push({ type: "h3", text: line.slice(4) });
    } else if (line.startsWith("- ")) {
      listItems.push(line.slice(2));
    } else {
      flushList();
      blocks.push({ type: "p", text: line });
    }
  }
  flushList();
  return blocks;
}

export function LegalDocPage({ kind }: LegalDocPageProps) {
  const raw = kind === "security" ? legalDocs.security : legalDocs.privacy;
  const blocks = renderMarkdownBlocks(raw || "");

  return (
    <div className="min-h-screen w-full bg-surface font-sans text-on-surface">
      <ControlRailNav />

      <main id="main-content" className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14 lg:py-16">
        <div className="mb-6 inline-flex max-w-full flex-wrap items-baseline gap-x-1.5 rounded-full border border-outline-variant/50 bg-surface-container px-4 py-2 text-xs leading-relaxed text-on-surface-variant sm:mb-8">
          <span>Synced from</span>
          <code className="font-mono text-[12px] font-medium text-on-surface">
            freroxx/toolz/{kind === "security" ? "SECURITY.md" : "PRIVACY.md"}
          </code>
          <span>(v{appManifest.app.versionName})</span>
        </div>

        <article className="rounded-[24px] border border-outline-variant/50 bg-surface-container-low px-5 py-8 sm:rounded-[28px] sm:p-10">
          {blocks.length === 0 && (
            <p className="text-sm leading-7 text-on-surface-variant sm:text-[15px]">
              This document has not been published yet.
            </p>
          )}
          {blocks.map((block, idx) => {
            if (block.type === "h1") {
              return (
                <h1
                  key={idx}
                  className="text-balance font-display text-3xl font-extrabold leading-tight tracking-tight text-on-surface sm:text-4xl"
                >
                  <Inline text={block.text} />
                </h1>
              );
            }
            if (block.type === "h2") {
              return (
                <h2
                  key={idx}
                  className="mt-10 border-t border-outline-variant/50 pt-8 font-display text-xl font-bold leading-snug tracking-tight text-on-surface first:mt-0 first:border-t-0 first:pt-0"
                >
                  <Inline text={block.text} />
                </h2>
              );
            }
            if (block.type === "h3") {
              return (
                <h3 key={idx} className="mt-6 text-base font-semibold leading-snug text-on-surface">
                  <Inline text={block.text} />
                </h3>
              );
            }
            if (block.type === "ul") {
              return (
                <ul
                  key={idx}
                  className="mt-4 list-disc space-y-2.5 break-words pl-6 text-sm leading-7 text-on-surface-variant marker:text-on-surface-variant/70 sm:text-[15px]"
                >
                  {block.items.map((item, i) => (
                    <li key={i}>
                      <Inline text={item} />
                    </li>
                  ))}
                </ul>
              );
            }
            return (
              <p
                key={idx}
                className="mt-4 max-w-[68ch] break-words text-sm leading-7 text-on-surface-variant first:mt-0 sm:text-[15px]"
              >
                <Inline text={block.text} />
              </p>
            );
          })}
        </article>
      </main>

      <ColophonFooter />
    </div>
  );
}

export default LegalDocPage;
