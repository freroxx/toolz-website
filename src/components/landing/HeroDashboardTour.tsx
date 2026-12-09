import { useState } from "react";
import { AnimatePresence, m } from "framer-motion";
import { Symbol } from "@/components/ui/Symbol";
import { appManifest, categories, type Tool } from "@/lib/tools-catalog";
import { DASH_MOTION, PRESS_SPRING } from "@/lib/motion";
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
    <section className="relative overflow-hidden pb-16 pt-8 sm:pt-12 lg:pb-20 lg:pt-16">
      <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.02fr)] lg:gap-14">
          {/* Left: pitch. Version and license live in the subcopy and the
              footer, not in a pill parked above the headline. */}
          <m.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={DASH_MOTION.spatial}
            className="min-w-0"
          >
            <h1 className="font-display text-balance text-4xl font-extrabold leading-[1.08] tracking-tight text-on-surface sm:text-5xl sm:leading-[1.05] lg:text-[3.6rem] lg:leading-[1.04]">
              Your device, fully orchestrated.
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-on-surface-variant sm:text-lg">
              {appManifest.toolCount} precision tools in one Material 3 Expressive app. Now v
              {appManifest.app.versionName}. Local-first with SQLCipher-encrypted vaults, no
              accounts, no ads, no trackers. Open source under {appManifest.app.license}.
            </p>

            {/* Tactile Expressive CTAs */}
            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <m.button
                type="button"
                onClick={onOpenDownload}
                whileTap={{ scale: 0.96 }}
                transition={PRESS_SPRING}
                className="inline-flex min-h-[52px] items-center gap-2.5 rounded-full px-7 py-3.5 text-sm font-bold transition-[filter] duration-150 active:brightness-95 [@media(hover:hover)]:hover:brightness-[1.06]"
                style={{
                  background: "hsl(var(--md-primary))",
                  color: "hsl(var(--md-on-primary))",
                }}
              >
                <Symbol name="download" size={20} filled />
                <span>Download v{appManifest.app.versionName} APK</span>
              </m.button>

              <m.a
                href="#catalog"
                whileTap={{ scale: 0.97 }}
                transition={PRESS_SPRING}
                className="inline-flex min-h-[52px] items-center gap-2 rounded-[24px] px-6 py-3.5 text-sm font-semibold no-underline transition-[filter] duration-150 active:brightness-95 [@media(hover:hover)]:hover:brightness-[1.05]"
                style={{
                  background: "hsl(var(--md-surface-container-high))",
                  color: "hsl(var(--md-on-surface))",
                  border: "1px solid hsl(var(--md-outline-variant) / 0.55)",
                }}
              >
                <Symbol name="apps" size={19} />
                <span>See what&apos;s inside</span>
              </m.a>
            </div>

          </m.div>

          {/* Right: Live Interactive Android Device Showcase */}
          <m.div
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ ...DASH_MOTION.spatial, delay: 0.08 }}
            className="relative w-full min-w-0"
          >
            {/* Outer Device Frame */}
            <div
              className="relative overflow-hidden rounded-[28px] border p-4 transition-colors duration-300 sm:p-5"
              style={{
                background: palette.surface,
                color: palette.onSurface,
                borderColor: palette.border,
                boxShadow: "0 20px 44px -22px hsl(0 0% 0% / 0.45)",
              }}
            >
              {/* Android status bar */}
              <div
                aria-hidden="true"
                className="flex items-center justify-between pb-3 text-[11px] font-semibold leading-none tracking-wide"
                style={{ color: palette.onSurfaceMuted }}
              >
                <span className="tabular-nums">
                  {new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                </span>
                <span className="flex items-center gap-1">
                  <Symbol name="signal_cellular_alt" size={14} />
                  <Symbol name="wifi" size={14} />
                  <Symbol name="battery_full" size={16} />
                </span>
              </div>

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

                {/* Segmented skin toggle: selected segment takes the full
                    pill shape, unselected segments stay medium. */}
                <div
                  role="group"
                  aria-label="Preview app skin"
                  className="flex items-center gap-1"
                >
                  {palettes.map((p) => {
                    const active = p.id === palette.id;
                    return (
                      <m.button
                        key={p.id}
                        type="button"
                        onClick={() => setPaletteId(p.id)}
                        aria-pressed={active}
                        whileTap={{ scale: 0.96 }}
                        transition={PRESS_SPRING}
                        className={`shape-morph-fast relative min-h-[44px] px-3.5 py-1.5 text-xs font-semibold active:brightness-95 [@media(hover:hover)]:hover:brightness-105 ${active ? "rounded-full" : "rounded-[12px]"}`}
                        style={{
                          background: active ? "transparent" : palette.surfaceHigh,
                          color: active ? palette.onPrimary : palette.onSurfaceMuted,
                        }}
                      >
                        {active && (
                          <m.span
                            layoutId="hero-palette-pill"
                            transition={DASH_MOTION.spatial}
                            className="absolute inset-0 rounded-full transition-[background-color] duration-200"
                            style={{ background: palette.primary }}
                          />
                        )}
                        <span className="relative z-10 inline-flex items-center gap-1">
                          {active && <Symbol name="check" size={13} />}
                          {p.label}
                        </span>
                      </m.button>
                    );
                  })}
                </div>
              </div>

              {/* Expressive Category Rail */}
              <div
                role="group"
                aria-label="Interactive dashboard categories"
                className="fade-edge-x flex gap-1.5 overflow-x-auto px-2 pb-2"
              >
                {categories.map((cat) => {
                  const active = cat.id === activeCatId;
                  return (
                    <m.button
                      key={cat.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSelectCategory(cat.id)}
                      whileTap={{ scale: 0.96 }}
                      transition={PRESS_SPRING}
                      className="shape-morph-fast relative min-h-[44px] shrink-0 rounded-[20px] px-4 py-2 text-xs font-semibold active:brightness-95 [@media(hover:hover)]:hover:brightness-105"
                      style={{
                        color: active ? palette.onPrimary : palette.onSurfaceMuted,
                        background: active ? "transparent" : palette.surfaceHigh,
                      }}
                    >
                      {active && (
                        <m.span
                          layoutId="hero-cat-pill"
                          transition={DASH_MOTION.spatial}
                          className="absolute inset-0 rounded-[20px] transition-[background-color] duration-200"
                          style={{ background: palette.primary }}
                        />
                      )}
                      <span className="relative z-10">{cat.name}</span>
                    </m.button>
                  );
                })}
              </div>

              {/* Tactile Tool Grid */}
              <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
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
                        whileTap={{ scale: 0.95 }}
                        transition={PRESS_SPRING}
                        type="button"
                        onClick={() => setSelectedTool(tool)}
                        className="shape-morph-fast flex min-h-[82px] min-w-0 flex-col items-start justify-between p-3.5 text-left active:brightness-95 [@media(hover:hover)]:hover:brightness-105"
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
                    initial={{ opacity: 0, y: 8, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.99 }}
                    transition={{
                      y: DASH_MOTION.spatial,
                      scale: DASH_MOTION.spatial,
                      opacity: DASH_MOTION.effects,
                    }}
                    className="mt-3.5 flex items-start justify-between gap-3 rounded-[24px] p-4"
                    style={{
                      background: palette.surfaceHigh,
                      border: `1px solid ${palette.border}`,
                    }}
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-[14px]"
                        style={{
                          background: `${selectedTool.accent}22`,
                          color: selectedTool.accent,
                        }}
                      >
                        <Symbol name={selectedTool.icon} size={22} filled />
                      </span>
                      <div className="min-w-0">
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
                            {selectedTool.requiresNetwork ? "Connects on tap" : "Offline"}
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
