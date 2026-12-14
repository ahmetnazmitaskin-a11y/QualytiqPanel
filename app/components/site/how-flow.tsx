"use client";

import { animate, AnimatePresence, m, useInView, useMotionValue, useMotionValueEvent, useScroll, useTransform, type MotionValue } from "motion/react";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { HOW_STEPS } from "@/lib/site/content";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { PlatformLogo } from "./brands";
import { Avatar, EASE, RevealWords, ScaledStage, Stars, kitClasses as kit, span, useMedia } from "./home-kit";
import { ArrowRight, Bell, Check, CheckCheck, CursorClick, Lock, PenLine, ShieldAlert, Sparkles } from "./icons";
import styles from "./how.module.css";
import { useT } from "./i18n";

/*
 * "Yorum gelir. Yanıt hazır. Karar sizin." — masaüstünde bölüm sabitlenir; sol sütunda dört bölüm, sağda mürekkep sahne.
 * Bölüm etkinleşince sahnesi kendiliğinden en çok 3 sn'de baştan sona oynar; kaydırma 01–04 arasında serbestçe geçirir,
 * isteyen beklemeden sonraki bölüme ya da bölümün altına geçebilir. Sahneler:
 * 01 Toplar: yorumlar sırayla tek kuyruğa düşer. 02 Anlar: tarama, vurgulanan ifadeler ve analiz ağacı.
 * 03 Yazar: marka sesi ayarı ve yazılan yanıt. 04 Karar: imleç onaylar, riskli yorum kilitli kalır.
 * Dar ekranda bölümler alt alta kartlardır; sahne görünür olunca oynar. Hareketi azaltınca son kare gösterilir.
 */

const W = 640;
const H = 520;
/** Her sahnenin otomatik oynama süresi (sn); hiçbiri 3 sn'yi aşmaz. */
const DURATIONS = [2.6, 2.8, 3, 2.6];

export function HowFlow() {
  const tr = useT();
  const ref = useRef<HTMLElement>(null);
  const reducedMotion = useReducedMotion();
  const desktop = useMedia("(min-width: 900px)");
  const pinned = desktop && !reducedMotion;
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const [active, setActive] = useState(0);
  const t0 = useMotionValue(0);
  const t1 = useMotionValue(0);
  const t2 = useMotionValue(0);
  const t3 = useMotionValue(0);
  const times = [t0, t1, t2, t3];
  const stageRef = useRef<HTMLDivElement>(null);
  const started = useInView(stageRef, { amount: 0.6 });
  useMotionValueEvent(scrollYProgress, "change", (value) => setActive(Math.min(3, Math.max(0, Math.floor(value * 4)))));

  // Etkin sahne görünürken baştan oynar; kaydırma sahnenin bitmesini beklemez.
  useEffect(() => {
    if (!pinned || !started) return;
    const time = [t0, t1, t2, t3][active];
    time.set(0);
    const controls = animate(time, 1, { duration: DURATIONS[active], ease: [0.25, 0.1, 0.25, 1] });
    return () => controls.stop();
  }, [active, pinned, started, t0, t1, t2, t3]);

  const goTo = (index: number) => {
    const section = ref.current;
    if (!section) return;
    const top = section.getBoundingClientRect().top + window.scrollY;
    const range = section.offsetHeight - window.innerHeight;
    window.scrollTo({ top: top + ((index + 0.5) / 4) * range, behavior: reducedMotion ? "auto" : "smooth" });
  };

  return (
    <section ref={ref} id="nasil" className={styles.how} data-pinned={pinned || undefined} aria-labelledby="how-title">
      <div className={styles.sticky}>
        <div className={styles.grid}>
          <div className={styles.copy}>
            <p className={kit.eyebrow}><span className={kit.eyebrowDot} aria-hidden="true" />{tr("Nasıl çalışır")}</p>
            <h2 id="how-title" className={styles.title}>{tr("Yorum gelir. Yanıt hazır. Karar sizin.").split(/(?<=[.!?])\s+/).map((sentence) => <span key={sentence} className={styles.titleLine}><RevealWords text={sentence} /></span>)}</h2>
            <ol className={styles.chapters}>
              {HOW_STEPS.map((step, index) => (
                <li key={step.id}>
                  <button type="button" className={styles.chapter} aria-current={pinned && active === index ? "step" : undefined} onClick={() => goTo(index)} disabled={!pinned}>
                    <span className={styles.num}>{String(index + 1).padStart(2, "0")}</span>
                    <span className={styles.chapterText}>
                      <strong>{tr(step.title)}</strong>
                      <small>{tr(step.body)}</small>
                      <ChapterBar time={times[index]} />
                    </span>
                  </button>
                  {/* Dar ekranda sahne bölümün hemen altında. */}
                  <MobileScene index={index} enabled={!pinned} reducedMotion={reducedMotion} />
                </li>
              ))}
            </ol>
            <a className={styles.try} href="/qualytiq-ai#dene">
              <span><strong>{tr("Kendi yorumunuzla deneyin")}</strong><small>{tr("Video değil: yazdığınız yorum gerçek motordan geçer.")}</small></span>
              <ArrowRight size={18} aria-hidden="true" />
            </a>
          </div>

          <div ref={stageRef} className={styles.stageCol} aria-hidden="true">
            <div className={styles.stage}>
              <div className={styles.stageBar}>
                <AnimatePresence mode="wait" initial={false}>
                  <m.span key={active} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.25, ease: EASE }}>
                    <b>{String(active + 1).padStart(2, "0")}</b>{tr(HOW_STEPS[active].title)}
                  </m.span>
                </AnimatePresence>
                <small>{tr("Temsilî örnek")}</small>
              </div>
              <ScaledStage width={W} height={H} fit="contain" className={styles.scaled} maxScale={1.35}>
                {[0, 1, 2, 3].map((index) => (
                  <m.div
                    key={index}
                    className={styles.scene}
                    initial={false}
                    animate={active === index ? { opacity: 1, scale: 1 } : { opacity: 0, scale: index < active ? 0.98 : 1.02 }}
                    transition={{ duration: 0.55, ease: EASE }}
                  >
                    <Scene index={index} t={times[index]} />
                  </m.div>
                ))}
              </ScaledStage>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/** Bölüm çubuğu: sahnenin gerçekten oynanan kısmını gösterir; hiç oynamamış bölüm boş kalır. */
