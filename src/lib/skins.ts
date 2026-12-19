/**
 * Site skins — the same look bundles the Toolz Android app ships.
 *
 * A skin carries a primary + secondary colour, a light/dark preference and an
 * app-icon preset (see `IconCatalog` in the app repo). `/api/skins` publishes
 * them as ARGB longs, so this module normalises the wire format and turns a
 * skin into the CSS custom properties the site already uses (`--md-*`).
 *
 * Nothing here talks to the network; `useSkins` owns that.
 */

import type { SkinItem } from "@/lib/skin-schema";

export type SkinThemeMode = "SYSTEM" | "LIGHT" | "DARK";
export type ThemeModeChoice = "SYSTEM" | "LIGHT" | "DARK";
export type ResolvedMode = "LIGHT" | "DARK";
export type IconShape = "OCTAGON" | "CIRCLE";
export type SkinSource = "site" | "included" | "preset" | "community";

export interface SkinIconPalette {
  rim: string;
  bodyStart: string;
  bodyEnd: string | null;
  disc: string;
}

export interface SiteSkin {
  id: string;
  name: string;
  author: string | null;
  description: string | null;
  themeMode: SkinThemeMode;
  primary: string | null;
  secondary: string | null;
  /** Mode-tuned accents from the app icon preset. When set, these win over
   * `primary`/`secondary` in the matching mode (see `buildThemeVars`). */
  primaryLight?: string | null;
  primaryDark?: string | null;
  secondaryLight?: string | null;
  secondaryDark?: string | null;
  /** Catalog group of the icon preset (Vivid, Dark, Light, Mono, Legacy...). */
  presetTag?: string | null;
  gradient: boolean;
  iconPresetId: string;
  fontId?: string;
  iconGradient: boolean;
  shape: IconShape;
  icon: SkinIconPalette;
  featured: boolean;
  source: SkinSource;
}

export const SITE_DEFAULT_SKIN_ID = "site-default";
export const STORAGE_KEY = "toolz-site-skin";
export const MODE_STORAGE_KEY = "toolz-site-skin-mode";
export const THEME_MODE_PREF_KEY = "toolz-theme-mode-pref";
export const THEME_COLOR_STORAGE_KEY = "toolz-site-skin-theme-color";
export const FONT_STORAGE_KEY = "toolz-site-skin-font";
export const FONT_STACK_STORAGE_KEY = "toolz-site-skin-font-stack";

const DEFAULT_FONT_STACK = "'Roboto Flex Variable', 'Roboto Flex', system-ui, sans-serif";

export const FONT_STACKS: Record<string, string> = {
  system: DEFAULT_FONT_STACK,
  "roboto-flex": DEFAULT_FONT_STACK,
  "bricolage-grotesque": "'Bricolage Grotesque', system-ui, sans-serif",
  "plus-jakarta-sans": "'Plus Jakarta Sans', system-ui, sans-serif",
  "dm-sans": "'DM Sans', system-ui, sans-serif",
  outfit: "'Outfit', system-ui, sans-serif",
  "atkinson-hyperlegible": "'Atkinson Hyperlegible Next', system-ui, sans-serif",
  fraunces: "'Fraunces', Georgia, serif",
  figtree: "'Figtree', system-ui, sans-serif",
  urbanist: "'Urbanist', system-ui, sans-serif",
  sora: "'Sora', system-ui, sans-serif",
  manrope: "'Manrope', system-ui, sans-serif",
  "space-grotesk": "'Space Grotesk', system-ui, sans-serif",
  inter: "'Inter', system-ui, sans-serif",
  nunito: "'Nunito', system-ui, sans-serif",
  quicksand: "'Quicksand', system-ui, sans-serif",
  comfortaa: "'Comfortaa', system-ui, sans-serif",
  rubik: "'Rubik', system-ui, sans-serif",
  fredoka: "'Fredoka', system-ui, sans-serif",
  lexend: "'Lexend', system-ui, sans-serif",
  "work-sans": "'Work Sans', system-ui, sans-serif",
  "noto-sans": "'Noto Sans', system-ui, sans-serif",
  newsreader: "'Newsreader', Georgia, serif",
  lora: "'Lora', Georgia, serif",
  "jetbrains-mono": "'JetBrains Mono', ui-monospace, monospace",
  "ibm-plex-mono": "'IBM Plex Mono', ui-monospace, monospace",
  syne: "'Syne', system-ui, sans-serif",
  "instrument-serif": "'Instrument Serif', Georgia, serif",
  silkscreen: "'Silkscreen', ui-monospace, monospace",
  unbounded: "'Unbounded', system-ui, sans-serif",
  "playfair-display": "'Playfair Display', Georgia, serif",
  caveat: "'Caveat', cursive, sans-serif",
  "chakra-petch": "'Chakra Petch', system-ui, sans-serif",
  "albert-sans": "'Albert Sans', system-ui, sans-serif",
  righteous: "'Righteous', system-ui, sans-serif",
};

export const FONT_NAMES: Record<string, string> = {
  system: "System Default",
  "roboto-flex": "Roboto Flex",
  "bricolage-grotesque": "Bricolage Grotesque",
  "plus-jakarta-sans": "Plus Jakarta Sans",
  "dm-sans": "DM Sans",
  outfit: "Outfit",
  "atkinson-hyperlegible": "Atkinson Hyperlegible",
  fraunces: "Fraunces",
  figtree: "Figtree",
  urbanist: "Urbanist",
  sora: "Sora",
  manrope: "Manrope",
  "space-grotesk": "Space Grotesk",
  inter: "Inter",
  nunito: "Nunito",
  quicksand: "Quicksand",
  comfortaa: "Comfortaa",
  rubik: "Rubik",
  fredoka: "Fredoka",
  lexend: "Lexend",
  "work-sans": "Work Sans",
  "noto-sans": "Noto Sans",
  newsreader: "Newsreader",
  lora: "Lora",
  "jetbrains-mono": "JetBrains Mono",
  "ibm-plex-mono": "IBM Plex Mono",
  syne: "Syne",
  "instrument-serif": "Instrument Serif",
  silkscreen: "Silkscreen",
  unbounded: "Unbounded",
  "playfair-display": "Playfair Display",
  caveat: "Caveat",
  "chakra-petch": "Chakra Petch",
  "albert-sans": "Albert Sans",
  righteous: "Righteous",
};

export function normalizeFontId(value: unknown): string {
  const s = String(value ?? "").trim().toLowerCase();
  if (!s || s === "system") return "system";
  return Object.prototype.hasOwnProperty.call(FONT_STACKS, s) ? s : "system";
}

