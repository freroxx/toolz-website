/**
 * Shared advanced markdown renderer for Toolz News surfaces
 * (/news page, admin live preview). Supports: headings, bold, italic,
 * inline code, links, bullet + ordered lists, blockquotes, fenced code
 * blocks and horizontal rules. No raw HTML is ever injected.
 */

import { isSafeWebHref } from "@/lib/newsStyle";

export function Inline({ text }: { text: string }) {
  const parts: React.ReactNode[] = [];
  const re = /(\[([^\]]+)\]\(([^)]+)\)|(https?:\/\/[^\s)]+)|`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  const pushText = (s: string) => {
    if (s) parts.push(<span key={`t${k++}`}>{s}</span>);
  };
  /** toolz:// deep links and unsafe schemes render inert: a browser tab
   *  can't honor them, and unknown schemes are an XSS vector. */
  const renderLink = (label: React.ReactNode, url: string, key: string) => {
    if (url.startsWith("toolz://") || url.startsWith("toolz:")) {
      return (
        <span
          key={key}
          className="break-all cursor-default text-on-surface-variant underline decoration-outline-variant underline-offset-[3px]"
          title="Opens inside the Toolz app"
        >
          {label}
        </span>
      );
    }
    if (!isSafeWebHref(url)) {
      return (
        <span key={key} className="break-all">
          {label}
        </span>
      );
    }
    return (
      <a key={key} href={url} target="_blank" rel="noopener noreferrer" className="box-decoration-clone break-all rounded-sm font-medium text-primary-ink underline decoration-primary/40 underline-offset-[3px] transition-[color,text-decoration-color] duration-150 [@media(hover:hover)]:hover:decoration-2 [@media(hover:hover)]:hover:decoration-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
        {label}
      </a>
    );
  };
  while ((m = re.exec(text)) !== null) {
    pushText(text.slice(last, m.index));
    last = m.index + m[0].length;
    if (m[2] && m[3]) {
      parts.push(renderLink(m[2], m[3], `l${k++}`));
    } else if (m[4]) {
      parts.push(renderLink(m[4], m[4], `l${k++}`));
    } else if (m[5]) {
      parts.push(
        <code key={`c${k++}`} className="rounded-md border border-outline-variant/30 bg-surface-container-highest px-1.5 py-0.5 font-mono text-[0.85em] [overflow-wrap:anywhere]">
          {m[5]}
        </code>,
      );
    } else if (m[6]) {
      parts.push(
        <strong key={`b${k++}`} className="font-semibold text-on-surface">
          {m[6]}
        </strong>,
      );
    } else if (m[7]) {
      parts.push(<em key={`i${k++}`}>{m[7]}</em>);
    }
  }
  pushText(text.slice(last));
  return <>{parts}</>;
}

export function NewsBody({ body, compact = false }: { body: string; compact?: boolean }) {
  const lines = body.split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let k = 0;

  while (i < lines.length) {
    const line = lines[i];
    const t = line.trim();

    // Fenced code block
    if (t.startsWith("```")) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trimStart().startsWith("```")) {
        code.push(lines[i]);
        i++;
      }
      i++;
      blocks.push(
        <pre key={`b${k++}`} className="max-w-full min-w-0 overflow-x-auto rounded-[16px] border border-outline-variant/50 bg-surface-container-highest p-4 font-mono text-[13px] leading-relaxed text-on-surface">
          <code>{code.join("\n")}</code>
        </pre>,
      );
      continue;
    }
    // Horizontal rule
    if (/^[-*_]{3,}$/.test(t)) {
      blocks.push(<hr key={`b${k++}`} className="border-outline-variant/60" />);
      i++;
      continue;
    }
    // Headings
    const h = /^(#{1,3})\s+(.*)/.exec(t);
    if (h) {
      const level = h[1].length;
      const cls = level === 1 ? "font-display text-balance m3-headline-small font-bold leading-snug text-on-surface" : level === 2 ? "font-display text-balance m3-title-large font-bold leading-snug text-on-surface" : "font-display text-balance m3-title-medium font-bold leading-snug text-on-surface";
      blocks.push(<div key={`b${k++}`} className={cls}><Inline text={h[2]} /></div>);
      i++;
      continue;
    }
    // Blockquote: consecutive ">" lines form one quote, not a stack of cards.
    if (t.startsWith(">")) {
      const quote: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quote.push(lines[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      blocks.push(
        <blockquote key={`b${k++}`} className="rounded-r-[16px] border-l-[3px] border-primary/50 bg-surface-container-low px-4 py-3 leading-relaxed text-on-surface-variant">
          <Inline text={quote.join(" ")} />
        </blockquote>,
      );
      continue;
    }
    // Bullet list (consecutive)
    if (/^[-*+]\s+/.test(t)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ""));
        i++;
      }
      blocks.push(
        <ul key={`b${k++}`} className="grid gap-1.5 pl-0.5">
          {items.map((it, j) => (
            <li key={j} className="flex gap-2.5 leading-relaxed">
              <span aria-hidden="true" className="mt-[0.6em] h-1.5 w-1.5 shrink-0 rounded-full bg-on-surface-variant/70" />
              <span className="min-w-0"><Inline text={it} /></span>
            </li>
          ))}
        </ul>,
      );
      continue;
    }
    // Ordered list (consecutive)
    if (/^\d+[.)]\s+/.test(t)) {
      const startMatch = /^(\d+)[.)]\s+/.exec(t);
      const start = startMatch ? Number(startMatch[1]) : 1;
      const items: string[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ""));
        i++;
      }
      blocks.push(
        <ol key={`b${k++}`} className="grid gap-1.5 pl-0.5" style={{ listStyle: "none" }}>
          {items.map((it, j) => (
            <li key={j} className="flex gap-2.5 leading-relaxed">
              <span className="min-w-[2ch] shrink-0 text-right font-semibold tabular-nums text-on-surface-variant">{start + j}.</span>
              <span className="min-w-0"><Inline text={it} /></span>
            </li>
          ))}
        </ol>,
      );
      continue;
    }
    if (!t) {
      i++;
      continue;
    }
    blocks.push(
      <p key={`b${k++}`} className="leading-relaxed break-words text-pretty">
        <Inline text={t} />
      </p>,
    );
    i++;
  }

  return <div className={`grid ${compact ? "gap-2" : "gap-3"}`}>{blocks}</div>;
}
