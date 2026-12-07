import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");

const indexHtml = readFileSync(resolve(ROOT, "index.html"), "utf8");
const vercelJson = JSON.parse(readFileSync(resolve(ROOT, "vercel.json"), "utf8"));

// Extract inline <script> blocks (excluding application/ld+json)
const scriptMatches = [...indexHtml.matchAll(/<script(?![^>]*src=)(?![^>]*type="application\/ld\+json")[^>]*>([\s\S]*?)<\/script>/gi)];
const expectedHashes = scriptMatches.map((m) => {
  const hash = createHash("sha256").update(m[1], "utf8").digest("base64");
  return `'sha256-${hash}'`;
});

const allHeaders = (vercelJson.headers || []).flatMap((h) => h.headers || []);
const cspHeader = allHeaders.find((h) => h.key === "Content-Security-Policy")?.value || "";

if (!cspHeader) {
  console.error("[check-csp] Missing Content-Security-Policy in vercel.json");
  process.exit(1);
}

for (const hash of expectedHashes) {
  if (!cspHeader.includes(hash)) {
    console.error(`[check-csp] Inline script hash ${hash} is missing from vercel.json Content-Security-Policy`);
    process.exit(1);
  }
}

console.log(`[check-csp] OK — verified ${expectedHashes.length} inline script hash(es) in vercel.json`);
