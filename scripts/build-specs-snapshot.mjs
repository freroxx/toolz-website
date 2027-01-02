import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const DEFAULT_QUICKSEARCH_URL = 'https://www.gsmarena.com/quicksearch-83281.jpg';
const PLAY_CSV_URL = 'https://storage.googleapis.com/play_public/supported_devices.csv';
const MOBILE_MODELS_BASE = 'https://raw.githubusercontent.com/KHwang9883/MobileModels/master/brands/';
const SITEMAP_PHONES_URL = 'https://www.gsmarena.com/sitemaps/phones.xml';
const RELEASE_REPO = process.env.GITHUB_REPOSITORY || 'freroxx/toolz-website';
const OUT_DIR = path.resolve(process.env.SNAPSHOT_OUT_DIR || 'dist-snapshots');
const DATA_VERSION = new Date().toISOString().slice(0, 10).replace(/-/g, '.');
const RELEASE_TAG = `specs-db-v${DATA_VERSION}`;

const MOBILE_MODELS_FILES = [
  'apple_en.md',
  'samsung_en.md',
  'xiaomi_en.md',
  'google_en.md',
  'oneplus_en.md',
  'oppo_en.md',
  'vivo_en.md',
  'realme_en.md',
  'honor_en.md',
  'huawei_en.md',
  'nothing_en.md',
  'motorola_en.md',
  'sony_en.md',
  'asus_en.md',
  'nokia_en.md',
];

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function decodeUtf16OrUtf8(arrayBuf) {
  const bytes = new Uint8Array(arrayBuf);
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  }
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(bytes.subarray(3));
  }
  if (bytes.length >= 4 && bytes[1] === 0 && bytes[3] === 0) {
    return new TextDecoder('utf-16le').decode(bytes);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

function parseCsvLine(line) {
  const fields = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      fields.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  fields.push(cur);
  return fields;
}

function normalizeBrandSlug(brand) {
  return String(brand || 'other').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'other';
}

function normalizeCode(raw) {
  return String(raw || '').trim().toLowerCase().replace(/[_‐-―]/g, '-').replace(/^-+|-+$/g, '');
}

async function discoverQuicksearchUrl() {
  try {
    const resp = await fetch('https://www.gsmarena.com/', { signal: AbortSignal.timeout(10_000) });
    if (resp.ok) {
      const html = await resp.text();
      const m = html.match(/quicksearch-(\d+)\.jpg/i);
      if (m) return `https://www.gsmarena.com/quicksearch-${m[1]}.jpg`;
    }
  } catch { /* fall back to default */ }
  return DEFAULT_QUICKSEARCH_URL;
}

async function fetchQuicksearchCatalog() {
  const url = await discoverQuicksearchUrl();
  console.log(`[snapshot] Fetching quicksearch from ${url}`);
  const resp = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!resp.ok) throw new Error(`Quicksearch fetch failed: ${resp.status}`);
  const data = await resp.json();
  const brands = data?.[0] && typeof data[0] === 'object' ? data[0] : {};
  const tuples = Array.isArray(data?.[1]) ? data[1] : [];
  const entries = [];
  for (const t of tuples) {
    if (!Array.isArray(t) || t.length < 4) continue;
    const [brandId, devId, modelName, keywords = '', img = '', altName = ''] = t;
    const brand = String(brands[String(brandId)] ?? '').trim();
    const id = String(devId);
    const name = brand ? `${brand} ${String(modelName).trim()}` : String(modelName).trim();
    if (!id || !name) continue;
    entries.push({
      devId: id,
      brand,
      name,
      model: String(modelName).trim(),
      keywords: String(keywords),
      img: String(img),
      altName: String(altName),
      slug: `${String(img).replace(/\.jpg$/i, '').replace(/-thumb2|-new$/i, '')}-${id}`,
    });
  }
  return { url, entries };
}

