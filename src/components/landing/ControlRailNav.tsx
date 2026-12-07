import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import SkinIcon from "@/components/theme/SkinIcon";
import { useSkin } from "@/components/theme/skin-context";
import { Symbol } from "@/components/ui/Symbol";

interface NavItem {
  label: string;
  to: string;
  icon: string;
}

const NAV_ITEMS: NavItem[] = [
  { label: "Tools", to: "/#catalog", icon: "apps" },
  { label: "Skins", to: "/#skins", icon: "palette" },
  { label: "Downloads", to: "/downloads", icon: "download" },
  { label: "Specs", to: "/spec", icon: "smartphone" },
  { label: "News", to: "/news", icon: "newspaper" },
  { label: "Security", to: "/security", icon: "verified_user" },
];

export function ControlRailNav() {
  const { pathname } = useLocation();
  const { activeSkin, resolvedMode, toggleMode } = useSkin();
  const [mobileOpen, setMobileOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  const isActive = (to: string) => {
    if (to.startsWith("/#")) return pathname === "/";
    return pathname === to || pathname.startsWith(`${to}/`);
  };

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-[16px] focus:px-4 focus:py-3 focus:text-sm focus:font-semibold"
        style={{
          background: "hsl(var(--md-primary))",
          color: "hsl(var(--md-on-primary))",
        }}
      >
        Skip to main content
      </a>

      <header
        className="sticky top-0 z-40 border-b"
        style={{
          background: "hsl(var(--md-surface) / 0.92)",
          backdropFilter: "blur(12px)",
          borderColor: "hsl(var(--md-outline-variant) / 0.55)",
        }}
      >
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link
            to="/"
            className="flex min-h-[44px] items-center gap-3 rounded-[16px] px-1.5 py-1 text-on-surface no-underline"
          >
            <SkinIcon skin={activeSkin} size={34} />
            <span className="text-lg font-semibold tracking-tight">Toolz</span>
          </Link>

          {/* Desktop Control Rail */}
          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-1 rounded-[32px] p-1 md:flex"
            style={{
              background: "hsl(var(--md-surface-container))",
              border: "1px solid hsl(var(--md-outline-variant) / 0.5)",
            }}
          >
            {NAV_ITEMS.map((item) => {
              const active = isActive(item.to) && !item.to.startsWith("/#");
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className="flex min-h-[40px] items-center gap-1.5 rounded-[28px] px-3.5 py-1.5 text-sm font-medium no-underline transition-colors"
                  style={{
                    background: active ? "hsl(var(--md-primary-container))" : "transparent",
                    color: active
                      ? "hsl(var(--md-on-primary-container))"
                      : "hsl(var(--md-on-surface-variant))",
                  }}
                >
                  <Symbol name={item.icon} size={18} filled={active} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleMode}
              aria-label={resolvedMode === "DARK" ? "Switch to light mode" : "Switch to dark mode"}
              className="grid h-11 w-11 place-items-center rounded-[16px] transition-colors hover:bg-surface-container-high"
              style={{
                background: "hsl(var(--md-surface-container))",
                color: "hsl(var(--md-on-surface))",
              }}
            >
              <Symbol name={resolvedMode === "DARK" ? "light_mode" : "dark_mode"} size={20} />
            </button>

            <button
              ref={triggerRef}
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-expanded={mobileOpen}
              aria-controls="mobile-control-drawer"
              aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
              className="grid h-11 w-11 place-items-center rounded-[16px] md:hidden"
              style={{
                background: "hsl(var(--md-surface-container))",
                color: "hsl(var(--md-on-surface))",
              }}
            >
              <Symbol name={mobileOpen ? "close" : "menu"} size={22} />
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <nav
            id="mobile-control-drawer"
            aria-label="Mobile navigation"
            className="border-t px-4 py-3 md:hidden"
            style={{
              background: "hsl(var(--md-surface-container-low))",
              borderColor: "hsl(var(--md-outline-variant) / 0.5)",
            }}
          >
            <div className="grid grid-cols-2 gap-2">
              {NAV_ITEMS.map((item) => {
                const active = isActive(item.to) && !item.to.startsWith("/#");
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileOpen(false)}
                    className="flex min-h-[44px] items-center gap-2.5 rounded-[16px] px-3.5 py-2 text-sm font-medium no-underline"
                    style={{
                      background: active
                        ? "hsl(var(--md-primary-container))"
                        : "hsl(var(--md-surface-container))",
                      color: active
                        ? "hsl(var(--md-on-primary-container))"
                        : "hsl(var(--md-on-surface))",
                    }}
                  >
                    <Symbol name={item.icon} size={18} filled={active} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </nav>
        )}
      </header>
    </>
  );
}

export default ControlRailNav;
