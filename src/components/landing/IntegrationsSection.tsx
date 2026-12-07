import { appManifest } from "@/lib/tools-catalog";
import { Symbol } from "@/components/ui/Symbol";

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
      <h2 id="integrations-heading" className="text-2xl font-bold tracking-tight text-on-surface sm:text-3xl">
        Built-in modules &amp; services
      </h2>
      <p className="mt-2 max-w-2xl text-sm text-on-surface-variant sm:text-base">
        Optional connected tools inside Toolz, synced from the app manifest.
      </p>

      <div className="mt-6 grid gap-4 md:grid-cols-3">
        {appManifest.integrations.map((item) => (
          <div
            key={item.id}
            className="flex flex-col justify-between rounded-[28px] p-6"
            style={{
              background: "hsl(var(--md-surface-container))",
              border: "1px solid hsl(var(--md-outline-variant) / 0.5)",
            }}
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span
                  className="grid h-10 w-10 place-items-center rounded-[14px]"
                  style={{
                    background: "hsl(var(--md-primary-container))",
                    color: "hsl(var(--md-on-primary-container))",
                  }}
                >
                  <Symbol name={INTEGRATION_ICONS[item.id] ?? "extension"} size={20} />
                </span>
                <span
                  className="rounded-[32px] px-2.5 py-1 text-xs font-medium"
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
              <h3 className="mt-4 text-lg font-semibold text-on-surface">{item.name}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-on-surface-variant">
                {item.summary}
              </p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export default IntegrationsSection;