async function fetchSitemapSlugs() {
  if (process.env.ENABLE_SITEMAP_SYNC !== '1') return new Map();
  console.log('[snapshot] Fetching GSMArena phones sitemap (ENABLE_SITEMAP_SYNC=1)');
  const map = new Map();
  try {
    const resp = await fetch(SITEMAP_PHONES_URL, { signal: AbortSignal.timeout(20_000) });
    if (!resp.ok) return map;
    const xml = await resp.text();
    for (const m of xml.matchAll(/<loc>https:\/\/www\.gsmarena\.com\/([^<]+-(\d+)\.php)<\/loc>/gi)) {
      const slug = m[1].replace(/\.php$/i, '');
      const devId = m[2];
      map.set(devId, slug);
    }
  } catch (err) {
    console.warn('[snapshot] Sitemap fetch skipped:', err?.message ?? err);
  }
  return map;
}

async function fetchPlayCsvIdentities() {
  console.log('[snapshot] Fetching Google Play supported_devices.csv');
  const rows = [];
  try {
    const resp = await fetch(PLAY_CSV_URL, { signal: AbortSignal.timeout(30_000) });
    if (!resp.ok) return rows;
    const text = decodeUtf16OrUtf8(await resp.arrayBuffer());
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i].trim();
      if (!line) continue;
      const cols = parseCsvLine(line);
      if (cols.length < 4) continue;
      if (i === 0 && cols[0].toLowerCase().includes('retail')) continue;
      const brand = cols[0].trim();
      const name = cols[1].trim();
      const device = cols[2].trim();
      const model = cols[3].trim();
      if (!name && !model) continue;
      rows.push({ brand, name: brand ? `${brand} ${name}`.trim() : name, device, model, src: 'play_csv', conf: 85 });
    }
  } catch (err) {
    console.warn('[snapshot] Play CSV fetch skipped:', err?.message ?? err);
  }
  return rows;
}

async function fetchMobileModelsIdentities() {
  const rows = [];
  for (const file of MOBILE_MODELS_FILES) {
    try {
      const resp = await fetch(`${MOBILE_MODELS_BASE}${file}`, { signal: AbortSignal.timeout(10_000) });
      if (!resp.ok) continue;
      const md = await resp.text();
      let currentName = '';
      const brand = file.replace('_en.md', '').replace(/^./, (c) => c.toUpperCase());
      for (const rawLine of md.split(/\r?\n/)) {
        const line = rawLine.trim();
        const h = line.match(/^#{2,4}\s+(.+)$/);
        if (h) {
          currentName = h[1].replace(/\s*\([^)]*\)\s*$/, '').trim();
          continue;
        }
        if (!currentName || !line.startsWith('`')) continue;
        const codeMatch = line.match(/^`([A-Za-z0-9][A-Za-z0-9._/-]{2,23})`/);
        if (codeMatch && /\d/.test(codeMatch[1]) && /[A-Za-z]/.test(codeMatch[1])) {
          rows.push({
            brand,
            name: currentName.toLowerCase().startsWith(brand.toLowerCase()) ? currentName : `${brand} ${currentName}`,
            device: '',
            model: codeMatch[1],
            src: 'mobile_models',
            conf: 75,
          });
        }
      }
    } catch { /* best effort per brand file */ }
  }
  console.log(`[snapshot] Parsed ${rows.length} MobileModels mappings`);
  return rows;
}

async function redisCmd(command) {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(command),
  });
  if (!resp.ok) throw new Error(`Redis REST failed: ${resp.status}`);
  const data = await resp.json();
  return data.result;
}

async function redisPipeline(commands) {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token || commands.length === 0) return [];
  const resp = await fetch(`${url}/pipeline`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(commands),
  });
  if (!resp.ok) throw new Error(`Redis pipeline failed: ${resp.status}`);
  return await resp.json();
}

async function exportSheetsFromRedis() {
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) {
    console.log('[snapshot] Redis env unset; skipping Tier 2 full sheet export');
    return [];
  }
  const keys = [];
  let cursor = '0';
  do {
    const res = await redisCmd(['SCAN', cursor, 'MATCH', 'specs:url:*', 'COUNT', '1000']);
    cursor = String(res?.[0] ?? '0');
    const batch = Array.isArray(res?.[1]) ? res[1] : [];
    for (const k of batch) keys.push(String(k));
  } while (cursor !== '0');
  keys.sort();
  console.log(`[snapshot] Found ${keys.length} cached spec sheets in Redis`);

  const sheets = [];
  for (let i = 0; i < keys.length; i += 200) {
    const chunk = keys.slice(i, i + 200);
    const vals = (await redisCmd(['MGET', ...chunk])) ?? [];
    for (let j = 0; j < chunk.length; j += 1) {
      const raw = vals[j];
      if (!raw) continue;
      try {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (parsed && parsed.matched_device && parsed.specifications) {
          sheets.push({ devId: chunk[j].slice('specs:url:'.length), ...parsed });
        }
      } catch { /* skip corrupt entry */ }
    }
  }
  return sheets;
}

