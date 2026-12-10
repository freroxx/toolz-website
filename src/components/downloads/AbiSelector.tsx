import { useRef } from "react";
import { m, useReducedMotion } from "framer-motion";
import { ABI_HINT, formatApkSize, type Abi, type ApkAsset } from "@/lib/release";
import { Symbol } from "@/components/ui/Symbol";
import { DASH_MOTION, PRESS_SPRING } from "@/lib/motion";
import { FOCUS_RING } from "./styles";

interface AbiSelectorProps {
  apks: ApkAsset[];
  /** ABI detected for this device; "Recommended" is shown only for this ABI. */
  detectedAbi: string;
  selectedAbi: Abi;
  onSelect: (abi: Abi) => void;
  headingId: string;
}

/** Generic, well-established guidance per ABI — rendered only for ABIs that
 * actually ship in the selected release. */
const ABI_GUIDANCE: Partial<Record<Abi, string>> = {
  "arm64-v8a": "arm64-v8a fits most Android phones today.",
  "armeabi-v7a": "Choose armeabi-v7a only for an older 32-bit device.",
  x86_64: "Choose x86_64 only for a 64-bit emulator.",
  x86: "Choose x86 only for a 32-bit emulator.",
};

export function AbiSelector({
  apks,
  detectedAbi,
  selectedAbi,
  onSelect,
  headingId,
}: AbiSelectorProps) {
  const reduceMotion = useReducedMotion();
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const focusOption = (index: number) => {
    const count = apks.length;
    const next = ((index % count) + count) % count;
    onSelect(apks[next].abi);
    optionRefs.current[next]?.focus();
  };

  const onKeyDown = (event: React.KeyboardEvent, index: number) => {
    switch (event.key) {
      case "ArrowDown":
      case "ArrowRight":
        event.preventDefault();
        focusOption(index + 1);
        break;
      case "ArrowUp":
      case "ArrowLeft":
        event.preventDefault();
        focusOption(index - 1);
        break;
      case "Home":
        event.preventDefault();
        focusOption(0);
        break;
      case "End":
        event.preventDefault();
        focusOption(apks.length - 1);
        break;
      default:
        break;
    }
  };

  const recommendedPresent = apks.some((apk) => apk.abi === detectedAbi);
  const guidance = apks
    .map((apk) => ABI_GUIDANCE[apk.abi])
    .filter(Boolean)
    .join(" ");

  return (
    <div>
      <div
        role="radiogroup"
        aria-labelledby={headingId}
        className="grid gap-2.5 sm:grid-cols-2"
      >
        {apks.map((asset, index) => {
          const selected = asset.abi === selectedAbi;
          const recommended = asset.abi === detectedAbi;
          const meta = [
            formatApkSize(asset.sizeBytes),
            ABI_HINT[asset.abi],
            asset.downloadCount > 0
              ? `${asset.downloadCount.toLocaleString()} downloads`
              : "",
          ]
            .filter(Boolean)
            .join(" · ");

          return (
            <m.button
              key={asset.abi}
              ref={(el) => {
                optionRefs.current[index] = el;
              }}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={`${asset.abi}${recommended ? ", recommended for this device" : ""}${meta ? `, ${meta}` : ""}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => onSelect(asset.abi)}
              onKeyDown={(event) => onKeyDown(event, index)}
              whileTap={reduceMotion ? undefined : { scale: 0.98 }}
              transition={PRESS_SPRING}
              className={`shape-morph-fast flex min-h-[64px] w-full items-center gap-3 rounded-[20px] px-4 py-3 text-left active:rounded-[12px] ${FOCUS_RING} ${
                selected
                  ? "bg-primary-container"
                  : "bg-surface-container [@media(hover:hover)]:hover:bg-surface-container-high"
              }`}
            >
              <span
                aria-hidden="true"
                className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 transition-colors duration-150 motion-reduce:transition-none ${
                  selected ? "border-primary" : "border-outline"
                }`}
              >
                <m.span
                  initial={false}
                  animate={{ scale: selected ? 1 : 0 }}
                  transition={
                    reduceMotion ? { duration: 0 } : DASH_MOTION.fast
                  }
                  className="h-2.5 w-2.5 rounded-full bg-primary"
                />
              </span>
              <span className="min-w-0 flex-1">
                <span
                  className={`flex flex-wrap items-center gap-2 text-sm font-semibold ${
                    selected ? "text-on-primary-container" : "text-on-surface"
                  }`}
                >
                  <span className="break-all">{asset.abi}</span>
                  {recommended && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[11px] font-semibold leading-none text-on-primary">
                      <Symbol name="check" size={12} />
                      Recommended
                    </span>
                  )}
                </span>
                {meta && (
                  <span
                    className={`mt-1 block text-xs tabular-nums ${
                      selected
                        ? "text-on-primary-container/70"
                        : "text-on-surface-variant"
                    }`}
                  >
                    {meta}
                  </span>
                )}
              </span>
            </m.button>
          );
        })}
      </div>

      {(guidance || recommendedPresent) && (
        <p className="mt-4 text-sm leading-relaxed text-on-surface-variant">
          {recommendedPresent && (
            <>
              This device was detected as{" "}
              <strong className="font-semibold text-on-surface">{detectedAbi}</strong>
              {selectedAbi === detectedAbi ? ", and that build is selected." : "."}
            </>
          )}{" "}
          {guidance}
        </p>
      )}
    </div>
  );
}

export default AbiSelector;