function ChapterBar({ time }: { time: MotionValue<number> }) {
  return <span className={styles.bar} aria-hidden="true"><m.span style={{ scaleX: time }} /></span>;
}

function Scene({ index, t }: { index: number; t: MotionValue<number> }) {
  if (index === 0) return <CollectScene t={t} />;
  if (index === 1) return <ReadScene t={t} />;
  if (index === 2) return <WriteScene t={t} />;
  return <DecideScene t={t} />;
}

/** Dar ekran: bölüm kartının altındaki sahne, görünür olunca 0 → 1 oynar. */
function MobileScene({ index, enabled, reducedMotion }: { index: number; enabled: boolean; reducedMotion: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.2 });
  // Sahne boş başlamasın: dolu bir ara kareden (0,3) açılır ve kısa sürede tamamlanır.
  const t = useMotionValue(0.3);
  useEffect(() => {
    if (!enabled) return;
    if (reducedMotion) { t.set(1); return; }
    if (!inView) return;
    const controls = animate(t, 1, { duration: 2.8, ease: [0.25, 0.1, 0.25, 1] });
    return () => controls.stop();
  }, [enabled, inView, reducedMotion, t]);
  if (!enabled) return null;
  return (
    <div ref={ref} className={styles.mobileStage} aria-hidden="true">
      <ScaledStage width={W} height={H}><div className={styles.scene}><Scene index={index} t={t} /></div></ScaledStage>
    </div>
  );
}

/* ------------------------------------------------------------- Yardımcılar */

/** `thresholds` içinden geçilen eşik sayısı; yalnız sayı değişince yeniden çizer. */
function useStep(t: MotionValue<number>, thresholds: number[]) {
  const count = (value: number) => thresholds.filter((threshold) => value >= threshold).length;
  const [step, setStep] = useState(() => count(t.get()));
  useMotionValueEvent(t, "change", (value) => setStep(count(value)));
  return step;
}

function useTyped(t: MotionValue<number>, from: number, to: number, length: number) {
  const [typed, setTyped] = useState(() => Math.round(span(t.get(), from, to) * length));
  useMotionValueEvent(t, "change", (value) => setTyped(Math.round(span(value, from, to) * length)));
  return typed;
}

