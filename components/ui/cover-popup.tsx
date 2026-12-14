"use client";

/*
 * Kapsayan açılır kutu — tüm açılır seçicilerin ortak davranışı (UnifiedSelect, MultiSelect, CountrySelect).
 * Kutu tetikleyicinin tam üstünden başlar ve onu kapsar; tetikleyici satırı kutunun başlığı olur.
 * Altta yer yoksa yukarı açılır (başlık altta, tetikleyicinin yerinde kalır). Açıkken sayfa kaymaz.
 */

import { useCallback, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import styles from "./cover-popup.module.css";

export const coverPopupClass = styles.cover;
export const coverTriggerClass = styles.trigger;

/** Açılışta tetikleyiciyi ölçer: yön (altta `need` px yoksa ve üstte daha çok yer varsa yukarı), yükseklik ve genişlik. */
export function useCoverPlacement<T extends HTMLElement = HTMLElement>(need = 380) {
  const triggerRef = useRef<T>(null);
  const [place, setPlace] = useState<{ side: "top" | "bottom"; height: number; width: number }>({ side: "bottom", height: 44, width: 0 });
  const measure = useCallback(() => {
    const element = triggerRef.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    const below = window.innerHeight - rect.top - 16;
    const above = rect.bottom - 16;
    setPlace({ side: below < need && above > below ? "top" : "bottom", height: rect.height, width: rect.width });
  }, [need]);
  const style = { "--cover-w": `${place.width}px`, "--cover-h": `${place.height}px` } as CSSProperties;
  // sideOffset: kutunun kenarı tetikleyicinin karşı kenarına oturur (aşağıda üst kenar, yukarıda alt kenar).
  // Ref ayrı döner: ölçüm nesnesi render sırasında okunabilir (ref içermez).
  return [triggerRef, { measure, side: place.side, sideOffset: -place.height, style }] as const;
}

/** Kutunun başlığı: tetikleyicinin görünümünü yineler, tıklanınca kutuyu kapatır. */
export function CoverHead({ onClose, label, children, className }: { onClose: () => void; label: string; children: ReactNode; className?: string }) {
  return (
    <button type="button" className={cn(styles.head, className)} onClick={onClose} aria-label={label}>
      <span className={styles.headValue}>{children}</span>
      <ChevronDown size={16} className={styles.headChevron} aria-hidden="true" />
    </button>
  );
}
