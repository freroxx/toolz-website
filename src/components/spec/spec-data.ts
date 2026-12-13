import type { SyntheticEvent } from "react";

/**
 * Payload contract for GET /api/spec?json=1&q=… (api/spec.ts).
 * Devices carry grouped specifications plus `source_url` and `image`;
 * the catalog response adds `totalInRedis` and `autoEnriched`.
 * Nothing here invents devices or counts: every displayed number comes
 * from this payload.
 */
export interface SpecPayload {
  search_query: string;
  search_name: string;
  matched_device: string;
  source_url: string;
  image: string;
  specifications: Record<string, Record<string, string>>;
  timing_ms?: number;
  cached?: boolean;
}

export interface IndexDeviceEntry {
  name: string;
  model: string;
  image: string;
  sourceUrl: string;
  enriched: boolean;
  devId: string;
}

export interface DevicebotSuggestion {
  name: string;
  model: string;
  source_url: string;
  image: string;
}

export interface CatalogResponse {
  totalInRedis: number;
  count: number;
  total?: number;
  offset?: number;
  limit?: number;
  query: string;
  autoEnriched: boolean;
  devices: SpecPayload[];
  indexTotal?: number;
  indexDevices?: IndexDeviceEntry[];
}

export interface SpecsQueryParams {
  q: string;
  brand: string;
  offset: number;
  limit: number;
  indexOffset?: number;
  indexLimit?: number;
}

export function buildSpecApiUrl(params: SpecsQueryParams): string {
  const { q, brand, offset, limit, indexOffset, indexLimit } = params;
  let url = `/api/spec?json=1&q=${encodeURIComponent(q)}&offset=${offset}&limit=${limit}`;
  if (brand && brand !== "All") {
    url += `&brand=${encodeURIComponent(brand)}`;
  }
  if (indexOffset !== undefined) {
    url += `&indexOffset=${indexOffset}`;
  }
  if (indexLimit !== undefined) {
    url += `&indexLimit=${indexLimit}`;
  }
  return url;
}

export function buildDevicebotUrl(model: string, devId?: string): string {
  if (devId && /^\d{1,10}$/.test(devId)) {
    return `/api/devicebot?id=${devId}`;
  }
  return `/api/devicebot?q=${encodeURIComponent(model)}`;
}

export const FALLBACK_IMG = "https://fdn2.gsmarena.com/vv/bigpic/smartphone.jpg";
export const MAX_COMPARE = 3;
export const PAGE_SIZE = 30;
export const INDEX_PAGE_SIZE = 120;

/* Auto-enrichment bounds (viewport-driven, see Spec.tsx): at most two
   by-id fetches in flight, rows start loading 400px before they enter
   the viewport, starts staggered by 150ms, one retry 6s after a
   retryable failure, and a 429 pauses auto-enrichment for 30 seconds. */
export const AUTO_ENRICH_CONCURRENCY = 2;
export const AUTO_ENRICH_BACKOFF_MS = 30000;
export const AUTO_ENRICH_ROOT_MARGIN = "400px";
export const AUTO_ENRICH_RETRY_MS = 6000;
export const AUTO_ENRICH_STAGGER_MS = 150;

export const BRANDS = [
  "All",
  "Samsung",
  "Apple",
  "Google",
  "Xiaomi",
  "OnePlus",
  "Nothing",
  "Motorola",
  "Oppo",
  "Vivo",
  "Realme",
  "Honor",
  "Huawei",
  "Sony",
  "Asus",
  "Infinix",
  "Tecno",
] as const;

const BRAND_PATTERN =
  /^(samsung|apple|google|xiaomi|redmi|poco|oneplus|nothing|motorola|oppo|vivo|realme|honor|huawei|sony|asus|infinix|tecno|nokia|lenovo|lg)/i;

