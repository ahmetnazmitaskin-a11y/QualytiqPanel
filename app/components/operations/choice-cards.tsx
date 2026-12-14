"use client";

import { useRef, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";
import styles from "./operations.module.css";

/* Kart biçimli tekli seçim: radiogroup, roving tabindex; ok tuşları, Home ve End ile gezilir ve seçer. */
export function ChoiceCards({ value, onValueChange, options, ariaLabel, disabled = false }: { value: string; onValueChange: (value: string) => void; options: { value: string; label: string; description: string; disabled?: boolean }[]; ariaLabel: string; disabled?: boolean }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const selectedIndex = Math.max(0, options.findIndex((item) => item.value === value));
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = options.length - 1;
    const next = event.key === "ArrowRight" || event.key === "ArrowDown" ? (index === last ? 0 : index + 1)
      : event.key === "ArrowLeft" || event.key === "ArrowUp" ? (index === 0 ? last : index - 1)
        : event.key === "Home" ? 0 : event.key === "End" ? last : -1;
    if (next < 0) return;
    event.preventDefault();
    onValueChange(options[next].value);
    refs.current[next]?.focus();
  };
  return (
    <div className={styles.toneGrid} data-count={options.length} role="radiogroup" aria-label={ariaLabel}>
      {options.map((item, index) => <button type="button" role="radio" aria-checked={value === item.value} tabIndex={index === selectedIndex ? 0 : -1} ref={(node) => { refs.current[index] = node; }} key={item.value} className={cn(styles.toneCard, value === item.value && styles["mx-choiceOn"])} disabled={disabled || item.disabled} onClick={() => onValueChange(item.value)} onKeyDown={(event) => onKeyDown(event, index)}><strong>{item.label}</strong><small>{item.description}</small></button>)}
    </div>
  );
}
