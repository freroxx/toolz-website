import { appManifest } from "@/lib/tools-catalog";

export interface AppScreenshot {
  id: string;
  src: string;
  route: string;
  caption: string;
  width: number;
  height: number;
}

export const APP_SCREENSHOTS: AppScreenshot[] = appManifest.screenshots.map((shot) => ({
  id: shot.id,
  src: `/app/${shot.id}.webp`,
  route: shot.route,
  caption: shot.caption,
  width: shot.width,
  height: shot.height,
}));