let fontsCssLoaded = false;
/** Lazily attaches the self-hosted `/fonts/fonts.css` stylesheet (stays within `font-src 'self'`). */
function ensureSelfHostedFonts(): void {
  if (fontsCssLoaded || typeof document === "undefined") return;
  fontsCssLoaded = true;
  if (document.querySelector('link[data-toolz-fonts="true"]')) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = "/fonts/fonts.css";
  link.setAttribute("data-toolz-fonts", "true");
  document.head.appendChild(link);
}

const DEFAULT_PRIMARY = "#8B55C9";
const DEFAULT_SECONDARY = "#C9A5EE";

/* ───────────────────────── Icon presets ─────────────────────────
 * Straight from IconCatalog.BUILT_IN (app/src/main/.../data/skin/AppSkin.kt).
 * Values are the flat reference colours; runtime overrides (iconBg/iconFg/
 * iconStroke) are applied in `normaliseSkin`.
 */
const ICON_PRESETS: Record<string, SkinIconPalette> = {
  "liquid-glass": { rim: "#DFBCFF", bodyStart: "#8534CE", bodyEnd: "#120A22", disc: "#FFFFFF" },
  "grape-haze": { rim: "#DFBCFF", bodyStart: "#8534CE", bodyEnd: "#D5B9EE", disc: "#FFFFFF" },
  "grape-deep": { rim: "#9D8AAE", bodyStart: "#370068", bodyEnd: "#130024", disc: "#BEBEBE" },
  lagoon: { rim: "#4CB3AE", bodyStart: "#00393F", bodyEnd: "#002925", disc: "#74DFD5" },
  "mono-grey": { rim: "#BEBEBE", bodyStart: "#444444", bodyEnd: "#232323", disc: "#FFFFFF" },
  midnight: { rim: "#4A4A4A", bodyStart: "#000000", bodyEnd: "#3A3A42", disc: "#FFFFFF" },
  "legacy-citrus": { rim: "#FFDCC6", bodyStart: "#CC5A17", bodyEnd: "#7A3408", disc: "#FFFFFF" },
  "legacy-ocean": { rim: "#B7F1EA", bodyStart: "#0C7E78", bodyEnd: "#06403D", disc: "#FFFFFF" },
  "legacy-night": { rim: "#FFB785", bodyStart: "#100D0B", bodyEnd: "#3A2415", disc: "#FFB785" },
  "paper-light": { rim: "#CC5A17", bodyStart: "#FCF9F6", bodyEnd: "#E3D2BE", disc: "#CC5A17" },
  "paper-dark": { rim: "#FBF8FF", bodyStart: "#1B1B1F", bodyEnd: "#000000", disc: "#FBF8FF" },
  "citrus-pop": { rim: "#FFDCC6", bodyStart: "#FF6D00", bodyEnd: "#CC5A17", disc: "#FFFFFF" },
  "ocean-pop": { rim: "#00201D", bodyStart: "#00BFA5", bodyEnd: "#0C7E78", disc: "#00201D" },
  royal: { rim: "#D8E7FF", bodyStart: "#2968C8", bodyEnd: "#001B3F", disc: "#FFFFFF" },
  rose: { rim: "#FFD9E2", bodyStart: "#C81E5B", bodyEnd: "#7A0F36", disc: "#FFFFFF" },
  mint: { rim: "#B7F1EA", bodyStart: "#0F5132", bodyEnd: "#07271A", disc: "#B7F1EA" },
  sand: { rim: "#5C4A32", bodyStart: "#E8DCC8", bodyEnd: "#C2AF8E", disc: "#5C4A32" },
  slate: { rim: "#9AA3B2", bodyStart: "#2B2F36", bodyEnd: "#121419", disc: "#EDF0F4" },
  snow: { rim: "#1B1B1F", bodyStart: "#FFFFFF", bodyEnd: "#D7DCE4", disc: "#1B1B1F" },
  carbon: { rim: "#3A3A42", bodyStart: "#101014", bodyEnd: "#33333E", disc: "#EDEDF2" },
  cobalt: { rim: "#7F9CFF", bodyStart: "#1A2340", bodyEnd: "#0B1030", disc: "#FFFFFF" },
  sunset: { rim: "#7A1E3C", bodyStart: "#FF8A3D", bodyEnd: "#C81E5B", disc: "#FFFFFF" },
  forest: { rim: "#95D5B2", bodyStart: "#1B4332", bodyEnd: "#0A1F16", disc: "#D8F3DC" },
  lavender: { rim: "#7B2FBE", bodyStart: "#E6DEF7", bodyEnd: "#BFA8E6", disc: "#7B2FBE" },
  peach: { rim: "#CC5A17", bodyStart: "#FFDCC6", bodyEnd: "#F0A878", disc: "#CC5A17" },
  crimson: { rim: "#FFD9DE", bodyStart: "#B42346", bodyEnd: "#5F1023", disc: "#FFFFFF" },
  ember: { rim: "#FFE3C2", bodyStart: "#E8590C", bodyEnd: "#7A2E0E", disc: "#FFFFFF" },
  arctic: { rim: "#0B3B4F", bodyStart: "#E8F4F8", bodyEnd: "#A9CBD9", disc: "#0B3B4F" },
  dusk: { rim: "#A78BFA", bodyStart: "#2E1A5E", bodyEnd: "#100826", disc: "#EDE9FE" },
  moss: { rim: "#A8D5BA", bodyStart: "#1E4D3B", bodyEnd: "#0A241C", disc: "#C7F0D8" },
  amber: { rim: "#7A4A00", bodyStart: "#FFB703", bodyEnd: "#FB8500", disc: "#402E00" },
  bubblegum: { rim: "#FFE3EE", bodyStart: "#F06292", bodyEnd: "#AD1457", disc: "#FFFFFF" },
  tangerine: { rim: "#5D3A00", bodyStart: "#FFA726", bodyEnd: "#FB8C00", disc: "#402600" },
  lime: { rim: "#2E4400", bodyStart: "#9BC53D", bodyEnd: "#4C6A00", disc: "#FFFFFF" },
  "teal-pop": { rim: "#00332E", bodyStart: "#2DD4BF", bodyEnd: "#0F766E", disc: "#00332E" },
  sky: { rim: "#0C4A6E", bodyStart: "#E0F2FE", bodyEnd: "#7DD3FC", disc: "#0C4A6E" },
  "indigo-pop": { rim: "#E0E7FF", bodyStart: "#6366F1", bodyEnd: "#3730A3", disc: "#FFFFFF" },
  "violet-haze": { rim: "#4C1D95", bodyStart: "#F3E8FF", bodyEnd: "#C4B5FD", disc: "#4C1D95" },
  mocha: { rim: "#D7CCC8", bodyStart: "#4E342E", bodyEnd: "#211512", disc: "#EFDCD2" },
  olive: { rim: "#A8BD6E", bodyStart: "#556B2F", bodyEnd: "#2A3500", disc: "#F1F5D6" },
  "rose-gold": { rim: "#7A4A2E", bodyStart: "#F7D8C4", bodyEnd: "#E8A87C", disc: "#7A4A2E" },
  storm: { rim: "#616161", bodyStart: "#757575", bodyEnd: "#212121", disc: "#FFFFFF" },
  "crimson-deep": { rim: "#FF8A80", bodyStart: "#7F1D1D", bodyEnd: "#2A0808", disc: "#FFD9DE" },
  "system-auto": { rim: "#DFBCFF", bodyStart: "#8534CE", bodyEnd: "#D5B9EE", disc: "#FFFFFF" },
  "dynamic-glow": { rim: "#D8E2FF", bodyStart: "#2962FF", bodyEnd: "#1B3FA8", disc: "#FFFFFF" },
};

