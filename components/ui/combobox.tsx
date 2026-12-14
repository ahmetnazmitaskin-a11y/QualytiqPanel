"use client";

import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import styles from "./combobox.module.css";

export type ComboboxOption = { value: string; label?: string; group?: string };

/**
 * Aranabilir seçici. `allowCustom` açıkken listede olmayan değer "… olarak kullan" satırıyla girilebilir.
 * ARIA combobox deseni: ok tuşları, Enter, Escape; seçili değer metin kutusunda görünür.
 */
export function Combobox({
  id,
  value,
  onValueChange,
  options,
  placeholder = "Seçin veya yazın",
  allowCustom = false,
  emptyText = "Sonuç bulunamadı",
  invalid,
  className,
  "aria-describedby": describedBy,
}: {
  id?: string;
  value: string;
  onValueChange: (value: string) => void;
  options: ComboboxOption[];
  placeholder?: string;
  allowCustom?: boolean;
  emptyText?: string;
  invalid?: boolean;
  className?: string;
  "aria-describedby"?: string;
}) {
  const autoId = useId();
  const inputId = id ?? `${autoId}-input`;
  const listId = `${autoId}-list`;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [side, setSide] = useState<"top" | "bottom">("bottom");
  // Kapsayan kutu: liste metin kutusunu da içine alır; altta yer yoksa yukarı açılır (metin kutusu altta kalır).
  const openList = () => {
    if (!open && rootRef.current) {
      const rect = rootRef.current.getBoundingClientRect();
      const below = window.innerHeight - rect.top - 16;
      setSide(below < 340 && rect.bottom - 16 > below ? "top" : "bottom");
    }
    setOpen(true);
  };

  const text = query ?? value;
  const needle = (query ?? "").trim().toLocaleLowerCase("tr-TR");
  const filtered = useMemo(
    () => (needle ? options.filter((option) => `${option.label ?? option.value} ${option.group ?? ""}`.toLocaleLowerCase("tr-TR").includes(needle)) : options),
    [needle, options],
  );
  const exact = filtered.some((option) => (option.label ?? option.value).toLocaleLowerCase("tr-TR") === needle);
  const customRow = allowCustom && needle.length > 1 && !exact;
  const rows: { option: ComboboxOption; custom?: boolean }[] = [...filtered.map((option) => ({ option })), ...(customRow ? [{ option: { value: (query ?? "").trim() }, custom: true }] : [])];

  const commit = (next: string) => {
    onValueChange(next);
    setQuery(null);
    setOpen(false);
  };

  const scrollTo = (index: number) => {
    const node = listRef.current?.querySelectorAll<HTMLElement>("[role=option]")[index];
    node?.scrollIntoView({ block: "nearest" });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) { openList(); return; }
      const next = rows.length ? (activeIndex + (event.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length : 0;
      setActiveIndex(next);
      scrollTo(next);
    } else if (event.key === "Enter" && open) {
      event.preventDefault();
      const row = rows[activeIndex];
      if (row) commit(row.option.value);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      // Esc yalnız listeyi kapatır; serbest girişte yazılan metin korunur (yoksa eski değere dönülür).
      if (query !== null && allowCustom && query.trim()) onValueChange(query.trim());
      setQuery(null);
      setOpen(false);
    }
  };

  let lastGroup: string | undefined;

  return (
    <div ref={rootRef} className={cn(styles.root, className)} data-open={open || undefined} data-side={side}>
      <input
        id={inputId}
        data-slot="input"
        className={styles.input}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && rows[activeIndex] ? `${listId}-${activeIndex}` : undefined}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        autoComplete="off"
        value={text}
        placeholder={placeholder}
        onChange={(event) => { setQuery(event.target.value); setActiveIndex(0); openList(); }}
        onFocus={openList}
        onClick={openList}
        onBlur={() => window.setTimeout(() => {
          // Serbest giriş açıksa yazılan metni koru; değilse eski değere dön.
          if (query !== null && allowCustom && query.trim()) onValueChange(query.trim());
          setQuery(null);
          setOpen(false);
        }, 120)}
        onKeyDown={onKeyDown}
      />
      <ChevronDown className={styles.chevron} size={16} aria-hidden="true" />
      {open ? (
        <ul id={listId} ref={listRef} role="listbox" className={styles.list} data-side={side}>
          {rows.length ? rows.map((row, index) => {
            const label = row.option.label ?? row.option.value;
            const header = !row.custom && row.option.group && row.option.group !== lastGroup ? row.option.group : null;
            lastGroup = row.option.group;
            const selected = !row.custom && row.option.value === value;
            return (
              <li key={`${row.custom ? "custom" : row.option.value}-${index}`} role="presentation">
                {header ? <span className={styles.group} aria-hidden="true">{header}</span> : null}
                <div
                  id={`${listId}-${index}`}
                  role="option"
                  tabIndex={-1}
                  aria-selected={selected}
                  data-active={index === activeIndex || undefined}
                  className={styles.option}
                  onMouseDown={(event) => { event.preventDefault(); commit(row.option.value); }}
                  onMouseEnter={() => setActiveIndex(index)}
                >
                  {row.custom ? <Plus size={15} aria-hidden="true" /> : null}
                  <span>{row.custom ? `“${label}” olarak kullan` : label}</span>
                  {selected ? <Check size={15} className={styles.check} aria-hidden="true" /> : null}
                </div>
              </li>
            );
          }) : <li className={styles.empty} role="presentation">{emptyText}</li>}
        </ul>
      ) : null}
    </div>
  );
}
