import { Link } from "react-router-dom";
import { m, useReducedMotion } from "framer-motion";
import { Symbol } from "@/components/ui/Symbol";
import { DASH_MOTION, PRESS_SPRING } from "@/lib/motion";
import { androidVersionLabel, appManifest, type Tool } from "@/lib/tools-catalog";

export interface ToolRowTool extends Tool {
  categoryId: string;
  categoryName: string;
}

export interface ToolDocLink {
  slug: string;
  title: string;
}

export interface ToolRowProps {
  tool: ToolRowTool;
  description: string;
  selected: boolean;
  onSelect: (tool: ToolRowTool) => void;
}

export interface ToolDetailPaneProps {
  tool: ToolRowTool;
  description: string;
  docLink: ToolDocLink | null;
  siblings: ToolRowTool[];
  onSelectSibling: (tool: ToolRowTool) => void;
  headingTag: "h2" | "h3";
}

// Beta stays on the tertiary tonal step it has always used here, halved so it
// reads as a quiet status ledger entry instead of a second accent. On the
// primary-container selected fill every chip collapses to the same halved
// on-primary-container overlay, so the selected fill is the only loud surface.
const BETA_CHIP_STYLE = {
  background: "hsl(var(--md-tertiary-container) / 0.5)",
  color: "hsl(var(--md-on-tertiary-container))",
} as const;

const SELECTED_CHIP_STYLE = {
  background: "hsl(var(--md-on-primary-container) / 0.16)",
} as const;

// The network chip is the flagship chip, present on every row, so it takes
// the strongest neutral tonal step (surface-container-highest with on-surface
// text) instead of blending into the resting row surface.
const NETWORK_CHIP_STYLE = {
  background: "hsl(var(--md-surface-container-highest))",
  color: "hsl(var(--md-on-surface))",
} as const;

/**
 * One catalog row: a large tactile surface (80px minimum, 24px corners
 * morphing to 16px while pressed) carrying the accent icon chip, name,
 * two-line description, and the functional chips only (network behavior,
 * beta). The root is a native toggle button sized to its grid cell
 * (`h-full w-full`, no fixed width) so the same row fills a full-width list
 * row or a tablet two-column cell. Selecting fills the whole row with
 * primary-container, fills the icon glyph, and pops the check badge into
 * its reserved 24px slot so nothing reflows.
 */
