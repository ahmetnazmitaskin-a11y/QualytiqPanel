"use client";

import { type CSSProperties, type KeyboardEvent, type ReactNode, useRef } from "react";
import { cn } from "@/lib/utils";
import styles from "./shared-primitives.module.css";

export type SegmentedControlOption<Value extends string> = {
  value: Value;
  /** Metin ya da biçimli içerik (ör. vurgulu "2 ay hediye"). */
  label: ReactNode;
  disabled?: boolean;
};

export type SegmentedControlProps<Value extends string> = {
  value: Value;
  options: readonly SegmentedControlOption<Value>[];
  onValueChange: (value: Value) => void;
  ariaLabel: string;
  className?: string;
  disabled?: boolean;
};

type SegmentedStyle = CSSProperties & {
  "--segment-count": number;
  "--segment-index": number;
};

export function SegmentedControl<Value extends string>({
  value,
  options,
  onValueChange,
  ariaLabel,
  className,
  disabled = false,
}: SegmentedControlProps<Value>) {
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  if (options.length === 0) return null;

  const activeIndex = Math.max(0, options.findIndex((option) => option.value === value));
  const style: SegmentedStyle = {
    "--segment-count": options.length,
    "--segment-index": activeIndex,
  };

  const moveFocus = (event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    const direction = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    const boundaryIndex = event.key === "Home" ? 0 : event.key === "End" ? options.length - 1 : null;
    if (direction === 0 && boundaryIndex === null) return;

    event.preventDefault();
    let nextIndex = boundaryIndex ?? currentIndex;
    for (let step = 0; step < options.length; step += 1) {
      nextIndex = boundaryIndex ?? (nextIndex + direction + options.length) % options.length;
      if (!options[nextIndex]?.disabled) break;
    }

    const option = options[nextIndex];
    if (!option || option.disabled) return;
    buttonRefs.current[nextIndex]?.focus();
    onValueChange(option.value);
  };

  return (
    <div
      role="tablist"
      data-slot="segmented-control"
      aria-label={ariaLabel}
      className={cn(styles.segmentedRoot, className)}
      style={style}
    >
      <span className={styles.segmentIndicator} aria-hidden="true" />
      {options.map((option, index) => {
        const active = option.value === value;
        return (
          <button
            ref={(node) => { buttonRefs.current[index] = node; }}
            key={option.value}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            disabled={disabled || option.disabled}
            className={cn(styles.segmentButton, active && styles.segmentButtonActive)}
            onClick={() => onValueChange(option.value)}
            onKeyDown={(event) => moveFocus(event, index)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
