"use client";

import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Popover } from "radix-ui";
import { Check, ChevronDown, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { flagSrc, getCountry, getCountryList } from "@/lib/countries";
import { CoverHead, coverPopupClass, coverTriggerClass, useCoverPlacement } from "./cover-popup";
import styles from "./country-select.module.css";

export function Flag({ code, className }: { code: string; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- küçük statik SVG; görüntü optimizasyonu gereksiz. Kaydırılan listede lazy yükleme bazı bayrakları (ör. Surinam) boş bırakıyordu; hemen yüklenir.
  return <img src={flagSrc(code)} alt="" aria-hidden="true" width={20} height={14} loading="eager" decoding="async" className={cn(styles.flag, className)} />;
}

/**
 * Bayraklı, aranabilir ülke seçici. `variant="dial"` telefon alanının solunda bayrak + ülke kodu gösterir;
 * `variant="country"` tam genişlikte bayrak + ülke adı gösterir.
 */
export function CountrySelect({
  id,
  value,
  onValueChange,
  variant = "country",
  "aria-label": ariaLabel,
  invalid,
}: {
  id?: string;
  value: string;
  onValueChange: (code: string) => void;
  variant?: "country" | "dial";
  "aria-label"?: string;
  invalid?: boolean;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  const [coverRef, cover] = useCoverPlacement<HTMLButtonElement>(400);
  const selected = value ? getCountry(value) : undefined;

  const results = useMemo(() => {
    const countries = getCountryList();
    const needle = query.trim().toLocaleLowerCase("tr-TR").replace(/^\+/, "");
    if (!needle) return countries;
    // Önce adı aramayla başlayanlar, sonra kod/telefon kodu eşleşmeleri, en son ad içinde geçenler.
    const rank = (country: (typeof countries)[number]) => {
      const name = country.name.toLocaleLowerCase("tr-TR");
      if (name.startsWith(needle) || name.split(/[\s-]+/).some((word) => word.startsWith(needle))) return 0;
      if (country.code.toLowerCase() === needle || country.dial.slice(1).startsWith(needle)) return 1;
      return name.includes(needle) ? 2 : -1;
    };
    return countries.map((country) => ({ country, score: rank(country) })).filter((item) => item.score >= 0).sort((x, y) => x.score - y.score).map((item) => item.country);
  }, [query]);

  const choose = (code: string) => { onValueChange(code); setOpen(false); };

  const onOpenChange = (next: boolean) => {
    if (next) cover.measure();
    setOpen(next);
    setQuery("");
    if (next) {
      const index = Math.max(0, getCountryList().findIndex((country) => country.code === value));
      setActive(index);
      window.requestAnimationFrame(() => listRef.current?.querySelector<HTMLElement>(`[data-index="${index}"]`)?.scrollIntoView({ block: "center" }));
    }
  };

  const move = (index: number) => {
    setActive(index);
    listRef.current?.querySelector<HTMLElement>(`[data-index="${index}"]`)?.scrollIntoView({ block: "nearest" });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (results.length) move((active + (event.key === "ArrowDown" ? 1 : -1) + results.length) % results.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (results[active]) choose(results[active].code);
    }
  };

  return (
    <Popover.Root open={open} onOpenChange={onOpenChange} modal>
      <Popover.Trigger asChild>
        <button
          ref={coverRef}
          id={id}
          type="button"
          className={cn(styles.trigger, variant === "dial" && styles.dial, coverTriggerClass)}
          aria-label={ariaLabel ?? (variant === "dial" ? `Ülke kodu: ${selected ? `${selected.name} ${selected.dial}` : "seçilmedi"}` : undefined)}
          data-invalid={invalid || undefined}
          data-placeholder={!selected || undefined}
        >
          {selected ? <Flag code={selected.code} /> : null}
          <span className={styles.triggerText}>{selected ? (variant === "dial" ? selected.dial : selected.name) : "Ülke seçin"}</span>
          <ChevronDown size={16} className={styles.chevron} aria-hidden="true" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className={cn(styles.content, coverPopupClass)} style={cover.style} side={cover.side} align="start" sideOffset={cover.sideOffset} avoidCollisions={false} onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement).querySelector("input")?.focus(); }}>
          <CoverHead onClose={() => setOpen(false)} label={`Seçili ülke: ${selected?.name ?? "yok"}. Kapat`}>
            {selected ? <Flag code={selected.code} /> : null}
            <span className={styles.triggerText}>{selected ? (variant === "dial" ? `${selected.name} ${selected.dial}` : selected.name) : "Ülke seçin"}</span>
          </CoverHead>
          <div className={styles.search}>
            <Search size={16} aria-hidden="true" />
            <input
              type="text"
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-activedescendant={results[active] ? `${listId}-${results[active].code}` : undefined}
              aria-label="Ülke ara"
              placeholder="Ülke veya kod ara"
              value={query}
              onChange={(event) => { setQuery(event.target.value); setActive(0); listRef.current?.scrollTo({ top: 0 }); }}
              onKeyDown={onKeyDown}
              autoComplete="off"
            />
          </div>
          <ul id={listId} ref={listRef} role="listbox" className={styles.list} aria-label="Ülkeler">
            {results.length ? results.map((country, index) => (
              <li
                key={country.code}
                id={`${listId}-${country.code}`}
                data-index={index}
                role="option"
                tabIndex={-1}
                aria-selected={country.code === value}
                data-active={index === active || undefined}
                className={styles.option}
                onMouseEnter={() => setActive(index)}
                onClick={() => choose(country.code)}
                onKeyDown={(event) => { if (event.key === "Enter") choose(country.code); }}
              >
                <Flag code={country.code} />
                <span className={styles.name}>{country.name}</span>
                <span className={styles.code}>{country.dial}</span>
                {country.code === value ? <Check size={15} className={styles.check} aria-hidden="true" /> : null}
              </li>
            )) : <li className={styles.empty} role="presentation">Ülke bulunamadı</li>}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
