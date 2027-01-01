import { useRef } from "react";
import { ABI_HINT, formatApkSize, type Abi, type ApkAsset } from "@/lib/release";
import { Symbol } from "@/components/ui/Symbol";
import { ExpressiveCardButton, ExpressiveCircleSelect } from "@/components/toolz";
import { FOCUS_RING } from "./styles";

interface AbiSelectorProps {
  apks: ApkAsset[];
  /** ABI detected for this device; "Recommended" is shown only for this ABI. */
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
      className="grid gap-3 sm:grid-cols-2 sm:gap-3.5"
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
          <ExpressiveCardButton
            key={asset.abi}
            ref={(el) => {
              optionRefs.current[index] = el;
            }}
            role="radio"
            aria-checked={selected}
            aria-label={`${asset.abi}${recommended ? ", recommended for this device" : ""}${meta ? `, ${meta}` : ""}`}
            tabIndex={selected ? 0 : -1}
            selected={selected}
            compactGlass
            shape="medium"
            onClick={() => onSelect(asset.abi)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={`flex min-h-[80px] w-full items-center gap-4 px-5 py-4 sm:px-6 sm:py-5 ${FOCUS_RING}`}
          >
            <ExpressiveCircleSelect selected={selected} size={24} />
            <span className="min-w-0 flex-1">
              <span
                className={`m3-title-large m3-title-large-emphasized flex flex-wrap items-center gap-x-2.5 gap-y-1.5 ${
                  selected ? "text-on-primary-container" : "text-on-surface"
                }`}
              >
                <span className="break-all">{asset.abi}</span>
                {recommended && (
                  <span className="m3-label-medium m3-label-medium-emphasized inline-flex shrink-0 items-center gap-1 rounded-full bg-primary px-2.5 py-1 leading-none text-on-primary">
                    <Symbol name="check" size={12} />
                    Recommended
                  </span>
                )}
              </span>
              {meta && (
                <span
                  className={`m3-body-small mt-1.5 block tabular-nums ${
                    selected
                      ? "text-on-primary-container"
                      : "text-on-surface-variant"
                  }`}
                >
                  {meta}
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
