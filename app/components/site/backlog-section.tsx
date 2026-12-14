"use client";

import { useId, useMemo, useState, type CSSProperties } from "react";
import { PROBLEMS } from "@/lib/site/content";
import { CardIn, SectionTitle } from "./home-kit";
import { Check, Layers, MessagesSquare, Timer, Zap, type SiteIcon } from "./icons";
import site from "./site.module.css";
import styles from "./backlog-section.module.css";

/*
 * Qualytiq AI sayfası › "Yanıtsız yorumlar birikir": ana sayfanın fiyat ve risk kartlarıyla aynı yapıda tek beyaz kart.
 * Solda başlık, iki kaydırıcı (haftada gelen yorum, elle yanıt kapasitesi) ve sonuç; sağda 12 haftalık birikme sütunları
 * (gül) ve Qualytiq çizgisi (deniz yeşili, sıfırda). Altında dört sorun karosu, ana sayfa bento karolarının dilinde.
 */

const WEEKS = 12;
const PROBLEM_ICONS: SiteIcon[] = [
  Layers, Timer, Zap, MessagesSquare,
];

/** Eksen üst sınırı: değerin üstündeki ilk "yuvarlak" sayı (1, 2, 2,5, 5 × 10ⁿ). */
function niceCeil(value: number) {
  if (value <= 0) return 100;
  const power = 10 ** Math.floor(Math.log10(value));
  return ([1, 2, 2.5, 5, 10].find((step) => step * power >= value) ?? 10) * power;
}

function Slider({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange: (value: number) => void }) {
  const id = useId();
  return (
    <div className={styles.slider}>
      <span className={styles.sliderHead}><label htmlFor={id}>{label}</label><output htmlFor={id}>{value}</output></span>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} style={{ "--fill": `${((value - min) / (max - min)) * 100}%` } as CSSProperties} />
    </div>
  );
}

export function BacklogSection() {
  const [incoming, setIncoming] = useState(60);
  const [capacity, setCapacity] = useState(25);
  const gap = Math.max(0, incoming - capacity);
  const series = useMemo(() => Array.from({ length: WEEKS }, (_, index) => gap * (index + 1)), [gap]);
  const top = niceCeil(series[WEEKS - 1]);
  const last = series[WEEKS - 1];
  const format = (value: number) => value.toLocaleString("tr-TR");

  return (
    <section className={site.section} aria-labelledby="problem-title">
      <div className={site.container}>
        <SectionTitle id="problem-title" title="Yanıtsız yorumlar birikir" lead="Kendi rakamlarınızı girin: elle yetişemediğiniz her hafta kuyruk büyür." />
        <CardIn className={styles.card}>
          <div className={styles.intro}>
            <div className={styles.inputs}>
              <Slider label="Haftada gelen yorum" value={incoming} min={5} max={300} step={5} onChange={setIncoming} />
              <Slider label="Haftada elle yanıtlayabildiğiniz" value={capacity} min={0} max={300} step={5} onChange={setCapacity} />
            </div>
            <div className={styles.result} aria-live="polite">
              <p className={styles.metric}><strong>{format(last)}</strong><span>{gap ? "yanıtsız yorum · 12 hafta sonra" : "yanıtsız yorum · kapasiteniz yetiyor"}</span></p>
              <p className={styles.with}><Check size={14} weight="bold" aria-hidden="true" />Qualytiq ile <b>0</b>: her yorum gün içinde taslakla kuyruğa girer.</p>
            </div>
          </div>

          <figure className={styles.chart} aria-label={`12 haftalık birikme: haftada ${gap} yorum eklenir, 12. haftada ${format(last)} yanıtsız yorum.`}>
            <div className={styles.plot} aria-hidden="true">
              {[1, 0.5, 0].map((ratio) => <span key={ratio} className={styles.gridLine} style={{ "--y": ratio } as CSSProperties}><em>{format(Math.round(top * ratio))}</em></span>)}
              <div className={styles.bars}>
                {series.map((value, index) => (
                  <span key={index} className={styles.bar} style={{ "--h": value / top, "--d": `${index * 25}ms` } as CSSProperties} data-last={index === WEEKS - 1 || undefined}>
                    {index === WEEKS - 1 && value ? <b className={styles.bubble}>{format(value)}</b> : null}
                  </span>
                ))}
              </div>
              <span className={styles.zero} />
            </div>
            <figcaption className={styles.axis} aria-hidden="true"><span>1. hafta</span><span>6. hafta</span><span>12. hafta</span></figcaption>
            <p className={styles.legend} aria-hidden="true"><span data-tone="rose">Elle yanıtla birikme</span><span data-tone="teal">Qualytiq ile</span></p>
          </figure>

        <ul className={styles.problems}>
          {PROBLEMS.map((problem, index) => {
            const Icon = PROBLEM_ICONS[index];
            return (
              <li key={problem.title} className={styles.problem}>
                <span className={styles.problemIcon}><Icon size={18} aria-hidden="true" /></span>
                <h3>{problem.title}</h3>
                <p>{problem.body}</p>
              </li>
            );
          })}
        </ul>
        </CardIn>
      </div>
    </section>
  );
}
