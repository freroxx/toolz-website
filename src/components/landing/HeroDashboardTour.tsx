import { useState } from "react";
import { motion } from "framer-motion";
import { Symbol } from "@/components/ui/Symbol";
import { appManifest, categories, type Tool } from "@/lib/tools-catalog";
import { DASH_MOTION } from "@/lib/motion";
import { useSkin } from "@/components/theme/skin-context";

interface HeroDashboardTourProps {
  onOpenDownload: () => void;
}

interface TourPalette {
  id: string;
  label: string;
  surface: string;
  surfaceHigh: string;
  onSurface: string;
  onSurfaceMuted: string;
  primary: string;
  onPrimary: string;
  secondary: string;
  border: string;
}

const TOUR_PALETTES_LIGHT: TourPalette[] = [
  {
    id: "citrus-default",
    label: "Citrus Default",
    surface: "#FCF9F6",
    surfaceHigh: "#F2ECE7",
    onSurface: "#1C1B1E",
    onSurfaceMuted: "#544E4A",
    primary: "#CC5A17",
    onPrimary: "#FFFFFF",
    secondary: "#0C7E78",
    border: "#E3DCD6",
  },
  {
    id: "grape-haze",
    label: "Grape Haze",
    surface: "#FAF6FE",
    surfaceHigh: "#EFE7F8",
    onSurface: "#1C1526",
    onSurfaceMuted: "#4C4359",
    primary: "#7B2FBE",
    onPrimary: "#FFFFFF",
    secondary: "#0C7E78",
    border: "#DECFEA",
  },
  {
    id: "lagoon-deep",
    label: "Lagoon",
    surface: "#081C1B",
    surfaceHigh: "#0F2B29",
    onSurface: "#E6F4F2",
    onSurfaceMuted: "#9AC2BE",
    primary: "#0C7E78",
    onPrimary: "#FFFFFF",
    secondary: "#87D5CD",
    border: "#1C423F",
  },
];

const TOUR_PALETTES_DARK: TourPalette[] = [
  {
    id: "citrus-default",
    label: "Citrus Default",
    surface: "#100D0B",
    surfaceHigh: "#241F1D",
    onSurface: "#F4EFEA",
    onSurfaceMuted: "#C2B8B0",
    primary: "#FFB785",
    onPrimary: "#512200",
    secondary: "#87D5CD",
    border: "#362F2B",
  },
  {
    id: "grape-haze",
    label: "Grape Haze",
    surface: "#120922",
    surfaceHigh: "#221638",
    onSurface: "#F3EAFF",
    onSurfaceMuted: "#C5B4DB",
    primary: "#D5B9EE",
    onPrimary: "#2A0C4A",
    secondary: "#87D5CD",
    border: "#3A2859",
  },
  {
    id: "lagoon-deep",
    label: "Lagoon",
    surface: "#081C1B",
    surfaceHigh: "#0F2B29",
    onSurface: "#E6F4F2",
    onSurfaceMuted: "#9AC2BE",
    primary: "#87D5CD",
    onPrimary: "#003734",
    secondary: "#FFB785",
    border: "#1C423F",
  },
];