const FALLBACK_ICON = ICON_PRESETS["grape-haze"];

/** Structural slice of a manifest icon preset (see `app-manifest.schema`). */
export interface ManifestIconPresetLike {
  id?: string;
  name?: string;
  tag?: string;
  rim?: string;
  bodyStart?: string;
  bodyEnd?: string | null;
  disc?: string;
  themePrimaryLight?: string;
  themeSecondaryLight?: string;
  themePrimaryDark?: string;
  themeSecondaryDark?: string;
}

interface PresetEntry extends SkinIconPalette {
  id: string;
  name: string;
  tag: string | null;
  themePrimaryLight: string | null;
  themeSecondaryLight: string | null;
  themePrimaryDark: string | null;
  themeSecondaryDark: string | null;
}

/**
 * Live preset lookup. Seeded from the flat colours above so this module stays
 * usable on its own (tests, probes), then upgraded in place with the full
 * manifest presets (tuned theme colours + tags) by `useSkins` via
 * `registerIconPresets`. A Map keeps ids like "__proto__" inert.
 */
const PRESET_MAP = new Map<string, PresetEntry>();
for (const [id, palette] of Object.entries(ICON_PRESETS)) {
  PRESET_MAP.set(id, {
    ...palette,
    id,
    name: id,
    tag: null,
    themePrimaryLight: null,
    themeSecondaryLight: null,
    themePrimaryDark: null,
    themeSecondaryDark: null,
  });
}

export function registerIconPresets(presets: readonly ManifestIconPresetLike[]): void {
  for (const preset of presets ?? []) {
    if (!preset) continue;
    const id = String(preset.id ?? "").trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]*$/.test(id) || id.length > 64) continue;
    const bodyStart = toHex(preset.bodyStart);
    if (!bodyStart) continue;
    PRESET_MAP.set(id, {
      id,
      name: String(preset.name ?? id).trim().slice(0, 32) || id,
      tag: preset.tag ? String(preset.tag).trim().slice(0, 32) || null : null,
      rim: toHex(preset.rim) ?? bodyStart,
      bodyStart,
      bodyEnd: toHex(preset.bodyEnd),
      disc: toHex(preset.disc) ?? "#FFFFFF",
      themePrimaryLight: toHex(preset.themePrimaryLight),
      themeSecondaryLight: toHex(preset.themeSecondaryLight),
      themePrimaryDark: toHex(preset.themePrimaryDark),
      themeSecondaryDark: toHex(preset.themeSecondaryDark),
    });
  }
}

function presetFor(id: unknown): PresetEntry | undefined {
  const key = String(id ?? "");
  return PRESET_MAP.get(key) ?? PRESET_MAP.get(key.toLowerCase());
}

/* ───────────────────────── Colour maths ───────────────────────── */

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

interface Rgb {
  r: number;
  g: number;
  b: number;
}

function hexToRgb(hex: string): Rgb {
  let raw = hex.trim().replace("#", "");
  if (raw.length === 3) raw = raw.split("").map((c) => c + c).join("");
  const n = parseInt(raw.slice(0, 6), 16);
  if (!Number.isFinite(n)) return { r: 0, g: 0, b: 0 };
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

interface Hsl {
  h: number;
  s: number;
  l: number;
}

function rgbToHsl({ r, g, b }: Rgb): Hsl {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
    }
    h /= 6;
  }
  return { h: h * 360, s: s * 100, l: l * 100 };
}

function triplet(h: number, s: number, l: number): string {
  return `${Math.round(((h % 360) + 360) % 360)} ${Math.round(clamp(s, 0, 100))}% ${Math.round(clamp(l, 0, 100))}%`;
}

export function hexToHslTriplet(hex: string): string {
  const hsl = rgbToHsl(hexToRgb(hex));
  return triplet(hsl.h, hsl.s, hsl.l);
}

