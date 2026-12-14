"use client";

import Image from "next/image";
import { AnimatePresence, m, useInView } from "motion/react";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { plans } from "@/lib/demo/operations-demo";
import { SectorTile } from "./sector-tile";
import { FAQ, SECTOR_BLUR, SECTOR_PHOTOS, SECTORS, STORIES, type Story } from "@/lib/site/content";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { StoryPreview } from "./story-preview";
import { Avatar, CardIn, PlatformMark, SectionTitle, Stars, kitClasses as kit } from "./home-kit";
import {
  ArrowLeft, ArrowRight, BellRing, Check, ChevronRight, Clock3, CreditCard, FileText, Globe2,
  Sparkles, Users,
} from "./icons";
import { RatingScene } from "./rating-scene";
import site from "./site.module.css";
import styles from "./home.module.css";
import { useT } from "./i18n";

/*
 * Ana sayfanın açık kanvas bölümleri: hikâye şeridi (8 kart, değişmedi) → özellik ızgarası (puan sahnesi tam genişlik) →
 * sektör fotoğrafları (değişmedi) → fiyatlar → SSS → kapanış bandı. Hero, "nasıl çalışır", sekiz katman ve risk kapısı ayrı
 * dosyalardadır (home-hero, how-flow, engine-stack, risk-gate).
 */

const EASE = [0.23, 1, 0.32, 1] as const;
/** Çözümler › Tüm işletmeler (değişkenden: alt sayfa yolları düz bağlantıyla açılır). */
const SOLUTIONS_HREF = "/sektorler/tum-isletmeler";

/* ============================================================ Hikâye şeridi */

const RAIL_GAP = 20;

function StoryCard({ story }: { story: Story }) {
  return (
    <li className={styles.railItem}>
      <a className={styles.story} href={story.href}>
        <span className={styles.storyMedia}>
          {story.image ? <Image className={styles.storyArt} src={story.image} alt="" width={900} height={675} unoptimized /> : <StoryPreview kind={story.art ?? "ribbon"} />}
          <span className={styles.storyGo} aria-hidden="true"><ArrowRight size={18} /></span>
        </span>
        <span className={styles.storyText}>
          <small>{story.eyebrow}</small>
          <strong>{story.title}</strong>
        </span>
      </a>
    </li>
  );
}

/**
 * "Daha fazlasını keşfedin" rafı (Apple shelf kalıbı): tek kopya kart listesi, içerik kenarından başlar, yatay kaydırma ve
 * yakalama noktalarıyla gezilir; başlığın sağındaki oklar bir kart ilerletir ve uçta devre dışı kalır.
 */
export function StoryRail() {
  const t = useT();
  const reducedMotion = useReducedMotion();
  const listRef = useRef<HTMLUListElement>(null);
  const [edge, setEdge] = useState({ start: true, end: false });
  const update = useCallback(() => {
    const list = listRef.current;
    if (!list) return;
    const next = { start: list.scrollLeft < 4, end: list.scrollLeft + list.clientWidth >= list.scrollWidth - 4 };
    setEdge((current) => (current.start === next.start && current.end === next.end ? current : next));
  }, []);
  useEffect(() => {
    const frame = window.requestAnimationFrame(update);
    window.addEventListener("resize", update);
    return () => { window.cancelAnimationFrame(frame); window.removeEventListener("resize", update); };
  }, [update]);
  const move = (direction: 1 | -1) => {
    const list = listRef.current;
    const card = list?.querySelector("li");
    if (!list || !card) return;
    list.scrollBy({ left: direction * (card.getBoundingClientRect().width + RAIL_GAP), behavior: reducedMotion ? "auto" : "smooth" });
  };
  return (
    <section className={site.section} aria-labelledby="stories-title">
      <div className={site.container}>
        <div className={styles.railHead}>
          <SectionTitle id="stories-title" title={t("Daha fazlasını keşfedin")} />
          <div className={styles.railNav}>
            <Button type="button" variant="ghost" size="icon" aria-label={t("Önceki")} disabled={edge.start} onClick={() => move(-1)}><ArrowLeft size={18} aria-hidden="true" /></Button>
            <Button type="button" variant="ghost" size="icon" aria-label={t("Sonraki")} disabled={edge.end} onClick={() => move(1)}><ArrowRight size={18} aria-hidden="true" /></Button>
          </div>
        </div>
        <ul ref={listRef} className={styles.rail} onScroll={update}>
          {t.deep(STORIES.slice(0, 8)).map((story) => <StoryCard key={story.title} story={story} />)}
        </ul>
      </div>
    </section>
  );
}

