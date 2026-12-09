import { m } from "framer-motion";
import { Symbol } from "@/components/ui/Symbol";
import { ExpressiveReveal } from "@/components/expressive/ExpressiveReveal";
import { appManifest } from "@/lib/tools-catalog";
import { androidVersionLabel } from "@/lib/release";
import { PRESS_SPRING } from "@/lib/motion";
import { useLatestRelease } from "@/hooks/use-latest-release";

interface HeroSectionProps {
  onOpenDownload: () => void;
}

export function HeroSection({ onOpenDownload }: HeroSectionProps) {
  const release = useLatestRelease();
  // Live version once loading settles, manifest version if the release
  // lookup failed, and no version at all while loading.
  const ctaVersion = release.isLoading
    ? null
    : release.isError
      ? appManifest.app.versionName
      : release.versionName;

  const frameShadow = "0 16px 36px -20px hsl(0 0% 0% / 0.35)";
  const frameBorder = "1px solid hsl(var(--md-outline-variant) / 0.55)";

  return (
    <section className="relative overflow-hidden pb-16 pt-8 sm:pt-12 lg:pb-20 lg:pt-16">
      <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-14">
          <ExpressiveReveal className="min-w-0">
            <h1 className="font-display text-balance text-4xl font-extrabold leading-[1.08] tracking-tight text-on-surface sm:text-5xl sm:leading-[1.05] lg:text-[3.6rem] lg:leading-[1.04]">
              Your device, fully orchestrated.
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-on-surface-variant sm:text-lg">
              {appManifest.toolCount} precision tools across {appManifest.categories.length}{" "}
              categories in one Material 3 Expressive app. Local-first by design, with
              SQLCipher-encrypted vaults, no accounts, no ads, and no trackers.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <m.button
                type="button"
                onClick={onOpenDownload}
                whileTap={{ scale: 0.96 }}
                transition={PRESS_SPRING}
                className="inline-flex min-h-[52px] items-center gap-2.5 rounded-full px-7 py-3.5 text-sm font-bold transition-[filter] duration-150 active:brightness-95 [@media(hover:hover)]:hover:brightness-[1.06]"
                style={{
                  background: "hsl(var(--md-primary))",
                  color: "hsl(var(--md-on-primary))",
                }}
              >
                <Symbol name="download" size={20} filled />
                <span>{ctaVersion ? `Download v${ctaVersion} APK` : "Download Toolz APK"}</span>
              </m.button>

              <m.a
                href="#catalog"
                whileTap={{ scale: 0.97 }}
                transition={PRESS_SPRING}
                className="inline-flex min-h-[52px] items-center gap-2 rounded-full px-6 py-3.5 text-sm font-semibold no-underline transition-[filter] duration-150 active:brightness-95 [@media(hover:hover)]:hover:brightness-[1.05]"
                style={{
                  background: "hsl(var(--md-surface-container-high))",
                  color: "hsl(var(--md-on-surface))",
                  border: "1px solid hsl(var(--md-outline-variant) / 0.55)",
                }}
              >
                <Symbol name="apps" size={19} />
                <span>See what&apos;s inside</span>
              </m.a>
            </div>

            <p className="mt-5 max-w-xl text-sm leading-relaxed text-on-surface-variant">
              Runs on {androidVersionLabel(appManifest.app.minSdk)} and newer, and is open source
              under {appManifest.app.license}.
            </p>
          </ExpressiveReveal>

          <ExpressiveReveal delay={0.08} className="min-w-0">
            <div className="relative mx-auto w-full max-w-[440px] min-w-0 pb-10 sm:pb-12">
              {/* Secondary capture sits behind and below the main one. */}
              <figure className="absolute bottom-0 right-0 z-0 w-[52%] max-w-[235px] min-w-0">
                <div
                  className="overflow-hidden rounded-[28px] border bg-surface-container"
                  style={{ border: frameBorder, boxShadow: frameShadow }}
                >
                  <img
                    src="/app/shots/stopwatch.jpg"
                    alt="Toolz Stopwatch recording at ten seconds with lap controls"
                    width={540}
                    height={1099}
                    loading="lazy"
                    decoding="async"
                    className="block aspect-[540/1099] w-full object-cover"
                  />
                </div>
              </figure>

              <figure className="relative z-10 w-[68%] max-w-[310px] min-w-0">
                <div
                  className="overflow-hidden rounded-[32px] border bg-surface-container"
                  style={{ border: frameBorder, boxShadow: frameShadow }}
                >
                  <img
                    src="/app/shots/notepad.jpg"
                    alt="Toolz Notepad welcome note reading Welcome to Toolz"
                    width={540}
                    height={1099}
                    loading="eager"
                    decoding="async"
                    className="block aspect-[540/1099] w-full object-cover"
                  />
                </div>
              </figure>
            </div>
          </ExpressiveReveal>
        </div>
      </div>
    </section>
  );
}

export default HeroSection;
