"use client";

import { AnimatePresence, m, useInView, useScroll, useSpring, useTransform, type MotionValue } from "motion/react";
import { memo, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { Button } from "@/components/ui/button";
import { REVIEW_PLATFORMS } from "@/lib/platforms";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { PartnerLogo } from "./brands";
import { EASE, RevealWords, Stars, PlatformMark, kitClasses as kit, span, useMedia } from "./home-kit";
import { ArrowRight, Check } from "./icons";
import site from "./site.module.css";
import styles from "./hero.module.css";
import { useT } from "./i18n";

/*
 * Ana sayfa hero'su: tek ekranlık sade giriş, panel/ürün ekranı maketi yok. Açık kanvasta başlık, açıklama ve iki eylem;
 * iki yanda beş platformdan gelen yorum kartları farklı derinliklerde süzülür, imleçle hafifçe döner. Sabitleme yoktur:
 * hero ekrandan çıkarken kartlar ortadaki tek kuyruğa akıp söner. Dar ekranda ve hareketi azalt tercihinde kartlar gizlidir.
 * Kartlar temsilî örnektir ve ekran okuyucudan gizlidir.
 */

const LIVE_PLATFORMS = REVIEW_PLATFORMS.filter((platform) => !["trendyol", "amazon"].includes(platform.provider));

type Floating = { platform: string; name: string; stars: number; text: string; time: string; x: number; y: number; z: number; r: number };
/* Altı kart, başlığın iki yanında üçer kartlık düzenli sütun (rastgele dağınıklık ve eğim yok); derinlik farkı hafif. */
const FLOATING: Floating[] = [
  { platform: "Google", name: "Ayşe T.", stars: 5, text: "Personel çok ilgiliydi, tatlılar efsane. Kesinlikle yine geleceğiz.", time: "2 dk", x: -36, y: -26, z: -40, r: 0 },
  { platform: "Booking.com", name: "Jonas M.", stars: 4, text: "Great location and a spotless room. Breakfast could start earlier.", time: "8 dk", x: -38, y: 2, z: 20, r: 0 },
  { platform: "Tripadvisor", name: "Selin A.", stars: 2, text: "Rezervasyonumuz olmasına rağmen 25 dakika bekledik.", time: "14 dk", x: -36, y: 30, z: -80, r: 0 },
  { platform: "Hotels.com", name: "Clara R.", stars: 4, text: "Sehr freundliches Personal, das Zimmer war etwas klein.", time: "26 dk", x: 36, y: -26, z: -40, r: 0 },
  { platform: "Google", name: "Emre D.", stars: 3, text: "Lezzet iyi ama porsiyonlar fiyata göre küçük kaldı.", time: "33 dk", x: 38, y: 2, z: 20, r: 0 },
  { platform: "Trustpilot", name: "Murat K.", stars: 5, text: "Sipariş ertesi gün geldi, paketleme çok özenliydi.", time: "41 dk", x: 36, y: 30, z: -80, r: 0 },
];

export function HomeHero() {
  const t = useT();
  const sectionRef = useRef<HTMLElement>(null);
  const reducedMotion = useReducedMotion();
  const desktop = useMedia("(min-width: 900px)");
  const animated = desktop && !reducedMotion;
  // 900–1199 px: başlık kartlarla çakışmasın diye orta sıradaki iki kart gizlenir, kalan dört kart köşelere çekilir.
  const compact = useMedia("(max-width: 1199px)");
  const cards = compact
    ? FLOATING.filter((_, index) => index % 3 !== 1).map((card) => ({ ...card, x: Math.sign(card.x) * 35, y: card.y < 0 ? -31 : 33 }))
    : FLOATING;
  // Hero ekrandan çıkarken (0 → 1) kartlar ortadaki tek kuyruğa akıp söner; başlık sayfayla birlikte kayar (sabitleme yok).
  const { scrollYProgress: p } = useScroll({ target: sectionRef, offset: ["start start", "end start"] });

  // İmleç paralaksı (yaylı).
  const mx = useSpring(0, { stiffness: 60, damping: 18 });
  const my = useSpring(0, { stiffness: 60, damping: 18 });
  const rigRotateY = useTransform(mx, (value) => value * 7);
  const rigRotateX = useTransform(my, (value) => value * -5);
  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    if (!animated || event.pointerType !== "mouse") return;
    mx.set((event.clientX / window.innerWidth) * 2 - 1);
    my.set((event.clientY / window.innerHeight) * 2 - 1);
  };
  const hintOpacity = useTransform(p, [0, 0.08], [1, 0]);

  return (
    <>
      <section ref={sectionRef} className={styles.hero} data-header-light="" aria-labelledby="home-title" onPointerMove={onPointerMove}>
        <div className={styles.stage}>
          <div className={styles.backdrop} aria-hidden="true"><span className={styles.floor} /></div>

          <div className={styles.field} aria-hidden="true">
            <m.div className={styles.rig} style={{ rotateX: rigRotateX, rotateY: rigRotateY }}>
              {cards.map((card, index) => <FloatCard key={card.name} card={card} index={index} progress={p} />)}
            </m.div>
          </div>

          <div className={styles.copy}>
            <h1 id="home-title" className={styles.title}>
              <span className={styles.line}><RevealWords text={t("Her yorum tek kuyrukta.")} delay={0.2} intro /></span>{" "}
              <span className={`${styles.line} ${kit.accent}`}><span className="sr-only">{t("Her yanıt sizin sesinizle.")}</span><span aria-hidden="true"><RevealWords text={t("Her yanıt sizin")} delay={0.42} intro />{" "}<span className={styles.voiceBreak} /><VoiceWord delay={0.6} /></span></span>
            </h1>
            <p className={`${styles.lead} ${styles.intro}`} style={{ "--d": "0.75s" } as CSSProperties}>
              {t("Google, Booking.com, Tripadvisor, Trustpilot ve Hotels.com yorumlarına tek panelden yanıt verin. Qualytiq AI yanıtı markanızın tonunda hazırlar, riskli yorumları ayırır; yayın kararı sizde kalır.")}
            </p>
            <div className={`${styles.actions} ${styles.intro}`} style={{ "--d": "0.88s" } as CSSProperties}>
              <Button asChild size="lg" className={`${site.cta} ${styles.primary}`}><a href="/signup">{t("Ücretsiz başlayın")}<ArrowRight size={17} aria-hidden="true" /></a></Button>
              <Button asChild size="lg" variant="outline" className={styles.secondary}><a href="#nasil">{t("Nasıl çalışır?")}</a></Button>
            </div>
            <ul className={`${styles.notes} ${styles.intro}`} style={{ "--d": "1.05s" } as CSSProperties}>
              <li><Check size={14} weight="bold" aria-hidden="true" />{t("14 gün ücretsiz, kart gerekmez")}</li>
              <li><Check size={14} weight="bold" aria-hidden="true" />{t("5 platform tek kuyrukta")}</li>
              <li><Check size={14} weight="bold" aria-hidden="true" />{t("Ödemeler Paddle ile")}</li>
            </ul>
          </div>

          <m.div className={styles.hint} style={animated ? { opacity: hintOpacity } : undefined} aria-hidden="true"><span />{t("Kaydırın")}</m.div>
        </div>
      </section>
      <PlatformBand />
    </>
  );
}

