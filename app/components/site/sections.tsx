"use client";
 

import { ArrowRight, Check, FlaskConical, Minus, ShieldAlert } from "./icons";
import { planComparison, plans } from "@/lib/demo/operations-demo";
import { REVIEW_PLATFORMS } from "@/lib/platforms";
import { NEVER_AUTO, PUBLISH_BEHAVIOR } from "@/lib/site/content";
import { ENGINE_EVIDENCE } from "@/lib/site/evidence";
import { GradientCard, Glass } from "./gradient-card";
import { PlatformLogo } from "./brands";
import { Reveal, SectionHead } from "./primitives";
import { NeverList, RingGauge } from "./widgets";
import site from "./site.module.css";
import styles from "./sections.module.css";

/*
 * Tanıtım sitesinin ortak bölümleri (alt sayfalar ve ana sayfa). Ana sayfaya özel bölümler home.tsx'tedir; bunlar panelin
 * gradyan kart dili, etkileşimli grafikler ve sekmelerle anlatır, metin kısa tutulur.
 */

/* Canlı deneme bölümü (DemoSection) reply-demo.tsx'tedir: seçim kutusu ve motor istemcisiyle birlikte yalnız onu kullanan
   sayfaya (/qualytiq-ai) yüklensin diye bu ortak dosyadan ayrıldı (2026-12-06, performans). */

/* ========================================================== Risk kilidi + kanıt */

export function EvidenceCard() {
  const evidence = ENGINE_EVIDENCE;
  return (
    <GradientCard tone="teal" className={styles.evidence} eyebrow={<><FlaskConical size={14} aria-hidden="true" />{evidence.kind} · {evidence.date}</>}>
      <div className={styles.evidenceMain}>
        <RingGauge value={evidence.accuracy.correct} total={evidence.accuracy.total} label="doğru karar" sub={`${evidence.accuracy.correct}/${evidence.accuracy.total} yorum`} />
        <Glass className={styles.evidenceList}>
          <span><b>{evidence.riskyAutoPublish}</b>riskli yorumda otomatik yayın</span>
          <span><b>{evidence.redLines.caught}/{evidence.redLines.total}</b>kırmızı çizgi yakalandı</span>
          <span><b>{evidence.platformViolations.caught}/{evidence.platformViolations.total}</b>platform ihlali yakalandı</span>
        </Glass>
      </div>
      <p className={styles.evidenceMethod}>{evidence.method}</p>
    </GradientCard>
  );
}

export function RiskGate() {
  return (
    <section className={site.section} aria-labelledby="gate-title">
      <div className={site.container}>
        <SectionHead id="gate-title" eyebrow="Risk kilidi" title="Riskli yorum kapıdan geçmez" />
        <div className={styles.gateGrid}>
          <GradientCard tone="rose" watermark={<ShieldAlert />} eyebrow="Hiçbir modda otomatik değil" title="Sorumlunuza anında haber gider">
            <NeverList items={NEVER_AUTO} />
            <a className={styles.cardLink} href="/yanit-standardi">230 kurallık standart<ArrowRight size={15} aria-hidden="true" /></a>
          </GradientCard>
          <EvidenceCard />
        </div>
      </div>
    </section>
  );
}

/* ============================================================ Entegrasyonlar */

/**
 * Bağlı platformlar. `framed`: tek beyaz kart içinde platform kartları; yalnız logo ve ad (yayın biçimi yazılmaz, Entegrasyonlar
 * sayfası). Varsayılan: ayrı kartlar ve altında yayın biçimi.
 */
export function PlatformGrid({ framed = false }: { framed?: boolean } = {}) {
  const connected = REVIEW_PLATFORMS.filter((platform) => platform.provider !== "trendyol" && platform.provider !== "amazon");
  if (framed) {
    return (
      <Reveal className={styles.platformBoard}>
        <ul className={styles.platformTiles}>
          {connected.map((platform) => (
            <li key={platform.provider}>
              <span className={styles.platformLogo}><PlatformLogo name={platform.name} size={26} /></span>
              <strong>{platform.source}</strong>
            </li>
          ))}
        </ul>
      </Reveal>
    );
  }
  return (
    <ul className={styles.platforms}>
      {connected.map((platform, index) => (
        <Reveal as="li" key={platform.provider} delay={index * 0.04} className={styles.platform}>
          <span className={styles.platformLogo}><PlatformLogo name={platform.name} size={22} /></span>
          <strong>{platform.source}</strong>
          <small data-mode={platform.replies}>{PUBLISH_BEHAVIOR[platform.replies]}</small>
        </Reveal>
      ))}
    </ul>
  );
}

/** Tam karşılaştırma tablosu (fiyatlandırma sayfası). */
export function PlanComparison() {
  const names = plans.map((plan) => plan.name);
  return (
    <div className={styles.compareWrap}>
      <table className={styles.compare}>
        <caption className="sr-only">Paket karşılaştırması</caption>
        <thead><tr><th scope="col">Özellik</th>{names.map((name) => <th key={name} scope="col">{name}</th>)}</tr></thead>
        {planComparison.map((group) => (
          <tbody key={group.group}>
            <tr className={styles.compareGroup}><th scope="rowgroup" colSpan={names.length + 1}>{group.group}</th></tr>
            {group.rows.map((row) => (
              <tr key={row.label}>
                <th scope="row">{row.label}{row.hint ? <small>{row.hint}</small> : null}</th>
                {row.values.map((value, index) => (
                  <td key={index}>{value === true ? <><Check size={16} aria-hidden="true" className={styles.yes} /><span className="sr-only">Var</span></> : value === false ? <><Minus size={16} aria-hidden="true" className={styles.no} /><span className="sr-only">Yok</span></> : value}</td>
                ))}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}

/* ===================================================================== SSS */

