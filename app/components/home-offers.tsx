"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cycleTotal } from "@/lib/billing/cycles";
import { EXTRA_USER_PRICE, formatUsd, plans } from "@/lib/demo/operations-demo";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import styles from "./home-offers.module.css";

/*
 * Ana sayfa fırsat şeridi (2026-12-10, kullanıcı kararı): selamlamanın üstünde tek kart, oklarla 5 fırsat arasında geçilir.
 * Yalnız gerçekten var olan avantajlar gösterilir (uzun dönem hediye ayları, paket hakları, ek kullanıcı, Enterprise);
 * uydurma kampanya ya da süreli indirim yoktur. Otomatik dönmez. 2026-12-11: kapatma düğmesi kaldırıldı, kart yüksekliği
 * sabit, geçiş yana kayma; tonlar yalnız mor ve siyah aileden (yeşil/mavi yok).
 */

const pro = plans.find((plan) => plan.id === "pro")!;
const growth = plans.find((plan) => plan.id === "growth")!;
const proBiennial = cycleTotal(pro, "biennial");
const growthYearly = cycleTotal(growth, "yearly");
const pct = (paid: number, full: number) => Math.round((1 - paid / full) * 100);

type Offer = { id: string; tone: string; badge: string; text: string; cta: string; href: string; old?: string; price?: string; unit?: string; kicker: string; big: string; foot: string };

const OFFERS: Offer[] = [
  { id: "biennial", tone: "midnight", badge: "6 ay hediye", text: "Pro'yu 2 yıllık alın, 24 ayın yalnız 18'ini ödeyin. Rakip analizi, yıllık ROI raporu ve aylık 2.000 AI yanıtı dahil.",
    cta: "Fırsattan yararlan", href: "/dashboard/billing?target=pro&cycle=biennial", old: formatUsd(pro.monthly), price: formatUsd(Math.round((proBiennial / 24) * 100) / 100), unit: "/ay",
    kicker: "2 yıllık ödemede", big: `%${pct(proBiennial, pro.monthly * 24)}`, foot: "tasarruf" },
  { id: "yearly", tone: "violet", badge: "2 ay hediye", text: "Growth'u yıllık alın, 12 ayın 10'unu ödeyin. 3 kullanıcı, 3 şube ve aylık analizlerle ekibinizle birlikte çalışın.",
    cta: "Fırsattan yararlan", href: "/dashboard/billing?target=growth&cycle=yearly", old: formatUsd(growth.monthly), price: formatUsd(Math.round((growthYearly / 12) * 100) / 100), unit: "/ay",
    kicker: "yıllık ödemede", big: `%${pct(growthYearly, growth.monthly * 12)}`, foot: "tasarruf" },
  { id: "pro", tone: "pro", badge: "En kapsamlı paket", text: "Pro ile AI trend tespiti, SEO önerileri ve 10 rakibe kadar karşılaştırma açılır; 5 şubeyi tek panelden yönetin.",
    cta: "Planları incele", href: "/dashboard/billing/plans", price: formatUsd(pro.monthly), unit: "/ay",
    kicker: "aylık", big: "2.000", foot: "AI yanıt" },
  { id: "seats", tone: "ink", badge: "Ekibinizi büyütün", text: "Paketinizi değiştirmeden ekibinize kullanıcı ekleyin; ücret aylık aboneliğinize eklenir, istediğiniz zaman azaltırsınız.",
    cta: "Ek kullanıcı al", href: "/dashboard/team?seats=1", price: formatUsd(EXTRA_USER_PRICE), unit: "/kullanıcı · ay",
    kicker: "kişi başı", big: formatUsd(EXTRA_USER_PRICE).replace(" USD", ""), foot: "USD / ay" },
  { id: "enterprise", tone: "enterprise", badge: "Kurumsal", text: "Zincir, franchise ve otel grupları için sınırsız şube ve kullanıcı, SLA, özel entegrasyon ve API erişimi.",
    cta: "Teklif alın", href: "/dashboard/billing/enterprise",
    kicker: "sınırsız", big: "∞", foot: "şube ve kullanıcı" },
];

export function HomeOffers() {
  const reducedMotion = useReducedMotion();
  const [[index, direction], setPage] = useState<[number, number]>([0, 1]);
  const offer = OFFERS[index];
  const go = (step: number) => setPage(([current]) => [(current + step + OFFERS.length) % OFFERS.length, step]);

  return (
    <section className={styles.offers} aria-roledescription="carousel" aria-label="Fırsatlar">
      <AnimatePresence mode="popLayout" initial={false} custom={direction}>
        <motion.div
          key={offer.id}
          className={styles.slide}
          data-tone={offer.tone}
          role="group"
          aria-roledescription="slide"
          aria-label={`${index + 1} / ${OFFERS.length}`}
          initial={reducedMotion ? { opacity: 0 } : { x: `${direction * 100}%` }}
          animate={reducedMotion ? { opacity: 1 } : { x: "0%" }}
          exit={reducedMotion ? { opacity: 0 } : { x: `${direction * -100}%` }}
          transition={{ duration: reducedMotion ? 0.12 : 0.42, ease: [0.32, 0.72, 0, 1] }}
        >
          <div className={styles.copy}>
            <span className={styles.badge}><Sparkles size={13} aria-hidden="true" />{offer.badge}</span>
            <p className={styles.text}>{offer.text}</p>
            <div className={styles.actions}>
              <Button asChild className={styles.cta}><Link href={offer.href}>{offer.cta}</Link></Button>
              {offer.price ? <p className={styles.price}>{offer.old ? <s>{offer.old}</s> : null}<b>{offer.price}</b> {offer.unit}</p> : null}
            </div>
          </div>
          <div className={styles.figure} aria-hidden="true">
            <span>{offer.kicker}</span>
            <b>{offer.big}</b>
            <span>{offer.foot}</span>
          </div>
        </motion.div>
      </AnimatePresence>
      <div className={styles.pager}>
        <Button type="button" variant="ghost" size="icon" onClick={() => go(-1)} aria-label="Önceki fırsat"><ChevronLeft size={16} aria-hidden="true" /></Button>
        <span aria-live="polite">{index + 1}/{OFFERS.length}</span>
        <Button type="button" variant="ghost" size="icon" onClick={() => go(1)} aria-label="Sonraki fırsat"><ChevronRight size={16} aria-hidden="true" /></Button>
      </div>
    </section>
  );
}
