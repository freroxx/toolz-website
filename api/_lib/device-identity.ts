import { extractLeadingBrand } from './brands.js';

export type IdentitySource = 'gsm_misc' | 'play_csv' | 'mobile_models' | 'heuristic';

export interface IdentityCandidate {
  name: string;
  brand: string;
  devId?: string;
  src: IdentitySource;
  conf: number;
}

export interface SpecMeta {
  devId?: string;
  slug?: string;
  brand?: string;
  year?: number | null;
  status?: string | null;
  models?: string[];
  displayInches?: number | null;
  displayRes?: string | null;
  refreshHz?: number | null;
  soc?: string | null;
  ramGb?: number[];
  storageGb?: number[];
  batteryMah?: number | null;
  weightG?: number | null;
  cameraMpMain?: number | null;
  has5g?: boolean;
  hasNfc?: boolean;
  ipRating?: string | null;
  dict_v?: number;
  updatedAt?: number;
}

export const DICT_SCHEMA_VERSION = 2;
export const DEVMAP_PREFIX = 'devmap:v2:';
export const CODENAME_PREFIX = 'codename:v2:';
export const SPECS_ENRICHED_SET = 'specs:enriched';
export const TELEMETRY_MISSES_KEY = 'telemetry:misses';
export const CATALOG_MANIFEST_KEY = 'catalog:manifest';
export const MAX_IDENTITY_CANDIDATES = 8;

const SOURCE_RANK: Readonly<Record<IdentitySource, number>> = {
  gsm_misc: 100,
  play_csv: 85,
  mobile_models: 75,
  heuristic: 40,
};

export function identitySourceAuthority(src: IdentitySource): number {
  return SOURCE_RANK[src] ?? 0;
}

export function normalizeIdentityKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[_‐-―]/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/\s+/g, ' ');
}

export function mergeIdentityCandidates(
  existing: readonly IdentityCandidate[],
  incoming: readonly IdentityCandidate[],
  maxCount = MAX_IDENTITY_CANDIDATES,
): IdentityCandidate[] {
  const byKey = new Map<string, IdentityCandidate>();

  const upsert = (cand: IdentityCandidate): void => {
    const cleanName = cand.name.trim();
    if (!cleanName) return;
    const brand = cand.brand.trim() || extractLeadingBrand(cleanName) || '';
    const key = cand.devId ? `id:${cand.devId}` : `name:${cleanName.toLowerCase()}`;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, {
        name: cleanName,
        brand,
        ...(cand.devId ? { devId: String(cand.devId) } : {}),
        src: cand.src,
        conf: cand.conf,
      });
      return;
    }
    const prevAuth = identitySourceAuthority(prev.src);
    const nextAuth = identitySourceAuthority(cand.src);
    // Higher-authority sources overwrite name/brand/src; lower-authority entries only fill missing fields.
    if (nextAuth > prevAuth || (nextAuth === prevAuth && cand.conf >= prev.conf)) {
      byKey.set(key, {
        name: cleanName,
        brand: brand || prev.brand,
        ...(cand.devId || prev.devId ? { devId: String(cand.devId || prev.devId) } : {}),
        src: cand.src,
        conf: Math.max(prev.conf, cand.conf),
      });
    } else if (!prev.devId && cand.devId) {
      byKey.set(key, { ...prev, devId: String(cand.devId) });
    }
  };

  for (const c of existing) upsert(c);
  for (const c of incoming) upsert(c);

  return [...byKey.values()]
    .sort((a, b) => {
      const authDiff = identitySourceAuthority(b.src) - identitySourceAuthority(a.src);
      if (authDiff !== 0) return authDiff;
      return b.conf - a.conf;
    })
    .slice(0, maxCount);
}

export function parseIdentityCandidates(raw: unknown): IdentityCandidate[] {
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        return [];
      }
    } else {
      return [
        {
          name: trimmed,
          brand: extractLeadingBrand(trimmed) ?? '',
          src: 'play_csv',
          conf: 70,
        },
      ];
    }
  }
  if (!Array.isArray(parsed)) return [];
  const out: IdentityCandidate[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<IdentityCandidate>;
    if (typeof obj.name !== 'string' || !obj.name.trim()) continue;
    const src: IdentitySource =
      obj.src === 'gsm_misc' ||
      obj.src === 'play_csv' ||
      obj.src === 'mobile_models' ||
      obj.src === 'heuristic'
        ? obj.src
        : 'play_csv';
    out.push({
      name: obj.name.trim(),
      brand: typeof obj.brand === 'string' ? obj.brand.trim() : '',
      ...(typeof obj.devId === 'string' && obj.devId ? { devId: obj.devId } : {}),
      src,
      conf: typeof obj.conf === 'number' && Number.isFinite(obj.conf) ? obj.conf : identitySourceAuthority(src),
    });
  }
  return out;
}

