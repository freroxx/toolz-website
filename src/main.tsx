import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { MotionConfig } from "framer-motion";
// wght+wdth axes (display width emphasized); weights behave exactly as before.
import "@fontsource-variable/roboto-flex/wdth.css";
import "@fontsource/material-symbols-rounded/400.css";
import "@fontsource/material-symbols-rounded/600.css";
import App from "./App";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <App />
    </MotionConfig>
  </StrictMode>,
);
