import { forwardRef, useId, useState, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Symbol } from "@/components/ui/Symbol";
import { TOOLZ_FOCUS_RING } from "./tokens";
import { useToolzReducedMotion } from "./motion";
import { useToolzHaptics } from "./useToolzHaptics";

/**
 * Port of toolz/ui/components/ExpressiveInputs.kt + SquigglySlider.kt.
 * - ExpressiveSwitch: exact 56x32px single-track pill with solid thumb, check glyph
 *   when checked, and stretch geometry on press (zero nested glass-on-glass).
 * - ExpressiveSlider: accessible range input with expressive thumb scaling.
 * - SquigglySlider: sinusoidal active track that flattens when paused.
 * - ExpressiveSearchField: rounded-full tonal/glass search field with clear button.
 */

export interface ExpressiveSwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  id?: string;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  className?: string;
}

export function ExpressiveSwitch({
  checked,
  onCheckedChange,
  disabled = false,
  id,
  ariaLabel,
  ariaLabelledBy,
  className,
}: ExpressiveSwitchProps) {
  const [pressed, setPressed] = useState(false);
  const haptics = useToolzHaptics();

  // Exact geometry ported from ExpressiveSwitchInternal (56x32, pad 4px).
  const thumbW = pressed && !disabled ? 28 : checked ? 24 : 18;
  const thumbH = pressed && !disabled ? 24 : checked ? 24 : 18;
  const innerW = 48; // 56 - 2*4
  const uncheckedStart = pressed && !disabled ? 0 : 3;
  const maxOffset = Math.max(0, innerW - thumbW);
  const offsetX = checked ? maxOffset : uncheckedStart;

  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      disabled={disabled}
      onPointerDown={() => !disabled && setPressed(true)}
      onPointerUp={() => setPressed(false)}
      onPointerLeave={() => setPressed(false)}
      onPointerCancel={() => setPressed(false)}
      onClick={() => {
        if (disabled) return;
        haptics.tick();
        onCheckedChange(!checked);
      }}
      className={cn(
        "relative inline-flex h-8 w-14 shrink-0 items-center rounded-full border p-0 transition-[background-color,border-color] duration-200 motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-45",
        TOOLZ_FOCUS_RING,
        checked
          ? "border-transparent bg-primary shadow-[inset_0_1px_0_rgb(255_255_255/0.2)]"
          : "border-outline/50 bg-surface-container-highest shadow-[inset_0_1px_0_rgb(255_255_255/0.08)]",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none grid place-items-center rounded-full shadow-sm transition-[transform,width,height,background-color] duration-200 ease-out motion-reduce:transition-none"
        style={{
          width: thumbW,
          height: thumbH,
          transform: `translateX(${4 + offsetX}px)`,
          backgroundColor: checked ? "hsl(var(--md-on-primary))" : "hsl(var(--md-outline))",
        }}
      >
        {checked && !pressed && (
          <Symbol name="check" size={14} className="text-primary" />
        )}
      </span>
    </button>
  );
}

export interface ExpressiveSliderProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  ariaLabel: string;
  className?: string;
}

export function ExpressiveSlider({
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  disabled = false,
  ariaLabel,
  className,
}: ExpressiveSliderProps) {
  const pct = max > min ? Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100)) : 0;
  return (
    <div className={cn("relative flex h-10 w-full items-center", className)}>
      <div className="pointer-events-none relative h-2 w-full overflow-hidden rounded-full bg-surface-container-highest">
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-75"
          style={{ width: `${pct}%` }}
        />
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute h-6 w-2 rounded-full bg-primary ring-4 ring-surface transition-[left] duration-75"
        style={{ left: `calc(${pct}% - 4px)` }}
      />
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(e) => onChange(Number(e.target.value))}
        className={cn(
          "absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed",
          TOOLZ_FOCUS_RING,
        )}
      />
    </div>
  );
}

export interface SquigglySliderProps extends ExpressiveSliderProps {
  isPlaying?: boolean;
}

/**
 * Port of toolz/ui/components/SquigglySlider.kt.
 * Renders an SVG sinusoidal active track that relaxes flat when paused or reduced-motion.
 */
