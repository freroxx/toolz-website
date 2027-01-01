import * as React from "react";

import { cn } from "@/lib/utils";

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          "toolz-glass-compact flex min-h-[44px] w-full rounded-[16px] px-4 py-2.5 text-base text-on-surface placeholder:text-on-surface-variant/75 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-on-surface focus-visible:border-primary/65 focus-visible:bg-surface-container-highest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--md-primary)/0.45)] disabled:cursor-not-allowed disabled:opacity-45 md:text-sm",
          className,
        )}
        ref={ref}
        {...props}
      />
    );
  },
);
Input.displayName = "Input";

export { Input };
