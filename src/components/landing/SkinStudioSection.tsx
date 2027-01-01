import { useMemo, useState } from "react";
import { m } from "framer-motion";
import { useSkin } from "@/components/theme/skin-context";
import { Symbol } from "@/components/ui/Symbol";
import { ExpressiveReveal } from "@/components/expressive/ExpressiveReveal";
import {
  ExpressiveCard,
  ExpressiveCardButton,
  ExpressiveColorRoleCard,
  ExpressiveSearchField,
  ExpressiveShapeMorphChip,
  ExpressiveStateSurface,
  FadingEdgeScroll,
  ToolzConnectedButtonGroup,
  ToolzMark,
  ToolzTonalExpressiveButton,
} from "@/components/toolz";
import { FONT_NAMES, SITE_DEFAULT_SKIN_ID, normalizeFontId, type SiteSkin } from "@/lib/skins";
import { DASH_MOTION } from "@/lib/motion";

type SkinTab = "featured" | "presets" | "community";

const TAG_ORDER = ["Vivid", "Dark", "Light", "Mono", "Legacy", "Adaptive"] as const;

export function SkinStudioSection() {
  const {
    featured,
    presets,
    community,
    activeSkin,
    activeId,
    selectSkin,
    modePreference,
    setModePreference,
    loading,
    degraded,
    refresh,
  } = useSkin();

  const [tab, setTab] = useState<SkinTab>("featured");
  const [tagFilter, setTagFilter] = useState<string>("All");
  const [query, setQuery] = useState("");

  const tags = useMemo(() => {
    const present = new Set(presets.map((skin) => skin.presetTag).filter(Boolean) as string[]);
    const ordered: string[] = [...TAG_ORDER.filter((tag) => present.has(tag))];
    for (const tag of present) {
      if (!(TAG_ORDER as readonly string[]).includes(tag)) ordered.push(tag);
    }
    return ["All", ...ordered];
  }, [presets]);

  const visiblePresets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return presets.filter((skin) => {
      if (tagFilter !== "All" && skin.presetTag !== tagFilter) return false;
      if (!q) return true;
      return (
        skin.name.toLowerCase().includes(q) ||
        (skin.presetTag ?? "").toLowerCase().includes(q) ||
        skin.id.toLowerCase().includes(q)
      );
    });
  }, [presets, tagFilter, query]);

  // Tile lift is a pointer affordance: touch taps get the press spring
  // only, with no sticky hover state after finger-up.
  const canHover =
    typeof window !== "undefined" &&
    window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  const subtitleFor = (skin: SiteSkin): string => {
    const fid = normalizeFontId(skin.fontId);
    const fontSuffix = fid !== "system" && FONT_NAMES[fid] ? ` · ${FONT_NAMES[fid]}` : "";
    if (skin.source === "community") {
      if (skin.description) {
        return `${skin.description}${fontSuffix}${skin.author ? ` · By ${skin.author}` : ""}`;
      }
      return `By ${skin.author || "Toolz"}${fontSuffix}`;
    }
    if (skin.source === "preset") {
      const parts: string[] = [];
      if (skin.featured) parts.push("Featured");
      if (skin.presetTag) parts.push(skin.presetTag);
      if (fid !== "system" && FONT_NAMES[fid]) parts.push(FONT_NAMES[fid]);
      return parts.length > 0 ? parts.join(" · ") : "Official preset";
    }
    return `${skin.description ?? `By ${skin.author || "Toolz"}`}${fontSuffix}`;
  };

  const renderTile = (skin: SiteSkin) => {
    const selected = skin.id === activeId;
    const subtitle = subtitleFor(skin);
    return (
      <ExpressiveCardButton
        key={skin.id}
        selected={selected}
        compactGlass
        shape="large"
        onClick={() => selectSkin(skin.id)}
        aria-pressed={selected}
        className="flex min-h-[78px] min-w-0 items-center gap-3.5 p-4"
      >
        <span className="relative z-10 shrink-0">
          <ToolzMark skin={skin} size={44} />
        </span>
        <div className="relative z-10 min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-sm font-bold">{skin.name}</span>
            {selected && (
              <m.span
                initial={{ scale: 0.5, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={DASH_MOTION.fast}
                className="inline-flex shrink-0"
              >
                <Symbol name="check_circle" size={18} filled />
              </m.span>
            )}
          </div>
          <p className="mt-0.5 truncate text-xs opacity-80" title={subtitle}>
            {subtitle}
          </p>
        </div>
      </ExpressiveCardButton>
    );
  };

  const renderGrid = (list: SiteSkin[]) => (
    <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {list.map(renderTile)}
    </div>
  );

  const tabs: Array<{ id: SkinTab; label: string; count: number }> = [
    { id: "featured", label: "Featured", count: featured.length },
    { id: "presets", label: "Presets", count: presets.length },
    { id: "community", label: "Community", count: community.length },
  ];

  return (
    <section
      id="skins"
      tabIndex={-1}
      aria-labelledby="skin-studio-heading"
      className="mx-auto max-w-6xl scroll-mt-20 px-4 py-14 focus:outline-none sm:px-6 lg:py-20"
    >
      <ExpressiveReveal>
        <ExpressiveCard shape="largeIncreased" className="p-6 sm:p-10">
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-5">
            <m.div
              key={activeSkin.id}
              initial={{ scale: 0.84, rotate: -10 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={DASH_MOTION.fast}
              className="toolz-glass-compact shrink-0 rounded-[24px] p-2"
            >
              <ToolzMark skin={activeSkin} size={68} />
            </m.div>
            <div className="min-w-0">
              <h2
                id="skin-studio-heading"
                className="m3-headline-large m3-headline-large-emphasized text-balance text-on-surface"
              >
                Skin Studio
              </h2>
              <p className="mt-1 text-pretty text-sm leading-relaxed text-on-surface-variant sm:text-base">
                Recolour the entire site and launcher mark live. Active:{" "}
                <strong className="font-bold text-on-surface">{activeSkin.name}</strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <ToolzConnectedButtonGroup
              ariaLabel="Theme mode"
              layoutId="skin-mode-pill"
              size="sm"
              value={modePreference}
              onChange={(mode) => setModePreference(mode as "SYSTEM" | "LIGHT" | "DARK")}
              options={[
                { value: "SYSTEM", label: "System" },
                { value: "LIGHT", label: "Light" },
                { value: "DARK", label: "Dark" },
              ]}
            />

            {activeId !== SITE_DEFAULT_SKIN_ID && (
              <ToolzTonalExpressiveButton
                size="sm"
                glass
                onClick={() => selectSkin(SITE_DEFAULT_SKIN_ID)}
              >
                <Symbol name="restart_alt" size={16} />
                <span>Reset default</span>
              </ToolzTonalExpressiveButton>
            )}
          </div>
        </div>

        <ExpressiveColorRoleCard className="mt-6" />

        {/* Source segmented control */}
        <div className="mt-6">
          <ToolzConnectedButtonGroup
            ariaLabel="Skin source"
            layoutId="skin-source-pill"
            value={tab}
            onChange={(next) => setTab(next as SkinTab)}
            options={tabs.map((item) => ({
              value: item.id,
              label: item.label,
              count: item.count,
              ariaLabel: `${item.label} skins, ${item.count}`,
            }))}
            className="w-full sm:w-auto"
          />
        </div>

        {/* States & Skin Grid */}
        {tab === "presets" ? (
          <>
            <div className="relative mt-5 flex flex-col gap-3">
              <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center">
                <ExpressiveSearchField
                  id="skin-preset-search"
                  label="Search official presets"
                  placeholder="Search presets"
                  value={query}
                  onChange={setQuery}
                  containerClassName="flex-1"
                />
                <p aria-live="polite" className="shrink-0 text-xs tabular-nums text-on-surface-variant sm:text-sm">
                  {visiblePresets.length} of {presets.length} presets
                </p>
              </div>

              <FadingEdgeScroll axis="x" edgeSize={16} className="pb-1">
                <div role="group" aria-label="Filter presets by tag" className="flex items-center gap-2">
                  {tags.map((tag) => (
                    <ExpressiveShapeMorphChip
                      key={tag}
                      selected={tagFilter === tag}
                      label={tag}
                      onClick={() => setTagFilter(tag)}
                      showCheckWhenSelected={false}
                    />
                  ))}
                </div>
              </FadingEdgeScroll>
            </div>

            {visiblePresets.length === 0 ? (
              <ExpressiveStateSurface
                className="mt-6"
                icon="search"
                title="No presets match that filter"
                description={`Try a different name, or clear the tag filter to see all ${presets.length} official presets.`}
                actionLabel="Clear filters"
                onAction={() => {
                  setQuery("");
                  setTagFilter("All");
                }}
              />
            ) : (
              renderGrid(visiblePresets)
            )}
          </>
        ) : tab === "community" && loading ? (
          <ExpressiveStateSurface
            className="mt-6"
            isLoading
            title="Loading community skins"
            description="Fetching published themes from the Toolz catalog."
          />
        ) : tab === "community" && degraded ? (
          <ExpressiveStateSurface
            className="mt-6"
            icon="cloud_off"
            title="Could not reach the community skins feed right now"
            description="Built-in skins still work. Try loading the feed again."
            actionLabel="Retry"
            onAction={refresh}
          />
        ) : tab === "community" && community.length === 0 ? (
          <ExpressiveStateSurface
            className="mt-6"
            icon="palette"
            title="No community skins published yet"
            description="Share one from Toolz on Android to see it here."
          />
        ) : tab === "featured" && featured.length === 0 ? (
          <ExpressiveStateSurface
            className="mt-6"
            icon="palette"
            title="No featured skins available right now"
            description="Try the Presets tab to browse all official themes."
          />
        ) : tab === "featured" ? (
          renderGrid(featured)
        ) : (
          renderGrid(community)
        )}
        </ExpressiveCard>
      </ExpressiveReveal>
    </section>
  );
}

export default SkinStudioSection;