/** Derinlikte süzülen yorum kartı; kaydırmayla merkeze akar ve kuyrukta kaybolur. */
const FloatCard = memo(function FloatCard({ card, index, progress }: { card: Floating; index: number; progress: MotionValue<number> }) {
  const t = useT();
  const start = 0.02 + (index % 6) * 0.02;
  const end = start + 0.4;
  const fog = 0.62 + 0.38 * span(card.z, -380, 80);
  const jx = ((index * 37) % 7) - 3;
  const jy = ((index * 53) % 5) - 2;
  const x = useTransform(progress, [start, end], [`${card.x}vw`, `${jx}vw`]);
  const y = useTransform(progress, [start, end], [`${card.y}vh`, `${jy}vh`]);
  const z = useTransform(progress, [start, end], [card.z, -520]);
  const rotate = useTransform(progress, [start, end], [card.r, 0]);
  const scale = useTransform(progress, [start, end], [1, 0.42]);
  const opacity = useTransform(progress, [start, start + (end - start) * 0.65, end], [fog, fog, 0]);
  return (
    <m.div className={styles.card} style={{ x, y, z, rotate, scale, opacity }}>
      <div className={styles.cardInner}>
        <div className={styles.cardHead}>
          <PlatformMark name={card.platform} size={14} />
          <b>{card.name}</b>
          <small>{t(card.time)}</small>
        </div>
        <Stars value={card.stars} size={11} />
        <p>{t(card.text)}</p>
      </div>
    </m.div>
  );
});

