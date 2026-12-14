"use client";
 

import { m } from "motion/react";
import type { ReactNode } from "react";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import styles from "./site.module.css";
import { SectionTitle } from "./home-kit";

const EASE = [0.23, 1, 0.32, 1] as const;

/** Bölüm girişinde 320 ms fade-up (DESIGN › Hareket); hareketi azalt tercihinde anlık. */
export function Reveal({ children, delay = 0, className, as = "div", tone }: { children: ReactNode; delay?: number; className?: string; as?: "div" | "li" | "article" | "section"; tone?: string }) {
  const reducedMotion = useReducedMotion();
  const Component = m[as];
  return (
    <Component className={className} data-tone={tone} initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-60px" }} transition={{ duration: reducedMotion ? 0 : 0.42, ease: EASE, delay: reducedMotion ? 0 : delay }}>
      {children}
    </Component>
  );
}

/** Alt sayfa adıyla bölüm başlığı: ana sayfanın SectionTitle bileşeninin aynısıdır (tek standart). */
export function SectionHead({ eyebrow, title, lead, center = false, ink = false, id }: { eyebrow?: string; title: ReactNode; lead?: ReactNode; center?: boolean; ink?: boolean; id?: string }) {
  return <SectionTitle id={id} title={title} lead={lead} eyebrow={eyebrow} center={center} ink={ink} />;
}

export type HeroTone = "light" | "split" | "stage" | "editorial" | "sheet" | "document" | "status";
export type HeroFact = { value: string; label: string };

/** Hero altındaki doğrulanmış bilgi şeridi (sayı + etiket). */
function HeroFacts({ facts }: { facts?: HeroFact[] }) {
  if (!facts?.length) return null;
  return (
    <dl className={styles.heroFacts}>
      {facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}
    </dl>
  );
}

/**
 * Alt sayfa hero'su (tek bileşen, dört düzen — 2026-12-05, üçüncü tur). Hepsi açık kanvastadır (data-header-light);
 * koyu yüzey yalnız sayfa içindeki ara bölümlerdedir (InkFeature, kapanış bandı).
 * - `light` (varsayılan): `visual` verilirse solda görsel; `center` ortalar. Çözümler ve Fiyatlandırma.
 * - `split`: solda metin, sağda çerçeveli animasyonlu çizim (`art`), altta bilgi şeridi.
 * - `stage`: ortalı metin, altında geniş sahne paneli (`art`) ve bilgi şeridi.
 * - `editorial`: tam genişlikte büyük başlık; altta solda açıklama + eylemler, sağda bilgi şeridi ya da `aside` (ör. Yardım araması).
 * - `document`: solda belge başlığı, sağda etkileşimli özet (`aside`, ör. Şeffaflık "Kısaca" listesi; gizlenmez).
 * - `status`: durum kartı; `state` rengi taşır (ok/incident/maintenance/unknown), `visual` soldaki durum işareti, role=status.
 */
