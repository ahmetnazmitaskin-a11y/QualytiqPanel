"use client";
 

import { m } from "motion/react";
import { type ReactNode } from "react";
import { Ban, CheckCheck } from "./icons";
import styles from "./widgets.module.css";

/*
 * Sitenin küçük ortak parçaları: halka gösterge, "asla otomatik değil" listesi ve motor adım verisi. Kullanılmayan
 * hesaplayıcı, karar gezgini, sektör sekmeleri ve grafikler 2026-12-06'da kaldırıldı.
 */

const EASE = [0.23, 1, 0.32, 1] as const;

/* ------------------------------------------------------------------ Gösterge */

export function RingGauge({ value, total, label, sub, format = (n) => `%${n}` }: { value: number; total: number; label: string; sub?: string; format?: (percent: number) => string }) {
  const percent = total ? value / total : 0;
  const radius = 42;
  const length = 2 * Math.PI * radius;
  return (
    <div className={styles.ring}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r={radius} className={styles.ringTrack} />
        <m.circle cx="50" cy="50" r={radius} className={styles.ringValue} strokeDasharray={length} initial={{ strokeDashoffset: length }} whileInView={{ strokeDashoffset: length * (1 - percent) }} viewport={{ once: true }} transition={{ duration: 1, ease: EASE }} />
      </svg>
      <span className={styles.ringLabel}><strong>{format(Math.round(percent * 100))}</strong><small>{label}</small>{sub ? <small>{sub}</small> : null}</span>
    </div>
  );
}

/** Gradyan kart içindeki madde listesi: yasak (Ban), özellik (CheckCheck) ya da verilen ikon (ör. sektör riskinde ShieldAlert). */
export function NeverList({ items, check = false, icon }: { items: string[]; check?: boolean; icon?: ReactNode }) {
  const mark = icon ?? (check ? <CheckCheck size={15} aria-hidden="true" /> : <Ban size={15} aria-hidden="true" />);
  return <ul className={styles.never}>{items.map((item) => <li key={item}>{mark}{item}</li>)}</ul>;
}
