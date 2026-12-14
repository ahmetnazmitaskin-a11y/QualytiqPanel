"use client";

import { domAnimation, LazyMotion } from "motion/react";
import type { ReactNode } from "react";

/**
 * Hareket özellikleri sağlayıcısı (2026-12-06, performans). Site bileşenleri tam `motion.*` yerine hafif `m.*` kullanır;
 * animasyon, hover/tap ve görünüme girme özellikleri burada bir kez yüklenir (`domAnimation`). Layout/sürükleme
 * özellikleri sitede kullanılmaz; bu sayede hareket kütüphanesinin site payı ~%30 küçülür. Kök layout'ta durduğu için
 * paneldeki `m.*` bileşenleri de çalışır; panelin `motion.*` bileşenleri kendi özelliklerini taşımaya devam eder.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return <LazyMotion features={domAnimation}>{children}</LazyMotion>;
}
