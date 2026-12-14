"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import s from "./illustrations.module.css";

/**
 * Çizim kabı: sahne önce bitmiş hâliyle görünür (animasyon yok, temel stil son hâldir). Ekrana girdikten 2 sn sonra
 * `data-play` eklenir ve animasyon en baştan oynar, sonra döngüde sürer. Hareketi azalt tercihinde hiç oynamaz (CSS).
 */
export function PlaySvg({ w, h, className = s.art, children }: { w: number; h: number; className?: string; children: ReactNode }) {
  const ref = useRef<SVGSVGElement>(null);
  const [play, setPlay] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node || play) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const start = () => { timer ??= setTimeout(() => setPlay(true), 2000); };
    if (!("IntersectionObserver" in window)) { start(); return () => clearTimeout(timer); }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) { start(); observer.disconnect(); }
    }, { threshold: 0.3 });
    observer.observe(node);
    return () => { observer.disconnect(); clearTimeout(timer); };
  }, [play]);
  return (
    <svg ref={ref} className={className} data-play={play || undefined} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}
