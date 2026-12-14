/* eslint-disable @next/next/no-html-link-for-pages -- tanıtım sitesi sayfaları düz bağlantıyla açılır (site-shell ile aynı). */
import { ArrowRight } from "./icons";
import { Button } from "@/components/ui/button";
import { SiteShell } from "./site-shell";
import site from "./site.module.css";
import styles from "./not-found.module.css";

/*
 * Site 404 (2026-12-06, sadeleştirildi): ekranın ortasında tek vektör sahne, altında kısa başlık ve ana sayfa düğmesi.
 * Sahne: iki "4" arasındaki sıfırın yerinde büyüteç dolaşır, altında kesik bir yol ve yolun kopuk ucu. Hareket yalnız
 * "arıyoruz" anlamı taşır; prefers-reduced-motion'da sahne durağan kalır. Panel adresleri panelin kendi 404 çerçevesindedir.
 */
export function SiteNotFound() {
  return (
    <SiteShell>
      <title>Sayfa bulunamadı — Qualytiq</title>
      <section className={styles.stage} data-header-light="" aria-labelledby="page-title">
        <div className={site.container}>
          <div className={styles.inner}>
            <LostScene />
            <h1 id="page-title" className={styles.title}>Bu sayfayı bulamadık</h1>
            <Button asChild><a href="/">Ana sayfaya dönün<ArrowRight size={16} aria-hidden="true" /></a></Button>
          </div>
        </div>
      </section>
    </SiteShell>
  );
}

function LostScene() {
  return (
    <svg className={styles.scene} viewBox="0 0 480 280" role="img" aria-label="404: büyüteç kaybolan sayfayı arıyor">
      {/* Zemin gölgesi ve kesik yol */}
      <ellipse className={styles.shadow} cx="240" cy="246" rx="150" ry="10" />
      <path className={styles.road} d="M70 222 H190" />
      <path className={styles.road} d="M290 222 H410" />
      <g className={styles.gap}>
        <circle cx="214" cy="222" r="3" />
        <circle cx="240" cy="222" r="3" />
        <circle cx="266" cy="222" r="3" />
      </g>

      {/* Sol ve sağ "4" */}
      <path className={styles.four} d="M112 60 L72 150 H140 M124 112 V190" />
      <path className={styles.four} d="M368 60 L328 150 H396 M380 112 V190" />

      {/* Büyüteç: sıfırın yerinde, hafifçe salınarak arar */}
      <g className={styles.lens}>
        <circle className={styles.lensGlass} cx="240" cy="118" r="44" />
        <circle className={styles.lensRim} cx="240" cy="118" r="44" />
        <path className={styles.lensShine} d="M214 100 A30 30 0 0 1 236 86" />
        <path className={styles.lensHandle} d="M272 150 L298 176" />
        <text className={styles.lensMark} x="240" y="132" textAnchor="middle">?</text>
      </g>

      {/* Yıldız kıvılcımları */}
      <path className={`${styles.spark} ${styles.sparkA}`} d="M180 52 v12 M174 58 h12" />
      <path className={`${styles.spark} ${styles.sparkB}`} d="M316 36 v10 M311 41 h10" />
    </svg>
  );
}
