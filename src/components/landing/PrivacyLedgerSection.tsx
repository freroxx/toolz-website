import { Link } from "react-router-dom";
import { Symbol } from "@/components/ui/Symbol";
import { ExpressiveReveal } from "@/components/expressive/ExpressiveReveal";
import { allTools } from "@/lib/tools-catalog";

/**
 * Network counts are derived from the app manifest, never hardcoded.
 * PRIVACY.md lists tap-only network inside tools the manifest flags
 * offline (lyrics, speed tests, breach checks), so "offline" here
 * means the manifest marks the tool as needing no network to run.
 */
const totalTools = allTools.length;
const networkTools = allTools.filter((tool) => tool.requiresNetwork).length;
const offlineTools = totalTools - networkTools;

interface LedgerFact {
  icon: string;
  title: string;
  detail: string;
}

const ON_DEVICE_FACTS: LedgerFact[] = [
  {
    icon: "database",
    title: "SQLCipher encrypted storage",
    detail:
      "Passwords, notes, notifications, clipboard, tasks, and focus data sit in a SQLCipher Room database. The key lives in EncryptedSharedPreferences (AES256-SIV/GCM), and Android backup of app data is off.",
  },
  {
    icon: "memory",
    title: "On-device engines",
    detail:
      "Background Remover (ONNX), ZXing barcode scanning, Tesseract OCR in PDFs, and FFmpeg media conversion run locally. Background Remover models download once from GitHub Releases, then inference is fully offline.",
  },
  {
    icon: "key",
    title: "Whisper keys, wrapped on-device",
    detail:
      "P-256 identity keys live in AndroidKeyStore, and X25519 ratchet keys are wrapped by a Keystore AES-256-GCM key. This is a custom E2EE protocol that received an internal code audit in December 2026 — not an independent audit or certification. Only v3 ratchet messages are designed for forward secrecy, within documented limits.",
  },
  {
    icon: "accessibility",
    title: "Accessibility services off by default",
    detail:
      "The Focus Flow, Caffeinate, PurgeShot, and Cleaner accessibility services stay inactive until you enable each one in system Accessibility settings. Enabled, they read only what their job needs, on-device, and upload nothing.",
  },
];

const ON_TAP_FACTS: LedgerFact[] = [
  {
    icon: "cloud_download",
    title: "Media Downloader, Web Search, and Web to App",
    detail:
      "These connect only when you paste a link, submit a query, or open a site. Downloads create an anonymous guest session tied to a random installation ID stored on this phone.",
  },
  {
    icon: "auto_awesome",
    title: "AI Assistant with your own key",
    detail:
      "Prompts go only to the provider you select, and only when you ask. Keys sit in EncryptedSharedPreferences, with a rare plaintext fallback the app flags in the UI. Notification Vault may also send new app names and packages to Groq to categorise them, never notification text.",
  },
  {
    icon: "music_note",
    title: "Music lyrics and catalog",
    detail:
      "Lyrics lookups send the artist and title you searched to LRCLIB or a fallback service, only when you open a track. Nothing about your library is searched in the background.",
  },
  {
    icon: "network_check",
    title: "Speed, DNS, and public IP checks",
    detail:
      "Diagnostics contacts speed mirrors, the DoH resolver you selected, and IP lookup services only when you run a check or open Overview. Your IP is visible to the lookup endpoint, as with any IP service.",
  },
  {
    icon: "security",
    title: "Password breach check",
    detail:
      "When you save a new or changed password, tap a card's check, run a manual vault scan, or import CSV, Toolz sends only the first 5 hex characters of the password SHA-1 hash to Have I Been Pwned (k-anonymity) and matches the rest on-device. The password itself never leaves the device.",
  },
  {
    icon: "palette",
    title: "Community skins & fonts",
    detail:
      "Opening the Skins catalog fetches the skin list with your app version and platform, stale-gated at 6 hours. Submitting a skin sends its name, author, and definition (including built-in fontId) only when you tap submit. Tapping a non-bundled font downloads its TTF once from a commit-pinned google/fonts URL with SHA-256 verification; imported custom fonts stay on-device and never upload.",
  },
  {
    icon: "chat",
    title: "Whisper messaging, if you sign in",
    detail:
      "Signed-in Whisper sends sealed messages to its backend, and the server sees who contacts whom plus timestamps, never message text. On this phone, caches hold ciphertext, with a sealed local copy of messages you have opened.",
  },
];

const SCHEDULED_FACTS: LedgerFact[] = [
  {
    icon: "newspaper",
    title: "Toolz News sync, on by default",
    detail:
      "News syncs in the background at most every 6 hours (stale-gated, single-flight) and sends only the app version and platform. The Settings toggle hides news popups and notifications, it does not stop the sync.",
  },
  {
    icon: "verified_user",
    title: "Signed update checks, always scheduled",
    detail:
      "Update checks run at app start when a day has passed and again every 24 hours, whether or not auto-download is on (that setting defaults to off). Every manifest must pass Ed25519 verification, and checks fail closed if a signature is missing or invalid.",
  },
  {
    icon: "smartphone",
    title: "App-start catalog and specs prefetch",
    detail:
      "When caches go stale, launch fetches the live AI model catalog and runs a device-specs lookup. The specs request sends your phone model at most once per 15-day cache window.",
  },
  {
    icon: "notifications",
    title: "Whisper realtime and push, signed in only",
    detail:
      "If you signed into Whisper, realtime updates and push wake pings can arrive while Toolz is idle. Push payloads carry IDs and, on some pings, names. They never carry message text.",
  },
];

