import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { m as motion, useReducedMotion } from "framer-motion";
import { Symbol } from "@/components/ui/Symbol";
import { DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { DASH_MOTION } from "@/lib/motion";
import { isSafeWebHref } from "@/lib/newsStyle";
import {
  MAX_COMPARE,
  buildCompareRows,
  deviceKey,
  getBrand,
  getChipSummary,
  getKeyFacts,
  payloadDevId,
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
import { DeviceImage, SectionIcon } from "./spec-ui";

/* GSMArena source links only: https on gsmarena.com or a subdomain of it,
   on top of the generic safe-href gate. Anything else renders no anchor. */
function isGsmarenaHttpsHref(url: string): boolean {
  if (!url || !isSafeWebHref(url)) return false;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return host === "gsmarena.com" || host.endsWith(".gsmarena.com");
  } catch {
    return false;
  }
}

/* Section jump offset, preserved exactly: pinned nav row 44px + py-3 (24px)
   plus 8px breathing below it. The scroll region holds only the spec
   groups now (header block and nav are pinned above it), so the target
   still lands 8px clear of the nav's lower edge. */
const SHEET_JUMP_OFFSET = 76;

/* Datasheet dialog. Full-screen sheet on phones, large adaptive dialog on
   sm+. One pinned stack sits outside the single internal scroll region:
   slim brand and name bar, the header block (image well at 176px wide on
   desktop beside the key-facts strip in a tonal inset, compact centered
   well above the facts on phones), and the 44px section nav chips row.
   Only the flat definition groups scroll. The pinned action footer stays
   reachable at short landscape heights. */
export const SpecDetailsDialog = ({
  device,
  compareSelected,
  compareDisabled,
  onToggleCompare,
  onCloseAutoFocus,
  focusCloseOnOpen = false,
}: {
  device: SpecPayload;
  compareSelected: boolean;
  compareDisabled: boolean;
  onToggleCompare: () => void;
  onCloseAutoFocus?: React.ComponentProps<typeof DialogContent>["onCloseAutoFocus"];
  /* Enrichment hand-off only: the close button Radix renders after the
     children is not the first focusable here (section nav is), so an
     enrichment success explicitly lands focus on it instead. */
  focusCloseOnOpen?: boolean;
}) => {
  const reduceMotion = useReducedMotion();
  const sections = Object.entries(device.specifications ?? {}).filter(
    ([, data]) => Object.keys(data ?? {}).length > 0
  );
  const keyFacts = getKeyFacts(device);
  const sourceUrl = device.source_url?.trim() ?? "";
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [shareCopied, setShareCopied] = useState(false);
  const shareTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (shareTimerRef.current !== null) clearTimeout(shareTimerRef.current);
    };
  }, []);

  const handleShare = useCallback(async () => {
    const devId = payloadDevId(device);
    const params = new URLSearchParams();
    if (devId && /^\d{1,10}$/.test(devId)) params.set("device", devId);
    if (device.matched_device?.trim()) params.set("name", device.matched_device.trim());
    const url = `${window.location.origin}/specs?${params.toString()}`;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: `${device.matched_device} specifications`,
          url,
        });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setShareCopied(true);
      if (shareTimerRef.current !== null) clearTimeout(shareTimerRef.current);
      shareTimerRef.current = setTimeout(() => setShareCopied(false), 2000);
    } catch {
      // Clipboard unavailable (insecure context or permission denied).
    }
  }, [device]);

  // Scroll only the dialog's own container (not the page behind it), landing
  // below the pinned section nav (row 44px + py-3 = 68px, plus 8px breathing).
  const jumpTo = (i: number) => {
    const container = scrollRef.current;
    const target = container?.querySelector<HTMLElement>(`#spec-sec-${i}`);
    if (!container || !target) return;
    const top =
      target.getBoundingClientRect().top -
      container.getBoundingClientRect().top +
      container.scrollTop -
      SHEET_JUMP_OFFSET;
    container.scrollTo({
      top: Math.max(top, 0),
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  };

  return (
    <DialogContent
      ref={contentRef}
      onCloseAutoFocus={onCloseAutoFocus}
      onOpenAutoFocus={
        focusCloseOnOpen
          ? (event) => {
              event.preventDefault();
              const root = contentRef.current;
              if (!root) return;
              const buttons = [...root.querySelectorAll<HTMLButtonElement>("button")];
              const closeButton =
                buttons.find((b) => b.textContent?.trim() === "Close") ??
                buttons[buttons.length - 1];
              (closeButton ?? root).focus({ preventScroll: true });
            }
          : undefined
      }
      className={cn(
        "flex h-[100dvh] max-h-[100dvh] w-full max-w-none flex-col gap-0 overflow-hidden rounded-none border-0 bg-surface-container-low p-0 shadow-2xl sm:mx-auto sm:h-auto sm:max-h-[92dvh] sm:w-[94vw] sm:rounded-[28px] lg:max-w-6xl",
        DIALOG_CHROME
      )}
    >
      <DialogTitle className="sr-only">{device.matched_device} specifications</DialogTitle>

      {/* Pinned slim header: brand + device name stay in view while scrolling. */}
      <div className="shrink-0 border-b border-outline-variant/40 px-4 pb-3 pt-3 pr-16 sm:px-6 sm:pr-20">
        <p className="m3-label-medium leading-4 text-on-surface-variant">{getBrand(device.matched_device)}</p>
        {/* The sr-only DialogTitle above is the heading; this is its visual echo. */}
        <p title={device.matched_device} className="m3-headline-small m3-headline-small-emphasized mt-0.5 truncate">
          {device.matched_device}
        </p>
      </div>

      {/* Pinned header block: image well beside the key-facts strip (present
          fields only) in a tonal inset. The well is compact and centered
          above the facts on phones, 176px wide on desktop, and drops out
          at short landscape heights so the scroll region keeps its room. */}
      <div className="shrink-0 border-b border-outline-variant/40 px-4 pb-3 pt-3 sm:px-6">
        <div className="flex flex-col items-center gap-3 sm:flex-row sm:gap-5">
          <DeviceImage
            device={device}
            className="h-24 w-32 shrink-0 sm:h-[132px] sm:w-[176px] [@media(max-height:520px)]:hidden"
          />
          {keyFacts.length > 0 && (
            <div className="min-w-0 w-full flex-1 self-center rounded-[16px] bg-surface-container px-3 py-0.5 sm:px-4 sm:py-2">
              <dl className="divide-y divide-outline-variant/15 min-[560px]:hidden">
                {keyFacts.map((fact) => (
                  <div key={fact.label} className="flex items-baseline justify-between gap-4 py-1.5 text-[13px] leading-5">
                    <dt className="shrink-0 text-on-surface-variant">{fact.label}</dt>
                    <dd title={fact.value} className="min-w-0 truncate text-right font-medium tabular-nums">
                      {fact.value}
                    </dd>
                  </div>
                ))}
              </dl>
              <dl className="hidden grid-cols-3 gap-4 py-1 min-[560px]:grid">
                {keyFacts.map((fact) => (
                  <div key={fact.label} className="min-w-0">
                    <dt className="m3-label-medium leading-4 text-on-surface-variant">{fact.label}</dt>
                    <dd title={fact.value} className="mt-0.5 truncate text-[14px] font-medium leading-5 tabular-nums">
                      {fact.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </div>
      </div>

      {/* Pinned section nav. Sits outside the scroll region; the 76px jump
          offset above accounts for this row (44px chips + py-3 + 8px). */}
      {sections.length > 2 && (
        <nav
          aria-label="Spec sections"
          className="fade-edge-x shrink-0 overflow-x-auto border-b border-outline-variant/40 bg-surface-container-low px-4 py-3 [scrollbar-width:none] sm:px-6 [&::-webkit-scrollbar]:hidden"
        >
          <div className="flex gap-2">
            {sections.map(([section], i) => (
              <button
                key={section}
                onClick={() => jumpTo(i)}
                className={cn(
                  "inline-flex h-11 shrink-0 items-center rounded-full bg-surface-container px-3.5 text-[13px] font-medium text-on-surface-variant transition-colors duration-200 ease-out motion-reduce:transition-none active:bg-on-surface/[0.08] [@media(hover:hover)]:hover:bg-surface-container-high [@media(hover:hover)]:hover:text-on-surface",
                  FOCUS
                )}
              >
                {section}
              </button>
            ))}
          </div>
        </nav>
      )}

      {/* The one scroll region: flat definition groups only. */}
      <div ref={scrollRef} className="custom-scrollbar min-h-0 flex-1 overflow-y-auto">
        <motion.div
          key={deviceKey(device)}
          initial={reduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={DASH_MOTION.effects}
          className={cn("space-y-7 px-4 pb-8 sm:px-6", sections.length > 2 ? "pt-4" : "pt-5")}
        >
          {sections.length === 0 ? (
            <p className="rounded-[16px] bg-surface-container p-4 text-[14px] text-on-surface-variant">
              No specifications were listed for this device.
            </p>
          ) : (
            sections.map(([section, data], i) => (
              <section key={section} id={`spec-sec-${i}`} className="scroll-mt-[76px]">
                <div className="flex items-center gap-2 text-on-surface-variant">
                  <SectionIcon section={section} size={17} />
                  <h3 className="font-display text-[16px] font-bold text-on-surface">{section}</h3>
                </div>
                <dl className="mt-1 divide-y divide-outline-variant/10">
                  {Object.entries(data).map(([key, value]) => (
                    <div
                      key={key}
                      className="grid gap-0.5 py-1 text-[14px] sm:grid-cols-[150px_1fr] sm:gap-6"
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
        </motion.div>
      </div>

      {/* Pinned actions. Always reachable, including short landscape heights. */}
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
            className={cn(compareSelected ? BTN_TONAL : BTN_FILLED, "h-12 min-w-0 flex-1 px-3 sm:flex-none sm:px-5")}
          >
            {compareSelected ? <Symbol name="check" size={16} /> : <Symbol name="add" size={16} />}
            <span className="truncate">{compareSelected ? "Added to compare" : "Add to compare"}</span>
          </button>
          {sourceUrl && isGsmarenaHttpsHref(sourceUrl) && (
            <a
              href={sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(BTN_OUTLINED, "h-12 min-w-0 flex-1 px-3 sm:flex-none sm:px-5")}
            >
              <span className="truncate">GSMArena</span>
              <Symbol name="open_in_new" size={14} className="shrink-0" />
            </a>
          )}
          <button
            type="button"
            onClick={() => void handleShare()}
            aria-label={shareCopied ? "Link copied" : `Share ${device.matched_device}`}
            title={shareCopied ? "Link copied" : "Share link"}
            className={cn(
              BTN_TONAL,
              "h-12 shrink-0 px-3 sm:px-4",
              shareCopied ? "text-primary-ink" : "w-12 sm:w-auto"
            )}
          >
            <Symbol name={shareCopied ? "check" : "share"} size={18} />
            <span className={cn(shareCopied ? "inline" : "hidden sm:inline")}>
              {shareCopied ? "Copied" : "Share"}
            </span>
          </button>
        </div>
      </div>
    </DialogContent>
  );
};

/* Datasheet loading skeleton. Mirrors the sheet geometry (image well plus
   tonal facts inset, pinned nav chips, flat definition rows at the new
   halved row padding) so the loading state occupies the same shape as
   the sheet that replaces it. */
export const SpecDetailsSkeleton = ({ name }: { name: string }) => (
  <>
    <p className="sr-only">Loading specifications for {name}</p>
    <div aria-hidden="true">
      <div className="border-b border-outline-variant/40 px-4 pb-3 pt-3 sm:px-6">
        <div className="flex flex-col items-center gap-3 sm:flex-row sm:gap-5">
          <div className="h-24 w-32 shrink-0 rounded-[16px] bg-surface-container-high sm:h-[132px] sm:w-[176px] [@media(max-height:520px)]:hidden" />
          <div className="w-full min-w-0 flex-1 self-center rounded-[16px] bg-surface-container px-3 py-0.5 sm:px-4 sm:py-2">
            <div className="divide-y divide-outline-variant/15 min-[560px]:hidden">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center justify-between gap-4 py-1.5">
                  <div className="h-4 w-16 rounded-full bg-surface-container-high" />
                  <div className="h-4 w-24 rounded-full bg-surface-container-high" />
                </div>
              ))}
            </div>
            <div className="hidden grid-cols-3 gap-4 py-1 min-[560px]:grid">
              {[0, 1, 2].map((i) => (
                <div key={i} className="min-w-0">
                  <div className="h-4 w-1/2 rounded-full bg-surface-container-high" />
                  <div className="mt-0.5 h-5 w-full rounded-full bg-surface-container-high" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="flex gap-2 overflow-hidden border-b border-outline-variant/40 px-4 py-3 sm:px-6">
        {[96, 128, 80].map((w, i) => (
          <div
            key={i}
            style={{ width: w }}
            className="h-11 shrink-0 rounded-full bg-surface-container"
          />
        ))}
      </div>
      <div className="space-y-7 px-4 pb-8 pt-4 sm:px-6">
        {[0, 1].map((s) => (
          <div key={s}>
            <div className="h-5 w-32 rounded-full bg-surface-container-high" />
            <div className="mt-1 divide-y divide-outline-variant/10">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="flex items-center justify-between gap-4 py-1">
                  <div className="h-4 w-24 rounded-full bg-surface-container-high" />
                  <div className="h-4 w-2/5 rounded-full bg-surface-container-high" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  </>
);

/* Enrichment dialog. Loads a full spec sheet for an index row on demand.
   One dialog root across loading, error, and suggestion states; it never
   renders specs and never offers compare. Success hands off to
   SpecDetailsDialog. The device header stays pinned across every state, so
   a state swap only replaces the body under it (effects preset). */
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
  const reduceMotion = useReducedMotion();
  const title =
    status === "error"
      ? "Could not load specifications"
      : status === "suggestion"
        ? `No exact match for ${entry.name}`
        : `${entry.name} specifications`;
  const safeSourceUrl = sourceUrl && isGsmarenaHttpsHref(sourceUrl) ? sourceUrl : "";
  return (
    <DialogContent
      onCloseAutoFocus={onCloseAutoFocus}
      className={cn(
        "flex h-[100dvh] max-h-[100dvh] w-full max-w-none flex-col gap-0 overflow-hidden rounded-none border-0 bg-surface-container-low p-0 shadow-2xl sm:mx-auto sm:h-auto sm:max-h-[92dvh] sm:w-[94vw] sm:rounded-[28px] lg:max-w-6xl",
        DIALOG_CHROME
      )}
    >
      <DialogTitle className="sr-only">{title}</DialogTitle>

      <div className="shrink-0 border-b border-outline-variant/40 px-4 pb-3 pt-3 pr-16 sm:px-6 sm:pr-20">
        <p className="m3-label-medium leading-4 text-on-surface-variant">{getBrand(entry.name)}</p>
        <p title={entry.name} className="m3-headline-small m3-headline-small-emphasized mt-0.5 truncate">{entry.name}</p>
      </div>

      <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto">
        {status === "loading" ? (
          <SpecDetailsSkeleton name={entry.name} />
        ) : (
          <motion.div
            key={status}
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={DASH_MOTION.effects}
            className="px-4 py-6 sm:px-6 sm:py-8"
          >
            <div className="max-w-2xl">
              {status === "error" ? (
                <>
                  <p className="m3-headline-small m3-headline-small-emphasized text-balance">
                    Could not load specifications
                  </p>
                  <p className="mt-2 max-w-xl text-[14px] leading-relaxed text-on-surface-variant">
                    {`Check your connection and try again. ${entry.name} is still listed in the index.`}
                  </p>
                  <div className="mt-5 flex flex-wrap gap-2">
                    <button onClick={onRetry} className={cn(BTN_FILLED, "h-12 px-6")}>
                      <Symbol name="refresh" size={16} />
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
                        <Symbol name="open_in_new" size={14} />
                      </a>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <p className="m3-headline-small m3-headline-small-emphasized text-balance">
                    No exact match
                  </p>
                  <p className="mt-2 text-[14px] leading-relaxed text-on-surface-variant">
                    Try one of these devices.
                  </p>
                  <div className="mt-4 space-y-2">
                    {(suggestions ?? []).map((s) => (
                      <button
                        key={`${s.model}|${s.name}`}
                        onClick={() => onOpenSuggestion(s)}
                        className={cn(
                          "flex min-h-12 w-full items-center rounded-[16px] bg-surface-container px-4 py-2.5 text-left transition-colors duration-200 ease-out motion-reduce:transition-none active:bg-on-surface/[0.08] [@media(hover:hover)]:hover:bg-surface-container-high",
                          FOCUS
                        )}
                      >
                        <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-on-surface">
                          {s.name}
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </motion.div>
        )}
      </div>
    </DialogContent>
  );
};

/* Compare geometry. The label column is frozen; device columns are at
   least 220px. The device header band is a fixed height (py-2 wrapper
   around 200px cells) so section headers can stick at exactly the band
   height: wrapper 8px + cell 200px + wrapper 8px = 216px. Keep the
   h-[200px] cells, the slot card, and the top-[216px] section headers
   in step when this changes. */
const COMPARE_LABEL_W = 180;
const COMPARE_COL_W = 220;
const COMPARE_GAP = 12;
const COMPARE_SLOT_W = 240;
const COMPARE_HEADER_BAND_H = 216;

/* Compare dialog. Pinned header (segmented All specs / Differences only
   control), a two-axis contained scroll body, and a pinned footer.
   Inside the scroll body the spec label column (180px) is frozen at the
   left edge while device columns swipe past it; the device header row
   sticks to the top and each section header sticks under it. Differing
   values carry a tonal primary-container highlight computed by
   buildCompareRows. When the parent passes searchDevices and
   onAddDevice, a trailing add-device column joins the same horizontal
   scroll with an internal debounce; it hides at MAX_COMPARE devices. */
export const CompareDialog = ({
  devices,
  diffOnly,
  setDiffOnly,
  onRemove,
  onClear,
  onCloseAutoFocus,
  onAddDevice,
  searchDevices,
}: {
  devices: SpecPayload[];
  diffOnly: boolean;
  setDiffOnly: (v: boolean) => void;
  onRemove: (device: SpecPayload) => void;
  onClear: () => void;
  onCloseAutoFocus?: React.ComponentProps<typeof DialogContent>["onCloseAutoFocus"];
  /* Additive, optional: when both are present and fewer than MAX_COMPARE
     devices are compared, the trailing column offers device search. The
     parent owns the max-3 rule; the dialog also hides the slot at 3. */
  onAddDevice?: (payload: SpecPayload) => void;
  searchDevices?: (q: string) => Promise<SpecPayload[]>;
}) => {
  // Stable landing spot when a remove button unmounts itself: without
  // this, focus falls to <body> while the dialog is still open.
  const diffToggleRef = useRef<HTMLButtonElement>(null);
  const reduceMotion = useReducedMotion();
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

  const showAddSlot = Boolean(onAddDevice && searchDevices) && devices.length < MAX_COMPARE;

  /* Add-device search: internal 250ms debounce, stale responses dropped
     by request id (the searchDevices signature carries no AbortSignal,
     so the controller is the guard the dialog controls). */
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SpecPayload[]>([]);
  const [searchedQuery, setSearchedQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const requestRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const runSearch = useCallback(
    async (q: string) => {
      if (!searchDevices) return;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const id = ++requestRef.current;
      setSearching(true);
      setSearchError(false);
      try {
        const found = await searchDevices(q);
        if (controller.signal.aborted || requestRef.current !== id) return;
        setResults(Array.isArray(found) ? found : []);
        setSearchedQuery(q);
      } catch {
        if (controller.signal.aborted || requestRef.current !== id) return;
        setSearchError(true);
        setResults([]);
        setSearchedQuery(q);
      } finally {
        if (requestRef.current === id && !controller.signal.aborted) setSearching(false);
      }
    },
    [searchDevices]
  );

  useEffect(() => {
    if (!showAddSlot) return;
    const q = query.trim();
    if (!q) {
      abortRef.current?.abort();
      requestRef.current += 1;
      setResults([]);
      setSearchedQuery("");
      setSearchError(false);
      setSearching(false);
      return;
    }
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      void runSearch(q);
    }, 250);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [query, showAddSlot, runSearch]);

  useEffect(
    () => () => {
      abortRef.current?.abort();
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    []
  );

  const handleSelect = (payload: SpecPayload) => {
    onAddDevice?.(payload);
    abortRef.current?.abort();
    requestRef.current += 1;
    if (timerRef.current) clearTimeout(timerRef.current);
    setQuery("");
    setResults([]);
    setSearchedQuery("");
    setSearchError(false);
    setSearching(false);
  };

  const visibleResults = results.filter(
    (r) => !devices.some((d) => deviceKey(d) === deviceKey(r))
  );

  const template = `${COMPARE_LABEL_W}px repeat(${devices.length}, minmax(${COMPARE_COL_W}px, 1fr))`;
  const tableMinWidth =
    COMPARE_LABEL_W + devices.length * COMPARE_COL_W + devices.length * COMPARE_GAP;
  const totalMinWidth = tableMinWidth + (showAddSlot ? COMPARE_GAP + COMPARE_SLOT_W : 0);

  return (
    <DialogContent
      onCloseAutoFocus={onCloseAutoFocus}
      className={cn(
        "flex h-[100dvh] max-h-[100dvh] w-full max-w-none flex-col gap-0 overflow-hidden rounded-none border-0 bg-surface-container-low p-0 shadow-2xl sm:mx-auto sm:h-auto sm:max-h-[92dvh] sm:w-[96vw] sm:max-w-6xl sm:rounded-[28px]",
        DIALOG_CHROME
      )}
    >
      <DialogTitle className="sr-only">Compare devices</DialogTitle>

      <div className="shrink-0 border-b border-outline-variant/40 px-4 pb-3 pt-3 pr-16 sm:px-6 sm:pr-20">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-3">
          <div className="min-w-0 flex-1">
            {/* The sr-only DialogTitle above is the heading; this is its visual echo. */}
            <p className="m3-headline-small m3-headline-small-emphasized">Compare devices</p>
            <p className="mt-0.5 text-[14px] tabular-nums text-on-surface-variant">
              {diffCount} spec{diffCount === 1 ? "" : "s"} differ
            </p>
          </div>
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <div
              role="group"
              aria-label="Spec filter"
              className="flex flex-1 items-center gap-1 rounded-full bg-surface-container p-1 sm:flex-none"
            >
              <button
                ref={diffToggleRef}
                onClick={() => setDiffOnly(false)}
                aria-pressed={!diffOnly}
                className={cn(
                  "inline-flex h-11 flex-1 items-center justify-center rounded-full px-4 text-[14px] font-medium transition-colors duration-200 ease-out motion-reduce:transition-none sm:flex-none",
                  FOCUS,
                  !diffOnly
                    ? "bg-secondary-container text-on-secondary-container"
                    : "text-on-surface-variant [@media(hover:hover)]:hover:text-on-surface"
                )}
              >
                All specs
              </button>
              <button
                onClick={() => setDiffOnly(true)}
                aria-pressed={diffOnly}
                className={cn(
                  "inline-flex h-11 flex-1 items-center justify-center rounded-full px-4 text-[14px] font-medium transition-colors duration-200 ease-out motion-reduce:transition-none sm:flex-none",
                  FOCUS,
                  diffOnly
                    ? "bg-secondary-container text-on-secondary-container"
                    : "text-on-surface-variant [@media(hover:hover)]:hover:text-on-surface"
                )}
              >
                Differences only
              </button>
            </div>
            <button onClick={onClear} className={cn(BTN_TEXT, "h-11 shrink-0 px-4 [@media(hover:hover)]:hover:bg-error/10 [@media(hover:hover)]:hover:text-error")}>
              <Symbol name="delete" size={15} />
              Clear
            </button>
          </div>
        </div>
      </div>

      {/* Two-axis contained scroll: horizontal swipe stays inside the
          dialog, the label column freezes at the left edge, and the
          device header plus section headers stick vertically. */}
      <div className="custom-scrollbar min-h-0 flex-1 overflow-auto">
        <div
          className="flex min-w-full items-stretch px-4 pb-6 sm:px-6"
          style={{ minWidth: totalMinWidth }}
        >
          <div className="min-w-0 flex-1" style={{ minWidth: tableMinWidth }}>
            {/* Sticky device header band, fixed height COMPARE_HEADER_BAND_H. */}
            <div
              className="sticky top-0 z-20 grid bg-surface-container-low py-2"
              style={{ gridTemplateColumns: template, columnGap: COMPARE_GAP }}
            >
              <div
                aria-hidden="true"
                className="sticky left-4 z-30 h-[200px] border-r border-outline-variant/30 bg-surface-container-low sm:left-6"
              />
              {devices.map((d, i) => (
                <motion.div
                  key={deviceKey(d)}
                  initial={reduceMotion ? false : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ ...DASH_MOTION.effects, delay: reduceMotion ? 0 : i * 0.04 }}
                  className="relative h-[200px] min-w-0 rounded-[16px] bg-surface-container p-3 text-center"
                >
                  <button
                    onClick={() => {
                      onRemove(d);
                      // Land on the segmented control: at 2 devices the
                      // parent closes the dialog and its onCloseAutoFocus
                      // returns focus; above that the dialog stays open.
                      diffToggleRef.current?.focus();
                    }}
                    aria-label={`Remove ${d.matched_device} from compare`}
                    className={cn(
                      "absolute right-1.5 top-1.5 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-surface-container-high text-on-surface-variant transition-colors duration-200 ease-out motion-reduce:transition-none active:bg-error/20 [@media(hover:hover)]:hover:bg-error/15 [@media(hover:hover)]:hover:text-error",
                      FOCUS
                    )}
                  >
                    <Symbol name="close" size={16} />
                  </button>
                  <DeviceImage decorative device={d} className="mx-auto h-28 w-full max-w-[140px] !p-2.5" />
                  <p title={d.matched_device} className="mt-1.5 line-clamp-2 min-h-[36px] text-[13px] font-medium leading-snug">
                    {d.matched_device}
                  </p>
                  <p className="mt-0.5 truncate text-[12px] leading-4 text-on-surface-variant">
                    {getBrand(d.matched_device)}
                  </p>
                </motion.div>
              ))}
            </div>

            <motion.div
              key={diffOnly ? "diff" : "all"}
              initial={reduceMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={DASH_MOTION.effects}
            >
              {visibleGroups.length === 0 ? (
                <div className="mt-4 rounded-[16px] bg-surface-container p-6 text-center text-[14px] text-on-surface-variant">
                  These devices match on every listed spec.
                </div>
              ) : (
                visibleGroups.map((g) => (
                  <section key={g.section} className="mt-3 grid" style={{ gridTemplateColumns: template, columnGap: COMPARE_GAP }}>
                    <div
                      className="sticky z-10 flex items-center gap-2 bg-surface-container-low py-2 text-on-surface-variant"
                      style={{ gridColumn: "1 / -1", top: COMPARE_HEADER_BAND_H }}
                    >
                      <SectionIcon section={g.section} size={17} />
                      <h3 className="font-display text-[16px] font-bold text-on-surface">{g.section}</h3>
                    </div>
                    {g.rows.map((r) => (
                      <div key={`${g.section}-${r.key}`} className="contents">
                        <div className="sticky left-4 z-[5] min-w-0 border-r border-t border-outline-variant/30 bg-surface-container-low px-2 py-1.5 text-[14px] text-on-surface-variant sm:left-6">
                          {r.key}
                        </div>
                        {r.values.map((v, i) => (
                          <div
                            key={i}
                            className={cn(
                              "min-w-0 border-t border-outline-variant/10 px-2 py-1.5 text-[14px] leading-relaxed tabular-nums",
                              v === "Not listed" && "text-on-surface-variant",
                              r.differs && "rounded-[16px] border-transparent bg-primary-container/15 font-medium text-on-surface"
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
            </motion.div>
          </div>

          {showAddSlot && (
            <aside
              aria-label="Add a device"
              className="ml-3 shrink-0"
              style={{ width: COMPARE_SLOT_W }}
            >
              <div className="sticky top-0 z-20 bg-surface-container-low py-2">
                <div className="h-[200px] rounded-[16px] bg-surface-container p-3">
                  <p className="m3-title-small m3-title-small-emphasized">Add device</p>
                  <div className="relative mt-3">
                    <Symbol
                      name="search"
                      size={16}
                      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant"
                    />
                    <input
                      type="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Search devices"
                      enterKeyHint="search"
                      autoComplete="off"
                      spellCheck={false}
                      aria-label="Search devices to add to compare"
                      className={cn(
                        "h-11 w-full rounded-full bg-surface-container-high pl-10 pr-3 text-[14px] text-on-surface outline-none transition-shadow duration-200 ease-out placeholder:text-on-surface-variant/70 focus:ring-2 focus:ring-primary motion-reduce:transition-none [&::-webkit-search-cancel-button]:hidden",
                        FOCUS
                      )}
                    />
                  </div>
                  <p className="mt-3 text-[13px] leading-5 text-on-surface-variant">
                    Search by name, then tap a result to add it.
                  </p>
                </div>
              </div>

              <div aria-live="polite" className="space-y-2 pb-2 pt-1">
                {searching ? (
                  <p className="px-1 py-2 text-[13px] text-on-surface-variant">Searching...</p>
                ) : searchError ? (
                  <>
                    <p className="px-1 py-2 text-[13px] leading-5 text-on-surface-variant">
                      Could not search devices.
                    </p>
                    <button
                      onClick={() => void runSearch(query.trim())}
                      className={cn(BTN_TEXT, "h-11 px-4")}
                    >
                      <Symbol name="refresh" size={15} />
                      Try again
                    </button>
                  </>
                ) : visibleResults.length > 0 ? (
                  visibleResults.map((payload) => {
                    const chip = getChipSummary(payload);
                    const specLine = chip && chip !== "Not listed" ? chip : getBrand(payload.matched_device);
                    return (
                      <button
                        key={`${deviceKey(payload)}|${payload.matched_device}`}
                        onClick={() => handleSelect(payload)}
                        aria-label={`Add ${payload.matched_device} to compare`}
                        className={cn(
                          "flex min-h-11 w-full items-center gap-2.5 rounded-[16px] bg-surface-container px-2.5 py-2 text-left transition-colors duration-200 ease-out motion-reduce:transition-none active:bg-on-surface/[0.08] [@media(hover:hover)]:hover:bg-surface-container-high",
                          FOCUS
                        )}
                      >
                        <DeviceImage decorative device={payload} className="h-11 w-11 shrink-0 !p-1.5" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-medium leading-snug text-on-surface">
                            {payload.matched_device}
                          </span>
                          <span title={specLine} className="mt-0.5 block truncate text-[12px] leading-4 text-on-surface-variant">
                            {specLine}
                          </span>
                        </span>
                      </button>
                    );
                  })
                ) : query.trim() && searchedQuery === query.trim() ? (
                  <p className="px-1 py-2 text-[13px] leading-5 text-on-surface-variant">
                    No devices found.
                  </p>
                ) : null}
              </div>
            </aside>
          )}
        </div>
      </div>

      {/* Pinned footer: compare count and close. */}
      <div className="shrink-0 border-t border-outline-variant/40 bg-surface-container px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-6">
        <div className="flex items-center gap-3">
          <p className="min-w-0 flex-1 truncate text-[14px] tabular-nums text-on-surface-variant">
            Comparing {devices.length} device{devices.length === 1 ? "" : "s"}
          </p>
          <DialogClose asChild>
            <button className={cn(BTN_FILLED, "h-12 px-5")}>Close</button>
          </DialogClose>
        </div>
      </div>
    </DialogContent>
  );
};
