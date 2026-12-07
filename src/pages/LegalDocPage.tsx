import ControlRailNav from "@/components/landing/ControlRailNav";
import ColophonFooter from "@/components/landing/ColophonFooter";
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
    <div className="min-h-screen w-full" style={{ background: "hsl(var(--md-surface))" }}>
      <ControlRailNav />

      <main id="main-content" className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:py-16">
        <div
          className="mb-8 rounded-[20px] px-4 py-3 text-xs text-on-surface-variant"
          style={{
            background: "hsl(var(--md-surface-container))",
            border: "1px solid hsl(var(--md-outline-variant) / 0.5)",
          }}
        >
          Synced from{" "}
          <code className="font-mono text-on-surface">
            freroxx/toolz/{kind === "security" ? "SECURITY.md" : "PRIVACY.md"}
          </code>{" "}
          (v{appManifest.app.versionName}).
        </div>

        <article className="space-y-4">
          {blocks.map((block, idx) => {
            if (block.type === "h1") {
              return (
                <h1 key={idx} className="text-3xl font-bold tracking-tight text-on-surface sm:text-4xl">
                  {block.text}
                </h1>
              );
            }
            if (block.type === "h2") {
              return (
                <h2 key={idx} className="pt-6 text-xl font-bold tracking-tight text-on-surface">
                  {block.text}
                </h2>
              );
            }
            if (block.type === "h3") {
              return (
                <h3 key={idx} className="pt-3 text-base font-semibold text-on-surface">
                  {block.text}
                </h3>
              );
            }
            if (block.type === "ul") {
              return (
                <ul key={idx} className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-on-surface-variant">
                  {block.items.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              );
            }
            return (
              <p key={idx} className="text-sm leading-relaxed text-on-surface-variant sm:text-base">
                {block.text}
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
