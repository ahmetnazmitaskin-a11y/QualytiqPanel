"use client";

import { m, useInView } from "motion/react";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ENGINE_STEPS, OUTCOMES } from "@/lib/site/content";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { EASE, RevealWords, kitClasses as kit, useMedia } from "./home-kit";
import { ArrowRight, Ban, Brain, Check, CircleSlash, Eye, FileText, Gavel, ListChecks, LoaderCircle, LockKeyhole, PenNib, Scales, SealCheck, Send, type SiteIcon } from "./icons";
import { EngineStory } from "./engine-story";
import styles from "./engine.module.css";
import { useT } from "./i18n";

/*
 * "Her yorum sekiz katmandan geçer" — yapay zekâ çekirdeği. 1100 px ve üstünde (hareket azaltılmamışsa) panelin tamamı
 * ekrana oturunca sabitlenir: başlık ve soldaki 3B katman kulesi (aşağıda Tower) yerinde durur, kaydırma yalnız sağdaki
 * adım listesini kaydırır; ortadaki adım etkin olur, yorum küresi ışık şaftında o kata iner ve sonda karar tabanında karar
 * verilir. Kulenin üstündeki "canlı inceleme" kartı etkin katmanın temsilî kontrollerini sırayla işaretler. Dar ekranda ve
 * hareket azaltılınca sabitleme yoktur: kule üstte yapışkandır (dar ekranda kart gizli), adımlar sayfayla akar.
 */

const ICONS: Record<string, SiteIcon> = { analist: Brain, yasal: Scales, kirmizi: Ban, yazar: PenNib, kilit: LockKeyhole, denetci: Eye, son: ListChecks, itiraz: Gavel };
const OUTCOME_ICONS: Record<string, SiteIcon> = { auto: Send, draft: FileText, blocked: CircleSlash, none: Check };
/** Temsilî örnek: "Elif K." yorumunun her katmandaki kontrolleri (düşük risk, otomatik yayın kapalı → taslak). */
const CHECKS: Record<string, string[]> = {
  analist: ["Duygu: karışık", "Konu: bekleme süresi", "Dil: Türkçe"],
  yasal: ["Sağlık ve hukuk iddiası yok", "Platform kuralına uygun", "Kişisel veri yok"],
  kirmizi: ["Tehdit ve taciz yok", "Gıda güvenliği iddiası yok", "Gizli talimat yok"],
  yazar: ["Ton: samimi", "Hitap: siz", "Uzunluk: 58 kelime"],
  kilit: ["İade veya indirim vaadi yok", "Kişisel veri yok", "Uydurma olay yok"],
  denetci: ["Kör puan: 9 / 10", "Karar Verici: taslak", "İki rol eşleşti"],
  son: ["Yazım temiz", "Bağlam doğru", "Marka sesi korundu"],
  itiraz: ["İtiraz yok", "Şüphe düşük", "Onaya gönder"],
};
const COUNT = ENGINE_STEPS.length;
/** Katlar arası derinlik ve etkin katın çevresindeki aralık (px, 3B dünya). */
const GAP = 120;
const SPREAD = 56;
/** Sabit sahnenin sonunda karar adımının ekranda kaldığı kaydırma payı (adım boyu cinsinden). */
const HOLD = 1.2;
/** Kamera eğimi (rig rotateX 60°): derinlik ekranda sin(60°) oranında dikey kayma olur. */
const TILT_SIN = Math.sin(Math.PI / 3);
/** Kulenin ölçeksiz kaplama kutusu (dar ekranda etiket metni gizli, daha dar); --fit buna göre hesaplanır. */
const NAT = { w: 800, narrow: 470, h: 640 };
/** Şaftta aşağı akan veri parçacıkları (sabit, deterministik yerleşim; delik yarıçapı içinde). */
const PARTICLES = Array.from({ length: 10 }, (_, index) => {
  const radius = 4 + ((index * 7) % 16);
  return { x: Math.round(Math.cos(index * 2.39) * radius), y: Math.round(Math.sin(index * 2.39) * radius), delay: -((index * 0.41) % 3.2).toFixed(2), size: 2 + (index % 2) };
});

/**
 * Sitenin tek motor paneli (standart): ana sayfada 3B kule (`visual="tower"`), Qualytiq AI sayfasında sade yorum → yanıt
 * anlatımı (`visual="story"`). Başlık, adımlar, sabitleme ve kaydırma davranışı ikisinde de aynıdır.
 */