export function SquigglySlider({
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  disabled = false,
  isPlaying = true,
  ariaLabel,
  className,
}: SquigglySliderProps) {
  const reduced = useToolzReducedMotion();
  const pct = max > min ? Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100)) : 0;
  const activeW = Math.max(0, Math.min(280, (pct / 100) * 280));
  const amp = isPlaying && !reduced ? 4.5 : 0;

  let path = "M 10 20";
  if (amp === 0) {
    path += ` L ${10 + activeW} 20`;
  } else {
    const seg = 6;
    for (let x = seg; x <= activeW; x += seg) {
      const env = Math.min(1, x / 18) * Math.min(1, (activeW - x) / 18);
      const y = 20 + Math.sin(x * 0.24) * amp * Math.max(0, env);
      path += ` L ${(10 + x).toFixed(1)} ${y.toFixed(1)}`;
    }
    path += ` L ${(10 + activeW).toFixed(1)} 20`;
  }

  return (
    <div className={cn("relative flex h-12 w-full items-center", className)}>
      <svg
        viewBox="0 0 300 40"
        preserveAspectRatio="none"
        className="pointer-events-none h-10 w-full"
        aria-hidden="true"
      >
        <line
          x1={Math.min(290, 10 + activeW + 10)}
          y1={20}
          x2={290}
          y2={20}
          stroke="hsl(var(--md-surface-container-highest))"
          strokeWidth={4}
          strokeLinecap="round"
        />
        <path
          d={path}
          fill="none"
          stroke="hsl(var(--md-primary))"
          strokeWidth={4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect
          x={10 + activeW - 3}
          y={8}
          width={6}
          height={24}
          rx={3}
          fill="hsl(var(--md-primary))"
        />
      </svg>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(e) => onChange(Number(e.target.value))}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
      />
    </div>
  );
}

export interface ExpressiveSearchFieldProps
  extends Omit<ComponentPropsWithoutRef<"input">, "value" | "onChange"> {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  shortcutHint?: string;
  trailing?: ReactNode;
  containerClassName?: string;
  onClear?: () => void;
}

export const ExpressiveSearchField = forwardRef<HTMLInputElement, ExpressiveSearchFieldProps>(
  (
    {
      value,
      onChange,
      label = "Search",
      shortcutHint,
      trailing,
      placeholder = "Search",
      containerClassName,
      className,
      onClear,
      id,
      ...rest
    },
    ref,
  ) => {
    const autoId = useId();
    const fieldId = id ?? autoId;
    const haptics = useToolzHaptics();

    return (
      <div className={cn("relative min-w-0", containerClassName)}>
        <label htmlFor={fieldId} className="sr-only">
          {label}
        </label>
        <div
          className={cn(
            "toolz-glass-compact group flex h-14 min-h-[52px] items-center gap-3 rounded-full px-5 transition-[background-color,box-shadow,border-color] duration-200 focus-within:border-primary/60 focus-within:bg-surface-container-highest focus-within:shadow-[0_0_0_2px_hsl(var(--md-primary)/0.38)] motion-reduce:transition-none",
          )}
        >
          <Symbol
            name="search"
            size={20}
            className="shrink-0 text-on-surface-variant transition-colors group-focus-within:text-on-surface"
          />
          <input
            ref={ref}
            id={fieldId}
            type="search"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            enterKeyHint="search"
            autoComplete="off"
            spellCheck={false}
            className={cn(
              "min-w-0 w-full flex-1 bg-transparent text-base text-on-surface placeholder:text-on-surface-variant/75 focus:outline-none sm:text-sm [&::-webkit-search-cancel-button]:hidden",
              className,
            )}
            {...rest}
          />
          {value ? (
            <button
              type="button"
              onClick={() => {
                haptics.tick();
                onChange("");
                onClear?.();
              }}
              aria-label="Clear search"
              className={cn(
                "-mr-2.5 grid h-11 w-11 shrink-0 place-items-center rounded-full text-on-surface-variant transition-[background-color,color,transform] duration-150 active:scale-90 [@media(hover:hover)]:hover:bg-surface-container-highest [@media(hover:hover)]:hover:text-on-surface",
                TOOLZ_FOCUS_RING,
              )}
            >
              <Symbol name="close" size={18} />
            </button>
          ) : shortcutHint ? (
            <kbd
              aria-hidden="true"
              className="mr-0.5 hidden shrink-0 rounded-md bg-surface-container-highest px-1.5 py-0.5 font-sans text-[11px] font-medium leading-4 text-on-surface-variant sm:block"
            >
              {shortcutHint}
            </kbd>
          ) : null}
          {trailing}
        </div>
      </div>
    );
  },
);
ExpressiveSearchField.displayName = "ExpressiveSearchField";
