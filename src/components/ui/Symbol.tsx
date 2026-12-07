import { cn } from "@/lib/utils";

export interface SymbolProps {
  name: string;
  className?: string;
  filled?: boolean;
  size?: number;
}

/**
 * Material Symbols Rounded glyph matching the Android app's icon language.
 * Always decorative by default (`aria-hidden="true"`).
 */
export function Symbol({ name, className, filled = false, size }: SymbolProps) {
  return (
    <span
      aria-hidden="true"
      className={cn("material-symbols-rounded select-none inline-flex items-center justify-center leading-none", className)}
      style={{
        fontSize: size ? `${size}px` : undefined,
        fontVariationSettings: filled
          ? "'FILL' 1, 'wght' 500, 'GRAD' 0, 'opsz' 24"
          : "'FILL' 0, 'wght' 400, 'GRAD' 0, 'opsz' 24",
      }}
    >
      {name}
    </span>
  );
}

export default Symbol;