export function EngineStack({ visual = "tower", eyebrow = "Yapay zekâ çekirdeği", title = "Her yorum sekiz katmandan geçer", lead = "Altı yapay zekâ katmanı ve iki kod kilidi; her biri bir öncekinin gözden kaçırdığını yakalamak için var. Şüphe kalırsa yanıt dışarı çıkmaz, onayınıza gelir." }: { visual?: "tower" | "story"; eyebrow?: string; title?: string; lead?: string } = {}) {
  const t = useT();
  const story = visual === "story";
  const reducedMotion = useReducedMotion();
  const [active, setActive] = useState(0);
  const desktop = useMedia("(min-width: 1100px)");
  const pinned = desktop && !reducedMotion;
  const sectionRef = useRef<HTMLElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const colRef = useRef<HTMLDivElement>(null);
  const vizRef = useRef<HTMLDivElement>(null);
  const stepsRef = useRef<HTMLOListElement>(null);

  // Sabit sahne: panel sabitlendiği sürece kaydırma ilerlemesi (0 → 1) listeyi kaydırır; ilk adımın ortası sütunun ortasından
  // başlar, son adımın ortasında biter. Sütunun ortasına en yakın adım etkindir. Panel sabitlenmeden önce liste yerinde durur.
  useEffect(() => {
    const list = stepsRef.current;
    if (!pinned || !list) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const section = sectionRef.current;
      const panel = panelRef.current;
      const col = colRef.current;
      if (!section || !panel || !col) return;
      const style = getComputedStyle(section);
      const stick = parseFloat(getComputedStyle(panel).top) || 0;
      const top = section.getBoundingClientRect().top + window.scrollY;
      const start = top + parseFloat(style.paddingTop) - stick;
      const end = top + section.offsetHeight - parseFloat(style.paddingBottom) - panel.offsetHeight - stick;
      const progress = Math.min(1, Math.max(0, (window.scrollY - start) / Math.max(1, end - start)));
      const centers = Array.from(list.children, (item) => (item as HTMLElement).offsetTop + (item as HTMLElement).offsetHeight / 2);
      // Her adım eşit kaydırma payı alır (kart yüksekliğinden bağımsız); sonda karar adımı HOLD adım boyu ekranda kalır,
      // böylece 08 → karar geçişi sabitlemenin bittiği ana denk gelmez ve sahne aniden kapanmaz.
      const last = centers.length - 1;
      const step = Math.min(last, progress * (last + HOLD));
      const from = Math.floor(step);
      const to = Math.min(last, from + 1);
      const focus = centers[from] + (step - from) * (centers[to] - centers[from]);
      list.style.transform = `translateY(${(col.clientHeight / 2 - focus).toFixed(1)}px)`;
      setActive(Math.round(step));
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    const observer = new ResizeObserver(schedule);
    observer.observe(list);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      list.style.transform = "";
    };
  }, [pinned]);
  // Son kaydırmada (yapışkan sütun ızgaranın sonuna dayandığında) "Canlı inceleme" kartının üst kenarı son katmanın
  // (Karar Denetçisi) kartının üst kenarıyla aynı çizgide durur: adım listesinin alt boşluğu buna göre ölçülür.
  useEffect(() => {
    const viz = vizRef.current;
    const list = stepsRef.current;
    if (!viz || !list || pinned) return;
    const narrow = window.matchMedia("(max-width: 1099px)");
    const align = () => {
      const card = list.children[COUNT - 1]?.firstElementChild;
      if (!card || narrow.matches) { list.style.paddingBottom = ""; return; }
      const current = parseFloat(list.style.paddingBottom) || 0;
      const content = list.scrollHeight - current;
      const cardTop = card.getBoundingClientRect().top - list.getBoundingClientRect().top;
      const pad = Math.max(0, Math.round(cardTop + viz.offsetHeight - content));
      if (Math.abs(pad - current) > 1) list.style.paddingBottom = `${pad}px`;
    };
    align();
    const observer = new ResizeObserver(align);
    observer.observe(viz);
    observer.observe(list);
    narrow.addEventListener("change", align);
    return () => { observer.disconnect(); narrow.removeEventListener("change", align); list.style.paddingBottom = ""; };
  }, [pinned]);
  return (
    <section ref={sectionRef} id="motor" className={styles.engine} data-pinned={pinned || undefined} data-visual={visual} aria-labelledby="engine-title">
      <div ref={panelRef} className={styles.panel}>
        <div className={styles.head}>
          <div className={styles.headCopy}>
            <p className={`${kit.eyebrow} ${styles.eyebrow}`}><span className={kit.eyebrowDot} aria-hidden="true" />{t(eyebrow)}</p>
            <h2 id="engine-title"><RevealWords text={t(title)} /></h2>
          </div>
          <p className={styles.lead}>{t(lead)}</p>
        </div>
        {story ? <div className={styles.storyMobile} aria-hidden="true"><EngineStory active={COUNT - 1} /></div> : null}
        <div className={styles.grid}>
          <div ref={vizRef} className={styles.vizCol}>
            {story ? <div className={styles.story}><EngineStory active={Math.min(active, COUNT - 1)} /></div> : <>
              <Hud active={active} landed={active >= COUNT} reducedMotion={reducedMotion} />
              <Tower active={active} />
            </>}
          </div>
          <div ref={colRef} className={styles.stepsCol}>
          <ol ref={stepsRef} className={styles.steps}>
            {ENGINE_STEPS.map((step, index) => {
              const Icon = ICONS[step.id] ?? Brain;
              return (
                <StepItem key={step.id} index={index} active={active} onActive={setActive} observe={!pinned}>
                  <span className={styles.stepNum}><b>{String(index + 1).padStart(2, "0")}</b><Icon size={15} weight="bold" aria-hidden="true" /></span>
                  <div className={styles.stepBody}>
                    <span className={styles.stepRole}>{t(step.role)}{step.parallel ? <em>{t(step.parallel)}</em> : null}</span>
                    <h3>{t(step.title)}</h3>
                    <p>{t(step.body)}</p>
                    <details className={styles.why}><summary>{t("Neden bu katman?")}</summary><p>{t(step.why)}</p></details>
                    {step.id === "kirmizi" && !story ? <a className={styles.deepLink} href="#risk-kapisi">{t("Kırmızı çizgileri yakından görün")}<ArrowRight size={14} aria-hidden="true" /></a> : null}
                  </div>
                </StepItem>
              );
            })}
            <StepItem index={COUNT} active={active} onActive={setActive} observe={!pinned} outcome>
              <span className={styles.stepNum}><SealCheck size={20} weight="fill" aria-hidden="true" /></span>
              <div className={styles.stepBody}>
                <span className={styles.stepRole}>{t("Sonuç")}</span>
                <h3>{t("Dört karardan biri")}</h3>
                <ul className={styles.outcomes}>
                  {OUTCOMES.map((outcome) => <li key={outcome.id} data-on={outcome.id === "draft" || undefined}><b>{t(outcome.label)}</b><small>{t(outcome.short)}</small></li>)}
                </ul>
                <p>{t("Bu örnekte yorum düşük riskli ama otomatik yayın kapalı: yanıt taslak olarak onayınıza gelir.")}</p>
              </div>
            </StepItem>
          </ol>
          </div>
        </div>
      </div>
    </section>
  );
}

