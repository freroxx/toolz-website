import { forwardRef, useState, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { Slot } from "@radix-ui/react-slot";
import { cn } from "@/lib/utils";
import { Symbol } from "@/components/ui/Symbol";
import { TOOLZ_FOCUS_RING } from "./tokens";
import { useToolzHaptics } from "./useToolzHaptics";

/**
 * Port of toolz/ui/components/ExpressiveButtons.kt + ExpressiveCatalogComponents.kt
 * button and FAB variants. Supports `asChild` (Radix Slot) so React Router <Link>
 * and <a> anchors share the exact M3 Expressive shape-morph physics.
 */

const baseBtn = cn(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap select-none",
  "font-semibold text-sm leading-none tracking-[0.007em] no-underline",
  "transition-[background-color,color,border-color,border-radius,transform,filter] duration-200 ease-out",
  "shape-morph-fast active:scale-[0.96] active:rounded-[12px] motion-reduce:transition-none motion-reduce:active:scale-100",
  "disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-45",
  TOOLZ_FOCUS_RING,
);

export type ExpressiveButtonSize = "xs" | "sm" | "md" | "lg";

const SIZE_CLASSES: Record<ExpressiveButtonSize, string> = {
  xs: "min-h-[36px] px-3.5 py-2 text-xs",
  sm: "min-h-[44px] px-4 py-2.5 text-sm",
  md: "min-h-[48px] px-6 py-3 text-sm",
  lg: "min-h-[56px] px-7 py-3.5 text-base font-bold",
};

export interface ExpressiveButtonProps extends ComponentPropsWithoutRef<"button"> {
  asChild?: boolean;
  size?: ExpressiveButtonSize;
  glass?: boolean;
  shape?: "pill" | "rounded";
}

function buttonRadiusClass(shape: "pill" | "rounded") {
  return shape === "pill" ? "rounded-full" : "rounded-[18px]";
}

export const ToolzExpressiveButton = forwardRef<HTMLButtonElement, ExpressiveButtonProps>(
  ({ asChild = false, size = "md", glass = false, shape = "pill", className, onClick, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    const haptics = useToolzHaptics();
    return (
      <Comp
        ref={ref}
        type={asChild ? undefined : props.type ?? "button"}
        onClick={(e: React.MouseEvent<HTMLButtonElement>) => {
          haptics.click();
          onClick?.(e);
        }}
        className={cn(
          baseBtn,
          SIZE_CLASSES[size],
          buttonRadiusClass(shape),
          "bg-primary text-on-primary [@media(hover:hover)]:hover:brightness-[1.06] active:brightness-95",
          glass && "shadow-[inset_0_1px_0_rgb(255_255_255/0.24)]",
          className,
        )}
        {...props}
      />
    );
  },
);
ToolzExpressiveButton.displayName = "ToolzExpressiveButton";

export const ToolzTonalExpressiveButton = forwardRef<HTMLButtonElement, ExpressiveButtonProps>(
  ({ asChild = false, size = "md", glass = false, shape = "pill", className, onClick, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    const haptics = useToolzHaptics();
    return (
      <Comp
        ref={ref}
        type={asChild ? undefined : props.type ?? "button"}
        onClick={(e: React.MouseEvent<HTMLButtonElement>) => {
          haptics.click();
          onClick?.(e);
        }}
        className={cn(
          baseBtn,
          SIZE_CLASSES[size],
          buttonRadiusClass(shape),
          "bg-secondary-container text-on-secondary-container [@media(hover:hover)]:hover:brightness-[1.05]",
          glass && "border border-outline-variant/35 shadow-[inset_0_1px_0_rgb(255_255_255/0.14)]",
          className,
        )}
        {...props}
      />
    );
  },
);
ToolzTonalExpressiveButton.displayName = "ToolzTonalExpressiveButton";

export const ToolzOutlinedExpressiveButton = forwardRef<HTMLButtonElement, ExpressiveButtonProps>(
  ({ asChild = false, size = "md", glass = false, shape = "pill", className, onClick, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    const haptics = useToolzHaptics();
    return (
      <Comp
        ref={ref}
        type={asChild ? undefined : props.type ?? "button"}
        onClick={(e: React.MouseEvent<HTMLButtonElement>) => {
          haptics.click();
          onClick?.(e);
        }}
        className={cn(
          baseBtn,
          SIZE_CLASSES[size],
          buttonRadiusClass(shape),
          "border border-outline-variant/75 bg-transparent text-on-surface [@media(hover:hover)]:hover:bg-surface-container-high/70",
          glass && "toolz-glass-compact bg-transparent",
          className,
        )}
        {...props}
      />
    );
  },
);
ToolzOutlinedExpressiveButton.displayName = "ToolzOutlinedExpressiveButton";

export const ToolzElevatedExpressiveButton = forwardRef<HTMLButtonElement, ExpressiveButtonProps>(
  ({ asChild = false, size = "md", shape = "pill", className, onClick, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    const haptics = useToolzHaptics();
    return (
      <Comp
        ref={ref}
        type={asChild ? undefined : props.type ?? "button"}
        onClick={(e: React.MouseEvent<HTMLButtonElement>) => {
          haptics.click();
          onClick?.(e);
        }}
        className={cn(
          baseBtn,
          SIZE_CLASSES[size],
          buttonRadiusClass(shape),
          "toolz-glass text-primary-ink [@media(hover:hover)]:hover:bg-surface-container-highest",
          className,
        )}
        {...props}
      />
    );
  },
);
ToolzElevatedExpressiveButton.displayName = "ToolzElevatedExpressiveButton";

export const ToolzExpressiveTextButton = forwardRef<HTMLButtonElement, ExpressiveButtonProps>(
  ({ asChild = false, size = "sm", shape = "pill", className, onClick, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    const haptics = useToolzHaptics();
    return (
      <Comp
        ref={ref}
        type={asChild ? undefined : props.type ?? "button"}
        onClick={(e: React.MouseEvent<HTMLButtonElement>) => {
          haptics.click();
          onClick?.(e);
        }}
        className={cn(
          baseBtn,
          SIZE_CLASSES[size],
          buttonRadiusClass(shape),
          "bg-transparent text-primary-ink [@media(hover:hover)]:hover:bg-primary/10",
          className,
        )}
        {...props}
      />
    );
  },
);
ToolzExpressiveTextButton.displayName = "ToolzExpressiveTextButton";

/* ── Icon Buttons ─────────────────────────────────────────────────────── */

export type ExpressiveIconButtonVariant = "filled" | "tonal" | "outlined" | "standard";

export interface ExpressiveIconButtonProps extends ComponentPropsWithoutRef<"button"> {
  variant?: ExpressiveIconButtonVariant;
  glass?: boolean;
  size?: "sm" | "md" | "lg";
}

const ICON_SIZE_CLASSES = {
  sm: "h-10 w-10",
  md: "h-11 w-11",
  lg: "h-12 w-12",
} as const;

export const ToolzExpressiveIconButton = forwardRef<HTMLButtonElement, ExpressiveIconButtonProps>(
  ({ variant = "tonal", glass = false, size = "md", className, onClick, type = "button", ...props }, ref) => {
    const haptics = useToolzHaptics();
    return (
      <button
        ref={ref}
        type={type}
        onClick={(e) => {
          haptics.click();
          onClick?.(e);
        }}
        className={cn(
          "inline-grid shrink-0 place-items-center rounded-full select-none",
          "transition-[background-color,color,border-radius,transform] duration-200 ease-out active:scale-[0.92] active:rounded-[12px] motion-reduce:transition-none motion-reduce:active:scale-100",
          "disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-45",
          TOOLZ_FOCUS_RING,
          ICON_SIZE_CLASSES[size],
          variant === "filled" && "bg-primary text-on-primary [@media(hover:hover)]:hover:brightness-[1.06]",
          variant === "tonal" && "bg-surface-container-high text-on-surface [@media(hover:hover)]:hover:bg-surface-container-highest",
          variant === "outlined" && "border border-outline-variant/75 text-on-surface [@media(hover:hover)]:hover:bg-surface-container-high/60",
          variant === "standard" && "bg-transparent text-on-surface-variant [@media(hover:hover)]:hover:bg-surface-container-high/70 [@media(hover:hover)]:hover:text-on-surface",
          glass && variant !== "standard" && "border border-outline-variant/40 shadow-[inset_0_1px_0_rgb(255_255_255/0.14)]",
          className,
        )}
        {...props}
      />
    );
  },
);
ToolzExpressiveIconButton.displayName = "ToolzExpressiveIconButton";

export interface ExpressiveToggleButtonProps extends ComponentPropsWithoutRef<"button"> {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  variant?: "filled" | "tonal" | "outlined" | "elevated";
  iconOnly?: boolean;
}

export const ToolzExpressiveToggleButton = forwardRef<HTMLButtonElement, ExpressiveToggleButtonProps>(
  ({ checked, onCheckedChange, variant = "tonal", iconOnly = false, className, children, type = "button", ...props }, ref) => {
    const haptics = useToolzHaptics();
    return (
      <button
        ref={ref}
        type={type}
        aria-pressed={checked}
        onClick={(e) => {
          haptics.tick();
          onCheckedChange(!checked);
          props.onClick?.(e);
        }}
        className={cn(
          iconOnly ? "inline-grid h-11 w-11 shrink-0 place-items-center" : cn(baseBtn, "min-h-[44px] px-4 py-2"),
          "transition-[background-color,color,border-radius,border-color,transform] duration-200 ease-out active:scale-[0.95] motion-reduce:transition-none",
          TOOLZ_FOCUS_RING,
          checked ? "rounded-[14px]" : "rounded-full",
          variant === "filled" && (checked ? "bg-primary text-on-primary" : "bg-surface-container-high text-on-surface-variant"),
          variant === "tonal" && (checked ? "bg-secondary-container text-on-secondary-container" : "bg-surface-container text-on-surface-variant [@media(hover:hover)]:hover:bg-surface-container-high"),
          variant === "outlined" && (checked ? "border border-transparent bg-primary-container text-on-primary-container" : "border border-outline-variant/75 bg-transparent text-on-surface-variant [@media(hover:hover)]:hover:bg-surface-container-high/60"),
          variant === "elevated" && (checked ? "bg-primary text-on-primary" : "toolz-glass-compact text-primary-ink"),
          className,
        )}
        {...props}
      >
        {children}
      </button>
    );
  },
);
ToolzExpressiveToggleButton.displayName = "ToolzExpressiveToggleButton";

/* ── Split Button ─────────────────────────────────────────────────────── */

export interface ExpressiveSplitMenuItem {
  label: string;
  icon?: string;
  trailingText?: string;
  dividerAbove?: boolean;
  onClick: () => void;
}

export interface ExpressiveSplitButtonProps {
  label: string;
  onClick: () => void;
  menuItems: ExpressiveSplitMenuItem[];
  leadingIcon?: string;
  variant?: "filled" | "tonal" | "outlined";
  disabled?: boolean;
  className?: string;
}

export function ExpressiveSplitButton({
  label,
  onClick,
  menuItems,
  leadingIcon,
  variant = "filled",
  disabled = false,
  className,
}: ExpressiveSplitButtonProps) {
  const [open, setOpen] = useState(false);
  const haptics = useToolzHaptics();

  const tone =
    variant === "filled"
      ? "bg-primary text-on-primary [@media(hover:hover)]:hover:brightness-[1.06]"
      : variant === "tonal"
        ? "bg-secondary-container text-on-secondary-container [@media(hover:hover)]:hover:brightness-[1.05]"
        : "border border-outline-variant/75 bg-transparent text-on-surface [@media(hover:hover)]:hover:bg-surface-container-high/60";

  return (
    <div className={cn("relative inline-flex items-stretch gap-0.5", className)}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          haptics.click();
          onClick();
        }}
        className={cn(
          "inline-flex min-h-[44px] items-center gap-2 rounded-l-full rounded-r-[6px] px-5 py-2.5 text-sm font-semibold transition-[transform,filter,border-radius] duration-150 active:scale-[0.97] disabled:opacity-45",
          TOOLZ_FOCUS_RING,
          tone,
        )}
      >
        {leadingIcon && <Symbol name={leadingIcon} size={18} />}
        <span>{label}</span>
      </button>
      <button
        type="button"
        disabled={disabled}
        aria-expanded={open}
        aria-label={open ? "Collapse menu" : "Expand menu"}
        onClick={() => {
          haptics.tick();
          setOpen((v) => !v);
        }}
        className={cn(
          "inline-grid min-h-[44px] w-11 place-items-center transition-[transform,filter,border-radius] duration-150 active:scale-[0.95] disabled:opacity-45",
          open ? "rounded-full" : "rounded-l-[6px] rounded-r-full",
          TOOLZ_FOCUS_RING,
          tone,
        )}
      >
        <Symbol
          name="keyboard_arrow_down"
          size={18}
          className={cn("transition-transform duration-200", open && "rotate-180")}
        />
      </button>

      {open && (
        <div
          role="menu"
          className="toolz-glass-elevated absolute right-0 top-[calc(100%+6px)] z-50 min-w-[180px] overflow-hidden rounded-[20px] p-1.5"
        >
          {menuItems.map((item) => (
            <div key={item.label}>
              {item.dividerAbove && <div className="my-1 h-px bg-outline-variant/40" />}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  haptics.click();
                  setOpen(false);
                  item.onClick();
                }}
                className={cn(
                  "flex min-h-[44px] w-full items-center gap-2.5 rounded-[12px] px-3 py-2 text-left text-sm font-medium text-on-surface hover:bg-surface-container-highest",
                  TOOLZ_FOCUS_RING,
                )}
              >
                {item.icon && <Symbol name={item.icon} size={18} className="text-on-surface-variant" />}
                <span className="flex-1 truncate">{item.label}</span>
                {item.trailingText && (
                  <span className="text-xs text-on-surface-variant">{item.trailingText}</span>
                )}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── FAB Family ───────────────────────────────────────────────────────── */

export interface ToolzFabProps extends ComponentPropsWithoutRef<"button"> {
  size?: "baseline" | "medium" | "large";
  floatingGlass?: boolean;
  icon: ReactNode;
}

export const ToolzExpressiveFab = forwardRef<HTMLButtonElement, ToolzFabProps>(
  ({ size = "baseline", floatingGlass = false, icon, className, type = "button", onClick, ...props }, ref) => {
    const haptics = useToolzHaptics();
    const dims =
      size === "large"
        ? "h-24 w-24 rounded-[28px]"
        : size === "medium"
          ? "h-20 w-20 rounded-[20px]"
          : "h-14 w-14 rounded-[16px]";
    return (
      <button
        ref={ref}
        type={type}
        onClick={(e) => {
          haptics.click();
          onClick?.(e);
        }}
        className={cn(
          "inline-grid shrink-0 place-items-center bg-primary-container text-on-primary-container shadow-[0_6px_18px_-6px_hsl(var(--md-shadow)/0.38)]",
          "transition-[transform,border-radius,filter] duration-200 active:scale-[0.93] active:rounded-[12px] [@media(hover:hover)]:hover:brightness-[1.05]",
          floatingGlass && "toolz-glass-floating",
          TOOLZ_FOCUS_RING,
          dims,
          className,
        )}
        {...props}
      >
        {icon}
      </button>
    );
  },
);
ToolzExpressiveFab.displayName = "ToolzExpressiveFab";

export interface ToolzExtendedFabProps extends ComponentPropsWithoutRef<"button"> {
  expanded?: boolean;
  icon: ReactNode;
  label: ReactNode;
  floatingGlass?: boolean;
  size?: "baseline" | "large";
}

export const ToolzExpressiveExtendedFab = forwardRef<HTMLButtonElement, ToolzExtendedFabProps>(
  (
    { expanded = true, icon, label, floatingGlass = false, size = "baseline", className, type = "button", onClick, ...props },
    ref,
  ) => {
    const haptics = useToolzHaptics();
    return (
      <button
        ref={ref}
        type={type}
        onClick={(e) => {
          haptics.click();
          onClick?.(e);
        }}
        className={cn(
          "inline-flex shrink-0 items-center justify-center gap-2.5 bg-primary-container font-semibold text-on-primary-container",
          "shadow-[0_6px_18px_-6px_hsl(var(--md-shadow)/0.35)] transition-[transform,border-radius,filter,padding] duration-200 active:scale-[0.95]",
          size === "large" ? "min-h-[72px] rounded-[24px] px-7 text-base" : "min-h-[56px] rounded-[18px] px-5 text-sm",
          !expanded && (size === "large" ? "w-[72px] px-0" : "w-14 px-0"),
          floatingGlass && "toolz-glass-floating",
          TOOLZ_FOCUS_RING,
          className,
        )}
        {...props}
      >
        <span className="shrink-0">{icon}</span>
        {expanded && <span className="whitespace-nowrap">{label}</span>}
      </button>
    );
  },
);
ToolzExpressiveExtendedFab.displayName = "ToolzExpressiveExtendedFab";
