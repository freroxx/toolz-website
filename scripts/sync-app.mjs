import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { appManifestSchema } from "../src/lib/app-manifest.schema.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");
const LOCAL_TOOLZ_ROOT = resolve(ROOT, "..", "toolz");
const LOCAL_MANIFEST = resolve(LOCAL_TOOLZ_ROOT, "docs", "web-manifest.json");
const OUT_MANIFEST = resolve(ROOT, "src", "generated", "app-manifest.json");
const OUT_LOCK = resolve(ROOT, "src", "generated", "manifest.lock.json");
const OUT_LEGAL = resolve(ROOT, "src", "generated", "legal-docs.json");
const OUT_DOCS = resolve(ROOT, "src", "generated", "docs.json");
const PUBLIC_APP_DIR = resolve(ROOT, "public", "app");
// Website-maintained docs live in this repo (they describe website
// behavior, not app behavior) and merge into docs.json after the
// upstream toolz candidates, as project-group docs.
const WEBSITE_DOCS_DIR = resolve(ROOT, "website-docs");
const LOGO_DEST = resolve(PUBLIC_APP_DIR, "toolz-logo.png");

// Curated website screenshots: dest filename in public/app/shots/ mapped to the
// source file in the app repo's fastlane screenshots. The app's manifest declares
// no screenshots, so this table is the website's own pick list.
const FASTLANE_SHOTS_REL = "fastlane/metadata/android/en-US/images/phoneScreenshots";
// Dest names are the label: <style>-<screen>.jpg, in the current fastlane
// numbering (best-first, both dashboards lead). Verified by viewing every
// capture: sources 1-32 in the toolz repo's phoneScreenshots set.
const CURATED_SCREENSHOTS = [
  { source: "1.jpg", dest: "liquid-dashboard-dry-hands.jpg" },
  { source: "2.jpg", dest: "expressive-dashboard.jpg" },
  { source: "3.jpg", dest: "expressive-now-playing-the-perfect-pair.jpg" },
  { source: "4.jpg", dest: "liquid-media-downloader.jpg" },
  { source: "5.jpg", dest: "expressive-music-lyrics.jpg" },
  { source: "6.jpg", dest: "liquid-periodic-table.jpg" },
  { source: "7.jpg", dest: "expressive-stopwatch.jpg" },
  { source: "8.jpg", dest: "liquid-calculator.jpg" },
  { source: "9.jpg", dest: "expressive-focus-flow.jpg" },
  { source: "10.jpg", dest: "liquid-calendar.jpg" },
  { source: "11.jpg", dest: "expressive-media-downloader.jpg" },
  { source: "12.jpg", dest: "liquid-device-info-my-device.jpg" },
  { source: "13.jpg", dest: "expressive-music-library.jpg" },
  { source: "14.jpg", dest: "liquid-voice-recorder.jpg" },
  { source: "15.jpg", dest: "expressive-karaoke-mode.jpg" },
  { source: "16.jpg", dest: "liquid-ai-assistant.jpg" },
  { source: "17.jpg", dest: "liquid-sound-meter.jpg" },
  { source: "18.jpg", dest: "expressive-now-playing-getting-over-you.jpg" },
  { source: "19.jpg", dest: "liquid-password-vault.jpg" },
  { source: "20.jpg", dest: "expressive-device-info-catalog.jpg" },
  { source: "21.jpg", dest: "liquid-app-forge.jpg" },
  { source: "22.jpg", dest: "expressive-fonts.jpg" },
  { source: "23.jpg", dest: "liquid-periodic-table-tools.jpg" },
  { source: "24.jpg", dest: "expressive-track-details.jpg" },
  { source: "25.jpg", dest: "liquid-encrypter.jpg" },
  { source: "26.jpg", dest: "expressive-lyrics-style.jpg" },
  { source: "27.jpg", dest: "liquid-ai-settings.jpg" },
  { source: "28.jpg", dest: "liquid-background-remover.jpg" },
  { source: "29.jpg", dest: "expressive-todo-tasks.jpg" },
  { source: "30.jpg", dest: "liquid-dashboard-focus.jpg" },
  { source: "31.jpg", dest: "liquid-device-info-catalog.jpg" },
  { source: "32.jpg", dest: "expressive-notification-vault.jpg" },
];
const SHOTS_OUT_DIR = resolve(PUBLIC_APP_DIR, "shots");
// Matches the previously hand-resized copies: 540px wide JPEG, quality 80.
const SHOT_WIDTH = 540;
const SHOT_QUALITY = "80";
// A destination larger than this is assumed to be an unresized copy-fallback
// original (resized copies are tens of KB); regenerate it when a resizer exists.
const OVERSIZED_SHOT_BYTES = 200 * 1024;

// Root *.md files whose slug is in this set are "project" docs, in this stable
// order first. Every other root *.md (feature notes live at the toolz repo root)
// and every docs/*.md is a "features" doc.
const PROJECT_DOC_ORDER = [
  "readme",
  "privacy",
  "security",
  "accessibility",
  "contributing",
  "code-of-conduct",
];
const PROJECT_DOC_SLUGS = new Set(PROJECT_DOC_ORDER);

const args = new Set(process.argv.slice(2));
const isCheck = args.has("--check");
const isIfLocal = args.has("--if-local");
const refArg = process.env.TOOLZ_SYNC_REF || "master";
for (const arg of args) {
  if (arg !== "--check" && arg !== "--if-local") {
    console.warn(`[sync-app] WARNING: Unknown argument "${arg}" ignored.`);
  }
}