export function ToolRow({ tool, description, selected, onSelect }: ToolRowProps): JSX.Element {
  const reduceMotion = useReducedMotion();

  return (
    <m.button
      type="button"
      aria-pressed={selected}
      onClick={() => onSelect(tool)}
      whileTap={reduceMotion ? undefined : { scale: 0.98 }}
      transition={{ scale: PRESS_SPRING }}
      className={`group relative flex h-full min-h-[68px] w-full min-w-0 items-start gap-3 rounded-[24px] px-4 py-3 text-left transition-[background-color,color,border-radius] duration-200 active:rounded-[16px] motion-reduce:transition-none focus-visible:outline-offset-[-3px] ${
        selected
          ? ""
          : "bg-surface-container-low text-on-surface active:bg-surface-container-high [@media(hover:hover)]:hover:bg-surface-container"
      }`}
      style={
        selected
          ? {
              background: "hsl(var(--md-primary-container))",
              color: "hsl(var(--md-on-primary-container))",
            }
          : undefined
      }
    >
      <span
        aria-hidden="true"
        className="grid h-11 w-11 shrink-0 place-items-center rounded-[18px] transition-[border-radius] duration-200 group-active:rounded-[12px] motion-reduce:transition-none"
        style={{
          background: `${tool.accent}22`,
          color: tool.accent,
        }}
      >
        <Symbol name={tool.icon} size={22} filled={selected} />
      </span>
      <span className="min-w-0 flex-1">
        <span
          className={`m3-title-medium block truncate ${
            selected ? "m3-title-medium-emphasized" : ""
          }`}
        >
          {tool.name}
        </span>
        <span
          className={`m3-body-medium mt-1.5 block line-clamp-2 ${
            selected ? "" : "text-on-surface-variant"
          }`}
        >
          {description}
        </span>
        <span className="mt-3 flex flex-wrap items-center gap-2">
          <span
            className="m3-label-small m3-label-small-emphasized inline-flex items-center gap-1.5 rounded-full px-2.5 py-1"
            style={selected ? SELECTED_CHIP_STYLE : NETWORK_CHIP_STYLE}
          >
            <Symbol
              name={tool.requiresNetwork ? "wifi" : "wifi_off"}
              size={13}
              filled={!tool.requiresNetwork}
            />
            {tool.requiresNetwork ? "Connects on tap" : "Offline"}
          </span>
          {tool.beta && (
            <span
              className="m3-label-small m3-label-small-emphasized inline-flex shrink-0 items-center rounded-full px-2.5 py-1"
              style={selected ? SELECTED_CHIP_STYLE : BETA_CHIP_STYLE}
            >
              Beta
            </span>
          )}
        </span>
      </span>
      {selected ? (
        <m.span
          aria-hidden="true"
          initial={reduceMotion ? false : { scale: 0.4, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{
            scale: PRESS_SPRING,
            opacity: DASH_MOTION.fastEffects,
          }}
          className="grid h-6 w-6 shrink-0 place-items-center rounded-full"
          style={{
            background: "hsl(var(--md-primary))",
            color: "hsl(var(--md-on-primary))",
          }}
        >
          <Symbol name="check" size={14} filled />
        </m.span>
      ) : (
        <span aria-hidden="true" className="h-6 w-6 shrink-0" />
      )}
    </m.button>
  );
}

/**
 * Reading pane for the selected tool: one calm tonal card (surface-container,
 * 28px corners, 24px padding) with a large accent chip, the full description
 * at body-large, and tonal insets for the network ledger and beta note.
 * Sibling tools sit in hairline-separated rows below a single divider rule.
 * The root carries no outer margin and no width assumption beyond `w-full`,
 * so the same pane works as a sticky sidebar card, an in-flow tablet block,
 * or full-bleed inside a mobile dialog sheet. The swap is opacity-only via
 * the fast effects preset: a content replacement is an effects change, not
 * spatial movement. The root key remounts the single motion node per tool.
 */
export function ToolDetailPane({
  tool,
  description,
  docLink,
  siblings,
  onSelectSibling,
  headingTag,
}: ToolDetailPaneProps): JSX.Element {
  const reduceMotion = useReducedMotion();
  const Heading = headingTag;
  const headingClass =
    headingTag === "h2"
      ? "m3-headline-small m3-headline-small-emphasized"
      : "m3-title-large m3-title-large-emphasized";

  return (
    <m.div
      key={tool.slug}
      initial={reduceMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ opacity: DASH_MOTION.fastEffects }}
      className="w-full rounded-[28px] bg-surface-container p-6 text-on-surface"
    >
      <div className="flex items-center gap-4">
        <span
          aria-hidden="true"
          className="grid h-16 w-16 shrink-0 place-items-center rounded-[20px]"
          style={{
            background: `${tool.accent}22`,
            color: tool.accent,
          }}
        >
          <Symbol name={tool.icon} size={32} filled />
        </span>
        <div className="min-w-0 flex-1">
          <Heading className={`${headingClass} min-w-0 text-balance [overflow-wrap:anywhere]`}>
            {tool.name}
          </Heading>
          <p className="m3-body-medium mt-1 text-on-surface-variant">{tool.categoryName}</p>
        </div>
      </div>

      <p className="m3-body-large mt-6 max-w-2xl leading-relaxed text-pretty text-on-surface-variant">
        {description}
      </p>

      <div className="mt-6 flex gap-3.5 rounded-[24px] bg-surface-container-low p-5">
        <Symbol
          name={tool.requiresNetwork ? "wifi" : "wifi_off"}
          size={24}
          filled={!tool.requiresNetwork}
          className="mt-0.5 shrink-0 text-on-surface-variant"
        />
        <div className="min-w-0">
          <p className="m3-title-small m3-title-small-emphasized text-on-surface">
            {tool.requiresNetwork ? "Connects on tap" : "Offline"}
          </p>
          <p className="m3-body-medium mt-1 text-on-surface-variant">
            {tool.requiresNetwork
              ? "Connects to the network only when you use it."
              : "Works entirely on your phone, no connection needed."}
          </p>
        </div>
      </div>

      {tool.beta && (
        <div
          className="mt-3 rounded-[24px] p-5"
          style={{
            background: "hsl(var(--md-tertiary-container) / 0.5)",
            color: "hsl(var(--md-on-tertiary-container))",
          }}
        >
          <p className="m3-body-medium">
            Flagged beta in the synced catalog, so treat this one as still settling.
          </p>
        </div>
      )}

      {docLink && (
        <div className="mt-5">
          <Link
            to={`/docs/${docLink.slug}`}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full px-4 py-2 no-underline transition-[background-color,transform,border-radius] duration-150 active:scale-[0.97] active:rounded-[16px] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-offset-[-3px] [@media(hover:hover)]:hover:bg-primary-container"
            style={{ color: "hsl(var(--md-primary))" }}
          >
            <Symbol name="menu_book" size={18} />
            <span className="m3-label-large m3-label-large-emphasized">
              Feature notes for {tool.name}
            </span>
          </Link>
        </div>
      )}

      {siblings.length > 0 && (
        <div className="mt-8">
          <h3 className="m3-title-small m3-title-small-emphasized text-on-surface">
            More in {tool.categoryName}
          </h3>
          <div className="mt-3 divide-y divide-outline-variant/40 border-y border-outline-variant/40">
            {siblings.map((sib) => (
              <button
                key={sib.slug}
                type="button"
                onClick={() => onSelectSibling(sib)}
                className="flex min-h-[52px] w-full min-w-0 items-center gap-3 rounded-[16px] px-2 py-2 text-left text-on-surface transition-[background-color,transform,border-radius] duration-150 active:scale-[0.99] active:rounded-[12px] active:bg-surface-container-low motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-offset-[-3px] [@media(hover:hover)]:hover:bg-surface-container-low"
              >
                <span
                  aria-hidden="true"
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px]"
                  style={{ background: `${sib.accent}22`, color: sib.accent }}
                >
                  <Symbol name={sib.icon} size={20} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="m3-body-medium m3-body-medium-emphasized block truncate">
                    {sib.name}
                  </span>
                  <span className="m3-body-small block truncate text-on-surface-variant">
                    {sib.desc}
                  </span>
                </span>
                {sib.beta && (
                  <span
                    className="m3-label-small m3-label-small-emphasized inline-flex shrink-0 items-center rounded-full px-2 py-0.5"
                    style={BETA_CHIP_STYLE}
                  >
                    Beta
                  </span>
                )}
                <Symbol
                  name={sib.requiresNetwork ? "wifi" : "wifi_off"}
                  size={18}
                  filled={!sib.requiresNetwork}
                  className="shrink-0 text-on-surface-variant"
                />
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-8">
        <Link
          to="/downloads"
          className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-full px-6 py-3 no-underline transition-[transform,border-radius,filter] duration-150 active:scale-[0.98] active:rounded-[20px] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-offset-[-3px] [@media(hover:hover)]:hover:brightness-[1.06]"
          style={{
            background: "hsl(var(--md-primary))",
            color: "hsl(var(--md-on-primary))",
          }}
        >
          <Symbol name="download" size={18} filled />
          <span className="m3-label-large m3-label-large-emphasized">Get Toolz for Android</span>
        </Link>
        <p className="m3-body-small mt-3 text-center text-on-surface-variant">
          Toolz v{appManifest.app.versionName} · {androidVersionLabel(appManifest.app.minSdk)}
        </p>
      </div>
    </m.div>
  );
}

export default ToolRow;
