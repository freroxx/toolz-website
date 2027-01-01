import { forwardRef, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { glassSurfaceClass, useToolzGlass, type GlassVariant } from "./glass-utils";
import { EXPRESSIVE_SHAPES, TOOLZ_FOCUS_RING, type ExpressiveShapeKey } from "./tokens";

export interface ExpressiveCardProps extends ComponentPropsWithoutRef<"div"> {
  /** Selects subtle MaterialGlass rim/bevel (zero blur by default for list perf). */
  compactGlass?: boolean;
  /** Selects frosted floating accent (use strictly on <=2 pinned overlays). */
  floatingGlass?: boolean;
  /** Explicit glass override ("none" | "inline" | "compact" | "elevated" | "floating"). */
  glass?: GlassVariant;
  shape?: ExpressiveShapeKey;
  /** Interactive styling (pointer, press morph, hover tonal lift). */
  interactive?: boolean;
  children?: ReactNode;
}

/**
 * Port of toolz/ui/components/ExpressiveCards.kt.
 * Clips children cleanly to its border radius so priority stripes or banners
 * never bleed past rounded corners (matches the Android clip(shape) fix).
 */
export const ExpressiveCard = forwardRef<HTMLDivElement, ExpressiveCardProps>(
  (
    {
      compactGlass = false,
      floatingGlass = false,
      glass,
      shape = "large",
      interactive = false,
      className,
      style,
      children,
      ...rest
    },
    ref,
  ) => {
    const { enabled } = useToolzGlass();
    const resolvedGlass: GlassVariant =
      glass ?? (floatingGlass ? "floating" : compactGlass ? "compact" : "inline");

    return (
      <div
        ref={ref}
        className={cn(
          "relative overflow-hidden text-on-surface transition-[background-color,border-color,border-radius,transform] duration-200 ease-out motion-reduce:transition-none",
          enabled
            ? glassSurfaceClass(resolvedGlass, true)
            : "border border-outline-variant/45 bg-surface-container-low",
          interactive && [
            "cursor-pointer active:scale-[0.985] active:rounded-[18px] motion-reduce:active:scale-100",
            "[@media(hover:hover)]:hover:border-outline-variant/70 [@media(hover:hover)]:hover:bg-surface-container",
            TOOLZ_FOCUS_RING,
          ],
          className,
        )}
        style={{
          borderRadius: EXPRESSIVE_SHAPES[shape],
          ...style,
        }}
        {...rest}
      >
        {children}
      </div>
    );
  },
);
ExpressiveCard.displayName = "ExpressiveCard";

export interface ExpressiveCardButtonProps extends ComponentPropsWithoutRef<"button"> {
  compactGlass?: boolean;
  floatingGlass?: boolean;
  glass?: GlassVariant;
  shape?: ExpressiveShapeKey;
  selected?: boolean;
}

/** Native <button> variant of ExpressiveCard for accessible interactive tiles/rows. */
export const ExpressiveCardButton = forwardRef<HTMLButtonElement, ExpressiveCardButtonProps>(
  (
    {
      compactGlass = true,
      floatingGlass = false,
      glass,
      shape = "large",
      selected = false,
      className,
      style,
      type = "button",
      children,
      ...rest
    },
    ref,
  ) => {
    const { enabled } = useToolzGlass();
    const resolvedGlass: GlassVariant =
      glass ?? (floatingGlass ? "floating" : compactGlass ? "compact" : "inline");

    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          "group relative overflow-hidden text-left transition-[background-color,border-color,border-radius,transform,color] duration-200 ease-out active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100 disabled:cursor-not-allowed disabled:opacity-45",
          TOOLZ_FOCUS_RING,
          selected
            ? "border border-primary bg-primary-container text-on-primary-container"
            : enabled
              ? cn(
                  glassSurfaceClass(resolvedGlass, true),
                  "text-on-surface [@media(hover:hover)]:hover:border-outline-variant/75 [@media(hover:hover)]:hover:bg-surface-container",
                )
              : "border border-outline-variant/45 bg-surface-container-low text-on-surface [@media(hover:hover)]:hover:bg-surface-container",
          className,
        )}
        style={{
          borderRadius: selected ? "26px 26px 12px 26px" : EXPRESSIVE_SHAPES[shape],
          ...style,
        }}
        {...rest}
      >
        {children}
      </button>
    );
  },
);
ExpressiveCardButton.displayName = "ExpressiveCardButton";

export default ExpressiveCard;