/** ARGB long (Android) or a CSS hex string → `#rrggbb`. */
export function toHex(value: unknown): string | null {
  if (value === null || value === undefined || value === -1 || value === 0 || value === "-1" || value === "0") {
    return null;
  }
  if (typeof value === "string") {
    const s = value.trim();
    if (s === "-1" || s === "0") return null;
    if (/^#[0-9a-f]{3}$/i.test(s) || /^#[0-9a-f]{6}$/i.test(s)) return s;
    if (/^[0-9a-f]{6,8}$/i.test(s)) value = parseInt(s.slice(-6), 16);
    else if (/^-?\d+$/.test(s)) {
      const num = Number(s);
      if (num === -1 || num === 0) return null;
      value = num;
    } else return null;
  }
  if (typeof value !== "number" || !Number.isFinite(value) || value === -1 || value === 0) return null;
  const n = Math.floor(value) >>> 0;
  return `#${(n & 0xffffff).toString(16).padStart(6, "0")}`;
}

function hslToRgb(h: number, s: number, l: number): Rgb {
  const hn = (((h % 360) + 360) % 360) / 360;
  const sn = clamp(s, 0, 100) / 100;
  const ln = clamp(l, 0, 100) / 100;
  if (sn === 0) {
    const v = Math.round(ln * 255);
    return { r: v, g: v, b: v };
  }
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  const hueChannel = (t: number) => {
    let tn = t;
    if (tn < 0) tn += 1;
    if (tn > 1) tn -= 1;
    if (tn < 1 / 6) return p + (q - p) * 6 * tn;
    if (tn < 1 / 2) return q;
    if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
    return p;
  };
  return {
    r: Math.round(hueChannel(hn + 1 / 3) * 255),
    g: Math.round(hueChannel(hn) * 255),
    b: Math.round(hueChannel(hn - 1 / 3) * 255),
  };
}

/**
 * WCAG relative luminance of a hex colour, an `hsl(...)` string, or a bare
 * HSL triplet (`270 68% 79%`). Accepting HSL matters: callers in
 * `buildThemeVars` pass `hsl(...)` values, and feeding those to the hex
 * parser silently read as black, so every on-colour came out white.
 */
function luminance(colour: string): number {
  const trimmed = colour.trim();
  const hslInner = trimmed.startsWith("#")
    ? null
    : trimmed.replace(/^hsl\(/i, "").replace(/\)$/, "");
  let rgb: Rgb;
  if (hslInner !== null) {
    const parts = hslInner.trim().split(/[\s,]+/).map((part) => parseFloat(part));
    rgb = parts.length === 3 && parts.every((n) => Number.isFinite(n))
      ? hslToRgb(parts[0], parts[1], parts[2])
      : { r: 0, g: 0, b: 0 };
  } else {
    rgb = hexToRgb(trimmed);
  }
  const channel = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
}

/** WCAG contrast ratio between two colours in any form `luminance` accepts. */
function contrastRatio(a: string, b: string): number {
  const x = luminance(a);
  const y = luminance(b);
  const hi = Math.max(x, y);
  const lo = Math.min(x, y);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Readable on-colour for text/icons drawn over `hex`: whichever of white or
 * the dark ink contrasts more. A fixed luminance threshold fails mid-tone
 * colours (teal, orange, lavender), where white can be near 2:1 while the
 * dark ink is above 6:1.
 */
export function readableOn(hex: string, isMono = false): string {
  const dark = isMono ? "#101014" : "#160B24";
  return contrastRatio(hex, "#FFFFFF") >= contrastRatio(hex, dark) ? "#FFFFFF" : dark;
}

/* ───────────────────────── Normalisation ───────────────────────── */

interface RawSkin {
  id?: unknown;
  name?: unknown;
  author?: unknown;
  description?: unknown;
  themeMode?: unknown;
  dynamicColor?: unknown;
  primary?: unknown;
  secondary?: unknown;
  gradient?: unknown;
  iconPresetId?: unknown;
  iconAdaptTheme?: unknown;
  iconGradient?: unknown;
  iconShape?: unknown;
  iconBg?: unknown;
  iconFg?: unknown;
  iconStroke?: unknown;
  fontId?: unknown;
  featured?: unknown;
}

function asThemeMode(value: unknown): SkinThemeMode {
  const v = String(value ?? "SYSTEM").trim().toUpperCase();
  return v === "LIGHT" || v === "DARK" ? v : "SYSTEM";
}

function asShape(value: unknown): IconShape {
  const v = String(value ?? "OCTAGON").trim().toUpperCase();
  return v === "CIRCLE" || v === "PILL" ? "CIRCLE" : "OCTAGON";
}

/**
 * Icon palette for skins that don't ship one of the named presets (custom
 * uploads, or a preset added to the app after this site shipped). Without
 * this every unknown skin fell back to Grape Haze, so the navbar icon looked
 * identical no matter what the user picked.
 */
function deriveIcon(primary: string | null, secondary: string | null): SkinIconPalette {
  const body = primary ?? DEFAULT_PRIMARY;
  const accent = secondary ?? DEFAULT_SECONDARY;
  return {
    rim: accent,
    bodyStart: body,
    bodyEnd: accent,
    disc: readableOn(body),
  };
}

function iconFor(raw: RawSkin): SkinIconPalette {
  const bg = toHex(raw.iconBg);
  const fg = toHex(raw.iconFg);
  const stroke = toHex(raw.iconStroke);
  // Map lookup only: "__proto__"/"constructor" ids stay inert.
  const preset = presetFor(raw.iconPresetId);
  const base = preset ?? deriveIcon(toHex(raw.primary), toHex(raw.secondary));
  const bodyStart = bg ?? base.bodyStart;
  let disc = fg ?? base.disc;
  if (!fg && bg) {
    // The disc is painted under the body-coloured carve, so it must contrast
    // with the (possibly overridden) body. iconBg equal to the preset disc
    // would make the carve invisible.
    if (!preset || contrastRatio(bodyStart, base.disc) < 2) {
      disc = readableOn(bodyStart);
    }
  }
  return {
    rim: stroke ?? base.rim,
    bodyStart,
    bodyEnd: base.bodyEnd,
    disc,
  };
}

export function normaliseSkin(raw: RawSkin | SkinItem | null | undefined, source: SkinSource): SiteSkin | null {
  if (!raw) return null;
  const id = String(raw.id ?? "").trim();
  const name = String(raw.name ?? "").trim();
  if (!id || name.length < 3) return null;
  const primary = toHex(raw.primary);
  const secondary = toHex(raw.secondary);
  const preset = presetFor(raw.iconPresetId);
  // App parity (MainActivity): when a skin picks no explicit accent, the
  // icon preset's tuned light/dark theme fills in, unless the skin opted out
  // with iconAdaptTheme=false. Explicit colours always win. The Android app
  // uses the wallpaper palette instead when dynamicColor is on; the web has
  // no wallpaper source, so the tuned preset pair is the deterministic
  // stand-in that keeps each skin visually distinct here.
  const fillTuned = raw.iconAdaptTheme !== false && preset !== undefined;
  const author = raw.author != null ? String(raw.author).trim().slice(0, 32) : "";
  const description = raw.description != null ? String(raw.description).trim().slice(0, 200) : "";
  return {
    id: id.slice(0, 64),
    name: name.slice(0, 32),
    author: author || null,
    description: description || null,
    themeMode: asThemeMode(raw.themeMode),
    primary,
    secondary,
    primaryLight: primary === null && fillTuned ? preset?.themePrimaryLight ?? null : null,
    primaryDark: primary === null && fillTuned ? preset?.themePrimaryDark ?? null : null,
    secondaryLight: secondary === null && fillTuned ? preset?.themeSecondaryLight ?? null : null,
    secondaryDark: secondary === null && fillTuned ? preset?.themeSecondaryDark ?? null : null,
    presetTag: preset?.tag ?? null,
    gradient: raw.gradient !== false,
    iconPresetId: String(raw.iconPresetId ?? "grape-haze"),
    fontId: normalizeFontId(raw.fontId),
    iconGradient: raw.iconGradient !== false,
    shape: asShape(raw.iconShape),
    icon: iconFor(raw),
    featured: raw.featured === true,
    source,
  };
}

/* ───────────────────────── Built-in & official skins ─────────────────────────
 * The site default (logo palette, no overrides) is the website counterpart of
 * the app's `legacy-default` skin (same Grape Haze icon, null accents), so the
 * manifest mapping below skips `legacy-default` instead of showing two
 * near-identical "Toolz Default" tiles. Every other manifest skin is mapped
 * faithfully by `buildOfficialSkins`. `legacy-sunset` is a website-only look
 * kept so selections stored before the manifest mapping existed keep
 * resolving; the same colours remain available as the `preset-sunset` skin.
 */
export const SITE_DEFAULT_SKIN: SiteSkin = {
  id: SITE_DEFAULT_SKIN_ID,
  name: "Toolz Default",
  author: "Toolz",
  description: "The site palette sampled from the logo: violet, lavender and near-black plum.",
  themeMode: "DARK",
  primary: null,
  secondary: null,
  gradient: true,
  iconPresetId: "grape-haze",
  iconGradient: true,
  shape: "OCTAGON",
  icon: { ...FALLBACK_ICON },
  featured: true,
  source: "site",
};

export const LEGACY_SUNSET_SKIN: SiteSkin = {
  id: "legacy-sunset",
  name: "Sunset Pop",
  author: "Toolz",
  description: "Warm orange into pink, with the sunset icon.",
  themeMode: "DARK",
  primary: "#FF8A3D",
  secondary: "#C81E5B",
  gradient: true,
  iconPresetId: "sunset",
  iconGradient: true,
  shape: "OCTAGON",
  icon: { ...ICON_PRESETS.sunset },
  featured: false,
  source: "included",
};

/** Fallback base when no manifest data is supplied (tests, probes). */
export const builtInSkins: SiteSkin[] = [SITE_DEFAULT_SKIN, LEGACY_SUNSET_SKIN];

export const DEFAULT_SKIN = SITE_DEFAULT_SKIN;

/* ───────────────────── Official skins from app manifest data ─────────────────────
 * Pure factories: `useSkins` feeds them `appManifest.skins` / `iconPresets`
 * (validated by `tools-catalog`), so the site cannot drift from the app's
 * catalog again. Tuned-pair fallbacks mirror `IconSpec` defaults in the app.
 */

/** Structural slice of a manifest skin (see `app-manifest.schema`). */
export interface ManifestSkinLike {
  id?: string;
  name?: string;
  author?: string | null;
  description?: string | null;
  themeMode?: string;
  dynamicColor?: boolean;
  primary?: string | null;
  secondary?: string | null;
  gradient?: boolean;
  iconPresetId?: string;
  fontId?: string | null;
  featured?: boolean;
}

const FEATURED_PRESET_IDS = new Set(["liquid-glass", "grape-haze"]);

function paletteFromPreset(preset: ManifestIconPresetLike): SkinIconPalette | null {
  const bodyStart = toHex(preset.bodyStart);
  if (!bodyStart) return null;
  return {
    rim: toHex(preset.rim) ?? bodyStart,
    bodyStart,
    bodyEnd: toHex(preset.bodyEnd),
    disc: toHex(preset.disc) ?? "#FFFFFF",
  };
}

/** One official skin per app icon preset, with its tuned light/dark accents. */
export function presetSkin(preset: ManifestIconPresetLike): SiteSkin | null {
  const id = String(preset?.id ?? "").trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id) || id.length > 64) return null;
  const palette = paletteFromPreset(preset);
  if (!palette) return null;
  const { bodyStart, bodyEnd } = palette;
  const primaryLight = toHex(preset.themePrimaryLight) ?? bodyStart;
  const primaryDark = toHex(preset.themePrimaryDark) ?? bodyEnd ?? bodyStart;
  const secondaryLight = toHex(preset.themeSecondaryLight) ?? bodyEnd ?? bodyStart;
  const secondaryDark = toHex(preset.themeSecondaryDark) ?? bodyEnd ?? bodyStart;
  return {
    id: `preset-${id}`,
    name: String(preset.name ?? "").trim().slice(0, 32) || id,
    author: "Toolz",
    description: null,
    themeMode: "SYSTEM",
    primary: primaryLight,
    secondary: secondaryLight,
    primaryLight,
    primaryDark,
    secondaryLight,
    secondaryDark,
    presetTag: preset.tag ? String(preset.tag).trim().slice(0, 32) || null : null,
    gradient: true,
    iconPresetId: id,
    iconGradient: true,
    shape: "OCTAGON",
    icon: palette,
    featured: FEATURED_PRESET_IDS.has(id),
    source: "preset",
  };
}

