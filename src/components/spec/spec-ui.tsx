import { useState, type ReactNode, type RefObject } from "react";
import {
  ArrowLeftRight,
  Battery,
  Camera,
  Check,
  CircleDot,
  Cpu,
  Globe,
  Layers,
  Monitor,
  Search,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  FALLBACK_IMG,
  MAX_COMPARE,
  deviceKey,
  getBatterySummary,
  getBrand,
  getChipSummary,
  getDisplaySummary,
  handleImgError,
  indexKey,
  type IndexDeviceEntry,
  type SpecPayload,
} from "./spec-data";
import { FOCUS } from "./spec-tokens";

export const SectionIcon = ({ section, size = 18 }: { section: string; size?: number }) => {
  const s = section.toLowerCase();
  if (s.includes("display")) return <Monitor size={size} />;
  if (s.includes("platform") || s.includes("chip")) return <Cpu size={size} />;
  if (s.includes("battery")) return <Battery size={size} />;
  if (s.includes("camera")) return <Camera size={size} />;
  if (s.includes("memory")) return <Layers size={size} />;
  if (s.includes("network")) return <Globe size={size} />;
  return <CircleDot size={size} />;
};

/* ── Device image (fixed box supplied by callers — no layout shift) ─────
   The photo well is a neutral surface, not a card: 16dp radius (control
   step), no border or shadow of its own. */
