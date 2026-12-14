"use client";

import { useInView } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ANALYTICS, FEATURES, type Feature } from "@/lib/site/content";
import { Bell, CircleCheck, Clock3, FileText, Lock, PenLine, ShieldAlert, TrendingDown, TrendingUp, Users, type SiteIcon } from "./icons";
import { ENGINE_DRAFT } from "./engine-story";
import { GradientCard, Glass, type GradientTone } from "./gradient-card";
import { NeverList } from "./widgets";
import { PlatformMark, Stars } from "./home-kit";
import { Reveal, SectionHead } from "./primitives";
import { RatingScene } from "./rating-scene";
import site from "./site.module.css";
import ai from "./ai-sections.module.css";
import styles from "./product.module.css";

/*
 * Özellikler ve Analiz ve raporlar sayfalarının bölümleri (2026-12-05, ana sayfa + Qualytiq AI temasında sıfırdan). Metinler
 * lib/site/content.ts'teki FEATURES ve ANALYTICS kayıtlarından gelir (paket bilgisi dahil); ürün kesitleri "Temsilî örnek"
 * etiketlidir, gerçek müşteri ya da ölçüm iddiası yoktur. Başlıklar kartın dışında (SectionHead), kartlar beyaz `.path` /
 * pencere dilinde; etkileşim yalnız sekme (SegmentedControl) ile.
 */

const byId = (list: Feature[], id: string) => list.find((item) => item.id === id) as Feature;
const PLAN_TONE: Record<string, string> = { "Tüm paketler": "teal", "Starter ve üzeri": "violet", "Growth ve üzeri": "slate", "Pro ve üzeri": "slate" };

export function PlanChip({ plan }: { plan: string }) {
  return <span className={ai.pathWhen} data-tone={PLAN_TONE[plan] ?? "slate"}>{plan}</span>;
}

export function Points({ items }: { items: string[] }) {
  return <ul className={site.points}>{items.map((point) => <li key={point}><CircleCheck size={16} aria-hidden="true" />{point}</li>)}</ul>;
}

export function Sample({ children = "Temsilî örnek" }: { children?: ReactNode }) {
  return <span className={styles.sample}>{children}</span>;
}

/**
 * Sekmeli kart (ortak: Özellikler, Analiz, Entegrasyonlar). Üstte sekmeler (SegmentedControl), altta sekme gövdeleri.
 * Bütün gövdeler aynı ızgara hücresinde üst üste durur, en uzunu yüksekliği belirler: sekme değişince kart boyu ve sayfa
 * oynamaz. Görünmeyen gövdeler visibility: hidden ile ekran okuyucudan da gizlidir.
 * `autoAdvance` (ms) verilirse kart görünürken sekmeler sırayla kendiliğinden geçer; imleç ya da odak kartın üzerindeyken
 * durur, kullanıcı bir sekme seçince tamamen bırakır. Hareketi azaltınca kendiliğinden geçiş yoktur.
 */
export function TabbedCard({ label, tabs, extra, autoAdvance }: { label: string; tabs: { value: string; label: ReactNode; body: ReactNode }[]; extra?: ReactNode; autoAdvance?: number }) {
  const [tab, setTab] = useState(tabs[0].value);
  const [chosen, setChosen] = useState(false);
  const [paused, setPaused] = useState(false);
  const stackRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const inView = useInView(stackRef, { amount: 0.4 });
  const reducedMotion = useReducedMotion();
  const values = tabs.map((item) => item.value).join("|");
  useEffect(() => {
    if (!autoAdvance || chosen || paused || !inView || reducedMotion) return;
    const list = values.split("|");
    const timer = window.setInterval(() => setTab((current) => list[(list.indexOf(current) + 1) % list.length]), autoAdvance);
    return () => window.clearInterval(timer);
  }, [autoAdvance, chosen, paused, inView, reducedMotion, values]);
  const pick = (value: string) => { setTab(value); setChosen(true); };
  // Dar ekranda sekmeler kaydırılabilir şerittir: etkin sekme (elle ya da otomatik ilerlemede) şeridin ortasına kayar.
  useEffect(() => {
    const strip = tabsRef.current?.querySelector<HTMLElement>('[role="tablist"]');
    const active = strip?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!strip || !active || strip.scrollWidth <= strip.clientWidth + 1) return;
    strip.scrollTo({ left: active.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2, behavior: reducedMotion ? "auto" : "smooth" });
  }, [tab, reducedMotion]);
  return (
    <Reveal className={styles.explorer}>
      <div ref={tabsRef} className={styles.explorerTabs} onPointerEnter={() => setPaused(true)} onPointerLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}><SegmentedControl value={tab} onValueChange={pick} ariaLabel={label} options={tabs.map(({ value, label: text }) => ({ value, label: text }))} />{extra}</div>
      <div ref={stackRef} className={styles.explorerStack} onPointerEnter={() => setPaused(true)} onPointerLeave={() => setPaused(false)}>
        {tabs.map((item) => <div key={item.value} className={styles.explorerBody} data-on={item.value === tab || undefined}>{item.body}</div>)}
      </div>
    </Reveal>
  );
}

