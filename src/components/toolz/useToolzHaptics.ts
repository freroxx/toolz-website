/**
 * Port of toolz/ui/components/ExpressiveFeedback.kt.
 * Safe Web Vibration API wrapper: silent no-op when unsupported or opted out.
 */

export interface ToolzHaptics {
  click: () => void;
  tick: () => void;
  longClick: () => void;
  success: () => void;
  error: () => void;
}

function vibrate(pattern: number | number[]) {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // Ignore blocked vibration calls (e.g., before user gesture).
  }
}

export function useToolzHaptics(enabled = true): ToolzHaptics {
  if (!enabled) {
    const noop = () => {};
    return { click: noop, tick: noop, longClick: noop, success: noop, error: noop };
  }
  return {
    click: () => vibrate(10),
    tick: () => vibrate(5),
    longClick: () => vibrate(24),
    success: () => vibrate([10, 40, 14]),
    error: () => vibrate([24, 30, 24]),
  };
}
