import { useState, useEffect, useRef, useMemo } from "react";
import { m as motion, AnimatePresence } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import {
  Search,
  ArrowLeft,
  ArrowUpRight,
  Cpu,
  Monitor,
  Camera,
  Battery,
  Layers,
  Globe,
  CircleDot,
  Plus,
  Check,
  X,
  ArrowLeftRight,
  ExternalLink,
  Trash2,
  RefreshCw,
  WifiOff,
} from "lucide-react";
import ControlRailNav from "@/components/landing/ControlRailNav";
import ColophonFooter from "@/components/landing/ColophonFooter";
import { cn } from "@/lib/utils";
import { isSafeWebHref } from "@/lib/newsStyle";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useSkin } from "@/components/theme/skin-context";
import SkinIcon from "@/components/theme/SkinIcon";
import { ENTRANCE_SPRING } from "@/lib/motion";

interface SpecPayload {
  search_query: string;
  search_name: string;
  matched_device: string;
  source_url: string;
  image: string;
  specifications: Record<string, Record<string, string>>;
  timing_ms?: number;
  cached?: boolean;
}

interface CatalogResponse {
  totalInRedis: number;
  count: number;
  query: string;
  autoEnriched: boolean;
  devices: SpecPayload[];
}

const FALLBACK_IMG = "https://fdn2.gsmarena.com/vv/bigpic/smartphone.jpg";
const MAX_COMPARE = 3;

