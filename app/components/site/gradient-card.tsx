import type { CSSProperties, ElementType, ReactNode } from "react";
import styles from "./gradient-card.module.css";

/*
 * Panel ana sayfasındaki gradyan bant kartının site karşılığı (app/components/home-overview.module.css › .card):
 * iki palet tonundan 135° geçiş, sağ üstte beyaz ışık, beyaz metin, köşede filigran ikon, cam iç yüzey.
 * Tonlar palette.css'ten gelir; koyu tema karşılıkları orada tanımlıdır.
 */

export type GradientTone = "violet" | "ocean" | "teal" | "rose" | "amber" | "slate" | "ai" | "midnight";

export function GradientCard({ tone = "violet", watermark, eyebrow, title, children, className = "", as: Tag = "div", style }: {
  tone?: GradientTone;
  watermark?: ReactNode;
  eyebrow?: ReactNode;
  title?: ReactNode;
  children?: ReactNode;
  className?: string;
  as?: ElementType;
  style?: CSSProperties;
}) {
  return (
    <Tag className={`${styles.card} ${className}`} data-tone={tone} style={style}>
      {watermark ? <span className={styles.watermark} aria-hidden="true">{watermark}</span> : null}
      {eyebrow ? <span className={styles.eyebrow}>{eyebrow}</span> : null}
      {title ? <h3 className={styles.title}>{title}</h3> : null}
      {children}
    </Tag>
  );
}

/** Kart içindeki cam yüzey (liste, mini grafik, örnek satır). */
export function Glass({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`${styles.glass} ${className}`}>{children}</div>;
}
