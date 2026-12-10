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

export interface CatalogResponse {
  totalInRedis: number;
  count: number;
  total?: number;
  offset?: number;
  limit?: number;
  query: string;
  autoEnriched: boolean;
  devices: SpecPayload[];
}

export interface SpecsQueryParams {
  q: string;
  brand: string;
  offset: number;
  limit: number;
}

export function buildSpecApiUrl(params: SpecsQueryParams): string {
  const { q, brand, offset, limit } = params;
  let url = `/api/spec?json=1&q=${encodeURIComponent(q)}&offset=${offset}&limit=${limit}`;
  if (brand && brand !== "All") {
    url += `&brand=${encodeURIComponent(brand)}`;
  }
  return url;
}

export const FALLBACK_IMG = "https://fdn2.gsmarena.com/vv/bigpic/smartphone.jpg";
export const MAX_COMPARE = 3;
export const PAGE_SIZE = 30;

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
