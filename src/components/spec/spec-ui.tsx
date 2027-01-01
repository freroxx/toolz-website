import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { m as motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { Symbol } from "@/components/ui/Symbol";
import { cn } from "@/lib/utils";
import { DASH_MOTION } from "@/lib/motion";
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
  if (s.includes("display")) return <Symbol name="monitor" size={size} />;
  if (s.includes("platform") || s.includes("chip")) return <Symbol name="memory" size={size} />;
  if (s.includes("battery")) return <Symbol name="battery_std" size={size} />;
  if (s.includes("camera")) return <Symbol name="photo_camera" size={size} />;
  if (s.includes("memory")) return <Symbol name="layers" size={size} />;
  if (s.includes("network")) return <Symbol name="public" size={size} />;
  return <Symbol name="radio_button_checked" size={size} />;
};

/* Device image (fixed box supplied by callers, no layout shift).
   The photo well is a neutral surface, not a card: 16dp radius, no border. */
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

/* Search bar: 56dp tonal pill on surface-container-high. The focus ring is
   the only focus cue; the bar never lifts or changes surface on focus.
   Clear animates in (effects preset); the kbd hint is desktop only. */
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
}) => {
  const reduceMotion = useReducedMotion();
  return (
    <div className="relative">
      <Symbol
        name="search"
        size={19}
        className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-on-surface-variant"
      />
      <input
        ref={inputRef}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Search phone models"
        enterKeyHint="search"
        autoComplete="off"
        spellCheck={false}
        aria-label="Search phone models"
        aria-keyshortcuts="/ Control+K"
        className="h-14 w-full rounded-full bg-surface-container-high pl-12 pr-20 text-[16px] text-on-surface outline-none transition-shadow duration-200 ease-out placeholder:text-on-surface-variant/70 focus:ring-2 focus:ring-primary motion-reduce:transition-none [&::-webkit-search-cancel-button]:hidden"
      />
      <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1.5">
        {isFetching && (
          <span
            aria-hidden="true"
            className="h-4 w-4 animate-spin rounded-full border-2 border-primary/25 border-t-primary motion-reduce:animate-none"
          />
        )}
        <AnimatePresence initial={false}>
          {value && (
            <motion.button
              key="clear"
              type="button"
              onClick={onClear}
              aria-label="Clear search"
              initial={reduceMotion ? false : { opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.8 }}
              transition={DASH_MOTION.effects}
              className={cn(
                "flex h-11 w-11 items-center justify-center rounded-full text-on-surface-variant transition-colors [@media(hover:hover)]:hover:bg-surface-container-highest [@media(hover:hover)]:hover:text-on-surface",
                FOCUS
              )}
            >
              <Symbol name="close" size={18} />
            </motion.button>
          )}
        </AnimatePresence>
        {!value && !isFetching && (
          <kbd className="mr-2 hidden rounded-md border border-outline-variant px-2 py-0.5 text-[12px] font-medium text-on-surface-variant lg:block">
            /
          </kbd>
        )}
      </div>
    </div>
  );
};

/* Brand filter chips (mobile/tablet rail). Tonal pills, no count: the API
   reports a total only for the active filter, so per-brand numbers would be
   invented. Height stays 44px for touch; padding and type are condensed. */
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
      "inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium transition-colors duration-200 ease-out",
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
      <Symbol name="check" size={14} />
    </span>
    {label}
  </button>
);

/* Brand filter list item (desktop rail, 44px rows; the selected check
   morphs in with the same width transition as the mobile chips). */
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
      "flex h-11 w-full items-center gap-2 rounded-full px-3 text-left text-[14px] font-medium transition-colors duration-200 ease-out motion-reduce:transition-none",
      FOCUS,
      active
        ? "bg-secondary-container text-on-secondary-container"
        : "text-on-surface-variant [@media(hover:hover)]:hover:bg-surface-container-high [@media(hover:hover)]:hover:text-on-surface"
    )}
  >
    <span
      aria-hidden="true"
      className={cn(
        "grid shrink-0 overflow-hidden transition-[width,opacity] duration-200 ease-out motion-reduce:transition-none",
        active ? "w-4 opacity-100" : "w-0 opacity-0"
      )}
    >
      <Symbol name="check" size={14} />
    </span>
    <span className="min-w-0 flex-1 truncate">{label}</span>
  </button>
);

