import { ExpressiveReveal } from "@/components/expressive/ExpressiveReveal";

/**
 * Real captures from the app release (fastlane phone screenshots in the
 * toolz repo, resized for the web). No mockup renders: what you see is
 * the dashboard users actually get.
 */
const SHOTS = [
  { src: "/app/shots/notepad.jpg", alt: "Toolz Notepad welcome note reading Welcome to Toolz", caption: "Notepad with a welcome note" },
  { src: "/app/shots/browser.jpg", alt: "Toolz private browser start page with quick access bookmarks", caption: "Private browser, no trackers" },
  { src: "/app/shots/vault.jpg", alt: "Password Vault unlock screen asking for fingerprint or your PIN", caption: "Password Vault, biometric unlock" },
  { src: "/app/shots/focus-flow.jpg", alt: "Focus Flow statistics with a weekly productivity chart", caption: "Focus Flow, on-device stats" },
  { src: "/app/shots/stopwatch.jpg", alt: "Stopwatch at zero with lap, start, and reset controls", caption: "Stopwatch with lap timing" },
  { src: "/app/shots/whisper.jpg", alt: "Whisper private messaging with encrypted chats", caption: "Whisper private messaging (beta)" },
] as const;

export function ScreenshotsSection() {
  return (
    <section
      aria-labelledby="screenshots-heading"
      className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-20"
    >
      <ExpressiveReveal>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <h2 id="screenshots-heading" className="text-3xl font-extrabold tracking-tight text-on-surface">
            In the app
          </h2>
          <p className="text-sm text-on-surface-variant">
            Real captures from the current release, not renders.
          </p>
        </div>
      </ExpressiveReveal>

      <ExpressiveReveal delay={0.06}>
        <div className="fade-edge-x -mx-4 mt-8 flex snap-x gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:snap-none sm:grid-cols-3 sm:overflow-visible sm:px-0 lg:grid-cols-6">
          {SHOTS.map((shot) => (
            <figure key={shot.src} className="w-[200px] shrink-0 snap-start sm:w-auto">
              <img
                src={shot.src}
                alt={shot.alt}
                width={540}
                height={1099}
                loading="lazy"
                className="aspect-[540/1099] w-full rounded-[20px] border object-cover"
                style={{ borderColor: "hsl(var(--md-outline-variant) / 0.45)" }}
              />
              <figcaption className="mt-2.5 text-xs font-medium leading-snug text-on-surface-variant">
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
