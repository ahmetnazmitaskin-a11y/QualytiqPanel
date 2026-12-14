"use client";

import type { ReactNode } from "react";
import { AnimatedNumber } from "@/components/ui/animated-number";
import an from "./analytics.module.css";

export type AnalyticsBandTile = { label: string; value: number | null; decimals?: number; prefix?: string; suffix?: string; detail?: ReactNode };

/** Analizler sayfalarının tek özet bandı: okyanus/arduvaz gradyan, beyaz metin, cam karolar ve filigran.
 *  Karolardaki sayılar sayfanın başka yerinde tekrar edilmez. */
export function AnalyticsBand({ id, tone = "violet", watermark, eyebrow, title, stamp, actions, tiles, label }: {
  id: string;
  tone?: "ocean" | "slate" | "violet" | "teal" | "amber" | "rose";
  watermark: ReactNode;
  eyebrow: ReactNode;
  title: ReactNode;
  stamp?: ReactNode;
  actions?: ReactNode;
  tiles: readonly AnalyticsBandTile[];
  label: string;
}) {
  return (
    <section className={an.band} data-tone={tone} aria-labelledby={id}>
      <span className={an.watermark} aria-hidden="true">{watermark}</span>
      <div className={an.copy}>
        <span className={an.eyebrow}>{eyebrow}</span>
        <h2 id={id}>{title}</h2>
        {stamp ? <small className={an.stamp}>{stamp}</small> : null}
        {actions ? <div className={an.actions}>{actions}</div> : null}
      </div>
      <dl className={an.tiles} aria-label={label}>
        {tiles.map((tile) => (
          <div key={tile.label}>
            <dt>{tile.label}</dt>
            <dd>{tile.value === null ? "—" : <AnimatedNumber value={tile.value} decimals={tile.decimals} prefix={tile.prefix} suffix={tile.suffix} />}</dd>
            {tile.detail ? <small>{tile.detail}</small> : null}
          </div>
        ))}
      </dl>
    </section>
  );
}

export const analyticsStyles = an;