/* Fact row */
export const FactRow = ({
  label,
  value,
  muted,
}: {
  label: string;
  value: string;
  muted?: boolean;
}) => (
  <div className="flex items-baseline justify-between gap-4 py-2 text-[14px]">
    <dt className={muted ? undefined : "text-on-surface-variant"}>{label}</dt>
    <dd title={value} className="min-w-0 truncate text-right font-medium tabular-nums">{value}</dd>
  </div>
);

/* Empty / error state */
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
  <div className="rounded-[28px] bg-surface-container px-5 py-10 text-center sm:py-14">
    <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-secondary-container text-on-secondary-container">
      {icon}
    </span>
    <h2 className="m3-headline-small m3-headline-small-emphasized mt-4">{title}</h2>
    <p className="mx-auto mt-2 max-w-sm text-[14px] leading-relaxed text-on-surface-variant">
      {text}
    </p>
    {children && <div className="mt-5 flex flex-wrap justify-center gap-2">{children}</div>}
  </div>
);

/* Unified device row. One component renders both the index state and the
   enriched state at identical geometry, so an auto-enrich upgrade swaps
   only the card content: the overlay button (and keyboard focus on it)
   survives because the component, its list key, and the button element are
   all reused. Heights are uniform per breakpoint by construction:
   - base: 64px well, brand + 1-line name + 1 spec/status line (88px card)
   - sm: 112x72 well, 1-line name, 3 compact fact rows (250px card); index
     rows reserve the same 84px fact block for the status text
   - lg: 120x90 well, 1-line name, hairline + 3 labeled spec columns
     (128px card); index rows reserve the same label+value block
   The status text sits on the same line the chipset summary occupies on
   enriched rows (mobile) and in the same label+value block (desktop). */
const ROW_WELL =
  "h-16 w-16 shrink-0 sm:mx-auto sm:h-[72px] sm:w-[112px] lg:mx-0 lg:h-[90px] lg:w-[120px]";

/* Auto-enrichment state shown on the reserved status line of an index
   row: idle before the viewport fetch starts, loading while it is
   queued, in flight, or waiting out its single retry, failed after the
   final failure. All three occupy the same line, so no state shifts
   the row. */
export type AutoEnrichStatus = "idle" | "loading" | "failed";

export type DeviceRowProps = {
  kind: "spec" | "index";
  device?: SpecPayload;
  entry?: IndexDeviceEntry;
  failed?: boolean;
  /* Auto-enrich state for index rows. Optional: callers that only know
     the failed flag keep working (failed maps to "failed", else idle). */
  autoEnrichStatus?: AutoEnrichStatus;
  compareSelected?: boolean;
  compareDisabled?: boolean;
  onOpen: () => void;
  onToggleCompare?: () => void;
  /* Index key this row was enriched from, when it started as an index row:
     keeps the index close-focus path working after the upgrade. */
  originIndexKey?: string;
  rowRef?: (el: HTMLElement | null) => void;
};