function sha256Buffer(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

function rawUrl(relPath) {
  return `https://raw.githubusercontent.com/freroxx/toolz/${refArg}/${relPath}`;
}

function githubHeaders() {
  const headers = { "User-Agent": "toolz-website-sync/1.0" };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  return headers;
}

async function fetchBuffer(url) {
  const res = await fetch(url, { headers: githubHeaders() });
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status} fetching ${url}`);
    err.status = res.status;
    throw err;
  }
  return Buffer.from(await res.arrayBuffer());
}

async function fetchText(url) {
  return (await fetchBuffer(url)).toString("utf8");
}

/**
 * Read a file from the Toolz app repo: local sibling checkout first, then
 * GitHub raw. Returns { buf, origin } where origin is "local", "remote",
 * "committed" (no source reachable because --if-local) or "unavailable"
 * (remote fetch failed for a non-404 reason; buf is null).
 * Throws when a source is reachable but the file is gone (local checkout
 * exists but file missing, or remote returns 404): that means the file was
 * renamed or deleted upstream and the sync must fail loudly.
 */
/**
 * Reject relPaths that could escape the toolz repo (locally resolved path or
 * remotely fetched URL): absolute paths, backslashes, empty or ".." segments.
 * relPath values come from the manifest (e.g. assets.logo) or fixed tables.
 */
function assertSafeToolzRelPath(relPath) {
  if (
    typeof relPath !== "string" ||
    relPath.length === 0 ||
    relPath.includes("\\") ||
    relPath.startsWith("/") ||
    relPath.split("/").some((segment) => segment === "" || segment === ".")
  ) {
    throw new Error(`Refusing unsafe toolz repo path: ${JSON.stringify(relPath)}`);
  }
  if (relPath.split("/").includes("..")) {
    throw new Error(`Refusing unsafe toolz repo path: ${JSON.stringify(relPath)}`);
  }
}

async function readToolzFile(relPath) {
  assertSafeToolzRelPath(relPath);
  const localPath = resolve(LOCAL_TOOLZ_ROOT, relPath);
  if (existsSync(localPath)) {
    return { buf: readFileSync(localPath), origin: "local" };
  }
  if (existsSync(LOCAL_TOOLZ_ROOT)) {
    throw new Error(
      `Expected file missing in local toolz repo: ${relPath}. Was it renamed or deleted there?`,
    );
  }
  if (isIfLocal) {
    return { buf: null, origin: "committed" };
  }
  try {
    return { buf: await fetchBuffer(rawUrl(relPath)), origin: "remote" };
  } catch (err) {
    if (err.status === 404) {
      throw new Error(
        `File not found in toolz repo at ref "${refArg}": ${relPath} (HTTP 404). Was it renamed or deleted?`,
      );
    }
    return { buf: null, origin: "unavailable", error: err };
  }
}

async function resolveManifestRaw() {
  if (existsSync(LOCAL_MANIFEST)) {
    return { source: "local", ref: "local", raw: readFileSync(LOCAL_MANIFEST, "utf8") };
  }
  if (existsSync(LOCAL_TOOLZ_ROOT)) {
    throw new Error(
      `Expected manifest missing in local toolz repo: docs/web-manifest.json. Was it renamed or deleted there?`,
    );
  }

  if (isIfLocal) {
    if (existsSync(OUT_MANIFEST)) {
      return {
        source: "committed",
        ref: "committed",
        raw: readFileSync(OUT_MANIFEST, "utf8"),
      };
    }
    throw new Error("No local ../toolz manifest and no committed src/generated/app-manifest.json");
  }

  try {
    const raw = await fetchText(rawUrl("docs/web-manifest.json"));
    return { source: "remote", ref: refArg, raw };
  } catch (err) {
    if (err.status === 404) {
      throw new Error(
        `Manifest not found in toolz repo at ref "${refArg}": docs/web-manifest.json (HTTP 404).`,
      );
    }
    if (existsSync(OUT_MANIFEST)) {
      console.warn(
        `[sync-app] WARNING: Failed to fetch remote manifest (${err.message}). Using committed fallback.`,
      );
      return {
        source: "committed-fallback",
        ref: "committed",
        raw: readFileSync(OUT_MANIFEST, "utf8"),
      };
    }
    throw err;
  }
}

function readJsonIfExists(path) {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

/** Write only when content differs, to keep sync output deterministic. Returns true if written. */
function writeIfChanged(path, data) {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data, "utf8");
  mkdirSync(dirname(path), { recursive: true });
  if (existsSync(path) && readFileSync(path).equals(buf)) return false;
  writeFileSync(path, buf);
  return true;
}

function isNonEmptyJpeg(path) {
  if (!existsSync(path)) return false;
  const st = statSync(path);
  if (st.size < 4) return false;
  const fd = readFileSync(path);
  return fd[0] === 0xff && fd[1] === 0xd8;
}

// --- Screenshot resizing: magick, then convert, then ffmpeg, then copy. ---

let detectedResizer; // undefined = not probed yet, null = none available
let warnedCopyFallback = false;

function probe(cmd, versionArgs) {
  const res = spawnSync(cmd, versionArgs, { stdio: "ignore" });
  return !res.error && res.status === 0;
}

function detectResizer() {
  if (detectedResizer !== undefined) return detectedResizer;
  if (probe("magick", ["-version"])) detectedResizer = "magick";
  else if (probe("convert", ["-version"])) detectedResizer = "convert";
  else if (probe("ffmpeg", ["-version"])) detectedResizer = "ffmpeg";
  else detectedResizer = null;
  return detectedResizer;
}

function runResizer(kind, srcPath, outPath) {
  if (kind === "magick" || kind === "convert") {
    const res = spawnSync(
      kind,
      [srcPath, "-resize", `${SHOT_WIDTH}x`, "-strip", "-quality", SHOT_QUALITY, outPath],
      { stdio: "ignore" },
    );
    if (res.error || res.status !== 0) throw new Error(`${kind} exited with ${res.status}`);
  } else {
    const res = spawnSync(
      "ffmpeg",
      [
        "-y",
        "-i",
        srcPath,
        "-vf",
        `scale=${SHOT_WIDTH}:-1`,
        "-q:v",
        "3",
        outPath,
      ],
      { stdio: "ignore" },
    );
    if (res.error || res.status !== 0) throw new Error(`ffmpeg exited with ${res.status}`);
  }
}

/**
 * Resize a screenshot buffer to SHOT_WIDTH. Falls back to copying the original
 * (with a one-time warning) when no resizer is available or the resizer fails.
 * GitHub ubuntu runners ship neither ImageMagick nor ffmpeg by default, so the
 * copy fallback is the expected path there unless the workflow installs one.
 */
function resizeScreenshot(buf, localPath) {
  const kind = detectResizer();
  if (!kind) {
    if (!warnedCopyFallback) {
      warnedCopyFallback = true;
      console.warn(
        "[sync-app] WARNING: No image resizer found (tried magick, convert, ffmpeg). Copying original screenshots as-is.",
      );
    }
    return { buf, resizer: "copy" };
  }
  const tmpDir = mkdtempSync(join(tmpdir(), "toolz-shot-"));
  try {
    const srcPath = localPath ?? join(tmpDir, "src.jpg");
    if (!localPath) writeFileSync(srcPath, buf);
    const outPath = join(tmpDir, "out.jpg");
    runResizer(kind, srcPath, outPath);
    return { buf: readFileSync(outPath), resizer: kind };
  } catch (err) {
    if (!warnedCopyFallback) {
      warnedCopyFallback = true;
      console.warn(
        `[sync-app] WARNING: Resizer "${kind}" failed (${err.message}). Copying original screenshot as-is.`,
      );
    }
    return { buf, resizer: "copy" };
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
}

// --- Legal docs ---

function readCommittedLegal() {
  const parsed = readJsonIfExists(OUT_LEGAL);
  return {
    security: typeof parsed?.security === "string" ? parsed.security : "",
    privacy: typeof parsed?.privacy === "string" ? parsed.privacy : "",
  };
}

async function loadLegalDocs() {
  const existing = readCommittedLegal();
  const docs = { ...existing };
  for (const [key, filename] of [
    ["security", "SECURITY.md"],
    ["privacy", "PRIVACY.md"],
  ]) {
    const res = await readToolzFile(filename);
    if (res.buf) {
      docs[key] = res.buf.toString("utf8");
    } else if (res.origin === "unavailable") {
      console.warn(
        `[sync-app] WARNING: Could not fetch ${filename} (${res.error.message}). Keeping committed copy.`,
      );
    }
  }
  if (!docs.security || !docs.privacy) {
    throw new Error("SECURITY.md or PRIVACY.md is empty and no committed copy exists to fall back on.");
  }
  return docs;
}

async function checkLegalDocs() {
  const committed = readCommittedLegal();
  for (const [key, filename] of [
    ["security", "SECURITY.md"],
    ["privacy", "PRIVACY.md"],
  ]) {
    const res = await readToolzFile(filename);
    if (!res.buf) {
      throw new Error(
        `Cannot verify ${filename} drift: source unavailable (${res.origin}). Run the check with a local ../toolz checkout or network access.`,
      );
    }
    if (res.buf.toString("utf8") !== committed[key]) {
      throw new Error(
        `Committed legal-docs.json ${key} text differs from toolz ${filename}. Run \`bun run sync:app\`.`,
      );
    }
  }
}

