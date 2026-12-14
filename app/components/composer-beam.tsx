"use client";

import { motion } from "motion/react";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { useId } from "react";

/*
  Soru kutusunun kenarı. Boştayken ince, yumuşak bir marka gradyanı durur (kutunun AI girişi olduğunu anlatır);
  üzerine gelince / odaktayken aynı kenar belirginleşir. Sürekli dönen süs hareketi yoktur: hareket yalnız
  durum değişimini (odak) anlatır. Reduced-motion'da geçiş anlıktır.
*/

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

export function ComposerBeam({ active, radius = 15 }: { active: boolean; radius?: number }) {
  const reducedMotion = useReducedMotion();
  const gradientId = useId();

  return (
    <svg className="qov-composer-beam" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#6b6ed8" />
          <stop offset="28%" stopColor="#9a78ff" />
          <stop offset="52%" stopColor="#ff8fc9" />
          <stop offset="74%" stopColor="#ffb86b" />
          <stop offset="100%" stopColor="#55e5d0" />
        </linearGradient>
      </defs>
      {/* Geometri CSS ile verilir (kenarlık kutusu - 2px); ölçüm gerektirmez. */}
      <motion.rect
        x={1}
        y={1}
        rx={radius}
        ry={radius}
        className="qov-composer-beam-rect"
        fill="none"
        stroke={`url(#${gradientId})`}
        initial={false}
        animate={{ opacity: active ? 0.95 : 0.5, strokeWidth: active ? 2 : 1.4 }}
        transition={{ duration: reducedMotion ? 0 : 0.22, ease: EASE_OUT }}
      />
    </svg>
  );
}