export function computeIndexScore(devId: string | number | null): number {
  const n = Number(devId);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return -Math.floor(n);
}

export function parseStatusBucket(status: string | null | undefined): 'rumored' | 'available' | 'discontinued' | 'unknown' {
  const lower = String(status ?? '').trim().toLowerCase();
  if (!lower) return 'unknown';
  if (lower.includes('rumor') || lower.includes('upcoming') || lower.includes('coming soon') || lower.includes('exp. release')) {
    return 'rumored';
  }
  if (lower.includes('discontinued') || lower.includes('cancelled') || lower.includes('canceled')) {
    return 'discontinued';
  }
  if (lower.includes('available') || lower.includes('released')) {
    return 'available';
  }
  return 'unknown';
}

const RUMORED_STALE_MS = 10 * 24 * 60 * 60 * 1000;
const AVAILABLE_STALE_MS = 180 * 24 * 60 * 60 * 1000;

export function isPayloadStale(
  meta: SpecMeta | undefined,
  specifications?: Record<string, Record<string, string>>,
  nowMs = Date.now(),
): boolean {
  const updatedAt = meta?.updatedAt;
  if (typeof updatedAt !== 'number' || !Number.isFinite(updatedAt) || updatedAt <= 0) {
    return false;
  }
  const statusRaw = meta?.status ?? specifications?.Launch?.Status ?? '';
  const bucket = parseStatusBucket(statusRaw);
  const ageMs = nowMs - updatedAt;
  if (bucket === 'rumored') return ageMs > RUMORED_STALE_MS;
  if (bucket === 'available') return ageMs > AVAILABLE_STALE_MS;
  return false;
}

