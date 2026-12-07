import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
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

const args = new Set(process.argv.slice(2));
const isCheck = args.has("--check");
const isIfLocal = args.has("--if-local");
const refArg = process.env.TOOLZ_SYNC_REF || "master";

function sha256Buffer(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

function githubHeaders() {
  const headers = { "User-Agent": "toolz-website-sync/1.0" };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  return headers;
}

async function fetchText(url) {
  const res = await fetch(url, { headers: githubHeaders() });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  return res.text();
}

async function fetchBuffer(url) {
  const res = await fetch(url, { headers: githubHeaders() });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

async function resolveManifestRaw() {
  if (existsSync(LOCAL_MANIFEST)) {
    return {
      source: "local",
      ref: "local",
      raw: readFileSync(LOCAL_MANIFEST, "utf8"),
    };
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

  const remoteUrl = `https://raw.githubusercontent.com/freroxx/toolz/${refArg}/docs/web-manifest.json`;
  try {
    const raw = await fetchText(remoteUrl);
    return { source: "remote", ref: refArg, raw };
  } catch (err) {
    if (existsSync(OUT_MANIFEST)) {
      console.warn(`[sync-app] WARNING: Failed to fetch remote manifest (${err.message}). Using committed fallback.`);
      return {
        source: "committed-fallback",
        ref: "committed",
        raw: readFileSync(OUT_MANIFEST, "utf8"),
      };
    }
    throw err;
  }
}

async function syncLegalDocs() {
  const readDoc = async (filename) => {
    const localPath = resolve(LOCAL_TOOLZ_ROOT, filename);
    if (existsSync(localPath)) {
      return readFileSync(localPath, "utf8");
    }
    if (!isIfLocal) {
      try {
        return await fetchText(`https://raw.githubusercontent.com/freroxx/toolz/${refArg}/${filename}`);
      } catch {
        /* fall back to committed */
      }
    }
    return null;
  };

  let existing = { security: "", privacy: "", syncedAt: new Date().toISOString() };
  if (existsSync(OUT_LEGAL)) {
    try {
      existing = JSON.parse(readFileSync(OUT_LEGAL, "utf8"));
    } catch {
      /* ignore */
    }
  }

  const security = (await readDoc("SECURITY.md")) ?? existing.security;
  const privacy = (await readDoc("PRIVACY.md")) ?? existing.privacy;

  if (!security || !privacy) {
    console.warn("[sync-app] WARNING: SECURITY.md or PRIVACY.md missing.");
  }

  mkdirSync(dirname(OUT_LEGAL), { recursive: true });
  writeFileSync(
    OUT_LEGAL,
    JSON.stringify({ security, privacy }, null, 2) + "\n",
    "utf8",
  );
}

async function main() {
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
    if (!existsSync(OUT_MANIFEST)) {
      throw new Error("Missing src/generated/app-manifest.json. Run `bun run sync:app`.");
    }
    const committed = appManifestSchema.parse(JSON.parse(readFileSync(OUT_MANIFEST, "utf8")));
    const committedCount = committed.categories.reduce((acc, c) => acc + c.tools.length, 0);
    if (committed.toolCount !== committedCount) {
      throw new Error(`Committed manifest toolCount mismatch: ${committed.toolCount} vs ${committedCount}`);
    }
    const committedSha = sha256Buffer(Buffer.from(JSON.stringify(committed)));
    if (resolved.source !== "committed-fallback" && committedSha !== manifestSha) {
      throw new Error(
        `Committed manifest (${committedSha.slice(0, 8)}) differs from ${resolved.source} (${manifestSha.slice(0, 8)}). Run \`bun run sync:app\`.`,
      );
    }
    console.log(`[sync:check] OK — ${committed.toolCount} tools, ${committed.categories.length} categories, ${committed.skins.length} skins (${committedSha.slice(0, 8)})`);
    return;
  }

  // Sync screenshots if any are declared
  mkdirSync(PUBLIC_APP_DIR, { recursive: true });
  for (const shot of manifest.screenshots) {
    const dest = resolve(PUBLIC_APP_DIR, `${shot.id}.webp`);
    const localShot = resolve(LOCAL_TOOLZ_ROOT, "docs", shot.file);
    let buf = null;
    if (existsSync(localShot)) {
      buf = readFileSync(localShot);
    } else if (resolved.source === "remote") {
      buf = await fetchBuffer(`https://raw.githubusercontent.com/freroxx/toolz/${resolved.ref}/docs/${shot.file}`);
    }
    if (buf) {
      const actualHash = sha256Buffer(buf);
      if (shot.sha256 && shot.sha256 !== "..." && actualHash !== shot.sha256) {
        throw new Error(`Screenshot hash mismatch for ${shot.id}: expected ${shot.sha256}, got ${actualHash}`);
      }
      writeFileSync(dest, buf);
    }
  }

  // Sync logo if local toolz repo exists
  const localLogo = resolve(LOCAL_TOOLZ_ROOT, manifest.assets.logo);
  if (existsSync(localLogo)) {
    copyFileSync(localLogo, resolve(PUBLIC_APP_DIR, "toolz-logo.png"));
  }

  mkdirSync(dirname(OUT_MANIFEST), { recursive: true });
  writeFileSync(OUT_MANIFEST, JSON.stringify(manifest, null, 2) + "\n", "utf8");
  writeFileSync(
    OUT_LOCK,
    JSON.stringify(
      {
        source: resolved.source,
        ref: resolved.ref,
        versionName: manifest.app.versionName,
        versionCode: manifest.app.versionCode,
        sha256: manifestSha,
      },
      null,
      2,
    ) + "\n",
    "utf8",
  );

  await syncLegalDocs();

  console.table([
    {
      source: resolved.source,
      version: `${manifest.app.versionName} (${manifest.app.versionCode})`,
      categories: manifest.categories.length,
      tools: manifest.toolCount,
      skins: manifest.skins.length,
      iconPresets: manifest.iconPresets.length,
      screenshots: manifest.screenshots.length,
    },
  ]);
}

main().catch((err) => {
  console.error("[sync-app] FAILED:", err);
  process.exit(1);
});