// --- Docs (all markdown from the toolz repo -> src/generated/docs.json) ---

function slugForDocFilename(name) {
  return name.replace(/\.md$/i, "").toLowerCase().replace(/_/g, "-");
}

function prettifySlug(slug) {
  const words = slug.split("-").filter(Boolean);
  if (words.length === 0) return "Document";
  return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

function isSafeDocFilename(name) {
  return (
    typeof name === "string" &&
    /^[A-Za-z0-9._-]+$/.test(name) &&
    !name.includes("..") &&
    /\.md$/i.test(name) &&
    name.length > 3
  );
}

/** Strip markdown syntax and emoji for display titles. */
function stripMarkdownAndEmoji(text) {
  let t = text.trim();
  t = t.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1");
  t = t.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1");
  t = t.replace(/<[^>]*>/g, "");
  t = t.replace(/`([^`]*)`/g, "$1");
  t = t.replace(/\*\*([^*]+)\*\*/g, "$1");
  t = t.replace(/__([^_]+)__/g, "$1");
  t = t.replace(/~~([^~]+)~~/g, "$1");
  t = t.replace(/[*`]/g, "");
  // Emoji / pictographs (incl. variation selectors and ZWJ sequences).
  t = t.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, "");
  return t.replace(/\s+/g, " ").trim();
}

/**
 * GitHub-style heading id: lowercase, remove punctuation (keep letters,
 * numbers, spaces, hyphens, underscores), spaces -> hyphens, collapse
 * multiple hyphens, trim leading/trailing hyphens.
 */
function headingIdBase(text) {
  let s = text.toLowerCase();
  s = s.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1");
  s = s.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1");
  s = s.replace(/<[^>]*>/g, "");
  s = s.replace(/\t/g, " ");
  s = s.replace(/[^\p{L}\p{N} _-]/gu, "");
  s = s.replace(/ /g, "-");
  s = s.replace(/-+/g, "-").replace(/^-+|-+$/g, "");
  return s;
}

