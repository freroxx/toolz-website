import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { MotionConfig } from "framer-motion";
// wght+wdth axes (display width emphasized); weights behave exactly as before.
import "@fontsource-variable/roboto-flex/wdth.css";
import "@fontsource/material-symbols-rounded/400.css";
import "@fontsource/material-symbols-rounded/600.css";
import App from "./App";
import "./index.css";

// The boot watchdog in index.html may have armed a one-time cache-busted
// reload; a successful mount means the app is healthy, so reset that guard.
try {
  sessionStorage.removeItem("toolz-boot-retry");
} catch {
  // Storage unavailable (private mode): the URL marker still bounds retries.
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <App />
    </MotionConfig>
  </StrictMode>,
);
