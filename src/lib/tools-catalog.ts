import rawManifest from "@/generated/app-manifest.json";
import { appManifestSchema, type AppManifest, type ManifestCategory, type ManifestTool } from "@/lib/app-manifest.schema";

export { androidVersionLabel } from "@/lib/release";

export const appManifest: AppManifest = appManifestSchema.parse(rawManifest);

export interface Tool {
  slug: string;
  name: string;
  desc: string;
  route: string;
  icon: string;
  accent: string;
  beta: boolean;
  requiresNetwork: boolean;
}

export interface Category {
  id: string;
  icon: string;
  name: string;
  tools: Tool[];
  color: "primary" | "secondary" | "tertiary";
}

const CATEGORY_ICON_MAP: Record<string, string> = {
  "smart-flow": "auto_awesome",
  "time-agenda": "schedule",
  "media-audio": "library_music",
  "utilities-math": "construction",
  "sensors-vision": "explore",
  "system-health": "tune",
};

const CATEGORY_COLOR_MAP: Record<string, "primary" | "secondary" | "tertiary"> = {
  "smart-flow": "primary",
  "time-agenda": "secondary",
  "media-audio": "tertiary",
  "utilities-math": "primary",
  "sensors-vision": "secondary",
  "system-health": "tertiary",
};

function mapTool(t: ManifestTool): Tool {
  return {
    slug: t.slug,
    name: t.name,
    desc: t.description,
    route: t.route,
    icon: t.icon,
    accent: t.accent,
    beta: t.beta,
    requiresNetwork: t.requiresNetwork,
  };
}

function mapCategory(c: ManifestCategory): Category {
  return {
    id: c.id,
    icon: CATEGORY_ICON_MAP[c.id] ?? "apps",
    name: c.name,
    tools: c.tools.map(mapTool),
    color: CATEGORY_COLOR_MAP[c.id] ?? "primary",
  };
}

export const categories: Category[] = appManifest.categories.map(mapCategory);

export const totalTools: number = appManifest.toolCount;

export const allTools: Array<Tool & { categoryId: string; categoryName: string }> =
  categories.flatMap((cat) =>
    cat.tools.map((tool) => ({
      ...tool,
      categoryId: cat.id,
      categoryName: cat.name,
    })),
  );