/**
 * Map one manifest skin (`LegacySkins.ALL` in the app) faithfully. Explicit
 * accents stay single-pair; a null accent fills from the icon preset's tuned
 * pair, matching the app's `themePrimary(isDark)` resolution.
 */
export function manifestSkinToSiteSkin(
  skin: ManifestSkinLike,
  preset: ManifestIconPresetLike | null | undefined
): SiteSkin | null {
  const id = String(skin?.id ?? "").trim();
  const name = String(skin?.name ?? "").trim();
  if (!id || !name) return null;
  const primary = toHex(skin.primary);
  const secondary = toHex(skin.secondary);
  const palette = preset ? paletteFromPreset(preset) : null;
  const author = skin.author != null ? String(skin.author).trim().slice(0, 32) : "";
  const description = skin.description != null ? String(skin.description).trim().slice(0, 200) : "";
  return {
    id: id.slice(0, 64),
    name: name.slice(0, 32),
    author: author || "Toolz",
    description: description || null,
    themeMode: asThemeMode(skin.themeMode),
    primary,
    secondary,
    primaryLight:
      primary === null
        ? toHex(preset?.themePrimaryLight) ?? palette?.bodyStart ?? null
        : null,
    primaryDark:
      primary === null
        ? toHex(preset?.themePrimaryDark) ?? palette?.bodyEnd ?? palette?.bodyStart ?? null
        : null,
    secondaryLight:
      secondary === null
        ? toHex(preset?.themeSecondaryLight) ?? palette?.bodyEnd ?? palette?.bodyStart ?? null
        : null,
    secondaryDark:
      secondary === null
        ? toHex(preset?.themeSecondaryDark) ?? palette?.bodyEnd ?? palette?.bodyStart ?? null
        : null,
    presetTag: preset?.tag ? String(preset.tag).trim().slice(0, 32) || null : null,
    gradient: skin.gradient !== false,
    iconPresetId: String(skin.iconPresetId ?? "grape-haze"),
    fontId: normalizeFontId(skin.fontId),
    iconGradient: true,
    shape: "OCTAGON",
    icon: palette ?? deriveIcon(primary, secondary),
    featured: skin.featured === true,
    source: "included",
  };
}

/**
 * Featured row (site default first, then the manifest app skins) plus one
 * official skin per icon preset. Duplicate ids keep the first occurrence.
 */
