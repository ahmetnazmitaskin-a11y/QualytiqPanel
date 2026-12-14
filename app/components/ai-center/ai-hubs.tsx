"use client";

import {
  ArrowRightIcon as AnimatedArrowRightIcon,
  ChevronDownIcon as AnimatedChevronDownIcon,
  LightbulbIcon as AnimatedLightbulbIcon,
  RefreshCwIcon as AnimatedRefreshCwIcon,
  SlidersHorizontalIcon as AnimatedSlidersHorizontalIcon,
  ThumbsDownIcon as AnimatedThumbsDownIcon,
  ThumbsUpIcon as AnimatedThumbsUpIcon,
} from "@animateicons/react/lucide";
import { AnimatePresence, motion } from "motion/react";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Building2, CheckCircle2, Lightbulb, LoaderCircle, Quote, ShieldAlert, ShieldCheck, Undo2, XCircle } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { InteractiveAnimatedIcon } from "@/components/ui/interactive-animated-icon";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { UnifiedSelect } from "@/components/ui/controls";
import {
  confidenceBuckets,
  insightSummary,
  insights,
  qualityChecks,
  riskCategories,
  risks,
  seoKeywords,
  suggestions,
  summaryActions,
  summaryTopics,
  trendMovers,
  type DemoRisk,
} from "@/lib/demo/ai-center-demo";
import { cn } from "@/lib/utils";
import { generateInsightRun, setReviewStatus, useLiveData } from "@/lib/live-data";
import { PLAN_FEATURES, planName, usePlanAccess, type PlanFeature } from "@/lib/plan-access";
import { branchStats } from "@/lib/demo/operations-demo";
import { demoReviews, periodDatasets } from "@/lib/demo/workspace-demo";
import { PERIOD_LABELS } from "@/lib/periods";
import { Chip, EASE_OUT, EmptyState, IconTile, Meter, Panel, Reveal, Sparkline, type ChipTone } from "../workspace-kit";
import { SummaryBand, bandPrimaryClass } from "../summary-band";
import { AI_THRESHOLDS, AiHeader, thresholdTone } from "./ai-shared";
import styles from "./ai-center.module.css";
import hub from "./ai-hubs.module.css";

/* ================================================================ Ortak parçalar */

/** Pro+ bölümler (Trend, SEO) daha düşük pakette veriyle birlikte önizleme çipi taşır. */
function PreviewChip({ feature }: { feature: PlanFeature }) {
  const { can } = usePlanAccess();
  if (can(feature)) return null;
  return <Chip tone="warning" dot>{planName(PLAN_FEATURES[feature].minPlan)} · önizleme</Chip>;
}

/* ================================================================ AI İçgörüler
   Yönetici özeti bandı, içgörü kartları, öneri kararları, aksiyonlar; Trend ve SEO Pro+ bölümleridir. */

type Decision = "open" | "accepted" | "rejected";
/* Etki bir fayda ölçüsüdür; risk renkleri (kırmızı/sarı) kullanılmaz. */
const impactTone: Record<string, ChipTone> = { Yüksek: "brand", Orta: "info", Düşük: "neutral" };
const periodLabels: Record<string, string> = PERIOD_LABELS;

export function AiInsightsHub() {
  useLiveData();
  if (!insights.length) return <InsightsEmpty />;
  return <AiInsightsContent />;
}