async function writeArtifact(relPath, contentBuf, count) {
  const fullPath = path.join(OUT_DIR, relPath);
  await mkdir(path.dirname(fullPath), { recursive: true });
  const gz = gzipSync(contentBuf, { level: 9 });
  await writeFile(fullPath, gz);
  return {
    url: `https://github.com/${RELEASE_REPO}/releases/download/${RELEASE_TAG}/${path.basename(relPath)}`,
    file: path.basename(relPath),
    sha256: sha256(gz),
    bytes: gz.byteLength,
    uncompressedBytes: contentBuf.byteLength,
    count,
  };
}

async function main() {
  if (process.env.PUSH_REDIS_FROM_FILE === '1') {
    const { readFile } = await import('node:fs/promises');
    const savedManifest = JSON.parse(await readFile(path.join(OUT_DIR, 'manifest-v2.json'), 'utf8'));
    const savedIdentity = JSON.parse((await import('node:zlib')).gunzipSync(await readFile(path.join(OUT_DIR, 'identity-v2.json.gz'))).toString('utf8'));
    await pushRedisState(savedManifest, savedIdentity);
    return;
  }
  await mkdir(OUT_DIR, { recursive: true });
  const [quicksearch, sitemapSlugs, playRows, mobileModelRows, sheets] = await Promise.all([
    fetchQuicksearchCatalog(),
    fetchSitemapSlugs(),
    fetchPlayCsvIdentities(),
    fetchMobileModelsIdentities(),
    exportSheetsFromRedis(),
  ]);

  const enrichedSet = new Set(sheets.map((s) => String(s.devId)));
  const sheetMetaById = new Map(sheets.map((s) => [String(s.devId), s.meta ?? {}]));

  const summary = quicksearch.entries.map((entry) => {
    const canonicalSlug = sitemapSlugs.get(entry.devId) || entry.slug;
    const meta = sheetMetaById.get(entry.devId) || {};
    return {
      devId: entry.devId,
      brand: entry.brand,
      name: entry.name,
      altName: entry.altName,
      slug: canonicalSlug,
      image: entry.img ? `https://fdn2.gsmarena.com/vv/bigpic/${entry.img}` : '',
      enriched: enrichedSet.has(entry.devId),
      ...(meta.year ? { year: meta.year } : {}),
      ...(meta.soc ? { soc: meta.soc } : {}),
      ...(meta.displayInches ? { displayInches: meta.displayInches } : {}),
      ...(meta.refreshHz ? { refreshHz: meta.refreshHz } : {}),
      ...(meta.batteryMah ? { batteryMah: meta.batteryMah } : {}),
      ...(meta.has5g !== undefined ? { has5g: meta.has5g } : {}),
    };
  });

  // Merge identity rows into collision-safe candidate maps.
  const identityRows = [...playRows, ...mobileModelRows];
  for (const sheet of sheets) {
    const models = Array.isArray(sheet.meta?.models) ? sheet.meta.models : [];
    const brand = String(sheet.meta?.brand || sheet.matched_device.split(' ')[0] || '').toLowerCase();
    for (const model of models) {
      identityRows.push({
        brand,
        name: sheet.matched_device,
        device: '',
        model,
        devId: String(sheet.devId),
        src: 'gsm_misc',
        conf: 100,
      });
    }
  }

  const tier0 = await writeArtifact(
    'identity-v2.json.gz',
    Buffer.from(JSON.stringify(identityRows)),
    identityRows.length,
  );
  const tier1 = await writeArtifact(
    'catalog-summary-v2.json.gz',
    Buffer.from(JSON.stringify(summary)),
    summary.length,
  );

  const ndjsonAll = sheets.map((s) => JSON.stringify(s)).join('\n');
  const tier2Full =
    sheets.length > 0
      ? await writeArtifact('specs-full-v2.ndjson.gz', Buffer.from(ndjsonAll), sheets.length)
      : null;

  const byBrand = new Map();
  for (const sheet of sheets) {
    const bSlug = normalizeBrandSlug(sheet.meta?.brand || sheet.matched_device.split(' ')[0]);
    if (!byBrand.has(bSlug)) byBrand.set(bSlug, []);
    byBrand.get(bSlug).push(JSON.stringify(sheet));
  }
  const brandArtifacts = {};
  for (const [bSlug, lines] of byBrand.entries()) {
    if (lines.length < 3) continue;
    brandArtifacts[bSlug] = await writeArtifact(
      `brand-${bSlug}-v2.ndjson.gz`,
      Buffer.from(lines.join('\n')),
      lines.length,
    );
  }

  const manifest = {
    schemaVersion: 2,
    dataVersion: DATA_VERSION,
    releaseTag: RELEASE_TAG,
    generatedAt: new Date().toISOString(),
    quicksearchUrl: quicksearch.url,
    counts: {
      catalog: summary.length,
      enriched: sheets.length,
      identityMappings: identityRows.length,
      brandBundles: Object.keys(brandArtifacts).length,
    },
    tiers: {
      identity: tier0,
      summary: tier1,
      full: tier2Full,
      brands: brandArtifacts,
    },
    delta: {
      endpoint: '/api/spec?action=delta&since=<epochMs>&limit=500',
    },
  };

  await writeFile(path.join(OUT_DIR, 'manifest-v2.json'), JSON.stringify(manifest, null, 2));

  if (process.env.UPDATE_REDIS_MANIFEST === '1') {
    await pushRedisState(manifest, identityRows);
  }

  console.log(`[snapshot] Wrote manifest and bundles to ${OUT_DIR} (${summary.length} catalog, ${sheets.length} enriched, ${identityRows.length} identity rows)`);
}