/** Hero'nun altındaki platform bandı: logolar mürekkep üstünde sonsuz akar, üzerine gelince durur. */
function PlatformBand() {
  const t = useT();
  const items = [...LIVE_PLATFORMS, ...LIVE_PLATFORMS, ...LIVE_PLATFORMS];
  return (
    <div className={styles.band}>
      <p className={styles.bandLabel}>{t("İş ortaklarımız")}<span className="sr-only">: {LIVE_PLATFORMS.map((platform) => platform.name).join(", ")}</span></p>
      <div className={styles.bandViewport} aria-hidden="true">
        <div className={styles.bandTrack}>
          {[0, 1].map((copy) => (
            <ul key={copy} className={styles.bandGroup}>
              {items.map((platform, index) => <li key={`${platform.provider}-${index}`}><span className={styles.bandLogo}><PartnerLogo provider={platform.provider} name={platform.name} /></span>{platform.name}</li>)}
            </ul>
          ))}
        </div>
      </div>
    </div>
  );
}

/*
 * "Her yanıt sizin ___." satırının son kelimesi: on varyasyon sırayla değişir (yanıtın neye göre yazıldığını tek tek söyler).
 * Kelime parlayan menekşe vurgudur (kit.glow); alttan gelir, kısa ve kırpılmış bir çıkışla gider (üst satıra taşmaz); kutunun
 * genişliği bir sonraki kelimenin ölçülen genişliğine yumuşakça geçer, satır ortada kalır. Hero görünürken döner; ekran dışında
 * ve hareketi azalt tercihinde ilk kelimede durur. Ekran okuyucu yalnız "sesinizle." okur (görsel kelime gizli).
 */
const VOICES = ["sesinizle", "tonunuzla", "üslubunuzla", "imzanızla", "dilinizle", "markanızla", "onayınızla", "kurallarınızla", "değerlerinizle", "kontrolünüzde"];
const VOICE_MS = 2400;

function VoiceWord({ delay }: { delay: number }) {
  const t = useT();
  const voices = VOICES.map((word) => t(word));
  const ref = useRef<HTMLSpanElement>(null);
  const sizer = useRef<HTMLSpanElement>(null);
  const reducedMotion = useReducedMotion();
  const inView = useInView(ref, { amount: 0.5 });
  const [index, setIndex] = useState(0);
  const [widths, setWidths] = useState<number[]>([]);

  useLayoutEffect(() => {
    const measure = () => setWidths(Array.from(sizer.current?.children ?? [], (child) => (child as HTMLElement).offsetWidth));
    measure();
    void document.fonts?.ready.then(measure);
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  useEffect(() => {
    if (reducedMotion || !inView) return;
    const timer = window.setInterval(() => setIndex((value) => (value + 1) % VOICES.length), VOICE_MS);
    return () => window.clearInterval(timer);
  }, [reducedMotion, inView]);

  return (
    <span ref={ref} className={styles.voice} style={{ width: widths[index] ? `${widths[index]}px` : undefined, "--d": `${delay}s` } as CSSProperties} aria-hidden="true">
      <span ref={sizer} className={styles.voiceSizer}>{voices.map((word) => <span key={word}>{word}.</span>)}</span>
      <AnimatePresence initial={false} mode="popLayout">
        <m.span
          key={voices[index]}
          className={`${styles.voiceWord} ${kit.glow}`}
          initial={{ opacity: 0, y: "0.28em" }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: "-0.22em", transition: { duration: 0.22, ease: EASE } }}
          // Yeni kelime eskisi neredeyse sönünce gelir: iki kelime aynı anda üst üste görünmez.
          transition={{ duration: 0.4, ease: EASE, delay: 0.16 }}
        >
          {voices[index]}.
        </m.span>
      </AnimatePresence>
    </span>
  );
}
