import { useRef } from "react";
import { ABI_HINT, formatApkSize, type Abi, type ApkAsset } from "@/lib/release";
import {
  ExpressiveCardButton,
  ExpressiveCircleSelect,
  MorphingStatusPill,
} from "@/components/toolz";
import { FOCUS_RING } from "./styles";

interface AbiSelectorProps {
  apks: ApkAsset[];
  detectedAbi: string;
  selectedAbi: Abi;
  onSelect: (abi: Abi) => void;
  headingId: string;
}

export function AbiSelector({
  apks,
  detectedAbi,
  selectedAbi,
  onSelect,
  headingId,
}: AbiSelectorProps) {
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

  return (
    <div
      role="radiogroup"
      aria-labelledby={headingId}
      className="grid gap-2.5 sm:grid-cols-2"
    >
      {apks.map((asset, index) => {
        const selected = asset.abi === selectedAbi;
        const recommended = asset.abi === detectedAbi;
        const size = formatApkSize(asset.sizeBytes);
        const hint = ABI_HINT[asset.abi];
        const sub = [size, hint].filter(Boolean).join(" · ");

        return (
          <ExpressiveCardButton
            key={asset.abi}
            ref={(el) => {
              optionRefs.current[index] = el;
            }}
            role="radio"
            aria-checked={selected}
            aria-label={`${asset.abi}${recommended ? ", recommended" : ""}${sub ? `, ${sub}` : ""}`}
            tabIndex={selected ? 0 : -1}
            selected={selected}
            compactGlass
            shape="large"
            onClick={() => onSelect(asset.abi)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={`flex min-h-[68px] w-full items-center gap-3.5 px-4 py-3.5 ${FOCUS_RING}`}
          >
            <ExpressiveCircleSelect selected={selected} size={22} />
            <span className="min-w-0 flex-1">
              <span
                className={`m3-title-medium m3-title-medium-emphasized flex flex-wrap items-center gap-2 ${
                  selected ? "text-on-primary-container" : "text-on-surface"
                }`}
              >
                <span>{asset.abi}</span>
                {recommended && (
                  <MorphingStatusPill
                    text="Recommended"
                    tone="primary"
                    filled
                    className="px-2 py-0.5 text-[11px]"
                  />
                )}
              </span>
              {sub && (
                <span
                  className={`m3-body-small mt-0.5 block tabular-nums ${
                    selected
                      ? "text-on-primary-container opacity-85"
                      : "text-on-surface-variant"
                  }`}
                >
                  {sub}
                </span>
              )}
            </span>
          </ExpressiveCardButton>
        );
      })}
    </div>
  );
}

export default AbiSelector;
