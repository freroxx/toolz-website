import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Symbol } from "@/components/ui/Symbol";
import { TOOLZ_FOCUS_RING } from "./tokens";
import { useToolzHaptics } from "./useToolzHaptics";

/**
 * Port of ExpressiveMediaControls & ExpressiveRadialActionMenu (ExpressiveExtras.kt).
 */

export interface ExpressiveMediaControlsProps {
  playing: boolean;
  onPlayingChange: (playing: boolean) => void;
  onLeadingAction: () => void;
  onTrailingAction: () => void;
  leadingIcon?: string;
  trailingIcon?: string;
  className?: string;
}

export function ExpressiveMediaControls({
  playing,
  onPlayingChange,
  onLeadingAction,
  onTrailingAction,
  leadingIcon = "replay_10",
  trailingIcon = "forward_10",
  className,
}: ExpressiveMediaControlsProps) {
  const haptics = useToolzHaptics();
  return (
    <div className={cn("inline-flex items-center gap-3", className)}>
      <button
        type="button"
        aria-label="Replay 10 seconds"
        onClick={() => {
          haptics.click();
          onLeadingAction();
        }}
        className={cn(
          "toolz-glass-compact grid h-[64px] w-[52px] place-items-center rounded-full text-on-surface transition-transform active:scale-95",
          TOOLZ_FOCUS_RING,
        )}
      >
        <Symbol name={leadingIcon} size={26} />
      </button>
      <button
        type="button"
        aria-label={playing ? "Pause" : "Play"}
        onClick={() => {
          haptics.tick();
          onPlayingChange(!playing);
        }}
        className={cn(
          "grid h-[64px] w-[96px] place-items-center transition-[background-color,color,border-radius,transform] duration-200 active:scale-95",
          playing
            ? "rounded-[20px] bg-primary text-on-primary"
            : "rounded-full bg-primary-container text-on-primary-container",
          TOOLZ_FOCUS_RING,
        )}
      >
        <Symbol name={playing ? "pause" : "play_arrow"} size={34} filled />
      </button>
      <button
        type="button"
        aria-label="Forward 10 seconds"
        onClick={() => {
          haptics.click();
          onTrailingAction();
        }}
        className={cn(
          "toolz-glass-compact grid h-[64px] w-[52px] place-items-center rounded-full text-on-surface transition-transform active:scale-95",
          TOOLZ_FOCUS_RING,
        )}
      >
        <Symbol name={trailingIcon} size={26} />
      </button>
    </div>
  );
}

export interface RadialMenuItem {
  label: string;
  icon: string;
  onClick: () => void;
}

export function ExpressiveRadialActionMenu({
  trigger,
  items,
  className,
}: {
  trigger: ReactNode;
  items: readonly RadialMenuItem[];
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className={cn("relative inline-flex", className)}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn("rounded-full", TOOLZ_FOCUS_RING)}
      >
        {trigger}
      </button>
      {open && (
        <div
          role="menu"
          className="toolz-glass-elevated absolute right-0 top-[calc(100%+8px)] z-50 min-w-[180px] rounded-[20px] p-1.5"
        >
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                item.onClick();
              }}
              className="flex min-h-[44px] w-full items-center gap-2.5 rounded-[12px] px-3 text-left text-sm font-medium text-on-surface hover:bg-surface-container-highest"
            >
              <Symbol name={item.icon} size={18} className="text-on-surface-variant" />
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
