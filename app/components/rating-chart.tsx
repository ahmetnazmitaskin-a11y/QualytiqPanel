"use client";

import { motion } from "motion/react";
import { useId, useState, type PointerEvent } from "react";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import styles from "./rating-chart.module.css";

const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const W = 300;
const H = 96;
const PAD_TOP = 10;
const PAD_BOTTOM = 6;
const decimal = (value: number) => value.toLocaleString("tr-TR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Noktalardan geçen yumuşak eğri (Catmull-Rom → kübik Bézier); taşmayı önlemek için y değeri sınırlanır. */
function smoothPath(points: readonly (readonly [number, number])[]) {
  if (points.length < 2) return "";
  let d = `M${points[0][0]} ${points[0][1]}`;
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, y0] = points[Math.max(0, i - 1)];
    const [x1, y1] = points[i];
    const [x2, y2] = points[i + 1];
    const [x3, y3] = points[Math.min(points.length - 1, i + 2)];
    const clampY = (y: number) => Math.min(H - PAD_BOTTOM, Math.max(PAD_TOP, y));
    const c1 = [x1 + (x2 - x0) / 6, clampY(y1 + (y2 - y0) / 6)];
    const c2 = [x2 - (x3 - x1) / 6, clampY(y2 - (y3 - y1) / 6)];
    d += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  }
  return d;
}

/*
 * Ortalama puan kartının grafiği: gradyan kartın üstünde beyaz yumuşak eğri, altında solan dolgu
 * ve son noktada işaret. Üzerine gelince en yakın dönemin tarihi ve puanı balonda
 * gösterilir. Eğri soldan sağa clip-path ile açılır (DESIGN: pathLength kullanılmaz); reduced-motion'da anlık.
 */
export function RatingChart({ points, label }: { points: readonly { label: string; value: number }[]; average?: number; label: string }) {
  const reducedMotion = useReducedMotion();
  const gradientId = useId();
  const [hover, setHover] = useState<number | null>(null);
  const values = points.map((point) => point.value);
  const min = Math.max(1, Math.min(...values) - 0.4);
  const max = Math.min(5, Math.max(...values) + 0.3);
  const range = max - min || 1;
  const x = (index: number) => (index / Math.max(1, points.length - 1)) * W;
  const y = (value: number) => PAD_TOP + (1 - (value - min) / range) * (H - PAD_TOP - PAD_BOTTOM);
  const coords = points.map((point, index) => [x(index), y(point.value)] as const);
  const line = smoothPath(coords);
  const area = `${line} L${W} ${H} L0 ${H} Z`;
  const active = hover ?? points.length - 1;
  const pct = (value: number, total: number) => `${(value / total) * 100}%`;

  const onMove = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    setHover(Math.round(ratio * (points.length - 1)));
  };

  return (
    <div className={styles.chart}>
      <div className={styles.plot} role="img" aria-label={label} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        <motion.svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          aria-hidden="true"
          initial={reducedMotion ? false : { clipPath: "inset(0 100% 0 0)" }}
          animate={{ clipPath: "inset(0 0% 0 0)" }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.8, ease: EASE_OUT }}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#fff" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={area} fill={`url(#${gradientId})`} />
          <path d={line} className={styles.line} />
        </motion.svg>
        {hover !== null ? <span className={styles.guide} style={{ left: pct(x(active), W) }} aria-hidden="true" /> : null}
        <span className={styles.dot} style={{ left: pct(x(active), W), top: pct(y(points[active].value), H) }} aria-hidden="true" />
        <span className={styles.bubble} data-edge={active > points.length * 0.7 ? "end" : active < points.length * 0.3 ? "start" : undefined} style={{ left: pct(x(active), W), top: pct(y(points[active].value), H) }} aria-hidden="true">
          <b>{decimal(points[active].value)}★</b>{hover !== null ? <small>{points[active].label}</small> : null}
        </span>
      </div>
      <div className={styles.axis} aria-hidden="true"><span>{points[0]?.label}</span><span>{points[points.length - 1]?.label}</span></div>
    </div>
  );
}
