import { m } from "framer-motion";
import { appManifest } from "@/lib/tools-catalog";
import { Symbol } from "@/components/ui/Symbol";
import { ExpressiveReveal } from "@/components/expressive/ExpressiveReveal";
import { DASH_MOTION } from "@/lib/motion";

const INTEGRATION_ICONS: Record<string, string> = {
  whisper: "chat",
  "media-downloader": "cloud_download",
  "ai-assistant": "auto_awesome",
};

export function IntegrationsSection() {
  if (!appManifest.integrations.length) return null;

  return (
    <section
      aria-labelledby="integrations-heading"
      className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:py-16"
    >
      <ExpressiveReveal>
        <h2
          id="integrations-heading"
          className="text-3xl font-extrabold tracking-tight text-on-surface"
        >
          Built-in modules &amp; services
        </h2>
        <p className="mt-2 max-w-2xl text-base text-on-surface-variant">
          Optional connected tools inside Toolz, synced from the app manifest.
        </p>
      </ExpressiveReveal>

      <div className="mt-7 grid gap-4 md:grid-cols-3">
        {appManifest.integrations.map((item, idx) => (
          <ExpressiveReveal key={item.id} delay={idx * 0.05}>
            <m.div
              whileHover={{ y: -3 }}
              transition={DASH_MOTION.fast}
              className="flex h-full flex-col justify-between rounded-[28px] p-6"
            style={{
              background: "hsl(var(--md-surface-container))",
              border: "1px solid hsl(var(--md-outline-variant) / 0.35)",
            }}
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span
                  className="grid h-12 w-12 place-items-center rounded-[16px]"
                  style={{
                    background: "hsl(var(--md-primary-container))",
                    color: "hsl(var(--md-on-primary-container))",
                  }}
                >
                  <Symbol name={INTEGRATION_ICONS[item.id] ?? "extension"} size={22} filled />
                </span>
                <span
                  className="rounded-full px-3 py-1 text-xs font-bold"
                  style={{
                    background:
                      item.status === "beta"
                        ? "hsl(var(--md-tertiary-container))"
                        : "hsl(var(--md-secondary-container))",
                    color:
                      item.status === "beta"
                        ? "hsl(var(--md-on-tertiary-container))"
                        : "hsl(var(--md-on-secondary-container))",
                  }}
                >
                  {item.status === "beta" ? "Beta" : "Stable"}
                </span>
              </div>
              <h3 className="mt-5 text-lg font-bold text-on-surface">{item.name}</h3>
              <p className="mt-2 text-sm leading-relaxed text-on-surface-variant">
                {item.summary}
              </p>
            </div>
            </m.div>
          </ExpressiveReveal>
        ))}
      </div>
    </section>
  );
}

export default IntegrationsSection;