export const DeviceImage = ({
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
      "flex items-center justify-center overflow-hidden rounded-[16px] bg-white p-3",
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

/* ── Search bar ─────────────────────────────────────────────────────────
   Filled tonal bar (M3 search-bar shape: full pill). Resting state is a
   flat surface step with no ring or shadow; the focus ring is the only
   focus cue, so the bar never lifts like a floating card. */
export const SearchBar = ({
  value,
  onChange,
  onClear,
  isFetching,
  inputRef,
}: {
  value: string;
  onChange: (v: string) => void;
  onClear: () => void;
  isFetching: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
}) => (
  <div className="relative">
    <Search
      size={19}
      className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-on-surface-variant"
    />
    <input
      ref={inputRef}
      type="search"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder="Search a model, e.g. Galaxy S24, Pixel 9, iPhone 16"
      enterKeyHint="search"
      autoComplete="off"
      spellCheck={false}
      aria-label="Search phone models"
      aria-keyshortcuts="/ Control+K"
      className="h-14 w-full rounded-full bg-surface-container-high pl-12 pr-16 text-[16px] text-on-surface outline-none transition-colors duration-200 placeholder:text-on-surface-variant/70 focus:bg-surface-container-highest focus:ring-2 focus:ring-primary [@media(hover:hover)]:hover:bg-surface-container-highest [&::-webkit-search-cancel-button]:hidden"
    />
    <div className="absolute right-2.5 top-1/2 flex -translate-y-1/2 items-center gap-1.5">
      {isFetching && (
        <span
          aria-hidden="true"
          className="h-4 w-4 animate-spin rounded-full border-2 border-primary/25 border-t-primary motion-reduce:animate-none"
        />
      )}
      {value ? (
        <button
          onClick={onClear}
          aria-label="Clear search"
          className={cn(
            "flex h-11 w-11 items-center justify-center rounded-full text-on-surface-variant transition-colors [@media(hover:hover)]:hover:bg-surface-container-highest [@media(hover:hover)]:hover:text-on-surface",
            FOCUS
          )}
        >
          <X size={18} />
        </button>
      ) : (
        <kbd className="mr-1.5 hidden rounded-md border border-outline-variant px-2 py-0.5 text-[12px] font-medium text-on-surface-variant min-[480px]:block lg:hidden xl:block">
          /
        </kbd>
      )}
    </div>
  </div>
);

/* ── Brand filter chips (mobile/tablet rail) ────────────────────────────
   Tonal pills, no count: the API reports a total only for the active
   filter, so per-brand numbers would be invented. */
export const FilterChip = ({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) => (
  <button
    onClick={onClick}
    aria-pressed={active}
    className={cn(
      "inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-[14px] font-medium transition-colors duration-200 ease-out",
      FOCUS,
      active
        ? "bg-secondary-container text-on-secondary-container"
        : "bg-surface-container-high text-on-surface-variant [@media(hover:hover)]:hover:bg-surface-container-highest [@media(hover:hover)]:hover:text-on-surface"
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
  </button>
);

/* ── Brand filter list item (desktop rail) ────────────────────────────── */
export const BrandListItem = ({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) => (
  <button
    onClick={onClick}
    aria-pressed={active}
    className={cn(
      "flex h-11 w-full items-center gap-2 rounded-[16px] px-3.5 text-left text-[14px] font-medium transition-colors duration-200 ease-out",
      FOCUS,
      active
        ? "bg-secondary-container text-on-secondary-container"
        : "text-on-surface-variant [@media(hover:hover)]:hover:bg-surface-container-high [@media(hover:hover)]:hover:text-on-surface"
    )}
  >
    <span aria-hidden="true" className="grid w-4 shrink-0 place-items-center">
      {active && <Check size={14} strokeWidth={2.5} />}
    </span>
    <span className="min-w-0 flex-1 truncate">{label}</span>
  </button>
);

/* ── Fact row ─────────────────────────────────────────────────────────── */
export const FactRow = ({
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

/* ── Empty / error state ──────────────────────────────────────────────── */
export const StateCard = ({
  icon,
  title,
  text,
  children,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  children?: ReactNode;
}) => (
  <div className="rounded-[28px] bg-surface-container px-6 py-14 text-center sm:py-20">
    <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-secondary-container text-on-secondary-container">
      {icon}
    </span>
    <h2 className="m3-headline-small m3-headline-small-emphasized mt-5">{title}</h2>
    <p className="mx-auto mt-2 max-w-sm text-[14px] leading-relaxed text-on-surface-variant">
      {text}
    </p>
    {children && <div className="mt-6 flex flex-wrap justify-center gap-2">{children}</div>}
  </div>
);

/* ── Device entry ───────────────────────────────────────────────────────
   One component, three breakpoint states driven by the page grid:
   base (<640px) compact row, sm–lg card, lg+ wide reference row with
   labeled spec columns. One stable 28dp radius at every breakpoint;
   rows are flat tonal surfaces (no shadow, no press morph) — selection
   is a tonal step to primary-container, hover/press are state layers. */
export const DeviceEntry = ({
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
      "relative flex min-w-0 flex-col overflow-hidden rounded-[28px] p-3 transition-colors duration-200 ease-out motion-reduce:transition-none sm:p-4",
      compareSelected
        ? "bg-primary-container text-on-primary-container"
        : "bg-surface-container text-on-surface [@media(hover:hover)]:hover:bg-surface-container-high"
    )}
  >
    <button
      data-spec-open={deviceKey(device)}
      onClick={onOpen}
      aria-label={`Open ${device.matched_device} specifications`}
      className={cn(
        /* Inset ring: the article clips overflow at its rounded edge, so
           an offset ring would be cut off where keyboard focus matters. */
        "absolute inset-0 z-10 rounded-[28px] transition-colors duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary",
        compareSelected ? "active:bg-on-primary-container/[0.08]" : "active:bg-on-surface/[0.08]"
      )}
    />
    <div className="pointer-events-none flex min-w-0 flex-1 flex-col">
      <div className="flex min-w-0 items-center gap-3 sm:block lg:flex lg:items-center lg:gap-5">
        <DeviceImage
          device={device}
          className="h-[76px] w-[76px] shrink-0 rounded-[16px] p-1.5 sm:aspect-[4/3] sm:h-auto sm:w-full sm:p-4 lg:aspect-[4/3] lg:h-auto lg:w-[168px] lg:shrink-0 lg:p-3 xl:w-[192px]"
        />
        <div className="min-w-0 flex-1 pr-14 sm:pr-0 lg:pr-16">
          <p className={cn("m3-label-medium", compareSelected ? "text-on-primary-container" : "text-on-surface-variant")}>
            {getBrand(device.matched_device)}
          </p>
          <h3 className="mt-0.5 line-clamp-2 font-display text-[15px] font-bold leading-[1.3] sm:min-h-[2.6em] sm:text-[18px] sm:leading-snug lg:min-h-[2.6em] lg:text-[20px]">
            {device.matched_device}
          </h3>
          <p className={cn("mt-1 truncate text-[12px] sm:hidden", compareSelected ? "text-on-primary-container" : "text-on-surface-variant")}>
            {getChipSummary(device)}
          </p>
          {/* Desktop reference columns: labeled, aligned across rows (the
              two-line name reserve above keeps column tops level). */}
          <dl className="mt-3 hidden grid-cols-3 gap-6 border-t border-outline-variant/20 pt-3 lg:grid">
            {(
              [
                ["Display", getDisplaySummary(device)],
                ["Chipset", getChipSummary(device)],
                ["Battery", getBatterySummary(device)],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className={cn("m3-label-medium truncate", compareSelected ? "text-on-primary-container" : "text-on-surface-variant")}>
                  {label}
                </dt>
                <dd title={value} className="mt-0.5 truncate text-[14px] font-medium tabular-nums">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      <dl
        className={cn(
          "mt-3 hidden w-full divide-y px-1 sm:block lg:hidden",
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
        "absolute right-2.5 top-1/2 z-20 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full transition-colors duration-200 ease-out disabled:cursor-not-allowed disabled:opacity-40 sm:right-3 sm:top-3 sm:translate-y-0 lg:right-4 lg:top-1/2 lg:-translate-y-1/2",
        FOCUS,
        compareSelected
          ? "bg-primary text-on-primary"
          : "bg-surface-container-highest text-on-surface [@media(hover:hover)]:hover:bg-secondary-container [@media(hover:hover)]:hover:text-on-secondary-container"
      )}
    >
      {compareSelected ? <Check size={17} strokeWidth={2.5} /> : <ArrowLeftRight size={16} />}
    </button>
  </article>
);

/* ── Index entry ────────────────────────────────────────────────────────
   Catalog row whose spec sheet is not loaded yet. One tonal step below
   the enriched rows, so the difference reads before a word does: flatter
   surface, tonal photo well instead of the white enriched well, and a
   quiet status line under the name instead of spec facts. No compare
   path, and no image beyond the catalog photo or the brand monogram. */
export const IndexDeviceRow = ({
  entry,
  onOpen,
  failed = false,
}: {
  entry: IndexDeviceEntry;
  onOpen: () => void;
  failed?: boolean;
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const wellClass =
    "h-[76px] w-[76px] shrink-0 rounded-[16px] p-1.5 sm:aspect-[4/3] sm:h-auto sm:w-full sm:p-4 lg:aspect-[4/3] lg:h-auto lg:w-[168px] lg:shrink-0 lg:p-3 xl:w-[192px]";
  return (
    <article className="relative flex min-w-0 flex-col overflow-hidden rounded-[28px] bg-surface-container-low p-3 text-on-surface transition-colors duration-200 ease-out motion-reduce:transition-none sm:p-4 [@media(hover:hover)]:hover:bg-surface-container">
      <button
        data-index-open={indexKey(entry)}
        onClick={onOpen}
        aria-label={`Load specifications for ${entry.name}`}
        className={cn(
          "absolute inset-0 z-10 rounded-[28px] transition-colors duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary active:bg-on-surface/[0.08]"
        )}
      />
      <div className="pointer-events-none flex min-w-0 flex-1 flex-col">
        <div className="flex min-w-0 items-center gap-3 sm:block lg:flex lg:items-center lg:gap-5">
          {entry.image && !imgFailed ? (
            <div
              className={cn(
                "flex items-center justify-center overflow-hidden rounded-[16px] bg-surface-container",
                wellClass
              )}
            >
              <img
                src={entry.image}
                alt={entry.name}
                className="max-h-full max-w-full object-contain"
                loading="lazy"
                decoding="async"
                onError={() => setImgFailed(true)}
              />
            </div>
          ) : (
            <div
              aria-hidden="true"
              className={cn(
                "flex items-center justify-center overflow-hidden rounded-[16px] bg-surface-container text-center",
                wellClass
              )}
            >
              <span className="font-display text-[20px] font-bold leading-none text-on-surface-variant">
                {getBrand(entry.name).charAt(0)}
              </span>
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="m3-label-medium text-on-surface-variant">{getBrand(entry.name)}</p>
            <h3 className="mt-0.5 line-clamp-2 font-display text-[15px] font-bold leading-[1.3] sm:min-h-[2.6em] sm:text-[18px] sm:leading-snug lg:min-h-[2.6em] lg:text-[20px]">
              {entry.name}
            </h3>
            <p
              className={cn(
                "mt-1.5 text-[12px] leading-snug",
                failed ? "font-medium text-on-surface" : "text-on-surface-variant"
              )}
            >
              {failed
                ? "Could not load this spec sheet. Tap to try again."
                : "Spec sheet not loaded yet"}
            </p>
          </div>
        </div>
      </div>
    </article>
  );
};

/* ── Loading skeleton (mirrors the entry grid at every breakpoint) ────── */
export const DeviceEntrySkeleton = () => (
  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-1" aria-hidden="true">
    {Array.from({ length: 6 }).map((_, i) => (
      <div
        key={i}
        className="flex min-w-0 items-center gap-3 rounded-[28px] bg-surface-container p-3 sm:flex-col sm:items-stretch sm:p-4 lg:flex-row lg:items-center lg:gap-5"
      >
        <div className="h-[76px] w-[76px] shrink-0 animate-pulse rounded-[16px] bg-surface-container-high motion-reduce:animate-none sm:aspect-[4/3] sm:h-auto sm:w-full lg:aspect-[4/3] lg:h-auto lg:w-[168px] lg:shrink-0 xl:w-[192px]" />
        <div className="min-w-0 flex-1 animate-pulse space-y-2 sm:mt-4 lg:mt-0">
          <div className="h-3 w-1/3 rounded-full bg-surface-container-high" />
          <div className="h-4 w-4/5 rounded-full bg-surface-container-high" />
          <div className="h-3 w-3/5 rounded-full bg-surface-container-high sm:hidden" />
          <div className="hidden gap-6 pt-2 sm:grid lg:hidden">
            <div className="h-3 w-full rounded-full bg-surface-container-high" />
            <div className="h-3 w-full rounded-full bg-surface-container-high" />
            <div className="h-3 w-full rounded-full bg-surface-container-high" />
          </div>
          <div className="hidden gap-6 border-t border-outline-variant/20 pt-3 lg:grid lg:grid-cols-3">
            <div className="h-3 w-full rounded-full bg-surface-container-high" />
            <div className="h-3 w-full rounded-full bg-surface-container-high" />
            <div className="h-3 w-full rounded-full bg-surface-container-high" />
          </div>
        </div>
      </div>
    ))}
  </div>
);
