"use client";

import { useEffect, useRef, type MouseEvent } from "react";
import styles from "./qubi.module.css";

/*
 * Qubi — Qualytiq maskotu (2026-12-11, kullanıcı referansı). Vektör çizim: menekşe → mor gradyanlı yumuşak köşeli kare,
 * üstten ışık ve iki beyaz oval göz. Gözler fare imlecini izler (en fazla 2,4 birim kayar); üstüne gelince göz kırpar ve
 * hafifçe büyür, tıklayınca yaylanarak zıplar. reduced-motion'da göz takibi ve animasyonlar kapalıdır.
 * Gradyan kimlikleri sabittir: her örnekte aynı tanım olduğu için tekrar eden kimlik zararsızdır ve SSR/istemci HTML'i aynı kalır.
 */
const MAX_SHIFT = 2.4;

export function Qubi({ size = 24, className, title }: { size?: number; className?: string; title?: string }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const eyesRef = useRef<SVGGElement>(null);

  useEffect(() => {
    const svg = svgRef.current;
    const eyes = eyesRef.current;
    if (!svg || !eyes || typeof window === "undefined") return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let pointer: { x: number; y: number } | null = null;
    const update = () => {
      frame = 0;
      if (!pointer || reduced.matches) return;
      const box = svg.getBoundingClientRect();
      if (!box.width) return;
      const dx = pointer.x - (box.left + box.width / 2);
      const dy = pointer.y - (box.top + box.height / 2);
      const distance = Math.hypot(dx, dy) || 1;
      // Yakındaki imleçte gözler az, uzaktakinde tam kayar.
      const reach = Math.min(1, distance / 240);
      eyes.style.transform = `translate(${((dx / distance) * MAX_SHIFT * reach).toFixed(2)}px, ${((dy / distance) * MAX_SHIFT * reach).toFixed(2)}px)`;
    };
    const onMove = (event: PointerEvent) => {
      pointer = { x: event.clientX, y: event.clientY };
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => { window.removeEventListener("pointermove", onMove); if (frame) window.cancelAnimationFrame(frame); };
  }, []);

  // Tıklamada zıplama: sınıf kaldırılıp yeniden eklenerek animasyon her tıklamada baştan oynar.
  const bounce = (event: MouseEvent<SVGSVGElement>) => {
    const node = event.currentTarget;
    node.classList.remove(styles.jump);
    void node.getBoundingClientRect();
    node.classList.add(styles.jump);
  };

  return (
    <svg ref={svgRef} className={`${styles.qubi} ${className ?? ""}`} width={size} height={size} style={{ width: size, height: size }} viewBox="0 0 48 48" role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} onPointerDown={bounce} onAnimationEnd={(event) => event.currentTarget.classList.remove(styles.jump)}>
      <defs>
        <linearGradient id="qubi-v2-body" x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#5a63f2" />
          <stop offset="0.55" stopColor="#6d4ff0" />
          <stop offset="1" stopColor="#a24ce8" />
        </linearGradient>
        <radialGradient id="qubi-v2-glow" cx="16" cy="12" r="30" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff" stopOpacity="0.38" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="qubi-v2-shade" cx="34" cy="40" r="22" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#3a1784" stopOpacity="0.35" />
          <stop offset="1" stopColor="#3a1784" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g className={styles.body}>
        <rect x="3" y="3" width="42" height="42" rx="14" fill="url(#qubi-v2-body)" />
        <rect x="3" y="3" width="42" height="42" rx="14" fill="url(#qubi-v2-shade)" />
        <rect x="3" y="3" width="42" height="42" rx="14" fill="url(#qubi-v2-glow)" />
        <rect x="3.5" y="3.5" width="41" height="41" rx="13.5" fill="none" stroke="#fff" strokeOpacity="0.28" />
        <g ref={eyesRef} className={styles.track}>
          <g className={styles.eyes}>
            <ellipse cx="18.5" cy="23" rx="3.3" ry="4.8" fill="#fff" />
            <ellipse cx="29.5" cy="23" rx="3.3" ry="4.8" fill="#fff" />
          </g>
        </g>
      </g>
    </svg>
  );
}
