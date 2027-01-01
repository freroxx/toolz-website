import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Symbol } from "@/components/ui/Symbol";
import { ExpressiveCard } from "./ExpressiveCard";
import { ExpressiveSwitch } from "./ExpressiveInputs";
import { TOOLZ_FOCUS_RING } from "./tokens";
import { useToolzHaptics } from "./useToolzHaptics";

/**
 * Port of toolz/ui/components/ExpressiveUnifiedComponents.kt:
 * - ExpressiveSectionHeader
 * - ExpressiveSettingsRow
 * - ExpressiveSettingSwitchRow
 * - ExpressiveMetricTile
 * - ExpressiveInfoBanner
 * (ExpressiveAlertDialog lives in ExpressiveOverlays.tsx alongside state surfaces.)
 */

export interface ExpressiveSectionHeaderProps {
  title: string;
  subtitle?: string;
  leadingIcon?: string;
  trailing?: ReactNode;
  accent?: boolean;
  as?: "h2" | "h3" | "div";
  id?: string;
  className?: string;
}

export function ExpressiveSectionHeader({
  title,
  subtitle,
  leadingIcon,
  trailing,
  accent = false,
  as: Tag = "h2",
  id,
  className,
}: ExpressiveSectionHeaderProps) {
  return (
    <div className={cn("flex items-center justify-between gap-4 px-1 py-1.5", className)}>
      <div className="flex min-w-0 items-center gap-2.5">
        {leadingIcon && (
          <Symbol
            name={leadingIcon}
            size={20}
            filled={accent}
            className={accent ? "shrink-0 text-primary-ink" : "shrink-0 text-on-surface-variant"}
          />
        )}
        <div className="min-w-0">
          <Tag
            id={id}
            className={cn(
              "m3-title-small m3-title-small-emphasized truncate",
              accent ? "text-primary-ink" : "text-on-surface",
            )}
          >
            {title}
          </Tag>
          {subtitle && (
            <p className="m3-body-small mt-0.5 text-on-surface-variant">{subtitle}</p>
          )}
        </div>
      </div>
      {trailing && <div className="flex shrink-0 items-center gap-1.5">{trailing}</div>}
    </div>
  );
}

export interface ExpressiveSettingsRowProps {
  title: string;
  subtitle?: string;
  icon?: string;
  iconColor?: string;
  iconBg?: string;
  trailing?: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
}

export function ExpressiveSettingsRow({
  title,
  subtitle,
  icon,
  iconColor,
  iconBg,
  trailing,
  onClick,
  disabled = false,
  className,
}: ExpressiveSettingsRowProps) {
  const haptics = useToolzHaptics();
  const content = (
    <>
      {icon && (
        <span
          aria-hidden="true"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px]"
          style={{
            backgroundColor: iconBg ?? "hsl(var(--md-primary) / 0.14)",
            color: iconColor ?? "hsl(var(--md-primary-ink))",
          }}
        >
          <Symbol name={icon} size={20} />
        </span>
      )}
      <span className="min-w-0 flex-1 text-left">
        <span className="block text-[15px] font-medium leading-snug text-on-surface">
          {title}
        </span>
        {subtitle && (
          <span className="mt-0.5 block text-sm leading-relaxed text-on-surface-variant">
            {subtitle}
          </span>
        )}
      </span>
      {trailing && <span className="shrink-0">{trailing}</span>}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          haptics.click();
          onClick();
        }}
        className={cn(
          "flex min-h-[56px] w-full items-center gap-3.5 rounded-[16px] px-4 py-3.5 transition-[background-color,transform] duration-150 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45 [@media(hover:hover)]:hover:bg-surface-container-high/70",
          TOOLZ_FOCUS_RING,
          className,
        )}
      >
        {content}
      </button>
    );
  }

  return (
    <div className={cn("flex items-center gap-3.5 px-4 py-3.5", className)}>
      {content}
    </div>
  );
}

export interface ExpressiveSettingSwitchRowProps {
  title: string;
  subtitle?: string;
  icon?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
}

export function ExpressiveSettingSwitchRow({
  title,
  subtitle,
  icon,
  checked,
  onCheckedChange,
  disabled = false,
  className,
}: ExpressiveSettingSwitchRowProps) {
  return (
    <ExpressiveSettingsRow
      title={title}
      subtitle={subtitle}
      icon={icon}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={className}
      trailing={
        <span onClick={(e) => e.stopPropagation()}>
          <ExpressiveSwitch
            checked={checked}
            onCheckedChange={onCheckedChange}
            disabled={disabled}
            ariaLabel={title}
          />
        </span>
      }
    />
  );
}

export interface ExpressiveMetricTileProps {
  label: string;
  value: ReactNode;
  icon?: string;
  accentClassName?: string;
  className?: string;
}

export function ExpressiveMetricTile({
  label,
  value,
  icon,
  accentClassName,
  className,
}: ExpressiveMetricTileProps) {
  return (
    <ExpressiveCard
      compactGlass
      shape="medium"
      className={cn("px-4 py-3.5", className)}
    >
      <div className="flex items-center gap-1.5 text-on-surface-variant">
        {icon && (
          <Symbol
            name={icon}
            size={16}
            className={accentClassName ?? "text-primary-ink"}
          />
        )}
        <span className="m3-label-medium truncate">{label}</span>
      </div>
      <div className="m3-headline-small m3-headline-small-emphasized mt-1.5 tabular-nums text-on-surface">
        {value}
      </div>
    </ExpressiveCard>
  );
}

export type InfoBannerTone = "info" | "secondary" | "tertiary" | "error";

export interface ExpressiveInfoBannerProps {
  title?: string;
  message: ReactNode;
  icon?: string;
  tone?: InfoBannerTone;
  action?: ReactNode;
  role?: "status" | "alert";
  className?: string;
}

const BANNER_TONE_CLASSES: Record<InfoBannerTone, string> = {
  info: "bg-surface-container-high text-on-surface border-outline-variant/45",
  secondary: "bg-secondary-container text-on-secondary-container border-transparent",
  tertiary: "bg-tertiary-container/70 text-on-tertiary-container border-transparent",
  error: "bg-error-container text-on-error-container border-transparent",
};

export function ExpressiveInfoBanner({
  title,
  message,
  icon,
  tone = "secondary",
  action,
  role,
  className,
}: ExpressiveInfoBannerProps) {
  return (
    <div
      role={role ?? (tone === "error" ? "alert" : undefined)}
      className={cn(
        "flex flex-wrap items-center gap-3 rounded-[20px] border px-4 py-3.5 sm:flex-nowrap",
        BANNER_TONE_CLASSES[tone],
        className,
      )}
    >
      {icon && (
        <Symbol name={icon} size={22} filled className="shrink-0" />
      )}
      <div className="min-w-0 flex-1">
        {title && <p className="text-sm font-semibold leading-snug">{title}</p>}
        <div className={cn("text-sm leading-relaxed", title && "mt-0.5 opacity-90")}>
          {message}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
