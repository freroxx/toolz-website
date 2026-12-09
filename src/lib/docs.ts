/**
 * Registry over the synced docs payload (`src/generated/docs.json`, produced
 * by scripts/sync-app.mjs from the Toolz app repo). The payload shape is:
 *
 *   { docs: [{ slug, title, source, group, markdown, headings }] }
 *
 * Parsing is defensive on purpose: the generated file may be an empty stub
 * before sync runs, entries may be malformed, and duplicate slugs keep the
 * first entry (the sync agent resolves root-vs-docs/ collisions, this is a
 * second line of defence). A missing file will fail the build at import
 * time, so sync must land docs.json before the integrator builds.
 */
import docsData from "@/generated/docs.json";

export type DocGroup = "project" | "features";

export interface DocHeading {
  depth: number;
  text: string;
  id: string;
}

export interface DocEntry {
  slug: string;
  title: string;
  source: string;
  group: DocGroup;
  markdown: string;
  headings: DocHeading[];
}

export const GROUP_LABELS: Record<DocGroup, string> = {
  project: "Project",
  features: "Feature notes",
};

const GROUP_ORDER: DocGroup[] = ["project", "features"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseHeadings(raw: unknown): DocHeading[] {
  if (!Array.isArray(raw)) return [];
  const headings: DocHeading[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const text = typeof item.text === "string" ? item.text : "";
    const id = typeof item.id === "string" ? item.id : "";
    if (!id) continue;
    const depth =
      typeof item.depth === "number" && Number.isFinite(item.depth)
        ? Math.min(6, Math.max(1, Math.round(item.depth)))
        : 2;
    headings.push({ depth, text, id });
  }
  return headings;
}

function parseDocs(raw: unknown): DocEntry[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const docs: DocEntry[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const slug = typeof item.slug === "string" ? item.slug.trim() : "";
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    docs.push({
      slug,
      title: typeof item.title === "string" && item.title.trim() ? item.title : slug,
      source: typeof item.source === "string" && item.source.trim() ? item.source : `${slug}.md`,
      group: item.group === "project" ? "project" : "features",
      markdown: typeof item.markdown === "string" ? item.markdown : "",
      headings: parseHeadings(item.headings),
    });
  }
  return docs;
}

const DOCS: DocEntry[] = parseDocs((docsData as { docs?: unknown }).docs);

/** All docs in payload order (first occurrence wins on duplicate slugs). */
export function listDocs(): DocEntry[] {
  return DOCS;
}

export function getDoc(slug: string): DocEntry | undefined {
  const wanted = slug.trim();
  return DOCS.find((d) => d.slug === wanted) ?? DOCS.find((d) => d.slug === wanted.toLowerCase());
}

/** Docs grouped by their `group`, project first, empty groups omitted. */
export function groupedDocs(): Array<{ group: DocGroup; label: string; docs: DocEntry[] }> {
  return GROUP_ORDER.map((group) => ({
    group,
    label: GROUP_LABELS[group],
    docs: DOCS.filter((d) => d.group === group),
  })).filter((g) => g.docs.length > 0);
}

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

/**
 * Decode the small set of HTML entities that show up in synced markdown.
 * Single pass, so a decoded `&amp;` is never re-decoded (`&amp;#x41;` stays
 * the literal text `&#x41;`). Numeric code points are range-guarded to
 * 0x10FFFF; out-of-range references pass through unchanged.
 */
export function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, body: string) => {
    if (body.startsWith("#x") || body.startsWith("#X")) {
      const code = parseInt(body.slice(2), 16);
      return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    if (body.startsWith("#")) {
      const code = parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? match;
  });
}

/**
 * Plain-text rendering of one inline markdown fragment: links and images
 * keep their label/alt, emphasis and code markers drop, raw HTML tags strip
 * (inner text survives, `<img>` keeps its alt), entities decode.
 */
