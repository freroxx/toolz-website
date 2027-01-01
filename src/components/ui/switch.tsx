import * as React from "react";
import * as SwitchPrimitives from "@radix-ui/react-switch";

import { cn } from "@/lib/utils";
import { Symbol } from "@/components/ui/Symbol";

const Switch = React.forwardRef<
  React.ElementRef<typeof SwitchPrimitives.Root>,
  React.ComponentPropsWithoutRef<typeof SwitchPrimitives.Root>
>(({ className, ...props }, ref) => (
  <SwitchPrimitives.Root
    className={cn(
      "peer group relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full border p-1 transition-[background-color,border-color] duration-200 motion-reduce:transition-none",
      "data-[state=checked]:border-transparent data-[state=checked]:bg-primary data-[state=checked]:shadow-[inset_0_1px_0_rgb(255_255_255/0.2)]",
      "data-[state=unchecked]:border-outline/50 data-[state=unchecked]:bg-surface-container-highest",
      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--md-primary))] focus-visible:ring-offset-2 focus-visible:ring-offset-[hsl(var(--md-surface))] disabled:cursor-not-allowed disabled:opacity-45",
      className,
    )}
    {...props}
    ref={ref}
  >
    <SwitchPrimitives.Thumb
      className={cn(
        "pointer-events-none grid place-items-center rounded-full shadow-sm ring-0 transition-[transform,width,height,background-color] duration-200 ease-out motion-reduce:transition-none",
        "data-[state=checked]:h-6 data-[state=checked]:w-6 data-[state=checked]:translate-x-6 data-[state=checked]:bg-on-primary",
        "data-[state=unchecked]:h-[18px] data-[state=unchecked]:w-[18px] data-[state=unchecked]:translate-x-[3px] data-[state=unchecked]:bg-outline",
      )}
    >
      <Symbol
        name="check"
        size={14}
        className="text-primary opacity-0 transition-opacity duration-150 group-data-[state=checked]:opacity-100"
      />
    </SwitchPrimitives.Thumb>
  </SwitchPrimitives.Root>
));
Switch.displayName = SwitchPrimitives.Root.displayName;

export { Switch };