/* ============================================================ Özellik ızgarası */

const TONES = {
  warm: "Tatlılarımızı sevmenize çok sevindik! Servisteki bekleme için kusura bakmayın; yoğun saat düzenimizi ekibimizle konuştuk.",
  formal: "Değerli yorumunuz için teşekkür ederiz. Tatlılarımızı beğenmenizden memnuniyet duyduk; servis hızıyla ilgili geri bildiriminizi ekibimizle paylaştık.",
  short: "Teşekkürler! Tatlıları sevmenize sevindik; servis hızını ekibimizle ele alıyoruz.",
} as const;

const GREETINGS = [
  ["Teşekkür ederiz", "Türkçe"], ["Thank you so much", "English"], ["Vielen Dank", "Deutsch"], ["شكراً جزيلاً", "العربية"], ["Merci beaucoup", "Français"],
  ["Большое спасибо", "Русский"], ["Grazie mille", "Italiano"], ["ありがとうございます", "日本語"], ["Muchas gracias", "Español"], ["Hartelijk dank", "Nederlands"],
  ["Bardzo dziękujemy", "Polski"], ["Ευχαριστούμε πολύ", "Ελληνικά"], ["Muito obrigado", "Português"], ["非常感谢", "中文"], ["정말 감사합니다", "한국어"],
  ["Tack så mycket", "Svenska"], ["Щиро дякуємо", "Українська"], ["תודה רבה", "עברית"],
] as const;
// Şerit, teşekkür cümlesiyle aynı sırada döner: vurgulu çip her zaman o an gösterilen dildir.
const LANGUAGE_CHIPS = GREETINGS.map(([, language]) => language);

export function FeatureGrid() {
  const t = useT();
  return (
    <section className={site.section} aria-labelledby="features-title">
      <div className={site.container}>
        <SectionTitle id="features-title" title={t("Tek panel. Gereken her şey.")} />
        <div className={styles.bento}>
          <ToneTile />
          <LanguageTile />

          <CardIn className={`${styles.tile} ${styles.span6} ${styles.ratingTile}`} delay={0.04}>
            <div className={styles.ratingHead}>
              <div className={styles.tileHead}>
                <span className={styles.tileEyebrow}>{t("Analiz")}</span>
                <h3 className={site.h3}>{t("Puanınız neden değişiyor")}</h3>
                <p className={site.body}>{t("Yorumdan konuya, konudan puan trendine: her değişimin kanıtı görünür. Bir konunun üzerine gelin.")}</p>
              </div>
              <a className={styles.tileLink} href="/analiz-ve-raporlar">{t("Analiz ve raporlar")}<ChevronRight size={15} aria-hidden="true" /></a>
            </div>
            <RatingScene />
            <span className={styles.sampleNote}>{t("Temsilî veri")}</span>
          </CardIn>

          <CardIn className={`${styles.tile} ${styles.span3}`}>
            <div className={styles.tileHead}><span className={styles.tileEyebrow}>{t("Raporlama")}</span><h3 className={site.h3}>{t("Yönetime hazır rapor")}</h3><p className={site.body}>{t("Tek tıkla A4 PDF; isterseniz her hafta e-postada.")}</p></div>
            <ReportPages />
            <a className={styles.tileLink} href="/analiz-ve-raporlar#rapor"><FileText size={15} aria-hidden="true" />{t("Raporlar")}</a>
          </CardIn>

          <CardIn className={`${styles.tile} ${styles.span3}`} delay={0.04}>
            <div className={styles.tileHead}><span className={styles.tileEyebrow}>{t("Ekip")}</span><h3 className={site.h3}>{t("Ekip ve şube yetkisi")}</h3><p className={site.body}>{t("Kim neyi görür, kim yayınlar; her istekte sunucu denetler.")}</p></div>
            <ul className={styles.team} aria-hidden="true">
              {[["AY", "Owner", "Tüm şubeler", "violet"], ["SK", "Manager", "Kadıköy", "ocean"], ["BT", "Viewer", "Beşiktaş", "teal"]].map(([initials, role, scope, hue], index) => (
                <m.li key={initials} className={kit.cardIn} initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.25, ease: EASE, delay: index * 0.04 }}>
                  <Avatar initials={initials} tone={hue} size={34} /><b>{role}</b><small>{t(scope)}</small>
                </m.li>
              ))}
            </ul>
            <span className={styles.tileMeta}><Users size={15} aria-hidden="true" />{t("Growth ve üzeri")}</span>
          </CardIn>

          <AutoTile />
        </div>
      </div>
    </section>
  );
}

