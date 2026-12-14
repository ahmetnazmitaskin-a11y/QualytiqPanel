"use client";

import { AnimatePresence, motion } from "motion/react";
import { WALLET_PACKS, formatUsd, walletPackBonus } from "@/lib/billing/wallet";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { cn } from "@/lib/utils";
import styles from "./operations.module.css";

/**
 * Cüzdan yükleme tutarları: paket satın almadaki süre kartlarıyla aynı seçim dili. Seçilen kartın zemini yumuşakça dolar ve
 * mor çerçevesi sol üst köşeden başlayıp kartın çevresini sararak çizilir. Azaltılmış harekette anında.
 */
export function WalletPackChoices({ value, onChange, name, compact = false }: { value: string; onChange: (id: string) => void; name: string; compact?: boolean }) {
  const reducedMotion = useReducedMotion();
  return (
    <div className={cn(styles.cycleChoices, styles.walletChoices, compact && styles.walletChoicesCompact)} role="radiogroup" aria-label="Yükleme tutarı">
      {WALLET_PACKS.map((item) => {
        const active = item.id === value;
        return (
          <label key={item.id} className={cn(styles.cycleChoice, styles.walletChoice, active && styles.cycleChoiceActive)}>
            <AnimatePresence>
              {active ? (
                <motion.span key="active" className={styles.cycleActiveLayer} aria-hidden="true" exit={{ opacity: 0, transition: { duration: reducedMotion ? 0 : 0.15 } }}>
                  <motion.span className={styles.cycleHighlight} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: reducedMotion ? 0 : 0.2 }} />
                  <svg className={styles.cycleRing}>
                    <motion.rect x="1" y="1" rx="14" ry="14" width="100%" height="100%" style={{ width: "calc(100% - 2px)", height: "calc(100% - 2px)" }} initial={{ pathLength: reducedMotion ? 1 : 0 }} animate={{ pathLength: 1 }} transition={{ duration: reducedMotion ? 0 : 0.6, ease: [0.65, 0, 0.35, 1] }} />
                  </svg>
                </motion.span>
              ) : null}
            </AnimatePresence>
            <input className="sr-only" type="radio" name={name} value={item.id} checked={active} onChange={() => onChange(item.id)} />
            <b>{formatUsd(item.amount)}</b>
            <small>Cüzdana {formatUsd(item.amount + walletPackBonus(item))}</small>
            <small className={styles.walletGift}>%{item.bonus} hediye kredi</small>
          </label>
        );
      })}
    </div>
  );
}
