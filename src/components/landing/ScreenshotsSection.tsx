import { APP_SCREENSHOTS } from "@/lib/screenshots";
import { Symbol } from "@/components/ui/Symbol";

export function ScreenshotsSection() {
  return (
    <section
      aria-labelledby="screenshots-heading"
      className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:py-16"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 id="screenshots-heading" className="text-2xl font-bold tracking-tight text-on-surface sm:text-3xl">
            In the app
          </h2>
          <p className="mt-1 text-sm text-on-surface-variant sm:text-base">
            Self-hosted captures synced directly from the Android repository.
          </p>
        </div>
      </div>

      {APP_SCREENSHOTS.length === 0 ? (
        <div
          className="mt-6 flex items-center gap-3 rounded-[28px] p-6 text-sm text-on-surface-variant"
          style={{
            background: "hsl(var(--md-surface-container-low))",
            border: "1px solid hsl(var(--md-outline-variant) / 0.5)",
          }}
        >
          <Symbol name="photo_library" size={22} />
          <span>
            Updated app screenshots are queued for the next manifest sync. Use the interactive
            dashboard tour above to inspect every category and tool.
          </span>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {APP_SCREENSHOTS.map((shot) => (
            <figure
              key={shot.id}
              className="overflow-hidden rounded-[24px] p-2"
              style={{
                background: "hsl(var(--md-surface-container))",
                border: "1px solid hsl(var(--md-outline-variant) / 0.45)",
              }}
            >
              <img
                src={shot.src}
                alt={shot.caption}
                width={shot.width}
                height={shot.height}
                loading="lazy"
                className="h-auto w-full rounded-[16px] object-cover"
              />
              <figcaption className="mt-2 px-2 pb-1 text-xs text-on-surface-variant">
                {shot.caption}
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </section>
  );
}

export default ScreenshotsSection;