export function stripMarkdownInline(text: string): string {
  return decodeHtmlEntities(text)
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<br\b[^>]*>/gi, " ")
    .replace(/<\/(p|div|li|tr|td|th|h[1-6]|blockquote|details|summary|section|article)\s*>/gi, " ")
    .replace(/<(p|div|li|tr|td|th|h[1-6]|blockquote|details|summary|section|article)\b[^>]*>/gi, " ")
    .replace(/<img\b[^>]*\balt\s*=\s*"([^"]*)"[^>]*>/gi, "$1")
    .replace(/<img\b[^>]*\balt\s*=\s*'([^']*)'[^>]*>/gi, "$1")
    .replace(/<img\b[^>]*\balt\s*=\s*([^\s"'`>]+)[^>]*>/gi, "$1")
    .replace(/<img\b[^>]*>/gi, "")
    .replace(/<((?:https?:|mailto:)[^>\s]+)>/gi, "$1")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\[[^\]]*\]/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/\\([\\`*_{}[\]()#+\-.!|>])/g, "$1")
    .replace(/`+([^`]*)`+/g, "$1")
    .replace(/\*\*\*([^*]+)\*\*\*/g, "$1")
    .replace(/___([^_]+)___/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/~~([^~]+)~~/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/(?<![\w])_([^_]+)_(?![\w])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * GitHub-style heading slug: lowercase, drop punctuation and emoji, spaces
 * to hyphens, collapse hyphen runs, trim edge hyphens. Underscores survive
 * (GitHub keeps them). Duplicate suffixing (-1, -2) is the caller's job via
 * a per-document counter, matching how the sync agent ids headings.
 */
export function slugifyHeading(text: string): string {
  const plain = stripMarkdownInline(text).toLowerCase();
  const slug = plain
    .replace(/[^\p{L}\p{N}\s_-]+/gu, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "section";
}

/** Slug for a repo file reference such as `docs/WHISPER.md` or `../TOOLZ_NEWS.md`. */
export function slugFromDocPath(path: string): string {
  let decoded = path;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    decoded = path;
  }
  const base = decoded.split(/[?#]/)[0].split("/").pop() ?? "";
  return base
    .replace(/\.(md|markdown|mdx)$/i, "")
    .toLowerCase()
    .replace(/[_\s]+/g, "-")
    .replace(/[^a-z0-9-]+/g, "")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Fallback heading scan (ATX h1-h4 outside fenced code) used only when the
 * synced payload carries no headings for a doc. Mirrors the renderer's
 * slug generation so TOC anchors land on the rendered heading ids.
 */
export function extractHeadings(markdown: string): DocHeading[] {
  const headings: DocHeading[] = [];
  const used = new Set<string>();
  let fenceMarker: string | null = null;
  for (const rawLine of markdown.replace(/\r\n/g, "\n").split("\n")) {
    const line = rawLine.trim();
    const fence = /^(```|~~~)/.exec(line)?.[1];
    if (fence) {
      fenceMarker = fenceMarker === fence ? null : fence;
      continue;
    }
    if (fenceMarker) continue;
    const m = /^(#{1,4})\s+(.*?)\s*#*\s*$/.exec(line);
    if (!m) continue;
    const text = stripMarkdownInline(m[2]);
    const base = slugifyHeading(text);
    let id = base;
    let n = 0;
    while (used.has(id)) {
      n += 1;
      id = `${base}-${n}`;
    }
    used.add(id);
    headings.push({ depth: m[1].length, text, id });
  }
  return headings;
}

/** Headings for a doc: synced list when present, scanned fallback otherwise. */
export function docHeadings(doc: DocEntry): DocHeading[] {
  return doc.headings.length > 0 ? doc.headings : extractHeadings(doc.markdown);
}

/**
 * In-page TOC entries for a doc: headings at depth 1-3, with a leading h1
 * that merely repeats the doc title dropped (the page already renders it).
 */
export function docTocHeadings(doc: DocEntry): DocHeading[] {
  const list = docHeadings(doc).filter((h) => h.depth >= 1 && h.depth <= 3);
  const titlePlain = stripMarkdownInline(doc.title).toLowerCase();
  if (
    list[0]?.depth === 1 &&
    stripMarkdownInline(list[0].text).toLowerCase() === titlePlain
  ) {
    return list.slice(1);
  }
  return list;
}

/**
 * First-paragraph excerpt for index cards: plain text of the first
 * substantial paragraph (skips headings, fences, tables, lists, quotes and
 * image-only preludes such as README badge rows).
 */
export function docExcerpt(doc: DocEntry, maxLength = 220): string {
  const paragraphs: string[] = [];
  let current: string[] = [];
  let fenceMarker: string | null = null;
  const flush = () => {
    if (current.length > 0) {
      const raw = current.join(" ");
      // Skip image-only preludes (logos, badge rows): after removing every
      // image construct, no real words should remain.
      const withoutImages = raw
        .replace(/\[!\[([^\]]*)\]\([^)]*\)\]\([^)]*\)/g, " ")
        .replace(/!\[([^\]]*)\]\([^)]*\)/g, " ")
        .replace(/<a\b[^>]*>\s*<img\b[^>]*>\s*<\/a\s*>/gi, " ")
        .replace(/<img\b[^>]*>/gi, " ");
      const residual = stripMarkdownInline(withoutImages).replace(/[^\p{L}\p{N}]+/gu, "");
      if (residual) {
        const plain = stripMarkdownInline(raw);
        if (plain) paragraphs.push(plain);
      }
      current = [];
    }
  };
  for (const rawLine of doc.markdown.replace(/\r\n/g, "\n").split("\n")) {
    const line = rawLine.trim();
    const fence = /^(```|~~~)/.exec(line)?.[1];
    if (fence) {
      flush();
      fenceMarker = fenceMarker === fence ? null : fence;
      continue;
    }
    if (fenceMarker) continue;
    if (!line) {
      flush();
      // Large docs (130KB+) must not scan to EOF on the index page.
      if (paragraphs.some((p) => p.length >= 60)) break;
      continue;
    }
    if (
      /^#{1,6}\s/.test(line) ||
      /^<h[1-6]\b/i.test(line) ||
      /^<\/?(details|summary)\b/i.test(line) ||
      /^\|/.test(line) ||
      /^[-*_]{3,}$/.test(line)
    ) {
      flush();
      continue;
    }
    if (/^[-*+]\s+/.test(line) || /^\d+[.)]\s+/.test(line) || line.startsWith(">")) {
      flush();
      continue;
    }
    current.push(line);
  }
  flush();
  const picked = paragraphs.find((p) => p.length >= 60) ?? paragraphs[0] ?? "";
  if (picked.length <= maxLength) return picked;
  const cut = picked.slice(0, maxLength);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > maxLength * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}