/** ATX headings (depth <= 4) outside fenced code blocks, with deduped ids. */
function extractHeadings(markdown) {
  const headings = [];
  const seen = new Map();
  let fenceChar = null;
  let fenceLen = 0;
  for (const line of markdown.split(/\r?\n/)) {
    const fence = line.match(/^ {0,3}(`{3,}|~{3,})/);
    if (fence) {
      const marker = fence[1];
      if (fenceChar === null) {
        fenceChar = marker[0];
        fenceLen = marker.length;
      } else if (marker[0] === fenceChar && marker.length >= fenceLen) {
        fenceChar = null;
        fenceLen = 0;
      }
      continue;
    }
    if (fenceChar !== null) continue;
    const match = line.match(/^ {0,3}(#{1,4})(?:[ \t]+(.*))?$/);
    if (!match) continue;
    const depth = match[1].length;
    let text = (match[2] ?? "").trim();
    text = text.replace(/[ \t]+#+$/, "").trim();
    const base = headingIdBase(text);
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    const id = count === 0 ? base : `${base}-${count}`;
    headings.push({ depth, text, id });
  }
  return headings;
}

function buildDocEntry(slug, source, group, markdown) {
  const headings = extractHeadings(markdown);
  const h1 = headings.find((h) => h.depth === 1);
  const title = (h1 ? stripMarkdownAndEmoji(h1.text) : "") || prettifySlug(slug);
  return { slug, title, source, group, markdown, headings };
}

function compareDocSlugs(a, b) {
  if (a.slug !== b.slug) return a.slug < b.slug ? -1 : 1;
  return a.source < b.source ? -1 : a.source > b.source ? 1 : 0;
}

function compareDocs(a, b) {
  if (a.group !== b.group) return a.group === "project" ? -1 : 1;
  if (a.group === "project") {
    const ai = PROJECT_DOC_ORDER.indexOf(a.slug);
    const bi = PROJECT_DOC_ORDER.indexOf(b.slug);
    const aRank = ai === -1 ? PROJECT_DOC_ORDER.length : ai;
    const bRank = bi === -1 ? PROJECT_DOC_ORDER.length : bi;
    if (aRank !== bRank) return aRank - bRank;
  }
  return compareDocSlugs(a, b);
}

function readCommittedDocs() {
  const parsed = readJsonIfExists(OUT_DOCS);
  if (!parsed || !Array.isArray(parsed.docs)) return null;
  return parsed.docs;
}

/** sha256 of the compact JSON of the docs array (same style as manifestSha). */
function docsShaOf(docs) {
  return sha256Buffer(Buffer.from(JSON.stringify(docs), "utf8"));
}

function listWebsiteMdFiles() {
  if (!existsSync(WEBSITE_DOCS_DIR)) return [];
  const names = [];
  for (const entry of readdirSync(WEBSITE_DOCS_DIR, { withFileTypes: true })) {
    if (!entry.isFile() || entry.name.startsWith(".") || !/\.md$/i.test(entry.name)) continue;
    if (!isSafeDocFilename(entry.name)) {
      console.warn(`[sync-app] WARNING: Skipping unsafe website doc filename "${entry.name}".`);
      continue;
    }
    names.push(entry.name);
  }
  names.sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));
  return names;
}

function listLocalMdFiles(dirRel) {
  const dirPath = dirRel ? resolve(LOCAL_TOOLZ_ROOT, dirRel) : LOCAL_TOOLZ_ROOT;
  if (!existsSync(dirPath)) return [];
  const names = [];
  for (const entry of readdirSync(dirPath, { withFileTypes: true })) {
    // Hidden files (e.g. the app repo's .todo-*.md working notes) are not docs.
    if (!entry.isFile() || entry.name.startsWith(".") || !/\.md$/i.test(entry.name)) continue;
    if (!isSafeDocFilename(entry.name)) {
      console.warn(`[sync-app] WARNING: Skipping unsafe doc filename "${entry.name}" in ${dirRel || "."}.`);
      continue;
    }
    names.push(entry.name);
  }
  names.sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));
  return names;
}

async function fetchContentsListing(dirRel) {
  const apiPath = dirRel ? `contents/${dirRel}` : "contents";
  const url = `https://api.github.com/repos/freroxx/toolz/${apiPath}?ref=${encodeURIComponent(refArg)}`;
  const res = await fetch(url, {
    headers: { ...githubHeaders(), Accept: "application/vnd.github+json" },
  });
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status} fetching contents API for "${dirRel || "."}"`);
    err.status = res.status;
    throw err;
  }
  const items = await res.json();
  if (!Array.isArray(items)) {
    throw new Error(`Unexpected contents API response for "${dirRel || "."}" (expected an array).`);
  }
  const names = [];
  for (const item of items) {
    if (!item || item.type !== "file" || typeof item.name !== "string") continue;
    if (item.name.startsWith(".") || !/\.md$/i.test(item.name)) continue;
    const expectedSource = dirRel ? `${dirRel}/${item.name}` : item.name;
    if (typeof item.path === "string" && item.path !== expectedSource) {
      console.warn(`[sync-app] WARNING: Skipping doc with mismatched API path "${item.path}".`);
      continue;
    }
    if (!isSafeDocFilename(item.name)) {
      console.warn(`[sync-app] WARNING: Skipping unsafe doc filename "${item.name}" in ${dirRel || "."}.`);
      continue;
    }
    names.push(item.name);
  }
  names.sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));
  return names;
}

/**
 * Discover doc candidates: root *.md first, then docs/*.md. Returns
 * { origin: "local"|"remote"|"committed"|"unavailable", candidates, error? }.
 * Each candidate is { name, dir: ""|"docs", source } where source is the
 * repo-relative path ("README.md" or "docs/TOOLZ_NEWS.md").
 */
async function discoverDocCandidates() {
  if (existsSync(LOCAL_TOOLZ_ROOT)) {
    const candidates = [];
    for (const name of listLocalMdFiles("")) {
      candidates.push({ name, dir: "", source: name });
    }
    for (const name of listLocalMdFiles("docs")) {
      candidates.push({ name, dir: "docs", source: `docs/${name}` });
    }
    return { origin: "local", candidates };
  }
  if (isIfLocal) {
    const committed = readCommittedDocs() ?? [];
    const candidates = committed
      // Website-local docs are rebuilt from this repo in buildDocsArray;
      // treating them as upstream candidates would fetch them from the
      // toolz repo raw URLs and pre-claim their slugs.
      .filter((d) => d && typeof d.source === "string" && !d.source.startsWith("website-docs/"))
      .map((d) => {
        const slash = d.source.lastIndexOf("/");
        return slash === -1
          ? { name: d.source, dir: "", source: d.source }
          : { name: d.source.slice(slash + 1), dir: d.source.slice(0, slash), source: d.source };
      });
    return { origin: "committed", candidates };
  }
  try {
    const candidates = [];
    for (const name of await fetchContentsListing("")) {
      candidates.push({ name, dir: "", source: name });
    }
    for (const name of await fetchContentsListing("docs")) {
      candidates.push({ name, dir: "docs", source: `docs/${name}` });
    }
    return { origin: "remote", candidates };
  } catch (err) {
    return { origin: "unavailable", candidates: [], error: err };
  }
}

async function readDocCandidate(origin, candidate) {
  if (origin === "local") {
    assertSafeToolzRelPath(candidate.source);
    const localPath = resolve(LOCAL_TOOLZ_ROOT, candidate.source);
    if (!localPath.startsWith(`${LOCAL_TOOLZ_ROOT}/`)) {
      throw new Error(`Refusing doc path outside local toolz repo: ${candidate.source}`);
    }
    return readFileSync(localPath, "utf8");
  }
  assertSafeToolzRelPath(candidate.source);
  return fetchText(rawUrl(candidate.source));
}

/**
 * Build the docs array from candidates. Slug collisions: the first source
 * wins (root candidates are listed before docs/ ones, so a root file beats a
 * docs/ duplicate with the same slug; duplicates are skipped with a warning).
 * In strict mode (check) any unreadable source throws; otherwise the
 * committed entry for that source is kept (with a warning), or it throws when
 * there is no committed copy.
 */
async function buildDocsArray(discovery, { strict }) {
  const committedBySource = new Map(
    (readCommittedDocs() ?? [])
      .filter((d) => d && typeof d.source === "string")
      .map((d) => [d.source, d]),
  );
  const seenSlugs = new Map();
  const docs = [];
  for (const candidate of discovery.candidates) {
    const slug = slugForDocFilename(candidate.name);
    if (seenSlugs.has(slug)) {
      console.warn(
        `[sync-app] WARNING: Skipping ${candidate.source}: slug "${slug}" already provided by ${seenSlugs.get(slug)}.`,
      );
      continue;
    }
    seenSlugs.set(slug, candidate.source);
    const group =
      candidate.dir === "" && PROJECT_DOC_SLUGS.has(slug) ? "project" : "features";
    let markdown;
    try {
      markdown = await readDocCandidate(discovery.origin, candidate);
    } catch (err) {
      if (strict) {
        throw new Error(`Cannot verify doc ${candidate.source}: source unreadable (${err.message}).`);
      }
      const fallback = committedBySource.get(candidate.source);
      if (!fallback) {
        throw new Error(
          `Cannot obtain doc ${candidate.source} (${err.message}) and no committed copy exists in src/generated/docs.json.`,
        );
      }
      console.warn(
        `[sync-app] WARNING: Could not read ${candidate.source} (${err.message}). Keeping committed copy.`,
      );
      docs.push(fallback);
      continue;
    }
    docs.push(buildDocEntry(slug, candidate.source, group, markdown));
  }
  // Website-local docs (website-docs/*.md): always read from this repo,
  // in every origin mode, so CI builds them too. Upstream slugs win on
  // collision, matching the candidates' first-wins rule.
  for (const name of listWebsiteMdFiles()) {
    const slug = slugForDocFilename(name);
    if (seenSlugs.has(slug)) {
      console.warn(
        `[sync-app] WARNING: Skipping website-docs/${name}: slug "${slug}" already provided by ${seenSlugs.get(slug)}.`,
      );
      continue;
    }
    seenSlugs.set(slug, `website-docs/${name}`);
    let markdown;
    try {
      markdown = readFileSync(resolve(WEBSITE_DOCS_DIR, name), "utf8");
    } catch (err) {
      if (strict) {
        throw new Error(`Cannot verify website doc website-docs/${name}: source unreadable (${err.message}).`);
      }
      const fallback = committedBySource.get(`website-docs/${name}`);
      if (!fallback) {
        throw new Error(
          `Cannot obtain website doc website-docs/${name} (${err.message}) and no committed copy exists in src/generated/docs.json.`,
        );
      }
      console.warn(
        `[sync-app] WARNING: Could not read website-docs/${name} (${err.message}). Keeping committed copy.`,
      );
      docs.push(fallback);
      continue;
    }
    docs.push(buildDocEntry(slug, `website-docs/${name}`, "project", markdown));
  }
  docs.sort(compareDocs);
  return docs;
}

async function loadDocsForSync() {
  const discovery = await discoverDocCandidates();
  if (discovery.origin === "unavailable") {
    const committed = readCommittedDocs();
    if (!committed) {
      throw new Error(
        `Cannot obtain docs listing from toolz repo (${discovery.error?.message ?? "unavailable"}) and no committed src/generated/docs.json exists.`,
      );
    }
    console.warn(
      `[sync-app] WARNING: Could not list docs in toolz repo (${discovery.error?.message ?? "unavailable"}). Keeping committed src/generated/docs.json.`,
    );
    return committed;
  }
  return buildDocsArray(discovery, { strict: false });
}

/** Verify committed docs.json against the lock (no upstream access needed). */
function checkCommittedDocsAgainstLock(lock) {
  const committed = readCommittedDocs();
  if (!committed) {
    throw new Error("Missing or invalid src/generated/docs.json. Run `bun run sync:app`.");
  }
  if (typeof lock.docsSha !== "string" || lock.docsSha.length === 0) {
    throw new Error("manifest.lock.json has no docsSha. Run `bun run sync:app`.");
  }
  const actual = docsShaOf(committed);
  if (lock.docsSha !== actual) {
    throw new Error(
      `manifest.lock.json docsSha (${lock.docsSha.slice(0, 8)}) differs from src/generated/docs.json (${actual.slice(0, 8)}). Run \`bun run sync:app\`.`,
    );
  }
  const slugs = new Set();
  for (const doc of committed) {
    if (!doc || typeof doc.slug !== "string" || slugs.has(doc.slug)) {
      throw new Error("src/generated/docs.json has duplicate or invalid doc slugs. Run `bun run sync:app`.");
    }
    slugs.add(doc.slug);
  }
  const sorted = [...committed].sort(compareDocs);
  if (JSON.stringify(sorted) !== JSON.stringify(committed)) {
    throw new Error("src/generated/docs.json docs are not in canonical order. Run `bun run sync:app`.");
  }
  return committed;
}

