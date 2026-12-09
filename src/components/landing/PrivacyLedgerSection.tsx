import { Link } from "react-router-dom";
import { Symbol } from "@/components/ui/Symbol";
import { ExpressiveReveal } from "@/components/expressive/ExpressiveReveal";

const ON_DEVICE_FACTS = [
  {
    title: "SQLCipher encrypted Room storage",
    detail:
      "Passwords, notes, clipboard history, tasks, and focus logs stay encrypted on-device with keys in AndroidKeyStore.",
  },
  {
    title: "On-device ML & media engines",
    detail:
      "Background Remover (ONNX Runtime Mobile), ZXing barcode scanning, Tesseract OCR, and FFmpeg run locally without cloud uploads.",
  },
  {
    title: "Whisper E2EE keys",
    detail:
      "P-256 identity and X25519 ratchet keys are wrapped by AndroidKeyStore AES-256-GCM. Local caches hold ciphertext only, while message traffic connects to the Whisper backend. Custom E2EE, not independently audited; only v3 ratchet messages have forward secrecy.",
  },
];

const ON_TAP_FACTS = [
  {
    title: "Media Downloader & Web Search",
    detail:
      "Connects only when you paste a link or submit a query. No background telemetry.",
  },
  {
    title: "AI Assistant (your own key)",
    detail:
      "Stores API keys in EncryptedSharedPreferences and sends prompts only to the provider you select.",
  },
  {
    title: "Updates & News feed",
    detail:
      "Toolz News syncs on a schedule and is on by default (toggle it off in Settings). Update checks run only if enabled in Settings, verify an Ed25519-signed manifest, and fail closed.",
  },
];

export function PrivacyLedgerSection() {
  return (
    <section
      aria-labelledby="privacy-ledger-heading"
      className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:py-16"
    >
      <ExpressiveReveal>
        <div
          className="rounded-[28px] p-6 sm:p-10"
          style={{
            background: "hsl(var(--md-surface-container-low))",
            border: "1px solid hsl(var(--md-outline-variant) / 0.4)",
          }}
        >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2
              id="privacy-ledger-heading"
              className="text-balance text-3xl font-extrabold leading-tight tracking-tight text-on-surface"
            >
              Private by architecture
            </h2>
            <p className="mt-2 max-w-2xl text-pretty text-sm leading-relaxed text-on-surface-variant sm:text-base">
              Features connect when you open them. Two scheduled exceptions run in the background:
              Toolz News sync and signed update checks, both listed below. Everything else stays
              encrypted on your phone.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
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

        <div className="mt-8 grid gap-8 lg:grid-cols-2 lg:gap-6">
          <div>
            <h3
              className="flex items-center gap-2 border-b pb-3 text-base font-bold tracking-[-0.01em] text-on-surface"
              style={{
                borderBottom: "1px solid hsl(var(--md-outline-variant) / 0.35)",
              }}
            >
              <Symbol name="lock" size={20} className="text-primary-ink" filled />
              <span>
                Runs <span className="tabular-nums">100%</span> on-device
              </span>
            </h3>
            <ul className="mt-4 space-y-3">
              {ON_DEVICE_FACTS.map((item) => (
                <li
                  key={item.title}
                  className="rounded-[20px] bg-surface-container px-4 py-4 sm:px-5"
                >
                  <div className="text-balance text-sm font-bold leading-snug tracking-[-0.01em] text-on-surface">
                    {item.title}
                  </div>
                  <p className="mt-1.5 text-pretty text-[13px] leading-relaxed text-on-surface-variant">
                    {item.detail}
                  </p>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3
              className="flex items-center gap-2 border-b pb-3 text-base font-bold tracking-[-0.01em] text-on-surface"
              style={{
                borderBottom: "1px solid hsl(var(--md-outline-variant) / 0.35)",
              }}
            >
              <Symbol name="wifi" size={20} className="text-primary-ink" />
              <span>Connects on tap, or when scheduled</span>
            </h3>
            <ul className="mt-4 space-y-3">
              {ON_TAP_FACTS.map((item) => (
                <li
                  key={item.title}
                  className="rounded-[20px] bg-surface-container px-4 py-4 sm:px-5"
                >
                  <div className="text-balance text-sm font-bold leading-snug tracking-[-0.01em] text-on-surface">
                    {item.title}
                  </div>
                  <p className="mt-1.5 text-pretty text-[13px] leading-relaxed text-on-surface-variant">
                    {item.detail}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </div>
        </div>
      </ExpressiveReveal>
    </section>
  );
}

export default PrivacyLedgerSection;
