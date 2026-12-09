import { ExpressiveReveal } from "@/components/expressive/ExpressiveReveal";

/**
 * Real captures from the app release (fastlane phone screenshots in the
 * toolz repo, resized for the web). No mockup renders: what you see is
 * the dashboard users actually get.
 */
const SHOTS = [
  { src: "/app/shots/notepad.jpg", alt: "Toolz Notepad welcome note reading Welcome to Toolz", caption: "Notepad with a welcome note" },
  { src: "/app/shots/browser.jpg", alt: "Toolz private browser start page with quick access bookmarks", caption: "Private browser, no trackers" },
  { src: "/app/shots/stopwatch.jpg", alt: "Toolz Stopwatch recording at ten seconds with lap and best-time cards", caption: "Stopwatch with lap timing" },
  { src: "/app/shots/lyrics.jpg", alt: "Toolz Music Player synced lyrics screen with the current line highlighted", caption: "Music Player synced lyrics" },
  { src: "/app/shots/music.jpg", alt: "Toolz Music Player library with favorites, recent, and top played", caption: "Music Player library" },
  { src: "/app/shots/converter.jpg", alt: "Toolz File Converter screen for converting media files", caption: "File Converter for 50+ formats" },
] as const;

export function ScreenshotsSection() {
  return (
    <section
      aria-labelledby="screenshots-heading"
      className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-20"
    >
      <ExpressiveReveal>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <h2
            id="screenshots-heading"
            className="text-balance text-3xl font-extrabold leading-tight tracking-tight text-on-surface"
          >
            In the app
          </h2>
          <p className="text-pretty text-sm leading-relaxed text-on-surface-variant sm:max-w-xs sm:text-right">
            Real captures from the current release, not renders.
          </p>
        </div>
      </ExpressiveReveal>

      <ExpressiveReveal delay={0.06}>
        <p className="mt-4 text-[13px] leading-5 text-on-surface-variant sm:hidden">
          Swipe sideways, or use the arrow keys, to see all six captures.
        </p>
        <div
          tabIndex={0}
          role="region"
          aria-label="Screenshots from the app"
          className="scrollbar-none -mx-4 mt-4 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto overscroll-x-contain px-4 pb-2 max-sm:[-webkit-mask-image:linear-gradient(to_right,transparent_0,#000_18px,#000_calc(100%-18px),transparent_100%)] max-sm:[mask-image:linear-gradient(to_right,transparent_0,#000_18px,#000_calc(100%-18px),transparent_100%)] sm:mx-0 sm:mt-8 sm:grid sm:snap-none sm:grid-cols-3 sm:overflow-visible sm:px-0 lg:grid-cols-6"
        >
          {SHOTS.map((shot, idx) => (
            <figure key={shot.src} className="w-[200px] min-w-0 shrink-0 snap-start sm:w-auto">
              <img
                src={shot.src}
                alt={shot.alt}
                width={540}
                height={1099}
                loading="lazy"
                decoding="async"
                className="aspect-[540/1099] w-full rounded-[24px] border bg-surface-container object-cover transition-transform duration-300 motion-reduce:transition-none motion-reduce:hover:scale-100 [@media(hover:hover)]:hover:scale-[1.015]"
                style={{ borderColor: "hsl(var(--md-outline-variant) / 0.55)" }}
              />
              <figcaption className="mt-3 text-pretty text-[13px] font-semibold leading-snug text-on-surface">
                <span aria-hidden="true" className="mr-1.5 tabular-nums opacity-60">
                  {String(idx + 1).padStart(2, "0")}
                </span>
                {shot.caption}
              </figcaption>
            </figure>
          ))}
        </div>
      </ExpressiveReveal>
    </section>
  );
}

export default ScreenshotsSection;
