"use client";

import { AnimatePresence, m, useInView } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { NEVER_AUTO } from "@/lib/site/content";
import { ENGINE_EVIDENCE } from "@/lib/site/evidence";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { CardIn, CountUp, EASE, PlatformMark, SectionTitle, Stars } from "./home-kit";
import { GradientCard, Glass } from "./gradient-card";
import { RingGauge } from "./widgets";
import { ArrowRight, BellRing, FlaskConical, Lock, LoaderCircle, ShieldCheck } from "./icons";
import site from "./site.module.css";
import styles from "./gate.module.css";
import { useT } from "./i18n";

/*
 * "Riskli yorum kapıdan geçmez": fiyat kartıyla aynı yapıda tek beyaz kart. Solda başlık, hiçbir modda otomatik yayınlanmayan
 * konular ve yanıt standardı bağlantısı; sağda tek bir temsilî yorumun kilitlenişi: yorum okunur, riskli ifade işaretlenir,
 * altında "Kilitlendi" kararı ve sorumluya giden haber belirir. Görünür kaldıkça üç örnek sırayla değişir; hareketi azaltınca ilk
 * örnek kilitli hâliyle durur. Kartın altında ölçülmüş kanıt (sentetik iç test).
 */

type Example = { name: string; platform: string; stars: number; text: string; match: string; risk: string };
const EXAMPLES: Example[] = [
  { name: "Kaan Demir", platform: "Google", stars: 1, text: "Yemekten sonra midem bulandı, hijyen kontrol edilmeli.", match: "midem bulandı", risk: "Gıda güvenliği" },
  { name: "Selin Ak", platform: "Booking.com", stars: 1, text: "Avukatımla görüşeceğim, ücretin tamamını iade edin.", match: "Avukatımla görüşeceğim", risk: "Hukuki süreç" },
  { name: "Mert Yalın", platform: "Google", stars: 2, text: "Garson telefon numaramı başka bir masaya verdi.", match: "telefon numaramı", risk: "Kişisel veri" },
];
const SCAN_MS = 1300;
const HOLD_MS = 3200;

export function RiskGate() {
  const t = useT();
  const evidence = ENGINE_EVIDENCE;
  return (
    <section id="risk-kapisi" className={site.section} aria-labelledby="gate-title">
      <div className={site.container}>
        <SectionTitle id="gate-title" eyebrow={t("Kırmızı çizgiler yakından")} title={t("Riskli yorum kapıdan geçmez")} lead={t("Sağlık, hukuk, tehdit ve kişisel veri içeren yorumlarda kural kodla işler; sorumlunuza anında haber gider.")} />
        <CardIn className={styles.card}>
          <div className={styles.intro}>
            <div className={styles.never}>
              <p><Lock size={14} weight="bold" aria-hidden="true" />{t("Hiçbir modda otomatik yayınlanmaz")}</p>
              {/* Yoğun liste yerine en sık dört konu; kalanlar istenince açılır. */}
              <ul>{NEVER_AUTO.slice(0, 4).map((item) => <li key={item}>{t(item)}</li>)}</ul>
              <MoreTopics />
            </div>
            <a className={site.textLink} href="/yanit-standardi">{t("230 kurallık yanıt standardı")}<ArrowRight size={15} aria-hidden="true" /></a>
          </div>
          <LockDemo />
          <GradientCard tone="teal" className={styles.proof} eyebrow={<><FlaskConical size={14} aria-hidden="true" />{t(evidence.kind)} · {t(evidence.date)}</>} watermark={<ShieldCheck />}>
            <div className={styles.proofMain}>
              <RingGauge value={evidence.accuracy.correct} total={evidence.accuracy.total} label={t("doğru karar")} sub={`${evidence.accuracy.correct}/${evidence.accuracy.total} ${t("senaryo")}`} format={(n) => (t.locale === "de" ? `${n} %` : t.locale === "en" ? `${n}%` : `%${n}`)} />
            </div>
            <p className={styles.method}>{t(evidence.method)}</p>
          </GradientCard>
          <GradientCard tone="violet" className={styles.proof} watermark={<Lock />}>
              <dl className={styles.stats}>
                <Glass className={styles.stat}><dd>{evidence.riskyAutoPublish === 0 ? <span className={styles.none}><Lock size={20} weight="bold" aria-hidden="true" />{t("Hiç")}</span> : evidence.riskyAutoPublish}</dd><dt>{t("riskli yorumda otomatik yayın")}</dt></Glass>
                <Glass className={styles.stat}><dd><CountUp value={evidence.redLines.caught} />/{evidence.redLines.total}</dd><dt>{t("kırmızı çizgi yakalandı")}</dt></Glass>
                <Glass className={styles.stat}><dd><CountUp value={evidence.platformViolations.caught} />/{evidence.platformViolations.total}</dd><dt>{t("platform ihlali yakalandı")}</dt></Glass>
              </dl>
          </GradientCard>
        </CardIn>
      </div>
    </section>
  );
}