export const DeviceRow = ({
  kind,
  device,
  entry,
  failed = false,
  autoEnrichStatus,
  compareSelected = false,
  compareDisabled = false,
  onOpen,
  onToggleCompare,
  originIndexKey,
  rowRef,
}: DeviceRowProps) => {
  const reduceMotion = useReducedMotion();
  const isSpec = kind === "spec";
  const deviceName = device?.matched_device ?? entry?.name ?? "";
  const chipSummary = device ? getChipSummary(device) : "";
  const enrichStatus: AutoEnrichStatus = autoEnrichStatus ?? (failed ? "failed" : "idle");
  const statusText =
    enrichStatus === "failed"
      ? "Could not load this spec sheet. Tap to try again."
      : enrichStatus === "loading"
        ? "Loading spec sheet"
        : "Spec sheet not loaded yet";
  const statusTextClass =
    enrichStatus === "failed"
      ? "font-medium text-on-surface"
      : enrichStatus === "loading"
        ? "font-medium text-on-surface-variant"
        : "text-on-surface-variant";
  const [failedImgKey, setFailedImgKey] = useState("");
  const entryKey = entry ? indexKey(entry) : "";
  const showEntryImage = Boolean(entry?.image) && failedImgKey !== entryKey;
  /* Crossfade only on the index-to-spec upgrade, never on first mount. */
  const prevKindRef = useRef(kind);
  const isUpgrade = prevKindRef.current !== kind;
  useEffect(() => {
    prevKindRef.current = kind;
  }, [kind]);

  const specColumns = device
    ? ([
        ["Display", getDisplaySummary(device)],
        ["Chipset", chipSummary],
        ["Battery", getBatterySummary(device)],
      ] as const)
    : [];

  return (
    <article
      ref={rowRef}
      data-auto-enrich={isSpec ? undefined : entryKey || undefined}
      className={cn(
        "relative flex min-h-[88px] min-w-0 flex-col overflow-hidden rounded-[28px] p-3 transition-colors duration-200 ease-out motion-reduce:transition-none sm:min-h-[250px] sm:p-4 lg:min-h-[128px] lg:p-3",
        isSpec
          ? compareSelected
            ? "bg-primary-container text-on-primary-container"
            : "bg-surface-container text-on-surface [@media(hover:hover)]:hover:bg-surface-container-high"
          : "bg-surface-container-low text-on-surface [@media(hover:hover)]:hover:bg-surface-container"
      )}
    >
      <button
        data-spec-open={isSpec && device ? deviceKey(device) : undefined}
        data-index-open={isSpec ? originIndexKey : entryKey || undefined}
        onClick={onOpen}
        aria-label={
          isSpec
            ? `Open ${deviceName} specifications`
            : `Load specifications for ${deviceName}`
        }
        className={cn(
          "absolute inset-0 z-10 rounded-[28px] transition-colors duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary",
          compareSelected && isSpec ? "active:bg-on-primary-container/[0.08]" : "active:bg-on-surface/[0.08]"
        )}
      />
      <motion.div
        key={kind}
        initial={isUpgrade && !reduceMotion ? { opacity: 0 } : false}
        animate={{ opacity: 1 }}
        transition={DASH_MOTION.effects}
        className="pointer-events-none flex min-w-0 flex-1 flex-col"
      >
        <div className="flex min-w-0 items-center gap-3 sm:block lg:flex lg:items-center lg:gap-4">
          {isSpec && device ? (
            <DeviceImage
              device={device}
              className={cn(ROW_WELL, "p-1.5 sm:p-3 lg:p-2")}
            />
          ) : showEntryImage && entry ? (
            <div
              className={cn(
                "flex items-center justify-center overflow-hidden rounded-[16px] bg-surface-container p-1.5 sm:p-3 lg:p-2",
                ROW_WELL
              )}
            >
              <img
                src={entry.image}
                alt={entry.name}
                className="max-h-full max-w-full object-contain"
                loading="lazy"
                decoding="async"
                onError={() => setFailedImgKey(entryKey)}
              />
            </div>
          ) : (
            <div
              aria-hidden="true"
              className={cn(
                "flex items-center justify-center overflow-hidden rounded-[16px] bg-surface-container text-center",
                ROW_WELL
              )}
            >
              <span className="font-display text-[20px] font-bold leading-none text-on-surface-variant">
                {getBrand(deviceName).charAt(0)}
              </span>
            </div>
          )}
          <div className={cn("min-w-0 flex-1 sm:mt-3 lg:mt-0", isSpec && "pr-12 sm:pr-0 lg:pr-12")}>
            <p
              className={cn(
                "m3-label-medium leading-4",
                compareSelected && isSpec ? "text-on-primary-container" : "text-on-surface-variant"
              )}
            >
              {getBrand(deviceName)}
            </p>
            <h3
              title={deviceName}
              className="mt-0.5 truncate font-display text-[15px] font-bold leading-5 sm:text-[18px] sm:leading-6 lg:leading-6"
            >
              {deviceName}
            </h3>
            {isSpec ? (
              <p
                title={chipSummary}
                className={cn(
                  "mt-1 truncate text-[12px] leading-4 sm:hidden",
                  compareSelected ? "text-on-primary-container" : "text-on-surface-variant"
                )}
              >
                {chipSummary}
              </p>
            ) : (
              <p
                title={statusText}
                className={cn("mt-1 truncate text-[12px] leading-4 sm:hidden", statusTextClass)}
              >
                {statusText}
              </p>
            )}
            {isSpec ? (
              <dl className="mt-3 hidden grid-cols-3 gap-5 border-t border-outline-variant/20 pt-3 lg:grid">
                {specColumns.map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <dt
                      className={cn(
                        "m3-label-medium truncate leading-4",
                        compareSelected ? "text-on-primary-container" : "text-on-surface-variant"
                      )}
                    >
                      {label}
                    </dt>
                    <dd title={value} className="mt-0.5 truncate text-[14px] font-medium leading-5 tabular-nums">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : (
              <dl className="mt-3 hidden border-t border-outline-variant/20 pt-3 lg:block">
                <div className="min-w-0">
                  <dt className="m3-label-medium leading-4 text-on-surface-variant">Spec sheet</dt>
                  <dd
                    title={statusText}
                    className={cn("mt-0.5 truncate text-[14px] font-medium leading-5", statusTextClass)}
                  >
                    {statusText}
                  </dd>
                </div>
              </dl>
            )}
          </div>
        </div>

        {isSpec ? (
          <dl
            className={cn(
              "mt-2 hidden divide-y sm:block lg:hidden",
              compareSelected ? "divide-on-primary-container/15" : "divide-outline-variant/25"
            )}
          >
            {specColumns.map(([label, value]) => (
              <div key={label} className="flex h-7 items-center justify-between gap-4 text-[13px] leading-5">
                <dt className={compareSelected ? undefined : "text-on-surface-variant"}>{label}</dt>
                <dd title={value} className="min-w-0 truncate font-medium tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <div className="mt-2 hidden h-[84px] items-center justify-center px-2 sm:flex lg:hidden">
            <p
              title={statusText}
              className={cn("line-clamp-2 text-center text-[13px] leading-5", statusTextClass)}
            >
              {statusText}
            </p>
          </div>
        )}
      </motion.div>

      {isSpec && device && onToggleCompare && (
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
            "absolute right-2.5 top-1/2 z-20 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full transition-colors duration-200 ease-out disabled:cursor-not-allowed disabled:opacity-40 sm:right-3 sm:top-3 sm:translate-y-0 lg:top-1/2 lg:-translate-y-1/2",
            FOCUS,
            compareSelected
              ? "bg-primary text-on-primary"
              : "bg-surface-container-highest text-on-surface [@media(hover:hover)]:hover:bg-secondary-container [@media(hover:hover)]:hover:text-on-secondary-container"
          )}
        >
          {compareSelected ? <Symbol name="check" size={17} /> : <Symbol name="compare_arrows" size={16} />}
        </button>
      )}
    </article>
  );
};

/* Compatibility wrappers over the unified row. */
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
  <DeviceRow
    kind="spec"
    device={device}
    compareSelected={compareSelected}
    compareDisabled={compareDisabled}
    onOpen={onOpen}
    onToggleCompare={onToggleCompare}
  />
);

export const IndexDeviceRow = ({
  entry,
  onOpen,
  failed = false,
  autoEnrichStatus,
  rowRef,
}: {
  entry: IndexDeviceEntry;
  onOpen: () => void;
  failed?: boolean;
  autoEnrichStatus?: AutoEnrichStatus;
  rowRef?: (el: HTMLElement | null) => void;
}) => (
  <DeviceRow
    kind="index"
    entry={entry}
    failed={failed}
    autoEnrichStatus={autoEnrichStatus}
    onOpen={onOpen}
    rowRef={rowRef}
  />
);

/* Loading skeleton: mirrors the row geometry at every breakpoint so the
   loaded rows replace it without shifting. Static blocks (no pulse loop);
   the "Loading devices" text in the page carries the state. */
export const DeviceEntrySkeleton = () => (
  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3 lg:grid-cols-1" aria-hidden="true">
    {Array.from({ length: 6 }).map((_, i) => (
      <div
        key={i}
        className="flex min-h-[88px] min-w-0 flex-col rounded-[28px] bg-surface-container p-3 sm:min-h-[250px] sm:p-4 lg:min-h-[128px] lg:p-3"
      >
        <div className="flex min-w-0 items-center gap-3 sm:block lg:flex lg:items-center lg:gap-4">
          <div className={cn("rounded-[16px] bg-surface-container-high", ROW_WELL)} />
          <div className="min-w-0 flex-1 sm:mt-3 lg:mt-0">
            <div className="h-4 w-1/3 rounded-full bg-surface-container-high" />
            <div className="mt-0.5 h-5 w-4/5 rounded-full bg-surface-container-high sm:h-6" />
            <div className="mt-1 h-4 w-3/5 rounded-full bg-surface-container-high sm:hidden" />
            <div className="mt-3 hidden gap-5 border-t border-outline-variant/20 pt-3 lg:grid lg:grid-cols-3">
              {[0, 1, 2].map((c) => (
                <div key={c} className="min-w-0">
                  <div className="h-4 w-1/2 rounded-full bg-surface-container-high" />
                  <div className="mt-0.5 h-5 w-full rounded-full bg-surface-container-high" />
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="mt-2 hidden h-[84px] sm:block lg:hidden">
          {[0, 1, 2].map((r) => (
            <div key={r} className="flex h-7 items-center justify-between gap-4">
              <div className="h-5 w-16 rounded-full bg-surface-container-high" />
              <div className="h-5 w-24 rounded-full bg-surface-container-high" />
            </div>
          ))}
        </div>
      </div>
    ))}
  </div>
);
