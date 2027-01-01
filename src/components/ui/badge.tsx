import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold leading-tight transition-colors focus:outline-none focus:ring-2 focus:ring-[hsl(var(--md-primary))] focus:ring-offset-2",
  {
    variants: {
      variant: {
        default: "border-transparent bg-primary-container text-on-primary-container",
        secondary: "border-transparent bg-secondary-container text-on-secondary-container",
        destructive: "border-transparent bg-error-container text-on-error-container",
        outline: "border-outline-variant/65 bg-surface-container-high text-on-surface-variant",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