export function HeroDashboardTour({ onOpenDownload }: HeroDashboardTourProps) {
  const { resolvedMode } = useSkin();
  const palettes = resolvedMode === "DARK" ? TOUR_PALETTES_DARK : TOUR_PALETTES_LIGHT;
  const [paletteId, setPaletteId] = useState<string>("citrus-default");
  const [activeCatId, setActiveCatId] = useState<string>(categories[0]?.id ?? "smart-flow");
  const [selectedTool, setSelectedTool] = useState<Tool | null>(
    categories[0]?.tools[0] ?? null,
  );

  const palette = palettes.find((p) => p.id === paletteId) ?? palettes[0];
  const activeCategory = categories.find((c) => c.id === activeCatId) ?? categories[0];

  const handleSelectCategory = (catId: string) => {
    setActiveCatId(catId);
    const cat = categories.find((c) => c.id === catId);
    if (cat?.tools[0]) {
      setSelectedTool(cat.tools[0]);
    }
  };

  return (
    <section className="mx-auto max-w-6xl px-4 pb-12 pt-10 sm:px-6 lg:pb-16 lg:pt-14">
      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)] lg:gap-12">
        {/* Left: Editorial Instrument Pitch */}
        <div className="pt-2">
          <h1 className="text-4xl font-bold tracking-tight text-on-surface sm:text-5xl lg:text-[3.4rem] lg:leading-[1.06]">
            One home for {appManifest.toolCount} Android tools.
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-on-surface-variant sm:text-lg">
            Toolz brings timers, encrypted vaults, media converters, and hardware sensors into a
            single offline-first Android app. Built with Material 3 Expressive, open source under{" "}
            {appManifest.app.license}, with zero ads or trackers.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onOpenDownload}
              className="inline-flex min-h-[48px] items-center gap-2.5 rounded-[16px] px-6 py-3 text-sm font-semibold transition-transform active:scale-[0.97]"
              style={{
                background: "hsl(var(--md-primary))",
                color: "hsl(var(--md-on-primary))",
              }}
            >
              <Symbol name="download" size={20} />
              <span>Download APK</span>
            </button>

            <a
              href="#catalog"
              className="inline-flex min-h-[48px] items-center gap-2 rounded-[16px] px-5 py-3 text-sm font-semibold no-underline transition-colors"
              style={{
                background: "hsl(var(--md-surface-container-high))",
                color: "hsl(var(--md-on-surface))",
                border: "1px solid hsl(var(--md-outline-variant) / 0.6)",
              }}
            >
              <Symbol name="apps" size={18} />
              <span>Browse {appManifest.toolCount} tools</span>
            </a>
          </div>

          {/* Factual spec strip */}
          <dl
            className="mt-10 grid grid-cols-2 gap-x-6 gap-y-4 border-t pt-6 sm:grid-cols-4"
            style={{ borderColor: "hsl(var(--md-outline-variant) / 0.5)" }}
          >
            <div>
              <dt className="text-xs font-medium text-on-surface-variant">Dashboard tools</dt>
              <dd className="mt-1 text-lg font-semibold text-on-surface">{appManifest.toolCount}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-on-surface-variant">Minimum OS</dt>
              <dd className="mt-1 text-lg font-semibold text-on-surface">
                Android 12+ (API {appManifest.app.minSdk})
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-on-surface-variant">Current build</dt>
              <dd className="mt-1 text-lg font-semibold text-on-surface">
                v{appManifest.app.versionName}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-on-surface-variant">License</dt>
              <dd className="mt-1 text-lg font-semibold text-on-surface">
                {appManifest.app.license}
              </dd>
            </div>
          </dl>
        </div>

        {/* Right: Live Interactive App Dashboard Tour */}
        <div>
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={DASH_MOTION.spatial}
            className="overflow-hidden rounded-[36px] p-4 sm:p-5"
            style={{
              background: palette.surface,
              color: palette.onSurface,
              border: `1px solid ${palette.border}`,
              boxShadow: "0 18px 44px -20px rgba(0, 0, 0, 0.45)",
            }}
          >
            {/* App Status Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
              <div className="flex items-center gap-2.5">
                <span
                  className="inline-flex h-8 w-8 items-center justify-center rounded-[12px] text-sm font-bold"
                  style={{ background: palette.primary, color: palette.onPrimary }}
                >
                  T
                </span>
                <div>
                  <div className="text-sm font-bold leading-tight">Toolz Dashboard</div>
                  <div className="text-xs" style={{ color: palette.onSurfaceMuted }}>
                    v{appManifest.app.versionName} · {categories.length} categories
                  </div>
                </div>
              </div>

              {/* Inline Skin Switcher */}
              <div
                role="group"
                aria-label="Preview app skin"
                className="flex items-center gap-1 rounded-[32px] p-1"
                style={{ background: palette.surfaceHigh }}
              >
                {palettes.map((p) => {
                  const active = p.id === palette.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setPaletteId(p.id)}
                      aria-pressed={active}
                      className="min-h-[32px] rounded-[28px] px-2.5 py-1 text-xs font-medium transition-colors"
                      style={{
                        background: active ? palette.primary : "transparent",
                        color: active ? palette.onPrimary : palette.onSurfaceMuted,
                      }}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Category Rail */}
            <div
              role="tablist"
              aria-label="App categories"
              className="flex gap-1.5 overflow-x-auto pb-3"
            >
              {categories.map((cat) => {
                const active = cat.id === activeCategory?.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleSelectCategory(cat.id)}
                    className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-[32px] px-3 py-1.5 text-xs font-medium transition-colors"
                    style={{
                      background: active ? palette.primary : palette.surfaceHigh,
                      color: active ? palette.onPrimary : palette.onSurface,
                    }}
                  >
                    <Symbol name={cat.icon} size={16} filled={active} />
                    <span>{cat.name}</span>
                    <span className="opacity-75">({cat.tools.length})</span>
                  </button>
                );
              })}
            </div>

            {/* Tool Tiles */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {activeCategory?.tools.slice(0, 6).map((tool) => {
                const active = selectedTool?.slug === tool.slug;
                return (
                  <button
                    key={tool.slug}
                    type="button"
                    onClick={() => setSelectedTool(tool)}
                    className="flex min-h-[76px] flex-col items-start justify-between rounded-[16px] p-3 text-left transition-transform active:scale-[0.97]"
                    style={{
                      background: palette.surfaceHigh,
                      outline: active ? `2px solid ${palette.primary}` : "none",
                      outlineOffset: "-2px",
                    }}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span
                        className="grid h-8 w-8 place-items-center rounded-[12px]"
                        style={{
                          background: `${tool.accent}22`,
                          color: tool.accent,
                        }}
                      >
                        <Symbol name={tool.icon} size={18} filled={active} />
                      </span>
                      {tool.beta && (
                        <span
                          className="rounded-[8px] px-1.5 py-0.5 text-[10px] font-semibold"
                          style={{
                            background: `${palette.secondary}26`,
                            color: palette.secondary,
                          }}
                        >
                          Beta
                        </span>
                      )}
                    </div>
                    <span className="mt-2 line-clamp-1 text-xs font-semibold">
                      {tool.name}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Active Tool Inspector Bar */}
            {selectedTool && (
              <div
                className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[20px] px-3.5 py-2.5"
                style={{
                  background: palette.surfaceHigh,
                  border: `1px solid ${palette.border}`,
                }}
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold">{selectedTool.name}</div>
                  <div className="truncate text-xs" style={{ color: palette.onSurfaceMuted }}>
                    {selectedTool.desc}
                  </div>
                </div>
                <span
                  className="shrink-0 rounded-[32px] px-2.5 py-1 text-[11px] font-medium"
                  style={{
                    background: selectedTool.requiresNetwork
                      ? `${palette.secondary}24`
                      : `${palette.primary}22`,
                    color: selectedTool.requiresNetwork ? palette.secondary : palette.primary,
                  }}
                >
                  {selectedTool.requiresNetwork ? "Network on tap" : "Offline"}
                </span>
              </div>
            )}
          </motion.div>

          <p className="mt-2.5 text-right text-xs text-on-surface-variant">
            Interactive tour, not the app
          </p>
        </div>
      </div>
    </section>
  );
}

export default HeroDashboardTour;