function ToneTile() {
  const t = useT();
  const [tone, setTone] = useState<keyof typeof TONES>("warm");
  const reducedMotion = useReducedMotion();
  // Ton kendiliğinden 2 sn'de bir sonrakine geçer; karo görünür değilken, üstünde durulurken ya da içinde odak varken durur.
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.4 });
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!inView || held || reducedMotion) return;
    const order = Object.keys(TONES) as (keyof typeof TONES)[];
    const timer = window.setInterval(() => setTone((value) => order[(order.indexOf(value) + 1) % order.length]), 2000);
    return () => window.clearInterval(timer);
  }, [inView, held, reducedMotion]);
  return (
    <CardIn className={`${styles.tile} ${styles.span4}`}>
      <div
        ref={ref}
        className={styles.toneHold}
        onPointerEnter={() => setHeld(true)}
        onPointerLeave={() => setHeld(false)}
        onFocus={() => setHeld(true)}
        onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setHeld(false); }}
      >
      <div className={styles.tileHead}>
        <span className={styles.tileEyebrow}>{t("Marka sesi")}</span>
        <h3 className={site.h3}>{t("Markanızın sesi")}</h3>
        <p className={site.body}>{t("Ton, hitap ve imza sizin; yanıtlar ona göre yazılır.")}</p>
      </div>
      <div className={styles.toneDemo}>
        <SegmentedControl value={tone} onValueChange={setTone} ariaLabel={t("Örnek yanıt tonu")} options={[{ value: "warm", label: t("Samimi") }, { value: "formal", label: t("Kurumsal") }, { value: "short", label: t("Kısa") }]} />
        <div className={styles.toneReview}><Stars value={4} />{t("“Tatlılar harikaydı, servis biraz yavaştı.”")}</div>
        <div className={styles.editor} aria-live="polite">
          <div className={styles.editorHead}><b>{t("Yanıt")}</b><span className={styles.chip} data-tone="violet"><Sparkles size={11} weight="fill" aria-hidden="true" />{t("Qualytiq AI")}</span></div>
          <p key={tone}>
            {t(TONES[tone]).split(" ").map((word, index) => (
              <m.span key={`${word}-${index}`} className={styles.word} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2, ease: EASE, delay: reducedMotion ? 0 : index * 0.015 }}>
                {word}{" "}
              </m.span>
            ))}
          </p>
        </div>
      </div>
      <a className={styles.tileLink} href="/qualytiq-ai">{t("Yanıt motoru nasıl çalışır")}<ChevronRight size={15} aria-hidden="true" /></a>
      </div>
    </CardIn>
  );
}

/** Dil karosu: görünürken teşekkür cümlesi desteklenen dilleri sürekli dolaşır; altındaki dil şeridi kesintisiz akar ve o anki dili vurgular. */
function LanguageTile() {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();
  const inView = useInView(ref, { amount: 0.5 });
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (!inView || reducedMotion) return;
    const timer = window.setInterval(() => setIndex((value) => (value + 1) % GREETINGS.length), 1600);
    return () => window.clearInterval(timer);
  }, [inView, reducedMotion]);
  const [text, language] = GREETINGS[index];
  return (
    <CardIn className={`${styles.tile} ${styles.span2} ${styles.fullAt2}`} delay={0.04}>
      <div className={styles.tileHead}><span className={styles.tileEyebrow}>{t("Çok dilli")}</span><h3 className={site.h3}>{t("60 dilde yanıt")}</h3><p className={site.body}>{t("Yorum hangi dildeyse yanıt da o dilde.")}</p></div>
      <div ref={ref} className={styles.greeting} aria-hidden="true">
        <AnimatePresence mode="wait" initial={false}>
          <m.div key={text} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.25, ease: EASE }}>
            <b>{text}</b><small>{language}</small>
          </m.div>
        </AnimatePresence>
      </div>
      <div className={styles.langViewport} aria-hidden="true">
        <ul className={styles.langs}>{[...LANGUAGE_CHIPS, ...LANGUAGE_CHIPS].map((item, i) => <li key={`${item}-${i}`} data-on={item === language || undefined}>{item}</li>)}</ul>
      </div>
      <span className={styles.tileMeta}><Globe2 size={15} aria-hidden="true" />{t("Varsayılan yalnız Türkçe; dilleri siz seçersiniz.")}</span>
    </CardIn>
  );
}