function Abs({ x, y, w, h, children, className, style }: { x: number; y: number; w?: number; h?: number; children?: ReactNode; className?: string; style?: Record<string, unknown> }) {
  return <div className={`${styles.abs} ${className ?? ""}`} style={{ left: x, top: y, width: w, height: h, ...style } as CSSProperties}>{children}</div>;
}

/* ------------------------------------------------------------ 01 · Toplar */

/*
 * Yalnız tek kuyruk (2026-12-06: üstteki platform şeridi ve uçan logolar kaldırıldı). Yorumlar sırayla kuyruğa düşer; her
 * yeni satır kısa bir an menekşe çerçeveyle yanar. Satırlar tamamlanınca Qualytiq AI durumları belirir: taslak hazır, onay
 * bekliyor, riskli (kilitli). Altta tek kuyruğun özeti. Platform, her satırın kendi logosunda görünür.
 */
const PANEL_Y = 64;
const ROW_Y = PANEL_Y + 54;
const ROW_GAP = 58;
type QueueState = "ready" | "wait" | "risk";
const QUEUE_ROWS: { name: string; platform: string; stars: number; text: string; translate: boolean; state: QueueState }[] = [
  { name: "Elif Kaya", platform: "Google", stars: 3, text: "Yemekler lezzetliydi ama bekleme uzundu.", translate: true, state: "ready" },
  { name: "Jonas M.", platform: "Booking.com", stars: 4, text: "Great location, the room was a bit small.", translate: false, state: "ready" },
  { name: "Marco P.", platform: "Tripadvisor", stars: 5, text: "Servizio eccellente, torneremo presto!", translate: false, state: "ready" },
  { name: "Sophie L.", platform: "Trustpilot", stars: 2, text: "Livraison en retard, aucune réponse.", translate: false, state: "wait" },
  { name: "Kaan D.", platform: "Hotels.com", stars: 1, text: "Odada küf vardı, sağlığımız etkilendi.", translate: true, state: "risk" },
];
const STATE_LABEL: Record<QueueState, string> = { ready: "Taslak hazır", wait: "Onay bekliyor", risk: "Riskli · kilitli" };
const arrive = (index: number) => 0.16 + index * 0.13;
const PANEL_H = ROW_Y + ROW_GAP * 5 - PANEL_Y + 6;

function CollectScene({ t }: { t: MotionValue<number> }) {
  const tr = useT();
  const panelOpacity = useTransform(t, [0.04, 0.14], [0, 1]);
  const panelY = useTransform(t, [0.04, 0.16], [16, 0]);
  const footOpacity = useTransform(t, [0.86, 0.96], [0, 1]);
  const total = useTransform(t, (value) => Math.round(span(value, 0.1, 0.84) * 128));
  return (
    <>
      <m.div className={styles.inbox} style={{ left: 40, top: PANEL_Y, width: 560, height: PANEL_H, opacity: panelOpacity, y: panelY }}>
        <div className={styles.inboxHead}>
          <b>{tr("Tek kuyruk")}</b>
          <QueueCount t={t} />
          <span className={styles.inboxTabs}><i data-on>{tr("Tümü")}</i><i>{tr("Riskli")}</i></span>
        </div>
      </m.div>
      {QUEUE_ROWS.map((row, index) => <QueueRow key={row.name} row={row} index={index} t={t} />)}
      <m.div className={styles.inboxFoot} style={{ left: 40, top: PANEL_Y + PANEL_H + 22, width: 560, opacity: footOpacity }}>
        <span>{tr("Son 30 gün")}</span>
        <b><m.span>{total}</m.span> {tr("yorum")} · 5 {tr("platform")}</b>
      </m.div>
    </>
  );
}

function QueueCount({ t }: { t: MotionValue<number> }) {
  const count = useStep(t, QUEUE_ROWS.map((_, index) => arrive(index) + 0.04));
  return <b className={styles.inboxCount}>{count}</b>;
}

