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
      "P-256 identity and X25519 ratchet keys are wrapped by AndroidKeyStore AES-256-GCM. Local caches hold ciphertext only. Custom E2EE, not independently audited; v3 ratchet messages have forward secrecy.",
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
      "Toolz News syncs on a schedule (toggle it off in Settings). Update checks verify an Ed25519-signed manifest and fail closed.",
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
              className="text-3xl font-extrabold tracking-tight text-on-surface"
            >
              Private by architecture
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-on-surface-variant sm:text-base">
              Network calls happen only when you tap a feature that needs the network. Everything
              else stays encrypted on your phone.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to="/privacy"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[18px] px-4 py-2 text-sm font-semibold no-underline transition-colors hover:bg-surface-container-highest"
              style={{
                background: "hsl(var(--md-surface-container-high))",
                color: "hsl(var(--md-on-surface))",
              }}
            >
              <Symbol name="policy" size={18} />
              <span>Privacy Policy</span>
            </Link>
            <Link
              to="/security"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[18px] px-4 py-2 text-sm font-semibold no-underline transition-colors hover:bg-surface-container-highest"
              style={{
                background: "hsl(var(--md-surface-container-high))",
                color: "hsl(var(--md-on-surface))",
              }}
            >
              <Symbol name="shield" size={18} />
              <span>Security Policy</span>
            </Link>
          </div>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-2">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-on-surface">
              <Symbol name="lock" size={20} className="text-primary-ink" filled />
              <span>Runs 100% on-device</span>
            </h3>
            <ul className="mt-4 space-y-3">
              {ON_DEVICE_FACTS.map((item) => (
                <li
                  key={item.title}
                  className="rounded-[22px] p-4"
                  style={{ background: "hsl(var(--md-surface-container))" }}
                >
                  <div className="text-sm font-bold text-on-surface">{item.title}</div>
                  <p className="mt-1 text-xs leading-relaxed text-on-surface-variant">
                    {item.detail}
                  </p>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-on-surface">
              <Symbol name="wifi" size={20} className="text-primary-ink" />
              <span>Connects only on tap</span>
            </h3>
            <ul className="mt-4 space-y-3">
              {ON_TAP_FACTS.map((item) => (
                <li
                  key={item.title}
                  className="rounded-[22px] p-4"
                  style={{ background: "hsl(var(--md-surface-container))" }}
                >
                  <div className="text-sm font-bold text-on-surface">{item.title}</div>
                  <p className="mt-1 text-xs leading-relaxed text-on-surface-variant">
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
