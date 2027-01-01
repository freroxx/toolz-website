import { Symbol } from "@/components/ui/Symbol";
import { ExpressiveReveal } from "@/components/expressive/ExpressiveReveal";
import { ToolzExpressiveButton, ToolzTonalExpressiveButton } from "@/components/toolz";
import { appManifest } from "@/lib/tools-catalog";
import { androidVersionLabel } from "@/lib/release";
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
  const frameShadowSecondary = "0 10px 26px -16px hsl(0 0% 0% / 0.28)";
  const frameBorder = "1px solid hsl(var(--md-outline-variant) / 0.55)";

  return (
    <section className="relative overflow-hidden pb-16 pt-8 sm:pt-12 lg:pb-20 lg:pt-16">
      <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid grid-cols-1 items-center gap-10 sm:gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-14">
          <ExpressiveReveal className="min-w-0">
            <h1 className="font-display text-balance text-[clamp(2.125rem,10.5vw,2.625rem)] font-extrabold leading-[1.05] tracking-[-0.018em] text-on-surface sm:text-[3.25rem] sm:leading-[1.04] lg:text-[3.75rem]">
              Your device, fully orchestrated.
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-on-surface-variant sm:text-lg">
              {appManifest.toolCount} precision tools across {appManifest.categories.length}{" "}
              categories in one Material 3 Expressive app. Local-first by design, with
              SQLCipher-encrypted vaults, no accounts, no ads, and no trackers.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-2 sm:gap-3">
              <ToolzExpressiveButton
                size="lg"
                glass
                onClick={onOpenDownload}
                className="max-sm:flex-1"
              >
                <Symbol name="download" size={20} filled />
                <span>{ctaVersion ? `Download v${ctaVersion} APK` : "Download Toolz APK"}</span>
              </ToolzExpressiveButton>

              <ToolzTonalExpressiveButton asChild size="lg" glass className="max-sm:flex-1">
                <a href="#catalog">
                  <Symbol name="apps" size={19} />
                  <span>See what&apos;s inside</span>
                </a>
              </ToolzTonalExpressiveButton>
            </div>

            <p className="mt-4 max-w-md text-sm leading-relaxed text-on-surface-variant">
              Runs on {androidVersionLabel(appManifest.app.minSdk)} and newer, and is open source
              under {appManifest.app.license}.
            </p>
          </ExpressiveReveal>

          <ExpressiveReveal delay={0.08} className="min-w-0">
            <div className="relative mx-auto w-full max-w-[320px] min-w-0 pb-9 sm:max-w-[400px] sm:pb-12 lg:max-w-[420px]">
              {/* Secondary capture sits behind and below the main one. */}
              <figure className="absolute bottom-0 right-0 z-0 w-[53%] max-w-[225px] min-w-0">
                <div
                  className="overflow-hidden rounded-[28px] border bg-surface-container"
                  style={{ border: frameBorder, boxShadow: frameShadowSecondary }}
                >
                  <img
                    src="/app/shots/expressive-stopwatch.jpg"
                    alt="Toolz Stopwatch at 22 seconds with a lap timeline and the best lap highlighted"
                    width={540}
                    height={1170}
                    loading="lazy"
                    decoding="async"
                    className="block aspect-[540/1170] w-full object-cover"
                  />
                </div>
              </figure>

              <figure className="relative z-10 w-[68%] max-w-[300px] min-w-0">
                <div
                  className="overflow-hidden rounded-[32px] border bg-surface-container"
                  style={{ border: frameBorder, boxShadow: frameShadow }}
                >
                  <img
                    src="/app/shots/liquid-dashboard-dry-hands.jpg"
                    alt="Toolz home dashboard in Liquid glass style with a frosted glass navigation pill and mini music player"
                    width={540}
                    height={1170}
                    loading="eager"
                    fetchPriority="high"
                    decoding="async"
                    className="block aspect-[540/1170] w-full object-cover"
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