function ReportPages() {
  const ref = useRef<HTMLDivElement>(null);
  const shown = useInView(ref, { once: true, amount: 0.6 });
  return (
    <div ref={ref} className={styles.pages} data-shown={shown || undefined} aria-hidden="true">
      {[0, 1].map((page) => (
        <span key={page} className={styles.page} data-page={page}>
          <i className={styles.pageBand} />
          <b /><b /><b />
          <span className={styles.pageBars}>{[42, 68, 54, 80, 62].map((value, index) => <em key={value} style={{ "--v": `${value}%`, "--d": `${page * 200 + index * 70}ms` } as CSSProperties} />)}</span>
        </span>
      ))}
    </div>
  );
}

/** Otomatik yayın şeridi: görünür olunca geri alma süresi canlı geri sayar. */
function AutoTile() {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.5 });
  const reducedMotion = useReducedMotion();
  const [left, setLeft] = useState(15 * 60);
  useEffect(() => {
    if (!inView || reducedMotion) return;
    const timer = window.setInterval(() => setLeft((value) => (value > 0 ? value - 1 : 15 * 60)), 1000);
    return () => window.clearInterval(timer);
  }, [inView, reducedMotion]);
  const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  return (
    <CardIn className={`${styles.tile} ${styles.span6} ${styles.autoTile}`} delay={0.06}>
      <div className={styles.tileHead}>
        <span className={styles.tileEyebrow}>{t("İsteğe bağlı")}</span>
        <h3 className={site.h3}>{t("Kontrollü otomatik yayın")}</h3>
        <p className={site.body}>{t("Yalnız izin verdiğiniz yorumlar, geri alma süresi dolduktan sonra yayınlanır. Riskli yorum bu kuyruğa hiç girmez.")}</p>
        <span className={styles.tileMeta}><BellRing size={15} aria-hidden="true" />{t("Varsayılan kapalı · Growth ve üzeri")}</span>
      </div>
      <div ref={ref} className={styles.undo} aria-hidden="true">
        <svg viewBox="0 0 64 64">
          <circle cx="32" cy="32" r="27" className={styles.undoTrack} />
          <m.circle cx="32" cy="32" r="27" className={styles.undoFill} initial={{ pathLength: 1 }} animate={inView ? { pathLength: left / (15 * 60) } : undefined} transition={{ duration: 1, ease: "linear" }} />
        </svg>
        <span><b><RollingClock text={clock} /></b><small>{t("Geri alma süresi")}</small></span>
      </div>
      <ul className={styles.autoQueue} aria-hidden="true">
        {[["Murat Aksoy", "Trustpilot", 5, clock], ["Deniz Yıldız", "Booking.com", 4, "8:15"], ["Ayşe Tan", "Google", 5, "3:52"]].map(([name, platform, stars, time], index) => (
          <m.li key={String(name)} className={kit.cardIn} initial={{ opacity: 0, x: 16 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ duration: 0.25, ease: EASE, delay: index * 0.04 }}>
            <PlatformMark name={String(platform)} size={12} />
            <span><b>{name}</b><Stars value={Number(stars)} size={10} /></span>
            <span className={styles.chip} data-tone="violet"><Clock3 size={11} />{time}</span>
          </m.li>
        ))}
      </ul>
    </CardIn>
  );
}

/** Geri sayım: yalnız değişen hane alttan kayarak gelir, eskisi yukarı çıkar. */
function RollingClock({ text }: { text: string }) {
  return (
    <span className={styles.roll}>
      {text.split("").map((char, index) => (
        <span key={index} className={styles.rollCell}>
          <AnimatePresence initial={false} mode="popLayout">
            <m.span key={char} initial={{ y: "90%", opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: "-90%", opacity: 0 }} transition={{ duration: 0.4, ease: EASE }}>{char}</m.span>
          </AnimatePresence>
        </span>
      ))}
    </span>
  );
}

/* ============================================================ Sektörler */

