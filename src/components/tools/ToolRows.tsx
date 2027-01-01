import { Link } from "react-router-dom";
import { m, useReducedMotion } from "framer-motion";
import { Symbol } from "@/components/ui/Symbol";
import { DASH_MOTION } from "@/lib/motion";
import {
  ExpressiveCard,
  ExpressiveCardButton,
  ExpressiveCircleSelect,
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
 * Calm, tactile Toolz row: icon squircle, title, 1-line description.
 * Offline is the default, so only non-default flags (network / beta) appear.
 */
export function ToolRow({ tool, description, selected, onSelect }: ToolRowProps): JSX.Element {
  return (
    <ExpressiveCardButton
      aria-pressed={selected}
      selected={selected}
      compactGlass
      shape="large"
      onClick={() => onSelect(tool)}
      className="flex h-full min-h-[68px] w-full min-w-0 items-center gap-3.5 px-3.5 py-3"
    >
      <span
        aria-hidden="true"
        className="grid h-11 w-11 shrink-0 place-items-center rounded-[15px] transition-[border-radius,transform] duration-200 group-active:rounded-[11px] motion-reduce:transition-none"
        style={{
          background: selected ? "hsl(var(--md-on-primary-container) / 0.14)" : `${tool.accent}22`,
          color: selected ? "hsl(var(--md-on-primary-container))" : tool.accent,
        }}
      >
        <Symbol name={tool.icon} size={22} filled={selected} />
      </span>

      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span
            className={`m3-title-medium truncate ${
              selected ? "m3-title-medium-emphasized" : ""
            }`}
          >
            {tool.name}
          </span>
          {tool.beta && (
            <MorphingStatusPill
              text="Beta"
              tone={selected ? "primary" : "tertiary"}
              className={
                selected
                  ? "border-transparent bg-[hsl(var(--md-on-primary-container)/0.14)] px-2 py-0.5 text-[11px] text-on-primary-container"
                  : "px-2 py-0.5 text-[11px]"
              }
            />
          )}
        </span>
        <span
          className={`m3-body-small mt-0.5 block truncate ${
            selected ? "opacity-85" : "text-on-surface-variant"
          }`}
        >
          {description}
        </span>
      </span>

      {tool.requiresNetwork && (
        <Symbol
          name="wifi"
          size={16}
          aria-label="Uses network"
          className={selected ? "shrink-0 opacity-85" : "shrink-0 text-on-surface-variant"}
        />
      )}

      <ExpressiveCircleSelect selected={selected} size={20} />
    </ExpressiveCardButton>
  );
}

/**
 * Calm reading pane for the selected tool: mirrors Android Toolz detail sheets.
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
      className="w-full"
    >
      <ExpressiveCard shape="extraLarge" className="p-5 sm:p-6">
        <div className="flex items-center gap-3.5">
          <span
            aria-hidden="true"
            className="grid h-14 w-14 shrink-0 place-items-center rounded-[18px]"
            style={{ background: `${tool.accent}22`, color: tool.accent }}
          >
            <Symbol name={tool.icon} size={28} filled />
          </span>
          <div className="min-w-0 flex-1">
            <Heading className="m3-headline-small m3-headline-small-emphasized truncate">
              {tool.name}
            </Heading>
            <p className="m3-body-small mt-0.5 text-on-surface-variant">
              {tool.categoryName}
              {tool.beta ? " · Beta" : ""}
            </p>
          </div>
        </div>

        <p className="m3-body-medium mt-4 leading-relaxed text-pretty text-on-surface-variant">
          {description}
        </p>

        <ExpressiveCard
          compactGlass
          shape="medium"
          className="mt-4 bg-surface-container/60"
        >
          <ExpressiveSettingsRow
            icon={tool.requiresNetwork ? "wifi" : "wifi_off"}
            title={tool.requiresNetwork ? "Uses network" : "Works offline"}
            subtitle={
              tool.requiresNetwork
                ? "Connects only when you tap it"
                : "Runs locally on your phone"
            }
            className="px-3.5 py-2.5"
          />
        </ExpressiveCard>

        {docLink && (
          <ToolzTonalExpressiveButton asChild size="sm" glass className="mt-4 w-full justify-between">
            <Link to={`/docs/${docLink.slug}`}>
              <span className="flex min-w-0 items-center gap-2">
                <Symbol name="menu_book" size={17} className="shrink-0" />
                <span className="truncate">Read feature notes</span>
              </span>
              <Symbol name="arrow_forward" size={16} className="shrink-0" />
            </Link>
          </ToolzTonalExpressiveButton>
        )}

        {siblings.length > 0 && (
          <div className="mt-6">
            <ExpressiveSectionHeader
              as="h3"
              title={`More in ${tool.categoryName}`}
              className="mb-1.5"
            />
            <ExpressiveCard
              compactGlass
              shape="large"
              className="divide-y divide-outline-variant/25 bg-surface-container/50"
            >
              {siblings.map((sib) => (
                <ExpressiveSettingsRow
                  key={sib.slug}
                  title={sib.name}
                  subtitle={sib.desc}
                  icon={sib.icon}
                  iconColor={sib.accent}
                  iconBg={`${sib.accent}20`}
                  onClick={() => onSelectSibling(sib)}
                  className="rounded-none px-3 py-2"
                  trailing={
                    sib.requiresNetwork ? (
                      <Symbol name="wifi" size={16} className="shrink-0 text-on-surface-variant" />
                    ) : undefined
                  }
                />
              ))}
            </ExpressiveCard>
          </div>
        )}

        <div className="mt-6">
          <ToolzExpressiveButton asChild size="md" glass className="w-full">
            <Link to="/downloads">
              <Symbol name="download" size={18} filled />
              <span>Download Toolz</span>
            </Link>
          </ToolzExpressiveButton>
          <p className="m3-body-small mt-2.5 text-center text-on-surface-variant">
            v{appManifest.app.versionName} · {androidVersionLabel(appManifest.app.minSdk)}
          </p>
        </div>
      </ExpressiveCard>
    </m.div>
  );
}

export default ToolRow;