function QueueRow({ row, index, t }: { row: (typeof QUEUE_ROWS)[number]; index: number; t: MotionValue<number> }) {
  const tr = useT();
  const at = arrive(index);
  const opacity = useTransform(t, [at - 0.02, at + 0.04], [0, 1]);
  const y = useTransform(t, [at - 0.02, at + 0.07], [-16, 0]);
  // Yeni gelen satır kısa bir an yanar.
  const glow = useTransform(t, [at, at + 0.03, at + 0.12], [0, 1, 0]);
  const shown = useStep(t, [0.8 + index * 0.025]);
  return (
    <m.div className={styles.inboxRow} data-state={row.state} style={{ left: 52, top: ROW_Y + index * ROW_GAP, width: 536, opacity, y }}>
      <m.i className={styles.rowGlow} style={{ opacity: glow }} />
      <span className={styles.rowLogo}><PlatformLogo name={row.platform} size={16} /></span>
      <span className={styles.rowText}>
        <span><b>{row.name}</b><Stars value={row.stars} size={9} /></span>
        <small>{row.translate ? tr(row.text) : row.text}</small>
      </span>
      <span className={styles.rowState} data-state={row.state} data-on={shown > 0 || undefined}>
        {row.state === "risk" ? <Lock size={11} weight="bold" /> : row.state === "ready" ? <Sparkles size={11} weight="fill" /> : null}
        {tr(STATE_LABEL[row.state])}
      </span>
    </m.div>
  );
}

/* ------------------------------------------------------------- 02 · Anlar */

const LABELS = [
  { label: "Duygu", value: "Karışık", tone: "violet" },
  { label: "Konu", value: "Bekleme · Lezzet", tone: "rose" },
  { label: "Dil", value: "Türkçe", tone: "ocean" },
  { label: "Risk", value: "Düşük", tone: "teal" },
];

function ReadScene({ t }: { t: MotionValue<number> }) {
  const tr = useT();
  const scan = useTransform(t, [0, 0.3], [-80, 600]);
  const scanOpacity = useTransform(t, [0, 0.03, 0.27, 0.31], [0, 1, 1, 0]);
  const hl1 = useTransform(t, [0.14, 0.24], ["0% 100%", "100% 100%"]);
  const hl2 = useTransform(t, [0.2, 0.3], ["0% 100%", "100% 100%"]);
  const hl3 = useTransform(t, [0.26, 0.36], ["0% 100%", "100% 100%"]);
  const stem = useTransform(t, [0.32, 0.42], [0, 1]);
  const chipOpacity = useTransform(t, [0.38, 0.46], [0, 1]);
  const chipScale = useTransform(t, [0.38, 0.5], [0.7, 1]);
  const insightOpacity = useTransform(t, [0.86, 0.96], [0, 1]);
  const insightY = useTransform(t, [0.86, 0.98], [12, 0]);
  return (
    <>
      <Abs x={40} y={30} w={560} className={styles.reviewCard}>
        <div className={styles.reviewHead}>
          <Avatar initials="EK" tone="rose" size={34} />
          <span><b>{tr("Elif Kaya")}</b><small><PlatformLogo name="Google" size={11} />{tr("Google · Kadıköy")}</small></span>
          <Stars value={3} size={12} />
        </div>
        <p className={styles.reviewText}>
          “<m.mark data-tone="teal" style={{ backgroundSize: hl1 }}>{tr("Yemekler gerçekten lezzetliydi")}</m.mark>{tr(", hizmet de güzeldi fakat")}{" "}
          <m.mark data-tone="rose" style={{ backgroundSize: hl2 }}>{tr("bekleme süresi çok uzundu")}</m.mark>.{" "}
          <m.mark data-tone="ocean" style={{ backgroundSize: hl3 }}>{tr("Cumartesi akşamı 40 dakika")}</m.mark> {tr("bekledik.”")}
        </p>
        <m.span className={styles.scanBeam} style={{ x: scan, opacity: scanOpacity }} />
      </Abs>
      <svg className={styles.wires} viewBox={`0 0 ${W} ${H}`} width={W} height={H}>
        <m.path d="M320 200V250" className={styles.tree} style={{ pathLength: stem }} />
        {LABELS.map((item, index) => <Branch key={item.label} index={index} t={t} />)}
      </svg>
      <m.div className={styles.aiChip} style={{ left: 320, top: 270, opacity: chipOpacity, scale: chipScale }}>
        <Sparkles size={14} weight="fill" />{tr("Qualytiq AI analizi")}
      </m.div>
      {LABELS.map((item, index) => <LabelCard key={item.label} item={item} index={index} t={t} />)}
      <m.div className={styles.insight} style={{ left: 40, top: 452, width: 560, opacity: insightOpacity, y: insightY }}>
        <span>{tr("Müşterinin beklentisi")}</span><b>{tr("Yoğun saatte daha hızlı servis")}</b>
      </m.div>
    </>
  );
}

