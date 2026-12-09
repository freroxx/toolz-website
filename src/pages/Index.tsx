import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import ControlRailNav from "@/components/landing/ControlRailNav";
import HeroSection from "@/components/landing/HeroSection";
import StartHereSection from "@/components/landing/StartHereSection";
import ToolDrawerCatalog from "@/components/landing/ToolDrawerCatalog";
import ScreenshotsSection from "@/components/landing/ScreenshotsSection";
import PrivacyLedgerSection from "@/components/landing/PrivacyLedgerSection";
import DetailsSection from "@/components/landing/DetailsSection";
import SkinStudioSection from "@/components/landing/SkinStudioSection";
import DownloadSection from "@/components/landing/DownloadSection";
import NewsTeaserSection from "@/components/landing/NewsTeaserSection";
import ColophonFooter from "@/components/landing/ColophonFooter";
import DownloadDialog from "@/components/landing/DownloadDialog";

const Index = () => {
  const [downloadOpen, setDownloadOpen] = useState(false);
  const { hash } = useLocation();

  // Section deep links (nav, 404 page, shared URLs): scroll to the target
  // once mounted and move focus there so keyboard users land with it.
  useEffect(() => {
    const id = hash.replace(/^#/, "");
    if (!id) return;
    const el = document.getElementById(id);
    if (!el) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    el.focus({ preventScroll: true });
  }, [hash]);

  return (
    <div
      className="min-h-screen w-full"
      style={{ background: "hsl(var(--md-surface))" }}
    >
      <ControlRailNav />

      <main id="main-content" tabIndex={-1} className="focus:outline-none">
        <HeroSection onOpenDownload={() => setDownloadOpen(true)} />
        <StartHereSection onOpenDownload={() => setDownloadOpen(true)} />
        <ToolDrawerCatalog />
        <ScreenshotsSection />
        <PrivacyLedgerSection />
        <DetailsSection />
        <SkinStudioSection />
        <DownloadSection onOpenDownload={() => setDownloadOpen(true)} />
        <NewsTeaserSection />
      </main>

      <ColophonFooter />

      <DownloadDialog open={downloadOpen} onOpenChange={setDownloadOpen} />
    </div>
  );
};

export default Index;
