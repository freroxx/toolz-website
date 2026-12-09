import { Suspense, lazy } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { LazyMotion, MotionConfig, domMax } from "framer-motion";
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/react";
import LoadingIndicator from "./components/landing/LoadingIndicator";
import RouteSeo from "./components/RouteSeo";
import { SkinProvider } from "./components/theme/SkinProvider";
import Index from "./pages/Index";

const Downloads = lazy(() => import("./pages/Downloads"));
const Spec = lazy(() => import("./pages/Spec"));
const News = lazy(() => import("./pages/News"));
const LegalDocPage = lazy(() => import("./pages/LegalDocPage"));
const AdminNews = lazy(() => import("./pages/AdminNews"));
const AdminSkins = lazy(() => import("./pages/AdminSkins"));
const NotFound = lazy(() => import("./pages/NotFound"));

const queryClient = new QueryClient();

const RouteFallback = () => (
  <div
    className="min-h-screen flex items-center justify-center"
    style={{ background: "hsl(var(--md-surface))" }}
    aria-label="Loading page"
  >
    <LoadingIndicator />
  </div>
);

const App = () => (
  <QueryClientProvider client={queryClient}>
    <SkinProvider>
      <LazyMotion features={domMax} strict>
        <MotionConfig reducedMotion="user">
          <BrowserRouter>
            <RouteSeo />
            <Suspense fallback={<RouteFallback />}>
              <Routes>
                <Route path="/" element={<Index />} />
                <Route path="/downloads" element={<Downloads />} />
                <Route path="/spec" element={<Spec />} />
                <Route path="/news" element={<News />} />
                <Route path="/security" element={<LegalDocPage kind="security" />} />
                <Route path="/privacy" element={<LegalDocPage kind="privacy" />} />
                <Route path="/admin/news" element={<AdminNews />} />
                <Route path="/admin/skins" element={<AdminSkins />} />
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
          </BrowserRouter>
          <Analytics />
          <SpeedInsights />
        </MotionConfig>
      </LazyMotion>
    </SkinProvider>
  </QueryClientProvider>
);

export default App;