export function getBrand(deviceName: string): string {
  const m = deviceName.trim().match(BRAND_PATTERN);
  if (!m) return "Other";
  const raw = m[1].toLowerCase();
  const map: Record<string, string> = {
    samsung: "Samsung",
    apple: "Apple",
    google: "Google",
    xiaomi: "Xiaomi",
    redmi: "Redmi",
    poco: "Poco",
    oneplus: "OnePlus",
    nothing: "Nothing",
    motorola: "Motorola",
    oppo: "Oppo",
    vivo: "Vivo",
    realme: "Realme",
    honor: "Honor",
    huawei: "Huawei",
    sony: "Sony",
    asus: "Asus",
    infinix: "Infinix",
    tecno: "Tecno",
    nokia: "Nokia",
    lenovo: "Lenovo",
    lg: "LG",
  };
  return map[raw] ?? m[1];
}

// Redmi and Poco are Xiaomi sub-brands, so they show under the Xiaomi filter.
const XIAOMI_FAMILY = new Set(["Xiaomi", "Redmi", "Poco"]);

export function brandMatchesFilter(brand: string, filter: string): boolean {
  if (filter === "Xiaomi") return XIAOMI_FAMILY.has(brand);
  return brand === filter;
}

// Identity is name + source page, not the display name alone: two catalog
// entries can share a title (variants scraped from different GSMArena URLs),
// and keying compare state on the name alone selects/removes both at once.
export function deviceKey(device: SpecPayload): string {
  return `${(device.matched_device ?? "").trim()}|${(device.source_url ?? "").trim().replace(/\/+$/, "")}`;
}