/**
 * Website-local docs are verifiable from this checkout even when
 * upstream sources are unreachable: compare committed entries against
 * freshly built ones (including stale extras) so an edited
 * website-docs file cannot pass on the lock hash alone.
 */
function assertWebsiteDocsCurrent(committed) {
  const committedBySlug = new Map(committed.map((d) => [d.slug, d]));
  const freshSlugs = new Set();
  for (const name of listWebsiteMdFiles()) {
    const slug = slugForDocFilename(name);
    freshSlugs.add(slug);
    const fresh = buildDocEntry(
      slug,
      `website-docs/${name}`,
      "project",
      readFileSync(resolve(WEBSITE_DOCS_DIR, name), "utf8"),
    );
    const current = committedBySlug.get(slug);
    if (!current || JSON.stringify(current) !== JSON.stringify(fresh)) {
      throw new Error(
        `Committed src/generated/docs.json doc "${slug}" differs from website-docs/${name}. Run \`bun run sync:app\`.`,
      );
    }
  }
  for (const doc of committed) {
    if (
      typeof doc?.source === "string" &&
      doc.source.startsWith("website-docs/") &&
      !freshSlugs.has(doc.slug)
    ) {
      throw new Error(
        `Committed src/generated/docs.json has stale website doc "${doc.slug}" (${doc.source}) with no matching website-docs file. Run \`bun run sync:app\`.`,
      );
    }
  }
}