export function buildOfficialSkins(
  manifestSkins: readonly ManifestSkinLike[],
  manifestPresets: readonly ManifestIconPresetLike[]
): { featured: SiteSkin[]; presets: SiteSkin[] } {
  const presetById = new Map<string, ManifestIconPresetLike>();
  for (const preset of manifestPresets ?? []) {
    const key = String(preset?.id ?? "").trim().toLowerCase();
    if (key) presetById.set(key, preset);
  }
  const dedupe = (list: SiteSkin[]): SiteSkin[] => {
    const seen = new Set<string>();
    return list.filter((skin) => {
      if (seen.has(skin.id)) return false;
      seen.add(skin.id);
      return true;
    });
  };

  const sunsetPreset = presetById.get("sunset");
  const sunsetPalette = sunsetPreset ? paletteFromPreset(sunsetPreset) : null;
  const legacySunset: SiteSkin = sunsetPalette
    ? { ...LEGACY_SUNSET_SKIN, icon: { ...sunsetPalette } }
    : LEGACY_SUNSET_SKIN;

  const mapped = (manifestSkins ?? [])
    .filter((skin) => String(skin?.id ?? "").trim().toLowerCase() !== "legacy-default")
    .map((skin) =>
      manifestSkinToSiteSkin(
        skin,
        presetById.get(String(skin.iconPresetId ?? "").trim().toLowerCase()) ?? null
      )
    )
    .filter((skin): skin is SiteSkin => skin !== null);

  const presets = (manifestPresets ?? [])
    .map(presetSkin)
    .filter((skin): skin is SiteSkin => skin !== null);

  return {
    featured: dedupe([SITE_DEFAULT_SKIN, ...mapped, legacySunset]),
    presets: dedupe(presets),
  };
}


/* ───────────────────────── Theme tokens ───────────────────────── */

/**
 * Build a full M3 token set (same names as `index.css`) from a skin.
 * Values are bare HSL triplets — the stylesheet wraps them in `hsl()`.
 */
