import { useLocation } from "react-router-dom";
import Seo, { SITE_URL, type SeoProps } from "./Seo";
import { appManifest } from "@/lib/tools-catalog";
import { androidVersionLabel } from "@/lib/release";

type RouteMeta = Omit<SeoProps, "path" | "jsonLd"> & {
  schema?: Record<string, unknown>;
};

const ROUTES: Record<string, RouteMeta> = {
  "/": {
    title: "Toolz: One home, all your tools.",
    description: `Toolz is a free, open-source Android utility suite: ${appManifest.toolCount} tools on the dashboard in one APK. Local-first, encrypted vaults, no ads, no tracking.`,
  },
  "/tools": {
    title: "All 51 Toolz tools: full catalog | Toolz",
    description: `Browse every Toolz tool across ${appManifest.categories.length} categories, synced from the app. See what each one does and whether it ever touches the network.`,
  },
  "/downloads": {
    title: "Download Toolz for Android: releases and builds",
    description: `Download the latest Toolz APK for ${androidVersionLabel(appManifest.app.minSdk)}. Browse every release, architecture-specific builds, and release notes. Free, open source, no tracking.`,
  },
  "/spec": {
    title: "Phone specs catalog: search and compare devices | Toolz",
    description:
      "Search a live catalog of phone specifications. Filter by brand, open full spec sheets, and compare up to three devices side by side.",
    schema: {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: "Toolz phone specs catalog",
      description:
        "A live, searchable catalog of phone hardware specifications with side-by-side comparison.",
      url: `${SITE_URL}/spec`,
      isPartOf: { "@id": `${SITE_URL}/#website` },
    },
  },
  // "/specs" is the alias the nav and old links use; same catalog, same meta.
  "/specs": {
    title: "Phone specs catalog: search and compare devices | Toolz",
    description:
      "Search a live catalog of phone specifications. Filter by brand, open full spec sheets, and compare up to three devices side by side.",
  },
  "/news": {
    title: "Toolz news and changelog: releases and updates",
    description:
      "Release notes, feature updates, and project announcements from Toolz, the open-source Android utility suite.",
    schema: {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: "Toolz news and changelog",
      url: `${SITE_URL}/news`,
      isPartOf: { "@id": `${SITE_URL}/#website` },
    },
  },
  "/security": {
    title: "Security Policy | Toolz",
    description:
      "Vulnerability reporting, cryptographic scope, and safe harbor policy for Toolz.",
  },
  "/privacy": {
    title: "Privacy Policy | Toolz",
    description:
      "Local-first privacy guarantees, on-device processing, and optional network calls in Toolz.",
  },
};

const ADMIN_ROUTES = ["/admin/news", "/admin/skins"];

const RouteSeo = () => {
  const { pathname } = useLocation();
  const meta = ROUTES[pathname];
  const isAdmin = ADMIN_ROUTES.some((route) => pathname.startsWith(route));

  if (meta) {
    return (
      <Seo
        title={meta.title}
        description={meta.description}
        path={pathname}
        type={meta.type}
        image={meta.image}
        jsonLd={meta.schema}
      />
    );
  }

  return (
    <Seo
      title={isAdmin ? "Toolz admin" : "Page not found | Toolz"}
      description={
        isAdmin
          ? "Internal Toolz administration page."
          : "This page does not exist. Browse Toolz downloads, the phone specs catalog, and project news."
      }
      path={pathname}
      noindex
    />
  );
};

export default RouteSeo;