async function checkDocs(lock) {
  const committed = checkCommittedDocsAgainstLock(lock);
  const discovery = await discoverDocCandidates();
  if (discovery.origin === "unavailable" || discovery.origin === "committed") {
    assertWebsiteDocsCurrent(committed);
    throw new Error(
      `Cannot verify docs.json drift: docs sources unavailable (${discovery.origin}). Run the check with a local ../toolz checkout or network access.`,
    );
  }
  const expected = await buildDocsArray(discovery, { strict: true });
  if (JSON.stringify(expected) !== JSON.stringify(committed)) {
    const expectedBySlug = new Map(expected.map((d) => [d.slug, d]));
    const committedBySlug = new Map(committed.map((d) => [d.slug, d]));
    let detail = "doc set differs";
    for (const slug of new Set([...expectedBySlug.keys(), ...committedBySlug.keys()])) {
      if (JSON.stringify(expectedBySlug.get(slug)) !== JSON.stringify(committedBySlug.get(slug))) {
        detail = `doc "${slug}" differs`;
        break;
      }
    }
    throw new Error(`Committed src/generated/docs.json ${detail} from toolz repo. Run \`bun run sync:app\`.`);
  }
}

// --- Lock file ---

function readLock() {
  const parsed = readJsonIfExists(OUT_LOCK);
  if (!parsed || typeof parsed !== "object") return null;
  return parsed;
}

function checkLock(manifest, manifestSha) {
  const lock = readLock();
  if (!lock) {
    throw new Error("Missing src/generated/manifest.lock.json. Run `bun run sync:app`.");
  }
  if (lock.sha256 !== manifestSha) {
    throw new Error(
      `manifest.lock.json sha256 (${String(lock.sha256).slice(0, 8)}) differs from manifest (${manifestSha.slice(0, 8)}). Run \`bun run sync:app\`.`,
    );
  }
  if (lock.versionName !== manifest.app.versionName || lock.versionCode !== manifest.app.versionCode) {
    throw new Error(
      `manifest.lock.json version (${lock.versionName} ${lock.versionCode}) differs from manifest (${manifest.app.versionName} ${manifest.app.versionCode}). Run \`bun run sync:app\`.`,
    );
  }
  return lock;
}

// --- Screenshots ---

function destForCurated(dest) {
  return resolve(SHOTS_OUT_DIR, dest);
}

