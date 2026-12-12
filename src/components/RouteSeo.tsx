import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import Seo, { SITE_URL, type SeoProps } from "./Seo";
import { appManifest } from "@/lib/tools-catalog";
import { androidVersionLabel } from "@/lib/release";

type RouteMeta = Omit<SeoProps, "path" | "jsonLd"> & {
  schema?: Record<string, unknown>;
  /** Canonical path when it differs from the visited path (alias routes). */
  canonicalPath?: string;
};

const ROUTES: Record<string, RouteMeta> = {
  "/": {
    title: "Toolz: One home, all your tools.",
    description: `Toolz is a free, open-source Android utility suite: ${appManifest.toolCount} tools on the dashboard in one APK. Local-first, encrypted vaults, no ads, no tracking.`,
  },
  "/tools": {
    title: `All ${appManifest.toolCount} Toolz tools: full catalog | Toolz`,
    description: `Browse every Toolz tool across ${appManifest.categories.length} categories, synced from the app. See what each one does and whether it ever touches the network.`,
  },
  "/downloads": {
    title: "Download Toolz for Android: releases and builds",
    description: `Download the latest Toolz APK for ${androidVersionLabel(appManifest.app.minSdk)}. Browse every release, architecture-specific builds, and release notes. Free, open source, no tracking.`,
  },
  // "/specs" is the canonical URL (nav, sitemap); "/spec" is the legacy
  // alias of the same catalog and canonicalizes to /specs.
  "/spec": {
    title: "Phone specs catalog: search and compare devices | Toolz",
    description:
      "Search a live catalog of phone specifications. Filter by brand, open full spec sheets, and compare up to three devices side by side.",
    canonicalPath: "/specs",
    schema: {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: "Toolz phone specs catalog",
      description:
        "A live, searchable catalog of phone hardware specifications with side-by-side comparison.",
      url: `${SITE_URL}/specs`,
      isPartOf: { "@id": `${SITE_URL}/#website` },
    },
  },
  "/specs": {
    title: "Phone specs catalog: search and compare devices | Toolz",
    description:
      "Search a live catalog of phone specifications. Filter by brand, open full spec sheets, and compare up to three devices side by side.",
    schema: {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: "Toolz phone specs catalog",
      description:
        "A live, searchable catalog of phone hardware specifications with side-by-side comparison.",
      url: `${SITE_URL}/specs`,
      isPartOf: { "@id": `${SITE_URL}/#website` },
    },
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
  "/docs": {
    title: "Documentation | Toolz",
    description:
      "Project documents and feature notes for Toolz, synced from the Toolz repository and rendered for the web.",
    schema: {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: "Toolz documentation",
      description: "Project documents and feature notes for Toolz, synced from the Toolz repository.",
      url: `${SITE_URL}/docs`,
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
  "/cookies": {
    title: "Cookie policy | Toolz",
    description:
      "How the Toolz website uses local storage for site preferences (such as theme and skin) and analytics, and how to control it.",
  },
};

const ADMIN_ROUTES = ["/admin/news", "/admin/skins", "/admin/device-finder", "/admin/sync"];

type DocMetaState =
  | { slug: string; title: string; description: string }
  | { slug: string; missing: true }
  | null;

const RouteSeo = () => {
  const { pathname } = useLocation();
  // React Router matches "/tools/" for the "/tools" route, so look routes
  // up by their trailing-slash-free path instead of falling to not-found.
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const meta = ROUTES[normalized];
  const isAdmin = ADMIN_ROUTES.some((route) => pathname.startsWith(route));

  // Per-document meta for "/docs/:slug" loads @/lib/docs lazily: importing
  // it statically would pull the full synced docs payload (~350KB) into the
  // initial bundle every visitor downloads.
  const docSlug = normalized.startsWith("/docs/") ? normalized.slice("/docs/".length) : "";
  const [docMeta, setDocMeta] = useState<DocMetaState>(null);

  useEffect(() => {
    if (!docSlug || docSlug.includes("/")) {
      setDocMeta(null);
      return;
    }
    let live = true;
    import("@/lib/docs")
      .then((mod) => {
        if (!live) return;
        const doc = mod.getDoc(docSlug);
        if (!doc) {
          setDocMeta({ slug: docSlug, missing: true });
          return;
        }
        const plainTitle = mod.stripMarkdownInline(doc.title) || doc.title;
        setDocMeta({
          slug: docSlug,
          title: plainTitle,
          description: mod.docExcerpt(doc) || `${plainTitle} — Toolz documentation.`,
        });
      })
      .catch(() => {
        if (live) setDocMeta({ slug: docSlug, missing: true });
      });
    return () => {
      live = false;
    };
  }, [docSlug]);

  if (meta) {
    return (
      <Seo
        title={meta.title}
        description={meta.description}
        path={meta.canonicalPath ?? normalized}
        type={meta.type}
        image={meta.image}
        jsonLd={meta.schema}
      />
    );
  }

  // "/docs/:slug" renders one synced document per slug; give each known
  // document its own title/excerpt instead of the not-found fallback.
  // While the lazy payload loads, serve the indexable Documentation meta
  // (never noindex); unknown slugs fall through to not-found once resolved.
  if (docSlug && !docSlug.includes("/")) {
    if (docMeta && docMeta.slug === docSlug && !("missing" in docMeta)) {
      return (
        <Seo
          title={`${docMeta.title} | Toolz`}
          description={docMeta.description}
          path={normalized}
          type="article"
          jsonLd={{
            "@context": "https://schema.org",
            "@type": "Article",
            headline: docMeta.title,
            url: `${SITE_URL}${normalized}`,
            isPartOf: { "@id": `${SITE_URL}/#website` },
          }}
        />
      );
    }
    if (!(docMeta && docMeta.slug === docSlug && "missing" in docMeta)) {
      return (
        <Seo
          title="Documentation | Toolz"
          description="Project documents and feature notes for Toolz, synced from the Toolz repository and rendered for the web."
          path={normalized}
        />
      );
    }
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
