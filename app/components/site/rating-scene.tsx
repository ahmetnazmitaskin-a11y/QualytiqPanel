"use client";

import { m, useInView } from "motion/react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { CountUp, EASE } from "./home-kit";
import { TrendingDown, TrendingUp } from "./icons";
import styles from "./rating.module.css";
import { useT } from "./i18n";

/*
 * "Puanınız neden değişiyor": CSS 3B konu × hafta sütun manzarası. Altı konu × sekiz hafta; sütun yüksekliği o hafta konunun
 * kaç yorumda geçtiği, rengi duygusu (gül = olumsuz, menekşe = nötr, deniz yeşili = olumlu).
 * Hareket anlatır: görünür olunca haftalar soldan sağa sırayla yükselir ve üstteki puan şeridi aynı hızla çizilir (zaman
 * ilerlemesi); ardından sahne görünür kaldıkça konular sırayla öne çıkar ve alttaki okuma satırı o konunun puana etkisini
 * söyler. Üzerine gelmek ya da odaklanmak otomatik geçişi durdurur. Sahne imleçle dönmez (144 yüzlü 3B katmanı her karede
 * yeniden çizdirip kaydırmayı kasıyordu); sütun yükselişi bittikten sonra yüzler bileşik katmanda sabit kalır. Ekran dışında ve
 * hareketi azalt tercihinde döngü yoktur. Veriler temsilîdir.
 */

type Topic = { name: string; h: number[]; s: number[]; note: string; trend: "up" | "down" | "flat" };
const TOPICS: Topic[] = [
  { name: "Lezzet", h: [1.2, 1.3, 1.25, 1.4, 1.35, 1.5, 1.45, 1.6], s: [0.8, 0.8, 0.85, 0.8, 0.85, 0.9, 0.85, 0.9], note: "En çok övülen konu", trend: "up" },
  { name: "Personel", h: [0.9, 0.95, 1, 0.9, 1.05, 1.1, 1, 1.15], s: [0.6, 0.6, 0.65, 0.6, 0.7, 0.7, 0.65, 0.75], note: "İstikrarlı olumlu", trend: "flat" },
  { name: "Temizlik", h: [0.5, 0.55, 0.5, 0.6, 0.55, 0.6, 0.65, 0.6], s: [0.4, 0.45, 0.4, 0.5, 0.45, 0.5, 0.5, 0.55], note: "Az konuşuluyor, olumlu", trend: "flat" },
  { name: "Fiyat", h: [0.6, 0.65, 0.7, 0.75, 0.8, 0.8, 0.85, 0.9], s: [-0.2, -0.25, -0.3, -0.3, -0.35, -0.3, -0.3, -0.35], note: "Fiyat algısı izlenmeli", trend: "down" },
  { name: "Bekleme süresi", h: [1.4, 1.3, 1.2, 1, 0.8, 0.6, 0.5, 0.4], s: [-0.9, -0.85, -0.7, -0.5, -0.3, -0.1, 0.1, 0.3], note: "Şikâyet %71 azaldı", trend: "up" },
  { name: "Ambiyans", h: [0.7, 0.7, 0.75, 0.8, 0.8, 0.85, 0.9, 0.9], s: [0.5, 0.5, 0.55, 0.5, 0.6, 0.6, 0.65, 0.6], note: "Hafta sonu öne çıkıyor", trend: "flat" },
];
const RATING = [4.2, 4.2, 4.3, 4.3, 4.4, 4.5, 4.5, 4.6];
/** Puan şeridi ölçüleri (px): solda puan ekseni, altta hafta etiketleri; ölçek 4,0–4,7. */
const CHART = { height: 156, left: 40, right: 22, top: 26, bottom: 28, min: 4.0, max: 4.7, ticks: [4.2, 4.4, 4.6] };

/** Tekdüze (taşmayan) yumuşak eğri: Catmull-Rom kontrol noktaları komşu noktaların arasında tutulur, düz haftalarda çukur oluşmaz. */
function smoothPath(points: readonly (readonly [number, number])[]) {
  return points.reduce((path, [px, py], index) => {
    if (index === 0) return `M${px} ${py}`;
    const [x0, y0] = points[Math.max(0, index - 2)];
    const [x1, y1] = points[index - 1];
    const [x3, y3] = points[Math.min(points.length - 1, index + 1)];
    const lo = Math.min(y1, py);
    const hi = Math.max(y1, py);
    const c1y = Math.min(hi, Math.max(lo, y1 + (py - y0) / 6));
    const c2y = Math.min(hi, Math.max(lo, py - (y3 - y1) / 6));
    return `${path}C${x1 + (px - x0) / 6} ${c1y} ${px - (x3 - x1) / 6} ${c2y} ${px} ${py}`;
  }, "");
}
const CELL = 50;
const BAR = 32;
/** Bir haftalık sütunun yükselme gecikmesi (s); puan şeridi aynı sürede çizilir. */
const WEEK = 0.16;
const INTRO = 0.3;
const DRAW = WEEK * 8;
/** Otomatik konu vurgusu: önce puanı en çok etkileyen iki konu (Bekleme, Fiyat), sonra diğerleri. */
const CYCLE = [4, 3, 0, 1, 5, 2];
const CYCLE_MS = 2600;