/** Özellik sekmeleri: solda metin (paket, başlık, açıklama, maddeler), sağda o sekmenin temsilî ürün kesiti. */
function Explorer({ label, tabs, render, autoAdvance }: { label: string; tabs: Feature[]; render: (id: string) => ReactNode; autoAdvance?: number }) {
  return (
    <TabbedCard label={label} autoAdvance={autoAdvance} tabs={tabs.map((feature, index) => ({
      value: feature.id,
      label: feature.title,
      body: (
        <>
          <div className={styles.explorerCopy}>
            <PlanChip plan={feature.plan} />
            <h3 className={site.h3} id={index ? feature.id : undefined}>{feature.title}</h3>
            <p className={site.body}>{feature.lead}</p>
            <Points items={feature.points} />
          </div>
          <div className={styles.explorerVisual} aria-hidden="true">{render(feature.id)}</div>
        </>
      ),
    }))} />
  );
}

/* ================================================================ Özellikler */

const QUEUE = [
  { who: "Kerem S.", platform: "Google", stars: 1, text: "Yemekten sonra midem bulandı, mutfağın hijyenine bakın.", status: "Kritik · insan onayı", tone: "rose" },
  { who: "Clara R.", platform: "Booking.com", stars: 4, text: "Sehr freundliches Personal, das Zimmer war etwas klein.", status: "Onayınızı bekliyor", tone: "violet" },
  { who: "Emre D.", platform: "Tripadvisor", stars: 3, text: "Lezzet iyi ama porsiyonlar fiyata göre küçük kaldı.", status: "Yazılıyor", tone: "amber" },
  { who: "Ayşe T.", platform: "Trustpilot", stars: 5, text: "Personel çok ilgiliydi, tatlılar efsane.", status: "Sırada", tone: "slate" },
];

