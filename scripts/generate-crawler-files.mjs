#!/usr/bin/env node
/**
 * Generates the crawler/agent-facing files in public/ from the synced JSON
 * payloads (src/generated/*.json), with no dependencies beyond Node stdlib:
 *
 *   public/sitemap.xml    every public route (key pages + every doc slug)
 *   public/llms.txt       llms.txt link index (https://llmstxt.org)
 *   public/llms-full.txt  llms.txt plus the full markdown of every doc/legal
 *
 * Deterministic and idempotent: the output depends only on the input JSON,
 * so running it twice produces byte-identical files. No dates are invented:
 * a <lastmod> is emitted only when a doc entry carries a real date field.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");
const SITE_URL = "https://toolz-app.vercel.app";

function readJson(relPath) {
  const abs = resolve(ROOT, relPath);
  try {
    return JSON.parse(readFileSync(abs, "utf8"));
  } catch (err) {
    throw new Error(`generate-crawler-files: cannot read ${relPath}: ${err.message}`);
  }
}

// ---------------------------------------------------------------------------
// Small text helpers (mirrors the excerpt rules used by src/lib/docs.ts)
// ---------------------------------------------------------------------------

const NAMED_ENTITIES = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, body) => {
    if (/^#x/i.test(body)) {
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

/** Plain text of one inline markdown/HTML fragment. */
function stripInline(text) {
  return decodeEntities(String(text ?? ""))
    .replace(/<!--[\s\S]*?-->/g, " ")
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

/** First substantial paragraph as plain text (same policy as docExcerpt). */
function docExcerpt(markdown, maxLength = 220) {
  const paragraphs = [];
  let current = [];
  let fenceMarker = null;
  const flush = () => {
    if (current.length > 0) {
      const raw = current.join(" ");
      const withoutImages = raw
        .replace(/\[!\[([^\]]*)\]\([^)]*\)\]\([^)]*\)/g, " ")
        .replace(/!\[([^\]]*)\]\([^)]*\)/g, " ")
        .replace(/<a\b[^>]*>\s*<img\b[^>]*>\s*<\/a\s*>/gi, " ")
        .replace(/<img\b[^>]*>/gi, " ");
      const residual = stripInline(withoutImages).replace(/[^\p{L}\p{N}]+/gu, "");
      if (residual) {
        const plain = stripInline(raw);
        if (plain) paragraphs.push(plain);
      }
      current = [];
    }
  };
  for (const rawLine of String(markdown ?? "").replace(/\r\n/g, "\n").split("\n")) {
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
  return `${(lastSpace > maxLength * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}\u2026`;
}

/** Escape text for use inside a markdown link label. */
function mdLinkText(text) {
  return stripInline(text)
    .replace(/\\/g, "\\\\")
    .replace(/\[/g, "\\[")
    .replace(/\]/g, "\\]");
}

/** Single-line annotation text after a link (no markdown structure). */
function mdAnnotation(text) {
  return stripInline(text);
}

function escXml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function absUrl(path) {
  return `${SITE_URL}${path}`;
}

/** API-level to marketing label (same table as src/lib/release.ts). */
const ANDROID_VERSION_BY_API = {
  21: "Android 5.0+", 22: "Android 5.1+", 23: "Android 6.0+", 24: "Android 7.0+",
  25: "Android 7.1+", 26: "Android 8.0+", 27: "Android 8.1+", 28: "Android 9+",
  29: "Android 10+", 30: "Android 11+", 31: "Android 12+", 32: "Android 12L+",
  33: "Android 13+", 34: "Android 14+", 35: "Android 15+", 36: "Android 16+",
};
function androidVersionLabel(minSdk) {
  return ANDROID_VERSION_BY_API[minSdk] ?? `Android API ${minSdk}+`;
}