/** Adım: sabitleme yokken ekranın ortasına gelince etkin adım olur (sabit sahnede etkin adımı EngineStack seçer). */
function StepItem({ index, active, onActive, observe, outcome, children }: { index: number; active: number; onActive: (index: number) => void; observe: boolean; outcome?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLLIElement>(null);
  // Dar ekranda yığın üstte yapışkan durur; etkin adım çizgisi onun altında (%70) olur ki adım görünürken etkinleşsin.
  const narrow = useMedia("(max-width: 1099px)");
  const inView = useInView(ref, { margin: narrow ? "-90% 0px -9% 0px" : "-48% 0px -48% 0px" });
  useEffect(() => { if (observe && inView) onActive(index); }, [observe, inView, index, onActive]);
  const state = index === active ? "active" : index < active ? "done" : "next";
  const risk = ENGINE_STEPS[index]?.id === "kirmizi";
  return (
    <li ref={ref} className={styles.step} data-state={state} data-risk={risk || undefined} data-outcome={outcome || undefined}>
      <div className={styles.stepCard}>{children}</div>
    </li>
  );
}

/*
 * Katman kulesi (CSS 3B, ortografik izometrik). Sekiz cam kat, dikey bir ışık şaftının çevresinde üst üste durur; her katın
 * ortasında şaftın geçtiği delik, yüzeyinde üç kontrol hücresi ve altında kalınlık çizgisi vardır. Etkin kat aralanır
 * (üsttekiler yukarı, alttakiler aşağı), menekşe ışır ve hücreleri canlı inceleme kartıyla aynı ritimde yanar (kırmızı
 * çizgilerde gül); geçilen katlar deniz yeşilidir. Yorum ışıklı küre olarak şaftta kattan kata iner, şaftın geçilen kısmı
 * yeşile döner, kamera etkin katı ortada tutar. Dipte dönen halkalı karar tabanı vardır.
 * Perspektif yoktur: izdüşüm tam hesaplanabilir; kat etiketleri ve kararlar 2B katmanda, her katın sağ köşesiyle aynı
 * yükseklikte tek bir düz sütunda hizalanır. `active`: 0–7 katman, 8 karar.
 */
function Tower({ active }: { active: number }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const viz = ref.current?.parentElement;
    if (!viz) return;
    const fit = () => {
      // Dar mod CSS ile aynı ölçüte bağlı (559 px altı görünüm: etiket metni gizli).
      const width = window.matchMedia("(max-width: 559px)").matches ? NAT.narrow : NAT.w;
      ref.current?.style.setProperty("--fit", String(Math.min(1.2, viz.clientHeight / NAT.h, viz.clientWidth / width)));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(viz);
    return () => observer.disconnect();
  }, []);
  const landed = active >= COUNT;
  const focus = Math.min(active, COUNT);
  // Etkin katın çevresi aralanır: üstteki katlar SPREAD kadar yukarı, alttakiler aşağı.
  const zOf = (index: number) => -index * GAP + (index < focus ? SPREAD : index > focus ? -SPREAD : 0);
  const baseZ = zOf(COUNT) - 30;
  const focusZ = landed ? baseZ : zOf(focus);
  // Karar anında kamera tabanın biraz altına bakar: altındaki dört karar da görünür kalır.
  const camZ = landed ? baseZ - 60 : focusZ;
  /** Dünya noktasının (0, 0, z) ekrandaki dikey konumu (ölçeksiz px, dünya merkezine göre). */
  const screenY = (z: number) => ((camZ - z) * TILT_SIN).toFixed(1);
  const stateOf = (index: number) => (landed || index < active ? "done" : index === active ? "active" : "next");
  const fadeOf = (index: number) => {
    const distance = Math.abs(index - focus);
    return distance > 3 ? "gone" : distance === 3 ? "far" : undefined;
  };
  const progress = Math.round((landed ? 1 : (focus + 0.5) / (COUNT + 0.5)) * 100);
  const shaft = { "--len": `${-baseZ + 220}px`, "--p": `${progress}%` } as CSSProperties;
  return (
    <div className={styles.viz} aria-hidden="true">
      <div ref={ref} className={styles.world}>
        <div className={styles.cam} style={{ "--cam": `${(camZ * TILT_SIN).toFixed(1)}px` } as CSSProperties}>
          <div className={styles.rig}>
            <span className={styles.shaft} style={shaft} />
            <span className={`${styles.shaft} ${styles.shaftCross}`} style={shaft} />
            <div className={styles.stream} data-landed={landed || undefined} style={{ "--depth": `${-baseZ}px` } as CSSProperties}>
              {PARTICLES.map((particle, index) => (
                <i key={index} style={{ "--x": `${particle.x}px`, "--y": `${particle.y}px`, "--d": `${particle.delay}s`, "--s": `${particle.size}px` } as CSSProperties} />
              ))}
            </div>
            {ENGINE_STEPS.map((step, index) => (
              <div
                key={step.id}
                className={styles.floor}
                data-state={stateOf(index)}
                data-risk={step.id === "kirmizi" || undefined}
                data-fade={fadeOf(index)}
                style={{ "--z": `${zOf(index)}px` } as CSSProperties}
              >
                <span className={styles.under} />
                <span className={styles.plate}>
                  <span className={styles.cells}>{CHECKS[step.id].map((line, cell) => <em key={line} style={{ "--i": cell } as CSSProperties} />)}</span>
                </span>
              </div>
            ))}
            <div className={styles.base} data-landed={landed || undefined} style={{ "--z": `${baseZ}px` } as CSSProperties}>
              <span className={styles.baseRing} /><span className={styles.baseRing} /><span className={styles.baseRing} />
              <span className={styles.baseGlow} />
            </div>
            <div className={styles.token} data-landed={landed || undefined} data-risk={(!landed && ENGINE_STEPS[active]?.id === "kirmizi") || undefined} style={{ "--z": `${focusZ + (landed ? 30 : 0)}px` } as CSSProperties}>
              <span className={styles.orb} />
            </div>
          </div>
        </div>
        {/* 2B katman: etiketler katın sağ köşesiyle aynı yükseklikte, tek düz sütunda. */}
        <div className={styles.tags}>
          {ENGINE_STEPS.map((step, index) => {
            const state = stateOf(index);
            const Icon = ICONS[step.id] ?? Brain;
            return (
              <span key={step.id} className={styles.tag} data-state={state} data-risk={step.id === "kirmizi" || undefined} data-fade={fadeOf(index)} style={{ "--y": `${screenY(zOf(index))}px` } as CSSProperties}>
                <span className={styles.tagPill}>
                  <i>{state === "done" ? <Check size={13} weight="bold" /> : <Icon size={13} weight="bold" />}</i>
                  <b>{String(index + 1).padStart(2, "0")}</b>
                  <span className={styles.tagText}>{t(step.title)}</span>
                </span>
              </span>
            );
          })}
          <div className={styles.baseOut} data-landed={landed || undefined} style={{ "--y": `${screenY(baseZ)}px` } as CSSProperties}>
            {OUTCOMES.map((outcome) => {
              const OutIcon = OUTCOME_ICONS[outcome.id] ?? Check;
              return <span key={outcome.id} data-on={(landed && outcome.id === "draft") || undefined}><OutIcon size={14} weight="bold" />{t(outcome.label)}</span>;
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Canlı inceleme kartı: etkin katmanın adı, 8 parçalı ilerleme ve temsilî kontroller sırayla işaretlenir. */
function Hud({ active, landed, reducedMotion }: { active: number; landed: boolean; reducedMotion: boolean }) {
  const t = useT();
  const step = ENGINE_STEPS[Math.min(active, COUNT - 1)];
  const [checked, setChecked] = useState(reducedMotion ? 4 : 0);
  useEffect(() => {
    if (reducedMotion || landed) { const frame = requestAnimationFrame(() => setChecked(4)); return () => cancelAnimationFrame(frame); }
    const reset = requestAnimationFrame(() => setChecked(0));
    const timers = [1, 2, 3, 4].map((value) => window.setTimeout(() => setChecked(value), 300 + value * 420));
    return () => { cancelAnimationFrame(reset); timers.forEach(window.clearTimeout); };
  }, [active, landed, reducedMotion]);
  const risk = step.id === "kirmizi" && !landed;
  const passed = checked >= 4;
  return (
    <div className={styles.hud} data-risk={risk || undefined} data-landed={landed || undefined}>
      <div className={styles.hudTop}>
        <span className={styles.hudLive}><i />{t("Canlı inceleme")}<small>{t("Temsilî örnek")}</small></span>
        <span className={styles.hudCount}>{landed ? t("Karar") : <>{t("Katman")} <b>{String(active + 1).padStart(2, "0")}</b> / 08</>}</span>
      </div>
      <div className={styles.hudBar}>
        {ENGINE_STEPS.map((item, index) => <span key={item.id} data-state={landed || index < active ? "done" : index === active ? "active" : "next"} data-risk={item.id === "kirmizi" || undefined} />)}
      </div>
      <m.div key={landed ? "landed" : step.id} className={styles.hudBody} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reducedMotion ? 0 : 0.3, ease: EASE }}>
          {landed ? (
            <>
              <b className={styles.hudTitle}>{t("Taslak + onay")}</b>
              <small className={styles.hudRole}>{t("Sekiz katman geçti · otomatik yayın kapalı")}</small>
              <p className={styles.hudVerdict} data-ok=""><SealCheck size={16} weight="fill" />{t("Yanıt onayınıza gönderildi")}</p>
            </>
          ) : (
            <>
              <b className={styles.hudTitle}>{t(step.title)}</b>
              <small className={styles.hudRole}>{t(step.role)}</small>
              <ul className={styles.hudChecks}>
                {CHECKS[step.id].map((line, index) => (
                  <li key={line} data-on={index < checked || undefined}>
                    <i>{index < checked ? <Check size={12} weight="bold" /> : index === checked ? <LoaderCircle size={13} weight="bold" className={styles.spin} /> : null}</i>{t(line)}
                  </li>
                ))}
              </ul>
              <p className={styles.hudVerdict} data-ok={passed || undefined}>
                {passed ? <><Check size={13} weight="bold" />{t("Temiz · sonraki katmana")}</> : <><LoaderCircle size={13} weight="bold" className={styles.spin} />{t("İnceleniyor…")}</>}
              </p>
            </>
          )}
      </m.div>
    </div>
  );
}

