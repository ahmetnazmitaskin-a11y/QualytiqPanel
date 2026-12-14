"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "@/lib/use-reduced-motion";

const format = (value: number, decimals: number) => value.toLocaleString("tr-TR", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

/*
 * Sayıyı sıfırdan hedef değere sayarak gösterir (ilk görünüşte ve değer değiştiğinde önceki değerden).
 * Yavaşlayan eğriyle 900 ms; reduced-motion'da doğrudan hedef. Ekran okuyucu yalnız son değeri okur.
 */
export function CountUp({ value, decimals = 0, duration = 900, className }: { value: number; decimals?: number; duration?: number; className?: string }) {
  const reducedMotion = useReducedMotion();
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  // O an ekranda olan değer: animasyon yarıda kesilirse (yeni değer, StrictMode yeniden çalıştırması) buradan sürer.
  const current = useRef(0);

  useEffect(() => {
    if (reducedMotion) {
      const frame = window.requestAnimationFrame(() => setShown(value));
      from.current = value;
      current.current = value;
      return () => window.cancelAnimationFrame(frame);
    }
    const start = performance.now();
    const origin = from.current;
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      current.current = origin + (value - origin) * eased;
      setShown(current.current);
      if (progress < 1) frame = window.requestAnimationFrame(tick);
      else from.current = value;
    };
    frame = window.requestAnimationFrame(tick);
    // Sekme arka plandayken tarayıcı kare çizmez; süre dolunca hedef değer yine de yazılır (0'da kalmaz).
    const settle = window.setTimeout(() => { window.cancelAnimationFrame(frame); current.current = value; from.current = value; setShown(value); }, duration + 150);
    return () => { window.cancelAnimationFrame(frame); window.clearTimeout(settle); from.current = current.current; };
  }, [value, duration, reducedMotion]);

  return (
    <span className={className} style={{ fontVariantNumeric: "tabular-nums" }}>
      <span aria-hidden="true">{format(shown, decimals)}</span>
      <span className="sr-only">{format(value, decimals)}</span>
    </span>
  );
}
