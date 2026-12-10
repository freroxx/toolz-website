import { cn } from "@/lib/utils";

/* ── Shared tokens ────────────────────────────────────────────────────── */
// One focus treatment, one button base, four button variants.
export const FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface";
export const BTN = cn(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-full text-[14px] font-medium transition-[background-color,color,transform] duration-200 ease-out active:scale-[0.97] motion-reduce:active:scale-100 disabled:cursor-not-allowed disabled:opacity-40 disabled:active:scale-100",
  FOCUS
);
export const BTN_FILLED = cn(BTN, "bg-primary text-on-primary [@media(hover:hover)]:hover:bg-primary/90");
export const BTN_TONAL = cn(BTN, "bg-secondary-container text-on-secondary-container [@media(hover:hover)]:hover:bg-secondary-container/80");
export const BTN_OUTLINED = cn(BTN, "border border-outline-variant text-primary-ink [@media(hover:hover)]:hover:bg-primary/10");
export const BTN_TEXT = cn(BTN, "text-on-surface-variant [@media(hover:hover)]:hover:bg-surface-container-high [@media(hover:hover)]:hover:text-on-surface");
// Dialog chrome: slower expressive settle than the shared 200ms zoom, and the
// built-in close button restyled to a 44px tonal circle (it is the only direct
// <button> child DialogContent renders).
export const DIALOG_CHROME =
  "duration-300 ease-[cubic-bezier(0.2,0,0,1)] data-[state=open]:slide-in-from-top-[49%] data-[state=closed]:slide-out-to-top-[49%] data-[state=open]:motion-reduce:animate-none data-[state=closed]:motion-reduce:animate-none sm:rounded-[28px] [&>button]:right-3 [&>button]:top-3 [&>button]:z-20 [&>button]:flex [&>button]:h-11 [&>button]:w-11 [&>button]:items-center [&>button]:justify-center [&>button]:rounded-full [&>button]:bg-surface-container-high [&>button]:text-on-surface-variant [&>button]:opacity-100 [&>button]:shadow-sm [&>button]:transition-[background-color,color,transform] [&>button]:duration-200 [&>button]:ease-out [@media(hover:hover)]:[&>button]:hover:bg-surface-container-highest [@media(hover:hover)]:[&>button]:hover:text-on-surface [&>button]:active:scale-95 [&>button]:motion-reduce:active:scale-100 [&>button]:focus-visible:outline-none [&>button]:focus-visible:ring-2 [&>button]:focus-visible:ring-primary [&>button>svg]:h-5 [&>button>svg]:w-5";