const GROUPS: Array<{ icon: string; title: string; facts: LedgerFact[] }> = [
  { icon: "lock", title: "On this device", facts: ON_DEVICE_FACTS },
  { icon: "touch_app", title: "Only when you use it", facts: ON_TAP_FACTS },
  { icon: "schedule", title: "Scheduled, and why", facts: SCHEDULED_FACTS },
];

const hairline = "1px solid hsl(var(--md-outline-variant) / 0.35)";

export function PrivacyLedgerSection() {
  return (
    <section
      aria-labelledby="privacy-ledger-heading"
      className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-24"
    >
      <div className="grid gap-10 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-16">
        <ExpressiveReveal>
          <div className="lg:sticky lg:top-24 lg:self-start">
            <h2
              id="privacy-ledger-heading"
              className="font-display text-balance text-3xl font-extrabold leading-[1.12] tracking-[-0.016em] text-on-surface sm:text-4xl sm:leading-[1.08]"
            >
              Private by architecture
            </h2>
            <p className="mt-3 max-w-sm text-pretty text-base leading-relaxed text-on-surface-variant">
              Toolz is local-first: no analytics, no ads, and no tracking SDKs. Most of the app
              runs entirely on this phone. Here is the network ledger: what stays on-device, what
              connects only when you use it, and the few checks that run on a schedule.
            </p>

            <div className="mt-6 border-t pt-5" style={{ borderTop: hairline }}>
              <p className="font-display text-4xl font-extrabold tabular-nums leading-none tracking-[-0.016em] text-on-surface">
                {offlineTools}
                <span className="text-on-surface-variant"> of </span>
                {totalTools}
              </p>
              <p className="mt-2.5 max-w-sm text-pretty text-sm leading-relaxed text-on-surface-variant">
                tools are flagged offline in the app manifest, with no network required to run.
                The <span className="tabular-nums">{networkTools}</span> that need network, plus
                tap-only checks inside other tools like lyrics and speed tests, are listed in
                full.
              </p>
            </div>

            <div className="mt-6 flex flex-wrap gap-2">
              <Link
                to="/privacy"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[18px] bg-surface-container-high px-4 py-2 text-sm font-semibold leading-5 text-on-surface no-underline transition-[background-color,transform] duration-150 hover:bg-surface-container-highest active:scale-[0.98]"
              >
                <Symbol name="policy" size={18} />
                <span>Privacy Policy</span>
              </Link>
              <Link
                to="/security"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[18px] bg-surface-container-high px-4 py-2 text-sm font-semibold leading-5 text-on-surface no-underline transition-[background-color,transform] duration-150 hover:bg-surface-container-highest active:scale-[0.98]"
              >
                <Symbol name="shield" size={18} />
                <span>Security Policy</span>
              </Link>
            </div>
          </div>
        </ExpressiveReveal>

        <div className="space-y-12">
          {GROUPS.map((group, groupIdx) => (
            <ExpressiveReveal key={group.title} delay={Math.min(groupIdx * 0.05, 0.15)}>
              <div>
                <h3
                  className="flex items-center gap-2.5 border-b pb-3"
                  style={{ borderBottom: hairline }}
                >
                  <Symbol name={group.icon} size={20} className="text-primary-ink" filled />
                  <span className="font-display text-balance text-lg font-bold leading-snug tracking-[-0.01em] text-on-surface">
                    {group.title}
                  </span>
                  <span className="ml-auto text-xs font-semibold tabular-nums text-on-surface-variant">
                    {group.facts.length} entries
                  </span>
                </h3>
                <ul>
                  {group.facts.map((item, idx) => (
                    <li
                      key={item.title}
                      className="flex gap-4 py-4 sm:gap-5 sm:py-5"
                      style={{
                        borderBottom:
                          idx < group.facts.length - 1 ? hairline : undefined,
                      }}
                    >
                      <span className="mt-0.5 shrink-0 text-on-surface-variant">
                        <Symbol name={item.icon} size={20} />
                      </span>
                      <div className="min-w-0">
                        <h4 className="text-balance text-base font-bold leading-snug tracking-[-0.01em] text-on-surface">
                          {item.title}
                        </h4>
                        <p className="mt-1.5 max-w-xl text-pretty text-sm leading-6 text-on-surface-variant">
                          {item.detail}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </ExpressiveReveal>
          ))}
        </div>
      </div>
    </section>
  );
}

export default PrivacyLedgerSection;