export function PageHero({ eyebrow, title, lead, center = false, visual, tone = "light", art, aside, state, facts, children }: { eyebrow: string; title: ReactNode; lead?: ReactNode; center?: boolean; visual?: ReactNode; tone?: HeroTone; art?: ReactNode; aside?: ReactNode; state?: string; facts?: HeroFact[]; children?: ReactNode }) {
  if (tone === "editorial") {
    return (
      <section className={`${styles.hero} ${styles.pageHero} ${styles.editorialHero}`} data-header-light="" aria-labelledby="page-title">
        <div className={styles.container}>
          <p className={styles.eyebrow}>{eyebrow}</p>
          <h1 id="page-title" className={styles.editorialTitle}>{title}</h1>
          <div className={styles.editorialRow}>
            <div className={styles.heroCopy}>
              <p className={styles.heroLead}>{lead}</p>
              {children}
            </div>
            {aside ?? <HeroFacts facts={facts} />}
          </div>
        </div>
      </section>
    );
  }
  const copy = (
    <div className={styles.heroCopy}>
      <p className={styles.eyebrow}>{eyebrow}</p>
      <h1 id="page-title">{title}</h1>
      {lead ? <p className={styles.heroLead}>{lead}</p> : null}
      {children}
    </div>
  );
  if (tone === "document") {
    return (
      <section className={`${styles.hero} ${styles.pageHero}`} data-header-light="" aria-labelledby="page-title">
        <div className={styles.container}>
          <div className={styles.documentHeroGrid}>{copy}{aside}</div>
        </div>
      </section>
    );
  }
  if (tone === "status") {
    return (
      <section className={`${styles.hero} ${styles.pageHero}`} data-header-light="" aria-labelledby="page-title">
        <div className={styles.container}>
          <div className={styles.statusHeroCard} data-state={state} role="status">{visual}{copy}</div>
        </div>
      </section>
    );
  }
  if (tone === "split") {
    return (
      <section className={`${styles.hero} ${styles.pageHero} ${styles.splitHero}`} data-header-light="" aria-labelledby="page-title">
        <div className={styles.container}>
          <div className={styles.splitHeroGrid}>
            {copy}
            <figure className={styles.heroFigure} aria-hidden="true">{art}</figure>
          </div>
          <HeroFacts facts={facts} />
        </div>
      </section>
    );
  }
  if (tone === "sheet") {
    // Kural defteri: sağda çizgili kâğıt yaprak hero tabanına iner, alttaki pencere onu örter.
    return (
      <section className={`${styles.hero} ${styles.pageHero} ${styles.sheetHero}`} data-header-light="" aria-labelledby="page-title">
        <div className={styles.container}>
          <div className={styles.sheetGrid}>
            {copy}
            <figure className={styles.sheetFigure} aria-hidden="true">{art}</figure>
          </div>
        </div>
      </section>
    );
  }
  if (tone === "stage") {
    return (
      <section className={`${styles.hero} ${styles.pageHero} ${styles.stageHero}`} data-header-light="" aria-labelledby="page-title">
        <div className={styles.container}>
          {copy}
          <figure className={styles.stagePanel} aria-hidden="true">{art}</figure>
          <HeroFacts facts={facts} />
        </div>
      </section>
    );
  }
  return (
    <section className={`${styles.hero} ${styles.pageHero} ${center ? styles.pageHeroCentered : ""}`} data-header-light="" aria-labelledby="page-title">
      <div className={`${styles.container} ${visual ? styles.pageHeroSplit : ""}`}>
        {visual}
        {copy}
        {facts?.length ? <HeroFacts facts={facts} /> : null}
      </div>
    </section>
  );
}

/**
 * Büyük koyu kart (2026-12-05): sayfayı kenardan kenara kaplayan mürekkep kart; bir yanda başlık, açıklama ve maddeler, öbür
 * yanda animasyonlu çizim (`art`). Açık kanvas arasında kontrast ve ritim için; sayfa başına en fazla bir tane.
 */
export function InkFeature({ id, eyebrow, title, lead, art, points, reverse = false, children }: { id: string; eyebrow?: string; title: ReactNode; lead: ReactNode; art?: ReactNode; points?: string[]; reverse?: boolean; children?: ReactNode }) {
  return (
    <section className={`${styles.ink} ${styles.inkFeature}`} data-reverse={reverse || undefined} aria-labelledby={id}>
      <div className={styles.inkFeatureCopy}>
        {eyebrow ? <p className={styles.eyebrow}>{eyebrow}</p> : null}
        <h2 id={id} className={styles.h2}>{title}</h2>
        <p className={styles.lead}>{lead}</p>
        {points?.length ? (
          <ul className={styles.inkPoints}>
            {points.map((point) => <li key={point}><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>{point}</li>)}
          </ul>
        ) : null}
        {children}
      </div>
      <div className={styles.inkFeatureArt} aria-hidden="true">{art}</div>
    </section>
  );
}

/** Kanvas penceresi: hero'nun altında yuvarlak köşeyle başlayan içerik alanı. */
export function Window({ children }: { children: ReactNode }) {
  return <div className={styles.window}>{children}</div>;
}

