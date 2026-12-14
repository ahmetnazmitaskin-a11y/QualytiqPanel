"use client";

/*
 * RollText — kısa etiketin dönerek değişmesi (2026-12-14). Yorum durumu cümlesiyle (review-pipeline Ticker) aynı hareket:
 * yeni yazı yukarıdan iner, eskisi aşağı çıkar (340 ms). Ad, kart etiketleri, analiz değerleri gibi kısa yazılar içindir;
 * uzun metin SwapText, sayı AnimatedNumber kullanır. reduced-motion'da yalnız saydamlık değişir.
 */

import { AnimatePresence, motion } from "motion/react";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { cn } from "@/lib/utils";
import styles from "./roll-text.module.css";

export function RollText({ text, className, wrap = false }: { text: string; className?: string; wrap?: boolean }) {
  const reducedMotion = useReducedMotion();
  return (
    <span className={cn(styles.roll, wrap && styles.wrap, className)}>
      <AnimatePresence initial={false}>
        <motion.span
          key={text}
          className={styles.text}
          initial={reducedMotion ? { opacity: 0 } : { y: "-110%", opacity: 0 }}
          animate={{ y: "0%", opacity: 1 }}
          exit={reducedMotion ? { opacity: 0 } : { y: "110%", opacity: 0 }}
          transition={{ duration: reducedMotion ? 0 : 0.34, ease: [0.23, 1, 0.32, 1] }}
        >
          {text}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
