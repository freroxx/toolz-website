import { forwardRef, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Symbol } from "@/components/ui/Symbol";
import { TOOLZ_FOCUS_RING } from "./tokens";
import { useToolzHaptics } from "./useToolzHaptics";

/**
 * Port of ExpressiveFilterChip (ExpressiveButtons.kt),
 * ExpressiveShapeMorphChip (ExpressiveExtras.kt), and TimerPresetChips.kt.
 */

export interface ExpressiveShapeMorphChipProps extends ComponentPropsWithoutRef<"button"> {
  selected: boolean;
  label: ReactNode;
  leadingIcon?: ReactNode;
  showCheckWhenSelected?: boolean;
  count?: number;
}

export const ExpressiveShapeMorphChip = forwardRef<HTMLButtonElement, ExpressiveShapeMorphChipProps>(
  (
    {
      selected,
      label,
      leadingIcon,
      showCheckWhenSelected = true,
      count,
      className,
      onClick,
      type = "button",
      ...props
    },
    ref,
  ) => {
    const haptics = useToolzHaptics();
    return (
      <button
        ref={ref}
        type={type}
        aria-pressed={selected}
        onClick={(e) => {
          haptics.tick();
          onClick?.(e);
        }}
        className={cn(
          "inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap px-4 py-2 text-sm font-semibold select-none",
          "transition-[background-color,color,border-color,border-radius,transform] duration-200 ease-out active:scale-[0.95] motion-reduce:transition-none motion-reduce:active:scale-100",
          TOOLZ_FOCUS_RING,
          selected
            ? "rounded-[12px] border border-transparent bg-secondary-container text-on-secondary-container"
            : "toolz-glass-compact rounded-full text-on-surface-variant [@media(hover:hover)]:hover:bg-surface-container-high [@media(hover:hover)]:hover:text-on-surface",
          className,
        )}
        {...props}
      >
        {leadingIcon ?? (selected && showCheckWhenSelected ? <Symbol name="check" size={16} /> : null)}
        <span>{label}</span>
        {count !== undefined && count > 0 && (
          <span className="ml-0.5 text-xs tabular-nums opacity-75">{count}</span>
        )}
      </button>
    );
  },
);
ExpressiveShapeMorphChip.displayName = "ExpressiveShapeMorphChip";

/** Alias matching Android ExpressiveFilterChip name. */
export const ExpressiveFilterChip = ExpressiveShapeMorphChip;

export interface TimerPresetChipsProps {
  presets: readonly string[];
  selected?: string;
  onSelect: (preset: string) => void;
  label?: string;
  className?: string;
}

export function TimerPresetChips({
  presets,
  selected,
  onSelect,
  label = "Quick presets",
  className,
}: TimerPresetChipsProps) {
  return (
    <div className={cn("flex flex-col gap-2.5", className)}>
      {label && <span className="pl-1 text-xs font-semibold text-on-surface-variant">{label}</span>}
      <div className="fade-edge-x flex gap-2 overflow-x-auto pb-1 scrollbar-none">
        {presets.map((preset) => (
          <ExpressiveShapeMorphChip
            key={preset}
            selected={selected === preset}
            label={preset}
            onClick={() => onSelect(preset)}
            showCheckWhenSelected={false}
          />
        ))}
      </div>
    </div>
  );
}
