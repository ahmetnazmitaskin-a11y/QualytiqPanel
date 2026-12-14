"use client";

import { ArrowRight, Gift } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { HEADER_PROMO } from "@/lib/billing/promo";

/*
 * Üst bar kampanya bandı: logonun yanından hesap alanına kadar uzanan mor gradyan şerit. Ortada hediye kredi kapsülü; davet çipi logonun yanında (HeaderInvite)
 * ve (tarih verilmişse) geri sayım. Sayaç yalnız metindir; hareket yoktur. İlk boyamada sunucuyla aynı kalsın diye istemcide başlar.
 */

function useRemaining(endsAt: string | null) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (!endsAt) return;
    const tick = () => setNow(Date.now());
    tick();
    const timer = window.setInterval(tick, 30_000);
    return () => window.clearInterval(timer);
  }, [endsAt]);
  if (!endsAt || now === null) return null;
  const left = new Date(endsAt).getTime() - now;
  if (!(left > 0)) return null;
  const minutes = Math.floor(left / 60_000);
  return { days: Math.floor(minutes / 1440), hours: Math.floor((minutes % 1440) / 60), minutes: minutes % 60 };
}

/** Davet çipi: logonun hemen yanında, siyah-mor premium gradyan (bandın solma maskesinden etkilenmesin diye bant dışında). */
export function HeaderInvite() {
  return <Link href={HEADER_PROMO.invite.href} className="header-promo-invite"><Gift size={15} aria-hidden="true" />{HEADER_PROMO.invite.label}</Link>;
}

/**
 * Qubi açıkken bandın aşağı uzayan parçası (shell-frame.css › .header-promo::after) boşluğa hizalanır (2026-12-14).
 * Kabuğun sağ kenarının banda göre konumu ölçülür (--qubi-band-end); kama konumunu CSS bundan ve canlanan --qubi-w'dan hesaplar.
 */
function useQubiSeam(band: HTMLDivElement | null) {
  useEffect(() => {
    if (!band) return;
    const shell = band.closest<HTMLElement>(".dashboard-shell");
    if (!shell) return;
    const update = () => {
      band.style.setProperty("--qubi-band-end", `${Math.round(shell.getBoundingClientRect().right - band.getBoundingClientRect().left)}px`);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(band);
    window.addEventListener("resize", update);
    return () => { observer.disconnect(); window.removeEventListener("resize", update); };
  }, [band]);
}

export function HeaderPromo() {
  const remaining = useRemaining(HEADER_PROMO.endsAt);
  const [band, setBand] = useState<HTMLDivElement | null>(null);
  useQubiSeam(band);
  return (
    <div ref={setBand} className="header-promo" role="region" aria-label="Kampanyalar">
      <Link href={HEADER_PROMO.offer.href} className="header-promo-offer">
        <b>{HEADER_PROMO.offer.badge}</b>
        <span>{HEADER_PROMO.offer.text}</span>
        {remaining ? <time dateTime={HEADER_PROMO.endsAt ?? undefined} aria-label={`Kampanyanın bitmesine ${remaining.days} gün ${remaining.hours} saat ${remaining.minutes} dakika kaldı`}>{remaining.days}g {remaining.hours}s {remaining.minutes}d</time> : null}
        <ArrowRight size={15} aria-hidden="true" />
      </Link>
    </div>
  );
}
