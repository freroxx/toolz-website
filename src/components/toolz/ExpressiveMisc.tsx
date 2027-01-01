import { cn } from "@/lib/utils";
import { Symbol } from "@/components/ui/Symbol";

/**
 * Reusable ports of:
 * - ExpressiveColorRoleCard (ExpressiveCatalogComponents.kt)
 * - CircleSelect (cleaner/CleanerCircleSelect.kt)
 * - CleanerStorageArc (cleaner/CleanerStorageArc.kt)
 * - PrecisionTimerText (PrecisionTimerText.kt)
 */

/** Live preview of active skin's Primary / Secondary / Tertiary container roles. */
export function ExpressiveColorRoleCard({ className }: { className?: string }) {
  const roles = [
    {
      label: "Primary",
      bg: "hsl(var(--md-primary-container))",
      fg: "hsl(var(--md-on-primary-container))",
      swatch: "hsl(var(--md-primary))",
    },
    {
      label: "Secondary",
      bg: "hsl(var(--md-secondary-container))",
      fg: "hsl(var(--md-on-secondary-container))",
      swatch: "hsl(var(--md-secondary))",
    },
    {
      label: "Tertiary",
      bg: "hsl(var(--md-tertiary-container))",
      fg: "hsl(var(--md-on-tertiary-container))",
      swatch: "hsl(var(--md-tertiary))",
    },
  ] as const;

  return (
    <div className={cn("grid grid-cols-3 gap-2", className)} aria-label="Active skin color roles">
      {roles.map((role) => (
        <div
          key={role.label}
          className="flex items-center gap-2 rounded-[14px] px-3 py-2.5"
          style={{ backgroundColor: role.bg, color: role.fg }}
        >
          <span
            aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0 rounded-[5px]"
            style={{ backgroundColor: role.swatch }}
          />
          <span className="truncate text-xs font-semibold">{role.label}</span>
        </div>
      ))}
    </div>
  );
}

/** Port of cleaner/CleanerCircleSelect.kt: crisp circular selection indicator. */
export function ExpressiveCircleSelect({
  selected,
  size = 24,
  className,
}: {
  selected: boolean;
  size?: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid shrink-0 place-items-center rounded-full border-2 transition-[background-color,border-color,transform] duration-150",
        selected
          ? "scale-100 border-primary bg-primary text-on-primary"
          : "scale-95 border-outline bg-transparent text-transparent",
        className,
      )}
      style={{ width: size, height: size }}
    >
      {selected && <Symbol name="check" size={Math.round(size * 0.62)} filled />}
    </span>
  );
}

/** Port of cleaner/CleanerStorageArc.kt: reusable semi-circular arc gauge. */
export function ExpressiveArcGauge({
  ratio,
  label,
  valueText,
  size = 112,
  strokeWidth = 10,
  className,
}: {
  /** Value in 0..1 */
  ratio: number;
  label: string;
  valueText: string;
  size?: number;
  strokeWidth?: number;
  className?: string;
}) {
  const clamped = Math.min(1, Math.max(0, ratio));
  const r = (size - strokeWidth) / 2;
  const halfCirc = Math.PI * r;
  const offset = halfCirc * (1 - clamped);

  return (
    <div className={cn("inline-flex flex-col items-center", className)}>
      <svg
        width={size}
        height={size / 2 + strokeWidth}
        viewBox={`0 0 ${size} ${size / 2 + strokeWidth}`}
        aria-label={`${label}: ${valueText}`}
        role="img"
      >
        <path
          d={`M ${strokeWidth / 2} ${size / 2} A ${r} ${r} 0 0 1 ${size - strokeWidth / 2} ${size / 2}`}
          fill="none"
          stroke="hsl(var(--md-surface-container-highest))"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
        />
        <path
          d={`M ${strokeWidth / 2} ${size / 2} A ${r} ${r} 0 0 1 ${size - strokeWidth / 2} ${size / 2}`}
          fill="none"
          stroke="hsl(var(--md-primary))"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={halfCirc}
          strokeDashoffset={offset}
          className="transition-[stroke-dashoffset] duration-300 ease-out"
        />
      </svg>
      <span className="-mt-7 text-xl font-extrabold tabular-nums text-on-surface">
        {valueText}
      </span>
      <span className="mt-1 text-xs font-medium text-on-surface-variant">{label}</span>
    </div>
  );
}

/** Port of PrecisionTimerText.kt: tabular-nums whole/fraction split readout. */
export function PrecisionTimerText({
  whole,
  fraction,
  className,
}: {
  whole: string;
  fraction?: string;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex items-baseline font-bold tabular-nums tracking-tight", className)}>
      <span>{whole}</span>
      {fraction && <span className="text-[0.62em] opacity-65">{fraction}</span>}
    </span>
  );
}
