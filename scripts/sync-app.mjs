import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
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
const PUBLIC_APP_DIR = resolve(ROOT, "public", "app");
const LOGO_DEST = resolve(PUBLIC_APP_DIR, "toolz-logo.png");

// Curated website screenshots: dest filename in public/app/shots/ mapped to the
// source file in the app repo's fastlane screenshots. The app's manifest declares
// no screenshots, so this table is the website's own pick list.
const FASTLANE_SHOTS_REL = "fastlane/metadata/android/en-US/images/phoneScreenshots";
const CURATED_SCREENSHOTS = [
  { source: "5.jpg", dest: "notepad.jpg" },
  { source: "7.jpg", dest: "browser.jpg" },
  { source: "10.jpg", dest: "vault.jpg" },
  { source: "16.jpg", dest: "focus-flow.jpg" },
  { source: "17.jpg", dest: "stopwatch.jpg" },
  { source: "18.jpg", dest: "whisper.jpg" },
];
const SHOTS_OUT_DIR = resolve(PUBLIC_APP_DIR, "shots");
// Matches the previously hand-resized copies: 540px wide JPEG, quality 80.
const SHOT_WIDTH = 540;
const SHOT_QUALITY = "80";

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
async function readToolzFile(relPath) {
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
    if (
      prevEntry?.source === shot.source &&
      prevEntry?.sha256 === srcSha &&
      isNonEmptyJpeg(destPath)
    ) {
      continue;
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
    console.warn(
      "[sync:check] WARNING: No local ../toolz repo and --if-local given. Validated committed files only; upstream drift cannot be detected offline.",
    );
    console.log(`[sync:check] OK (committed only): ${committed.toolCount} tools, ${committed.categories.length} categories, ${committed.skins.length} skins (${committedSha.slice(0, 8)})`);
    return;
  }
  if (resolved.source === "committed-fallback") {
    throw new Error(
      "Cannot verify drift: remote manifest unreachable and no local ../toolz repo. Refusing to pass an unverifiable check.",
    );
  }

  await checkLegalDocs();
  await checkCuratedScreenshots(lock);
  console.log(`[sync:check] OK: ${committed.toolCount} tools, ${committed.categories.length} categories, ${committed.skins.length} skins (${committedSha.slice(0, 8)})`);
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
  // Lock records only deterministic content (hashes and versions). Provenance
  // fields like source/ref varied between local and CI runs and caused churn.
  writeIfChanged(
    OUT_LOCK,
    JSON.stringify(
      {
        versionName: manifest.app.versionName,
        versionCode: manifest.app.versionCode,
        sha256: manifestSha,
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
    },
  ]);
}

main().catch((err) => {
  console.error("[sync-app] FAILED:", err);
  process.exit(1);
});