/* Etiket genişlikleri içeriğe göre: "Bekleme · Lezzet" tek satırda kalır, kutular aynı yükseklikte. */
const LABEL_W = [116, 176, 116, 116];
const LABEL_X = (index: number) => 40 + LABEL_W.slice(0, index).reduce((sum, width) => sum + width + 12, 0);

function Branch({ index, t }: { index: number; t: MotionValue<number> }) {
  const pathLength = useTransform(t, [0.46 + index * 0.04, 0.6 + index * 0.04], [0, 1]);
  const x = LABEL_X(index) + LABEL_W[index] / 2;
  return <m.path d={`M320 290C320 322 ${x} 318 ${x} 352`} className={styles.tree} style={{ pathLength }} />;
}

function LabelCard({ item, index, t }: { item: (typeof LABELS)[number]; index: number; t: MotionValue<number> }) {
  const start = 0.56 + index * 0.06;
  const opacity = useTransform(t, [start, start + 0.08], [0, 1]);
  const y = useTransform(t, [start, start + 0.12], [16, 0]);
  const tr = useT();
  return (
    <m.div className={styles.label} data-tone={item.tone} style={{ left: LABEL_X(index), top: 354, width: LABEL_W[index], opacity, y }}>
      <small>{tr(item.label)}</small><b>{tr(item.value)}</b>
    </m.div>
  );
}

/* ------------------------------------------------------------- 03 · Yazar */

const DRAFT = "Merhaba Elif Hanım, güzel sözleriniz için teşekkür ederiz. Cumartesi akşamı beklemeniz bizi de üzdü; yoğun saatlerde servis akışımızı ekibimizle yeniden düzenliyoruz. Yemeklerimizi beğenmenize sevindik, sizi yeniden ağırlamak isteriz.";
const VOICE = ["Hitap: Siz", "İmza: Kuzey Mutfak", "Uzunluk: Orta", "Emoji yok"];

function WriteScene({ t }: { t: MotionValue<number> }) {
  const tr = useT();
  const knob = useTransform(t, [0.02, 0.24], [392, 0]);
  const fill = useTransform(t, [0.02, 0.24], [458, 66]);
  const checks = useStep(t, [0.12, 0.17, 0.22, 0.27]);
  const draft = tr(DRAFT);
  const typed = useTyped(t, 0.3, 0.92, draft.length);
  const done = typed >= draft.length;
  const factOpacity = useTransform(t, [0.9, 0.98], [0, 1]);
  return (
    <>
      <div className={styles.writeCol}>
      <div className={styles.voice}>
        <div className={styles.voiceHead}><b>{tr("Marka sesi")}</b><small>{tr("Ayarlar › Yanıt tonu")}</small></div>
        <div className={styles.toneTrack}>
          <m.span className={styles.toneFill} style={{ width: fill }} />
          <m.span className={styles.toneKnob} style={{ x: knob }} />
          <div className={styles.toneLabels}><span>{tr("Samimi")}</span><span>{tr("Dengeli")}</span><span>{tr("Kurumsal")}</span></div>
        </div>
        <div className={styles.voiceChips}>
          {VOICE.map((item, index) => (
            <span key={item} data-on={checks > index || undefined}><i>{checks > index ? <Check size={9} weight="bold" /> : null}</i>{tr(item)}</span>
          ))}
        </div>
      </div>
      <div className={styles.editor}>
        <div className={styles.editorHead}>
          <b>{tr("Yanıt taslağı")}</b>
          <span className={styles.aiTag}><Sparkles size={11} weight="fill" />{tr("Qualytiq AI")}</span>
        </div>
        <p>{draft.slice(0, typed)}{done ? null : <span className={styles.caret} />}<span className={styles.ghost}>{draft.slice(typed)}</span></p>
        <div className={styles.editorFoot}><span>{tr("İmza: Kuzey Mutfak ekibi")}</span><span>{typed} / 4096</span></div>
      </div>
      <m.div className={styles.fact} style={{ opacity: factOpacity }}>
        <CheckCheck size={14} weight="bold" />{tr("Yalnız doğrulanmış bilgi kullanıldı · uydurma vaat yok")}
      </m.div>
      </div>
    </>
  );
}