/** İçgörü henüz üretilmediyse: yorum varsa üretme eylemi (effort high), yoksa platform bağlama yönlendirmesi. */
function InsightsEmpty() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async () => {
    setBusy(true);
    setError("");
    try { await generateInsightRun("30", "all"); } catch (failure) { setError(failure instanceof Error ? failure.message : "İçgörü üretilemedi."); } finally { setBusy(false); }
  };
  // Sayı Analizler'in 30 günlük kümesiyle aynıdır (arşiv hariç); sunucu da aynı pencereyi kullanır.
  const { newReviews: monthCount, score, response } = periodDatasets["30"];
  if (monthCount >= 3) {
    return (
      <div className={styles.page}>
        <AiHeader section="insights" />
        <SummaryBand id="insight-ready" tone="violet" label="Analiz kapsamı" watermark={<Lightbulb size={180} />}
          eyebrow="Son 30 gün · Tüm şubeler" title="Yorumlarınız analize hazır"
          tiles={[
            { label: "Yorum", value: monthCount },
            { label: "Ortalama puan", value: score, decimals: 2, suffix: " / 5" },
            { label: "Yanıt oranı", value: response, prefix: "%" },
          ]}>
          <p>İlk analiz yaklaşık bir dakika sürer. AI yanıt hakkınızdan düşmez.</p>
          <div><Button className={bandPrimaryClass} onClick={() => void run()} disabled={busy} aria-busy={busy}>
            {busy ? <><LoaderCircle size={16} className={styles.spin} aria-hidden="true" />Yorumlar inceleniyor…</> : <>İçgörü üret <ArrowRight size={16} aria-hidden="true" /></>}
          </Button></div>
        </SummaryBand>
        <Panel id="insight-guide" title="Analiz sonucunda neler göreceksiniz?">
          <ol className={hub.insightGuide}>
            <li><strong>Yönetici özeti</strong><p>Müşterilerin en çok konuştuğu konuları ve dönem içindeki değişimleri görün.</p></li>
            <li><strong>Yorumlardan kanıtlar</strong><p>Her bulgunun dayandığı yorumları okuyup nedenini inceleyin.</p></li>
            <li><strong>Öncelikli öneriler</strong><p>En çok etki yaratabilecek işleri değerlendirin ve kararlarınızı kaydedin.</p></li>
          </ol>
        </Panel>
        {error ? <p className={styles.ruleNote} role="alert"><ShieldAlert size={14} aria-hidden="true" />{error}</p> : null}
      </div>
    );
  }
  // Yorum var ama son 30 günde 3'ten azsa platform bağlama önerilmez: veri zaten akıyor, yeterli yorum bekleniyor.
  if (demoReviews.length) {
    return (
      <div className={styles.page}>
        <AiHeader section="insights" />
        <EmptyState icon={<ShieldCheck size={20} />} title="İçgörü için yeterli yorum yok" description={`İçgörü üretmek için son 30 günde en az 3 yorum gerekir; şu an ${monthCount.toLocaleString("tr-TR")} yorum var. Yeni yorumlar geldikçe bu sayfa üretime hazır hale gelir.`} action={<Button asChild variant="outline"><Link href="/dashboard/reviews">Yorumlara git</Link></Button>} />
      </div>
    );
  }
  return (
    <div className={styles.page}>
      <AiHeader section="insights" />
      <EmptyState icon={<ShieldCheck size={20} />} title="Henüz içgörü yok" description="AI içgörüleri, aktarılan yorumlardan dönem dönem üretilir. Platformlarınızı bağladığınızda özet, öneri ve trendler burada oluşur." action={<Button asChild><Link href="/dashboard/integration">Platform bağla</Link></Button>} />
    </div>
  );
}

