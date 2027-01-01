import { Component, Suspense, lazy, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { LazyMotion, MotionConfig, domMax } from "framer-motion";
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/react";
import { ExpressiveLoadingIndicator } from "./components/expressive/ExpressiveLoadingIndicator";
import { ToolzGlassProvider } from "./components/toolz/glass";
import { ExpressiveStateSurface } from "./components/toolz/ExpressiveOverlays";
import { ToolzExpressiveButton, ToolzTonalExpressiveButton } from "./components/toolz/ExpressiveButtons";
import RouteSeo from "./components/RouteSeo";
import { SkinProvider } from "./components/theme/SkinProvider";
import Index from "./pages/Index";

const Downloads = lazy(() => import("./pages/Downloads"));
const Tools = lazy(() => import("./pages/Tools"));
const Spec = lazy(() => import("./pages/Spec"));
const News = lazy(() => import("./pages/News"));
const Docs = lazy(() => import("./pages/Docs"));
const DocPage = lazy(() => import("./pages/DocPage"));
const LegalDocPage = lazy(() => import("./pages/LegalDocPage"));
const CookiePolicy = lazy(() => import("./pages/CookiePolicy"));
const AdminNews = lazy(() => import("./pages/AdminNews"));
const AdminSkins = lazy(() => import("./pages/AdminSkins"));
const DeviceFinder = lazy(() => import("./pages/DeviceFinder"));
const AdminSync = lazy(() => import("./pages/AdminSync"));
const NotFound = lazy(() => import("./pages/NotFound"));

const queryClient = new QueryClient();

const RouteFallback = () => (
  <div
    className="min-h-screen flex items-center justify-center"
    style={{ background: "hsl(var(--md-surface))" }}
    role="status"
  >
    {/* Text inside the live region announces reliably across screen
        readers; an aria-label on role=status does not. The indicator
        gets an empty label so it stays aria-hidden and never double
        announces. */}
    <span className="sr-only">Loading page</span>
    <ExpressiveLoadingIndicator label="" />
  </div>
);

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: unknown) {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : "Unexpected rendering error",
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="flex min-h-screen flex-col items-center justify-center px-6 toolz-bg-ambient"
        >
          <div className="w-full max-w-md">
            <ExpressiveStateSurface
              isError
              icon="error"
              title="Toolz hit an unexpected render error"
              description={this.state.message}
              actionLabel="Reload page"
              onAction={() => window.location.reload()}
              secondaryAction={
                <ToolzTonalExpressiveButton asChild size="sm">
                  <a
                    href="https://github.com/freroxx/toolz/releases"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    GitHub Releases
                  </a>
                </ToolzTonalExpressiveButton>
              }
            />
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const App = () => (
  <AppErrorBoundary>
    <QueryClientProvider client={queryClient}>
      <SkinProvider>
        <ToolzGlassProvider>
          <LazyMotion features={domMax}>
          <MotionConfig reducedMotion="user">
            <BrowserRouter>
              <RouteSeo />
              <Suspense fallback={<RouteFallback />}>
                <Routes>
                  <Route path="/" element={<Index />} />
                  <Route path="/downloads" element={<Downloads />} />
                  <Route path="/tools" element={<Tools />} />
                  <Route path="/spec" element={<Spec />} />
                  <Route path="/specs" element={<Spec />} />
                  <Route path="/news" element={<News />} />
                  <Route path="/docs" element={<Docs />} />
                  <Route path="/docs/:slug" element={<DocPage />} />
                  <Route path="/security" element={<LegalDocPage kind="security" />} />
                  <Route path="/privacy" element={<LegalDocPage kind="privacy" />} />
                  <Route path="/cookies" element={<CookiePolicy />} />
                  <Route path="/admin/news" element={<AdminNews />} />
                  <Route path="/admin/skins" element={<AdminSkins />} />
                  <Route path="/admin/device-finder" element={<DeviceFinder />} />
                  <Route path="/admin/sync" element={<AdminSync />} />
                  <Route path="*" element={<NotFound />} />
                </Routes>
              </Suspense>
            </BrowserRouter>
            <Analytics />
            <SpeedInsights />
          </MotionConfig>
          </LazyMotion>
        </ToolzGlassProvider>
      </SkinProvider>
    </QueryClientProvider>
  </AppErrorBoundary>
);

export default App;