/* ------------------------------------------------------------- 04 · Karar */

function DecideScene({ t }: { t: MotionValue<number> }) {
  const tr = useT();
  const cursorX = useTransform(t, [0.04, 0.34], [560, 500]); // uç (≈ +8 px) butonun sağ yarısına iner
  const cursorY = useTransform(t, [0.04, 0.34], [470, 168]);
  const cursorScale = useTransform(t, [0.36, 0.39, 0.43], [1, 0.82, 1]);
  const cursorOpacity = useTransform(t, [0, 0.04, 0.5, 0.56], [0, 1, 1, 0]);
  const ripple = useTransform(t, [0.39, 0.5], [0, 1]);
  const rippleOpacity = useTransform(t, [0.39, 0.5], [0.5, 0]);
  const step = useStep(t, [0.4, 0.5, 0.62, 0.76]);
  const toastY = useTransform(t, [0.48, 0.58], [16, 0]);
  const toastOpacity = useTransform(t, [0.48, 0.56], [0, 1]);
  const riskY = useTransform(t, [0.58, 0.7], [24, 0]);
  const riskOpacity = useTransform(t, [0.58, 0.66], [0, 1]);
  return (
    <>
      <Abs x={40} y={34} w={560} className={styles.decideCard}>
        <div className={styles.reviewHead}>
          <Avatar initials="EK" tone="rose" size={34} />
          <span><b>{tr("Elif Kaya")}</b><small><PlatformLogo name="Google" size={11} />{tr("Google · Kadıköy")}</small></span>
          <span className={styles.state} data-on={step >= 1 || undefined}>{tr(step >= 1 ? "Yayınlandı" : "Onayınızı bekliyor")}</span>
        </div>
        <p className={styles.excerpt}>{tr("Merhaba Elif Hanım, güzel sözleriniz için teşekkür ederiz. Cumartesi akşamı beklemeniz bizi de üzdü…")}</p>
        <div className={styles.actions}>
          <span className={styles.ghostBtn}><PenLine size={13} />{tr("Düzenle")}</span>
          <span className={styles.primaryBtn} data-done={step >= 1 || undefined}>
            {step >= 1 ? <><CheckCheck size={15} weight="bold" />{tr("Yayınlandı")}</> : tr("Onayla ve yayınla")}
            <m.i className={styles.ripple} style={{ scale: ripple, opacity: rippleOpacity }} />
          </span>
        </div>
      </Abs>
      <m.div className={styles.toast} style={{ left: 40, top: 240, y: toastY, opacity: toastOpacity }}>
        <CheckCheck size={15} weight="bold" /><span><b>{tr("Google'da yayında")}</b><small>{tr("Gerekirse 15 dakika içinde geri alabilirsiniz")}</small></span>
      </m.div>
      <m.div className={styles.riskCard} style={{ left: 40, top: 316, width: 560, y: riskY, opacity: riskOpacity }}>
        <div className={styles.reviewHead}>
          <Avatar initials="KD" tone="amber" size={34} />
          <span><b>{tr("Kaan Demir")}</b><small><PlatformLogo name="Google" size={11} />{tr("Google · Beşiktaş")}</small></span>
          <Stars value={1} size={12} />
        </div>
        <p className={styles.excerpt}>{tr("“Yemekten sonra midem bulandı, mutfağın hijyeni kontrol edilmeli.”")}</p>
        <div className={styles.riskFoot}>
          <span className={styles.lock} data-on={step >= 3 || undefined}><Lock size={12} weight="bold" />{tr("Gıda güvenliği · otomatik yayın kapalı")}</span>
          <span className={styles.notify} data-on={step >= 4 || undefined}><Bell size={12} weight="fill" />{tr("Şube müdürü bilgilendirildi")}</span>
        </div>
      </m.div>
      <Abs x={40} y={478} className={styles.rule}><ShieldAlert size={14} />{tr("Riskli yorum hiçbir modda kendiliğinden yayınlanmaz.")}</Abs>
      <m.div className={styles.cursor} style={{ x: cursorX, y: cursorY, scale: cursorScale, opacity: cursorOpacity }}><CursorClick size={26} weight="fill" /></m.div>
    </>
  );
}
