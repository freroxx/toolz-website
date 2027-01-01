import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-semibold ring-offset-background transition-[background-color,color,border-color,border-radius,transform,filter] duration-200 ease-out shape-morph-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--md-primary))] focus-visible:ring-offset-2 focus-visible:ring-offset-[hsl(var(--md-surface))] disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 active:scale-[0.96] active:rounded-[12px] motion-reduce:transition-none motion-reduce:active:scale-100",
  {
    variants: {
      variant: {
        default: "bg-primary text-on-primary [@media(hover:hover)]:hover:brightness-[1.06] active:brightness-95",
        destructive: "bg-[hsl(var(--md-error))] text-on-error [@media(hover:hover)]:hover:brightness-[1.06]",
        outline: "border border-outline-variant/75 bg-transparent text-on-surface [@media(hover:hover)]:hover:bg-surface-container-high/70",
        secondary: "bg-secondary-container text-on-secondary-container [@media(hover:hover)]:hover:brightness-[1.05]",
        ghost: "bg-transparent text-on-surface-variant [@media(hover:hover)]:hover:bg-surface-container-high/70 [@media(hover:hover)]:hover:text-on-surface",
        link: "text-primary-ink underline-offset-4 hover:underline",
      },
      size: {
        default: "min-h-[44px] px-5 py-2.5",
        sm: "min-h-[40px] px-4 py-2 text-xs",
        lg: "min-h-[50px] px-7 py-3 text-sm",
        xl: "min-h-[56px] px-8 py-3.5 text-base font-bold",
        icon: "h-11 w-11 p-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