const BRANDS = [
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

// Devices rendered per page in the catalog grid.
const PAGE_SIZE = 30;

/* ── Design tokens used across the page ───────────────────────────────── */
// One focus treatment, one button base, four button variants.
const FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface";
const BTN = cn(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-full text-[14px] font-medium transition-[background-color,color,transform] duration-200 ease-out active:scale-[0.97] motion-reduce:active:scale-100 disabled:cursor-not-allowed disabled:opacity-40 disabled:active:scale-100",
  FOCUS
);
const BTN_FILLED = cn(BTN, "bg-primary text-on-primary [@media(hover:hover)]:hover:bg-primary/90");
const BTN_TONAL = cn(BTN, "bg-secondary-container text-on-secondary-container [@media(hover:hover)]:hover:bg-secondary-container/80");
const BTN_OUTLINED = cn(BTN, "border border-outline-variant text-primary-ink [@media(hover:hover)]:hover:bg-primary/10");
const BTN_TEXT = cn(BTN, "text-on-surface-variant [@media(hover:hover)]:hover:bg-surface-container-high [@media(hover:hover)]:hover:text-on-surface");
// Dialog chrome: slower expressive settle than the shared 200ms zoom, and the
// built-in close button restyled to a 44px tonal circle (it is the only direct
// <button> child DialogContent renders).
const DIALOG_CHROME =
  "duration-300 ease-[cubic-bezier(0.2,0,0,1)] data-[state=open]:slide-in-from-top-[49%] data-[state=closed]:slide-out-to-top-[49%] data-[state=open]:motion-reduce:animate-none data-[state=closed]:motion-reduce:animate-none sm:rounded-[28px] [&>button]:right-3 [&>button]:top-3 [&>button]:z-20 [&>button]:flex [&>button]:h-11 [&>button]:w-11 [&>button]:items-center [&>button]:justify-center [&>button]:rounded-full [&>button]:bg-surface-container-high [&>button]:text-on-surface-variant [&>button]:opacity-100 [&>button]:shadow-sm [&>button]:transition-[background-color,color,transform] [&>button]:duration-200 [&>button]:ease-out [@media(hover:hover)]:[&>button]:hover:bg-surface-container-highest [@media(hover:hover)]:[&>button]:hover:text-on-surface [&>button]:active:scale-95 [&>button]:motion-reduce:active:scale-100 [&>button]:focus-visible:outline-none [&>button]:focus-visible:ring-2 [&>button]:focus-visible:ring-primary [&>button>svg]:h-5 [&>button>svg]:w-5";

function getBrand(deviceName: string): string {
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

function brandMatchesFilter(brand: string, filter: string): boolean {
  if (filter === "Xiaomi") return XIAOMI_FAMILY.has(brand);
  return brand === filter;
}

// Identity is name + source page, not the display name alone: two catalog
// entries can share a title (variants scraped from different GSMArena URLs),
// and keying compare state on the name alone selects/removes both at once.
function deviceKey(device: SpecPayload): string {
  return `${(device.matched_device ?? "").trim()}|${(device.source_url ?? "").trim().replace(/\/+$/, "")}`;
}

// Mirror the API's sanitizeDeviceToken: its 400 verdicts are permanent, so a
// token it would reject (overlong or URL/HTML-shaped) can never match and
// should not spend query retries reporting a connection error.
function isInvalidSpecQuery(q: string): boolean {
  return q.length > 80 || q.includes("://") || /[<>"'`\\]/.test(q);
}

function getDisplaySummary(device: SpecPayload): string {
  const v =
    device.specifications?.["Display"]?.["Size"] ??
    device.specifications?.["Display"]?.["Type"] ??
    "";
  if (!v) return "Not listed";
  return v.split(",")[0].trim().slice(0, 30) || "Not listed";
}

function getBatterySummary(device: SpecPayload): string {
  const v = device.specifications?.["Battery"]?.["Type"] ?? "";
  if (!v) return "Not listed";
  const m = v.match(/(\d[\d\s,]*)\s*mAh/i);
  if (m) return `${m[1].replace(/\s/g, "")} mAh`;
  return v.split(",")[0].trim().slice(0, 24) || "Not listed";
}

function getChipSummary(device: SpecPayload): string {
  const v =
    device.specifications?.["Platform"]?.["Chipset"] ??
    device.specifications?.["Platform"]?.["CPU"] ??
    "";
  if (!v) return "Not listed";
  return v.split(",")[0].trim().slice(0, 36) || "Not listed";
}

const handleImgError = (e: React.SyntheticEvent<HTMLImageElement>) => {
  const img = e.currentTarget;
  if (img.src !== FALLBACK_IMG) img.src = FALLBACK_IMG;
};

const SectionIcon = ({ section, size = 16 }: { section: string; size?: number }) => {
  const s = section.toLowerCase();
  if (s.includes("display")) return <Monitor size={size} />;
  if (s.includes("platform") || s.includes("chip")) return <Cpu size={size} />;
  if (s.includes("battery")) return <Battery size={size} />;
  if (s.includes("camera")) return <Camera size={size} />;
  if (s.includes("memory")) return <Layers size={size} />;
  if (s.includes("network")) return <Globe size={size} />;
  return <CircleDot size={size} />;
};

/* ── Shared pieces ────────────────────────────────────────────────────── */
const DeviceImage = ({
  device,
  className,
  decorative = false,
}: {
  device: SpecPayload;
  className?: string;
  decorative?: boolean;
}) => (
  <div
    className={cn(
      "flex items-center justify-center overflow-hidden rounded-[20px] bg-white p-5",
      className
    )}
  >
    <img
      src={device.image || FALLBACK_IMG}
      alt={decorative ? "" : device.matched_device}
      className="max-h-full max-w-full object-contain"
      loading="lazy"
      decoding="async"
      onError={handleImgError}
    />
  </div>
);

const FilterChip = ({
  label,
  active,
  count,
  onClick,
}: {
  label: string;
  active: boolean;
  count?: number;
  onClick: () => void;
}) => (
  <button
    onClick={onClick}
    aria-pressed={active}
    className={cn(
      "inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-[14px] font-medium transition-[background-color,color,transform] duration-200 ease-out active:scale-[0.96] motion-reduce:active:scale-100",
      FOCUS,
      active
        ? "border-transparent bg-secondary-container text-on-secondary-container"
        : "border-outline-variant text-on-surface-variant [@media(hover:hover)]:hover:bg-surface-container-high [@media(hover:hover)]:hover:text-on-surface"
    )}
  >
    <span
      aria-hidden="true"
      className={cn(
        "grid shrink-0 overflow-hidden transition-[width,opacity] duration-200 ease-out motion-reduce:transition-none",
        active ? "w-4 opacity-100" : "w-0 opacity-0"
      )}
    >
      <Check size={14} strokeWidth={2.5} />
    </span>
    {label}
    {typeof count === "number" && (
      <span className="text-[12px] tabular-nums">{count}</span>
    )}
  </button>
);

const FactRow = ({
  label,
  value,
  muted,
}: {
  label: string;
  value: string;
  muted?: boolean;
}) => (
  <div className="flex items-baseline justify-between gap-4 py-2.5 text-[14px]">
    <dt className={muted ? undefined : "text-on-surface-variant"}>{label}</dt>
    <dd title={value} className="min-w-0 truncate text-right font-medium tabular-nums">{value}</dd>
  </div>
);

const StateCard = ({
  icon,
  title,
  text,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  text: string;
  children?: React.ReactNode;
}) => (
  <div className="rounded-[28px] bg-surface-container px-6 py-14 text-center sm:py-20">
    <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-secondary-container text-on-secondary-container">
      {icon}
    </span>
    <h2 className="mt-5 font-display text-2xl font-bold">{title}</h2>
    <p className="mx-auto mt-2 max-w-sm text-[14px] leading-relaxed text-on-surface-variant">
      {text}
    </p>
    {children && <div className="mt-6 flex flex-wrap justify-center gap-2">{children}</div>}
  </div>
);

/* ── Datasheet dialog ─────────────────────────────────────────────────── */
const SpecDetailsDialog = ({
  device,
  compareSelected,
  compareDisabled,
  onToggleCompare,
  onCloseAutoFocus,
}: {
  device: SpecPayload;
  compareSelected: boolean;
  compareDisabled: boolean;
  onToggleCompare: () => void;
  onCloseAutoFocus?: React.ComponentProps<typeof DialogContent>["onCloseAutoFocus"];
}) => {
  const sections = Object.entries(device.specifications ?? {}).filter(
    ([, data]) => Object.keys(data ?? {}).length > 0
  );
  const sourceUrl = device.source_url?.trim() ?? "";
  const scrollRef = useRef<HTMLDivElement>(null);

  // Scroll only the dialog's own container (not the page behind it), landing
  // below the sticky section nav (row 44px + py-3 = 68px, plus 8px breathing).
  const jumpTo = (i: number) => {
    const container = scrollRef.current;
    const target = container?.querySelector<HTMLElement>(`#spec-sec-${i}`);
    if (!container || !target) return;
    const top =
      target.getBoundingClientRect().top -
      container.getBoundingClientRect().top +
      container.scrollTop -
      76;
    container.scrollTo({
      top: Math.max(top, 0),
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  };

  return (
    <DialogContent onCloseAutoFocus={onCloseAutoFocus} className={cn("flex max-h-[92dvh] w-[calc(100%-1rem)] flex-col gap-0 overflow-hidden rounded-[28px] border-0 bg-surface-container-low p-0 shadow-2xl sm:mx-auto sm:w-[94vw] sm:max-w-5xl", DIALOG_CHROME)}>
      <DialogTitle className="sr-only">{device.matched_device} specifications</DialogTitle>

      <div ref={scrollRef} className="custom-scrollbar min-h-0 flex-1 overflow-y-auto">
        <div className="grid lg:grid-cols-[340px_minmax(0,1fr)]">
          {/* Summary */}
          <aside className="custom-scrollbar bg-surface-container p-6 lg:sticky lg:top-0 lg:max-h-[92dvh] lg:self-start lg:overflow-y-auto lg:border-r lg:border-outline-variant/40">
            <p className="pr-14 text-[14px] text-on-surface-variant">
              {getBrand(device.matched_device)}
            </p>
            {/* The sr-only DialogTitle above is the heading; this is its visual echo. */}
            <p className="mt-0.5 pr-14 font-display text-2xl font-bold leading-tight tracking-tight">
              {device.matched_device}
            </p>

            <DeviceImage device={device} className="mt-5 aspect-[4/3]" />

            <dl className="mt-4 divide-y divide-outline-variant/30">
              <FactRow label="Display" value={getDisplaySummary(device)} />
              <FactRow label="Chipset" value={getChipSummary(device)} />
              <FactRow label="Battery" value={getBatterySummary(device)} />
            </dl>

            <div className="mt-5 flex flex-col gap-2">
              <button
                onClick={onToggleCompare}
                disabled={!compareSelected && compareDisabled}
                title={
                  !compareSelected && compareDisabled
                    ? `Compare is full (${MAX_COMPARE} devices)`
                    : undefined
                }
                className={cn(compareSelected ? BTN_TONAL : BTN_FILLED, "h-12 px-6")}
              >
                {compareSelected ? <Check size={16} strokeWidth={2.5} /> : <Plus size={16} />}
                {compareSelected ? "Added to compare" : "Add to compare"}
              </button>
              {sourceUrl && isSafeWebHref(sourceUrl) && (
                <a
                  href={sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(BTN_OUTLINED, "h-12 px-6")}
                >
                  View on GSMArena
                  <ExternalLink size={14} />
                </a>
              )}
            </div>
          </aside>

          {/* Spec sections */}
          <div className="min-w-0">
            {sections.length > 2 && (
              <nav
                aria-label="Spec sections"
                className="fade-edge-x sticky top-0 z-10 flex gap-2 overflow-x-auto bg-surface-container-low px-4 py-3 pr-14 [scrollbar-width:none] sm:px-6 [&::-webkit-scrollbar]:hidden"
              >
                {sections.map(([section], i) => (
                  <button
                    key={section}
                    onClick={() => jumpTo(i)}
                    className={cn(
                      "inline-flex h-11 shrink-0 items-center rounded-full border border-outline-variant px-4 text-[14px] font-medium text-on-surface-variant transition-[background-color,color,transform] duration-200 ease-out [@media(hover:hover)]:hover:bg-surface-container-high [@media(hover:hover)]:hover:text-on-surface active:scale-[0.96] motion-reduce:active:scale-100",
                      FOCUS
                    )}
                  >
                    {section}
                  </button>
                ))}
              </nav>
            )}

            <div className={cn("space-y-3 px-4 pb-6 sm:px-6", sections.length <= 2 && "pt-6")}>
              {sections.map(([section, data], i) => (
                <section
                  key={section}
                  id={`spec-sec-${i}`}
                  className="scroll-mt-[76px] rounded-[24px] bg-surface-container p-5"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary-container text-on-secondary-container">
                      <SectionIcon section={section} />
                    </span>
                    <h3 className="font-display text-[18px] font-bold">{section}</h3>
                  </div>
                  <dl className="mt-3">
                    {Object.entries(data).map(([key, value]) => (
                      <div
                        key={key}
                        className="grid gap-1 border-t border-outline-variant/30 py-3 text-[14px] sm:grid-cols-[160px_1fr] sm:gap-6"
                      >
                        <dt className="text-on-surface-variant">{key}</dt>
                        <dd
                          className={cn(
                            "font-medium leading-relaxed tabular-nums",
                            !value?.trim() && "font-normal text-on-surface-variant"
                          )}
                        >
                          {value?.trim() ? value : "Not listed"}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ))}
            </div>
          </div>
        </div>
      </div>
    </DialogContent>
  );
};

/* ── Catalog card ─────────────────────────────────────────────────────── */
const SpecCard = ({
  device,
  compareSelected,
  compareDisabled,
  onOpen,
  onToggleCompare,
}: {
  device: SpecPayload;
  compareSelected: boolean;
  compareDisabled: boolean;
  onOpen: () => void;
  onToggleCompare: () => void;
}) => (
  <article
    className={cn(
      "relative flex flex-col overflow-hidden rounded-[22px] p-3 transition-[background-color,box-shadow] duration-200 ease-out sm:rounded-[28px] sm:p-4",
      compareSelected
        ? "bg-primary-container text-on-primary-container ring-1 ring-primary/40"
        : "bg-surface-container text-on-surface [@media(hover:hover)]:hover:bg-surface-container-high"
    )}
  >
    {/* Stretched tap target: the heading and facts stay outside the button so
        assistive tech exposes them as a heading and a list, not button text. */}
    <button
      data-spec-open={deviceKey(device)}
      onClick={onOpen}
      aria-label={`Open ${device.matched_device} specifications`}
      className={cn(
        "absolute inset-0 z-10 rounded-[22px] transition-colors duration-200 ease-out sm:rounded-[28px]",
        compareSelected ? "active:bg-on-primary-container/[0.08]" : "active:bg-on-surface/[0.08]",
        FOCUS
      )}
    />
    <div className="pointer-events-none flex flex-1 flex-col">
      <DeviceImage device={device} className="aspect-[4/3] w-full p-2.5 sm:p-5" />

      <div className="mt-3 px-1 sm:mt-4">
        <p className={cn("text-[12px] sm:text-[14px]", compareSelected ? "text-on-primary-container" : "text-on-surface-variant")}>
          {getBrand(device.matched_device)}
        </p>
        <h3 className="mt-0.5 line-clamp-2 min-h-[2.6em] font-display text-[14px] font-bold leading-[1.3] sm:text-[18px] sm:leading-snug">
          {device.matched_device}
        </h3>
        <p className={cn("mt-1 truncate text-[12px] sm:hidden", compareSelected ? "text-on-primary-container" : "text-on-surface-variant")}>
          {getChipSummary(device)}
        </p>
      </div>

      <dl
        className={cn(
          "mt-3 hidden w-full divide-y px-1 sm:block",
          compareSelected ? "divide-on-primary-container/15" : "divide-outline-variant/30"
        )}
      >
        <FactRow label="Display" value={getDisplaySummary(device)} muted={compareSelected} />
        <FactRow label="Chipset" value={getChipSummary(device)} muted={compareSelected} />
        <FactRow label="Battery" value={getBatterySummary(device)} muted={compareSelected} />
      </dl>
    </div>

    <button
      onClick={onToggleCompare}
      disabled={!compareSelected && compareDisabled}
      aria-pressed={compareSelected}
      aria-label={
        compareSelected
          ? `Remove ${device.matched_device} from compare`
          : `Add ${device.matched_device} to compare`
      }
      title={
        compareSelected
          ? "Remove from compare"
          : compareDisabled
            ? `Compare is full (${MAX_COMPARE} devices)`
            : "Add to compare"
      }
      className={cn(
        "absolute right-3 top-3 z-20 flex h-11 w-11 items-center justify-center rounded-full shadow-sm transition-[background-color,color,transform] duration-200 ease-out active:scale-95 motion-reduce:active:scale-100 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none sm:right-5 sm:top-5",
        FOCUS,
        compareSelected
          ? "bg-primary text-on-primary"
          : "bg-surface-container-high text-on-surface [@media(hover:hover)]:hover:bg-secondary-container [@media(hover:hover)]:hover:text-on-secondary-container"
      )}
    >
      {compareSelected ? <Check size={17} strokeWidth={2.5} /> : <ArrowLeftRight size={16} />}
    </button>
  </article>
);

/* ── Compare helpers ──────────────────────────────────────────────────── */
interface CompareRow {
  section: string;
  key: string;
  values: string[];
  differs: boolean;
}

function buildCompareRows(devices: SpecPayload[]): { section: string; rows: CompareRow[] }[] {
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

const CompareDialog = ({
  devices,
  diffOnly,
  setDiffOnly,
  onRemove,
  onClear,
  onCloseAutoFocus,
}: {
  devices: SpecPayload[];
  diffOnly: boolean;
  setDiffOnly: (v: boolean) => void;
  onRemove: (device: SpecPayload) => void;
  onClear: () => void;
  onCloseAutoFocus?: React.ComponentProps<typeof DialogContent>["onCloseAutoFocus"];
}) => {
  // Stable landing spot when a remove button unmounts itself (3 -> 2 devices):
  // without this, focus falls to <body> while the dialog is still open.
  const diffToggleRef = useRef<HTMLButtonElement>(null);
  const groups = useMemo(() => buildCompareRows(devices), [devices]);
  const diffCount = useMemo(
    () => groups.reduce((n, g) => n + g.rows.filter((r) => r.differs).length, 0),
    [groups]
  );
  const visibleGroups = useMemo(
    () =>
      diffOnly
        ? groups
            .map((g) => ({ ...g, rows: g.rows.filter((r) => r.differs) }))
            .filter((g) => g.rows.length > 0)
        : groups,
    [groups, diffOnly]
  );

  const template = `minmax(110px,150px) repeat(${devices.length}, minmax(170px,1fr))`;
  const minWidth = devices.length === 3 ? 700 : 520;

  return (
    <DialogContent onCloseAutoFocus={onCloseAutoFocus} className={cn("flex max-h-[92dvh] w-[calc(100%-1rem)] flex-col gap-0 overflow-hidden rounded-[28px] border-0 bg-surface-container-low p-0 shadow-2xl sm:mx-auto sm:w-full sm:max-w-5xl", DIALOG_CHROME)}>
      <DialogTitle className="sr-only">Compare devices</DialogTitle>

      <div className="flex flex-wrap items-center gap-3 px-6 py-5 pr-16">
        <div>
          {/* The sr-only DialogTitle above is the heading; this is its visual echo. */}
          <p className="font-display text-2xl font-bold">Compare devices</p>
          <p className="mt-0.5 text-[14px] text-on-surface-variant">
            {diffCount} spec{diffCount === 1 ? "" : "s"} differ
          </p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <button
            ref={diffToggleRef}
            onClick={() => setDiffOnly(!diffOnly)}
            aria-pressed={diffOnly}
            className={cn(
              "inline-flex h-11 items-center gap-1.5 rounded-full border px-4 text-[14px] font-medium transition-[background-color,color,transform] duration-200 ease-out active:scale-[0.96] motion-reduce:active:scale-100",
              FOCUS,
              diffOnly
                ? "border-transparent bg-secondary-container text-on-secondary-container"
                : "border-outline-variant text-on-surface-variant [@media(hover:hover)]:hover:bg-surface-container-high [@media(hover:hover)]:hover:text-on-surface"
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "grid shrink-0 overflow-hidden transition-[width,opacity] duration-200 ease-out motion-reduce:transition-none",
                diffOnly ? "w-4 opacity-100" : "w-0 opacity-0"
              )}
            >
              <Check size={14} strokeWidth={2.5} />
            </span>
            Differences only
          </button>
          <button onClick={onClear} className={cn(BTN_TEXT, "h-11 px-4 [@media(hover:hover)]:hover:bg-error/10 [@media(hover:hover)]:hover:text-error")}>
            <Trash2 size={14} />
            Clear
          </button>
        </div>
      </div>

      <div className="custom-scrollbar min-h-0 flex-1 overflow-auto px-4 pb-6 sm:px-6">
        <div style={{ minWidth }}>
          {/* Sticky device header */}
          <div
            className="sticky top-0 z-10 grid gap-3 bg-surface-container-low pb-3"
            style={{ gridTemplateColumns: template }}
          >
            <div />
            {devices.map((d) => (
              <div
                key={deviceKey(d)}
                className="relative rounded-[20px] bg-surface-container p-3 text-center"
              >
                <button
                  onClick={() => {
                    onRemove(d);
                    // Dialog stays open only above 2 devices; at 2 the page
                    // closes it and refocuses via onCloseAutoFocus instead.
                    if (devices.length > 2) diffToggleRef.current?.focus();
                  }}
                  aria-label={`Remove ${d.matched_device}`}
                  className={cn(
                    "absolute right-2 top-2 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-surface-container-high text-on-surface-variant transition-[background-color,color,transform] duration-200 ease-out [@media(hover:hover)]:hover:bg-error/15 [@media(hover:hover)]:hover:text-error active:scale-95 motion-reduce:active:scale-100",
                    FOCUS
                  )}
                >
                  <X size={14} />
                </button>
                <DeviceImage decorative device={d} className="mx-auto aspect-[4/3] w-full max-w-[140px] !p-3" />
                <p className="mt-2 line-clamp-2 text-[14px] font-medium leading-snug">
                  {d.matched_device}
                </p>
              </div>
            ))}
          </div>

          <div key={diffOnly ? "diff" : "all"} className="animate-in fade-in-0 duration-200 motion-reduce:animate-none">
          {visibleGroups.length === 0 ? (
            <div className="mt-6 rounded-[24px] bg-surface-container p-8 text-center text-[14px] text-on-surface-variant">
              These devices match on every listed spec.
            </div>
          ) : (
            visibleGroups.map((g) => (
              <section key={g.section} className="mt-5">
                <div className="mb-1 flex items-center gap-3 px-1">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary-container text-on-secondary-container">
                    <SectionIcon section={g.section} />
                  </span>
                  <h3 className="font-display text-[18px] font-bold">{g.section}</h3>
                </div>
                {g.rows.map((r) => (
                  <div
                    key={`${g.section}-${r.key}`}
                    className={cn(
                      "grid gap-3 rounded-[14px] border-t border-outline-variant/20 px-1 py-3 text-[14px]",
                      r.differs && "bg-primary-container/30"
                    )}
                    style={{ gridTemplateColumns: template }}
                  >
                    <div className="px-2 text-on-surface-variant">{r.key}</div>
                    {r.values.map((v, i) => (
                      <div
                        key={i}
                        className={cn(
                          "px-2 leading-relaxed tabular-nums",
                          v === "Not listed" && "text-on-surface-variant",
                          r.differs && v !== "Not listed" && "font-medium"
                        )}
                      >
                        {v}
                      </div>
                    ))}
                  </div>
                ))}
              </section>
            ))
          )}
          </div>
        </div>
      </div>
    </DialogContent>
  );
};

/* ── Page ─────────────────────────────────────────────────────────────── */
const SpecPage = () => {
  const { activeSkin } = useSkin();
  const [search, setSearch] = useState(
    () => new URLSearchParams(window.location.search).get("q") ?? ""
  );
  const [debouncedSearch, setDebouncedSearch] = useState(search.trim());
  const [filter, setFilter] = useState<string>("All");
  // Selected devices are stored as objects so they survive new searches.
  const [compareList, setCompareList] = useState<SpecPayload[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  // Set when the compare dialog closes because the tray dropped below 2 (or
  // was cleared): Radix would otherwise restore focus to the tray Compare
  // button, which is disabled at <2 or unmounting with the tray. The dialog's
  // onCloseAutoFocus turns this into a search-input landing instead.
  const compareFocusFallbackRef = useRef(false);
  const [diffOnly, setDiffOnly] = useState(false);
  const [details, setDetails] = useState<SpecPayload | null>(null);
  // Paged rendering: mounting 700+ cards at once is what caused the lag.
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [prevPagingKey, setPrevPagingKey] = useState(`${filter}|${debouncedSearch}`);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const trayRemoveRefs = useRef(new Map<string, HTMLButtonElement>());

  // Keep the query shareable / SEO-friendly without remounting the route.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (debouncedSearch) params.set("q", debouncedSearch);
    else params.delete("q");
    const qs = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
  }, [debouncedSearch]);

  // "/" or Cmd/Ctrl+K focuses the catalog search. Never steal focus while
  // a dialog is open or the user is typing in a field.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (details || compareOpen) return;
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable === true;
      if (typing || event.isComposing) return;
      // Plain "/" only: Cmd/Ctrl/Alt combos (e.g. browser quick-find) keep
      // their native meaning instead of being hijacked into search focus.
      const isSearchShortcut =
        (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) ||
        (event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey);
      if (isSearchShortcut) {
        event.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [details, compareOpen]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 400);
    return () => clearTimeout(timer);
  }, [search]);

  const { data, isLoading, isFetching, isError, refetch } = useQuery<CatalogResponse>({
    queryKey: ["specs", debouncedSearch],
    queryFn: async ({ signal }) => {
      const q = debouncedSearch.trim();
      if (q && isInvalidSpecQuery(q)) {
        return { totalInRedis: 0, count: 0, query: q, autoEnriched: false, devices: [] } satisfies CatalogResponse;
      }
      const res = await fetch(`/api/spec?json=1&q=${encodeURIComponent(q)}`, { signal });
      if (!res.ok) throw new Error("Failed to fetch catalog");
      return res.json();
    },
    staleTime: 60000,
  });

  const devices = useMemo(() => {
    const seen = new Set<string>();
    return (data?.devices ?? []).filter((d) => {
      const key = deviceKey(d);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [data]);

  // Dialogs and the tray keep working copies of device objects; resolve them
  // against the current catalog by key so a background refetch refreshes their
  // specs instead of leaving the snapshot taken when they were selected.
  const deviceByKey = useMemo(
    () => new Map(devices.map((d) => [deviceKey(d), d] as const)),
    [devices]
  );
  const detailsDevice = details ? (deviceByKey.get(deviceKey(details)) ?? details) : null;
  const compareDevices = useMemo(
    () => compareList.map((d) => deviceByKey.get(deviceKey(d)) ?? d),
    [compareList, deviceByKey]
  );

  const brandCounts = useMemo(() => {
    const counts = new Map<string, number>();
    devices.forEach((d) => {
      const b = getBrand(d.matched_device);
      counts.set(b, (counts.get(b) ?? 0) + 1);
      // Roll sub-brand counts up into the Xiaomi tab.
      if (b === "Redmi" || b === "Poco") {
        counts.set("Xiaomi", (counts.get("Xiaomi") ?? 0) + 1);
      }
    });
    return counts;
  }, [devices]);

  const filteredDevices = useMemo(() => {
    if (filter === "All") return devices;
    return devices.filter((dev) => brandMatchesFilter(getBrand(dev.matched_device), filter));
  }, [devices, filter]);

  // Reset paging when the query or brand changes, during render so the old
  // page size never paints a frame of the new result set. A same-query
  // refetch (data identity only) must not collapse a scrolled-deep list.
  const pagingKey = `${filter}|${debouncedSearch}`;
  if (prevPagingKey !== pagingKey) {
    setPrevPagingKey(pagingKey);
    setVisibleCount(PAGE_SIZE);
  }

  const visibleDevices = useMemo(
    () => filteredDevices.slice(0, visibleCount),
    [filteredDevices, visibleCount]
  );
  const hasMore = visibleCount < filteredDevices.length;

  // Auto-load the next page when the sentinel scrolls into view. The observer
  // is recreated after each page so a sentinel that stays within the margin
  // (very tall viewport) keeps loading instead of waiting for a re-crossing
  // that never comes; the button below remains the manual fallback.
  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || !hasMore) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount(Math.min(visibleCount + PAGE_SIZE, filteredDevices.length));
        }
      },
      { rootMargin: "800px 0px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, filteredDevices.length, visibleCount]);

  const compareKeys = useMemo(() => new Set(compareList.map(deviceKey)), [compareList]);
  const compareFull = compareList.length >= MAX_COMPARE;

  const toggleCompare = (device: SpecPayload) => {
    const key = deviceKey(device);
    setCompareList((prev) =>
      prev.some((d) => deviceKey(d) === key)
        ? prev.filter((d) => deviceKey(d) !== key)
        : prev.length >= MAX_COMPARE
          ? prev
          : [...prev, device]
    );
  };

  const resultsLabel =
    isError && !data
      ? "Couldn't load devices"
      : isLoading
        ? "Loading…"
        : filteredDevices.length > PAGE_SIZE
          ? `Showing ${visibleDevices.length} of ${filteredDevices.length} devices`
          : `${filteredDevices.length} device${filteredDevices.length === 1 ? "" : "s"}`;

  // Live announcements track the result total, filter, and query only. The
  // visible "Showing X of Y" count changes on every paged load, and putting
  // it in the live region would interrupt speech for every page appended.
  const liveResultsLabel =
    isError && !data
      ? "Couldn't load devices"
      : isLoading && !data
        ? "Loading devices"
        : `${filteredDevices.length} device${filteredDevices.length === 1 ? "" : "s"}${
            filter !== "All" ? `, ${filter}` : ""
          }${debouncedSearch ? `, for "${debouncedSearch}"` : ""}`;

  return (
    <div className="min-h-screen overflow-x-clip bg-surface font-sans text-on-surface">
      <ControlRailNav />
      <main id="main-content" className="mx-auto max-w-[1200px] px-4 sm:px-6">
        {/* Hero */}
        <section className="pb-8 pt-10 sm:pb-10 sm:pt-14">
          <h1
            className="max-w-3xl text-balance font-display font-extrabold tracking-tight text-on-surface"
            style={{ fontSize: "clamp(2.25rem, 5vw, 3.5rem)", lineHeight: 1.06 }}
          >
            Find any phone and read every spec.
          </h1>
          <p className="mt-4 max-w-xl text-pretty text-[16px] leading-relaxed text-on-surface-variant">
            Search real device hardware, open a complete datasheet, or line up three phones to see
            exactly what changes between them.
            {typeof data?.totalInRedis === "number" && (
              <>
                {" "}
                <span className="font-medium tabular-nums text-on-surface">
                  {data.totalInRedis.toLocaleString()} devices
                </span>{" "}
                indexed.
              </>
            )}
          </p>
        </section>

        {/* Catalog */}
        <section id="catalog">
          <h2 className="sr-only">Device catalog</h2>
          <div className="sticky top-[65px] z-30 -mx-4 border-b border-outline-variant/40 bg-surface px-4 pb-3 pt-3 sm:-mx-6 sm:px-6 lg:top-[79px]">
            <div className="relative">
              <Search
                size={19}
                className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-on-surface-variant"
              />
              <input
                ref={searchRef}
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search a model, e.g. Galaxy S24, Pixel 9, iPhone 16"
                enterKeyHint="search"
                autoComplete="off"
                spellCheck={false}
                aria-label="Search phone models"
                aria-keyshortcuts="/ Control+K"
                className="h-14 w-full rounded-full bg-surface-container-high pl-14 pr-20 text-[16px] text-on-surface shadow-sm outline-none transition-shadow duration-200 placeholder:text-on-surface-variant/70 focus:shadow-md focus:ring-2 focus:ring-primary sm:pr-28 [@media(hover:hover)]:hover:shadow-md [&::-webkit-search-cancel-button]:hidden"
              />
              <div className="absolute right-3 top-1/2 flex -translate-y-1/2 items-center gap-1.5">
                {isFetching && (
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary/25 border-t-primary" />
                )}
                {search ? (
                  <button
                    onClick={() => {
                      setSearch("");
                      searchRef.current?.focus();
                    }}
                    aria-label="Clear search"
                    className={cn(
                      "flex h-11 w-11 items-center justify-center rounded-full text-on-surface-variant transition-colors [@media(hover:hover)]:hover:bg-surface-container-highest [@media(hover:hover)]:hover:text-on-surface",
                      FOCUS
                    )}
                  >
                    <X size={18} />
                  </button>
                ) : (
                  <kbd className="hidden rounded-md border border-outline-variant px-2 py-0.5 text-[12px] font-medium text-on-surface-variant sm:block">
                    /
                  </kbd>
                )}
              </div>
            </div>

            <div className="fade-edge-x mt-3 flex min-w-0 gap-2 overflow-x-auto px-1.5 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {BRANDS.map((brand) => (
                <FilterChip
                  key={brand}
                  label={brand}
                  active={filter === brand}
                  count={brand === "All" ? devices.length || undefined : brandCounts.get(brand)}
                  onClick={() => setFilter(brand)}
                />
              ))}
            </div>
          </div>

          {/* Result meta */}
          <p className="flex flex-wrap items-center gap-x-2 px-1 pb-5 pt-6 text-[14px] text-on-surface-variant">
            <span className="font-medium tabular-nums text-on-surface">{resultsLabel}</span>
            {filter !== "All" && <span>· {filter}</span>}
            {debouncedSearch && <span>· “{debouncedSearch}”</span>}
            {data?.autoEnriched && <span>· New match cached</span>}
          </p>
          <span className="sr-only" aria-live="polite">
            {liveResultsLabel}
          </span>

          {/* Grid */}
          <div className="min-h-[400px] pb-16">
            {isError && !data ? (
              <StateCard
                icon={<WifiOff size={24} />}
                title="Couldn't load the catalog"
                text="Check your connection and try again."
              >
                <button onClick={() => refetch()} className={cn(BTN_FILLED, "h-12 px-6")}>
                  <RefreshCw size={15} />
                  Try again
                </button>
              </StateCard>
            ) : isLoading && !data ? (
              <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3" aria-hidden="true">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div
                    key={i}
                    className="flex flex-col rounded-[22px] bg-surface-container p-3 sm:rounded-[28px] sm:p-4"
                  >
                    <div className="aspect-[4/3] w-full animate-pulse rounded-[16px] bg-surface-container-high sm:rounded-[20px]" />
                    <div className="mt-3 animate-pulse space-y-2 px-1 sm:mt-4">
                      <div className="h-3 w-1/3 rounded-full bg-surface-container-high" />
                      <div className="h-4 w-4/5 rounded-full bg-surface-container-high" />
                      <div className="h-3 w-3/5 rounded-full bg-surface-container-high sm:hidden" />
                    </div>
                    <div className="mt-3 hidden animate-pulse space-y-0 px-1 sm:block">
                      <div className="h-10 border-t border-outline-variant/30" />
                      <div className="h-10 border-t border-outline-variant/30" />
                      <div className="h-10 border-t border-outline-variant/30" />
                    </div>
                  </div>
                ))}
              </div>
            ) : filteredDevices.length > 0 ? (
              <>
                <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
                  {visibleDevices.map((dev) => (
                    <SpecCard
                      key={deviceKey(dev)}
                      device={dev}
                      compareSelected={compareKeys.has(deviceKey(dev))}
                      compareDisabled={compareFull && !compareKeys.has(deviceKey(dev))}
                      onOpen={() => setDetails(dev)}
                      onToggleCompare={() => toggleCompare(dev)}
                    />
                  ))}
                </div>
                {hasMore && (
                  <div ref={loadMoreRef} className="flex justify-center pt-10">
                    <button
                      onClick={() =>
                        setVisibleCount((c) => Math.min(c + PAGE_SIZE, filteredDevices.length))
                      }
                      className={cn(BTN_OUTLINED, "h-12 px-7")}
                    >
                      Show {Math.min(PAGE_SIZE, filteredDevices.length - visibleDevices.length)} more
                    </button>
                  </div>
                )}
              </>
            ) : (
              <StateCard
                icon={<Search size={24} />}
                title="No devices found"
                text={`Try a different model name${
                  filter !== "All" ? ` or clear the ${filter} filter` : ""
                }.`}
              >
                {search && (
                  <button
                    onClick={() => {
                      setSearch("");
                      searchRef.current?.focus();
                    }}
                    className={cn(BTN_OUTLINED, "h-12 px-6")}
                  >
                    Clear search
                  </button>
                )}
                {filter !== "All" && (
                  <button onClick={() => setFilter("All")} className={cn(BTN_FILLED, "h-12 px-6")}>
                    Show all brands
                  </button>
                )}
              </StateCard>
            )}
          </div>
        </section>

        <p className="mb-10 mt-6 text-xs text-on-surface-variant">
          Specifications and device photos © GSMArena. Served via <code className="font-mono">/api/spec</code>.
        </p>
      </main>
      <ColophonFooter />
      {/* Scroll room so the fixed compare tray never covers the footer at the bottom. */}
      {compareList.length > 0 && (
        <div aria-hidden="true" className="h-[calc(76px+env(safe-area-inset-bottom))] sm:h-[92px]" />
      )}

      {/* Compare tray */}
      <AnimatePresence>
        {compareList.length > 0 && (
          <motion.div
            initial={{ y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 24, opacity: 0 }}
            transition={ENTRANCE_SPRING}
            className="pointer-events-none fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[60] flex justify-center sm:inset-x-0 sm:bottom-6"
          >
            <div className="pointer-events-auto flex w-full items-center gap-3 rounded-full border border-outline-variant/50 bg-surface-container-highest p-2 pl-3 shadow-lg sm:w-auto">
              <div className="flex items-center">
                {compareDevices.map((d, i) => (
                  <button
                    key={deviceKey(d)}
                    ref={(el) => {
                      if (el) trayRemoveRefs.current.set(deviceKey(d), el);
                      else trayRemoveRefs.current.delete(deviceKey(d));
                    }}
                    onClick={() => {
                      // This button unmounts itself on removal; land focus on
                      // the next avatar (or search when the tray empties).
                      const remaining = compareDevices.filter((x) => deviceKey(x) !== deviceKey(d));
                      const next = remaining[i] ?? remaining[remaining.length - 1];
                      if (next) trayRemoveRefs.current.get(deviceKey(next))?.focus({ preventScroll: true });
                      else searchRef.current?.focus({ preventScroll: true });
                      toggleCompare(d);
                    }}
                    aria-label={`Remove ${d.matched_device} from compare`}
                    title={`Remove ${d.matched_device}`}
                    className={cn(
                      "relative -ml-2 h-11 w-11 overflow-hidden rounded-full border-2 border-surface-container-highest bg-white transition-transform duration-200 ease-out active:scale-95 motion-reduce:active:scale-100 first:ml-0 [@media(hover:hover)]:hover:scale-105",
                      FOCUS
                    )}
                    style={{ zIndex: 10 - i }}
                  >
                    <img
                      src={d.image || FALLBACK_IMG}
                      alt=""
                      className="h-full w-full object-contain p-1"
                      loading="lazy"
                      decoding="async"
                      onError={handleImgError}
                    />
                  </button>
                ))}
              </div>

              <span className="text-[14px] font-medium tabular-nums">
                {compareList.length}/{MAX_COMPARE}
                <span className="ml-1.5 hidden font-normal text-on-surface-variant sm:inline">
                  {compareFull ? "Full" : compareList.length < 2 ? "Pick one more" : "selected"}
                </span>
              </span>

              <div className="ml-auto flex items-center gap-1 sm:ml-2">
                <button
                  onClick={() => setCompareList([])}
                  aria-label="Clear compare"
                  className={cn(
                    "flex h-11 w-11 items-center justify-center rounded-full text-on-surface-variant transition-[background-color,color,transform] duration-200 ease-out active:scale-95 motion-reduce:active:scale-100 [@media(hover:hover)]:hover:bg-error/10 [@media(hover:hover)]:hover:text-error",
                    FOCUS
                  )}
                >
                  <Trash2 size={16} />
                </button>
                <button
                  data-compare-open="true"
                  onClick={() => compareList.length >= 2 && setCompareOpen(true)}
                  disabled={compareList.length < 2}
                  className={cn(BTN_FILLED, "h-11 px-5")}
                >
                  <ArrowLeftRight size={15} />
                  Compare
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* One shared datasheet dialog */}
      <Dialog open={details !== null} onOpenChange={(o) => !o && setDetails(null)}>
        {detailsDevice && (
          <SpecDetailsDialog
            device={detailsDevice}
            compareSelected={compareKeys.has(deviceKey(detailsDevice))}
            compareDisabled={compareFull && !compareKeys.has(deviceKey(detailsDevice))}
            onToggleCompare={() => toggleCompare(detailsDevice)}
            onCloseAutoFocus={(event) => {
              // These dialogs open from state, not a Radix Trigger, and the
              // default focus return lands on <body>; go back to the card.
              event.preventDefault();
              const opener = [...document.querySelectorAll<HTMLElement>("[data-spec-open]")].find(
                (el) => el.dataset.specOpen === deviceKey(detailsDevice)
              );
              (opener ?? searchRef.current)?.focus({ preventScroll: true });
            }}
          />
        )}
      </Dialog>

      <Dialog open={compareOpen} onOpenChange={setCompareOpen}>
        {compareList.length >= 2 ? (
          <CompareDialog
            devices={compareDevices}
            diffOnly={diffOnly}
            setDiffOnly={setDiffOnly}
            onRemove={(device) => {
              toggleCompare(device);
              if (compareDevices.length <= 2) {
                compareFocusFallbackRef.current = true;
                setCompareOpen(false);
              }
            }}
            onClear={() => {
              compareFocusFallbackRef.current = true;
              setCompareList([]);
              setCompareOpen(false);
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              if (compareFocusFallbackRef.current) {
                compareFocusFallbackRef.current = false;
                searchRef.current?.focus({ preventScroll: true });
                return;
              }
              const opener = document.querySelector<HTMLElement>("[data-compare-open]");
              (opener ?? searchRef.current)?.focus({ preventScroll: true });
            }}
          />
        ) : null}
      </Dialog>
    </div>
  );
};

export default SpecPage;