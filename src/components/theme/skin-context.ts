import { createContext, useContext } from "react";
import type { ResolvedMode, SiteSkin, ThemeModeChoice } from "@/lib/skins";

export interface SkinContextValue {
  skins: SiteSkin[];
  included: SiteSkin[];
  featured: SiteSkin[];
  presets: SiteSkin[];
  community: SiteSkin[];
  activeSkin: SiteSkin;
  activeId: string;
  /** Active skin's gradient flag, for surfaces that paint gradient text. */
  gradient: boolean;
  modePreference: ThemeModeChoice;
  resolvedMode: ResolvedMode;
  setModePreference: (mode: ThemeModeChoice) => void;
  toggleMode: () => void;
  loading: boolean;
  degraded: boolean;
  selectSkin: (id: string) => void;
  refresh: () => void;
}

export const SkinContext = createContext<SkinContextValue | null>(null);

export function useSkin(): SkinContextValue {
  const context = useContext(SkinContext);
  if (!context) throw new Error("useSkin must be used inside <SkinProvider>");
  return context;
}
