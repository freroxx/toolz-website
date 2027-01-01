import { useId } from "react";
import { useSkin } from "@/components/theme/skin-context";
import type { SiteSkin } from "@/lib/skins";
import { cn } from "@/lib/utils";

/**
 * Exact Toolz mark geometry + 9-stop sRGB gradient profile ported from:
 * - toolz/ui/components/ToolzMark.kt
 * - toolz/ui/components/ToolzMarkGeometry.kt
 * - toolz/ui/components/ToolzMarkPalette.kt
 * - toolz/ui/components/CurrentToolzMark.kt
 */

const OCTAGON_OUTER =
  "M1015.52,499.73A105.23,105.23,0,0,1,1015.52,580.27L904.72,847.77A105.23,105.23,0,0,1,847.77,904.72L580.27,1015.52A105.23,105.23,0,0,1,499.73,1015.52L232.23,904.72A105.23,105.23,0,0,1,175.28,847.77L64.48,580.27A105.23,105.23,0,0,1,64.48,499.73L175.28,232.23A105.23,105.23,0,0,1,232.23,175.28L499.73,64.48A105.23,105.23,0,0,1,580.27,64.48L847.77,175.28A105.23,105.23,0,0,1,904.72,232.23Z";

const OCTAGON_INNER =
  "M982.04,510.49A77.12,77.12,0,0,1,982.04,569.51L873.44,831.7A77.12,77.12,0,0,1,831.7,873.44L569.51,982.04A77.12,77.12,0,0,1,510.49,982.04L248.3,873.44A77.12,77.12,0,0,1,206.56,831.7L97.96,569.51A77.12,77.12,0,0,1,97.96,510.49L206.56,248.3A77.12,77.12,0,0,1,248.3,206.56L510.49,97.96A77.12,77.12,0,0,1,569.51,97.96L831.7,206.56A77.12,77.12,0,0,1,873.44,248.3Z";

const DISC = "M212,540A328,328,0,1,1,868,540A328,328,0,1,1,212,540Z";

const CARVE =
  "M299.73,336.49L405.93,573.29A131.7,131.7,0,0,0,646.27,465.51L540.07,228.71A131.7,131.7,0,0,0,299.73,336.49Z";

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const n = parseInt(full.slice(0, 6), 16);
  if (!Number.isFinite(n)) return [133, 52, 206];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixSrgbHex(start: string, end: string, t: number): string {
  const [r1, g1, b1] = parseHexRgb(start);
  const [r2, g2, b2] = parseHexRgb(end);
  const r = Math.round(r1 + (r2 - r1) * t);
  const g = Math.round(g1 + (g2 - g1) * t);
  const b = Math.round(b1 + (b2 - b1) * t);
  return `rgb(${r} ${g} ${b})`;
}

/** Matches MarkGradient in ToolzMarkPalette.kt (HOLD=0.093, DONE=0.974, POWER=1.42, STEPS=8). */
function buildMarkStops(start: string, end: string) {
  const hold = 0.093;
  const done = 0.974;
  const power = 1.42;
  const steps = 8;
  const stops: Array<{ offset: string; color: string }> = [{ offset: "0%", color: start }];
  for (let k = 0; k <= steps; k++) {
    const u = k / steps;
    const pos = hold + (done - hold) * u;
    stops.push({ offset: `${(pos * 100).toFixed(2)}%`, color: mixSrgbHex(start, end, Math.pow(u, power)) });
  }
  stops.push({ offset: "100%", color: end });
  return stops;
}

export interface ToolzMarkProps {
  skin: SiteSkin;
  size?: number;
  className?: string;
  title?: string;
  showBackground?: boolean;
}

export function ToolzMark({
  skin,
  size = 28,
  className,
  title,
  showBackground = true,
}: ToolzMarkProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const gradientId = `toolz-mark-grad-${uid}`;
  const maskId = `toolz-mark-mask-${uid}`;
  const { rim, bodyStart, bodyEnd, disc } = skin.icon;
  const useGradient = skin.iconGradient && Boolean(bodyEnd) && bodyEnd !== bodyStart;
  const fill = useGradient ? `url(#${gradientId})` : bodyStart;
  const round = skin.shape === "CIRCLE";

  if (!showBackground) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 1080 1080"
        className={cn("block shrink-0", className)}
        role={title ? "img" : undefined}
        aria-label={title}
        aria-hidden={title ? undefined : true}
        focusable="false"
      >
        <defs>
          <mask id={maskId}>
            <rect width="1080" height="1080" fill="black" />
            <path d={DISC} fill="white" />
            <path d={CARVE} fill="black" />
          </mask>
        </defs>
        <rect width="1080" height="1080" fill={disc} mask={`url(#${maskId})`} />
      </svg>
    );
  }

  const stops = useGradient && bodyEnd ? buildMarkStops(bodyStart, bodyEnd) : [];

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 1080 1080"
      className={cn("block shrink-0", className)}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      {useGradient && (
        <defs>
          <linearGradient id={gradientId} x1="27%" y1="16%" x2="73%" y2="84%">
            {stops.map((stop) => (
              <stop key={stop.offset} offset={stop.offset} stopColor={stop.color} />
            ))}
          </linearGradient>
        </defs>
      )}
      {round ? (
        <>
          <circle cx="540" cy="540" r="520" fill={rim} />
          <circle cx="540" cy="540" r="490" fill={fill} />
          <circle cx="540" cy="540" r="490" fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="2.8" />
        </>
      ) : (
        <>
          <path d={OCTAGON_OUTER} fill={rim} />
          <path d={OCTAGON_INNER} fill={fill} />
          <path d={OCTAGON_INNER} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="2.8" />
        </>
      )}
      <path d={DISC} fill={disc} />
      <path d={DISC} fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="2" />
      <path d={CARVE} fill={bodyStart} />
    </svg>
  );
}

/** Port of CurrentToolzMark.kt: automatically follows active site skin. */
export function CurrentToolzMark({
  size = 28,
  className,
  title,
  showBackground = true,
}: Omit<ToolzMarkProps, "skin">) {
  const { activeSkin } = useSkin();
  return (
    <ToolzMark
      skin={activeSkin}
      size={size}
      className={className}
      title={title}
      showBackground={showBackground}
    />
  );
}

export default ToolzMark;
