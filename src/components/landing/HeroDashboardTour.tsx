import { useState } from "react";
import { AnimatePresence, m } from "framer-motion";
import { Symbol } from "@/components/ui/Symbol";
import { appManifest, categories, type Tool } from "@/lib/tools-catalog";
import { DASH_MOTION } from "@/lib/motion";
import { useSkin } from "@/components/theme/skin-context";
import SkinIcon from "@/components/theme/SkinIcon";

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
    label: "Citrus",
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
    label: "Grape",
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
    label: "Citrus",
    surface: "#120F0D",
    surfaceHigh: "#25201D",
    onSurface: "#F4EFEA",
    onSurfaceMuted: "#C2B8B0",
    primary: "#FFB785",
    onPrimary: "#512200",
    secondary: "#87D5CD",
    border: "#362F2B",
  },
  {
    id: "grape-haze",
    label: "Grape",
    surface: "#130A23",
    surfaceHigh: "#23173A",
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
  const { activeSkin, resolvedMode } = useSkin();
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
    <section className="relative overflow-hidden pb-16 pt-8 sm:pt-12 lg:pb-24 lg:pt-16">
      {/* Expressive atmospheric tonal backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -top-24 h-[520px] opacity-60"
        style={{
          background:
            "radial-gradient(60% 70% at 22% 18%, hsl(var(--md-primary) / 0.16), transparent 70%), radial-gradient(50% 60% at 82% 28%, hsl(var(--app-primary) / 0.15), transparent 70%)",
        }}
      />

      <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.02fr)] lg:gap-14">
          {/* Left: Welcoming M3 Expressive Pitch */}
          <m.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={DASH_MOTION.spatial}
          >
            {/* Friendly status pill */}
            <div
              className="inline-flex items-center gap-2.5 rounded-[32px] py-1.5 pl-2 pr-4 text-xs font-semibold"
              style={{
                background: "hsl(var(--md-surface-container-high))",
                color: "hsl(var(--md-on-surface))",
                border: "1px solid hsl(var(--md-outline-variant) / 0.45)",
              }}
            >
              <SkinIcon skin={activeSkin} size={22} />
              <span>
                v{appManifest.app.versionName} for Android {appManifest.app.minSdk >= 31 ? "12+" : ""}
              </span>
              <span
                className="rounded-full px-2 py-0.5 text-[11px] font-bold"
                style={{
                  background: "hsl(var(--md-primary-container))",
                  color: "hsl(var(--md-on-primary-container))",
                }}
              >
                {appManifest.app.license}
              </span>
            </div>

            <h1 className="mt-6 text-4xl font-extrabold tracking-tight text-on-surface sm:text-5xl lg:text-[3.6rem] lg:leading-[1.04]">
              Your device,{" "}
              <span style={{ color: "hsl(var(--md-primary))" }}>
                fully orchestrated
              </span>
              .
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-on-surface-variant sm:text-lg">
              {appManifest.toolCount} precision Android tools in one Material 3 Expressive app.
              Zero bloat, offline-first, SQLCipher encrypted, and open source under{" "}
              {appManifest.app.license}.
            </p>

            {/* Tactile Expressive CTAs */}
            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <m.button
                type="button"
                onClick={onOpenDownload}
                whileHover={{ y: -2, scale: 1.015 }}
                whileTap={{ scale: 0.96 }}
                transition={DASH_MOTION.fast}
                className="inline-flex min-h-[52px] items-center gap-2.5 rounded-[24px] px-7 py-3.5 text-sm font-bold shadow-lg"
                style={{
                  background: "hsl(var(--md-primary))",
                  color: "hsl(var(--md-on-primary))",
                  boxShadow: "0 10px 28px -8px hsl(var(--md-primary) / 0.55)",
                }}
              >
                <Symbol name="download" size={20} filled />
                <span>Download APK</span>
              </m.button>

              <m.a
                href="#catalog"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.97 }}
                transition={DASH_MOTION.fast}
                className="inline-flex min-h-[52px] items-center gap-2 rounded-[24px] px-6 py-3.5 text-sm font-semibold no-underline"
                style={{
                  background: "hsl(var(--md-surface-container-high))",
                  color: "hsl(var(--md-on-surface))",
                  border: "1px solid hsl(var(--md-outline-variant) / 0.55)",
                }}
              >
                <Symbol name="apps" size={19} />
                <span>Explore {appManifest.toolCount} tools</span>
              </m.a>
            </div>

            {/* Clean Trust Chips */}
            <div className="mt-9 flex flex-wrap items-center gap-2.5">
              {[
                { icon: "lock", text: "SQLCipher encrypted" },
                { icon: "wifi_off", text: "Offline first" },
                { icon: "palette", text: "Custom skins" },
                { icon: "code", text: "100% open source" },
              ].map((chip) => (
                <span
                  key={chip.text}
                  className="inline-flex items-center gap-1.5 rounded-[16px] px-3 py-1.5 text-xs font-medium"
                  style={{
                    background: "hsl(var(--md-surface-container))",
                    color: "hsl(var(--md-on-surface-variant))",
                  }}
                >
                  <Symbol name={chip.icon} size={15} className="text-primary-ink" />
                  <span>{chip.text}</span>
                </span>
              ))}
            </div>
          </m.div>

          {/* Right: Live Interactive Android Device Showcase */}
          <m.div
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ ...DASH_MOTION.spatial, delay: 0.08 }}
            className="relative"
          >
            {/* Outer Device Frame */}
            <div
              className="relative overflow-hidden rounded-[40px] p-4 shadow-2xl transition-colors duration-300 sm:p-5"
              style={{
                background: palette.surface,
                color: palette.onSurface,
                border: `2px solid ${palette.border}`,
                boxShadow: "0 28px 64px -20px hsl(0 0% 0% / 0.45)",
              }}
            >
              {/* Simulated Android Status Bar + Skin Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
                <div className="flex items-center gap-2">
                  <span
                    className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-bold"
                    style={{
                      background: palette.surfaceHigh,
                      color: palette.onSurface,
                    }}
                  >
                    <Symbol name="widgets" size={14} />
                    <span>Toolz Dashboard</span>
                  </span>
                </div>

                {/* Animated Skin Pill Switcher */}
                <div
                  role="group"
                  aria-label="Preview app skin"
                  className="flex items-center gap-1 rounded-full p-1"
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
                        className="relative min-h-[32px] rounded-full px-3 py-1 text-xs font-semibold transition-colors"
                        style={{
                          color: active ? palette.onPrimary : palette.onSurfaceMuted,
                        }}
                      >
                        {active && (
                          <m.span
                            layoutId="hero-palette-pill"
                            transition={DASH_MOTION.fast}
                            className="absolute inset-0 rounded-full"
                            style={{ background: palette.primary }}
                          />
                        )}
                        <span className="relative z-10">{p.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Expressive Category Rail */}
              <div
                role="tablist"
                aria-label="Interactive dashboard categories"
                className="fade-edge-x flex gap-1.5 overflow-x-auto px-2 pb-2"
              >
                {categories.map((cat) => {
                  const active = cat.id === activeCatId;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => handleSelectCategory(cat.id)}
                      className="relative min-h-[38px] shrink-0 rounded-[20px] px-3.5 py-1.5 text-xs font-semibold transition-colors"
                      style={{
                        color: active ? palette.onPrimary : palette.onSurfaceMuted,
                        background: active ? "transparent" : palette.surfaceHigh,
                      }}
                    >
                      {active && (
                        <m.span
                          layoutId="hero-cat-pill"
                          transition={DASH_MOTION.fast}
                          className="absolute inset-0 rounded-[20px]"
                          style={{ background: palette.primary }}
                        />
                      )}
                      <span className="relative z-10">{cat.name}</span>
                    </button>
                  );
                })}
              </div>

              {/* Tactile Tool Grid */}
              <div
                role="tabpanel"
                aria-label={activeCategory?.name}
                className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3"
              >
                <AnimatePresence mode="popLayout">
                  {(activeCategory?.tools.slice(0, 6) ?? []).map((tool) => {
                    const selected = selectedTool?.slug === tool.slug;
                    return (
                      <m.button
                        key={tool.slug}
                        layout
                        initial={{ opacity: 0, scale: 0.92 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.92 }}
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.95 }}
                        transition={DASH_MOTION.fast}
                        type="button"
                        onClick={() => setSelectedTool(tool)}
                        className="flex min-h-[82px] flex-col items-start justify-between p-3.5 text-left transition-colors"
                        style={{
                          borderRadius: selected ? "24px" : "16px",
                          background: selected ? palette.primary : palette.surfaceHigh,
                          color: selected ? palette.onPrimary : palette.onSurface,
                        }}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span
                            className="grid h-8 w-8 place-items-center rounded-[12px]"
                            style={{
                              background: selected
                                ? `${palette.onPrimary}22`
                                : `${tool.accent}24`,
                              color: selected ? palette.onPrimary : tool.accent,
                            }}
                          >
                            <Symbol name={tool.icon} size={18} filled={selected} />
                          </span>
                          {tool.beta && (
                            <span
                              className="rounded-full px-1.5 py-0.5 text-[10px] font-bold"
                              style={{
                                background: selected
                                  ? `${palette.onPrimary}24`
                                  : `${palette.secondary}26`,
                                color: selected ? palette.onPrimary : palette.secondary,
                              }}
                            >
                              BETA
                            </span>
                          )}
                        </div>
                        <span className="mt-2 line-clamp-1 text-xs font-bold">{tool.name}</span>
                      </m.button>
                    );
                  })}
                </AnimatePresence>
              </div>

              {/* Selected Tool Live Spotlight Card */}
              <AnimatePresence mode="wait">
                {selectedTool && (
                  <m.div
                    key={selectedTool.slug}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={DASH_MOTION.fast}
                    className="mt-3.5 flex items-start justify-between gap-3 rounded-[24px] p-4"
                    style={{
                      background: palette.surfaceHigh,
                      border: `1px solid ${palette.border}`,
                    }}
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-[14px]"
                        style={{
                          background: `${selectedTool.accent}22`,
                          color: selectedTool.accent,
                        }}
                      >
                        <Symbol name={selectedTool.icon} size={22} filled />
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold">{selectedTool.name}</span>
                          <span
                            className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                            style={{
                              background: palette.surface,
                              color: selectedTool.requiresNetwork
                                ? palette.primary
                                : palette.secondary,
                            }}
                          >
                            {selectedTool.requiresNetwork ? "On-tap network" : "100% offline"}
                          </span>
                        </div>
                        <p
                          className="mt-1 text-xs leading-relaxed"
                          style={{ color: palette.onSurfaceMuted }}
                        >
                          {selectedTool.desc}
                        </p>
                      </div>
                    </div>
                  </m.div>
                )}
              </AnimatePresence>
            </div>

            <p className="mt-3 text-center text-xs text-on-surface-variant">
              Live interactive preview. Tap any skin, category, or tool above.
            </p>
          </m.div>
        </div>
      </div>
    </section>
  );
}

export default HeroDashboardTour;
