"use client";

import { Check } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";
import { loadTaxRates } from "@/lib/billing/client";
import { DEFAULT_TAX_RATES, applyTax, taxLabel, type TaxLine, type TaxRate } from "@/lib/billing/tax";
import { formatUsd } from "@/lib/billing/wallet";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import styles from "./operations.module.css";

/*
 * Ödeme ekranlarının ortak parçaları (2026-12-11 · 6, kullanıcı kararı):
 * - Vergi özeti: fatura ülkesine göre ara toplam, vergi ve toplam (oranlar /admin › Vergiler).
 * - Teşekkür ekranı: ödeme başarılı olunca aynı pencerenin içinde, makbuz gibi kısa özetle.
 */

/** Vergi oranları bir kez yüklenir; okunamazsa varsayılan TR/DE/US oranları kullanılır. */
export function useTaxRates(enabled = true): TaxRate[] {
  const [rates, setRates] = useState<TaxRate[]>(DEFAULT_TAX_RATES);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    loadTaxRates().then((next) => { if (alive) setRates(next); }, () => undefined);
    return () => { alive = false; };
  }, [enabled]);
  return rates;
}

export function useTaxLine(amount: number, country: string | undefined, enabled = true): TaxLine {
  return applyTax(amount, country, useTaxRates(enabled));
}

/** Ara toplam · vergi · toplam. `taxNote` verilirse vergi satırında oran yerine bu açıklama yazılır (ör. cüzdan ödemesi). */
export function TaxSummary({ line, subtotalLabel = "Ara toplam", totalLabel = "Toplam", taxNote }: { line: TaxLine; subtotalLabel?: string; totalLabel?: string; taxNote?: string }) {
  const total = taxNote ? line.subtotal : line.known ? line.total : line.subtotal;
  return (
    <dl className={styles.taxSummary}>
      <div><dt>{subtotalLabel}</dt><dd>{formatUsd(line.subtotal)}</dd></div>
      <div>
        <dt>{taxNote ? "Vergi" : taxLabel(line)}{line.country && !taxNote ? <small> · {line.country}</small> : null}</dt>
        <dd>{taxNote ? <small>{taxNote}</small> : line.known ? formatUsd(line.tax) : <small>Ödeme adımında hesaplanır</small>}</dd>
      </div>
      <div className={styles.taxTotal}><dt>{totalLabel}</dt><dd>{formatUsd(total)}</dd></div>
    </dl>
  );
}

/** Başarılı ödeme sonrası teşekkür ekranı: işaret yaylanarak belirir, altında makbuz satırları. */
export function PaymentThanks({ title = "Teşekkür ederiz!", message, rows, children }: { title?: string; message: ReactNode; rows: { label: string; value: ReactNode }[]; children?: ReactNode }) {
  const reducedMotion = useReducedMotion();
  return (
    <div className={styles.thanks} role="status">
      <motion.span className={styles.thanksMark} aria-hidden="true" initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.5 }} animate={{ opacity: 1, scale: 1 }} transition={reducedMotion ? { duration: 0.12 } : { type: "spring", stiffness: 420, damping: 22, delay: 0.06 }}>
        <Check size={26} strokeWidth={2.6} />
      </motion.span>
      <strong className={styles.thanksTitle}>{title}</strong>
      <p className={styles.thanksText}>{message}</p>
      {rows.length ? (
        <dl className={styles.thanksReceipt}>
          {rows.map((row) => <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}
        </dl>
      ) : null}
      {children}
    </div>
  );
}
