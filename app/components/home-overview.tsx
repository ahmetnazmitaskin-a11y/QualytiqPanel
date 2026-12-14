"use client";

import Link from "next/link";
import { AlertTriangle, ArrowRight, BarChart3, Check, Clock3, Inbox, MessageSquareText, Send, Star, TrendingUp } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { CountUp } from "@/components/ui/count-up";
import { demoReviews, periodDatasets } from "@/lib/demo/workspace-demo";
import { useLiveData } from "@/lib/live-data";
import { integrations } from "@/lib/demo/operations-demo";
import { usePlanAccess } from "@/lib/plan-access";
import { useTeam } from "@/lib/team-store";
import { useAccountProfile, useGreeting } from "@/lib/use-account-profile";
import { RatingChart } from "./rating-chart";
import { HomeOffers } from "./home-offers";
import { Delta } from "./workspace-kit";
import styles from "./home-overview.module.css";

/*
 * Ana sayfa (2026-12-11): üstte fırsat şeridi, ortada büyük özet kartı, altta küçük kart satırı. Özet kartı alttaki
 * kartları tekrar etmez: yeni hesapta kurulum gereklilikleri, kurulum bitince bugünün öncelikleri (bekleyen, kritik,
 * onay bekleyen yorum). Qubi sohbeti artık kenar çubuğundaki Qubi düğmesiyle sağdan açılan paneldedir.
 * Kartlar yalnız mor ve siyah aileden gradyan taşır; puan düşüşünde amber durum tonu metinle birlikte kalır.
 */