function QueueVisual() {
  return (
    <div className={styles.panel}>
      <div className={styles.panelHead}><b>Yanıt bekleyen · 4</b><Sample /></div>
      <ul className={styles.queue}>
        {QUEUE.map((row) => (
          <li key={row.who}>
            <PlatformMark name={row.platform} size={14} />
            <span className={styles.queueText}><b>{row.who} <Stars value={row.stars} size={11} /></b><small>{row.text}</small></span>
            <span className={styles.status} data-tone={row.tone}>{row.status}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function DraftVisual() {
  return (
    <div className={styles.panel}>
      <div className={styles.panelHead}><b>Taslak · Qualytiq AI</b><Sample /></div>
      <p className={styles.quote}>“Siparişimiz 50 dakikada geldi ve yemekler soğuktu. Telefonla aradık ama kimse açmadı.”</p>
      <p className={styles.draft}>{ENGINE_DRAFT}</p>
      <div className={styles.actions}><span>Reddet</span><span>Düzenle ve yayınla</span><span data-primary="">Onayla</span></div>
      <p className={styles.history}><Clock3 size={13} aria-hidden="true" />Taslak geçmişi: v2 · düzenleyen Ayşe · 14:02</p>
    </div>
  );
}

function AutoVisual() {
  return (
    <div className={styles.panel}>
      <div className={styles.panelHead}><b>Otomatik yayın · açık</b><Sample /></div>
      <div className={styles.undo}>
        <span><b>Geri alma süresi</b><small>Süre bitince yeniden doğrulanır, sonra yayınlanır</small></span>
        <strong>12:48</strong>
        <span className={styles.bar} data-wide=""><em style={{ width: "62%" }} /></span>
      </div>
      <ul className={styles.rules}>
        <li data-locked=""><Lock size={13} weight="bold" aria-hidden="true" />Riskli yorum: hiçbir modda otomatik değil</li>
      </ul>
    </div>
  );
}

const RISKS = [
  { level: "Kritik", tone: "rose", title: "Gıda zehirlenmesi iddiası", meta: "Kadıköy · Google · 12 dk" },
  { level: "Yüksek", tone: "amber", title: "Hukuki süreç ifadesi", meta: "Beşiktaş · Trustpilot · 1 sa" },
  { level: "Orta", tone: "slate", title: "Personel şikâyeti", meta: "Kadıköy · Tripadvisor · 3 sa" },
];

function RiskVisual() {
  return (
    <div className={styles.panel}>
      <div className={styles.panelHead}><b>Açık riskler · 3</b><Sample /></div>
      <p className={styles.crisis}><ShieldAlert size={15} aria-hidden="true" />Kriz modu: Kadıköy şubesinde otomasyon durdu</p>
      <ul className={styles.risks}>
        {RISKS.map((risk) => <li key={risk.title}><span className={styles.status} data-tone={risk.tone}>{risk.level}</span><span className={styles.queueText}><b>{risk.title}</b><small>{risk.meta}</small></span></li>)}
      </ul>
    </div>
  );
}

const CORE = ["kuyruk", "yanitlar", "otomatik", "risk"].map((id) => byId(FEATURES, id));
const CORE_VISUAL: Record<string, () => ReactNode> = { kuyruk: QueueVisual, yanitlar: DraftVisual, otomatik: AutoVisual, risk: RiskVisual };

export function CoreFeatures() {
  return (
    <section className={site.section} aria-labelledby="core-title" id="kuyruk">
      <div className={site.container}>
        <SectionHead id="core-title" title="Kuyruktan yayına tek akış" />
        <Explorer label="Temel özellikler" tabs={CORE} autoAdvance={2000} render={(id) => CORE_VISUAL[id]?.()} />
      </div>
    </section>
  );
}

export function InsightSection() {
  const insight = byId(FEATURES, "icgoruler");
  return (
    <section className={site.section} aria-labelledby="insight-title" id="icgoruler">
      <div className={site.container}>
        <SectionHead id="insight-title" title="Neden, kanıt, öneri" lead="Her içgörü bir konunun neden yükseldiğini, hangi yorumlara dayandığını ve kimin ne yapması gerektiğini birlikte söyler." />
        <Reveal className={styles.insight}>
          <div className={styles.insightCols} aria-hidden="true">
            <div className={styles.insightCol}>
              <small>Neden</small>
              <b>Bekleme şikâyeti yükseliyor</b>
              <span className={styles.change} data-dir="up"><TrendingUp size={14} aria-hidden="true" />Son 3 hafta: 14 yorum · önceki 3 hafta: 5</span>
            </div>
            <div className={styles.insightCol}>
              <small>Kanıt</small>
              <q>Rezervasyonumuz olmasına rağmen 25 dakika bekledik.</q>
              <q>Masaya oturduktan sonra kimse gelmedi.</q>
            </div>
            <div className={styles.insightCol}>
              <small>Öneri</small>
              <b>Cuma–cumartesi akşamı karşılamaya bir kişi ekleyin</b>
              <span className={styles.owner}><Users size={13} aria-hidden="true" />Sahibi: şube müdürü</span>
            </div>
          </div>
          <div className={styles.insightFoot}><PlanChip plan={insight.plan} /><Points items={insight.points} /><Sample /></div>
        </Reveal>
      </div>
    </section>
  );
}

const RULE_LOOK: Record<string, { icon: SiteIcon; tone: GradientTone }> = { marka: { icon: PenLine, tone: "violet" }, ekip: { icon: Users, tone: "teal" }, bildirim: { icon: Bell, tone: "ocean" } };

export function RulesSection() {
  return (
    <section className={site.section} aria-labelledby="rules-title">
      <div className={site.container}>
        <SectionHead id="rules-title" title="Sizin sesiniz, sizin ekibiniz" lead="Yanıtın tonu, kimin neyi gördüğü ve kime ne zaman haber gideceği sizin kurallarınızla çalışır." />
        {/* Renkli kartlar: sitenin GradientCard bileşeni (eski sayfalardaki "Ve dahası" kart dili); paket üst etikette. */}
        <ul className={styles.colorGrid}>
          {(["marka", "ekip", "bildirim"] as const).map((id, index) => {
            const feature = byId(FEATURES, id);
            const { icon: Icon, tone } = RULE_LOOK[id];
            return (
              <Reveal as="li" key={id} delay={index * 0.05}>
                <GradientCard tone={tone} watermark={<Icon />} eyebrow={feature.plan} title={<span id={id}>{feature.title}</span>} style={{ height: "100%" }}>
                  <p>{feature.lead}</p>
                  <NeverList items={feature.points} check />
                </GradientCard>
              </Reveal>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

/* ================================================================ Analiz ve raporlar */

const PERIODS = [
  { value: "24s", label: "Son 24 saat", kpi: ["4,6", "12", "%100", "38 dk"] },
  { value: "7g", label: "7 gün", kpi: ["4,5", "84", "%98", "1,2 sa"] },
  { value: "30g", label: "30 gün", kpi: ["4,5", "352", "%97", "1,6 sa"] },
  { value: "12a", label: "12 ay", kpi: ["4,3", "3.940", "%94", "2,4 sa"] },
];
const KPI_LABELS = ["Ortalama puan", "Yeni yorum", "Yanıt oranı", "Ortalama yanıt süresi"];
const PLATFORMS = [["Google", 4.6, 100], ["Booking.com", 4.4, 62], ["Tripadvisor", 4.3, 38], ["Trustpilot", 4.5, 24], ["Hotels.com", 4.2, 16]] as const;

export function ScoreSection() {
  const feature = byId(ANALYTICS, "puan");
  const [period, setPeriod] = useState(PERIODS[2].value);
  const current = PERIODS.find((item) => item.value === period) ?? PERIODS[2];
  return (
    <section className={site.section} aria-labelledby="score-title" id="puan">
      <div className={site.container}>
        <SectionHead id="score-title" title={feature.title} lead={feature.lead} />
        <Reveal className={styles.explorer}>
          <div className={styles.explorerTabs}>
            <SegmentedControl value={period} onValueChange={setPeriod} ariaLabel="Dönem" options={PERIODS.map(({ value, label }) => ({ value, label }))} />
            <Sample>Temsilî veri</Sample>
          </div>
          <dl className={styles.kpis}>
            {KPI_LABELS.map((label, index) => <div key={label}><dt>{label}</dt><dd key={`${period}-${index}`}>{current.kpi[index]}</dd></div>)}
          </dl>
          <div className={styles.split}>
            <ul className={styles.platformBars} aria-label="Platform bazında puan ve hacim (temsilî)">
              {PLATFORMS.map(([name, score, volume]) => (
                <li key={name}><PlatformMark name={name} size={13} /><span>{name}</span><span className={styles.bar}><em style={{ width: `${volume}%` }} /></span><b>{score.toFixed(1).replace(".", ",")}</b></li>
              ))}
            </ul>
            <div className={styles.explorerCopy}><PlanChip plan={feature.plan} /><Points items={feature.points} /></div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

const RISING = [["Bekleme süresi", "+%180", "up"], ["Fiyat / porsiyon", "+%40", "up"], ["Paket sıcaklığı", "−%35", "down"]] as const;

export function TopicSection() {
  const feature = byId(ANALYTICS, "konu");
  return (
    <section className={site.section} aria-labelledby="topic-title" id="konu">
      <div className={site.container}>
        <SectionHead id="topic-title" title="Konu ve duygu" lead={feature.lead} />
        <Reveal className={styles.topic}>
          <div className={styles.topicScene}><RatingScene /><Sample>Temsilî veri</Sample></div>
          <div className={styles.split}>
            <div className={styles.explorerCopy}>
              <h3 className={site.h3}>Yükselen ve düşen konular</h3>
              <ul className={styles.rising}>
                {RISING.map(([topic, change, dir]) => <li key={topic}><span>{topic}</span><span className={styles.change} data-dir={dir}>{dir === "up" ? <TrendingUp size={14} aria-hidden="true" /> : <TrendingDown size={14} aria-hidden="true" />}{change}</span></li>)}
              </ul>
              <small className={styles.dataNote}>Son 3 hafta / önceki 3 hafta</small>
            </div>
            <div className={styles.explorerCopy}><PlanChip plan={feature.plan} /><Points items={feature.points} /></div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

const BRANCHES = [
  { name: "Kadıköy", score: "4,6", reply: "1,1 sa", risk: 2, praised: ["Lezzet", "Personel"], complaints: ["Bekleme"], health: true },
  { name: "Beşiktaş", score: "4,2", reply: "3,4 sa", risk: 6, praised: ["Konum"], complaints: ["Fiyat", "Gürültü"], health: false },
];

export function BranchSection() {
  const feature = byId(ANALYTICS, "sube");
  return (
    <section className={site.section} aria-labelledby="branch-title" id="sube">
      <div className={site.container}>
        <SectionHead id="branch-title" title={feature.title} lead={feature.lead} />
        <div className={styles.branches}>
          {BRANCHES.map((branch, index) => (
            <Reveal key={branch.name} delay={index * 0.05} className={styles.branch}>
              <header><b>{branch.name}</b><span className={styles.health} data-ok={branch.health || undefined}>{branch.health ? "Bağlantılar sağlıklı" : "1 bağlantı kopuk"}</span></header>
              <dl className={styles.branchStats}>
                <div><dt>Puan</dt><dd>{branch.score}</dd></div>
                <div><dt>Yanıt süresi</dt><dd>{branch.reply}</dd></div>
                <div><dt>Açık risk</dt><dd>{branch.risk}</dd></div>
              </dl>
              <p className={styles.tags}><small>Övülen</small>{branch.praised.map((tag) => <span key={tag} data-tone="teal">{tag}</span>)}</p>
              <p className={styles.tags}><small>Şikâyet</small>{branch.complaints.map((tag) => <span key={tag} data-tone="rose">{tag}</span>)}</p>
            </Reveal>
          ))}
          <Reveal delay={0.1} className={styles.branchCopy}><PlanChip plan={feature.plan} /><Points items={feature.points} /><Sample /></Reveal>
        </div>
      </div>
    </section>
  );
}

const RIVALS = [["Siz", 4.5, 24, true], ["Rakip A", 4.6, 31, false], ["Rakip B", 4.3, 18, false], ["Rakip C", 4.1, 9, false], ["Rakip D", 4.4, 14, false]] as const;

export function RivalSection() {
  const feature = byId(ANALYTICS, "rakip");
  return (
    <section className={site.section} aria-labelledby="rival-title" id="rakip">
      <div className={site.container}>
        <SectionHead id="rival-title" title={feature.title} lead={feature.lead} />
        <Reveal className={styles.rival}>
          <table className={styles.rivalTable}>
            <caption className="sr-only">Rakip karşılaştırması (temsilî)</caption>
            <thead><tr><th scope="col">İşletme</th><th scope="col">Puan</th><th scope="col">Yeni yorum / 30 gün</th></tr></thead>
            <tbody>
              {RIVALS.map(([name, score, pace, you]) => (
                <tr key={name} data-you={you || undefined}><th scope="row">{name}</th><td>{score.toFixed(1).replace(".", ",")}</td><td><span className={styles.pace}><i style={{ width: `${(pace / 31) * 100}%` }} />{pace}</span></td></tr>
              ))}
            </tbody>
          </table>
          <div className={styles.explorerCopy}>
            <PlanChip plan={feature.plan} />
            <p className={styles.weekly}><b>Haftalık öneri</b>Rakip A’nın yorum hızı sizden yüksek; ziyaret sonrası yorum davetini artırmayı düşünün.</p>
            <Points items={feature.points} />
            <Sample>Temsilî veri</Sample>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export function ReportSection() {
  const pdf = byId(ANALYTICS, "rapor");
  const auto = byId(ANALYTICS, "otomatik-rapor");
  return (
    <section className={site.section} aria-labelledby="report-title" id="rapor">
      <div className={site.container}>
        <SectionHead id="report-title" title="Yönetime hazır raporlar" lead="Marka biçiminde A4 PDF; isterseniz belirlediğiniz gün ve saatte ekibinizin e-postasında." />
        <ul className={`${styles.colorGrid} ${styles.two}`}>
          <Reveal as="li">
            <GradientCard tone="violet" watermark={<FileText />} eyebrow={pdf.plan} title={pdf.title} style={{ height: "100%" }}>
              <Glass className={styles.a4}>
                <span className={styles.a4Cover}><i />Aylık itibar raporu</span>
                <span className={styles.a4Kpis}><b>4,5</b><b>352</b><b>%97</b></span>
                <span className={styles.a4Bars} aria-hidden="true">{[42, 68, 54, 80, 62, 74].map((value) => <em key={value} style={{ height: `${value}%` }} />)}</span>
              </Glass>
              <p>{pdf.lead}</p>
              <NeverList items={pdf.points} check />
            </GradientCard>
          </Reveal>
          <Reveal as="li" delay={0.05}>
            <GradientCard tone="teal" watermark={<Clock3 />} eyebrow={auto.plan} title={<span id="otomatik-rapor">{auto.title}</span>} style={{ height: "100%" }}>
              <Glass className={styles.schedule}>
                <span><small>Sıklık</small>Aylık · her ayın 1’i</span>
                <span><small>Saat</small>09:00</span>
                <span><small>Kapsam</small>Tüm şubeler</span>
                <span><small>Alıcılar</small>3 ekip üyesi</span>
              </Glass>
              <p>{auto.lead}</p>
              <NeverList items={auto.points} check />
            </GradientCard>
          </Reveal>
        </ul>
        <p className={styles.dataNote}>Sayfadaki rakamlar temsilî örnektir. Analizler yalnız sizin bağlı platformlarınızdaki gerçek yorumlardan hesaplanır.</p>
      </div>
    </section>
  );
}