async function checkCuratedScreenshots(lock) {
  for (const shot of CURATED_SCREENSHOTS) {
    const res = await readToolzFile(`${FASTLANE_SHOTS_REL}/${shot.source}`);
    if (!res.buf) {
      throw new Error(
        `Cannot verify curated screenshot ${shot.source}: source unavailable (${res.origin}).`,
      );
    }
    const destPath = destForCurated(shot.dest);
    if (!isNonEmptyJpeg(destPath)) {
      throw new Error(
        `Missing or invalid curated screenshot public/app/shots/${shot.dest}. Run \`bun run sync:app\`.`,
      );
    }
    const recorded = lock.screenshotSources?.[shot.dest];
    if (!recorded || recorded.source !== shot.source) {
      throw new Error(
        `manifest.lock.json has no source record for public/app/shots/${shot.dest}. Run \`bun run sync:app\`.`,
      );
    }
    const srcSha = sha256Buffer(res.buf);
    if (recorded.sha256 !== srcSha) {
      throw new Error(
        `Curated screenshot source ${shot.source} changed upstream but public/app/shots/${shot.dest} was not regenerated. Run \`bun run sync:app\`.`,
      );
    }
  }
}

async function syncCuratedScreenshots(prevLock) {
  const screenshotSources = { ...(prevLock?.screenshotSources ?? {}) };
  let resizerUsed = "none";
  for (const shot of CURATED_SCREENSHOTS) {
    const res = await readToolzFile(`${FASTLANE_SHOTS_REL}/${shot.source}`);
    const destPath = destForCurated(shot.dest);
    if (!res.buf) {
      // Remote unreachable: keep the committed copy, but fail if there is none.
      if (!existsSync(destPath)) {
        throw new Error(
          `Cannot obtain curated screenshot ${shot.source} (${res.error?.message ?? res.origin}) and no committed copy at public/app/shots/${shot.dest}.`,
        );
      }
      console.warn(
        `[sync-app] WARNING: Could not fetch curated screenshot ${shot.source}. Keeping committed public/app/shots/${shot.dest}.`,
      );
      continue;
    }
    const srcSha = sha256Buffer(res.buf);
    const prevEntry = screenshotSources[shot.dest];
    // Source unchanged since last sync and a valid copy exists: skip regeneration.
    // This makes sync idempotent across machines with different resizer versions.
    // Exception: an oversized destination means a previous copy-fallback stored
    // the full-size original; regenerate it now that a resizer is available.
    const oversized =
      existsSync(destPath) && statSync(destPath).size > OVERSIZED_SHOT_BYTES;
    if (
      prevEntry?.source === shot.source &&
      prevEntry?.sha256 === srcSha &&
      isNonEmptyJpeg(destPath) &&
      !(oversized && detectResizer())
    ) {
      continue;
    }
    if (oversized && detectResizer()) {
      console.log(
        `[sync-app] Regenerating oversized screenshot public/app/shots/${shot.dest} (${statSync(destPath).size} bytes).`,
      );
    }
    const localPath =
      res.origin === "local" ? resolve(LOCAL_TOOLZ_ROOT, FASTLANE_SHOTS_REL, shot.source) : null;
    const resized = resizeScreenshot(res.buf, localPath);
    resizerUsed = resized.resizer;
    writeIfChanged(destPath, resized.buf);
    screenshotSources[shot.dest] = { source: shot.source, sha256: srcSha };
  }
  return { screenshotSources, resizerUsed };
}

function checkDeclaredScreenshots(manifest) {
  for (const shot of manifest.screenshots) {
    if (!/^[A-Za-z0-9._-]+$/.test(shot.id) || shot.id.includes("..")) {
      throw new Error(`Refusing unsafe screenshot id from manifest: ${shot.id}`);
    }
    const dest = resolve(PUBLIC_APP_DIR, `${shot.id}.webp`);
    if (!existsSync(dest)) {
      throw new Error(
        `Missing synced screenshot public/app/${shot.id}.webp for manifest screenshot "${shot.id}". Run \`bun run sync:app\`.`,
      );
    }
  }
}

async function syncDeclaredScreenshots(manifest, resolved) {
  for (const shot of manifest.screenshots) {
    if (!/^[A-Za-z0-9._-]+$/.test(shot.id) || shot.id.includes("..")) {
      throw new Error(`Refusing unsafe screenshot id from manifest: ${shot.id}`);
    }
    assertSafeToolzRelPath(shot.file);
    const dest = resolve(PUBLIC_APP_DIR, `${shot.id}.webp`);
    const localShot = resolve(LOCAL_TOOLZ_ROOT, "docs", shot.file);
    let buf = null;
    if (existsSync(localShot)) {
      buf = readFileSync(localShot);
    } else if (resolved.source === "remote") {
      buf = await fetchBuffer(rawUrl(`docs/${shot.file}`));
    }
    if (!buf) {
      throw new Error(
        `Cannot obtain manifest screenshot "${shot.id}" (${shot.file}) from local toolz repo or remote.`,
      );
    }
    const actualHash = sha256Buffer(buf);
    if (shot.sha256 && shot.sha256 !== "..." && actualHash !== shot.sha256) {
      throw new Error(`Screenshot hash mismatch for ${shot.id}: expected ${shot.sha256}, got ${actualHash}`);
    }
    writeIfChanged(dest, buf);
  }
}

// --- Logo ---

async function checkLogo() {
  if (!existsSync(LOGO_DEST) || statSync(LOGO_DEST).size === 0) {
    throw new Error("Missing public/app/toolz-logo.png declared by manifest assets.logo. Run `bun run sync:app`.");
  }
}

async function syncLogo(manifest) {
  const res = await readToolzFile(manifest.assets.logo);
  if (!res.buf) {
    if (!existsSync(LOGO_DEST)) {
      throw new Error(
        `Cannot obtain logo ${manifest.assets.logo} (${res.error?.message ?? res.origin}) and no committed copy exists.`,
      );
    }
    console.warn(
      `[sync-app] WARNING: Could not fetch logo ${manifest.assets.logo}. Keeping committed public/app/toolz-logo.png.`,
    );
    return;
  }
  writeIfChanged(LOGO_DEST, res.buf);
}

