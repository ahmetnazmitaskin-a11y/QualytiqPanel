import type { CSSProperties } from "react";
import { LOGO_BIG_Q, LOGO_LETTERS, LOGO_SMALL_Q } from "./logo-paths";
import styles from "./logo-mark.module.css";

/*
 * Hareketli Qualytiq kelime işareti. Sayfanın en üstünde tam logo görünür; aşağı kaydırılınca (`compact`) aradaki harfler
 * sağdan sola sönerek kaybolur, küçük q kayarak büyük Q'nun yanına gelir. Geri dönüşte q önce yerine gider, harfler soldan
 * sağa açılır. Renk `currentColor`'dır; hareketi azalt tercihinde geçiş anlıktır.
 */

/** Büyük Q ile küçük q arasındaki kayma (viewBox birimi): q'nun sol kenarı (1495) Q'nun sağına (~630) gelir. */
const Q_SHIFT = -865;

export function LogoMark({ compact = false, className }: { compact?: boolean; className?: string }) {
  return (
    <svg
      className={`${styles.mark} ${className ?? ""}`}
      data-compact={compact || undefined}
      viewBox="330 835 1340 330"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      style={{ "--q-shift": `${Q_SHIFT}px` } as CSSProperties}
    >
      <g className={styles.bigQ}>{LOGO_BIG_Q.map((d) => <path key={d.slice(0, 16)} d={d} />)}</g>
      {LOGO_LETTERS.map((d, index) => <path key={d.slice(0, 16)} className={styles.letter} d={d} style={{ "--i": index } as CSSProperties} />)}
      <path className={styles.smallQ} d={LOGO_SMALL_Q} fillRule="evenodd" clipRule="evenodd" />
    </svg>
  );
}
