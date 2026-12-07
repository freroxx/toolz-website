import { describe, expect, it } from "vitest";
import { appManifestSchema } from "@/lib/app-manifest.schema";
import { allTools, appManifest, categories, totalTools } from "@/lib/tools-catalog";
import { APP_SCREENSHOTS } from "@/lib/screenshots";

describe("app manifest sync", () => {
  it("parses the generated manifest with valid schemaVersion and counts", () => {
    const parsed = appManifestSchema.parse(appManifest);
    expect(parsed.schemaVersion).toBe(1);
    const counted = parsed.categories.reduce((sum, c) => sum + c.tools.length, 0);
    expect(parsed.toolCount).toBe(counted);
    expect(totalTools).toBe(counted);
    expect(allTools.length).toBe(counted);
    expect(categories.length).toBe(6);
  });

  it("ensures every tool has a unique slug, non-empty description, and Material Symbol icon", () => {
    const slugs = new Set<string>();
    for (const tool of allTools) {
      expect(tool.slug.length).toBeGreaterThan(0);
      expect(slugs.has(tool.slug)).toBe(false);
      slugs.add(tool.slug);
      expect(tool.desc.trim().length).toBeGreaterThan(0);
      expect(tool.icon.trim().length).toBeGreaterThan(0);
    }
  });

  it("never exposes external i.ibb.co screenshot URLs", () => {
    for (const shot of APP_SCREENSHOTS) {
      expect(shot.src.startsWith("/app/")).toBe(true);
      expect(shot.src).not.toContain("i.ibb.co");
    }
  });
});