/** Duygu (−1…1) → renk: gül → menekşe → deniz yeşili. */
function tone(value: number) {
  const rose = [242, 120, 160];
  const violet = [143, 146, 245];
  const teal = [80, 214, 186];
  const [a, b, k] = value < 0 ? [violet, rose, -value] : [violet, teal, value];
  return `rgb(${a.map((channel, index) => Math.round(channel + (b[index] - channel) * k)).join(" ")})`;
}

export function RatingScene() {
  const t = useT();
  const topics = t.deep(TOPICS);
  const ref = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();
  const inView = useInView(ref, { once: true, amount: 0.35 });
  const visible = useInView(ref, { amount: 0.25 });
  const shown = inView || reducedMotion;
  const [hover, setHover] = useState<number | null>(null);
  const [auto, setAuto] = useState<number | null>(null);
  const highlight = hover ?? auto;

  // Açılış bittikten sonra, sahne görünür ve kullanıcı bir konuya bakmıyorken konular sırayla öne çıkar.
  useEffect(() => {
    if (!inView || !visible || reducedMotion || hover !== null) return;
    let step = 0;
    const tick = () => { setAuto(CYCLE[step % CYCLE.length]); step += 1; };
    let timer = 0;
    const start = window.setTimeout(() => { tick(); timer = window.setInterval(tick, CYCLE_MS); }, (INTRO + DRAW + 0.9) * 1000);
    return () => { window.clearTimeout(start); window.clearInterval(timer); };
  }, [inView, visible, reducedMotion, hover]);

  // Puan şeridi: SVG gerçek piksel genişliğinde çizilir (ölçeklenmez); çizgi kalınlığı ve çizim animasyonu bozulmaz.
  const chartRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(560);
  useEffect(() => {
    const element = chartRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(240, Math.round(entry.contentRect.width))));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const x = (index: number) => CHART.left + (index * (width - CHART.left - CHART.right)) / (RATING.length - 1);
  const y = (value: number) => CHART.top + ((CHART.max - value) / (CHART.max - CHART.min)) * (CHART.height - CHART.top - CHART.bottom);
  const points = RATING.map((value, index) => [x(index), y(value)] as const);
  const line = smoothPath(points);
  const base = CHART.height - CHART.bottom;
  const area = `${line}L${points[points.length - 1][0]} ${base}L${points[0][0]} ${base}Z`;
  const active = highlight !== null ? topics[highlight] : null;

  return (
    <div ref={ref} className={styles.wrap} data-shown={shown || undefined}>
      <div className={styles.top}>
        <div className={styles.value}>
          <b>{shown ? <CountUp value={4.6} format={(n) => (n < 4.2 ? 4.2 : n).toFixed(1).replace(".", ",")} duration={DRAW} delay={INTRO} /> : "4,2"}</b>
          <span><TrendingUp size={14} weight="bold" aria-hidden="true" />{t("+0,4 · son 8 hafta")}</span>
        </div>
        <div ref={chartRef} className={styles.chart}>
          <svg className={styles.ribbon} width={width} height={CHART.height} viewBox={`0 0 ${width} ${CHART.height}`} aria-hidden="true">
            {CHART.ticks.map((tick) => (
              <g key={tick}>
                <line x1={CHART.left} x2={width - CHART.right} y1={y(tick)} y2={y(tick)} className={styles.grid} />
                <text x={CHART.left - 10} y={y(tick)} className={styles.axis} textAnchor="end" dominantBaseline="middle">{tick.toFixed(1).replace(".", ",")}</text>
              </g>
            ))}
            {[[0, "8 hafta önce"], [4, "4 hafta önce"], [7, "Bu hafta"]].map(([index, label]) => (
              <text key={label} x={x(index as number)} y={CHART.height - 6} className={styles.axis} textAnchor={index === 0 ? "start" : index === 7 ? "end" : "middle"}>{t(String(label))}</text>
            ))}
            <m.path d={area} className={styles.area} initial={{ opacity: 0 }} animate={shown ? { opacity: 1 } : undefined} transition={{ duration: reducedMotion ? 0 : 0.6, delay: reducedMotion ? 0 : INTRO + DRAW }} />
            <m.path d={line} fill="none" className={styles.line} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={shown ? { pathLength: 1 } : undefined} transition={{ duration: reducedMotion ? 0 : DRAW, ease: "linear", delay: reducedMotion ? 0 : INTRO }} />
            {points.map(([px, py], index) => (
              <m.circle key={index} cx={px} cy={py} r={index === points.length - 1 ? 6 : 3.5} className={styles.dot} data-last={index === points.length - 1 || undefined} initial={{ scale: 0 }} animate={shown ? { scale: 1 } : undefined} style={{ transformBox: "fill-box", transformOrigin: "center" }} transition={{ duration: reducedMotion ? 0 : 0.25, ease: EASE, delay: reducedMotion ? 0 : INTRO + index * WEEK }} />
            ))}
          </svg>
          <m.em className={styles.bubble} style={{ left: points[7][0], top: points[7][1] }} initial={{ opacity: 0, y: 4 }} animate={shown ? { opacity: 1, y: 0 } : undefined} transition={{ duration: reducedMotion ? 0 : 0.25, ease: EASE, delay: reducedMotion ? 0 : INTRO + DRAW }}>4,6</m.em>
        </div>
      </div>

      <div className={styles.body}>
        <ul className={styles.legend} aria-label={t("Konular ve eğilimleri (temsilî)")}>
          {topics.map((topic, index) => (
            <li key={topic.name}>
              <button
                type="button"
                data-active={highlight === index || undefined}
                onPointerEnter={() => setHover(index)}
                onPointerLeave={() => setHover(null)}
                onFocus={() => setHover(index)}
                onBlur={() => setHover(null)}
              >
                <i style={{ background: tone(topic.s[7]) }} aria-hidden="true" />
                <span><b>{topic.name}</b><small>{topic.note}</small></span>
                {topic.trend === "down" ? <TrendingDown size={15} className={styles.down} aria-hidden="true" /> : topic.trend === "up" ? <TrendingUp size={15} className={styles.up} aria-hidden="true" /> : null}
              </button>
            </li>
          ))}
        </ul>

        <div className={styles.stage} aria-hidden="true">
          <div className={styles.scene} data-hl={highlight ?? undefined}>
            <div className={styles.plane} style={{ width: CELL * 8, height: CELL * 6 } as CSSProperties}>
              {topics.map((topic, row) => (
                <span key={topic.name} className={styles.rowLabel} data-row={row} style={{ top: row * CELL + CELL / 2 }}>{topic.name}</span>
              ))}
              {topics.flatMap((topic, row) => topic.h.map((height, col) => (
                <div
                  key={`${row}-${col}`}
                  className={styles.bar}
                  data-row={row}
                  style={{ left: col * CELL + (CELL - BAR) / 2, top: row * CELL + (CELL - BAR) / 2, "--h": height, "--c": tone(topic.s[col]), "--d": `${Math.round((INTRO + col * WEEK + row * 0.03) * 1000)}ms` } as CSSProperties}
                >
                  <div className={styles.box}>
                    <span className={styles.faceTop} />
                    <span className={styles.faceSouth} />
                    <span className={styles.faceWest} />
                  </div>
                </div>
              )))}
            </div>
          </div>
          <div className={styles.readout}>
            {active ? (
              <m.span key={active.name} initial={reducedMotion ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: EASE }}>
                <i style={{ background: tone(active.s[7]) }} /><b>{active.name}</b>{active.note}
              </m.span>
            ) : <span className={styles.readoutHint}>{t("Bir konunun üzerine gelin")}</span>}
          </div>
          <m.span className={styles.callout} data-tone="teal" style={{ left: "66%", top: "79%" }} initial={{ opacity: 0, y: 8 }} animate={shown ? { opacity: 1, y: 0 } : undefined} transition={{ duration: reducedMotion ? 0 : 0.3, ease: EASE, delay: reducedMotion ? 0 : INTRO + DRAW + 0.2 }}>
            <TrendingDown size={13} weight="bold" />{t("Bekleme şikâyeti −%71")}
          </m.span>
          <m.span className={styles.callout} data-tone="amber" style={{ left: "70%", top: "28%" }} initial={{ opacity: 0, y: 8 }} animate={shown ? { opacity: 1, y: 0 } : undefined} transition={{ duration: reducedMotion ? 0 : 0.3, ease: EASE, delay: reducedMotion ? 0 : INTRO + DRAW + 0.35 }}>
            <TrendingUp size={13} weight="bold" />{t("Fiyat yorumları artıyor")}
          </m.span>
          <span className={styles.scale}><i />{t("Olumsuz")}<i data-tone="mid" />{t("Nötr")}<i data-tone="pos" />{t("Olumlu · yükseklik = yorum sayısı")}</span>
        </div>
      </div>
    </div>
  );
}