const PIPELINE_ACTIVE = ["queued", "requeued", "processing", "analysis", "generation", "quality", "humanize"];
const decimal = (value: number) => value.toLocaleString("tr-TR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Kartın kendi gradyan tonu; gerçek bir durum (kritik / dikkat) tonu geçersiz kılar. */
type CardTone = "rating" | "ai" | "trend";
type CardState = "warning";

function Card({ tone, state, wide, labelledBy, eyebrow, href, hrefLabel, children }: { tone: CardTone; state?: CardState; wide?: boolean; labelledBy: string; icon?: ReactNode; eyebrow: string; href?: string; hrefLabel?: string; children: ReactNode }) {
  return (
    <article className={`${styles.card} ${wide ? styles.wide : ""}`} data-tone={state ?? tone} aria-labelledby={labelledBy}>
      <div className={styles.inner}>
        <div className={styles.top}>
          {/* Kart başlığı düz küçük etikettir (2026-12-13 denetim: her karttaki simgeli hap başlık şablon izlenimi veriyordu). */}
          <span className={styles.eyebrow}>{eyebrow}</span>
          {href ? <Link className={styles.go} href={href} aria-label={hrefLabel}><ArrowRight size={17} aria-hidden="true" /></Link> : null}
        </div>
        {children}
      </div>
    </article>
  );
}

type SetupStep = { id: string; title: string; detail: string; href: string; done: boolean };

/**
 * Yeni hesap kurulumu: yorum gelmeden önce yapılacak adımlar ve ilerleme. Durumlar canlı veriden okunur
 * (bağlantı, kaydedilmiş işletme ayarları, ekip); ekip adımı yalnız paket ekip çalışmasını içeriyorsa gösterilir.
 */
function useSetupSteps() {
  const live = useLiveData();
  const { can } = usePlanAccess();
  const settings = live.settings as { business?: { name?: string; sector?: string }; tone?: { style?: string }; onboarding?: { setupCompleted?: boolean } };
  // Kurulumu tamamlandı olarak işaretlenmiş hesapta (settings.onboarding.setupCompleted) adımlar bitmiş sayılır.
  const forced = settings.onboarding?.setupCompleted === true;
  const steps: SetupStep[] = [
    { id: "platform", title: "Platform bağlayın", detail: "Yorumlar bağladığınız platformlardan aktarılır.", href: "/dashboard/integration", done: forced || integrations.some((item) => item.status === "Bağlı" || item.status === "Hata") },
    { id: "profile", title: "İşletme profilini tamamlayın", detail: "Ad ve faaliyet kategorisi AI yanıtlarının bağlamıdır.", href: "/dashboard/settings", done: forced || Boolean(settings.business?.name && settings.business?.sector) },
    { id: "tone", title: "Marka tonunu seçin", detail: "Hitap, ton ve imza yanıtlarınızda kullanılır.", href: "/dashboard/settings?tab=tone", done: forced || Boolean(settings.tone?.style) },
  ];
  return { steps, withTeam: can("team") };
}

/** Ekip adımı ayrı bileşende: ekip verisi yalnız paket ekip çalışmasını içeriyorsa okunur. */
function SetupListWithTeam({ steps }: { steps: SetupStep[] }) {
  const team = useTeam();
  const invited = team.members.length > 1 || team.invitations.length > 0;
  return <SetupSteps steps={[...steps, { id: "team", title: "Ekip arkadaşı davet edin", detail: "Yanıtları birlikte onaylayın, şubeleri paylaştırın.", href: "/dashboard/team?invite=1", done: invited }]} />;
}

function SetupSteps({ steps }: { steps: SetupStep[] }) {
  const completed = steps.filter((step) => step.done).length;
  return (
    <div className={styles.setup}>
      <div className={styles.setupHead}>
        <h2 id="setup-title">Kurulum</h2>
        <span>{completed} / {steps.length} tamamlandı</span>
      </div>
      <span className={styles.setupMeter} role="progressbar" aria-labelledby="setup-title" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={completed}><i style={{ width: `${(completed / steps.length) * 100}%` }} /></span>
      <ol className={styles.setupList}>
        {steps.map((step) => (
          <li key={step.id}>
            <Link href={step.href} className={styles.setupRow} data-done={step.done || undefined}>
              <span className={styles.setupMark} aria-hidden="true">{step.done ? <Check size={14} /> : null}</span>
              <span className={styles.setupCopy}><strong>{step.title}</strong><small>{step.done ? "Tamamlandı" : step.detail}</small></span>
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}

function HomeCards({ onAsk }: { onAsk: (prompt: string) => void }) {
  useLiveData();
  const drafts = demoReviews.filter((review) => review.status === "draft").length;
  const inPipeline = demoReviews.filter((review) => PIPELINE_ACTIVE.includes(review.pipelineStatus ?? "")).length;
  const scheduled = demoReviews.filter((review) => review.pipelineStatus === "scheduled").length;
  // Ana sayfanın asıl sayısı yanıt bekleyen yorumlardır (denetim A-1); hat hesap nedeniyle durduysa nedeni ve yapılacak iş yazılır.
  const waiting = demoReviews.filter((review) => review.status === "pending" || review.status === "manual-review").length;
  const pauseCode = (["T05_SUBSCRIPTION_INACTIVE", "T04_QUOTA_EXHAUSTED", "T03_CONNECTION_LOST"] as const).find((code) => demoReviews.some((review) => review.status !== "answered" && review.decisionReasons?.includes(code)));
  const pause = pauseCode ? { T05_SUBSCRIPTION_INACTIVE: { text: "AI yanıtları duruyor: abonelik etkin değil.", href: "/dashboard/billing", cta: "Aboneliği etkinleştir" }, T04_QUOTA_EXHAUSTED: { text: "AI yanıtları duruyor: bu dönemin yanıt kotası doldu.", href: "/dashboard/billing", cta: "Paketi yükselt" }, T03_CONNECTION_LOST: { text: "AI yanıtları duruyor: bir platform bağlantısı düştü.", href: "/dashboard/integration", cta: "Bağlantıyı onar" } }[pauseCode] : null;
  const week = periodDatasets["7"];
  const month = periodDatasets["30"];
  // Bu dönem hiç yorum yoksa "%100 düşüş" alarm gibi okunur; yüzde yerine sade not gösterilir.
  const volumeChange = month.previousReviews && month.newReviews ? Math.round(((month.newReviews - month.previousReviews) / month.previousReviews) * 100) : null;

  // Veri yokken kartlar gösterilmez; kurulum gereklilikleri üstteki özet kartındadır.
  if (!demoReviews.length) return null;

  return (
    <section className={styles.grid} aria-label="İtibar özeti">
      {/* Qualytiq AI: haftanın hacmi ve AI hattının durumu (bilgi amaçlı, marka tonu). */}
      <Card tone="ai" wide labelledBy="home-ai-title" icon={null} eyebrow="Yanıt hattı">
        <div className={styles.split}>
          <div className={styles.copy}>
            <h2 id="home-ai-title" className={styles.lead}>Son 7 günde <CountUp value={week.newReviews} /> yeni yorum geldi</h2>
            {pause ? <p className={styles.pause}>{pause.text} <Link href={pause.href}>{pause.cta}</Link></p> : null}
            <div className={styles.actions}>
              {/* Kart eylemleri tek görünümde (denetim A-4): ikisi de çerçeveli küçük düğme. */}
              <Button type="button" variant="outline" size="sm" onClick={() => onAsk("Bugünün itibar önceliklerini özetle")}>Bugünü özetle</Button>
              <Button asChild variant="outline" size="sm"><Link href="/dashboard/ai">AI Yanıtlar&apos;a git <ArrowRight size={15} aria-hidden="true" /></Link></Button>
            </div>
          </div>
          <ul className={styles.rows} aria-label="AI yanıt hattı">
            <li><Link href="/dashboard/reviews/pending"><Inbox size={15} aria-hidden="true" /><span className={styles.rowLabel}>Yanıt bekleyen yorum</span><strong><CountUp value={waiting} /></strong></Link></li>
            <li><Link href="/dashboard/ai"><Send size={15} aria-hidden="true" /><span className={styles.rowLabel}>Onay bekleyen taslak</span><strong><CountUp value={drafts} /></strong></Link></li>
            <li><Link href="/dashboard/ai"><Clock3 size={15} aria-hidden="true" /><span className={styles.rowLabel}>Hazırlanan ve yayına hazır</span><strong><CountUp value={inPipeline + scheduled} /></strong></Link></li>
          </ul>
        </div>
      </Card>

      {/* Ortalama puan: işletme sahibinin ilk sorusu. Kart her zaman menekşe → okyanus geçişindedir; düşüş metinle ve değişim çipiyle gösterilir. */}
      <Card tone="rating" labelledBy="home-rating-title" icon={<Star size={13} />} eyebrow="Ortalama puan" href="/dashboard/analytics" hrefLabel="Puan trendini Analizler'de aç">
        <h2 id="home-rating-title" className={styles.metric}>
          {month.score > 0 ? <><strong><CountUp value={month.score} decimals={1} /></strong><span>/ 5 · son 30 gün</span></> : <><strong>—</strong><span>puan yok</span></>}
        </h2>
        {month.score > 0 ? (
          <div className={styles.rating}>
            {/* Değer sıfıra yuvarlanınca Delta boş kalıyordu ve satır "önceki 30 güne göre" diye yarım görünüyordu (denetim A-2). */}
            <p className={styles.change}>
              {Math.round(month.trend * 10) / 10 ? <Delta value={Math.round(month.trend * 10) / 10} suffix=" puan" /> : <span className={styles.flat}>Değişim yok</span>}
              <span>önceki 30 güne göre</span>
            </p>
            {month.chart.length > 2 ? <RatingChart points={month.chart} average={month.score} label={`Son 30 günün puan eğrisi: ${month.chart.map((point) => `${point.label} ${decimal(point.value)}`).join(", ")}`} /> : null}
          </div>
        ) : <p className={styles.note}>Son 30 günde puanlı yorum gelmedi.</p>}
      </Card>

      {/* Son 30 gün: yorum hacmi ve önceki döneme göre değişim; ayrıntı Analizler'de. */}
      <Card tone="trend" labelledBy="home-trend-title" icon={<BarChart3 size={13} />} eyebrow="Yorum hacmi" href="/dashboard/analytics" hrefLabel="İtibar analizini aç">
        <h2 id="home-trend-title" className={styles.metric}><strong><CountUp value={month.newReviews} /></strong><span>yorum · son 30 gün</span></h2>
        {volumeChange !== null ? <p className={styles.change}><Delta value={volumeChange} suffix="%" /><span>önceki 30 güne göre</span></p> : null}
        <ul className={styles.rows} aria-label="Analizler">
          <li><Link href="/dashboard/analytics"><TrendingUp size={15} aria-hidden="true" /><span className={styles.rowLabel}>Yanıt süreleri</span><ArrowRight size={15} aria-hidden="true" /></Link></li>
          <li><Link href="/dashboard/ai/insights"><MessageSquareText size={15} aria-hidden="true" /><span className={styles.rowLabel}>İçgörüler</span><ArrowRight size={15} aria-hidden="true" /></Link></li>
        </ul>
      </Card>
    </section>
  );
}

/** Bugünün öncelikleri: alttaki kartlarda olmayan, eylem gerektiren sayılar. */
function TodayList() {
  useLiveData();
  const open = demoReviews.filter((review) => review.status === "pending" || review.status === "manual-review");
  const critical = open.filter((review) => review.priority === "Kritik").length;
  const drafts = demoReviews.filter((review) => review.status === "draft").length;
  const items = [
    { id: "open", icon: <Inbox size={16} />, label: "Yanıt bekleyen yorum", value: open.length, href: "/dashboard/reviews/pending" },
    { id: "critical", icon: <AlertTriangle size={16} />, label: "Kritik yorum", value: critical, href: "/dashboard/reviews/pending", tone: critical ? "danger" : undefined },
    { id: "drafts", icon: <Send size={16} />, label: "Onayınızı bekleyen taslak", value: drafts, href: "/dashboard/ai" },
  ];
  return (
    <ul className={styles.today} aria-label="Bugünün öncelikleri">
      {items.map((item) => (
        <li key={item.id}>
          <Link href={item.href} className={styles.todayRow} data-tone={item.tone}>
            <span className={styles.todayIcon} aria-hidden="true">{item.icon}</span>
            <span className={styles.todayLabel}>{item.label}</span>
            <strong><CountUp value={item.value} /></strong>
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Özet kartı: selamlama + duruma göre kurulum gereklilikleri ya da bugünün öncelikleri. */
function HomeBrief({ onAsk }: { onAsk: (prompt: string) => void }) {
  useLiveData();
  const greeting = useGreeting();
  const firstName = useAccountProfile().name.split(" ")[0];
  const { steps, withTeam } = useSetupSteps();
  const hasReviews = demoReviews.length > 0;
  const setupLeft = steps.some((step) => !step.done);
  const showSetup = !hasReviews || setupLeft;
  return (
    <section className={styles.brief} aria-labelledby="home-title">
      <div className={styles.briefCopy}>
        <h1 id="home-title">{firstName ? `${greeting}, ${firstName}.` : `${greeting}.`}</h1>
        <p>{showSetup
          ? (hasReviews ? "Birkaç adım kaldı. Tamamladığınızda AI yanıtları işletmenizin diliyle ve doğru bağlamla hazırlanır." : "Qualytiq'i kullanmaya başlamak için önce bir yorum platformu bağlayın; yorumlarınız aktarılınca puanınız, bekleyen yorumlar ve AI yanıt hattı burada özetlenir.")
          : "Yanıt bekleyen yorumlar ve onayınızı bekleyen taslaklar aşağıda. Ayrıntı için satıra tıklayın ya da Qubi'den özet isteyin."}</p>
        <div className={styles.briefActions}>
          {showSetup && !hasReviews ? <Button asChild><Link href="/dashboard/integration">Platform bağla</Link></Button> : null}
          <Button type="button" variant="outline" onClick={() => onAsk(showSetup ? "Kurulumu tamamlamam için neler gerekiyor?" : "Bugünün itibar önceliklerini özetle")}>{showSetup ? "Qubi'ye kurulumu sor" : "Bugünü özetle"}</Button>
        </div>
      </div>
      <div className={styles.briefSide}>
        {showSetup ? (withTeam ? <SetupListWithTeam steps={steps} /> : <SetupSteps steps={steps} />) : <TodayList />}
      </div>
    </section>
  );
}

/** Ana sayfa: fırsat şeridi + özet kartı + küçük kart satırı. */
export function HomeOverview({ onAsk }: { onAsk: (prompt: string) => void }) {
  return (
    <div className={styles.home} data-home-page="">
      <div className={styles.overview}>
        <HomeOffers />
        <HomeBrief onAsk={onAsk} />
        <HomeCards onAsk={onAsk} />
      </div>
    </div>
  );
}
