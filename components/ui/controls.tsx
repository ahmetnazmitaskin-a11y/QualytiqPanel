"use client";

/*
 * Ortak seçim kontrolleri — tek kaynak. Sayfalar açılır menü, çoklu seçim ve seçim çipini kendi
 * içinde yeniden yazmaz; buradan çağırır (müşteri paneli ve /admin aynı bileşenleri kullanır).
 *
 *  UnifiedSelect  tekli açılır menü (Radix Select)
 *  MultiSelect    aranabilir çoklu seçim açılır menüsü; "Tümünü seç" ve "Temizle" içerir
 *  ToggleChip     tek seçim çipi (aria-pressed)
 *  ChipGroup      çip listesiyle çoklu seçim (az sayıda seçenek için)
 */

import { Check, ChevronDown, Search } from "lucide-react";
import { Popover as PopoverPrimitive } from "radix-ui";
import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { CoverHead, coverPopupClass, coverTriggerClass, useCoverPlacement } from "./cover-popup";
import styles from "./controls.module.css";

/* ------------------------------------------------------------------ Tekli seçim */

export type UnifiedSelectOption = { value: string; label: string; icon?: ReactNode; disabled?: boolean };

export function UnifiedSelect({
  value,
  onValueChange,
  options,
  ariaLabel,
  placeholder,
  icon,
  className = "",
  contentClassName = "",
  disabled = false,
}: {
  value: string;
  onValueChange: (value: string) => void;
  options: UnifiedSelectOption[];
  ariaLabel: string;
  placeholder?: string;
  icon?: ReactNode;
  className?: string;
  contentClassName?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [coverRef, cover] = useCoverPlacement<HTMLButtonElement>(Math.min(380, 64 + options.length * 40));
  const current = options.find((option) => option.value === value);
  return (
    <Select value={value} onValueChange={onValueChange} disabled={disabled} open={open} onOpenChange={(next) => { if (next) cover.measure(); setOpen(next); }}>
      <SelectTrigger ref={coverRef} className={cn("ql-select-trigger", styles.selectTrigger, coverTriggerClass, className)} aria-label={ariaLabel}>
        {icon}
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent
        className={cn("ql-select-content", styles.selectContent, coverPopupClass, contentClassName)}
        style={cover.style}
        position="popper"
        side={cover.side}
        align="start"
        sideOffset={cover.sideOffset}
        avoidCollisions={false}
        header={<CoverHead onClose={() => setOpen(false)} label={`${ariaLabel}: ${current?.label ?? placeholder ?? "seçilmedi"}. Kapat`}>{icon}{current?.icon ? <span className={styles.selectOptionIcon}>{current.icon}</span> : null}<span className={styles.optionLabel}>{current?.label ?? placeholder ?? "Seçin"}</span></CoverHead>}
      >
        {/* Simge ve etiket ayrı kutularda: tetikleyicideki line-clamp aradaki boşluğu silmez, bayrak metne değmez. */}
        {options.map((option) => <SelectItem value={option.value} key={option.value} disabled={option.disabled}><span className={styles.selectOption}>{option.icon ? <span className={styles.selectOptionIcon}>{option.icon}</span> : null}<span className={styles.optionLabel}>{option.label}</span></span></SelectItem>)}
      </SelectContent>
    </Select>
  );
}

/* ------------------------------------------------------------------ Çoklu seçim */

export type MultiSelectOption = { value: string; label: string; hint?: string };

const fold = (text: string) => text.toLocaleLowerCase("tr-TR").normalize("NFD").replace(/[̀-ͯ]/g, "");

/**
 * Aranabilir çoklu seçim. Tetikleyici seçimi özetler ("3 dil seçili", "Tümü"); açılan panelde arama,
 * "Tümünü seç" / "Temizle" ve onay kutulu liste bulunur. `locked` değerler kaldırılamaz.
 */
export function MultiSelect({
  value,
  onValueChange,
  options,
  ariaLabel,
  noun = "öğe",
  placeholder = "Seçin",
  searchPlaceholder = "Ara",
  locked = [],
  disabled = false,
  className,
}: {
  value: string[];
  onValueChange: (value: string[]) => void;
  options: MultiSelectOption[];
  ariaLabel: string;
  /** Özet metnindeki ad: "3 dil seçili". */
  noun?: string;
  placeholder?: string;
  searchPlaceholder?: string;
  locked?: string[];
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const listId = useId();
  const search = useRef<HTMLInputElement>(null);
  const [coverRef, cover] = useCoverPlacement<HTMLButtonElement>(400);
  const selected = new Set(value);
  const visible = useMemo(() => {
    const q = fold(query.trim());
    return q ? options.filter((option) => fold(`${option.label} ${option.value} ${option.hint ?? ""}`).includes(q)) : options;
  }, [options, query]);
  const allSelected = options.length > 0 && options.every((option) => selected.has(option.value));
  const labels = options.filter((option) => selected.has(option.value)).map((option) => option.label);
  const summary = !value.length ? placeholder : allSelected ? `Tümü (${options.length} ${noun})` : labels.length <= 2 ? labels.join(", ") : `${labels.length} ${noun} seçili`;

  const toggle = (item: string) => {
    if (locked.includes(item)) return;
    onValueChange(selected.has(item) ? value.filter((entry) => entry !== item) : [...value, item]);
  };
  // Arama sonuçları üzerinde "tümünü seç": yalnız görünen seçenekleri ekler.
  const selectVisible = () => onValueChange(Array.from(new Set([...value, ...visible.map((option) => option.value)])));
  const clear = () => onValueChange(value.filter((item) => locked.includes(item)));

  return (
    <PopoverPrimitive.Root modal open={open} onOpenChange={(next) => { if (next) cover.measure(); setOpen(next); if (!next) setQuery(""); }}>
      <PopoverPrimitive.Trigger asChild disabled={disabled}>
        <button ref={coverRef} type="button" className={cn("ql-select-trigger", styles.multiTrigger, coverTriggerClass, className)} aria-label={`${ariaLabel}: ${summary}`} aria-haspopup="listbox" aria-expanded={open} data-state={open ? "open" : "closed"}>
          <span className={cn(styles.multiSummary, !value.length && styles.placeholder)}>{summary}</span>
          <ChevronDown size={16} aria-hidden="true" className={styles.chevron} />
        </button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content className={cn("ql-select-content", styles.multiContent, coverPopupClass)} style={cover.style} side={cover.side} align="start" sideOffset={cover.sideOffset} avoidCollisions={false} onOpenAutoFocus={(event) => { event.preventDefault(); search.current?.focus(); }}>
          <CoverHead onClose={() => setOpen(false)} label={`${ariaLabel}: ${summary}. Kapat`}><span className={cn(styles.multiSummary, !value.length && styles.placeholder)}>{summary}</span></CoverHead>
          <div className={styles.multiBody}>
          <label className={styles.multiSearch}>
            <Search size={15} aria-hidden="true" />
            <span className="sr-only">{searchPlaceholder}</span>
            <input ref={search} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={searchPlaceholder} aria-controls={listId} />
          </label>
          <div className={styles.multiActions}>
            <button type="button" onClick={selectVisible} disabled={visible.every((option) => selected.has(option.value))}>{query ? "Sonuçların tümünü seç" : "Tümünü seç"}</button>
            <span>{value.length} / {options.length}</span>
            <button type="button" onClick={clear} disabled={value.length === locked.length}>Temizle</button>
          </div>
          <ul id={listId} className={styles.multiList} role="listbox" aria-multiselectable="true" aria-label={ariaLabel}>
            {visible.map((option) => {
              const on = selected.has(option.value);
              const isLocked = locked.includes(option.value);
              return (
                <li key={option.value} role="option" aria-selected={on} aria-disabled={isLocked || undefined}>
                  <button type="button" className={cn(styles.multiOption, on && styles.multiOptionOn)} onClick={() => toggle(option.value)} disabled={isLocked} title={isLocked ? "Varsayılan seçim kaldırılamaz" : undefined}>
                    <span className={styles.checkbox} aria-hidden="true">{on ? <Check size={12} strokeWidth={3} /> : null}</span>
                    <span className={styles.optionLabel}>{option.label}</span>
                    {option.hint ? <small>{option.hint}</small> : null}
                  </button>
                </li>
              );
            })}
            {!visible.length ? <li className={styles.multiEmpty}>Sonuç yok</li> : null}
          </ul>
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

/* ------------------------------------------------------------------ Seçim çipleri */

export function ToggleChip({ active, onClick, children, disabled, title, showCheck = false }: { active: boolean; onClick: () => void; children: ReactNode; disabled?: boolean; title?: string; showCheck?: boolean }) {
  return (
    <button type="button" className={cn(styles.chip, active && styles.chipOn)} aria-pressed={active} onClick={onClick} disabled={disabled} title={title}>
      {showCheck && active ? <Check size={14} aria-hidden="true" /> : null}{children}
    </button>
  );
}

/** Az sayıda seçenek için çiplerle çoklu seçim. */
export function ChipGroup<T extends string>({ value, onChange, options, label, disabled, showCheck }: { value: T[]; onChange: (value: T[]) => void; options: { value: T; label: string }[]; label: string; disabled?: boolean; showCheck?: boolean }) {
  return (
    <span className={styles.chipGroup} role="group" aria-label={label}>
      {options.map((option) => {
        const on = value.includes(option.value);
        return <ToggleChip key={option.value} active={on} disabled={disabled} showCheck={showCheck} onClick={() => onChange(on ? value.filter((item) => item !== option.value) : [...value, option.value])}>{option.label}</ToggleChip>;
      })}
    </span>
  );
}