export function normalizeDeviceName(name: string): string {
  return (name ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

export function indexKey(entry: IndexDeviceEntry): string {
  const devId = String(entry.devId ?? "").trim();
  if (devId) return `id:${devId}`;
  return `${normalizeDeviceName(entry.name)}|${normalizeDeviceName(entry.model)}`;
}

export function sourceSlug(url: string): string {
  const raw = (url ?? "").trim();
  if (!raw) return "";
  const withoutQuery = raw.split(/[?#]/)[0];
  const last = withoutQuery.split("/").filter(Boolean).pop() ?? "";
  return last.replace(/\.php$/i, "").toLowerCase();
}

export function normalizeSourceSlug(slug: string): string {
  return (slug ?? "").replace(/_/g, "-");
}

/* Numeric GSMArena id trailed at the end of the source page slug
   (the `.php` suffix and any query already stripped by sourceSlug). */
export function payloadDevId(payload: SpecPayload): string {
  if (!payload) return "";
  const match = sourceSlug(payload.source_url ?? "").match(/(\d+)$/);
  return match ? match[1] : "";
}

export function payloadMatchesIndex(payload: SpecPayload, entry: IndexDeviceEntry): boolean {
  if (!payload || !entry) return false;
  const payloadId = payloadDevId(payload);
  const entryId = String(entry.devId ?? "").trim();
  if (
    payloadId &&
    entryId &&
    /^\d+$/.test(payloadId) &&
    /^\d+$/.test(entryId) &&
    String(payloadId) === String(entryId)
  ) {
    return true;
  }
  const payloadSlug = normalizeSourceSlug(sourceSlug(payload.source_url ?? ""));
  if (payloadSlug) {
    const entrySlug = normalizeSourceSlug(sourceSlug(entry.sourceUrl ?? ""));
    if (entrySlug && payloadSlug === entrySlug) return true;
  }
  const payloadName = normalizeDeviceName(payload.matched_device ?? "");
  if (payloadName && payloadName === normalizeDeviceName(entry.name ?? "")) return true;
  if (!payloadSlug) return false;
  const modelSlug = normalizeSourceSlug(
    normalizeDeviceName(entry.model ?? "").replace(/\s+/g, "-")
  );
  return modelSlug !== "" && payloadSlug === modelSlug;
}

/**
 * Auto-enrichment gate: only index rows the server reports as sheet-less
 * get a background by-id fetch. An enriched:true row already has a sheet
 * in Redis; fetching it again on every reload is pure waste (and reads as
 * a re-scrape loop). The tap-to-open dialog still loads such sheets on
 * demand through the manual enrichment path.
 */
export function shouldAutoEnrich(entry: IndexDeviceEntry): boolean {
  return entry.enriched !== true;
}

/**
 * Whether an enrichment response represents a brand-new indexed sheet
 * (server total grows by one) as opposed to a cache hit or a payload the
 * client already counts. Fresh by-id/model writes return cached:false;
 * cache hits return cached:true. Used to keep the hero indexed count
 * honest between page fetches.
 */
export function countsAsNewIndexedSheet(payload: SpecPayload, alreadyLoaded: boolean): boolean {
  return payload.cached !== true && !alreadyLoaded;
}

export function isSpecPayload(x: unknown): x is SpecPayload {
  if (typeof x !== "object" || x === null || Array.isArray(x)) return false;
  const rec = x as Record<string, unknown>;
  if (typeof rec.matched_device !== "string" || !rec.matched_device.trim()) return false;
  const specs = rec.specifications;
  if (typeof specs !== "object" || specs === null || Array.isArray(specs)) return false;
  const proto = Object.getPrototypeOf(specs);
  if (proto !== Object.prototype && proto !== null) return false;
  return Object.keys(specs).length > 0;
}

// Mirror the API's sanitizeDeviceToken: its 400 verdicts are permanent, so a
// token it would reject (overlong or URL/HTML-shaped) can never match and
// should not spend query retries reporting a connection error.
export function isInvalidSpecQuery(q: string): boolean {
  return q.length > 80 || q.includes("://") || /[<>"'`\\]/.test(q);
}

export function getDisplaySummary(device: SpecPayload): string {
  const v =
    device.specifications?.["Display"]?.["Size"] ??
    device.specifications?.["Display"]?.["Type"] ??
    "";
  if (!v) return "Not listed";
  return v.split(",")[0].trim().slice(0, 30) || "Not listed";
}

export function getBatterySummary(device: SpecPayload): string {
  const v = device.specifications?.["Battery"]?.["Type"] ?? "";
  if (!v) return "Not listed";
  const m = v.match(/(\d[\d\s,]*)\s*mAh/i);
  if (m) return `${m[1].replace(/\s/g, "")} mAh`;
  return v.split(",")[0].trim().slice(0, 24) || "Not listed";
}

export function getChipSummary(device: SpecPayload): string {
  const v =
    device.specifications?.["Platform"]?.["Chipset"] ??
    device.specifications?.["Platform"]?.["CPU"] ??
    "";
  if (!v) return "Not listed";
  return v.split(",")[0].trim().slice(0, 36) || "Not listed";
}

/* Key facts for the datasheet header strip: Display, Chipset and Battery
   summaries, keeping only fields the payload actually provides. */
export function getKeyFacts(device: SpecPayload): { label: string; value: string }[] {
  return [
    { label: "Display", value: getDisplaySummary(device) },
    { label: "Chipset", value: getChipSummary(device) },
    { label: "Battery", value: getBatterySummary(device) },
  ].filter((fact) => fact.value && fact.value !== "Not listed");
}

export const handleImgError = (e: SyntheticEvent<HTMLImageElement>) => {
  const img = e.currentTarget;
  if (img.src !== FALLBACK_IMG) img.src = FALLBACK_IMG;
};

/* ── Compare helpers ──────────────────────────────────────────────────── */
export interface CompareRow {
  section: string;
  key: string;
  values: string[];
  differs: boolean;
}

export function buildCompareRows(
  devices: SpecPayload[]
): { section: string; rows: CompareRow[] }[] {
  const sections = new Map<string, Map<string, string[]>>();
  devices.forEach((d, di) => {
    Object.entries(d.specifications ?? {}).forEach(([section, entries]) => {
      if (!sections.has(section)) sections.set(section, new Map());
      const map = sections.get(section)!;
      Object.entries(entries).forEach(([k, v]) => {
        if (!map.has(k)) map.set(k, devices.map(() => "Not listed"));
        map.get(k)![di] = v?.trim() ? v : "Not listed";
      });
    });
  });
  return [...sections.entries()].map(([section, map]) => ({
    section,
    rows: [...map.entries()].map(([key, values]) => ({
      section,
      key,
      values,
      differs: new Set(values.map((v) => v.trim().toLowerCase())).size > 1,
    })),
  }));
}