/** A real lastmod only when the source data actually carries a date. */
function docLastmod(doc) {
  for (const key of ["updatedAt", "lastmod", "modifiedAt", "date"]) {
    const value = doc?.[key];
    if (typeof value === "string") {
      const m = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
      if (m) return m[1];
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------

const manifest = readJson("src/generated/app-manifest.json");
const app = manifest.app ?? {};
const toolCount = Number(manifest.toolCount) || 0;
const categories = Array.isArray(manifest.categories) ? manifest.categories : [];
const androidLabel = androidVersionLabel(app.minSdk);
const versionName = typeof app.versionName === "string" ? app.versionName : "";
const license = typeof app.license === "string" ? app.license : "";

const docsRaw = readJson("src/generated/docs.json");
const docsInput = Array.isArray(docsRaw?.docs) ? docsRaw.docs : [];
// First occurrence wins on duplicate slugs (mirrors src/lib/docs.ts).
const seenSlugs = new Set();
const docs = [];
for (const item of docsInput) {
  if (!item || typeof item !== "object") continue;
  const slug = typeof item.slug === "string" ? item.slug.trim() : "";
  if (!slug || seenSlugs.has(slug)) continue;
  seenSlugs.add(slug);
  docs.push({
    slug,
    title: typeof item.title === "string" && item.title.trim() ? item.title : slug,
    source: typeof item.source === "string" && item.source.trim() ? item.source : `${slug}.md`,
    group: item.group === "project" ? "project" : "features",
    markdown: typeof item.markdown === "string" ? item.markdown : "",
    lastmod: docLastmod(item),
  });
}

// legal-docs.json: { <key>: markdown string } today; tolerate {title, markdown}.
const legalRaw = readJson("src/generated/legal-docs.json");
const legalDocs = [];
if (legalRaw && typeof legalRaw === "object") {
  for (const [key, value] of Object.entries(legalRaw)) {
    let markdown = "";
    let title = "";
    if (typeof value === "string") {
      markdown = value;
    } else if (value && typeof value === "object") {
      markdown = typeof value.markdown === "string" ? value.markdown : "";
      title = typeof value.title === "string" ? value.title : "";
    }
    if (!title) {
      const heading = /^#\s+(.+)$/m.exec(markdown);
      title = heading ? stripInline(heading[1]) : key;
    }
    legalDocs.push({ slug: key, title, markdown });
  }
}

const docBySlug = new Map(docs.map((d) => [d.slug, d]));
const FALLBACK_LEGAL = [
  { slug: "privacy", title: "Privacy Policy" },
  { slug: "security", title: "Security Policy" },
];

// ---------------------------------------------------------------------------
// sitemap.xml
// ---------------------------------------------------------------------------

const staticRoutes = [
  { path: "/", priority: "1.0", changefreq: "weekly" },
  { path: "/tools", priority: "0.9", changefreq: "weekly" },
  { path: "/downloads", priority: "0.9", changefreq: "weekly" },
  // /specs is the canonical specs URL in the sitemap/nav; the /spec alias
  // route canonicalizes to /specs in RouteSeo, so it is not listed twice.
  { path: "/specs", priority: "0.8", changefreq: "weekly" },
  { path: "/news", priority: "0.8", changefreq: "daily" },
  { path: "/docs", priority: "0.8", changefreq: "weekly" },
];

const sitemapUrls = [];
for (const route of staticRoutes) {
  sitemapUrls.push({ loc: absUrl(route.path), priority: route.priority, changefreq: route.changefreq });
}
for (const doc of docs) {
  sitemapUrls.push({
    loc: absUrl(`/docs/${encodeURIComponent(doc.slug)}`),
    priority: "0.7",
    changefreq: "monthly",
    lastmod: doc.lastmod,
  });
}
// Legal pages, plus /cookies (page being added by another workstream; the
// route is wired by the integrator, and listing it here is intentional).
for (const path of ["/privacy", "/security", "/cookies"]) {
  sitemapUrls.push({ loc: absUrl(path), priority: "0.5", changefreq: "monthly" });
}

const sitemapXml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...sitemapUrls.flatMap((u) => {
    const lines = ["  <url>", `    <loc>${escXml(u.loc)}</loc>`];
    if (u.lastmod) lines.push(`    <lastmod>${escXml(u.lastmod)}</lastmod>`);
    if (u.changefreq) lines.push(`    <changefreq>${escXml(u.changefreq)}</changefreq>`);
    lines.push(`    <priority>${escXml(u.priority)}</priority>`, "  </url>");
    return lines;
  }),
  "</urlset>",
  "",
].join("\n");

// ---------------------------------------------------------------------------
// llms.txt
// ---------------------------------------------------------------------------

const summary = `Toolz is a free, open-source Android utility suite with ${toolCount} dashboard tools across ${categories.length} categories in one APK, for ${androidLabel}${versionName ? ` (current release v${versionName}` : ""}${license ? `, ${license}` : ""}${versionName ? ")" : ""}. Local-first: core tools run on-device, with encrypted vaults, no ads and no tracking.`;

const lines = [];
lines.push("# Toolz", "");
lines.push(`> ${summary}`, "");
lines.push(
  `Toolz (package ${app.packageId ?? "the Toolz Android app"}) puts ${toolCount} tools on one dashboard in a single APK. ` +
    `This file is the plain-text index for search engines and AI agents: it links every public page, ` +
    `the full tools catalog, every documentation page, the legal policies and the public news feed. ` +
    `For the complete text of all documents in one fetch, use llms-full.txt instead.`,
  "",
);

lines.push("## Key pages", "");
const keyPages = [
  { path: "/", title: "Toolz home", annotation: summary },
  { path: "/tools", title: "All tools", annotation: `Every Toolz tool across ${categories.length} categories, synced from the Android app, with what each one does and whether it uses the network.` },
  { path: "/downloads", title: "Downloads", annotation: `Download Toolz ${versionName ? `v${versionName} ` : ""}for ${androidLabel}: releases, architecture-specific APK builds and release notes. Free and open source.` },
  { path: "/specs", title: "Phone specs catalog", annotation: "Search a live catalog of phone specifications, filter by brand, open full spec sheets and compare up to three devices side by side." },
  { path: "/news", title: "News and changelog", annotation: "Release notes, feature updates and project announcements for Toolz." },
  { path: "/docs", title: "Documentation", annotation: `${docs.length} documents: project documents and feature notes synced from the Toolz repositories, plus website-maintained API, specs-system, and deployment references.` },
];
for (const page of keyPages) {
  lines.push(`- [${mdLinkText(page.title)}](${absUrl(page.path)}): ${mdAnnotation(page.annotation)}`);
}
lines.push("");

lines.push("## Tools by category", "");
lines.push(
  "Toolz tools live in the Android app, not on separate web pages, so every tool links to the tools catalog page, which lists the same names and descriptions.",
  "",
);
for (const category of categories) {
  lines.push(`### ${mdAnnotation(category.name)}`, "");
  const tools = Array.isArray(category.tools) ? category.tools : [];
  for (const tool of tools) {
    const flags = [];
    if (tool.beta) flags.push("beta");
    if (tool.requiresNetwork) flags.push("requires network");
    const annotation = mdAnnotation(tool.description) + (flags.length ? ` (${flags.join("; ")})` : "");
    lines.push(`- [${mdLinkText(tool.name)}](${absUrl("/tools")}): ${annotation}`);
  }
  lines.push("");
}

lines.push("## Documentation", "");
const GROUP_LABELS = { project: "Project", features: "Feature notes" };
for (const group of ["project", "features"]) {
  const groupDocs = docs.filter((d) => d.group === group);
  if (groupDocs.length === 0) continue;
  lines.push(`### ${GROUP_LABELS[group]}`, "");
  for (const doc of groupDocs) {
    const excerpt = docExcerpt(doc.markdown) || `${stripInline(doc.title)} - Toolz documentation.`;
    // Link the Markdown twin: this file is consumed by agents/crawlers
    // without JavaScript, and the twin is the full document as static
    // text. The rendered HTML page stays canonical in sitemap.xml.
    lines.push(`- [${mdLinkText(doc.title)}](${absUrl(`/docs/${encodeURIComponent(doc.slug)}.md`)}): ${mdAnnotation(excerpt)}`);
  }
  lines.push("");
}

lines.push("## Legal", "");
const legalOrder = [...FALLBACK_LEGAL.map((l) => l.slug), ...legalDocs.map((l) => l.slug).filter((s) => !FALLBACK_LEGAL.some((l) => l.slug === s)), "cookies"];
for (const slug of legalOrder) {
  if (slug === "cookies") {
    lines.push(
      `- [Cookie policy](${absUrl("/cookies")}): How this website uses local storage for site preferences (such as theme and skin) and analytics, and how to control it.`,
    );
    continue;
  }
  const legal = legalDocs.find((l) => l.slug === slug);
  const doc = docBySlug.get(slug);
  const title = stripInline(legal?.title || doc?.title || slug);
  const excerpt = docExcerpt(legal?.markdown || doc?.markdown || "") || `${title} for Toolz.`;
  lines.push(`- [${mdLinkText(title)}](${absUrl(`/${slug}`)}): ${mdAnnotation(excerpt)}`);
}
lines.push("");

lines.push("## Feeds and crawler files", "");
lines.push(`- [Toolz news RSS feed](${absUrl("/api/news-rss")}): RSS 2.0 feed of published Toolz news announcements.`);
lines.push(`- [Sitemap](${absUrl("/sitemap.xml")}): XML sitemap of the public Toolz pages.`);
lines.push(`- [llms-full.txt](${absUrl("/llms-full.txt")}): The full markdown text of every Toolz document and legal policy in one file, for AI agents that fetch without JavaScript.`);
lines.push(`- [Documentation Markdown twins](${absUrl("/docs/")}): Every documentation page also has a static Markdown twin at /docs/<slug>.md (for example /docs/api-reference.md), generated from the same source as the rendered page.`);
lines.push(`- [llms.txt](${absUrl("/llms.txt")}): This file - the Toolz link index for search engines and AI agents.`);
lines.push("");

const llmsTxt = lines.join("\n");

// ---------------------------------------------------------------------------
// llms-full.txt = llms.txt + full markdown of every doc and legal doc
// ---------------------------------------------------------------------------

// Sections keyed by exact markdown text: the legal payload duplicates the
// privacy/security entries already present in docs.json, so those markdown
// bodies are emitted once, listing both canonical URLs.
const sections = [];
const sectionByMarkdown = new Map();
function addSection({ title, markdown, urls, source }) {
  const body = String(markdown ?? "").replace(/\r\n/g, "\n").trim();
  const existing = sectionByMarkdown.get(body);
  if (existing) {
    for (const url of urls) {
      if (!existing.urls.includes(url)) existing.urls.push(url);
    }
    return;
  }
  const section = { title: stripInline(title) || title, body, urls: [...urls], source };
  sectionByMarkdown.set(body, section);
  sections.push(section);
}

// The website repo README leads the corpus: it carries the architecture,
// API summary, and configuration reference an agent needs before the
// synced app documents make sense.
const websiteReadmePath = resolve(ROOT, "README.md");
if (existsSync(websiteReadmePath)) {
  addSection({
    title: "Toolz Website Repository README",
    markdown: readFileSync(websiteReadmePath, "utf8"),
    urls: ["https://github.com/freroxx/toolz-website/blob/main/README.md"],
    source: "README.md (toolz-website repository)",
  });
}
for (const doc of docs) {
  addSection({
    title: doc.title,
    markdown: doc.markdown,
    urls: [absUrl(`/docs/${encodeURIComponent(doc.slug)}`)],
    source: doc.source,
  });
}
for (const legal of legalDocs) {
  const doc = docBySlug.get(legal.slug);
  addSection({
    title: legal.title || doc?.title || legal.slug,
    markdown: legal.markdown || doc?.markdown || "",
    // Legal route first: it is the canonical legal URL linked site-wide.
    urls: [absUrl(`/${legal.slug}`), ...(doc ? [absUrl(`/docs/${encodeURIComponent(doc.slug)}`)] : [])],
    source: doc?.source ?? `${legal.slug}.md`,
  });
}
for (const section of sections) {
  if (section.urls.length > 1) {
    // Legal route (/privacy, /security) first, /docs/<slug> as the alternate.
    section.urls.sort(
      (a, b) => Number(a.includes("/docs/")) - Number(b.includes("/docs/")),
    );
  }
}

const fullParts = [
  llmsTxt.replace(/\n+$/, ""),
  "",
  "---",
  "",
  "# Full documentation text",
  "",
  `The complete markdown text of ${sections.length} Toolz documents follows, one section per document. ` +
    `Each section starts with its title and canonical URL, then the document itself. ` +
    `This file exists so AI agents and crawlers can read every document in a single fetch, without executing JavaScript.`,
  "",
];
for (const section of sections) {
  fullParts.push("---", "", `## ${section.title}`, "");
  fullParts.push(`Canonical URL: ${section.urls[0]}`);
  for (const extra of section.urls.slice(1)) {
    fullParts.push(`Also available at: ${extra}`);
  }
  if (section.source) fullParts.push(`Source: ${section.source}`);
  fullParts.push("", section.body, "");
}
const llmsFullTxt = fullParts.join("\n").replace(/\n+$/, "\n");

// ---------------------------------------------------------------------------
// Write outputs
// ---------------------------------------------------------------------------

const outputs = [
  ["public/sitemap.xml", sitemapXml],
  ["public/llms.txt", llmsTxt.replace(/\n+$/, "\n")],
  ["public/llms-full.txt", llmsFullTxt],
];
for (const [relPath, content] of outputs) {
  writeFileSync(resolve(ROOT, relPath), content, "utf8");
  console.log(`[crawler-files] wrote ${relPath} (${Buffer.byteLength(content, "utf8")} bytes)`);
}

// Per-document Markdown twins under public/docs/<slug>.md: static text
// twins of the rendered /docs/<slug> pages, for fetchers without
// JavaScript. Same source markdown, small header, deterministic. Twins
// for removed or renamed docs are pruned so stale files never survive.
const TWINS_DIR = resolve(ROOT, "public", "docs");
const validTwinSlugs = new Set();
let twinCount = 0;
for (const doc of docs) {
  // Mirror the sync slug space (slugForDocFilename output): lowercase
  // alphanumerics plus '.', '_'(folded to '-' upstream), '-' separators,
  // never a '..' run. Anything else is skipped with a warning rather
  // than risking a path outside public/docs.
  if (!/^[a-z0-9._-]+$/.test(doc.slug) || doc.slug.includes("..")) {
    console.warn(`[crawler-files] WARNING: skipping twin for unsafe slug "${doc.slug}".`);
    continue;
  }
  const body = String(doc.markdown ?? "").trim() || "_No content available._";
  const twin = [
    `# ${stripInline(doc.title) || doc.slug}`,
    "",
    `Canonical page: ${absUrl(`/docs/${encodeURIComponent(doc.slug)}`)}`,
    `Source: ${doc.source}`,
    "",
    "---",
    "",
    body,
    "",
  ].join("\n");
  const twinPath = resolve(TWINS_DIR, `${doc.slug}.md`);
  if (!twinPath.startsWith(TWINS_DIR + sep)) {
    console.warn(`[crawler-files] WARNING: skipping twin outside public/docs for slug "${doc.slug}".`);
    continue;
  }
  mkdirSync(TWINS_DIR, { recursive: true });
  writeFileSync(twinPath, twin, "utf8");
  validTwinSlugs.add(doc.slug);
  twinCount += 1;
}
let prunedTwins = 0;
if (existsSync(TWINS_DIR)) {
  for (const name of readdirSync(TWINS_DIR)) {
    if (!name.endsWith(".md")) continue;
    if (validTwinSlugs.has(name.slice(0, -3))) continue;
    const stalePath = resolve(TWINS_DIR, name);
    let stat;
    try {
      stat = statSync(stalePath);
    } catch {
      continue;
    }
    if (!stat.isFile()) continue;
    rmSync(stalePath);
    prunedTwins += 1;
    console.log(`[crawler-files] pruned stale twin ${name}`);
  }
}
console.log(
  `[crawler-files] wrote ${twinCount} document markdown twins under public/docs/` +
    (prunedTwins > 0 ? ` (pruned ${prunedTwins} stale)` : ""),
);
console.log(
  `[crawler-files] sitemap URLs: ${sitemapUrls.length} (static ${staticRoutes.length}, docs ${docs.length}, legal/cookies 3); ` +
    `tools: ${categories.reduce((n, c) => n + (Array.isArray(c.tools) ? c.tools.length : 0), 0)} across ${categories.length} categories; ` +
    `llms-full documents: ${sections.length}`,
);
