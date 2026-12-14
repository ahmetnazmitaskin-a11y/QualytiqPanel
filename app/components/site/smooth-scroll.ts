"use client";

import { useEffect } from "react";

/*
 * Tanıtım sitesinin yumuşak tekerlek kaydırması: fare tekerleği adımlarını hedef konuma biriktirir ve sayfayı oraya zaman
 * tabanlı bir yaklaşımla (üstel yumuşatma) taşır. Yalnız ince işaretçili (fare/izleme yüzeyi) cihazlarda çalışır; dokunmatik,
 * klavye, kaydırma çubuğu, bağlantı atlamaları ve iç kaydırılabilir alanlar yerel davranışta kalır. Hareketi azalt
 * tercihinde, Ctrl + tekerlek (yakınlaştırma) ve yatay kaydırmada devreye girmez.
 */

const TAU = 130; // ms; büyüdükçe kaydırma daha uzun süzülür.
/* Tekerlek adımı sayfayı doğrudan 1:1 itmez: tek bir küçük tekerlek hareketi yapışkan sahneleri (hero, Nasıl çalışır, motor)
   bir anda geçiriyordu. Adım %80'e indirilir ve olay başına en çok 140 px ile sınırlanır; biriken hedef de görünümün en
   fazla %60'ı kadar öndedir, yani hızlı çevirmede sayfa fırlamaz. */
const WHEEL_GAIN = 0.8;
const STEP_MAX = 140;
const LEAD_MAX = 0.6;

function canScrollInside(start: EventTarget | null, deltaY: number) {
  let element = start instanceof Element ? start : null;
  while (element && element !== document.body && element !== document.documentElement) {
    if (element instanceof HTMLElement) {
      if (element.dataset.nativeScroll !== undefined) return true;
      const { overflowY } = getComputedStyle(element);
      if ((overflowY === "auto" || overflowY === "scroll") && element.scrollHeight > element.clientHeight + 1) {
        if (deltaY < 0 ? element.scrollTop > 0 : element.scrollTop + element.clientHeight < element.scrollHeight - 1) return true;
      }
    }
    element = element.parentElement;
  }
  return false;
}

export function useSmoothWheel() {
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const fine = window.matchMedia("(pointer: fine)");
    if (reduce.matches || !fine.matches) return;

    let target = window.scrollY;
    let current = target;
    let frame = 0;
    let last = 0;
    let expected = -1;

    const max = () => document.documentElement.scrollHeight - window.innerHeight;
    const stop = () => { window.cancelAnimationFrame(frame); frame = 0; };
    const tick = (now: number) => {
      const dt = Math.min(64, now - (last || now - 16));
      last = now;
      current += (target - current) * (1 - Math.exp(-dt / TAU));
      if (Math.abs(target - current) < 0.4) current = target;
      expected = current;
      window.scrollTo({ top: current, behavior: "instant" });
      frame = current === target ? 0 : window.requestAnimationFrame(tick);
    };

    const onWheel = (event: WheelEvent) => {
      if (event.defaultPrevented || event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      if (document.documentElement.style.overflow === "hidden" || reduce.matches) return;
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1);
      if (canScrollInside(event.target, delta)) return;
      event.preventDefault();
      if (!frame) { target = current = window.scrollY; last = 0; }
      const step = Math.max(-STEP_MAX, Math.min(STEP_MAX, delta * WHEEL_GAIN));
      const lead = window.innerHeight * LEAD_MAX;
      target = Math.min(max(), Math.max(0, Math.min(current + lead, Math.max(current - lead, target + step))));
      if (!frame) frame = window.requestAnimationFrame(tick);
    };
    // Klavye, kaydırma çubuğu ya da bağlantı atlaması gibi dış kaydırmalarda hedef sayfanın gerçek konumuna eşitlenir.
    const onScroll = () => {
      if (frame && Math.abs(window.scrollY - expected) < 3) return;
      stop();
      target = current = window.scrollY;
    };

    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      stop();
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);
}