/** "+4 konu daha": kalan konular yükseklik animasyonuyla açılır; satırlar sırayla belirir. Hareketi azaltınca anında açılır. */
function MoreTopics() {
  const t = useT();
  const reducedMotion = useReducedMotion();
  const [open, setOpen] = useState(false);
  const rest = NEVER_AUTO.slice(4);
  return (
    <div className={styles.more}>
      <button type="button" className={styles.moreButton} aria-expanded={open} aria-controls="gate-more" onClick={() => setOpen((value) => !value)}>{t("+4 konu daha")}</button>
      <AnimatePresence initial={false}>
        {open ? (
          <m.ul id="gate-more" key="more" className={styles.moreList} initial={reducedMotion ? false : { height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={reducedMotion ? undefined : { height: 0, opacity: 0 }} transition={{ duration: 0.32, ease: EASE }}>
            {rest.map((item, index) => (
              <m.li key={item} initial={reducedMotion ? false : { opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.25, ease: EASE, delay: reducedMotion ? 0 : 0.08 + index * 0.05 }}>{t(item)}</m.li>
            ))}
          </m.ul>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/** Sağdaki örnek: tek yorum, tek karar. Önce "İnceleniyor", sonra eşleşen ifade işaretlenir ve kilit kararı gelir. */
function LockDemo() {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();
  const visible = useInView(ref, { amount: 0.4 });
  const [index, setIndex] = useState(0);
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    if (reducedMotion) { const frame = requestAnimationFrame(() => { setIndex(0); setLocked(true); }); return () => cancelAnimationFrame(frame); }
    if (!visible) return;
    let timer = 0;
    const step = () => {
      setLocked(true);
      timer = window.setTimeout(() => {
        setLocked(false);
        setIndex((value) => (value + 1) % EXAMPLES.length);
        timer = window.setTimeout(step, SCAN_MS);
      }, HOLD_MS);
    };
    timer = window.setTimeout(step, SCAN_MS);
    return () => window.clearTimeout(timer);
  }, [visible, reducedMotion]);

  const example = t.deep(EXAMPLES[index]);
  return (
    <div ref={ref} className={styles.demo} aria-hidden="true">
      <div className={styles.demoHead}>
        <span><ShieldCheck size={15} weight="bold" />{t("Risk kapısı · temsilî örnek")}</span>
        <span className={styles.pager}>{EXAMPLES.map((item, dot) => <i key={item.name} data-on={dot === index || undefined} />)}</span>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <m.div key={example.name} className={styles.review} initial={reducedMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={reducedMotion ? undefined : { opacity: 0, y: -6 }} transition={{ duration: 0.25, ease: EASE }}>
          <span className={styles.reviewHead}><PlatformMark name={example.platform} size={14} /><b>{example.name}</b><Stars value={example.stars} size={11} /></span>
          <p><Mark text={example.text} match={example.match} on={locked} /></p>
          <span className={styles.status} data-locked={locked || undefined}>
            {locked ? <><Lock size={12} weight="bold" />{example.risk}</> : <><LoaderCircle size={12} weight="bold" className={styles.spin} />{t("İnceleniyor")}</>}
          </span>
        </m.div>
      </AnimatePresence>

      <div className={styles.decision} data-locked={locked || undefined}>
        <i>{locked ? <BellRing size={16} weight="fill" /> : <ShieldCheck size={16} weight="bold" />}</i>
        <span>
          <b>{locked ? t("Kilitlendi · {risk}", { risk: example.risk }) : t("Karar kodla verilir")}</b>
          <small>{t(locked ? "Yanıt yazılmaz; Ayşe Yılmaz (şube müdürü) bilgilendirildi." : "Riskli sınıf eşleşirse otomatik yayın açık olsa bile yorum yayınlanmaz.")}</small>
        </span>
      </div>
    </div>
  );
}

function Mark({ text, match, on }: { text: string; match: string; on: boolean }) {
  const at = text.indexOf(match);
  if (at < 0) return <>{text}</>;
  return <>{text.slice(0, at)}<mark data-on={on || undefined}>{match}</mark>{text.slice(at + match.length)}</>;
}
