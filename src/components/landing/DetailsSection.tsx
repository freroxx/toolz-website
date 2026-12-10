import { Symbol } from "@/components/ui/Symbol";
import { ExpressiveReveal } from "@/components/expressive/ExpressiveReveal";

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

        <div>
          {DETAILS.map((item, idx) => (
            <ExpressiveReveal key={item.title} delay={Math.min(idx * 0.04, 0.2)}>
              <div
                className={`flex gap-4 sm:gap-5 ${
                  idx === 0
                    ? "pb-5 pt-1 sm:pb-6"
                    : idx === DETAILS.length - 1
                      ? "pb-1 pt-5 sm:pt-6"
                      : "py-5 sm:py-6"
                }`}
                style={{
                  borderBottom:
                    idx < DETAILS.length - 1
                      ? "1px solid hsl(var(--md-outline-variant) / 0.35)"
                      : undefined,
                }}
              >
                <span
                  className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-[14px] bg-surface-container-high text-primary-ink sm:h-11 sm:w-11"
                >
                  <Symbol name={item.icon} size={20} filled />
                </span>
                <div className="min-w-0">
                  <h3 className="font-display text-balance text-base font-bold leading-snug tracking-[-0.01em] text-on-surface">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 max-w-xl text-pretty text-sm leading-6 text-on-surface-variant">
                    {item.detail}
                  </p>
                </div>
              </div>
            </ExpressiveReveal>
          ))}
        </div>
      </div>
    </section>
  );
}

export default DetailsSection;
