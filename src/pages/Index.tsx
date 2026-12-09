import { useState } from "react";
import ControlRailNav from "@/components/landing/ControlRailNav";
import HeroDashboardTour from "@/components/landing/HeroDashboardTour";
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

  return (
    <div
      className="min-h-screen w-full"
      style={{ background: "hsl(var(--md-surface))" }}
    >
      <ControlRailNav />

      <main id="main-content">
        <HeroDashboardTour onOpenDownload={() => setDownloadOpen(true)} />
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
