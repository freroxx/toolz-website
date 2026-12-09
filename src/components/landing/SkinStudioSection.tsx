import { useState } from "react";
import { m } from "framer-motion";
import { useSkin } from "@/components/theme/skin-context";
import SkinIcon from "@/components/theme/SkinIcon";
import { Symbol } from "@/components/ui/Symbol";
import { ExpressiveReveal } from "@/components/expressive/ExpressiveReveal";
import { SITE_DEFAULT_SKIN_ID } from "@/lib/skins";
import { DASH_MOTION } from "@/lib/motion";

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface";

export function SkinStudioSection() {
  const {
    skins,
    included,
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

  const [tab, setTab] = useState<"included" | "community">("included");
  const visibleSkins =
    tab === "included"
      ? skins.filter((s) => s.source === "site" || s.source === "included")
      : community;

  // Tile lift is a pointer affordance: touch taps get the press spring
  // only, with no sticky hover state after finger-up.
  const canHover =
    typeof window !== "undefined" &&
    window.matchMedia("(hover: hover) and (pointer: fine)").matches;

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
        {/* Subtle tonal glow behind the launcher icon */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-16 -top-16 h-64 w-64 rounded-full opacity-20 blur-3xl transition-[background-color] duration-500 motion-reduce:transition-none"
          style={{ background: activeSkin.icon.bodyStart }}
        />

        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-5">
            <m.div
              key={activeSkin.id}
              initial={{ scale: 0.84, rotate: -10 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={DASH_MOTION.fast}
              className="shrink-0"
            >
              <SkinIcon skin={activeSkin} size={68} />
            </m.div>
            <div>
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
                    className={`relative inline-flex min-h-[44px] items-center justify-center rounded-[28px] px-4 py-1 text-xs font-semibold ${focusRing}`}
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
                        className="absolute inset-0 rounded-[28px]"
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

        {/* Source tabs */}
        <div className="relative mt-7 flex flex-wrap items-center gap-2">
          {(
            [
              { id: "included", label: `Built-in (${included.length + 1})` },
              { id: "community", label: `Community (${community.length})` },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <m.button
                key={item.id}
                type="button"
                whileTap={{ scale: 0.97 }}
                transition={DASH_MOTION.fast}
                onClick={() => setTab(item.id)}
                aria-pressed={active}
                className={`relative inline-flex min-h-[44px] items-center justify-center rounded-[32px] border px-4 py-1.5 text-sm font-semibold tabular-nums ${focusRing}`}
                style={{
                  background: active ? "transparent" : "hsl(var(--md-surface-container-high))",
                  borderColor: active ? "transparent" : "hsl(var(--md-outline-variant) / 0.35)",
                  color: active
                    ? "hsl(var(--md-on-primary-container))"
                    : "hsl(var(--md-on-surface-variant))",
                }}
              >
                {active && (
                  <m.span
                    layoutId="skin-tab-pill"
                    transition={DASH_MOTION.fast}
                    className="absolute inset-0 rounded-[32px]"
                    style={{ background: "hsl(var(--md-primary-container))" }}
                  />
                )}
                <span className="relative z-10">{item.label}</span>
              </m.button>
            );
          })}
        </div>

        {/* States & Skin Grid */}
        {tab === "community" && loading ? (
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
        ) : visibleSkins.length === 0 ? (
          <div
            role="status"
            className="mt-6 flex flex-col items-center gap-3 rounded-[24px] p-8 text-center"
            style={{ background: "hsl(var(--md-surface-container-low))" }}
          >
            <span className="grid h-12 w-12 place-items-center rounded-full bg-surface-container-high text-on-surface-variant">
              <Symbol name="palette" size={24} />
            </span>
            <p className="max-w-sm text-pretty text-sm leading-relaxed text-on-surface-variant">
              {tab === "community"
                ? "No community skins published yet. Share one from Toolz on Android to see it here."
                : "No built-in skins available right now."}
            </p>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visibleSkins.map((skin) => {
              const selected = skin.id === activeId;
              const subtitle = skin.description
                ? skin.source === "community" && skin.author
                  ? `${skin.description} · By ${skin.author}`
                  : skin.description
                : `By ${skin.author || "Toolz"}`;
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
            })}
          </div>
        )}
        </div>
      </ExpressiveReveal>
    </section>
  );
}

export default SkinStudioSection;
