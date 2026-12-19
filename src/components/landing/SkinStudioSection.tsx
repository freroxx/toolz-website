import { useMemo, useState } from "react";
import { m } from "framer-motion";
import { useSkin } from "@/components/theme/skin-context";
import SkinIcon from "@/components/theme/SkinIcon";
import { Symbol } from "@/components/ui/Symbol";
import { ExpressiveReveal } from "@/components/expressive/ExpressiveReveal";
import { FONT_NAMES, SITE_DEFAULT_SKIN_ID, normalizeFontId, type SiteSkin } from "@/lib/skins";
import { DASH_MOTION } from "@/lib/motion";

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface";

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
      <m.button
        key={skin.id}
        type="button"
        whileHover={canHover ? { y: -2, scale: 1.01 } : undefined}
        whileTap={{ scale: 0.97 }}
        animate={{
          borderRadius: selected ? "26px 26px 10px 26px" : "24px",
        }}
        transition={DASH_MOTION.fast}
        onClick={() => selectSkin(skin.id)}
        aria-pressed={selected}
        className={`group relative flex min-h-[78px] min-w-0 items-center gap-3.5 overflow-hidden rounded-[24px] p-4 text-left ${focusRing}`}
        style={{
          background: selected
            ? "hsl(var(--md-primary-container))"
            : "hsl(var(--md-surface-container-low))",
          color: selected
            ? "hsl(var(--md-on-primary-container))"
            : "hsl(var(--md-on-surface))",
          border: selected
            ? "2px solid hsl(var(--md-primary))"
            : "2px solid hsl(var(--md-outline-variant) / 0.35)",
        }}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-0 transition-opacity [@media(hover:hover)]:group-hover:opacity-[0.08]"
          style={{ background: "hsl(var(--md-on-surface))" }}
        />
        <span className="relative z-10 shrink-0">
          <SkinIcon skin={skin} size={44} />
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
      </m.button>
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
        <div
          className="relative overflow-hidden rounded-[32px] p-6 sm:p-10"
          style={{
            background: "hsl(var(--md-surface-container))",
            border: "1px solid hsl(var(--md-outline-variant) / 0.45)",
          }}
        >
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-5">
            <m.div
              key={activeSkin.id}
              initial={{ scale: 0.84, rotate: -10 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={DASH_MOTION.fast}
              className="shrink-0 rounded-[24px] p-2"
              style={{ background: "hsl(var(--md-surface-container-high))" }}
            >
              <SkinIcon skin={activeSkin} size={68} />
            </m.div>
            <div className="min-w-0">
              <h2
                id="skin-studio-heading"
                className="text-balance text-3xl font-extrabold leading-tight tracking-tight text-on-surface"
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
            {/* Mode choice with sliding pill */}
            <div
              role="group"
              aria-label="Theme mode"
              className="flex items-center gap-1 rounded-[32px] border p-1"
              style={{
                background: "hsl(var(--md-surface-container-high))",
                borderColor: "hsl(var(--md-outline-variant) / 0.45)",
              }}
            >
              {(["SYSTEM", "LIGHT", "DARK"] as const).map((mode) => {
                const active = modePreference === mode;
                return (
                  <m.button
                    key={mode}
                    type="button"
                    whileTap={{ scale: 0.97 }}
                    transition={DASH_MOTION.fast}
                    onClick={() => setModePreference(mode)}
                    aria-pressed={active}
                    className={`relative inline-flex min-h-[44px] items-center justify-center px-4 py-1 text-xs font-semibold ${active ? "rounded-full" : "rounded-[12px]"} ${focusRing}`}
                    style={{
                      color: active
                        ? "hsl(var(--md-on-primary))"
                        : "hsl(var(--md-on-surface-variant))",
                    }}
                  >
                    {active && (
                      <m.span
                        layoutId="skin-mode-pill"
                        transition={DASH_MOTION.fast}
                        className="absolute inset-0 rounded-full"
                        style={{ background: "hsl(var(--md-primary))" }}
                      />
                    )}
                    <span className="relative z-10">
                      {mode === "SYSTEM" ? "System" : mode === "LIGHT" ? "Light" : "Dark"}
                    </span>
                  </m.button>
                );
              })}
            </div>

            {activeId !== SITE_DEFAULT_SKIN_ID && (
              <m.button
                type="button"
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                whileTap={{ scale: 0.95 }}
                transition={DASH_MOTION.fast}
                onClick={() => selectSkin(SITE_DEFAULT_SKIN_ID)}
                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-[18px] px-4 py-2 text-xs font-bold ${focusRing}`}
                style={{
                  background: "hsl(var(--md-surface-container-highest))",
                  color: "hsl(var(--md-on-surface))",
                }}
              >
                <Symbol name="restart_alt" size={16} />
                <span>Reset default</span>
              </m.button>
            )}
          </div>
        </div>

        {/* Source segmented control: selected segment takes the full radius,
            unselected segments keep the medium 12px radius (M3 button group). */}
        <div
          role="group"
          aria-label="Skin source"
          className="relative mt-7 flex w-full max-w-full items-stretch gap-1 rounded-[32px] border p-1 sm:w-auto sm:inline-flex"
          style={{
            background: "hsl(var(--md-surface-container-high))",
            borderColor: "hsl(var(--md-outline-variant) / 0.35)",
          }}
        >
          {tabs.map((item) => {
            const active = tab === item.id;
            return (
              <m.button
                key={item.id}
                type="button"
                whileTap={{ scale: 0.97 }}
                transition={DASH_MOTION.fast}
                onClick={() => setTab(item.id)}
                aria-pressed={active}
                aria-label={`${item.label} skins, ${item.count}`}
                className={`relative inline-flex min-h-[44px] min-w-0 flex-1 items-center justify-center px-3 py-1.5 text-xs font-semibold tabular-nums sm:flex-none sm:px-4 sm:text-sm ${active ? "rounded-full" : "rounded-[12px]"} ${focusRing}`}
                style={{
                  color: active
                    ? "hsl(var(--md-on-primary))"
                    : "hsl(var(--md-on-surface-variant))",
                }}
              >
                {active && (
                  <m.span
                    layoutId="skin-source-pill"
                    transition={DASH_MOTION.fast}
                    className="absolute inset-0 rounded-full"
                    style={{ background: "hsl(var(--md-primary))" }}
                  />
                )}
                <span className="relative z-10 truncate">
                  {item.label}
                  <span className="ml-1.5 hidden opacity-75 min-[480px]:inline">{item.count}</span>
                </span>
              </m.button>
            );
          })}
        </div>

        {/* States & Skin Grid */}
        {tab === "presets" ? (
          <>
            <div className="relative mt-5 flex flex-col gap-3">
              <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center">
                <div className="relative min-w-0 flex-1">
                  <label htmlFor="skin-preset-search" className="sr-only">
                    Search official presets
                  </label>
                  <Symbol
                    name="search"
                    size={18}
                    className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-on-surface-variant"
                  />
                  <input
                    id="skin-preset-search"
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search presets"
                    className={`min-h-[44px] w-full min-w-0 rounded-full border py-2 pl-11 pr-4 text-sm text-on-surface placeholder:text-on-surface-variant ${focusRing}`}
                    style={{
                      background: "hsl(var(--md-surface-container-low))",
                      borderColor: "hsl(var(--md-outline-variant) / 0.45)",
                    }}
                  />
                </div>
                <p aria-live="polite" className="shrink-0 text-xs tabular-nums text-on-surface-variant sm:text-sm">
                  {visiblePresets.length} of {presets.length} presets
                </p>
              </div>

              <div role="group" aria-label="Filter presets by tag" className="flex flex-wrap items-center gap-2">
                {tags.map((tag) => {
                  const active = tagFilter === tag;
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => setTagFilter(tag)}
                      aria-pressed={active}
                      className={`inline-flex min-h-[44px] items-center justify-center rounded-full border px-4 py-1.5 text-sm font-semibold transition-transform active:scale-[0.97] ${focusRing}`}
                      style={{
                        background: active
                          ? "hsl(var(--md-secondary-container))"
                          : "hsl(var(--md-surface-container-high))",
                        borderColor: active
                          ? "transparent"
                          : "hsl(var(--md-outline-variant) / 0.35)",
                        color: active
                          ? "hsl(var(--md-on-secondary-container))"
                          : "hsl(var(--md-on-surface-variant))",
                      }}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            {visiblePresets.length === 0 ? (
              <div
                role="status"
                className="mt-6 flex flex-col items-center gap-3 rounded-[24px] p-8 text-center"
                style={{ background: "hsl(var(--md-surface-container-low))" }}
              >
                <span className="grid h-12 w-12 place-items-center rounded-full bg-surface-container-high text-on-surface-variant">
                  <Symbol name="search" size={24} />
                </span>
                <p className="text-sm font-semibold text-on-surface">No presets match that filter.</p>
                <p className="-mt-1 max-w-sm text-sm text-on-surface-variant">
                  Try a different name, or clear the tag filter to see all {presets.length} official presets.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setTagFilter("All");
                  }}
                  className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-5 py-2 text-sm font-semibold transition-transform active:scale-[0.97] ${focusRing}`}
                  style={{
                    background: "hsl(var(--md-primary-container))",
                    color: "hsl(var(--md-on-primary-container))",
                  }}
                >
                  <Symbol name="restart_alt" size={18} />
                  <span>Clear filters</span>
                </button>
              </div>
            ) : (
              renderGrid(visiblePresets)
            )}
          </>
        ) : tab === "community" && loading ? (
          <div role="status" aria-busy="true" className="mt-6">
            <div
              aria-hidden="true"
              className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
            >
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="flex min-h-[78px] items-center gap-3.5 rounded-[24px] p-4"
                  style={{ background: "hsl(var(--md-surface-container-low))" }}
                >
                  <span
                    className="h-11 w-11 shrink-0 rounded-full"
                    style={{ background: "hsl(var(--md-surface-container-highest))" }}
                  />
                  <span className="min-w-0 flex-1 space-y-2">
                    <span
                      className="block h-3.5 w-2/3 rounded-full"
                      style={{ background: "hsl(var(--md-surface-container-highest))" }}
                    />
                    <span
                      className="block h-3 w-1/2 rounded-full"
                      style={{ background: "hsl(var(--md-surface-container-high))" }}
                    />
                  </span>
                </div>
              ))}
            </div>
            <p className="mt-4 text-center text-sm text-on-surface-variant">
              Loading community skins.
            </p>
          </div>
        ) : tab === "community" && degraded ? (
          <div
            role="status"
            className="mt-6 flex flex-col items-center gap-3 rounded-[24px] p-8 text-center"
            style={{ background: "hsl(var(--md-surface-container-low))" }}
          >
            <span className="grid h-12 w-12 place-items-center rounded-full bg-surface-container-high text-on-surface-variant">
              <Symbol name="cloud_off" size={24} />
            </span>
            <p className="text-sm font-semibold text-on-surface">
              Could not reach the community skins feed right now.
            </p>
            <p className="-mt-1 max-w-sm text-sm text-on-surface-variant">
              Built-in skins still work. Try loading the feed again.
            </p>
            <button
              type="button"
              onClick={refresh}
              aria-label="Retry loading community skins"
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-5 py-2 text-sm font-semibold transition-transform active:scale-[0.97] ${focusRing}`}
              style={{
                background: "hsl(var(--md-primary-container))",
                color: "hsl(var(--md-on-primary-container))",
              }}
            >
              <Symbol name="refresh" size={18} />
              <span>Retry</span>
            </button>
          </div>
        ) : tab === "community" && community.length === 0 ? (
          <div
            role="status"
            className="mt-6 flex flex-col items-center gap-3 rounded-[24px] p-8 text-center"
            style={{ background: "hsl(var(--md-surface-container-low))" }}
          >
            <span className="grid h-12 w-12 place-items-center rounded-full bg-surface-container-high text-on-surface-variant">
              <Symbol name="palette" size={24} />
            </span>
            <p className="max-w-sm text-pretty text-sm leading-relaxed text-on-surface-variant">
              No community skins published yet. Share one from Toolz on Android to see it here.
            </p>
          </div>
        ) : tab === "featured" && featured.length === 0 ? (
          <div
            role="status"
            className="mt-6 flex flex-col items-center gap-3 rounded-[24px] p-8 text-center"
            style={{ background: "hsl(var(--md-surface-container-low))" }}
          >
            <span className="grid h-12 w-12 place-items-center rounded-full bg-surface-container-high text-on-surface-variant">
              <Symbol name="palette" size={24} />
            </span>
            <p className="max-w-sm text-pretty text-sm leading-relaxed text-on-surface-variant">
              No featured skins available right now.
            </p>
          </div>
        ) : tab === "featured" ? (
          renderGrid(featured)
        ) : (
          renderGrid(community)
        )}
        </div>
      </ExpressiveReveal>
    </section>
  );
}

export default SkinStudioSection;
