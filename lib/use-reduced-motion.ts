"use client";

import { useSyncExternalStore } from "react";

/*
 * Hydration güvenli "hareketi azalt" tercihi.
 * motion/react'in useReducedMotion'u sunucuda null, tarayıcıda ilk render'da gerçek değeri döndürür;
 * bu değer JSX dalını veya initial stilini değiştirdiğinde sunucu/istemci HTML'i ayrışır (React #418).
 * Burada hydration render'ı sunucu değeriyle (false) yapılır, ardından gerçek tercihe geçilir.
 */

const QUERY = "(prefers-reduced-motion: reduce)";

function subscribe(onChange: () => void) {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const media = window.matchMedia(QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

const getSnapshot = () => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia(QUERY).matches : false);
const getServerSnapshot = () => false;

export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
