import { ExpressiveReveal } from "@/components/expressive/ExpressiveReveal";
import { ExpressiveCarousel } from "@/components/toolz";

/**
 * Real captures from the app release (fastlane phone screenshots in the
 * toolz repo, resized for the web) in both styles: Liquid glass and
 * Material 3 Expressive. Filenames are the label: <style>-<screen>.jpg.
 * No mockup renders: what you see is the app users actually get.
 */
const SHOTS = [
  { src: "/app/shots/liquid-dashboard-dry-hands.jpg", alt: "Toolz home dashboard in Liquid glass style with a frosted glass navigation pill and mini music player", caption: "Dashboard · Liquid glass" },
  { src: "/app/shots/expressive-dashboard.jpg", alt: "Toolz home dashboard in Material 3 Expressive style with battery and storage overview cards and recently used tools", caption: "Dashboard · Material 3 Expressive" },
  { src: "/app/shots/expressive-now-playing-the-perfect-pair.jpg", alt: "Toolz Music Player now playing screen for the perfect pair by beabadoobee with an expressive wavy seek bar", caption: "Now playing: the perfect pair · Material 3 Expressive" },
  { src: "/app/shots/liquid-media-downloader.jpg", alt: "Toolz Media Downloader in Liquid glass style with frosted cards and a TikTok link", caption: "Media Downloader · Liquid glass" },
  { src: "/app/shots/expressive-music-lyrics.jpg", alt: "Toolz Music Player synced lyrics with word-by-word highlight in the Music Overview panel", caption: "Synced lyrics · Material 3 Expressive" },
  { src: "/app/shots/liquid-periodic-table.jpg", alt: "Toolz Periodic Table element tiles for bromine through molybdenum in Liquid glass style", caption: "Periodic Table · Liquid glass" },
  { src: "/app/shots/expressive-stopwatch.jpg", alt: "Toolz Stopwatch at 22 seconds with a lap timeline and the best lap highlighted", caption: "Stopwatch · Material 3 Expressive" },
  { src: "/app/shots/liquid-calculator.jpg", alt: "Toolz Calculator evaluating an expression to 900 in Liquid glass style", caption: "Calculator · Liquid glass" },
  { src: "/app/shots/expressive-focus-flow.jpg", alt: "Toolz Focus Flow showing a Balanced day, screen time and top app usage", caption: "Focus Flow · Material 3 Expressive" },
  { src: "/app/shots/liquid-calendar.jpg", alt: "Toolz Calendar for January 2027 with events and an AI Scheduler action in Liquid glass style", caption: "Calendar · Liquid glass" },
  { src: "/app/shots/expressive-media-downloader.jpg", alt: "Toolz Media Downloader saving a TikTok link with platform and format options in Material 3 Expressive style", caption: "Media Downloader · Material 3 Expressive" },
  { src: "/app/shots/liquid-device-info-my-device.jpg", alt: "Toolz Device Info for a Samsung Galaxy A36 with battery health in Liquid glass style", caption: "Device Info · Liquid glass" },
  { src: "/app/shots/expressive-music-library.jpg", alt: "Toolz Music Player library with top played, favorites, recent and downloads", caption: "Music library · Material 3 Expressive" },
  { src: "/app/shots/liquid-voice-recorder.jpg", alt: "Toolz Voice Recorder recording at 8 seconds with a recordings list", caption: "Voice Recorder · Liquid glass" },
  { src: "/app/shots/expressive-karaoke-mode.jpg", alt: "Toolz karaoke mode scoring synced lyrics line by line", caption: "Karaoke mode · Material 3 Expressive" },
  { src: "/app/shots/liquid-ai-assistant.jpg", alt: "Toolz AI Assistant chat with a Groq model reply and a message actions sheet", caption: "AI Assistant · Liquid glass" },
  { src: "/app/shots/liquid-sound-meter.jpg", alt: "Toolz Sound Meter measuring 34.1 decibels with peak level and waveform", caption: "Sound Meter · Liquid glass" },
  { src: "/app/shots/expressive-now-playing-getting-over-you.jpg", alt: "Toolz Music Player now playing screen for Getting Over You by Hot Freaks with an expressive wavy seek bar", caption: "Now playing: Getting Over You · Material 3 Expressive" },
  { src: "/app/shots/liquid-password-vault.jpg", alt: "Toolz Password Vault credential card with a strength meter and copy and scan actions", caption: "Password Vault · Liquid glass" },
  { src: "/app/shots/expressive-device-info-catalog.jpg", alt: "Toolz Device Info catalog listing Samsung, Xiaomi and Apple models in Material 3 Expressive style", caption: "Device Info catalog · Material 3 Expressive" },
  { src: "/app/shots/liquid-app-forge.jpg", alt: "Toolz App Forge Web to App source step with a live URL input in Liquid glass style", caption: "App Forge · Liquid glass" },
  { src: "/app/shots/expressive-fonts.jpg", alt: "Toolz Fonts screen with Outfit as the active typeface and a font library", caption: "Fonts · Material 3 Expressive" },
  { src: "/app/shots/liquid-periodic-table-tools.jpg", alt: "Toolz Periodic Table tools sheet with molar mass calculator, compare mode and study quiz", caption: "Periodic Table tools · Liquid glass" },
  { src: "/app/shots/expressive-track-details.jpg", alt: "Toolz track details for Best Friend showing listening time, plays and synced lyrics status", caption: "Track details · Material 3 Expressive" },
  { src: "/app/shots/liquid-encrypter.jpg", alt: "Toolz Smart Encrypter file action sheet with glossy Encrypt and Decrypt actions", caption: "Encrypter · Liquid glass" },
  { src: "/app/shots/expressive-lyrics-style.jpg", alt: "Toolz lyrics style settings with fast seeking, always sync and word-by-word highlight toggles", caption: "Lyrics style · Material 3 Expressive" },
  { src: "/app/shots/liquid-ai-settings.jpg", alt: "Toolz AI settings with provider, model and API key fields and identity presets", caption: "AI Settings · Liquid glass" },
  { src: "/app/shots/liquid-background-remover.jpg", alt: "Toolz Background Remover AI model picker with Fast, Portrait, Pro and Ultra models", caption: "Background Remover · Liquid glass" },
  { src: "/app/shots/expressive-todo-tasks.jpg", alt: "Toolz My Tasks todo list with daily progress and a subtask checklist", caption: "Todo list · Material 3 Expressive" },
  { src: "/app/shots/liquid-dashboard-focus.jpg", alt: "Toolz dashboard in Liquid glass style showing a focus session with 24 minutes left", caption: "Dashboard focus timer · Liquid glass" },
  { src: "/app/shots/liquid-device-info-catalog.jpg", alt: "Toolz Device Info catalog in Liquid glass style with brand filters", caption: "Device Info catalog · Liquid glass" },
  { src: "/app/shots/expressive-notification-vault.jpg", alt: "Toolz Notification Vault log with search, day filters and saved notifications", caption: "Notification Vault · Material 3 Expressive" },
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
        <p className="mt-4 text-[13px] leading-5 text-on-surface-variant">
          Swipe sideways, or use the arrow keys, to see all {SHOTS.length} captures in both
          styles — Liquid glass and Material 3 Expressive.
        </p>
        <ExpressiveCarousel
          ariaLabel="Screenshots from the app"
          className="-mx-4 mt-4 px-4 sm:mx-0 sm:mt-8 sm:px-0"
        >
          {SHOTS.map((shot) => (
            <figure key={shot.src} className="w-[200px] min-w-0 shrink-0 snap-start sm:w-[220px]">
              <img
                src={shot.src}
                alt={shot.alt}
                width={540}
                height={1170}
                loading="lazy"
                decoding="async"
                className="aspect-[540/1170] w-full rounded-[24px] border bg-surface-container object-cover transition-transform duration-300 motion-reduce:transition-none motion-reduce:hover:scale-100 [@media(hover:hover)]:hover:scale-[1.015]"
                style={{ borderColor: "hsl(var(--md-outline-variant) / 0.55)" }}
              />
              <figcaption className="mt-3 text-pretty text-[13px] font-semibold leading-snug text-on-surface">
                {shot.caption}
              </figcaption>
            </figure>
          ))}
        </ExpressiveCarousel>
      </ExpressiveReveal>
    </section>
  );
}

export default ScreenshotsSection;