async function pushRedisState(manifest, identityRows) {
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) {
    return;
  }
  const cmds = [
    ['SET', 'catalog:manifest', JSON.stringify(manifest)],
    ['SET', 'gsm:quicksearch_url', manifest.quicksearchUrl],
    ['SET', 'gsm:quicksearch_url:checked_at', String(Date.now()), 'EX', '86400'],
  ];
  await redisPipeline(cmds);

  const devmap = new Map();
  const codenames = new Map();
  for (const row of identityRows) {
    const mKey = normalizeCode(row.model);
    if (mKey) {
      const list = devmap.get(mKey) ?? [];
      if (list.length < 8 && !list.some((x) => x.name.toLowerCase() === row.name.toLowerCase())) {
        list.push({
          name: row.name,
          brand: String(row.brand || '').toLowerCase(),
          ...(row.devId ? { devId: row.devId } : {}),
          src: row.src,
          conf: row.conf,
        });
        list.sort((a, b) => b.conf - a.conf);
        devmap.set(mKey, list);
      }
    }
    const dKey = normalizeCode(row.device);
    if (dKey) {
      const list = codenames.get(dKey) ?? [];
      if (list.length < 8 && !list.some((x) => x.name.toLowerCase() === row.name.toLowerCase())) {
        list.push({
          name: row.name,
          brand: String(row.brand || '').toLowerCase(),
          ...(row.devId ? { devId: row.devId } : {}),
          src: row.src,
          conf: row.conf,
        });
        list.sort((a, b) => b.conf - a.conf);
        codenames.set(dKey, list);
      }
    }
  }

  const dictCmds = [];
  for (const [k, v] of devmap.entries()) dictCmds.push(['SET', `devmap:v2:${k}`, JSON.stringify(v)]);
  for (const [k, v] of codenames.entries()) dictCmds.push(['SET', `codename:v2:${k}`, JSON.stringify(v)]);
  for (let i = 0; i < dictCmds.length; i += 250) {
    await redisPipeline(dictCmds.slice(i, i + 250));
  }
  console.log(`[snapshot] Updated Redis manifest + ${dictCmds.length} persistent dictionary keys`);
}

main().catch((err) => {
  console.error('[snapshot] Failed:', err);
  process.exit(1);
});
