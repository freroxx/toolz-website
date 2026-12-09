import { m } from "framer-motion";
import { Symbol } from "@/components/ui/Symbol";
import { ExpressiveReveal } from "@/components/expressive/ExpressiveReveal";
import { appManifest } from "@/lib/tools-catalog";
import { DASH_MOTION } from "@/lib/motion";

const PILLARS = [
  {
    id: "one-home",
    icon: "home_app_logo",
    title: "One Home",
    detail: `${appManifest.toolCount} dashboard utilities in a single APK with pinned favorites, Smart Search, and a floating status pill.`,
    span: "md:col-span-2",
    tone: "primary",
  },
  {
    id: "privacy",
    icon: "encrypted",
    title: "Privacy by Default",
    detail:
      "Core tools run 100% offline. Passwords, notes, and notification logs are encrypted locally with SQLCipher and AndroidKeyStore.",
    span: "",
    tone: "surface",
  },
  {
    id: "deep-integration",
    icon: "widgets",
    title: "Deep System Integration",
    detail:
      "Quick Settings tiles, Glance and Living Widgets, system Autofill service, and optional Shizuku automation.",
    span: "",
    tone: "surface",
  },
  {
    id: "m3-expressive",
    icon: "animation",
    title: "Material 3 Expressive",
    detail:
      "Physics-based spring animations, adaptive layouts, Liquid Glass option, and custom launcher skins that feel native.",
    span: "",
    tone: "secondary",
  },
  {
    id: "no-mlkit",
    icon: "memory",
    title: "Zero Google ML Kit",
    detail:
      "On-device Tesseract OCR, ZXing QR/barcode scanning, FFmpeg Kit conversions, and ONNX Runtime Background Remover.",
    span: "",
    tone: "surface",
  },
] as const;

const STACK_CHIPS = [
  "Kotlin",
  "Jetpack Compose",
  "Material 3 Expressive",
  "Room + SQLCipher",
  "FFmpeg Kit",
  "ONNX Runtime",
  "Media3",
  "Tesseract OCR",
  "ZXing",
  "Glance Widgets",
];

function toneStyle(tone: "primary" | "secondary" | "surface") {
  if (tone === "primary") {
    return {
      background: "hsl(var(--md-primary-container))",
      color: "hsl(var(--md-on-primary-container))",
      border: "1px solid hsl(var(--md-primary) / 0.25)",
    };
  }
  if (tone === "secondary") {
    return {
      background: "hsl(var(--md-secondary-container))",
      color: "hsl(var(--md-on-secondary-container))",
      border: "1px solid hsl(var(--md-secondary) / 0.25)",
    };
  }
  return {
    background: "hsl(var(--md-surface-container))",
    color: "hsl(var(--md-on-surface))",
    border: "1px solid hsl(var(--md-outline-variant) / 0.4)",
  };
}

export function WhyToolzSection() {
  return (
    <section
      aria-labelledby="why-toolz-heading"
      className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:py-16"
    >
      <ExpressiveReveal>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2
              id="why-toolz-heading"
              className="text-3xl font-extrabold tracking-tight text-on-surface sm:text-4xl"
            >
              Why Toolz?
            </h2>
            <p className="mt-2 max-w-2xl text-base text-on-surface-variant">
              Built to replace a folder full of single-purpose apps with one fast, private, deeply
              integrated Android suite.
            </p>
          </div>
        </div>
      </ExpressiveReveal>

      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {PILLARS.map((item, idx) => (
          <ExpressiveReveal key={item.id} delay={idx * 0.04} className={item.span}>
            <m.div
              whileHover={{ y: -3 }}
              transition={DASH_MOTION.fast}
              className="flex h-full flex-col justify-between rounded-[28px] p-6"
              style={toneStyle(item.tone)}
            >
              <div>
                <span
                  className="grid h-12 w-12 place-items-center rounded-[16px]"
                  style={{
                    background:
                      item.tone === "surface"
                        ? "hsl(var(--md-primary-container))"
                        : "hsl(var(--md-surface) / 0.2)",
                    color:
                      item.tone === "surface"
                        ? "hsl(var(--md-on-primary-container))"
                        : "currentColor",
                  }}
                >
                  <Symbol name={item.icon} size={24} filled />
                </span>
                <h3 className="mt-5 text-xl font-bold tracking-tight">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed opacity-85">{item.detail}</p>
              </div>
            </m.div>
          </ExpressiveReveal>
        ))}
      </div>

      {/* Native Tech Stack Strip */}
      <ExpressiveReveal delay={0.12}>
        <div
          className="mt-6 flex flex-wrap items-center gap-2 rounded-[24px] p-4"
          style={{
            background: "hsl(var(--md-surface-container-low))",
            border: "1px solid hsl(var(--md-outline-variant) / 0.35)",
          }}
        >
          <span className="mr-1 text-xs font-bold text-on-surface-variant">
            Native stack:
          </span>
          {STACK_CHIPS.map((tech) => (
            <span
              key={tech}
              className="rounded-full px-3 py-1 text-xs font-semibold"
              style={{
                background: "hsl(var(--md-surface-container-high))",
                color: "hsl(var(--md-on-surface))",
              }}
            >
              {tech}
            </span>
          ))}
        </div>
      </ExpressiveReveal>
    </section>
  );
}

export default WhyToolzSection;
