import { Link } from "react-router-dom";
import { m, useReducedMotion } from "framer-motion";
import { Symbol } from "@/components/ui/Symbol";
import { DASH_MOTION } from "@/lib/motion";
import {
  ExpressiveCard,
  ExpressiveCardButton,
  ExpressiveCircleSelect,
  ExpressiveInfoBanner,
  ExpressiveSectionHeader,
  ExpressiveSettingsRow,
  MorphingStatusPill,
  ToolzExpressiveButton,
  ToolzTonalExpressiveButton,
} from "@/components/toolz";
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

/**
 * One catalog row built on ExpressiveCardButton, MorphingStatusPill, and
 * ExpressiveCircleSelect. Root stays a native button stretched to its grid
 * cell (`h-full w-full`) so it works in both single-column and tablet grids.
 */
export function ToolRow({ tool, description, selected, onSelect }: ToolRowProps): JSX.Element {
  return (
    <ExpressiveCardButton
      aria-pressed={selected}
      selected={selected}
      compactGlass
      shape="large"
      onClick={() => onSelect(tool)}
      className="flex h-full min-h-[76px] w-full min-w-0 items-start gap-3.5 px-4 py-3.5"
    >
      <span
        aria-hidden="true"
        className="grid h-11 w-11 shrink-0 place-items-center rounded-[16px] transition-[border-radius,transform] duration-200 group-active:rounded-[12px] motion-reduce:transition-none"
        style={{
          background: selected ? "hsl(var(--md-on-primary-container) / 0.14)" : `${tool.accent}20`,
          color: selected ? "hsl(var(--md-on-primary-container))" : tool.accent,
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
          className={`m3-body-medium mt-1 block line-clamp-2 leading-snug ${
            selected ? "opacity-90" : "text-on-surface-variant"
          }`}
        >
          {description}
        </span>
        <span className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <MorphingStatusPill
            icon={tool.requiresNetwork ? "wifi" : "wifi_off"}
            text={tool.requiresNetwork ? "Connects on tap" : "Offline"}
            tone={selected ? "primary" : "neutral"}
            filled={false}
            className={
              selected
                ? "border-transparent bg-[hsl(var(--md-on-primary-container)/0.14)] text-on-primary-container"
                : undefined
            }
          />
          {tool.beta && (
            <MorphingStatusPill
              text="Beta"
              tone={selected ? "primary" : "tertiary"}
              className={
                selected
                  ? "border-transparent bg-[hsl(var(--md-on-primary-container)/0.14)] text-on-primary-container"
                  : undefined
              }
            />
          )}
        </span>
      </span>

      <ExpressiveCircleSelect selected={selected} size={22} className="mt-0.5" />
    </ExpressiveCardButton>
  );
}

/**
 * Reading pane for the selected tool: composed entirely from Toolz
 * expressive primitives (ExpressiveCard, MorphingStatusPill,
 * ExpressiveInfoBanner, ExpressiveSectionHeader, ExpressiveSettingsRow).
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
      className="w-full"
    >
      <ExpressiveCard shape="extraLarge" className="p-5 sm:p-6">
        <div className="flex items-start gap-4">
          <span
            aria-hidden="true"
            className="grid h-14 w-14 shrink-0 place-items-center rounded-[20px] sm:h-16 sm:w-16"
            style={{
              background: `${tool.accent}22`,
              color: tool.accent,
            }}
          >
            <Symbol name={tool.icon} size={30} filled />
          </span>
          <div className="min-w-0 flex-1">
            <Heading className={`${headingClass} min-w-0 text-balance [overflow-wrap:anywhere]`}>
              {tool.name}
            </Heading>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <MorphingStatusPill text={tool.categoryName} tone="secondary" />
              {tool.beta && <MorphingStatusPill text="Beta" tone="tertiary" />}
            </div>
          </div>
        </div>

        <p className="m3-body-large mt-5 max-w-2xl leading-relaxed text-pretty text-on-surface-variant">
          {description}
        </p>

        <ExpressiveInfoBanner
          className="mt-5"
          tone={tool.requiresNetwork ? "info" : "secondary"}
          icon={tool.requiresNetwork ? "wifi" : "wifi_off"}
          title={tool.requiresNetwork ? "Connects on tap" : "Runs offline"}
          message={
            tool.requiresNetwork
              ? "Connects to the network only when you use it."
              : "Works entirely on your phone, no connection needed."
          }
        />

        {tool.beta && (
          <ExpressiveInfoBanner
            className="mt-3"
            tone="tertiary"
            icon="science"
            message="Flagged beta in the synced catalog, so treat this one as still settling."
          />
        )}

        {docLink && (
          <div className="mt-5">
            <ToolzTonalExpressiveButton asChild size="sm" glass className="w-full justify-between">
              <Link to={`/docs/${docLink.slug}`}>
                <span className="flex min-w-0 items-center gap-2">
                  <Symbol name="menu_book" size={18} className="shrink-0" />
                  <span className="truncate">Feature notes for {tool.name}</span>
                </span>
                <Symbol name="arrow_forward" size={16} className="shrink-0" />
              </Link>
            </ToolzTonalExpressiveButton>
          </div>
        )}

        {siblings.length > 0 && (
          <div className="mt-7">
            <ExpressiveSectionHeader
              as="h3"
              title={`More in ${tool.categoryName}`}
              trailing={
                <MorphingStatusPill text={siblings.length} tone="neutral" />
              }
            />
            <ExpressiveCard
              compactGlass
              shape="large"
              className="mt-2 divide-y divide-outline-variant/35 bg-surface-container/60"
            >
              {siblings.map((sib) => (
                <ExpressiveSettingsRow
                  key={sib.slug}
                  title={sib.name}
                  subtitle={sib.desc}
                  icon={sib.icon}
                  iconColor={sib.accent}
                  iconBg={`${sib.accent}22`}
                  onClick={() => onSelectSibling(sib)}
                  className="rounded-none px-3.5 py-2.5"
                  trailing={
                    <span className="flex items-center gap-1.5">
                      {sib.beta && (
                        <MorphingStatusPill text="Beta" tone="tertiary" className="px-2 py-0.5 text-[11px]" />
                      )}
                      <Symbol
                        name={sib.requiresNetwork ? "wifi" : "wifi_off"}
                        size={17}
                        filled={!sib.requiresNetwork}
                        className="shrink-0 text-on-surface-variant"
                      />
                    </span>
                  }
                />
              ))}
            </ExpressiveCard>
          </div>
        )}

        <div className="mt-7">
          <ToolzExpressiveButton asChild size="lg" glass className="w-full">
            <Link to="/downloads">
              <Symbol name="download" size={18} filled />
              <span>Get Toolz for Android</span>
            </Link>
          </ToolzExpressiveButton>
          <p className="m3-body-small mt-3 text-center text-on-surface-variant">
            Toolz v{appManifest.app.versionName} · {androidVersionLabel(appManifest.app.minSdk)}
          </p>
        </div>
      </ExpressiveCard>
    </m.div>
  );
}

export default ToolRow;