export function buildThemeVars(skin: SiteSkin, mode: ResolvedMode): Record<string, string> {
  const dark = mode === "DARK";
  // Mode-tuned accents win when present; the single pair is the fallback, so
  // skins authored before tuned pairs existed render exactly as before.
  const primaryHex =
    toHex(dark ? skin.primaryDark : skin.primaryLight) ??
    toHex(skin.primary) ??
    DEFAULT_PRIMARY;
  const secondaryHex =
    toHex(dark ? skin.secondaryDark : skin.secondaryLight) ??
    toHex(skin.secondary) ??
    DEFAULT_SECONDARY;
  const p = rgbToHsl(hexToRgb(primaryHex));
  const s = rgbToHsl(hexToRgb(secondaryHex));

  const pSat = p.s;
  const sSat = s.s;
  const tHue = (s.h + 28) % 360;
  const tSat = clamp(sSat, 18, 68);

  // Keep the source colour when it can carry a button in this mode; otherwise
  // pull it toward M3's tone-40 (light) / tone-80 (dark) range.
  const mainHsl = (c: Hsl, minDark = 52, maxLight = 55): Hsl => {
    if (dark) return c.l >= minDark ? c : { ...c, l: minDark + 6 };
    return c.l <= maxLight ? c : { ...c, l: 42 };
  };

  const isMonochrome = pSat < 18;

  const surfaceHue = isMonochrome ? 240 : p.h;
  const surfaceSat = isMonochrome ? 4 : clamp(pSat * 0.45, 3, 34);
  const surface = dark
    ? triplet(surfaceHue, surfaceSat * 0.75, 6)
    : triplet(surfaceHue, surfaceSat * 0.18, 98);
  const container = dark
    ? triplet(surfaceHue, surfaceSat * 0.6, 12)
    : triplet(surfaceHue, surfaceSat * 0.34, 94);

  // A filled colour is only usable with an on-colour that passes AA against
  // it, and primary/secondary/tertiary are also drawn as small text on the
  // surface container. Step lightness until BOTH pairs clear 4.6:1 (AA 4.5
  // plus a rounding margin): away from the container when the text pair
  // fails, away from the on-colour when the filled pair fails. Mid-luminance
  // colours (near-white, yellow, teal) cannot pass with a fixed choice.
  const fitPair = (c: Hsl): { bg: string; on: string } => {
    let l = Math.round(clamp(c.l, 0, 100));
    for (let guard = 0; guard < 240; guard++) {
      const bg = triplet(c.h, c.s, l);
      const onHex = readableOn(bg, isMonochrome);
      const onOk = contrastRatio(bg, onHex) >= 4.6;
      const textOk = contrastRatio(bg, container) >= 4.6;
      if (onOk && textOk) break;
      const next = !textOk
        ? luminance(bg) >= luminance(container)
          ? l + 1
          : l - 1
        : onHex === "#FFFFFF"
          ? l - 1
          : l + 1;
      if (next < 0 || next > 100 || next === l) break;
      l = next;
    }
    const bg = triplet(c.h, c.s, l);
    return { bg, on: hexToHslTriplet(readableOn(bg, isMonochrome)) };
  };

  const primaryPair = fitPair(mainHsl(p));
  const primary = primaryPair.bg;
  const onPrimary = primaryPair.on;
  const secondaryPair = fitPair(mainHsl(s, 50, 52));
  const secondary = secondaryPair.bg;
  const onSecondary = secondaryPair.on;
  const tertiaryPair = fitPair({ h: tHue, s: tSat, l: dark ? 80 : 40 });
  const tertiary = tertiaryPair.bg;
  const onTertiary = tertiaryPair.on;

  // Text-safe variant: light tint on dark surfaces, deeper tone on light
  // ones. Stepped until it clears AA against the surface container (the
  // closer surface tone in both modes, so clearing it clears the surface
  // too), keeping high-luminance hues (yellow, lime) legible as link text.
  const ink: Hsl = dark
    ? (isMonochrome
        ? { h: p.h || 240, s: 4, l: 98 }
        : { h: p.h, s: clamp(pSat, 20, 85), l: Math.max(82, Math.min(p.l, 92)) })
    : (isMonochrome
        ? { h: p.h || 240, s: 8, l: 18 }
        : { h: p.h, s: p.s, l: Math.min(p.l, 28) });
  ink.l = Math.round(ink.l);
  for (let guard = 0; guard < 100 && contrastRatio(triplet(ink.h, ink.s, ink.l), container) < 4.6; guard++) {
    if (dark) {
      if (ink.l >= 97) break;
      ink.l += 1;
    } else {
      if (ink.l <= 8) break;
      ink.l -= 1;
    }
  }
  const primaryInk = triplet(ink.h, ink.s, ink.l);

  const primaryContainer = dark
    ? (isMonochrome ? triplet(p.h || 240, 4, 20) : triplet(p.h, clamp(pSat * 0.55, 8, 46), 24))
    : (isMonochrome ? triplet(p.h || 240, 4, 90) : triplet(p.h, clamp(pSat * 0.55, 8, 62), 89));
  const onPrimaryContainer = dark
    ? (isMonochrome ? triplet(p.h || 240, 4, 96) : triplet(p.h, clamp(pSat * 0.8, 16, 82), 92))
    : (isMonochrome ? triplet(p.h || 240, 4, 14) : triplet(p.h, clamp(pSat * 0.8, 16, 82), 17));

  const secondaryContainer = dark
    ? (isMonochrome ? triplet(s.h, clamp(sSat * 0.4, 4, 24), 24) : triplet(s.h, clamp(sSat * 0.55, 6, 44), 26))
    : (isMonochrome ? triplet(s.h, clamp(sSat * 0.4, 4, 28), 90) : triplet(s.h, clamp(sSat * 0.55, 6, 58), 90));
  const onSecondaryContainer = dark
    ? (isMonochrome ? triplet(s.h, 4, 94) : triplet(s.h, clamp(sSat * 0.75, 12, 76), 92))
    : (isMonochrome ? triplet(s.h, 4, 14) : triplet(s.h, clamp(sSat * 0.75, 12, 76), 16));

  const tertiaryContainer = dark
    ? triplet(tHue, clamp(tSat * 0.55, 8, 44), 28)
    : triplet(tHue, clamp(tSat * 0.55, 8, 58), 91);
  const onTertiaryContainer = dark
    ? triplet(tHue, clamp(tSat * 0.75, 12, 76), 93)
    : triplet(tHue, clamp(tSat * 0.75, 12, 76), 16);

  const surfaceDim = dark
    ? triplet(surfaceHue, surfaceSat * 0.8, 4)
    : triplet(surfaceHue, surfaceSat * 0.3, 88);
  const surfaceBright = dark
    ? triplet(surfaceHue, surfaceSat * 0.6, 22)
    : triplet(surfaceHue, surfaceSat * 0.18, 98);
  const containerLowest = dark
    ? triplet(surfaceHue, surfaceSat * 0.8, 4)
    : triplet(surfaceHue, surfaceSat * 0.12, 100);
  const containerLow = dark
    ? triplet(surfaceHue, surfaceSat * 0.7, 9)
    : triplet(surfaceHue, surfaceSat * 0.3, 96);
  const containerHigh = dark
    ? triplet(surfaceHue, surfaceSat * 0.5, 16)
    : triplet(surfaceHue, surfaceSat * 0.4, 92);
  const containerHighest = dark
    ? triplet(surfaceHue, surfaceSat * 0.45, 20)
    : triplet(surfaceHue, surfaceSat * 0.44, 90);

  const onSurface = dark
    ? (isMonochrome ? triplet(surfaceHue, 4, 95) : triplet(surfaceHue, 24, 94))
    : (isMonochrome ? triplet(surfaceHue, 6, 12) : triplet(surfaceHue, 26, 12));
  const onSurfaceVariant = dark
    ? (isMonochrome ? triplet(surfaceHue, 4, 72) : triplet(surfaceHue, 14, 77))
    : (isMonochrome ? triplet(surfaceHue, 4, 38) : triplet(surfaceHue, 13, 32));
  const outline = dark
    ? (isMonochrome ? triplet(surfaceHue, 4, 45) : triplet(surfaceHue, 10, 55))
    : (isMonochrome ? triplet(surfaceHue, 4, 50) : triplet(surfaceHue, 9, 49));
  const outlineVariant = dark
    ? (isMonochrome ? triplet(surfaceHue, 4, 20) : triplet(surfaceHue, 16, 26))
    : (isMonochrome ? triplet(surfaceHue, 4, 86) : triplet(surfaceHue, 24, 84));

  const error = dark ? "0 69% 67%" : "3 71% 41%";
  const onError = dark ? "0 100% 15%" : "0 0% 100%";
  const errorContainer = dark ? "0 75% 30%" : "4 71% 92%";

  return {
    "--md-primary": primary,
    "--md-primary-ink": primaryInk,
    "--md-on-primary": onPrimary,
    "--md-primary-container": primaryContainer,
    "--md-on-primary-container": onPrimaryContainer,
    "--md-secondary": secondary,
    "--md-on-secondary": onSecondary,
    "--md-secondary-container": secondaryContainer,
    "--md-on-secondary-container": onSecondaryContainer,
    "--md-tertiary": tertiary,
    "--md-on-tertiary": onTertiary,
    "--md-tertiary-container": tertiaryContainer,
    "--md-on-tertiary-container": onTertiaryContainer,
    "--md-surface": surface,
    "--md-surface-dim": surfaceDim,
    "--md-surface-bright": surfaceBright,
    "--md-surface-container-lowest": containerLowest,
    "--md-surface-container-low": containerLow,
    "--md-surface-container": container,
    "--md-surface-container-high": containerHigh,
    "--md-surface-container-highest": containerHighest,
    "--md-on-surface": onSurface,
    "--md-on-surface-variant": onSurfaceVariant,
    "--md-outline": outline,
    "--md-outline-variant": outlineVariant,
    "--md-error": error,
    "--md-on-error": onError,
    "--md-error-container": errorContainer,
    // Inverse tokens pair with each other (snackbar/tooltip surfaces), so
    // the surface must invert against the mode: dark in light mode, light
    // in dark mode (that is `onSurface` in both). Light mode's
    // inversePrimary is a pale tint so it reads on the dark inverse surface.
    "--md-inverse-surface": onSurface,
    "--md-inverse-on-surface": dark ? container : surface,
    "--md-inverse-primary": dark
      ? primaryContainer
      : isMonochrome
        ? triplet(p.h || 240, 4, 88)
        : triplet(p.h, clamp(pSat * 0.8, 16, 82), 84),
    "--background": surface,
    "--foreground": onSurface,
    "--primary": primary,
    "--primary-foreground": onPrimary,
    "--secondary": secondary,
    "--secondary-foreground": onSecondary,
    "--muted": containerHigh,
    "--muted-foreground": onSurfaceVariant,
    "--accent": containerHigh,
    "--accent-foreground": onSurface,
    "--border": outlineVariant,
    "--input": outlineVariant,
    "--ring": primary,
    "--card": containerLow,
    "--card-foreground": onSurface,
    "--popover": container,
    "--popover-foreground": onSurface,
    "--destructive": error,
    "--destructive-foreground": onError,
  };
}

export function resolveMode(skinMode: SkinThemeMode, systemDark: boolean): ResolvedMode {
  if (skinMode === "LIGHT") return "LIGHT";
  if (skinMode === "DARK") return "DARK";
  return systemDark ? "DARK" : "LIGHT";
}

export function resolveModeWithPreference(
  preference: ThemeModeChoice,
  skinMode: SkinThemeMode,
  systemDark: boolean
): ResolvedMode {
  if (preference === "LIGHT") return "LIGHT";
  if (preference === "DARK") return "DARK";
  // In SYSTEM mode, check if skin explicitly requests a theme or follow OS
  if (skinMode === "LIGHT") return "LIGHT";
  if (skinMode === "DARK") return "DARK";
  return systemDark ? "DARK" : "LIGHT";
}