export function SectorCards() {
  const t = useT();
  const reducedMotion = useReducedMotion();
  return (
    <section className={site.section} aria-labelledby="sectors-title">
      <div className={site.container}>
        <SectionTitle id="sectors-title" title={t("Her sektörün riski farklı")} lead={<>{t("Qualytiq AI her sektörde o sektörün hassas konularını ayrı tartar; hazır kural setiyle başlarsınız.")} <a className={site.textLink} href={SOLUTIONS_HREF}>{t("Tüm işletmeler")}<ArrowRight size={15} aria-hidden="true" /></a></>} />
        <ul className={styles.sectors}>
          {t.deep(SECTORS).map((sector, index) => (
            <m.li
              key={sector.id}
              className={kit.cardIn}
              initial={{ opacity: 0, y: 8 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.1 }}
              transition={{ duration: reducedMotion ? 0 : 0.25, ease: EASE, delay: reducedMotion ? 0 : Math.min(index * 0.04, 0.16) }}
            >
              <SectorTile href={`/sektorler/${sector.id}`} image={SECTOR_PHOTOS[sector.id]} blur={SECTOR_BLUR[sector.id]} title={sector.title} text={sector.risks[0]} />
            </m.li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ================================================================ Fiyatlar */

const money = (value: number) => value.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Fiyat: doğal rakam aralığıyla düz metin; aylık/yıllık geçişinde eski değer yukarı çıkar, yenisi alttan gelir. */
export function PriceValue({ value }: { value: number }) {
  const text = money(value);
  return (
    <span className={styles.price}>
      <span className="sr-only">{text}</span>
      <AnimatePresence initial={false} mode="popLayout">
        <m.span key={text} aria-hidden="true" initial={{ opacity: 0, y: "0.4em" }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: "-0.4em" }} transition={{ duration: 0.3, ease: EASE }}>
          {text}
        </m.span>
      </AnimatePresence>
    </span>
  );
}

export const PLAN_PERKS = ["Qualytiq AI yanıt motoru", "Kapatılamaz risk kilidi", "Her yanıtta insan onayı"];

export function HomePricing() {
  const t = useT();
  const [period, setPeriod] = useState<"monthly" | "yearly">("yearly");
  const paid = t.deep(plans.filter((plan) => plan.id !== "trial"));
  return (
    <section className={site.section} aria-labelledby="pricing-title">
      <div className={site.container}>
        <SectionTitle id="pricing-title" title={t("Sürprizsiz fiyatlar")} lead={t("Limit dolduğunda ek ücret kesilmez, uyarı gelir.")} />
        <CardIn className={styles.pricing}>
          <div className={styles.pricingIntro}>
            <ul className={styles.perks}>
              {PLAN_PERKS.map((perk, index) => (
                <m.li key={perk} className={kit.cardIn} initial={{ opacity: 0, x: -12 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ duration: 0.25, ease: EASE, delay: index * 0.04 }}>
                  <i><Check size={12} weight="bold" aria-hidden="true" /></i>{t(perk)}<small>{t("her pakette")}</small>
                </m.li>
              ))}
            </ul>
            <div className={styles.pricingActions}>
              <Button asChild className={site.cta}><a href="/signup">{t("Ücretsiz başlayın")}<ArrowRight size={16} aria-hidden="true" /></a></Button>
              <Button asChild variant="ghost"><a href="/fiyatlandirma">{t("Planları karşılaştırın")}</a></Button>
            </div>
            <span className={styles.pricingNote}><CreditCard size={15} aria-hidden="true" />{t("Fiyatlar USD; varsa vergi ödeme adımında Paddle tarafından eklenir.")}</span>
          </div>
          <div className={styles.planCol}>
          <div className={styles.planBar}>
            <span>{t("Ödeme dönemi")}</span>
            <SegmentedControl value={period} onValueChange={setPeriod} ariaLabel={t("Ödeme dönemi")} options={[{ value: "monthly", label: t("Aylık") }, { value: "yearly", label: <>{t("Yıllık")} <span className={kit.glow}>{t("· 2 ay hediye")}</span></> }]} />
          </div>
          <ul className={styles.planRows}>
            {paid.map((plan, index) => {
              const custom = plan.monthly < 0;
              const perMonth = period === "monthly" ? plan.monthly : plan.yearly / 12;
              return (
                <CardIn as="li" key={plan.id} delay={0.12 + index * 0.08}>
                  <a className={styles.planRow} href={custom ? "/iletisim?konu=enterprise" : "/fiyatlandirma"} data-highlight={plan.highlight || undefined} data-enterprise={custom || undefined}>
                    <span className={styles.planRowName}>
                      <b>{plan.name}</b>{plan.highlight ? <span className={styles.planBadge}>{t("En kapsamlı")}</span> : null}
                      <small>{plan.audience}</small>
                    </span>
                    <span className={styles.planRowPrice}>
                      {custom ? <b>{t("Teklif")}</b> : <><b><PriceValue value={perMonth} /></b><small>{t("USD / ay")}</small></>}
                      {/* Satır her iki dönemde de yerini korur (yükseklik değişmez); yalnız metin yerinde değişir. */}
                      {custom ? null : (
                        // İki metin de aynı hücrede durur (görünmeyen yer tutar): dönem değişince sütun genişliği ve satır yüksekliği oynamaz.
                        <em className={kit.glow} key={period}>
                          <span data-on={period === "yearly" || undefined} aria-hidden={period !== "yearly" || undefined}>{t("Yıllık")} {plan.yearly} {t("USD · 2 ay hediye")}</span>
                          <span data-on={period === "monthly" || undefined} aria-hidden={period !== "monthly" || undefined}>{t("Yıllık ödemede 2 ay hediye")}</span>
                        </em>
                      )}
                    </span>
                    <span className={styles.planFeatures}>
                      {[custom ? t("Kuruma özel limit ve SLA") : t("{n} AI yanıt", { n: plan.aiReplies }), t("{b} işletme · {s} şube · {u} kullanıcı", { b: plan.businesses, s: plan.branches, u: plan.users }), plan.support].map((feature) => <span key={feature}><Check size={12} weight="bold" aria-hidden="true" />{feature}</span>)}
                    </span>
                    <ChevronRight className={styles.planRowGo} size={18} aria-hidden="true" />
                  </a>
                </CardIn>
              );
            })}
          </ul>
          </div>
        </CardIn>
      </div>
    </section>
  );
}

/* ===================================================================== SSS */

/** Ortak SegmentedControl sekmeleri eşit genişliktedir; uzun grup adları sekmede kısaltılır. */
const FAQ_TAB_LABEL: Record<string, string> = { "Güvenlik ve veri": "Güvenlik", "Paketler ve ödeme": "Ödeme" };

/**
 * Sitenin tek SSS bileşeni (standart): sol başlık yapışkan; kategoriye göre süzülen, numaralı sorular yükseklik animasyonuyla
 * açılır. Sayfa kendi başlığını, gösterilecek FAQ gruplarını (Türkçe grup adı) ve soru sınırını verebilir.
 */
export function HomeFaq({ title = "Aklınızdaki sorular", lead, groups, limit = 5, allHref = "/sss", allLabel = "Tüm sorular", questions }: { title?: string; lead?: string; groups?: string[]; limit?: number; allHref?: string; allLabel?: string; questions?: { q: string; a: string }[] } = {}) {
  const t = useT();
  const reducedMotion = useReducedMotion();
  const [tab, setTab] = useState("all");
  // questions verilirse sayfaya özel tek liste gösterilir (sekme yok); yoksa ortak SSS verisi.
  const source = questions ? [{ group: "", items: questions }] : groups ? FAQ.filter((group) => groups.includes(group.group)) : FAQ;
  // Sekme değeri Türkçe grup adıdır (dilden bağımsız); görünen etiket ve sorular çevrilir.
  const faqTabs = [{ value: "all", label: t("Tümü") }, ...source.map((group) => ({ value: group.group, label: t(FAQ_TAB_LABEL[group.group] ?? group.group) }))];
  const [open, setOpen] = useState<string | null>(source[0]?.items[0]?.q ?? null);
  // Her sayfada, her kategoride (Tümü dahil) en çok 5 soru; kalanlar "Tüm sorular" (/sss, sınırsız) sayfasında.
  const items = (tab === "all" ? source.flatMap((group) => group.items) : source.find((group) => group.group === tab)?.items ?? []).slice(0, limit);
  return (
    <section className={site.section} aria-labelledby="faq-title">
      <div className={`${site.container} ${styles.faqGrid}`}>
        <div className={styles.faqAside}>
          <SectionTitle id="faq-title" title={t(title)} lead={lead ? t(lead) : undefined} />
          <div className={styles.faqActions}>
            <Button asChild variant="outline"><a href={allHref}>{t(allLabel)}</a></Button>
            <Button asChild variant="ghost"><a href="/iletisim">{t("Bize yazın")}<ArrowRight size={15} aria-hidden="true" /></a></Button>
          </div>
        </div>
        <div className={styles.faqMain}>
          {source.length > 1 ? <div className={styles.faqTabs}><SegmentedControl value={tab} onValueChange={setTab} ariaLabel={t("Soru kategorisi")} options={faqTabs} /></div> : null}
          <m.ul key={tab} className={styles.faqList} initial={"hidden"} animate="shown" variants={{ shown: { transition: { staggerChildren: 0.03 } } }}>
            {items.map((item, index) => {
              const expanded = open === item.q;
              return (
                <m.li key={item.q} className={styles.faqItem} data-open={expanded || undefined} variants={{ hidden: { opacity: 0, y: 6 }, shown: { opacity: 1, y: 0, transition: { duration: 0.2, ease: EASE } } }}>
                  <h3>
                    <button type="button" aria-expanded={expanded} aria-controls={`faq-a-${index}`} id={`faq-q-${index}`} onClick={() => setOpen(expanded ? null : item.q)}>
                      <span className={styles.faqNum} aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                      <span className={styles.faqQ}>{t(item.q)}</span>
                      <span className={styles.faqIcon} aria-hidden="true" />
                    </button>
                  </h3>
                  <AnimatePresence initial={false}>
                    {expanded ? (
                      <m.div id={`faq-a-${index}`} role="region" aria-labelledby={`faq-q-${index}`} className={styles.faqAnswer} initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: reducedMotion ? 0 : 0.36, ease: EASE }}>
                        <p>{t(item.a)}</p>
                      </m.div>
                    ) : null}
                  </AnimatePresence>
                </m.li>
              );
            })}
          </m.ul>
        </div>
      </div>
    </section>
  );
}

/* ============================================================ Kapanış bandı */

/** Kapanış: panel çerçeve mürekkebinde düz, ortalanmış tek blok; tek birincil CTA ve sakin ikincil bağlantı. */
/** Kapanış bandı; Qualytiq AI sayfası kendi başlığını ve alt cümlesini verir (varsayılan: ana sayfa metni). */
const CLOSING_STEPS = [
  { title: "Hesabı açın", text: "E-posta ve şifreyle birkaç dakikada; kart istenmez." },
  { title: "Google'ı bağlayın", text: "Son 30 günün yanıtsız yorumları kuyruğa girer." },
  { title: "İlk taslakları onaylayın", text: "Riskli yorumlar ayrılır; yayın kararı sizdedir." },
];

export function ClosingBand({ title = ["Yorumlarınızı bugün", "düzene sokun"], lead = "14 gün ve 10 AI yanıtı ücretsiz, kart gerekmez." }: { title?: [string, string]; lead?: string } = {}) {
  const t = useT();
  return (
    <section className={site.section} aria-labelledby="closing-title">
      {/* Tam genişlik kartlar (motor, kapanış, üst bar, altbilgi) aynı kenar boşluğundadır; açık içerik kapta kalır. */}
      <div className={styles.closingWrap}>
        <CardIn><div className={styles.closing}>
          <div className={styles.closingCopy}>
            <h2 id="closing-title">{t(title[0])} <span>{t(title[1])}</span></h2>
            {lead ? <p>{t(lead)}</p> : null}
            <div className={styles.closingActions}>
              <Button asChild size="lg" className={site.cta}><a href="/signup">{t("Ücretsiz başlayın")}<ArrowRight size={16} aria-hidden="true" /></a></Button>
              <Button asChild size="lg" variant="outline"><a href="/iletisim">{t("Satışla görüşün")}</a></Button>
            </div>
          </div>
          {/* Kayıttan sonra ne olacağı: kararı kolaylaştıran somut adımlar (SSS ile aynı olgular, yeni iddia yok). */}
          <div className={styles.closingSteps}>
            <p className={styles.closingStepsTitle}>{t("Kayıttan sonraki ilk saat")}</p>
            <ol>
              {CLOSING_STEPS.map((step, index) => (
                <li key={step.title}><span aria-hidden="true">{index + 1}</span><div><b>{t(step.title)}</b><small>{t(step.text)}</small></div></li>
              ))}
            </ol>
            <p className={styles.closingNote}><Check size={14} aria-hidden="true" />{t("İstediğiniz an iptal; erken fesih cezası yok.")}</p>
          </div>
        </div></CardIn>
      </div>
    </section>
  );
}