function AiInsightsContent() {
  const reducedMotion = useReducedMotion();
  const [period, setPeriod] = useState<"7" | "30" | "365">(["7", "30", "365"].includes(insightSummary.period) ? insightSummary.period as "7" | "30" | "365" : "30");
  const [branch, setBranch] = useState(insightSummary.branch || "all");
  const [refreshing, setRefreshing] = useState(false);
  const [runError, setRunError] = useState("");
  const runKey = insightSummary.createdAt;
  const { can } = usePlanAccess();
  const [category, setCategory] = useState<"all" | "Operasyon" | "Ürün" | "Hizmet">("all");
  // Bütün içgörüler kapalı başlar; kullanıcı istediğini açar.
  const [openId, setOpenId] = useState<string | null>(null);
  const decisionKey = `qualytiq:insight-decisions:${insightSummary.createdAt}`;
  const [decisions, setDecisionsState] = useState<Record<string, Decision>>(() => { try { return JSON.parse(window.localStorage.getItem(decisionKey) ?? "{}"); } catch { return {}; } });
  const setDecisions = (update: (current: Record<string, Decision>) => Record<string, Decision>) => setDecisionsState((current) => { const next = update(current); try { window.localStorage.setItem(decisionKey, JSON.stringify(next)); } catch { /* yalnız bu oturum */ } return next; });
  const visibleInsights = insights.filter((insight) => category === "all" || insight.category === category);
  const openSuggestions = suggestions.filter((item) => (decisions[item.id] ?? "open") === "open");
  const decided = suggestions.filter((item) => (decisions[item.id] ?? "open") !== "open");
  const highImpact = insights.filter((insight) => insight.impact >= 70).length;
  const updatedAt = insightSummary.createdAt ? new Date(insightSummary.createdAt).toLocaleString("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";

  // Yeni çalıştırma gpt-6-luna ile (effort high) seçili dönem ve şube için üretilir.
  const refresh = async () => {
    setRefreshing(true);
    setRunError("");
    try { await generateInsightRun(period, branch); } catch (failure) { setRunError(failure instanceof Error ? failure.message : "İçgörü üretilemedi."); } finally { setRefreshing(false); }
  };
  // Bant yalnız son çalıştırmanın kapsamını yazar; seçiciler bir sonraki üretimin girdisidir.
  const currentPeriod = insightSummary.period || "30";
  const currentBranch = insightSummary.branch || "all";
  const scopeLabel = `${periodLabels[currentPeriod] ?? PERIOD_LABELS["30"]} ·${currentBranch === "all" ? "Tüm şubeler" : currentBranch}`;
  const scopeChanged = period !== currentPeriod || branch !== currentBranch;
  const decide = (id: string, decision: Decision) => setDecisions((current) => ({ ...current, [id]: decision }));

  const showTrend = trendMovers.length > 0;
  const showSeo = seoKeywords.length > 0;

  const activeMovers = trendMovers.filter((mover) => mover.points.some(Boolean));
  return (
    <div className={cn(styles.page, hub.insightsScope)}>
      <AiHeader section="insights" actions={<>
        <UnifiedSelect value={branch} onValueChange={setBranch} ariaLabel="Şube" icon={<Building2 size={16} />} className="branch-select" options={[{ value: "all", label: "Tüm şubeler" }, ...branchStats.map((item) => ({ value: item.name, label: item.name }))]} />
        <UnifiedSelect value={period} onValueChange={(value) => setPeriod(value as typeof period)} ariaLabel="Dönem" className="period-select" options={[{ value: "7", label: PERIOD_LABELS["7"] }, { value: "30", label: PERIOD_LABELS["30"] }, ...(can("analytics.yearly") ? [{ value: "365", label: PERIOD_LABELS["365"] }] : [])]} />
        <Button onClick={() => void refresh()} disabled={refreshing}><motion.span className={styles.inlineIcon} animate={refreshing && !reducedMotion ? { rotate: 360 } : { rotate: 0 }} transition={refreshing ? { duration: 0.9, repeat: Infinity, ease: "linear" } : { duration: 0 }}><AnimatedRefreshCwIcon size={16} isAnimated={false} aria-hidden="true" /></motion.span>{refreshing ? "Üretiliyor…" : scopeChanged ? "Bu kapsam için üret" : "Yenile"}</Button>
      </>} />

      <AnimatePresence mode="wait" initial={false}>
        {refreshing ? (
          <motion.span key="loading" className={cn(styles.skeleton, hub.bandSkeleton)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} aria-busy="true" aria-label="Özet hazırlanıyor" />
        ) : (
          <motion.div key={`summary-${runKey}`} initial={reducedMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }}>
            <Reveal index={0}>
              <SummaryBand
                id="insight-summary-title"
                tone="violet"
                label="İçgörü özeti"
                watermark={<Lightbulb size={190} />}
                eyebrow="Yönetici özeti"
                title={insightSummary.headline || "Son içgörü özeti"}
                tiles={[
                  { label: "İçgörü", value: insights.length, detail: highImpact ? `${highImpact} yüksek etkili` : undefined },
                  { label: "Karar bekleyen öneri", value: openSuggestions.length, detail: `Bu cihazdaki kararlar: ${decided.length}` },
                  { label: "İncelenen yorum", value: insightSummary.reviewCount },
                ]}
              >
                {insightSummary.summary ? <p>{insightSummary.summary}</p> : null}
                <small>Kapsam: {scopeLabel}{updatedAt ? ` · Güncellendi: ${updatedAt}` : ""}</small>
              </SummaryBand>
            </Reveal>
          </motion.div>
        )}
      </AnimatePresence>
      {runError ? <p className={styles.ruleNote} role="alert"><ShieldAlert size={14} aria-hidden="true" />{runError}</p> : null}

      <div className={cn(styles.twoColWide, hub.insightRow)}>
        <div className={hub.insightMain}>
        <Reveal index={1} className={styles.minw0}>
          <Panel id="insight-list" title="İçgörüler" action={<SegmentedControl value={category} onValueChange={setCategory} ariaLabel="İçgörü kategorisi" options={[{ value: "all", label: "Tümü" }, { value: "Operasyon", label: "Operasyon" }, { value: "Ürün", label: "Ürün" }, { value: "Hizmet", label: "Hizmet" }]} className={styles.compactSegmented} />}>
            {visibleInsights.length ? (
              <motion.ul className={styles.insightList} layout={!reducedMotion}>
                <AnimatePresence initial={false} mode="popLayout">
                  {visibleInsights.map((insight, index) => {
                    const open = openId === insight.id;
                    return (
                      <motion.li key={insight.id} layout={!reducedMotion} initial={reducedMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98 }} transition={{ duration: 0.26, ease: EASE_OUT, delay: reducedMotion ? 0 : index * 0.04 }} className={cn(styles.insightCardItem, open && styles.insightCardOpen)}>
                        {/* Her içgörü kendi kartıdır; aynı anda tek kart açılır, kanıt yorumlar kartın içinde kalır. */}
                        <button type="button" className={styles.insightToggle} onClick={() => setOpenId(open ? null : insight.id)} aria-expanded={open} aria-controls={`insight-body-${insight.id}`}>
                          <IconTile tone="violet" size="sm"><AnimatedLightbulbIcon size={16} duration={0.7} aria-hidden="true" /></IconTile>
                          <span className={styles.insightTitle}><strong>{insight.title}</strong><small>{insight.category} · {insight.evidence.length} yorumda geçiyor · AI güveni %{insight.confidence}</small></span>
                          <span className={styles.insightImpact}><small>Etki %{insight.impact}</small><Meter value={insight.impact} tone="violet" label={`Etki yüzde ${insight.impact}`} /></span>
                          <motion.span className={styles.insightChevron} animate={{ rotate: open ? 180 : 0 }} transition={{ duration: reducedMotion ? 0 : 0.2 }} aria-hidden="true"><AnimatedChevronDownIcon size={18} isAnimated={false} /></motion.span>
                        </button>
                        <AnimatePresence initial={false}>
                          {open ? (
                            <motion.div key="body" id={`insight-body-${insight.id}`} className={styles.insightBody} initial={reducedMotion ? false : { height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={reducedMotion ? { opacity: 0 } : { height: 0, opacity: 0 }} transition={{ duration: reducedMotion ? 0 : 0.24, ease: EASE_OUT }}>
                              <div className={styles.insightBodyInner}>
                                <div className={styles.insightGrid}>
                                  <div><h4>Neden</h4><p>{insight.why}</p></div>
                                  <div><h4>Ne yapmalı</h4><p>{insight.suggestion}</p></div>
                                </div>
                                <section className={styles.evidenceBlock} aria-label={`${insight.title}: kanıt yorumlar`}>
                                  <h4>Müşteriler ne diyor</h4>
                                  {/* Kanıt bağlantısı: yorumu Yorumlar'da yazar adıyla arar. */}
                                  <ul className={styles.evidence}>{insight.evidence.map((item, quoteIndex) => <li key={`${quoteIndex}-${item.name}`}><Quote size={15} aria-hidden="true" /><span><p>{item.quote}</p><small>{item.name} · {item.branch} · <Link href={`/dashboard/reviews?query=${encodeURIComponent(item.name)}`} className={styles.evidenceLink}>Yorumlarda bul</Link></small></span></li>)}</ul>
                                </section>
                              </div>
                            </motion.div>
                          ) : null}
                        </AnimatePresence>
                      </motion.li>
                    );
                  })}
                </AnimatePresence>
              </motion.ul>
            ) : <p className={hub.note}>Bu kategoride içgörü yok.</p>}
          </Panel>
        </Reveal>
          {summaryActions.length ? (
            <Reveal index={2}>
              <Panel id="summary-actions" title="Öncelikli aksiyonlar">
                <ol className={styles.actionList}>
                  {summaryActions.map((action, index) => (
                    <li key={`${index}-${action.title}`}><span className={styles.actionIndex}>{index + 1}</span><span><strong>{action.title}</strong><small>{action.detail}</small></span></li>
                  ))}
                </ol>
              </Panel>
            </Reveal>
          ) : null}
        </div>

        <div className={hub.insightSide}>
          <Reveal index={3}>
            <Panel id="suggestion-queue" title="Öneriler" description="Kararlar yalnız bu cihazda saklanır; görev oluşturmaz.">
              {openSuggestions.length ? (
                <motion.ul className={styles.suggestionList} layout={!reducedMotion}>
                  <AnimatePresence initial={false} mode="popLayout">
                    {openSuggestions.map((item) => (
                      <motion.li key={item.id} layout={!reducedMotion} initial={reducedMotion ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: 16, transition: { duration: 0.18 } }} transition={{ duration: reducedMotion ? 0 : 0.24, ease: EASE_OUT }}>
                        <span className={styles.topicName}><strong>{item.title}</strong><small>{item.owner} · {item.scope}</small></span>
                        <Chip tone={impactTone[item.impact]}>{item.impact} etki</Chip>
                        <span className={styles.suggestionActions}>
                          <Button variant="ghost" aria-label={`${item.title} önerisini reddet`} onClick={() => decide(item.id, "rejected")}><InteractiveAnimatedIcon icon={AnimatedThumbsDownIcon} size={16} />Reddet</Button>
                          <Button variant="outline" aria-label={`${item.title} önerisini kabul et`} onClick={() => decide(item.id, "accepted")}><InteractiveAnimatedIcon icon={AnimatedThumbsUpIcon} size={16} />Kabul</Button>
                        </span>
                      </motion.li>
                    ))}
                  </AnimatePresence>
                </motion.ul>
              ) : <p className={hub.note}>Tüm önerilere karar verdiniz.</p>}
              {decided.length ? (
                <ul className={styles.decidedList} aria-label="Karar verilen öneriler">
                  {decided.map((item) => (
                    <li key={item.id}>
                      {decisions[item.id] === "accepted" ? <CheckCircle2 size={15} className={styles.up} aria-label="Kabul edildi" /> : <XCircle size={15} className={styles.down} aria-label="Reddedildi" />}
                      <span>{item.title}</span>
                      <Button variant="ghost" size="icon" aria-label={`${item.title} kararını geri al`} onClick={() => decide(item.id, "open")}><Undo2 size={15} aria-hidden="true" /></Button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </Panel>
          </Reveal>
        </div>
      </div>

      {showTrend || showSeo ? (
        <div className={showTrend && showSeo ? hub.pair : styles.trendSingle}>
          {showTrend ? (
            <Reveal index={4} className={cn(styles.minw0, hub.fill)}>
              <Panel id="topic-movers" title="Öne çıkan konular" action={<span className={hub.headTools}><PreviewChip feature="ai.trend" /><Link href="/dashboard/analytics" className={styles.textLink}>Puan eğilimi <ArrowRight size={14} aria-hidden="true" /></Link></span>}>
                {/* Verisiz konular listelenmez; hiçbirinde veri yoksa tek boş durum (denetim #24). */}
                {activeMovers.length ? <ul className={styles.moverList}>
                  {/* Çizgi konunun kendi duygusundaki haftalık sayısıdır; iyiye giden konu yeşil, kötüye giden kırmızı. */}
                  {activeMovers.map((mover) => (
                    <li key={`${mover.label}-${mover.note}`}>
                      <span className={styles.topicName}><strong>{mover.label}</strong><small>{mover.note}</small></span>
                      {mover.points.some(Boolean) ? <><Sparkline points={mover.points} fromZero tone={mover.good ? "green" : "coral"} className={styles.moverSpark} label={`${mover.label}: son 6 haftanın yorum sayısı ${mover.points.join(", ")}`} />
                      <span className={cn(styles.delta, mover.good ? styles.up : styles.down)}>{mover.change > 0 ? "↑" : mover.change < 0 ? "↓" : "→"} %{Math.abs(mover.change)}</span></> : null}
                    </li>
                  ))}
                </ul> : <p className={styles.panelNote}>Son 6 haftada konu bazında yorum yok. Yorum geldikçe yükselen ve düşen konular burada görünür.</p>}
                {summaryTopics.length ? <p className={styles.panelNote}>En çok konuşulanlar: {summaryTopics.map((topic) => `${topic.label} %${topic.share}`).join(" · ")}</p> : null}
              </Panel>
            </Reveal>
          ) : null}
          {showSeo ? (
            <Reveal index={5} className={cn(styles.minw0, hub.fill)}>
              <Panel id="seo-keywords" title="SEO & anahtar kelimeler" description="Yanıtlarda kullanıldığında arama görünürlüğünü artıran ifadeler." action={<PreviewChip feature="ai.seo" />}>
                <ul className={hub.keywords}>
                  {seoKeywords.slice(0, 8).map((item) => (
                    <li key={item.keyword}>{item.keyword}<small>{item.intent ? `${item.intent} · ` : ""}{item.mentions} yorum</small></li>
                  ))}
                </ul>
              </Panel>
            </Reveal>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/* ================================================================ Risk & Kalite
   Risk özeti bandı, risk kuyruğu, kategori dağılımı, güven dağılımı ve son kalite kontrolleri.
   Politika ayarları yalnız Şirket ayarları > AI kuralları'nda düzenlenir. */

const severityTone: Record<DemoRisk["severity"], ChipTone> = { Kritik: "danger", Yüksek: "warning", Orta: "info" };
/** Güven aralığı etiketi Türkçe yüzde yazımıyla: "<60" → "<%60", "60–70" → "%60–70". */
const bucketLabel = (label: string) => label.startsWith("<") ? `<%${label.slice(1)}` : `%${label}`;
const riskStatusTone: Record<DemoRisk["status"], ChipTone> = { Açık: "danger", İncelemede: "info", Çözüldü: "success" };

const needsReview = (item: (typeof demoReviews)[number]) =>
  (item.status === "draft" || item.status === "manual-review") && Boolean(item.draft?.trim()) && item.confidence < AI_THRESHOLDS.publish;

export function AiRiskQualityHub() {
  useLiveData();
  if (!risks.length && !qualityChecks.length && !demoReviews.some(needsReview)) {
    // Yorumlar akıyorsa boşluk iyi haberdir; platform bağlama yalnız hiç yorum yokken önerilir.
    if (demoReviews.length) {
      return (
        <div className={styles.page}>
          <AiHeader section="risks" />
          <EmptyState icon={<ShieldCheck size={20} />} title="Açık risk yok" description="Yorumlarınızda sağlık, hukuki veya kriz riski bulunmadı. Riskli bir yorum geldiğinde burada sıralanır ve otomatik yayına girmez." action={<Button asChild variant="outline"><Link href="/dashboard/settings?tab=ai">Risk ve yayın kuralları</Link></Button>} />
        </div>
      );
    }
    return (
      <div className={styles.page}>
        <AiHeader section="risks" />
        <EmptyState icon={<ShieldCheck size={20} />} title="Henüz risk sinyali yok" description="Riskli yorumlar (sağlık, hukuki, kriz) ve AI taslaklarının kalite kontrolleri yorum aktarımı başladığında burada listelenir." action={<Button asChild><Link href="/dashboard/integration">Platform bağla</Link></Button>} />
      </div>
    );
  }
  return <AiRiskQualityContent />;
}

function AiRiskQualityContent() {
  const reducedMotion = useReducedMotion();
  const [severity, setSeverity] = useState<"all" | DemoRisk["severity"]>("all");
  // Kuyruk varsayılan olarak yalnız açık/incelemedeki riskleri gösterir; çözülenler isteğe bağlı açılır (denetim #11).
  const [showResolved, setShowResolved] = useState(false);
  const [riskError, setRiskError] = useState("");
  const router = useRouter();
  // Satır başına meşgul durum: hangi riskte hangi eylemin sürdüğü.
  const [busyRisk, setBusyRisk] = useState<{ id: DemoRisk["id"]; action: "reply" | "review" | "reopen" } | null>(null);
  const run = async (risk: DemoRisk, action: "reply" | "review" | "reopen") => {
    setRiskError("");
    setBusyRisk({ id: risk.id, action });
    try {
      // "Yanıtla" yorumu önce insan incelemesine alır, sonra AI Yanıtlar'da açar.
      await setReviewStatus(risk.reviewId, action === "reopen" ? "pending" : "manual-review");
      if (action === "reply") router.push(`/dashboard/ai?review=${risk.reviewId}`);
    } catch (failure) {
      setRiskError(failure instanceof Error ? failure.message : "İşlem tamamlanamadı.");
    } finally {
      setBusyRisk(null);
    }
  };
  const isBusy = (risk: DemoRisk, action: "reply" | "review" | "reopen") => busyRisk?.id === risk.id && busyRisk.action === action;
  const spinner = <LoaderCircle size={16} className={styles.spin} aria-hidden="true" />;
  const resolvedCount = risks.filter((risk) => risk.status === "Çözüldü").length;
  const visible = risks.filter((risk) => (severity === "all" || risk.severity === severity) && (showResolved || risk.status !== "Çözüldü"));
  const unresolved = risks.filter((risk) => risk.status !== "Çözüldü");
  const critical = unresolved.filter((risk) => risk.severity === "Kritik").length;
  const high = unresolved.filter((risk) => risk.severity === "Yüksek").length;
  const bucketTotal = confidenceBuckets.reduce((sum, bucket) => sum + bucket.value, 0);
  const maxBucket = Math.max(1, ...confidenceBuckets.map((bucket) => bucket.value));
  // Otomatik yayın güven eşiği tek kaynaktan (AI_THRESHOLDS); güven ve sayılar gerçek yorumlardan hesaplanır.
  const threshold = AI_THRESHOLDS.publish;
  const scored = demoReviews.filter((item) => item.status === "draft" || item.status === "manual-review" || item.status === "answered");
  const averageConfidence = scored.length ? Math.round(scored.reduce((sum, item) => sum + item.confidence, 0) / scored.length) : 0;
  // Yalnız henüz yayımlanmamış taslaklar (onay veya inceleme bekleyen) sayılır.
  const waiting = scored.filter(needsReview);
  const belowThreshold = waiting.length;
  const batch = waiting.slice(0, 40);

  const headline = critical
    ? `${critical} kritik risk hemen kontrolünüzü bekliyor`
    : unresolved.length ? "Açık riskler incelenmeyi bekliyor" : "Açık risk yok";
  const takeaway = critical
    ? "Kritik yorumlarda AI taslağı otomatik yayınlanmaz. Kuyruktan incelemeye alın, yanıtı AI Yanıtlar'da onaylayın."
    : unresolved.length
      ? `${high ? "Yüksek önemli sinyalleri 24 saat içinde" : "Açık sinyalleri"} incelemeye almanız önerilir.`
      : belowThreshold
        ? "Güven eşiğinin altındaki taslakları yayınlamadan önce inceleyin."
        : "Yeni riskli yorumlar burada görünür. Kritik yorumlar her zaman insan onayı gerektirir.";

  return (
    <div className={cn(styles.page, hub.riskScope)}>
      <AiHeader section="risks" actions={
        <Button variant="ghost" asChild><Link href="/dashboard/settings?tab=ai"><InteractiveAnimatedIcon icon={AnimatedSlidersHorizontalIcon} size={16} />Eşik ve yayın kuralları</Link></Button>
      } />

      <Reveal index={0}>
        <SummaryBand
          id="risk-summary-title"
          // Bant rengi duruma göre: kritik risk varsa kırmızı, açık sinyal varsa kehribar, risk yoksa sakin yeşil (denetim #11, #15).
          tone={critical ? "rose" : unresolved.length ? "amber" : "teal"}
          label="Risk ve kalite özeti"
          watermark={<ShieldAlert size={190} />}
          eyebrow={<><ShieldCheck size={13} aria-hidden="true" />Risk ve kalite</>}
          title={headline}
          tiles={[
            { label: "Açık risk", value: unresolved.length, detail: high ? `${high} yüksek önemli` : undefined },
            scored.length ? { label: "Ortalama AI güveni", value: averageConfidence, prefix: "%", detail: `Yayın eşiği %${threshold}` } : { label: "Değerlendirilen taslak", value: 0, detail: "Henüz güven puanı yok" },
            { label: "Eşiğin altında bekleyen taslak", value: belowThreshold },
          ]}
        >
          <p>{takeaway}</p>
          <div>
            {belowThreshold > 0 && <Button asChild className={unresolved.length ? undefined : bandPrimaryClass} variant={unresolved.length ? "outline" : "default"}>
              <Link href={`/dashboard/ai?reviews=${batch.map((item) => item.id).join(",")}`}>{belowThreshold > batch.length ? "İlk 40 taslağı incele" : "Taslakları incele"} <ArrowRight size={16} aria-hidden="true" /></Link>
            </Button>}
            <Button asChild variant={belowThreshold && !unresolved.length ? "outline" : "default"} className={belowThreshold && !unresolved.length ? undefined : bandPrimaryClass}><Link href="/dashboard/reviews/manual-review">İnceleme kuyruğu <ArrowRight size={16} aria-hidden="true" /></Link></Button>
          </div>
        </SummaryBand>
      </Reveal>
      {riskError ? <p className={styles.ruleNote} role="alert"><ShieldAlert size={14} aria-hidden="true" />{riskError}</p> : null}

      <Reveal index={1} className={styles.minw0}>
          <Panel id="risk-queue" title="Risk kuyruğu" bodyClassName={hub.queueBody} action={unresolved.length || showResolved ? <SegmentedControl value={severity} onValueChange={setSeverity} ariaLabel="Risk önemi" options={[{ value: "all", label: "Tümü" }, { value: "Kritik", label: "Kritik" }, { value: "Yüksek", label: "Yüksek" }, { value: "Orta", label: "Orta" }]} className={styles.compactSegmented} /> : undefined}>
            {visible.length ? (
              <motion.ul className={styles.riskRows} layout={!reducedMotion}>
                <AnimatePresence initial={false} mode="popLayout">
                  {visible.map((risk, index) => (
                    <motion.li key={risk.id} layout={!reducedMotion} initial={reducedMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: reducedMotion ? 0 : 0.24, ease: EASE_OUT, delay: reducedMotion ? 0 : Math.min(index, 8) * 0.03 }} className={cn(styles.riskRow, hub.riskRow)}>
                      <div className={styles.riskMain}>
                        <div className={styles.riskMeta}><Chip tone={severityTone[risk.severity]} dot>{risk.severity}</Chip><span>{risk.category}</span><span aria-hidden="true">·</span><span>{risk.detected}</span></div>
                        <p>“{risk.excerpt}”</p>
                        <small>{risk.name} · {risk.branch} · {risk.platform}</small>
                      </div>
                      <div className={styles.riskSide}>
                        <AnimatePresence mode="wait" initial={false}>
                          <motion.span key={risk.status} initial={reducedMotion ? false : { opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4 }} transition={{ duration: reducedMotion ? 0 : 0.16 }}><Chip tone={riskStatusTone[risk.status]}>{risk.status}</Chip></motion.span>
                        </AnimatePresence>
                        {risk.status === "Açık" ? (
                          <span className={hub.riskActions}>
                            <Button variant="ghost" onClick={() => void run(risk, "review")} disabled={busyRisk?.id === risk.id} aria-busy={isBusy(risk, "review") || undefined}>{isBusy(risk, "review") ? <>{spinner}Alınıyor…</> : "İncelemeye al"}</Button>
                            <Button variant="outline" onClick={() => void run(risk, "reply")} disabled={busyRisk?.id === risk.id} aria-busy={isBusy(risk, "reply") || undefined}>{isBusy(risk, "reply") ? <>{spinner}Açılıyor…</> : <>Yanıtla <AnimatedArrowRightIcon size={15} duration={0.5} aria-hidden="true" /></>}</Button>
                          </span>
                        ) : risk.status === "İncelemede"
                          ? <Button variant="outline" asChild><Link href={`/dashboard/ai?review=${risk.reviewId}`}>Yanıtla <AnimatedArrowRightIcon size={15} duration={0.5} aria-hidden="true" /></Link></Button>
                          : <Button variant="ghost" onClick={() => void run(risk, "reopen")} disabled={busyRisk?.id === risk.id} aria-busy={isBusy(risk, "reopen") || undefined}>{isBusy(risk, "reopen") ? <>{spinner}Açılıyor…</> : "Yeniden aç"}</Button>}
                      </div>
                    </motion.li>
                  ))}
                </AnimatePresence>
              </motion.ul>
            ) : unresolved.length || showResolved ? <p className={hub.queueEmpty}>{risks.length ? "Bu görünümde açık risk sinyali yok." : "Riskli yorum yok."}</p> : !resolvedCount ? <p className={hub.queueEmpty}>Henüz risk kaydı yok.</p> : null}
            {resolvedCount ? <Button type="button" variant="ghost" className={hub.resolvedToggle} onClick={() => { setSeverity("all"); setShowResolved((value) => !value); }} aria-pressed={showResolved}>{showResolved ? "Çözülenleri gizle" : `Çözülenleri göster (${resolvedCount})`}</Button> : null}
          </Panel>
      </Reveal>

      {/* Kuyruk tam genişlikte; altındaki dağılım panelleri tek sırada eşit boydadır. */}
      <div className={hub.lowerRow}>
        {riskCategories.length ? (
            <Reveal index={2} className={hub.fill}>
              <Panel id="risk-categories" title="Risk kategorileri" description="Açık sinyallerin konuya göre dağılımı">
                <ul className={styles.breakdown}>
                  {riskCategories.map((row, index) => <li key={row.label}><span><strong>{row.label}</strong><small>%{row.value}</small></span><Meter value={row.value} tone={row.tone === "coral" || row.tone === "rose" ? "danger" : row.tone === "amber" ? "warning" : "slate"} delay={index * 0.06} label={`${row.label} yüzde ${row.value}`} /></li>)}
                </ul>
              </Panel>
            </Reveal>
        ) : null}
        <Reveal index={3} className={hub.fill}>
          <Panel id="confidence-distribution" title="AI güven dağılımı" description={`Soluk çubuklar tamamen yayın eşiğinin (%${threshold}) altındadır; bu taslaklar insan onayına düşer.`} bodyClassName={hub.fillBody}>
            {bucketTotal ? (
              <div className={cn(styles.histogram, hub.histogram)} role="img" aria-label={`Taslak sayısı güven aralığına göre: ${confidenceBuckets.map((bucket) => `${bucketLabel(bucket.label)}: ${bucket.value}`).join(", ")}`}>
                {confidenceBuckets.map((bucket, index) => {
                  // Aralığın üst sınırı eşiğe eşit veya altındaysa aralığın tamamı eşiğin altındadır ("<60" → 60, "60–70" → 70).
                  const upper = Number.parseInt(bucket.label.startsWith("<") ? bucket.label.slice(1) : bucket.label.split("–")[1] ?? "100", 10);
                  const below = upper <= threshold;
                  return (
                    <span key={bucket.label} className={cn(styles.histBar, below && styles.histBelow)}>
                      <strong>{bucket.value}</strong>
                      <motion.i className={below ? styles.histLow : styles.histOk} initial={reducedMotion ? false : { scaleY: 0 }} animate={{ scaleY: bucket.value / maxBucket }} transition={{ duration: reducedMotion ? 0 : 0.6, ease: EASE_OUT, delay: reducedMotion ? 0 : index * 0.05 }} />
                      <small>{bucketLabel(bucket.label)}</small>
                    </span>
                  );
                })}
              </div>
            ) : <p className={hub.note}>AI taslak ürettikçe güven dağılımı burada oluşur.</p>}
          </Panel>
        </Reveal>
        <Reveal index={4} className={hub.fill}>
          <Panel id="quality-checks" title="Son kalite kontrolleri" description="AI taslaklarının yayın öncesi denetim sonucu">
            {qualityChecks.length ? (
              <ul className={styles.checkList}>
                {qualityChecks.map((check) => (
                  <li key={check.id}>
                    <span className={styles.topicName}><strong>{check.name}</strong><small>{check.branch} · {check.time}</small></span>
                    <span className={styles.scoreCell}><Meter value={check.score} tone={thresholdTone(check.score, AI_THRESHOLDS.quality)} label={`Kalite yüzde ${check.score}, yayın eşiği yüzde ${AI_THRESHOLDS.quality}`} /><b>%{check.score}</b></span>
                    <Chip tone={check.result === "Geçti" ? "success" : check.result === "Yeniden üretildi" ? "warning" : "danger"}>{check.result}</Chip>
                  </li>
                ))}
              </ul>
            ) : <p className={hub.note}>Henüz denetlenen taslak yok.</p>}
          </Panel>
        </Reveal>
      </div>
    </div>
  );
}
