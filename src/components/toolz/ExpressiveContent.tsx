import { useState } from "react";
import { cn } from "@/lib/utils";
import { Symbol } from "@/components/ui/Symbol";
import { ExpressiveCard } from "./ExpressiveCard";
import { ToolzExpressiveIconButton } from "./ExpressiveButtons";
import { FadingEdgeScroll } from "./ExpressiveOverlays";
import { useToolzHaptics } from "./useToolzHaptics";

export interface ExpressiveCodeBlockProps {
  code: string;
  language?: string;
  className?: string;
}

/**
 * Port of Toolz Android MarkdownRenderer.kt code surface:
 * tonal rounded container with optional language header and tactile
 * copy-to-clipboard icon button. Uses scroll-aware horizontal fade edges.
 */
export function ExpressiveCodeBlock({
  code,
  language,
  className,
}: ExpressiveCodeBlockProps) {
  const [copied, setCopied] = useState(false);
  const haptics = useToolzHaptics();
  const cleanLang = language?.trim().toLowerCase() || "";

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      haptics.click();
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be unavailable on non-HTTPS previews; fail silently.
    }
  };

  return (
    <ExpressiveCard
      compactGlass
      shape="medium"
      className={cn(
        "max-w-full min-w-0 bg-surface-container-highest/90",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-outline-variant/35 px-3.5 py-1.5 sm:px-4">
        <span className="flex items-center gap-2 font-mono text-xs font-medium text-on-surface-variant">
          <Symbol name="code" size={14} className="shrink-0 text-primary-ink" />
          <span className="truncate">{cleanLang || "code"}</span>
        </span>
        <ToolzExpressiveIconButton
          variant="standard"
          size="sm"
          onClick={handleCopy}
          aria-label={copied ? "Code copied" : "Copy code"}
          title={copied ? "Copied" : "Copy code"}
          className="h-9 w-9"
        >
          <Symbol
            name={copied ? "check" : "content_copy"}
            size={16}
            className={copied ? "text-primary-ink" : undefined}
          />
        </ToolzExpressiveIconButton>
      </div>
      <FadingEdgeScroll axis="x" edgeSize={16} className="px-4 py-3.5 sm:px-5 sm:py-4">
        <pre className="m-0 font-mono text-[13px] leading-[1.65] text-on-surface [tab-size:2]">
          <code className="block whitespace-pre">{code}</code>
        </pre>
      </FadingEdgeScroll>
    </ExpressiveCard>
  );
}

/** Crisp non-interactive M3 Expressive checkbox glyph for markdown task lists. */
export function ExpressiveCheckboxGlyph({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "mt-[3px] grid h-[18px] w-[18px] shrink-0 place-items-center rounded-[6px] border transition-colors duration-150",
        checked
          ? "border-primary bg-primary text-on-primary"
          : "border-outline bg-transparent text-transparent",
      )}
    >
      {checked && <Symbol name="check" size={13} />}
    </span>
  );
}
