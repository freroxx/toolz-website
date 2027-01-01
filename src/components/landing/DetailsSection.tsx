import { ExpressiveReveal } from "@/components/expressive/ExpressiveReveal";
import { ExpressiveCard, ExpressiveSettingsRow } from "@/components/toolz";

/**
 * The details that separate Toolz from a folder of single-purpose apps.
 * Hairline rows, no cards: each fact from the app repo, stated once.
 */
const DETAILS = [
  {
    icon: "pill",
    title: "Floating Toolz Pill",
    detail:
      "A floating pill keeps music, timers, steps, and focus controls visible over any app. You choose what lives in it.",
  },
  {
    icon: "search",
    title: "Smart Search",
    detail:
      "Type what you want to do in plain words and Toolz routes you to the right tool. With your own AI key enabled, it can suggest the closest matches.",
  },
  {
    icon: "verified_user",
    title: "Signed updates",
    detail:
      "Update checks verify an Ed25519-signed manifest and fail closed. A tampered feed cannot push a fake build.",
  },
  {
    icon: "code",
    title: "Developer Mode",
    detail:
      "An on-device sandbox with 18 test scenarios and Fast Reports for bugs. Opt in, then shake the app to open it.",
  },
  {
    icon: "widgets",
    title: "Living Widgets and Quick Settings tiles",
    detail:
      "Looping GIF and video widgets on your home screen, plus tiles for flashlight, clipboard, caffeinate, and quick tools.",
  },
  {
    icon: "fingerprint",
    title: "Vault with system Autofill",
    detail:
      "The password vault is SQLCipher-encrypted and gated by strong biometrics or your device credential. Every autofill dataset requires that authentication first — no secret is filled before the prompt succeeds.",
  },
] as const;

export function DetailsSection() {
  return (
    <section
      aria-labelledby="details-heading"
      className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-24"
    >
      <div className="grid gap-10 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-16">
        <ExpressiveReveal>
          <div className="lg:sticky lg:top-24 lg:self-start">
            <h2
              id="details-heading"
              className="font-display text-balance text-3xl font-extrabold leading-[1.12] tracking-[-0.016em] text-on-surface sm:text-4xl sm:leading-[1.08]"
            >
              Built like an app, not a demo.
            </h2>
            <p className="mt-3 max-w-sm text-pretty text-base leading-relaxed text-on-surface-variant">
              One integrated codebase means the dashboard, pill, tiles, and vault share the same
              offline-first engine. These are the parts you feel every day.
            </p>
          </div>
        </ExpressiveReveal>

        <ExpressiveCard shape="extraLarge" className="divide-y divide-outline-variant/35">
          {DETAILS.map((item, idx) => (
            <ExpressiveReveal key={item.title} delay={Math.min(idx * 0.04, 0.2)}>
              <ExpressiveSettingsRow
                icon={item.icon}
                title={item.title}
                subtitle={item.detail}
                className="items-start px-5 py-4 sm:px-6 sm:py-5"
              />
            </ExpressiveReveal>
          ))}
        </ExpressiveCard>
      </div>
    </section>
  );
}

export default DetailsSection;
