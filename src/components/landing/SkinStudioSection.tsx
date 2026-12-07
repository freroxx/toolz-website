import { useState } from "react";
import { useSkin } from "@/components/theme/skin-context";
import SkinIcon from "@/components/theme/SkinIcon";
import { Symbol } from "@/components/ui/Symbol";
import { SITE_DEFAULT_SKIN_ID } from "@/lib/skins";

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
      <div
        className="rounded-[32px] p-6 sm:p-10"
        style={{
          background: "hsl(var(--md-surface-container))",
          border: "1px solid hsl(var(--md-outline-variant) / 0.55)",
        }}
      >
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-4">
            <SkinIcon skin={activeSkin} size={56} />
            <div>
              <h2 id="skin-studio-heading" className="text-3xl font-bold tracking-tight text-on-surface">
                Skin Studio
              </h2>
              <p className="mt-1 text-sm text-on-surface-variant sm:text-base">
                Pick any app skin to recolour the site and launcher mark. Active:{" "}
                <strong className="font-semibold text-on-surface">{activeSkin.name}</strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Mode choice */}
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
                    className="min-h-[36px] rounded-[28px] px-3 py-1 text-xs font-medium transition-colors"
                    style={{
                      background: active ? "hsl(var(--md-primary))" : "transparent",
                      color: active ? "hsl(var(--md-on-primary))" : "hsl(var(--md-on-surface-variant))",
                    }}
                  >
                    {mode === "SYSTEM" ? "System" : mode === "LIGHT" ? "Light" : "Dark"}
                  </button>
                );
              })}
            </div>

            {activeId !== SITE_DEFAULT_SKIN_ID && (
              <button
                type="button"
                onClick={() => selectSkin(SITE_DEFAULT_SKIN_ID)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[16px] px-3.5 py-2 text-xs font-semibold"
                style={{
                  background: "hsl(var(--md-surface-container-highest))",
                  color: "hsl(var(--md-on-surface))",
                }}
              >
                <Symbol name="restart_alt" size={16} />
                <span>Reset default</span>
              </button>
            )}
          </div>
        </div>

        {/* Source tabs */}
        <div className="mt-6 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab("included")}
            aria-pressed={tab === "included"}
            className="min-h-[40px] rounded-[32px] px-4 py-1.5 text-sm font-medium"
            style={{
              background:
                tab === "included"
                  ? "hsl(var(--md-primary-container))"
                  : "hsl(var(--md-surface-container-high))",
              color:
                tab === "included"
                  ? "hsl(var(--md-on-primary-container))"
                  : "hsl(var(--md-on-surface-variant))",
            }}
          >
            Built-in ({included.length + 1})
          </button>
          <button
            type="button"
            onClick={() => setTab("community")}
            aria-pressed={tab === "community"}
            className="min-h-[40px] rounded-[32px] px-4 py-1.5 text-sm font-medium"
            style={{
              background:
                tab === "community"
                  ? "hsl(var(--md-primary-container))"
                  : "hsl(var(--md-surface-container-high))",
              color:
                tab === "community"
                  ? "hsl(var(--md-on-primary-container))"
                  : "hsl(var(--md-on-surface-variant))",
            }}
          >
            Community ({community.length})
          </button>
        </div>

        {/* States & Skin Grid */}
        {tab === "community" && loading ? (
          <div className="mt-6 rounded-[24px] p-8 text-center text-sm text-on-surface-variant" style={{ background: "hsl(var(--md-surface-container-low))" }}>
            Loading community skins from /api/skins...
          </div>
        ) : tab === "community" && degraded ? (
          <div className="mt-6 flex flex-col items-center gap-3 rounded-[24px] p-8 text-center" style={{ background: "hsl(var(--md-surface-container-low))" }}>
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
          <div className="mt-6 rounded-[24px] p-8 text-center text-sm text-on-surface-variant" style={{ background: "hsl(var(--md-surface-container-low))" }}>
            No community skins published yet. Share one from Toolz on Android to see it here.
          </div>
        ) : (
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visibleSkins.map((skin) => {
              const selected = skin.id === activeId;
              return (
                <button
                  key={skin.id}
                  type="button"
                  onClick={() => selectSkin(skin.id)}
                  aria-pressed={selected}
                  className="flex min-h-[76px] items-center gap-3.5 rounded-[20px] p-4 text-left transition-colors"
                  style={{
                    background: selected
                      ? "hsl(var(--md-primary-container))"
                      : "hsl(var(--md-surface-container-low))",
                    color: selected
                      ? "hsl(var(--md-on-primary-container))"
                      : "hsl(var(--md-on-surface))",
                    border: selected
                      ? "2px solid hsl(var(--md-primary))"
                      : "1px solid hsl(var(--md-outline-variant) / 0.45)",
                  }}
                >
                  <span
                    className="grid h-11 w-11 shrink-0 place-items-center text-sm font-bold"
                    style={{
                      borderRadius: skin.shape === "CIRCLE" ? "9999px" : "14px",
                      background: skin.icon.bodyEnd && skin.iconGradient
                        ? `linear-gradient(135deg, ${skin.icon.bodyStart}, ${skin.icon.bodyEnd})`
                        : skin.icon.bodyStart,
                      border: `2px solid ${skin.icon.rim}`,
                      color: skin.icon.disc,
                    }}
                  >
                    T
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold">{skin.name}</span>
                      {selected && <Symbol name="check_circle" size={18} filled />}
                    </div>
                    <p className="mt-0.5 truncate text-xs opacity-80">
                      {skin.description || `By ${skin.author || "Toolz"}`}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

export default SkinStudioSection;
