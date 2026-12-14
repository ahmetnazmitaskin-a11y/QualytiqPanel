"use client";

import { useEffect } from "react";

/**
 * Ekran dışındaki bölümlerde sürekli CSS animasyonlarını (kayan şeritler, döngüsel nabız, tarama çizgileri) duraklatır:
 * her `section` görünürlüğe göre `data-offscreen` alır, site.module.css bu işaretle `animation-play-state`'i durdurur.
 * Pil ve işlemci için; görünür içerik ve hareketi azalt tercihi etkilenmez.
 */
export function OffscreenPause() {
  useEffect(() => {
    const sections = document.querySelectorAll<HTMLElement>("#site-main section");
    if (!sections.length || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) entry.target.toggleAttribute("data-offscreen", !entry.isIntersecting);
    }, { rootMargin: "200px 0px" });
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);
  return null;
}
