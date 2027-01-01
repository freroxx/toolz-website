import { useState, type ReactNode } from "react";
import { m } from "framer-motion";
import { cn } from "@/lib/utils";
import { EXPRESSIVE_SHAPES, type ExpressiveShapeKey } from "./tokens";
import { useToolzReducedMotion } from "./motion";

/**
 * Port of toolz/ui/components/ExpressiveShapes.kt + MorphPolygonShape.kt.
 */
export const ToolzShapeRadius = EXPRESSIVE_SHAPES;

export interface ExpressiveShapeBoxProps {
  shape?: ExpressiveShapeKey;
  className?: string;
  children?: ReactNode;
}

export function ExpressiveShapeBox({
  shape = "squircle",
  className,
  children,
}: ExpressiveShapeBoxProps) {
  return (
    <div
      className={cn("overflow-hidden", className)}
      style={{ borderRadius: EXPRESSIVE_SHAPES[shape] }}
    >
      {children}
    </div>
  );
}

export interface ExpressiveMorphSurfaceProps {
  children: ReactNode;
  className?: string;
  restingRadius?: string;
  pressedRadius?: string;
  rotationDeg?: number;
  enabled?: boolean;
}

/**
 * Mirrors Modifier.expressiveMorphing(): subtle elastic scale and tilt on press.
 */
export function ExpressiveMorphSurface({
  children,
  className,
  restingRadius = "28px",
  pressedRadius = "18px",
  rotationDeg = 1.5,
  enabled = true,
}: ExpressiveMorphSurfaceProps) {
  const reduced = useToolzReducedMotion();
  const [pressed, setPressed] = useState(false);

  return (
    <m.div
      onPointerDown={() => enabled && setPressed(true)}
      onPointerUp={() => setPressed(false)}
      onPointerLeave={() => setPressed(false)}
      onPointerCancel={() => setPressed(false)}
      animate={
        reduced
          ? { borderRadius: restingRadius }
          : {
              scale: pressed && enabled ? 0.96 : 1,
              rotate: pressed && enabled ? rotationDeg : 0,
              borderRadius: pressed && enabled ? pressedRadius : restingRadius,
            }
      }
      transition={{ type: "spring", damping: 24, stiffness: 420 }}
      className={className}
    >
      {children}
    </m.div>
  );
}

export interface MorphPolygonProps {
  /** Normalized progress in [0, 1] morphing between circle and rounded diamond/squircle. */
  progress: number;
  size?: number;
  color?: string;
  className?: string;
  children?: ReactNode;
}

/**
 * Web counterpart of MorphPolygonShape.kt: interpolates cleanly between smooth
 * geometric silhouettes using normalized SVG border-radius / clip geometry.
 */
export function MorphPolygon({
  progress,
  size = 48,
  color = "hsl(var(--md-primary-container))",
  className,
  children,
}: MorphPolygonProps) {
  const clamped = Math.min(1, Math.max(0, progress));
  // Smooth interpolation from 50% (circle) to 22% (squircle) to organic lobe.
  const rA = 50 - clamped * 28;
  const rB = 50 - clamped * 12;
  return (
    <div
      className={cn("grid shrink-0 place-items-center transition-[border-radius] duration-200", className)}
      style={{
        width: size,
        height: size,
        backgroundColor: color,
        borderRadius: `${rA}% ${rB}% ${rA}% ${rB}% / ${rB}% ${rA}% ${rB}% ${rA}%`,
      }}
    >
      {children}
    </div>
  );
}
