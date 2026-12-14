"use client";

import type { CSSProperties, ReactNode } from "react";
import { AnimatedNumber } from "@/components/ui/animated-number";
import styles from "./summary-band.module.css";

/** Sayfa tonları `app/palette.css` ile eşlenir: AI Yanıtlar menekşe, AI İçgörüler deniz yeşili, Şubeler menekşe, Risk gül, Raporlar/Ekip arduvaz, Entegrasyonlar okyanus. */
export type BandTone = "violet" | "ocean" | "teal" | "rose" | "slate" | "amber";

export type BandTile = { label: string; value: number; decimals?: number; prefix?: string; suffix?: string; detail?: string };

/** Bant içindeki dolu eylem: beyaz zemin, bant tonunda metin. */
export const bandPrimaryClass = styles.primary;

/**
 * Görünümün tek gradyan özet bandı (ana sayfa kartlarının dili). Sayılar yalnız buradaki cam karolarda
 * görünür; sayfanın geri kalanı aynı sayıyı tekrar etmez. Başlık yoksa karolar bandın tamamını kaplar.
 */
export function SummaryBand({ id, tone = "violet", watermark, eyebrow, title, children, tiles, label, density }: {
  id: string;
  tone?: BandTone;
  watermark: ReactNode;
  eyebrow: ReactNode;
  title?: ReactNode;
  children?: ReactNode;
  tiles: readonly BandTile[];
  label: string;
  /** compact: tek ekrana sığması gereken çalışma yüzeyleri için daha alçak bant (ör. AI Yanıtlar). */
  density?: "compact";
}) {
  const hasCopy = Boolean(title || children);
  return (
    <section className={styles.band} data-tone={tone} data-layout={hasCopy ? "split" : "tiles"} data-density={density} aria-labelledby={id}>
      <span className={styles.watermark} aria-hidden="true">{watermark}</span>
      <div className={styles.copy}>
        <span className={styles.eyebrow} id={title ? undefined : id}>{eyebrow}</span>
        {title ? <h2 id={id}>{title}</h2> : null}
        {children}
      </div>
      <dl className={styles.tiles} data-count={tiles.length} aria-label={label} style={{ "--tile-count": tiles.length } as CSSProperties}>
        {tiles.map((tile) => (
          <div key={tile.label}>
            <dt>{tile.label}</dt>
            <dd><AnimatedNumber value={tile.value} decimals={tile.decimals} prefix={tile.prefix} suffix={tile.suffix} /></dd>
            {tile.detail ? <small>{tile.detail}</small> : null}
          </div>
        ))}
      </dl>
    </section>
  );
}
