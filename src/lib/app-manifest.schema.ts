import { z } from "zod";

export const manifestAppSchema = z.object({
  versionName: z.string().min(1),
  versionCode: z.number().int().positive(),
  minSdk: z.number().int().positive(),
  targetSdk: z.number().int().positive(),
  license: z.string().min(1),
  packageId: z.string().min(1),
});

export const manifestToolSchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  route: z.string().min(1),
  icon: z.string().min(1),
  accent: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  beta: z.boolean(),
  requiresNetwork: z.boolean(),
});

export const manifestCategorySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  tools: z.array(manifestToolSchema).min(1),
});

export const manifestSkinSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  author: z.string().default("Toolz"),
  description: z.string().default(""),
  themeMode: z.enum(["SYSTEM", "LIGHT", "DARK"]),
  dynamicColor: z.boolean(),
  primary: z.string().regex(/^#[0-9A-Fa-f]{6}$/).nullable(),
  secondary: z.string().regex(/^#[0-9A-Fa-f]{6}$/).nullable(),
  gradient: z.boolean(),
  iconPresetId: z.string().min(1),
  fontId: z.string().min(1).optional(),
  featured: z.boolean(),
});

export const manifestIconPresetSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  tag: z.string().min(1),
  rim: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  bodyStart: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  bodyEnd: z.string().regex(/^#[0-9A-Fa-f]{6}$/).nullable(),
  disc: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  themePrimaryLight: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  themeSecondaryLight: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  themePrimaryDark: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  themeSecondaryDark: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
});

export const manifestFontSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  category: z.string().min(1),
  cssStack: z.string().min(1),
  variable: z.boolean(),
  license: z.string().min(1),
});

export const manifestIntegrationSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  status: z.enum(["stable", "beta"]),
  summary: z.string().min(1),
});

export const manifestScreenshotSchema = z.object({
  id: z.string().min(1),
  file: z.string().min(1),
  route: z.string().min(1),
  caption: z.string().min(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  sha256: z.string().min(1),
});

export const appManifestSchema = z.object({
  schemaVersion: z.literal(1),
  app: manifestAppSchema,
  toolCount: z.number().int().positive(),
  categories: z.array(manifestCategorySchema).min(1),
  skins: z.array(manifestSkinSchema).min(1),
  iconPresets: z.array(manifestIconPresetSchema).min(1),
  fonts: z.array(manifestFontSchema).optional(),
  integrations: z.array(manifestIntegrationSchema),
  screenshots: z.array(manifestScreenshotSchema),
  assets: z.object({
    logo: z.string().min(1),
  }),
});

export type AppManifest = z.infer<typeof appManifestSchema>;
export type ManifestTool = z.infer<typeof manifestToolSchema>;
export type ManifestCategory = z.infer<typeof manifestCategorySchema>;
export type ManifestSkin = z.infer<typeof manifestSkinSchema>;
export type ManifestIconPreset = z.infer<typeof manifestIconPresetSchema>;
export type ManifestFont = z.infer<typeof manifestFontSchema>;
export type ManifestIntegration = z.infer<typeof manifestIntegrationSchema>;
export type ManifestScreenshot = z.infer<typeof manifestScreenshotSchema>;
