import { useRef, type KeyboardEvent } from "react";
import { m } from "framer-motion";
import { cn } from "@/lib/utils";
import { Symbol } from "@/components/ui/Symbol";
import { DASH_MOTION, useToolzReducedMotion } from "./motion";
import { TOOLZ_FOCUS_RING } from "./tokens";
import { useToolzHaptics } from "./useToolzHaptics";

/**
 * Port of toolz/ui/components/ExpressiveButtonGroup.kt.
 * Connected single-select (radio semantics + arrow keys) and multi-select
 * (checkbox semantics) segmented groups with morphing pill/inner corners.
 */

export interface ConnectedButtonOption {
  value: string;
  label: string;
  icon?: string;
  count?: number;
  ariaLabel?: string;
}

export interface ToolzConnectedButtonGroupProps {
  options: readonly ConnectedButtonOption[];
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  layoutId?: string;
  className?: string;
  size?: "sm" | "md";
  fullWidth?: boolean;
}

export function ToolzConnectedButtonGroup({
  options,
  value,
  onChange,
  ariaLabel,
  layoutId,
  className,
  size = "md",
  fullWidth = false,
}: ToolzConnectedButtonGroupProps) {
  const reduced = useToolzReducedMotion();
  const haptics = useToolzHaptics();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (e: KeyboardEvent, index: number) => {
    const count = options.length;
    if (count === 0) return;
    let next = -1;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (index + 1) % count;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (index - 1 + count) % count;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = count - 1;
    if (next >= 0) {
      e.preventDefault();
      haptics.tick();
      onChange(options[next].value);
      refs.current[next]?.focus();
    }
  };

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn(
        "toolz-glass-compact inline-flex items-stretch gap-1 rounded-full p-1",
        fullWidth && "flex w-full",
        className,
      )}
    >
      {options.map((opt, index) => {
        const selected = opt.value === value;
        const isFirst = index === 0;
        const isLast = index === options.length - 1;
        const restingRadius = selected
          ? "rounded-full"
          : isFirst
            ? "rounded-l-full rounded-r-[10px]"
            : isLast
              ? "rounded-r-full rounded-l-[10px]"
              : "rounded-[10px]";

        return (
          <button
            key={opt.value}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={opt.ariaLabel ?? (opt.count !== undefined ? `${opt.label}, ${opt.count}` : opt.label)}
            tabIndex={selected ? 0 : -1}
            onClick={() => {
              if (!selected) {
                haptics.tick();
                onChange(opt.value);
              }
            }}
            onKeyDown={(e) => handleKeyDown(e, index)}
            className={cn(
              "relative inline-flex min-w-0 items-center justify-center gap-1.5 font-semibold transition-[color,border-radius,transform] duration-200 active:scale-[0.96] motion-reduce:transition-none motion-reduce:active:scale-100",
              size === "sm" ? "min-h-[40px] px-3.5 text-xs" : "min-h-[44px] px-4 text-sm",
              fullWidth && "flex-1",
              restingRadius,
              selected ? "text-on-primary" : "text-on-surface-variant [@media(hover:hover)]:hover:text-on-surface",
              TOOLZ_FOCUS_RING,
            )}
          >
            {selected && (
              layoutId && !reduced ? (
                <m.span
                  layoutId={layoutId}
                  transition={DASH_MOTION.fast}
                  className="absolute inset-0 rounded-full bg-primary"
                />
              ) : (
                <span className="absolute inset-0 rounded-full bg-primary" />
              )
            )}
            <span className="relative z-10 inline-flex min-w-0 items-center gap-1.5">
              {opt.icon && <Symbol name={opt.icon} size={size === "sm" ? 16 : 18} filled={selected} />}
              <span className="truncate">{opt.label}</span>
              {opt.count !== undefined && (
                <span className="tabular-nums opacity-75">{opt.count}</span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export interface ToolzMultiSelectButtonGroupProps {
  options: readonly ConnectedButtonOption[];
  values: readonly string[];
  onToggle: (value: string) => void;
  ariaLabel: string;
  className?: string;
}

export function ToolzMultiSelectButtonGroup({
  options,
  values,
  onToggle,
  ariaLabel,
  className,
}: ToolzMultiSelectButtonGroupProps) {
  const haptics = useToolzHaptics();
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn("inline-flex flex-wrap items-center gap-1", className)}
    >
      {options.map((opt, index) => {
        const checked = values.includes(opt.value);
        const isFirst = index === 0;
        const isLast = index === options.length - 1;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={checked}
            onClick={() => {
              haptics.tick();
              onToggle(opt.value);
            }}
            className={cn(
              "inline-flex min-h-[44px] items-center gap-1.5 px-4 text-sm font-semibold transition-[background-color,color,border-radius,transform] duration-200 active:scale-[0.96]",
              checked
                ? "rounded-full bg-secondary-container text-on-secondary-container"
                : cn(
                    "toolz-glass-compact text-on-surface-variant [@media(hover:hover)]:hover:text-on-surface",
                    isFirst ? "rounded-l-full rounded-r-[8px]" : isLast ? "rounded-r-full rounded-l-[8px]" : "rounded-[8px]",
                  ),
              TOOLZ_FOCUS_RING,
            )}
          >
            {checked && <Symbol name="check" size={16} />}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