function generateSkinSvg(skin: SiteSkin): string {
  const { rim, bodyStart, bodyEnd, disc } = skin.icon;
  const useGrad = skin.iconGradient && Boolean(bodyEnd);
  const fill = useGrad ? "url(#skin-grad)" : bodyStart;
  const round = skin.shape === "CIRCLE";
  const gradDef = useGrad
    ? `<defs><linearGradient id="skin-grad" x1="27%" y1="16%" x2="73%" y2="84%"><stop offset="0%" stop-color="${bodyStart}"/><stop offset="100%" stop-color="${bodyEnd ?? bodyStart}"/></linearGradient></defs>`
    : "";
  const shapeSvg = round
    ? `<circle cx="540" cy="540" r="520" fill="${rim}"/><circle cx="540" cy="540" r="490" fill="${fill}"/>`
    : `<path d="M1015.52,499.73A105.23,105.23,0,0,1,1015.52,580.27L904.72,847.77A105.23,105.23,0,0,1,847.77,904.72L580.27,1015.52A105.23,105.23,0,0,1,499.73,1015.52L232.23,904.72A105.23,105.23,0,0,1,175.28,847.77L64.48,580.27A105.23,105.23,0,0,1,64.48,499.73L175.28,232.23A105.23,105.23,0,0,1,232.23,175.28L499.73,64.48A105.23,105.23,0,0,1,580.27,64.48L847.77,175.28A105.23,105.23,0,0,1,904.72,232.23Z" fill="${rim}"/><path d="M982.04,510.49A77.12,77.12,0,0,1,982.04,569.51L873.44,831.7A77.12,77.12,0,0,1,831.7,873.44L569.51,982.04A77.12,77.12,0,0,1,510.49,982.04L248.3,873.44A77.12,77.12,0,0,1,206.56,831.7L97.96,569.51A77.12,77.12,0,0,1,97.96,510.49L206.56,248.3A77.12,77.12,0,0,1,248.3,206.56L510.49,97.96A77.12,77.12,0,0,1,569.51,97.96L831.7,206.56A77.12,77.12,0,0,1,873.44,248.3Z" fill="${fill}"/>`;
  const discSvg = `<path d="M212,540A328,328,0,1,1,868,540A328,328,0,1,1,212,540Z" fill="${disc}"/><path d="M299.73,336.49L405.93,573.29A131.7,131.7,0,0,0,646.27,465.51L540.07,228.71A131.7,131.7,0,0,0,299.73,336.49Z" fill="${bodyStart}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1080">${gradDef}${shapeSvg}${discSvg}</svg>`;
}

const appliedKeys = new Set<string>();

/**
 * Paint a skin on `<html>`. The site default clears inline overrides so the
 * hand-tuned logo palette in `index.css` wins.
 */
export function applySkinTheme(skin: SiteSkin, mode: ResolvedMode): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.theme = mode.toLowerCase();
  // Expose the skin's gradient flag so stylesheet rules (e.g. gradient
  // text) can key off it instead of always painting a gradient.
  root.dataset.skinGradient = skin.gradient ? "true" : "false";
  root.style.colorScheme = mode.toLowerCase();

  const vars = skin.id === SITE_DEFAULT_SKIN_ID ? null : buildThemeVars(skin, mode);
  if (vars) {
    Object.entries(vars).forEach(([key, value]) => {
      root.style.setProperty(key, value);
      appliedKeys.add(key);
    });
  } else {
    appliedKeys.forEach((key) => root.style.removeProperty(key));
    appliedKeys.clear();
  }

  // Match the boot script in index.html so the browser chrome colour does
  // not flicker between first paint and hydration.
  const activeFontId = normalizeFontId(skin.fontId);
  if (activeFontId === "system" || activeFontId === "roboto-flex" || skin.id === SITE_DEFAULT_SKIN_ID) {
    root.style.removeProperty("--md-font-family");
  } else {
    ensureSelfHostedFonts();
    root.style.setProperty("--md-font-family", FONT_STACKS[activeFontId] ?? DEFAULT_FONT_STACK);
  }
  try {
    window.localStorage.setItem(FONT_STORAGE_KEY, activeFontId);
    if (activeFontId === "system" || activeFontId === "roboto-flex" || skin.id === SITE_DEFAULT_SKIN_ID) {
      window.localStorage.removeItem(FONT_STACK_STORAGE_KEY);
    } else {
      window.localStorage.setItem(FONT_STACK_STORAGE_KEY, FONT_STACKS[activeFontId] ?? DEFAULT_FONT_STACK);
    }
  } catch {
    /* private mode */
  }

  const themeColor = vars
    ? `hsl(${vars["--md-surface"]})`
    : mode === "DARK" ? "#0B0714" : "#FCF9F6";
  document
    .querySelectorAll('meta[name="theme-color"]')
    .forEach((meta) => meta.setAttribute("content", themeColor));

  try {
    const svg = generateSkinSvg(skin);
    const dataUri = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
    const icons = document.querySelectorAll<HTMLLinkElement>('link[rel*="icon"]');
    icons.forEach((icon) => {
      icon.type = "image/svg+xml";
      icon.href = dataUri;
      icon.removeAttribute("sizes");
    });
  } catch {
    /* ignore favicon errors */
  }

  try {
    window.localStorage.setItem(THEME_COLOR_STORAGE_KEY, themeColor);
  } catch {
    /* private mode — no need to remember the chrome colour */
  }
}

export function readStoredSkinId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

/** The mode stored beside the last selected skin (boot-script parity). */
export function readStoredSkinMode(): SkinThemeMode | null {
  if (typeof window === "undefined") return null;
  try {
    const val = window.localStorage.getItem(MODE_STORAGE_KEY);
    return val === "LIGHT" || val === "DARK" || val === "SYSTEM" ? val : null;
  } catch {
    return null;
  }
}

export function storeSkinId(id: string, mode: SkinThemeMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, id);
    window.localStorage.setItem(MODE_STORAGE_KEY, mode);
  } catch {
    /* private mode — selection still works for this session */
  }
}

export function readStoredModePref(): ThemeModeChoice {
  if (typeof window === "undefined") return "SYSTEM";
  try {
    const val = window.localStorage.getItem(THEME_MODE_PREF_KEY);
    if (val === "LIGHT" || val === "DARK" || val === "SYSTEM") return val;
    return "SYSTEM";
  } catch {
    return "SYSTEM";
  }
}

export function storeModePref(mode: ThemeModeChoice): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(THEME_MODE_PREF_KEY, mode);
  } catch {
    /* private mode */
  }
}
