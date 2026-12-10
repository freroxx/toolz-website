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

/**
 * One catalog row: accent icon chip, name, two-line description, and the
 * functional chips only (network behavior, beta). The root is a native
 * toggle button sized to its grid cell (`h-full w-full`, no fixed width)
 * so the same row fills a full-width list row or a tablet two-column cell.
 * The trailing check slot is reserved when unselected so selecting a row
 * pops the badge in place instead of reflowing the name/description.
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
      className={`group relative flex h-full min-h-[76px] w-full min-w-0 items-start gap-3 rounded-[24px] p-3.5 text-left transition-[background-color,color,border-radius] duration-200 active:rounded-[16px] motion-reduce:transition-none focus-visible:outline-offset-[-3px] sm:p-4 ${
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
        className="grid h-11 w-11 shrink-0 place-items-center rounded-[16px] transition-[border-radius] duration-200 group-active:rounded-[12px] motion-reduce:transition-none"
        style={{
          background: `${tool.accent}22`,
          color: tool.accent,
        }}
      >
        <Symbol name={tool.icon} size={20} filled={selected} />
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
          className={`m3-body-medium mt-1 block line-clamp-2 ${
            selected ? "" : "text-on-surface-variant"
          }`}
        >
          {description}
        </span>
        <span className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span
            className="m3-label-small m3-label-small-emphasized inline-flex items-center gap-1 rounded-full px-2 py-0.5"
            style={
              selected
                ? SELECTED_CHIP_STYLE
                : {
                    background: "hsl(var(--md-surface-container-high))",
                    color: "hsl(var(--md-on-surface-variant))",
                  }
            }
          >
            <Symbol
              name={tool.requiresNetwork ? "wifi" : "wifi_off"}
              size={12}
              filled={!tool.requiresNetwork}
            />
            {tool.requiresNetwork ? "Connects on tap" : "Offline"}
          </span>
          {tool.beta && (
            <span
              className="m3-label-small m3-label-small-emphasized inline-flex shrink-0 items-center rounded-full px-2 py-0.5"
              style={selected ? SELECTED_CHIP_STYLE : BETA_CHIP_STYLE}
            >
              Beta
            </span>
          )}
        </span>
      </span>
      {selected ? (
        <m.span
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
 * Reading pane for the selected tool. Tonal steps carry the separation
 * (surface-container card on the page surface, container-low insets inside
 * it), with no border outlining the card. The swap is opacity-only: a content
 * replacement is an effects change, not spatial movement, and the page
 * mounts this pane at two breakpoints behind CSS visibility, so a
 * y-translation would only ever be seen by one instance while the other
 * animates invisibly. The root key remounts the motion node per tool.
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

  return (
    <m.div
      key={tool.slug}
      initial={reduceMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ opacity: DASH_MOTION.fastEffects }}
      className="rounded-[28px] p-5 sm:p-6"
      style={{
        background: "hsl(var(--md-surface-container))",
      }}
    >
      <div className="flex items-start gap-4">
        <span
          className="grid h-14 w-14 shrink-0 place-items-center rounded-[16px]"
          style={{
            background: `${tool.accent}22`,
            color: tool.accent,
          }}
        >
          <Symbol name={tool.icon} size={28} filled />
        </span>
        <div className="min-w-0 flex-1">
          <Heading className="m3-title-large m3-title-large-emphasized min-w-0 text-balance text-on-surface">
            {tool.name}
          </Heading>
          <p className="m3-body-medium mt-1 text-on-surface-variant">{tool.categoryName}</p>
        </div>
      </div>

      <p className="m3-body-large mt-5 max-w-2xl text-pretty text-on-surface-variant">
        {description}
      </p>

      <div className="mt-5 flex gap-3 rounded-[20px] bg-surface-container-low p-4">
        <Symbol
          name={tool.requiresNetwork ? "wifi" : "wifi_off"}
          size={20}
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
          className="mt-3 rounded-[20px] p-4"
          style={{
            background: "hsl(var(--md-tertiary-container) / 0.45)",
            color: "hsl(var(--md-on-tertiary-container))",
          }}
        >
          <p className="m3-body-medium">
            Flagged beta in the synced catalog, so treat this one as still settling.
          </p>
        </div>
      )}

      {docLink && (
        <div className="mt-4">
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
        <div className="mt-6">
          <h3 className="m3-title-small m3-title-small-emphasized text-on-surface">
            More in {tool.categoryName}
          </h3>
          <div className="mt-2.5 grid gap-1.5">
            {siblings.map((sib) => (
              <button
                key={sib.slug}
                type="button"
                onClick={() => onSelectSibling(sib)}
                className="flex min-h-[44px] min-w-0 items-center gap-3 rounded-[16px] bg-surface-container-low px-3 py-2 text-left text-on-surface transition-[background-color,transform,border-radius] duration-150 active:scale-[0.99] active:rounded-[12px] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-offset-[-3px] [@media(hover:hover)]:hover:bg-surface-container-high"
              >
                <span
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px]"
                  style={{ background: `${sib.accent}22`, color: sib.accent }}
                >
                  <Symbol name={sib.icon} size={16} />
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
                  size={16}
                  filled={!sib.requiresNetwork}
                  className="shrink-0 text-on-surface-variant"
                />
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-6">
        <Link
          to="/downloads"
          className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full px-5 py-3 no-underline transition-[transform,border-radius,filter] duration-150 active:scale-[0.98] active:rounded-[16px] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-offset-[-3px] [@media(hover:hover)]:hover:brightness-[1.06]"
          style={{
            background: "hsl(var(--md-primary))",
            color: "hsl(var(--md-on-primary))",
          }}
        >
          <Symbol name="download" size={18} filled />
          <span className="m3-label-large m3-label-large-emphasized">Get Toolz for Android</span>
        </Link>
        <p className="m3-body-small mt-2.5 text-center text-on-surface-variant">
          Toolz v{appManifest.app.versionName} · {androidVersionLabel(appManifest.app.minSdk)}
        </p>
      </div>
    </m.div>
  );
}

export default ToolRow;
