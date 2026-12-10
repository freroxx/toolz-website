import { useMemo, useRef } from "react";
import { Check, ExternalLink, Plus, RefreshCw, Search, Trash2, WifiOff, X } from "lucide-react";
import { DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { isSafeWebHref } from "@/lib/newsStyle";
import {
  MAX_COMPARE,
  buildCompareRows,
  deviceKey,
  getBatterySummary,
  getBrand,
  getChipSummary,
  getDisplaySummary,
  type DevicebotSuggestion,
  type IndexDeviceEntry,
  type SpecPayload,
} from "./spec-data";
import {
  BTN_FILLED,
  BTN_OUTLINED,
  BTN_TEXT,
  BTN_TONAL,
  DIALOG_CHROME,
  FOCUS,
} from "./spec-tokens";
import { DeviceImage, FactRow, SectionIcon, StateCard } from "./spec-ui";

/* ── Datasheet dialog ───────────────────────────────────────────────────
   Full-screen sheet on phones, large adaptive dialog on sm+. The header
   and the action footer stay pinned (shrink-0) around a min-h-0 flex-1
   scroll region, so compare/source actions can never be stranded below
   the fold on short landscape viewports. Sections are flat tonal tables:
   one 28dp surface per section, hairline row dividers, no icon chips. */
export const SpecDetailsDialog = ({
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
    <DialogContent
      onCloseAutoFocus={onCloseAutoFocus}
      className={cn(
        "flex h-[100dvh] max-h-[100dvh] w-full max-w-none flex-col gap-0 overflow-hidden rounded-none border-0 bg-surface-container-low p-0 shadow-2xl sm:mx-auto sm:h-auto sm:max-h-[92dvh] sm:w-[94vw] sm:rounded-[28px] lg:max-w-6xl",
        DIALOG_CHROME
      )}
    >
      <DialogTitle className="sr-only">{device.matched_device} specifications</DialogTitle>

      {/* Pinned header */}
      <div className="shrink-0 border-b border-outline-variant/40 px-4 pb-4 pt-4 pr-16 sm:px-6 sm:pr-20">
        <p className="m3-label-medium text-on-surface-variant">{getBrand(device.matched_device)}</p>
        {/* The sr-only DialogTitle above is the heading; this is its visual echo. */}
        <p className="m3-headline-small m3-headline-small-emphasized mt-0.5">
          {device.matched_device}
        </p>
      </div>

      {/* Scrollable body */}
      <div ref={scrollRef} className="custom-scrollbar min-h-0 flex-1 overflow-y-auto">
        <div className="grid lg:grid-cols-[320px_minmax(0,1fr)]">
          <aside className="p-4 sm:p-6 lg:sticky lg:top-0 lg:self-start lg:border-r lg:border-outline-variant/40">
            <DeviceImage device={device} className="mx-auto aspect-[4/3] w-full max-w-[420px] lg:max-w-[280px]" />

            <dl className="mx-auto mt-4 w-full max-w-[420px] divide-y divide-outline-variant/30 lg:max-w-none">
              <FactRow label="Display" value={getDisplaySummary(device)} />
              <FactRow label="Chipset" value={getChipSummary(device)} />
              <FactRow label="Battery" value={getBatterySummary(device)} />
            </dl>
          </aside>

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
                      "inline-flex h-11 shrink-0 items-center rounded-full bg-surface-container-high px-4 text-[14px] font-medium text-on-surface-variant transition-colors duration-200 ease-out [@media(hover:hover)]:hover:bg-surface-container-highest [@media(hover:hover)]:hover:text-on-surface",
                      FOCUS
                    )}
                  >
                    {section}
                  </button>
                ))}
              </nav>
            )}

            <div className={cn("space-y-3 px-4 pb-6 sm:px-6", sections.length <= 2 && "pt-6")}>
              {sections.length === 0 ? (
                <p className="rounded-[28px] bg-surface-container p-5 text-[14px] text-on-surface-variant">
                  No specifications were listed for this device.
                </p>
              ) : (
                sections.map(([section, data], i) => (
                  <section
                    key={section}
                    id={`spec-sec-${i}`}
                    className="scroll-mt-[76px] rounded-[28px] bg-surface-container p-5 sm:p-6"
                  >
                    <div className="flex items-center gap-2.5 text-on-surface-variant">
                      <SectionIcon section={section} />
                      <h3 className="font-display text-[18px] font-bold text-on-surface">{section}</h3>
                    </div>
                    <dl className="mt-2 divide-y divide-outline-variant/25">
                      {Object.entries(data).map(([key, value]) => (
                        <div
                          key={key}
                          className="grid gap-1 py-3 text-[14px] sm:grid-cols-[160px_1fr] sm:gap-6"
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
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Pinned actions — always reachable, including short landscape heights */}
      <div className="shrink-0 border-t border-outline-variant/40 bg-surface-container px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-6">
        <div className="flex gap-2 sm:gap-3">
          <button
            onClick={onToggleCompare}
            disabled={!compareSelected && compareDisabled}
            title={
              !compareSelected && compareDisabled
                ? `Compare is full (${MAX_COMPARE} devices)`
                : undefined
            }
            className={cn(compareSelected ? BTN_TONAL : BTN_FILLED, "h-12 flex-1 px-6 sm:flex-none")}
          >
            {compareSelected ? <Check size={16} strokeWidth={2.5} /> : <Plus size={16} />}
            {compareSelected ? "Added to compare" : "Add to compare"}
          </button>
          {sourceUrl && isSafeWebHref(sourceUrl) && (
            <a
              href={sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(BTN_OUTLINED, "h-12 flex-1 px-6 sm:flex-none")}
            >
              View on GSMArena
              <ExternalLink size={14} />
            </a>
          )}
        </div>
      </div>
    </DialogContent>
  );
};

/* ── Datasheet loading skeleton ─────────────────────────────────────────
   Mirrors the SpecDetailsDialog geometry (aside image, fact rows, section
   blocks) so the loading state occupies the same shape as the sheet that
   replaces it. */
export const SpecDetailsSkeleton = ({ name }: { name: string }) => (
  <>
    <p className="sr-only">Loading specifications for {name}</p>
    <div aria-hidden="true" className="grid lg:grid-cols-[320px_minmax(0,1fr)]">
      <aside className="p-4 sm:p-6 lg:sticky lg:top-0 lg:self-start lg:border-r lg:border-outline-variant/40">
        <div className="mx-auto aspect-[4/3] w-full max-w-[420px] animate-pulse rounded-[16px] bg-surface-container-high motion-reduce:animate-none lg:max-w-[280px]" />
        <div className="mx-auto mt-4 w-full max-w-[420px] space-y-3 lg:max-w-none">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center justify-between gap-4">
              <div className="h-3 w-16 animate-pulse rounded-full bg-surface-container-high motion-reduce:animate-none" />
              <div className="h-3 w-24 animate-pulse rounded-full bg-surface-container-high motion-reduce:animate-none" />
            </div>
          ))}
        </div>
      </aside>
      <div className="min-w-0 space-y-3 px-4 pb-6 sm:px-6">
        {[0, 1].map((s) => (
          <div key={s} className="rounded-[28px] bg-surface-container p-5 sm:p-6">
            <div className="h-5 w-32 animate-pulse rounded-full bg-surface-container-high motion-reduce:animate-none" />
            <div className="mt-4 space-y-3">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="flex items-center justify-between gap-4">
                  <div className="h-3 w-24 animate-pulse rounded-full bg-surface-container-high motion-reduce:animate-none" />
                  <div className="h-3 w-2/5 animate-pulse rounded-full bg-surface-container-high motion-reduce:animate-none" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  </>
);

/* ── Enrichment dialog ──────────────────────────────────────────────────
   Loads a full spec sheet for an index row on demand. One dialog root
   across loading, error, and suggestion states; it never renders specs
   and never offers compare. Success hands off to SpecDetailsDialog. */
export const DeviceEnrichmentDialog = ({
  entry,
  status,
  sourceUrl,
  suggestions,
  onRetry,
  onOpenSuggestion,
  onCloseAutoFocus,
}: {
  entry: IndexDeviceEntry;
  status: "loading" | "error" | "suggestion";
  errorMessage?: string;
  sourceUrl?: string;
  suggestions?: DevicebotSuggestion[];
  onRetry: () => void;
  onOpenSuggestion: (suggestion: DevicebotSuggestion) => void;
  onCloseAutoFocus?: React.ComponentProps<typeof DialogContent>["onCloseAutoFocus"];
}) => {
  const title =
    status === "error"
      ? "Could not load specifications"
      : status === "suggestion"
        ? `No exact match for ${entry.name}`
        : `${entry.name} specifications`;
  const safeSourceUrl = sourceUrl && isSafeWebHref(sourceUrl) ? sourceUrl : "";
  return (
    <DialogContent
      onCloseAutoFocus={onCloseAutoFocus}
      className={cn(
        "flex h-[100dvh] max-h-[100dvh] w-full max-w-none flex-col gap-0 overflow-hidden rounded-none border-0 bg-surface-container-low p-0 shadow-2xl sm:mx-auto sm:h-auto sm:max-h-[92dvh] sm:w-[94vw] sm:rounded-[28px] lg:max-w-6xl",
        DIALOG_CHROME
      )}
    >
      <DialogTitle className="sr-only">{title}</DialogTitle>

      {status === "loading" && (
        <div className="shrink-0 border-b border-outline-variant/40 px-4 pb-4 pt-4 pr-16 sm:px-6 sm:pr-20">
          <p className="m3-label-medium text-on-surface-variant">{getBrand(entry.name)}</p>
          <p className="m3-headline-small m3-headline-small-emphasized mt-0.5">{entry.name}</p>
        </div>
      )}

      <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto">
        {status === "loading" ? (
          <SpecDetailsSkeleton name={entry.name} />
        ) : (
          <div className="px-4 py-6 sm:px-6">
            {status === "error" ? (
              <StateCard
                icon={<WifiOff size={24} />}
                title="Could not load specifications"
                text={`Check your connection and try again. ${entry.name} is still listed in the index.`}
              >
                <button onClick={onRetry} className={cn(BTN_FILLED, "h-12 px-6")}>
                  <RefreshCw size={15} />
                  Try again
                </button>
                {safeSourceUrl && (
                  <a
                    href={safeSourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cn(BTN_OUTLINED, "h-12 px-6")}
                  >
                    View on GSMArena
                    <ExternalLink size={14} />
                  </a>
                )}
              </StateCard>
            ) : (
              <StateCard
                icon={<Search size={24} />}
                title={`No exact match for ${entry.name}`}
                text="Try one of these devices."
              >
                {(suggestions ?? []).map((s) => (
                  <button
                    key={`${s.model}|${s.name}`}
                    onClick={() => onOpenSuggestion(s)}
                    className={cn(BTN_OUTLINED, "h-12 min-w-0 max-w-full px-5")}
                  >
                    <span className="min-w-0 truncate">{s.name}</span>
                  </button>
                ))}
              </StateCard>
            )}
          </div>
        )}
      </div>
    </DialogContent>
  );
};

/* ── Compare dialog ─────────────────────────────────────────────────────
   Pinned header, contained two-axis scroll body (horizontal scroll stays
   inside the dialog on phones), differing rows highlighted from the data. */
export const CompareDialog = ({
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
    <DialogContent
      onCloseAutoFocus={onCloseAutoFocus}
      className={cn(
        "flex h-[100dvh] max-h-[100dvh] w-full max-w-none flex-col gap-0 overflow-hidden rounded-none border-0 bg-surface-container-low p-0 shadow-2xl sm:mx-auto sm:h-auto sm:max-h-[92dvh] sm:w-full sm:max-w-5xl sm:rounded-[28px]",
        DIALOG_CHROME
      )}
    >
      <DialogTitle className="sr-only">Compare devices</DialogTitle>

      <div className="shrink-0 border-b border-outline-variant/40 px-4 pb-4 pt-4 pr-16 sm:px-6 sm:pr-20">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-3">
          <div className="min-w-0 flex-1">
            {/* The sr-only DialogTitle above is the heading; this is its visual echo. */}
            <p className="m3-headline-small m3-headline-small-emphasized">Compare devices</p>
            <p className="mt-0.5 text-[14px] text-on-surface-variant">
              {diffCount} spec{diffCount === 1 ? "" : "s"} differ
            </p>
          </div>
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <button
              ref={diffToggleRef}
              onClick={() => setDiffOnly(!diffOnly)}
              aria-pressed={diffOnly}
              className={cn(
                "inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full px-4 text-[14px] font-medium transition-colors duration-200 ease-out sm:flex-none",
                FOCUS,
                diffOnly
                  ? "bg-secondary-container text-on-secondary-container"
                  : "bg-surface-container-high text-on-surface-variant [@media(hover:hover)]:hover:bg-surface-container-highest [@media(hover:hover)]:hover:text-on-surface"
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
      </div>

      <div className="custom-scrollbar min-h-0 flex-1 overflow-auto px-4 pb-6 sm:px-6">
        <div style={{ minWidth }}>
          {/* Sticky device header */}
          <div
            className="sticky top-0 z-10 grid gap-3 bg-surface-container-low pb-3 pt-3"
            style={{ gridTemplateColumns: template }}
          >
            <div />
            {devices.map((d) => (
              <div
                key={deviceKey(d)}
                className="relative min-w-0 rounded-[24px] bg-surface-container p-3 text-center"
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
                    "absolute right-1.5 top-1.5 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-surface-container-high text-on-surface-variant transition-colors duration-200 ease-out [@media(hover:hover)]:hover:bg-error/15 [@media(hover:hover)]:hover:text-error",
                    FOCUS
                  )}
                >
                  <X size={14} />
                </button>
                <DeviceImage decorative device={d} className="mx-auto aspect-[4/3] w-full max-w-[140px] !p-3" />
                <p className="mt-2 line-clamp-2 min-h-[2.8em] text-[14px] font-medium leading-snug">
                  {d.matched_device}
                </p>
              </div>
            ))}
          </div>

          <div key={diffOnly ? "diff" : "all"} className="animate-in fade-in-0 duration-200 motion-reduce:animate-none">
            {visibleGroups.length === 0 ? (
              <div className="mt-6 rounded-[28px] bg-surface-container p-8 text-center text-[14px] text-on-surface-variant">
                These devices match on every listed spec.
              </div>
            ) : (
              visibleGroups.map((g) => (
                <section key={g.section} className="mt-5">
                  <div className="mb-1 flex items-center gap-2.5 px-1 text-on-surface-variant">
                    <SectionIcon section={g.section} />
                    <h3 className="font-display text-[18px] font-bold text-on-surface">{g.section}</h3>
                  </div>
                  {g.rows.map((r) => (
                    <div
                      key={`${g.section}-${r.key}`}
                      className={cn(
                        "grid gap-3 border-t border-outline-variant/20 px-1 py-3 text-[14px]",
                        r.differs && "rounded-[16px] border-transparent bg-primary-container/25"
                      )}
                      style={{ gridTemplateColumns: template }}
                    >
                      <div className="min-w-0 px-2 text-on-surface-variant">{r.key}</div>
                      {r.values.map((v, i) => (
                        <div
                          key={i}
                          className={cn(
                            "min-w-0 px-2 leading-relaxed tabular-nums",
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
