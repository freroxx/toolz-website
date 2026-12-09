import { useState } from "react";
import { m } from "framer-motion";
import { useSkin } from "@/components/theme/skin-context";
import SkinIcon from "@/components/theme/SkinIcon";
import { Symbol } from "@/components/ui/Symbol";
import { SITE_DEFAULT_SKIN_ID } from "@/lib/skins";
import { DASH_MOTION } from "@/lib/motion";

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

  return (
    <section
      id="skins"
      aria-labelledby="skin-studio-heading"
      className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:py-20"
    >
      <m.div
        initial={{ opacity: 0, y: 18 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.15 }}
        transition={DASH_MOTION.spatial}
        className="relative overflow-hidden rounded-[36px] p-6 sm:p-10"
        style={{
          background: "hsl(var(--md-surface-container))",
          border: "1px solid hsl(var(--md-outline-variant) / 0.45)",
        }}
      >
        {/* Subtle tonal glow behind the launcher icon */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-16 -top-16 h-64 w-64 rounded-full opacity-25 blur-3xl"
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
                className="text-3xl font-extrabold tracking-tight text-on-surface"
              >
                Skin Studio
              </h2>
              <p className="mt-1 text-sm text-on-surface-variant sm:text-base">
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
              className="flex items-center gap-1 rounded-[32px] p-1"
              style={{ background: "hsl(var(--md-surface-container-high))" }}
            >
              {(["SYSTEM", "LIGHT", "DARK"] as const).map((mode) => {
                const active = modePreference === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setModePreference(mode)}
                    aria-pressed={active}
                    className="relative min-h-[38px] rounded-[28px] px-3.5 py-1 text-xs font-semibold transition-colors"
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
                  </button>
                );
              })}
            </div>

            {activeId !== SITE_DEFAULT_SKIN_ID && (
              <m.button
                type="button"
                whileTap={{ scale: 0.95 }}
                transition={DASH_MOTION.fast}
                onClick={() => selectSkin(SITE_DEFAULT_SKIN_ID)}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-[18px] px-4 py-2 text-xs font-bold"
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
        <div className="relative mt-7 flex items-center gap-2">
          {(
            [
              { id: "included", label: `Built-in (${included.length + 1})` },
              { id: "community", label: `Community (${community.length})` },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                aria-pressed={active}
                className="relative min-h-[42px] rounded-[32px] px-4 py-1.5 text-sm font-semibold transition-colors"
                style={{
                  background: active ? "transparent" : "hsl(var(--md-surface-container-high))",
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
              </button>
            );
          })}
        </div>

        {/* States & Skin Grid */}
        {tab === "community" && loading ? (
          <div
            className="mt-6 rounded-[24px] p-8 text-center text-sm text-on-surface-variant"
            style={{ background: "hsl(var(--md-surface-container-low))" }}
          >
            Loading community skins from /api/skins...
          </div>
        ) : tab === "community" && degraded ? (
          <div
            className="mt-6 flex flex-col items-center gap-3 rounded-[24px] p-8 text-center"
            style={{ background: "hsl(var(--md-surface-container-low))" }}
          >
            <p className="text-sm font-medium text-on-surface">
              Could not reach the community skins feed right now.
            </p>
            <button
              type="button"
              onClick={refresh}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[16px] px-4 py-2 text-sm font-semibold"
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
            className="mt-6 rounded-[24px] p-8 text-center text-sm text-on-surface-variant"
            style={{ background: "hsl(var(--md-surface-container-low))" }}
          >
            No community skins published yet. Share one from Toolz on Android to see it here.
          </div>
        ) : (
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visibleSkins.map((skin) => {
              const selected = skin.id === activeId;
              return (
                <m.button
                  key={skin.id}
                  type="button"
                  whileHover={{ y: -2, scale: 1.01 }}
                  whileTap={{ scale: 0.97 }}
                  transition={DASH_MOTION.fast}
                  onClick={() => selectSkin(skin.id)}
                  aria-pressed={selected}
                  className="flex min-h-[78px] items-center gap-3.5 rounded-[24px] p-4 text-left transition-colors"
                  style={{
                    background: selected
                      ? "hsl(var(--md-primary-container))"
                      : "hsl(var(--md-surface-container-low))",
                    color: selected
                      ? "hsl(var(--md-on-primary-container))"
                      : "hsl(var(--md-on-surface))",
                    border: selected
                      ? "2px solid hsl(var(--md-primary))"
                      : "1px solid hsl(var(--md-outline-variant) / 0.4)",
                  }}
                >
                  <SkinIcon skin={skin} size={44} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-bold">{skin.name}</span>
                      {selected && <Symbol name="check_circle" size={18} filled />}
                    </div>
                    <p className="mt-0.5 truncate text-xs opacity-80">
                      {skin.description || `By ${skin.author || "Toolz"}`}
                    </p>
                  </div>
                </m.button>
              );
            })}
          </div>
        )}
      </m.div>
    </section>
  );
}

export default SkinStudioSection;