// --- Check mode ---

async function runCheck(resolved, manifest, manifestSha) {
  const committed = appManifestSchema.parse(JSON.parse(readFileSync(OUT_MANIFEST, "utf8")));
  const committedCount = committed.categories.reduce((acc, c) => acc + c.tools.length, 0);
  if (committed.toolCount !== committedCount) {
    throw new Error(`Committed manifest toolCount mismatch: ${committed.toolCount} vs ${committedCount}`);
  }
  const committedSha = sha256Buffer(Buffer.from(JSON.stringify(committed)));
  if (committedSha !== manifestSha) {
    throw new Error(
      `Committed manifest (${committedSha.slice(0, 8)}) differs from ${resolved.source} (${manifestSha.slice(0, 8)}). Run \`bun run sync:app\`.`,
    );
  }
  const lock = checkLock(manifest, manifestSha);
  checkDeclaredScreenshots(committed);
  await checkLogo();

  if (resolved.source === "committed") {
    // --check combined with --if-local and no sibling checkout: only the
    // committed files can be validated, upstream drift is unknowable offline.
    const committedDocs = checkCommittedDocsAgainstLock(lock);
    assertWebsiteDocsCurrent(committedDocs);
    console.warn(
      "[sync:check] WARNING: No local ../toolz repo and --if-local given. Validated committed files only; upstream drift cannot be detected offline.",
    );
    console.log(`[sync:check] OK (committed only): ${committed.toolCount} tools, ${committed.categories.length} categories, ${committed.skins.length} skins, ${committedDocs.length} docs (${committedSha.slice(0, 8)})`);
    return;
  }
  if (resolved.source === "committed-fallback") {
    throw new Error(
      "Cannot verify drift: remote manifest unreachable and no local ../toolz repo. Refusing to pass an unverifiable check.",
    );
  }

  await checkLegalDocs();
  await checkCuratedScreenshots(lock);
  await checkDocs(lock);
  const committedDocs = readCommittedDocs() ?? [];
  console.log(`[sync:check] OK: ${committed.toolCount} tools, ${committed.categories.length} categories, ${committed.skins.length} skins, ${committedDocs.length} docs (${committedSha.slice(0, 8)})`);
}

// --- Main ---

async function main() {
  if (isCheck && !existsSync(OUT_MANIFEST)) {
    throw new Error("Missing src/generated/app-manifest.json. Run `bun run sync:app`.");
  }
  const resolved = await resolveManifestRaw();
  const parsedJson = JSON.parse(resolved.raw);
  const manifest = appManifestSchema.parse(parsedJson);

  const actualToolCount = manifest.categories.reduce((acc, c) => acc + c.tools.length, 0);
  if (manifest.toolCount !== actualToolCount) {
    throw new Error(
      `Tool count mismatch: manifest.toolCount=${manifest.toolCount}, actual=${actualToolCount}`,
    );
  }

  const manifestSha = sha256Buffer(Buffer.from(JSON.stringify(manifest)));

  if (isCheck) {
    await runCheck(resolved, manifest, manifestSha);
    return;
  }

  if (resolved.source === "committed") {
    // --if-local without a sibling checkout (e.g. prebuild in CI): keep the
    // committed files untouched so the build cannot churn generated output.
    console.log("[sync-app] No local ../toolz repo. Keeping committed manifest (--if-local).");
    return;
  }
  if (resolved.source === "committed-fallback") {
    console.warn("[sync-app] WARNING: Remote manifest unreachable. Keeping committed files unchanged.");
    return;
  }

  // Gather everything first, then write, so a failure cannot leave a
  // half-synced tree.
  const legal = await loadLegalDocs();
  const docs = await loadDocsForSync();
  const prevLock = readLock();
  const { screenshotSources, resizerUsed } = await syncCuratedScreenshots(prevLock);

  mkdirSync(PUBLIC_APP_DIR, { recursive: true });
  await syncDeclaredScreenshots(manifest, resolved);
  await syncLogo(manifest);

  writeIfChanged(OUT_MANIFEST, JSON.stringify(manifest, null, 2) + "\n");
  writeIfChanged(
    OUT_LEGAL,
    JSON.stringify({ security: legal.security, privacy: legal.privacy }, null, 2) + "\n",
  );
  writeIfChanged(OUT_DOCS, JSON.stringify({ docs }, null, 2) + "\n");
  // Lock records only deterministic content (hashes and versions). Provenance
  // fields like source/ref varied between local and CI runs and caused churn.
  writeIfChanged(
    OUT_LOCK,
    JSON.stringify(
      {
        versionName: manifest.app.versionName,
        versionCode: manifest.app.versionCode,
        sha256: manifestSha,
        docsSha: docsShaOf(docs),
        screenshotSources,
      },
      null,
      2,
    ) + "\n",
  );

  console.table([
    {
      source: resolved.source,
      version: `${manifest.app.versionName} (${manifest.app.versionCode})`,
      categories: manifest.categories.length,
      tools: manifest.toolCount,
      skins: manifest.skins.length,
      iconPresets: manifest.iconPresets.length,
      screenshots: manifest.screenshots.length,
      curatedShots: CURATED_SCREENSHOTS.length,
      shotResizer: resizerUsed,
      docs: docs.length,
      docsProject: docs.filter((d) => d.group === "project").length,
      docsFeatures: docs.filter((d) => d.group === "features").length,
    },
  ]);
}

main().catch((err) => {
  console.error("[sync-app] FAILED:", err);
  process.exit(1);
});
