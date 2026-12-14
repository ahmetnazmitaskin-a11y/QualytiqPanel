"use client";

import { useSyncExternalStore } from "react";
import type { PublicSiteConfig } from "./settings";

/*
 * Sitenin /admin'den yönetilen ayarları (tarayıcı). Her sayfa açılışında ziyaret ucu (app/api/public/visit) yolu kaydeder ve
 * güncel ayarları döndürür; sonuç burada tutulur. Sunucu yanıt vermezse varsayılanlar geçerlidir (site çalışmaya devam eder).
 */

export const DEFAULT_SITE_CONFIG: PublicSiteConfig = { banner: null, qubi: true, contact: true, signup: true, demo: true, replay: false };

let config = DEFAULT_SITE_CONFIG;
const listeners = new Set<() => void>();
let lastPath = "";
const VISIT_KEY = "qualytiq.last-visit";

function apply(next: Partial<PublicSiteConfig>) {
  config = { ...DEFAULT_SITE_CONFIG, ...next };
  listeners.forEach((listener) => listener());
}

/** Sayfa açılışını bildirir ve ayarları yeniler. Aynı yol art arda bildirilmez (yeniden çizim, StrictMode). */
export function recordVisit(path: string) {
  if (typeof window === "undefined" || path === lastPath) return;
  lastPath = path;
  // Aynı sekmede aynı yol 3 sn içinde ikinci kez sayılmaz (çift yükleme, hızlı yenileme); ayarlar yine de alınır.
  let count = true;
  try {
    const [previousPath, previousAt] = (window.sessionStorage.getItem(VISIT_KEY) ?? "").split("|");
    count = !(previousPath === path && Date.now() - Number(previousAt) < 3000);
    window.sessionStorage.setItem(VISIT_KEY, `${path}|${Date.now()}`);
  } catch { /* depolama kapalı: yalnız bellek denetimi */ }
  const params = new URLSearchParams(window.location.search);
  const body = JSON.stringify({ path, referrer: document.referrer, utm: params.get("utm_source") ?? "", locale: document.documentElement.lang.slice(0, 2), count });
  fetch("/api/public/visit", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true, cache: "no-store" })
    .then((response) => (response.ok ? response.json() : null))
    .then((data: Partial<PublicSiteConfig> | null) => { if (data && typeof data === "object" && "qubi" in data) apply(data); })
    .catch(() => { /* çevrimdışı ya da sunucu yok: varsayılanlar */ });
}

export function useSiteConfig() {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => config, () => DEFAULT_SITE_CONFIG);
}