export function extractSpecMeta(args: {
  devId?: string | null;
  slug?: string | null;
  matchedDevice?: string;
  rawDataSpecs?: Record<string, string>;
  specifications?: Record<string, Record<string, string>> | null;
  models?: string[];
  nowMs?: number;
}): SpecMeta {
  const ds = args.rawDataSpecs ?? {};
  const specs = args.specifications ?? {};
  const get = (dataSpecKey: string, section: string, rowKey: string): string => {
    const direct = ds[dataSpecKey];
    if (typeof direct === 'string' && direct.trim()) return direct.trim();
    const fallback = specs[section]?.[rowKey];
    return typeof fallback === 'string' ? fallback.trim() : '';
  };

  const yearText = `${get('year', 'Launch', 'Announced')} ${get('status', 'Launch', 'Status')}`;
  const yearMatch = yearText.match(/\b(20[0-3]\d|199\d)\b/);
  const year = yearMatch ? Number(yearMatch[1]) : null;

  const statusText = get('status', 'Launch', 'Status');
  const status = statusText
    ? statusText.split(/[.,]/)[0].trim().slice(0, 40)
    : null;

  const sizeText = get('displaysize', 'Display', 'Size');
  const sizeMatch = sizeText.match(/(\d+(?:\.\d+)?)\s*inches/i);
  const displayInches = sizeMatch ? Number(sizeMatch[1]) : null;

  const resText = get('displayresolution', 'Display', 'Resolution');
  const resMatch = resText.match(/(\d{3,4})\s*x\s*(\d{3,4})/i);
  const displayRes = resMatch ? `${resMatch[1]}x${resMatch[2]}` : null;

  const typeText = get('displaytype', 'Display', 'Type');
  let refreshHz: number | null = null;
  for (const m of typeText.matchAll(/(\d{2,3})\s*Hz/gi)) {
    const hz = Number(m[1]);
    if (hz >= 30 && hz <= 240 && (refreshHz === null || hz > refreshHz)) {
      refreshHz = hz;
    }
  }

  const chipsetText = get('chipset', 'Platform', 'Chipset');
  const soc = chipsetText
    ? chipsetText.split(/[,(]/)[0].trim().slice(0, 80) || null
    : null;

  const memText = get('internalmemory', 'Memory', 'Internal');
  const ramSet = new Set<number>();
  const storageSet = new Set<number>();
  for (const m of memText.matchAll(/(\d+)\s*(TB|GB|MB)\s+(\d+)\s*(GB|MB)\s*RAM/gi)) {
    const sVal = Number(m[1]);
    const sUnit = m[2].toUpperCase();
    const rVal = Number(m[3]);
    const rUnit = m[4].toUpperCase();
    const storageGb = sUnit === 'TB' ? sVal * 1024 : sUnit === 'MB' ? sVal / 1024 : sVal;
    const ramGb = rUnit === 'MB' ? rVal / 1024 : rVal;
    if (Number.isFinite(storageGb) && storageGb > 0) storageSet.add(Math.round(storageGb * 100) / 100);
    if (Number.isFinite(ramGb) && ramGb > 0) ramSet.add(Math.round(ramGb * 100) / 100);
  }

  const batText = get('batdescription1', 'Battery', 'Type');
  const batMatch = batText.match(/(\d[\d,]{2,5})\s*mAh/i);
  const batteryMah = batMatch ? Number(batMatch[1].replace(/,/g, '')) : null;

  const weightText = get('weight', 'Body', 'Weight');
  const weightMatch = weightText.match(/(\d{2,4}(?:\.\d+)?)\s*g\b/i);
  const weightG = weightMatch ? Math.round(Number(weightMatch[1])) : null;

  const camText = get('cam1modules', 'Main Camera', 'Single') || get('cam1modules', 'Main Camera', 'Dual') || get('cam1modules', 'Main Camera', 'Triple') || get('cam1modules', 'Main Camera', 'Quad');
  const camMatch = camText.match(/(\d{1,3})\s*MP/i);
  const cameraMpMain = camMatch ? Number(camMatch[1]) : null;

  const netText = get('nettech', 'Network', 'Technology');
  const has5g = /\b5G\b/i.test(netText);

  const nfcText = get('nfc', 'Comms', 'NFC');
  const hasNfc = /^yes/i.test(nfcText);

  const bodyOther = `${get('bodyother', 'Body', 'Build')} ${Object.values(specs.Body ?? {}).join(' ')}`;
  const ipMatch = bodyOther.match(/\b(IP\d{2}[KX]?)\b/i);
  const ipRating = ipMatch ? ipMatch[1].toUpperCase() : null;

  const brand = args.matchedDevice ? extractLeadingBrand(args.matchedDevice) : null;

  return {
    ...(args.devId ? { devId: String(args.devId) } : {}),
    ...(args.slug ? { slug: args.slug } : {}),
    ...(brand ? { brand } : {}),
    year,
    status,
    ...(args.models && args.models.length > 0 ? { models: args.models } : {}),
    displayInches,
    displayRes,
    refreshHz,
    soc,
    ...(ramSet.size > 0 ? { ramGb: [...ramSet].sort((a, b) => a - b) } : {}),
    ...(storageSet.size > 0 ? { storageGb: [...storageSet].sort((a, b) => a - b) } : {}),
    batteryMah,
    weightG,
    cameraMpMain,
    has5g,
    hasNfc,
    ipRating,
    dict_v: DICT_SCHEMA_VERSION,
    updatedAt: args.nowMs ?? Date.now(),
  };
}

export interface PlayDeviceRow {
  retailBranding: string;
  marketingName: string;
  device: string;
  model: string;
}

function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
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

// Google Play supported_devices.csv is UTF-16LE with BOM; also accept UTF-8 text buffers.
export function decodePlaySupportedDevicesCsv(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  }
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(bytes.subarray(3));
  }
  // Heuristic: UTF-16LE without BOM has NUL bytes in odd positions for ASCII CSV headers.
  if (bytes.length >= 4 && bytes[1] === 0 && bytes[3] === 0) {
    return new TextDecoder('utf-16le').decode(bytes);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

export function parsePlaySupportedDevicesCsv(text: string): PlayDeviceRow[] {
  const lines = text.split(/\r?\n/);
  const rows: PlayDeviceRow[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line) continue;
    const cols = parseCsvLine(line);
    if (cols.length < 4) continue;
    if (i === 0 && cols[0].toLowerCase().includes('retail')) continue;
    const retailBranding = cols[0].trim();
    const marketingName = cols[1].trim();
    const device = cols[2].trim();
    const model = cols[3].trim();
    if (!marketingName && !model) continue;
    rows.push({ retailBranding, marketingName, device, model });
  }
  return rows;
}
