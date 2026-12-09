import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useSkins } from "@/hooks/useSkins";
import { SkinContext, type SkinContextValue } from "@/components/theme/skin-context";
import {
  DEFAULT_SKIN,
  SITE_DEFAULT_SKIN_ID,
  applySkinTheme,
  readStoredSkinId,
  readStoredSkinMode,
  readStoredModePref,
  resolveModeWithPreference,
  storeSkinId,
  storeModePref,
  type ThemeModeChoice,
} from "@/lib/skins";

function systemPrefersDark(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return true;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export const SkinProvider = ({ children }: { children: ReactNode }) => {
  const { skins, included, featured, presets, community, loading, degraded, refresh } = useSkins();
  const [activeId, setActiveIdState] = useState<string>(() => readStoredSkinId() ?? SITE_DEFAULT_SKIN_ID);
  const [storedSkinMode, setStoredSkinMode] = useState(() => readStoredSkinMode());
  const [modePreference, setModePreferenceState] = useState<ThemeModeChoice>(() => readStoredModePref());
  const [systemDark, setSystemDark] = useState<boolean>(systemPrefersDark);

  useEffect(() => {
    if (!window.matchMedia) return;
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  const activeSkin = useMemo(
    () => skins.find((skin) => skin.id === activeId) ?? DEFAULT_SKIN,
    [skins, activeId]
  );

  // While a stored community skin is still loading, `activeSkin` is the
  // site-default fallback. Resolve the mode from the mode stored beside the
  // skin id instead, matching the boot script in index.html, so first paint
  // is not flipped to the default skin's mode and back when the feed lands.
  const resolvedMode = useMemo(
    () =>
      resolveModeWithPreference(
        modePreference,
        activeSkin.id === activeId ? activeSkin.themeMode : storedSkinMode ?? activeSkin.themeMode,
        systemDark
      ),
    [modePreference, activeSkin, activeId, storedSkinMode, systemDark]
  );

  const selectSkin = useCallback((id: string) => {
    const next = skins.find((skin) => skin.id === id);
    if (!next) return;
    setActiveIdState(next.id);
    setStoredSkinMode(next.themeMode);
    storeSkinId(next.id, next.themeMode);
  }, [skins]);

  const setModePreference = useCallback((mode: ThemeModeChoice) => {
    setModePreferenceState(mode);
    storeModePref(mode);
  }, []);

  const toggleMode = useCallback(() => {
    const next = resolvedMode === "DARK" ? "LIGHT" : "DARK";
    setModePreference(next);
  }, [resolvedMode, setModePreference]);

  // If a stored community skin was unpublished, fall back to the site default.
  // Never do this on a degraded feed: a network blip would otherwise erase
  // the saved choice from localStorage even though the skin still exists.
  useEffect(() => {
    if (loading || degraded) return;
    if (!skins.some((skin) => skin.id === activeId)) {
      setActiveIdState(SITE_DEFAULT_SKIN_ID);
      storeSkinId(SITE_DEFAULT_SKIN_ID, "DARK");
    }
  }, [loading, degraded, skins, activeId]);

  useEffect(() => {
    // Do not paint the fallback default skin (or its favicon) over a stored
    // community skin that has not resolved yet; the boot theme stands until
    // the feed decides. A degraded feed resolves with loading=false and does
    // paint the default, while the stored id survives in localStorage.
    if (loading && activeSkin.id !== activeId) return;
    applySkinTheme(activeSkin, resolvedMode);
    document
      .querySelectorAll('meta[name="color-scheme"]')
      .forEach((meta) => meta.setAttribute("content", resolvedMode.toLowerCase()));
  }, [activeSkin, resolvedMode, loading, activeId]);

  const value = useMemo<SkinContextValue>(
    () => ({
      skins,
      included,
      featured,
      presets,
      community,
      activeSkin,
      activeId: activeSkin.id,
      gradient: activeSkin.gradient,
      modePreference,
      resolvedMode,
      setModePreference,
      toggleMode,
      loading,
      degraded,
      selectSkin,
      refresh,
    }),
    [skins, included, featured, presets, community, activeSkin, modePreference, resolvedMode, setModePreference, toggleMode, loading, degraded, selectSkin, refresh]
  );

  return <SkinContext.Provider value={value}>{children}</SkinContext.Provider>;
};
