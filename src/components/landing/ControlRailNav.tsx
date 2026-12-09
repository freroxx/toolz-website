import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, m } from "framer-motion";
import SkinIcon from "@/components/theme/SkinIcon";
import { useSkin } from "@/components/theme/skin-context";
import { Symbol } from "@/components/ui/Symbol";
import { DASH_MOTION } from "@/lib/motion";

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
  { label: "Docs", to: "/docs", icon: "menu_book" },
  { label: "Security", to: "/security", icon: "verified_user" },
];

export function ControlRailNav() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { activeSkin, resolvedMode, toggleMode } = useSkin();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  // M3 app bar: container deepens to surface-container once content scrolls under it.
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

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
    if (to.startsWith("/#")) return false;
    return pathname === to || pathname.startsWith(`${to}/`);
  };

  // Hash links to home sections: route first when needed, then scroll.
  // Plain react-router navigation lands at the top and never finds the anchor.
  const goToHash = (event: MouseEvent, to: string) => {
    if (!to.startsWith("/#")) return;
    event.preventDefault();
    const id = to.slice(2);
    setMobileOpen(false);
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const scroll = () => {
      const el = document.getElementById(id);
      if (!el) return;
      el.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
      el.focus({ preventScroll: true });
    };
    if (pathname === "/") {
      scroll();
    } else {
      navigate(`/#${id}`);
      window.setTimeout(scroll, 400);
    }
  };

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:inline-flex focus:min-h-[44px] focus:items-center focus:rounded-[16px] focus:px-4 focus:py-3 focus:text-sm focus:font-semibold"
        style={{
          background: "hsl(var(--md-primary))",
          color: "hsl(var(--md-on-primary))",
        }}
      >
        Skip to main content
      </a>

      <header
        className="sticky top-0 z-40 border-b transition-[background-color] duration-200"
        style={{
          background: scrolled
            ? "hsl(var(--md-surface-container))"
            : "hsl(var(--md-surface) / 0.97)",
          borderColor: "hsl(var(--md-outline-variant) / 0.35)",
        }}
      >
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-2.5 sm:px-6">
          <Link
            to="/"
            className="group flex min-h-[44px] items-center gap-3 rounded-[16px] px-1.5 py-1 text-on-surface no-underline"
          >
            <div className="transition-transform duration-200 ease-out motion-reduce:transform-none [@media(hover:hover)]:group-hover:-rotate-6 [@media(hover:hover)]:group-hover:scale-105">
              <SkinIcon skin={activeSkin} size={36} />
            </div>
            <span className="text-lg font-bold tracking-tight">Toolz</span>
          </Link>

          {/* Desktop Control Rail */}
          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-1 rounded-[32px] p-1.5 lg:flex"
            style={{
              background: "hsl(var(--md-surface-container))",
              border: "1px solid hsl(var(--md-outline-variant) / 0.45)",
            }}
          >
            {NAV_ITEMS.map((item) => {
              const active = isActive(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={(e) => goToHash(e, item.to)}
                  className="relative flex min-h-[44px] items-center gap-1.5 rounded-[28px] px-3.5 py-2 text-sm font-medium no-underline transition-[filter] duration-150 active:brightness-95 [@media(hover:hover)]:hover:brightness-110"
                  style={{
                    color: active
                      ? "hsl(var(--md-on-primary-container))"
                      : "hsl(var(--md-on-surface-variant))",
                  }}
                >
                  {active && (
                    <m.span
                      layoutId="nav-active-pill"
                      transition={DASH_MOTION.fast}
                      className="absolute inset-0 rounded-[28px]"
                      style={{ background: "hsl(var(--md-primary-container))" }}
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-1.5">
                    <Symbol name={item.icon} size={18} filled={active} />
                    <span>{item.label}</span>
                  </span>
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <m.button
              type="button"
              onClick={toggleMode}
              whileTap={{ scale: 0.92 }}
              transition={DASH_MOTION.fast}
              aria-label={resolvedMode === "DARK" ? "Switch to light mode" : "Switch to dark mode"}
              className="grid h-11 w-11 place-items-center rounded-[16px] bg-surface-container text-on-surface transition-[background-color,filter] duration-150 active:brightness-95 [@media(hover:hover)]:hover:bg-surface-container-high"
            >
              <Symbol name={resolvedMode === "DARK" ? "light_mode" : "dark_mode"} size={20} />
            </m.button>

            <m.button
              ref={triggerRef}
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              whileTap={{ scale: 0.92 }}
              transition={DASH_MOTION.fast}
              aria-expanded={mobileOpen}
              aria-controls="mobile-control-drawer"
              aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
              className="grid h-11 w-11 place-items-center rounded-[16px] bg-surface-container text-on-surface transition-[background-color,filter] duration-150 active:brightness-95 [@media(hover:hover)]:hover:bg-surface-container-high lg:hidden"
            >
              <Symbol name={mobileOpen ? "close" : "menu"} size={22} />
            </m.button>
          </div>
        </div>

        {/* Mobile Drawer */}
        <AnimatePresence>
          {mobileOpen && (
            <m.nav
              id="mobile-control-drawer"
              aria-label="Mobile navigation"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={DASH_MOTION.settled}
              className="overflow-hidden border-t px-4 py-3 lg:hidden"
              style={{
                background: "hsl(var(--md-surface-container-low))",
                borderColor: "hsl(var(--md-outline-variant) / 0.4)",
              }}
            >
              <div className="grid grid-cols-2 gap-2">
                {NAV_ITEMS.map((item) => {
                  const active = isActive(item.to);
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      onClick={(e) => {
                        setMobileOpen(false);
                        goToHash(e, item.to);
                      }}
                      className="flex min-h-[44px] items-center gap-2.5 rounded-[16px] px-3.5 py-2 text-sm font-medium no-underline transition-[transform,filter] duration-150 active:scale-[0.97] active:brightness-95 [@media(hover:hover)]:hover:brightness-105"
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
            </m.nav>
          )}
        </AnimatePresence>
      </header>
    </>
  );
}

export default ControlRailNav;
