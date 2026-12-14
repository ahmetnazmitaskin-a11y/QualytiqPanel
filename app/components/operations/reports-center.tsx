"use client";

import { formatMinutes, formatOrgDate, orgLocale } from "@/lib/org-format";
import { readLiveSettings } from "@/lib/live-data";
import {
  DownloadIcon as AnimatedDownloadIcon,
  FileTextIcon as AnimatedFileTextIcon,
  PlusIcon as AnimatedPlusIcon,
  ShareIcon as AnimatedShareIcon,
} from "@animateicons/react/lucide";
import { AnimatePresence, motion } from "motion/react";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { AlertTriangle, Building2, CalendarClock, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, FileSpreadsheet, FileText, Info, LayoutTemplate, LoaderCircle, Lock, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { InteractiveAnimatedIcon } from "@/components/ui/interactive-animated-icon";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { UnifiedSelect, ToggleChip } from "@/components/ui/controls";
import { useSubscription } from "@/lib/customer/client";
import { planRank } from "@/lib/plan-access";
import { PlanLockNote } from "../plan-lock";
import { type ReportContent } from "@/lib/report-print";
import { downloadReportPdf } from "@/lib/report-pdf";
import { branchStats, platformStats, reportDatePresets, reportSections, reportTemplates, topicsBySentiment } from "@/lib/demo/operations-demo";
import { demoReviews, type DemoReview } from "@/lib/demo/workspace-demo";
import { downloadCsv, downloadExcel, type CsvRow } from "@/lib/csv";
import { useAccountProfile } from "@/lib/use-account-profile";
import { createReport, removeArchivedReport, useReportStore, type ReportQuota } from "@/lib/report-store";
import { cn } from "@/lib/utils";
import { Chip, EmptyState, Grid, IconTile, KeyValueList, Meter, Page, Panel, Reveal, SettingRow, Sparkline, Switch } from "../workspace-kit";
import { SectionHeader } from "./shared";
import styles from "./operations.module.css";

/* Raporlar iki görünümdür: Rapor oluştur (marka, şube ve özel rapor türü burada seçilir) ve Rapor arşivi (altında dışa aktarımlar).
   Otomatik gönderim planları Şirket ayarları › Otomatik raporlar'dadır; eski /reports/scheduled adresi oraya yönlenir. */
export type ReportsSection = "create" | "archive";

export default function ReportsCenter({ section }: { section: ReportsSection }) {
  switch (section) {
    case "archive": return <ReportArchive />;
    default: return <CreateReport />;
  }
}

type ReportType = "brand" | "branch" | "custom";
/* Önizleme sayfası A4 oranında sabit ölçüde çizilir ve alana göre ölçeklenir (yazılar sayfayla birlikte küçülür). */
/** Önizleme sayfası gerçek A4 oranındadır (595 × 842 pt); pano genişliğine ölçeklenir. */
const PAGE_W = 595;
const PAGE_H = 842;
/** Sayfa başına içerik birimi: kapak 2 birim, her bölüm 1 birim. */
const PAGE_UNITS = 4;
/** Açılımdaki iki sayfa arasındaki boşluk (px, ölçekten bağımsız). */
const SPREAD_GAP = 16;
type Compare = "previous" | "last-year" | "none";

const SENTIMENTS = ["Olumlu", "Nötr", "Olumsuz"] as const;
const PLAN_NAMES: Record<string, string> = { growth: "Growth", pro: "Pro", enterprise: "Enterprise" };

const typeCopy: Record<ReportType, { label: string; description: string }> = {
  brand: { label: "Marka raporu", description: "Organizasyondaki tüm işletme ve şubelerin performansını tek raporda toplar." },
  branch: { label: "Şube raporu", description: "Seçili şubeyi ayrıntılı raporlar; diğer şubelerle aynı ölçütlerle kıyaslar." },
  custom: { label: "Özel rapor", description: "Şube, platform ve duygu filtreleriyle belirli bir konuyu inceler." },
};

function toggleIn<T>(list: readonly T[], value: T) {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

/** Aylık rapor hakkı: kullanılan / sınır, oluşturulan ve planlı gönderim kırılımı, yenilenme tarihi. */
function ReportQuotaMeter({ quota }: { quota: ReportQuota }) {
  if (quota.limit === null) return <p className={styles.quotaLine}><FileText size={15} aria-hidden="true" /><span><strong>Sınırsız rapor</strong> · {quota.planName} paketi</span></p>;
  const share = quota.limit ? Math.min(100, (quota.used / quota.limit) * 100) : 100;
  return (
    <div className={styles.quota} role="group" aria-label="Aylık rapor hakkı">
      <div className={styles.quotaHead}>
        <span>Aylık rapor hakkı · {quota.planName}</span>
        <strong>{quota.used} / {quota.limit}</strong>
      </div>
      <Meter value={share} tone={quota.canGenerate ? (share >= 80 ? "amber" : "violet") : "coral"} label={`Rapor hakkının yüzde ${Math.round(share)} kısmı kullanıldı`} />
      <small className={styles.muted}>{quota.generated} oluşturulan · {quota.scheduled} otomatik gönderim planlı · {quota.canGenerate ? `${quota.remaining} hak kaldı` : "hak doldu"} · Yeni hak {quota.resetsAt}</small>
    </div>
  );
}

/* ------------------------------------------------------------------ Rapor verisi
 * Formdaki her filtre (dönem, şube, platform, duygu, yalnız riskli, karşılaştırma) içeriğe gerçekten uygulanır:
 * yorumlar tarihine ve filtrelere göre süzülür, göstergeler bu alt kümeden hesaplanır. */

type DateWindow = { from: number; to: number };
const DAY_MS = 86_400_000;

function presetWindow(range: string, customStart: string, customEnd: string, now = new Date()): DateWindow {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const end = today + DAY_MS;
  switch (range) {
    case "today": return { from: today, to: end };
    case "yesterday": return { from: today - DAY_MS, to: today };
    case "7d": return { from: today - 6 * DAY_MS, to: end };
    case "this-month": return { from: new Date(now.getFullYear(), now.getMonth(), 1).getTime(), to: end };
    case "last-month": return { from: new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime(), to: new Date(now.getFullYear(), now.getMonth(), 1).getTime() };
    case "this-year": return { from: new Date(now.getFullYear(), 0, 1).getTime(), to: end };
    case "last-year": return { from: new Date(now.getFullYear() - 1, 0, 1).getTime(), to: new Date(now.getFullYear(), 0, 1).getTime() };
    case "custom": {
      const parse = (value: string) => { const [y, m, d] = value.split("-").map(Number); return y && m && d ? new Date(y, m - 1, d).getTime() : today; };
      return { from: parse(customStart), to: parse(customEnd) + DAY_MS };
    }
    default: return { from: today - 29 * DAY_MS, to: end };
  }
}

function compareWindow(range: DateWindow, compare: Compare): DateWindow | null {
  if (compare === "none") return null;
  if (compare === "previous") return { from: range.from - (range.to - range.from), to: range.from };
  const shift = (time: number) => { const date = new Date(time); date.setFullYear(date.getFullYear() - 1); return date.getTime(); };
  return { from: shift(range.from), to: shift(range.to) };
}

type ReviewFilter = { window: DateWindow; branches: readonly string[]; platforms: readonly string[]; sentiments: readonly string[]; riskOnly: boolean };
const isRisky = (review: DemoReview) => review.riskLevel === "high" || review.riskLevel === "critical" || review.priority === "Kritik";

function filterReviews(reviews: readonly DemoReview[], filter: ReviewFilter) {
  return reviews.filter((review) => {
    const at = review.reviewAt ? new Date(review.reviewAt).getTime() : Number.NaN;
    // Analizler ve Ana sayfa ile aynı kapsam (lib/reviews/analytics.ts): arşivlenen yorumlar göstergelere girmez.
    return !review.isTest && review.status !== "archived" && at >= filter.window.from && at < filter.window.to && filter.branches.includes(review.branch) && filter.platforms.includes(review.platform) && filter.sentiments.includes(review.sentiment) && (!filter.riskOnly || isRisky(review));
  });
}

const share = (part: number, total: number) => (total ? Math.round((part / total) * 100) : 0);
const average = (values: number[]) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0);
const round2 = (value: number) => Math.round(value * 100) / 100;
const replyMinutes = (items: readonly DemoReview[]) => Math.round(average(items.filter((review) => review.repliedAt && review.reviewAt).map((review) => Math.max(0, (new Date(review.repliedAt!).getTime() - new Date(review.reviewAt!).getTime()) / 60_000))));
const topTopics = (items: readonly DemoReview[], count: number) => {
  const counts = new Map<string, number>();
  for (const review of items) if (review.topic) counts.set(review.topic, (counts.get(review.topic) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, count).map(([label]) => label);
};

function summarize(items: readonly DemoReview[]) {
  const answered = items.filter((review) => review.status === "answered");
  const groupBy = (key: "platform" | "branch") => Array.from(new Set(items.map((review) => review[key]))).map((name) => ({ name, items: items.filter((review) => review[key] === name) }));
  return {
    count: items.length,
    score: round2(average(items.map((review) => review.rating))),
    response: share(answered.length, items.length),
    minutes: replyMinutes(items),
    stars: [5, 4, 3, 2, 1].map((star) => ({ star, value: share(items.filter((review) => review.rating === star).length, items.length) })),
    sentiment: { positive: share(items.filter((review) => review.sentiment === "Olumlu").length, items.length), neutral: share(items.filter((review) => review.sentiment === "Nötr").length, items.length), negative: share(items.filter((review) => review.sentiment === "Olumsuz").length, items.length) },
    risk: items.filter(isRisky).length,
    platforms: groupBy("platform").map(({ name, items: group }) => ({ name, score: round2(average(group.map((review) => review.rating))), volume: group.length, response: share(group.filter((review) => review.status === "answered").length, group.length), positive: share(group.filter((review) => review.sentiment === "Olumlu").length, group.length), negative: share(group.filter((review) => review.sentiment === "Olumsuz").length, group.length) })).sort((a, b) => b.volume - a.volume),
    branches: groupBy("branch").map(({ name, items: group }) => ({ name, score: round2(average(group.map((review) => review.rating))), volume: group.length, responseMinutes: replyMinutes(group), risk: group.filter(isRisky).length, issue: topTopics(group.filter((review) => review.sentiment === "Olumsuz"), 1)[0] ?? "Belirgin şikâyet yok" })).sort((a, b) => b.volume - a.volume),
    topics: { praise: topTopics(items.filter((review) => review.sentiment === "Olumlu"), 5), complaints: topTopics(items.filter((review) => review.sentiment === "Olumsuz"), 5) },
  };
}
type ReportData = ReturnType<typeof summarize>;

const formatScore = (value: number) => value.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signed = (value: number, format: (value: number) => string) => `${value > 0 ? "+" : value < 0 ? "−" : "±"}${format(Math.abs(value))}`;

function buildKpis(current: ReportData, previous: ReportData | null) {
  const has = current.count > 0;
  const diff = (now: number, before: number | undefined, format: (value: number) => string) => (previous && previous.count && before !== undefined ? signed(now - before, format) : "");
  return [
    { label: "Ortalama puan", value: has ? formatScore(current.score) : "—", delta: has ? diff(current.score, previous?.score, formatScore) : "" },
    { label: "Yorum", value: current.count.toLocaleString("tr-TR"), delta: diff(current.count, previous?.count, (value) => value.toLocaleString("tr-TR")) },
    { label: "Yanıt oranı", value: has ? `%${current.response}` : "—", delta: has ? diff(current.response, previous?.response, (value) => `%${value}`) : "" },
    { label: "Ort. yanıt süresi", value: has && current.minutes ? formatMinutes(current.minutes) : "—", delta: "" },
  ];
}

function CreateReport() {
  const currentRank = planRank(useSubscription().plan);
  const brandAllowed = currentRank >= planRank("growth");
  const reducedMotion = useReducedMotion();
  const { quota, archive } = useReportStore();
  const branchOptions = branchStats.map((branch) => branch.name);
  const platformOptions = platformStats.map((platform) => platform.name);
  // Marka raporu Growth ve üzeri paketlerdedir (Envanter RPT-004); alt paketler şube/özel raporla başlar.
  const [type, setType] = useState<ReportType>(() => {
    const requested = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("type");
    if (requested === "branch" || requested === "custom") return requested;
    // Şube yokken şube raporu oluşturulamaz; alt pakette özel raporla açılır.
    return brandAllowed ? "brand" : branchOptions.length ? "branch" : "custom";
  });
  const [range, setRange] = useState("30d");
  const [customStart, setCustomStart] = useState(() => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`; });
  const [customEnd, setCustomEnd] = useState(() => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`; });
  const [compare, setCompare] = useState<Compare>("previous");
  const [branchPick, setBranches] = useState<string[] | null>(null);
  const branches = branchPick ?? branchOptions;
  const [singleBranchPick, setSingleBranch] = useState<string | null>(null);
  const singleBranch = singleBranchPick ?? branchOptions[0] ?? "";
  const [platformPick, setPlatforms] = useState<string[] | null>(null);
  const platforms = platformPick ?? platformOptions;
  const [sentiments, setSentiments] = useState<string[]>([...SENTIMENTS]);
  const [riskOnly, setRiskOnly] = useState(false);
  const [sections, setSections] = useState<string[]>(["summary", "kpi", "rating", "platforms", "sentiment", "ai", "risk"]);
  const [cover, setCover] = useState(true);
  const profile = useAccountProfile();
  const [customTitle, setCustomTitle] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [reportId, setReportId] = useState<string | null>(null);
  const [generateError, setGenerateError] = useState("");
  const subscriptionName = useSubscription().orgName;

  const preset = reportDatePresets.find((item) => item.value === range) ?? reportDatePresets[3];
  const periodLabel = range === "custom" ? `${formatDate(customStart)} – ${formatDate(customEnd)}` : preset.period;
  const scopedBranches = type === "branch" ? [singleBranch] : branches;
  const scopeLabel = type === "branch" ? singleBranch : branches.length === branchOptions.length ? "Tüm şubeler" : branches.join(", ") || "Şube seçilmedi";
  const autoTitle = `${typeCopy[type].label} · ${range === "custom" ? "Özel dönem" : preset.label}`;
  const title = customTitle ?? autoTitle;
  const available = reportSections.filter((section) => !section.minPlan || planRank(section.minPlan) <= currentRank);
  const chosen = reportSections.filter((section) => sections.includes(section.id));
  const pageCount = (cover ? 1 : 0) + chosen.reduce((sum, section) => sum + section.pages, 0);
  // Önizleme içerik kadar A4 sayfadır: kapak 2, her bölüm 1 birim; sayfa dolunca yeni sayfa başlar (içerik kesilmez).
  const previewPages: (typeof chosen)[] = [[]];
  let units = cover ? 2 : 0;
  for (const section of chosen) {
    if (units + 1 > PAGE_UNITS) { previewPages.push([]); units = 0; }
    previewPages[previewPages.length - 1].push(section);
    units += 1;
  }
  const [sectionTab, setSectionTab] = useState("type");
  const studioRef = useRef<HTMLDivElement>(null);
  const paneRef = useRef<HTMLElement>(null);
  const [previewScale, setPreviewScale] = useState(0.5);
  /** Dar alanda tek sayfa, geniş alanda yan yana iki sayfa (açılım). */
  const [perSpread, setPerSpread] = useState<1 | 2>(2);
  const [spread, setSpread] = useState(0);
  const [flipDirection, setFlipDirection] = useState(1);
  const spreads: number[][] = [];
  for (let index = 0; index < previewPages.length; index += perSpread) spreads.push(Array.from({ length: Math.min(perSpread, previewPages.length - index) }, (_, offset) => index + offset));
  const spreadIndex = Math.min(spread, spreads.length - 1);
  const turn = (step: number) => {
    const next = Math.max(0, Math.min(spreads.length - 1, spreadIndex + step));
    if (next === spreadIndex) return;
    setFlipDirection(step);
    setSpread(next);
  };
  useEffect(() => {
    const studio = studioRef.current;
    const pane = paneRef.current;
    if (!studio || !pane) return;
    const fit = () => {
      // Geniş ekranda stüdyo görünüm yüksekliğine kilitlenir (2026-12-11 · 6): sayfa kaymaz, yalnız sağ sütun kendi içinde kayar.
      if (window.matchMedia("(min-width: 1181px)").matches) {
        const top = studio.getBoundingClientRect().top + window.scrollY;
        studio.style.height = `${Math.max(520, window.innerHeight - top - 20)}px`;
        // Sayfa alt boşluğu (Page dolgusu) da hesaba katılır: belge görünümü taşıyorsa fark kadar kısaltılır.
        const overflow = document.documentElement.scrollHeight - window.innerHeight;
        if (overflow > 0) studio.style.height = `${Math.max(520, studio.offsetHeight - overflow)}px`;
      } else studio.style.height = "";
      // Açılım masaya bütünüyle sığar (genişlik ve yükseklik); sayfa kaydırılmadan okunur.
      const stage = pane.querySelector<HTMLElement>("[data-stage]") ?? pane;
      const width = stage.clientWidth - 24;
      const height = stage.clientHeight - 24;
      const pages: 1 | 2 = width < 560 ? 1 : 2;
      setPerSpread(pages);
      const byWidth = (width - (pages - 1) * SPREAD_GAP) / (PAGE_W * pages);
      const byHeight = height > 120 ? height / PAGE_H : byWidth;
      setPreviewScale(Math.max(0.2, Math.min(1, byWidth, byHeight)));
    };
    fit();
    // Ölçüm bir sonraki kareye ertelenir: gözlemci içinde senkron boy yazmak ResizeObserver döngü uyarısı üretir.
    let frame = 0;
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(fit); };
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    observer?.observe(pane);
    window.addEventListener("resize", schedule);
    return () => { cancelAnimationFrame(frame); observer?.disconnect(); window.removeEventListener("resize", schedule); };
  }, []);
  const dateWindow = presetWindow(range, customStart, customEnd);
  const filter: ReviewFilter = { window: dateWindow, branches: scopedBranches, platforms, sentiments, riskOnly };
  const data = summarize(filterReviews(demoReviews, filter));
  const previousWindow = compareWindow(dateWindow, compare);
  const previous = previousWindow ? summarize(filterReviews(demoReviews, { ...filter, window: previousWindow })) : null;
  const kpis = buildKpis(data, previous);
  const compareLabel = compare === "previous" ? "önceki döneme göre" : compare === "last-year" ? "geçen yılın aynı dönemine göre" : "";
  const invalid = !sections.length || (type !== "branch" && branchOptions.length > 0 && !branches.length) || (type === "branch" && !singleBranch) || (platformOptions.length > 0 && !platforms.length) || !sentiments.length || (range === "custom" && customStart > customEnd);
  const generating = state === "busy";
  const done = state === "done";

  const applyTemplate = (id: string) => {
    const template = reportTemplates.find((item) => item.id === id);
    if (!template) return;
    setType(template.type === "brand" && !brandAllowed ? "custom" : template.type);
    setRange(template.range);
    setSections(template.sections.filter((section) => available.some((item) => item.id === section)));
    setCustomTitle(template.name);
    setState("idle");
  };

  // Rapor verisi oluşturma anında dondurulur; sunucu hakkı denetler, arşive yazar ve yönetici özetini (effort high) ekler.
  const generate = async () => {
    if (!quota.canGenerate) return;
    setReportId(null);
    setGenerateError("");
    setState("busy");
    const content: ReportContent = {
      title, business: subscriptionName || "İşletme", period: periodLabel, scope: scopeLabel, generatedAt: new Date().toISOString(), locale: orgLocale(readLiveSettings()), logo: String((readLiveSettings().business as { logo?: string } | undefined)?.logo ?? "") || undefined,
      summary: "", highlights: [], recommendations: [],
      kpis: kpis.map(({ label, value, delta }) => ({ label, value: delta && compareLabel ? `${value} (${compareLabel} ${delta})` : value })),
      sections: chosen.map((section) => section.label),
      platforms: data.platforms, branches: data.branches, topics: data.topics,
    };
    try {
      const entry = await createReport({ name: title, type: type === "brand" ? "Marka" : type === "branch" ? "Şube" : "Özel", period: periodLabel, author: profile.name || "Hesap sahibi", pages: pageCount, size: "", content });
      if (entry) setReportId(entry.id);
      if (entry?.status === "failed") setGenerateError("AI özeti üretilemedi; rapor özetsiz kaydedildi.");
    } catch (error) {
      setGenerateError(error instanceof Error ? error.message : "Rapor oluşturulamadı.");
    } finally {
      setState("done");
    }
  };
  // PDF dosyası tarayıcıda üretilir ve doğrudan indirilir; üretim sürerken düğme "PDF oluşturuluyor…" der.
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState("");
  const openPdf = async () => {
    const entry = archive.find((item) => item.id === reportId);
    if (!entry?.content || pdfBusy) return;
    setPdfBusy(true);
    setPdfError("");
    try { await downloadReportPdf(entry.content); } catch { setPdfError("PDF oluşturulamadı. Tekrar deneyin."); } finally { setPdfBusy(false); }
  };
  const filterSummary = [
    platforms.length === platformOptions.length ? null : { label: "Platform", value: platforms.join(", ") },
    sentiments.length === SENTIMENTS.length && !riskOnly ? null : { label: "Duygu", value: `${sentiments.length === SENTIMENTS.length ? "Tümü" : sentiments.join(", ")}${riskOnly ? " · yalnız riskli" : ""}` },
  ].filter((item): item is { label: string; value: string } => item !== null);

  return (
    <Page className={styles["fx-tone-slate"]}>
      <SectionHeader menu="reports" view="create" />

      {/* Masaüstünde sayfa kaymaz: solda A4 sayfalar pano genişliğinde alt alta (pano içinde kayar), sağda ayarlar kayar. */}
      <div ref={studioRef} className={styles.reportStudio}>
        <section ref={paneRef} className={styles.previewPane} aria-labelledby="report-preview-title">
          <header className={styles.previewHead}>
            <div>
              <h2 id="report-preview-title">Önizleme</h2>
              <small>{periodLabel}</small>
            </div>
            <div className={styles.previewPager}>
              <Button variant="outline" size="icon" onClick={() => turn(-1)} disabled={spreadIndex === 0} aria-label="Önceki sayfalar"><ChevronLeft size={17} aria-hidden="true" /></Button>
              <span aria-live="polite">{spreads[spreadIndex].map((page) => page + 1).join("–")} / {previewPages.length}</span>
              <Button variant="outline" size="icon" onClick={() => turn(1)} disabled={spreadIndex >= spreads.length - 1} aria-label="Sonraki sayfalar"><ChevronRight size={17} aria-hidden="true" /></Button>
            </div>
          </header>
          {/* Açılım: iki A4 sayfa yan yana, masaya bütünüyle sığar. Sayfalar alttaki düğmelerle çevrilir. */}
          <div className={styles.previewStage} data-stage>
            <AnimatePresence mode="wait" initial={false} custom={flipDirection}>
              <motion.div key={spreadIndex} className={styles.previewSpread} custom={flipDirection}
                variants={{
                  // Sayfa çevirme: açılım dikey eksen etrafında döner (çıkış 0 → ∓80°, giriş ±80° → 0); reduced-motion'da yalnız solma.
                  enter: (dir: number) => (reducedMotion ? { opacity: 0 } : { opacity: 0, x: dir > 0 ? 28 : -28 }),
                  center: { opacity: 1, x: 0, transition: { duration: reducedMotion ? 0.16 : 0.3, ease: [0.23, 1, 0.32, 1] } },
                  exit: (dir: number) => (reducedMotion ? { opacity: 0, transition: { duration: 0.12 } } : { opacity: 0, x: dir > 0 ? -28 : 28, transition: { duration: 0.18, ease: [0.23, 1, 0.32, 1] } }),
                }}
                initial="enter" animate="center" exit="exit"
                style={{ transformOrigin: "center center", gap: SPREAD_GAP }}>
                {spreads[spreadIndex].map((pageIndex) => {
                  const pageSections = previewPages[pageIndex];
                  return (
                  <div key={`${pageIndex}-${type}-${range}-${scopeLabel}`} className={styles.previewSheet} style={{ width: PAGE_W * previewScale, height: PAGE_H * previewScale }}>
                  <article className={styles.paper} style={{ width: PAGE_W, height: PAGE_H, transform: `scale(${previewScale})` }} aria-label={`Rapor önizlemesi, ${pageIndex + 1}. sayfa / ${previewPages.length}`}>
                    <div className={styles.paperBody}>
                      {pageIndex === 0 ? (
                        <header className={cn(styles.paperHero, !cover && styles.paperHeroCompact)}>
                          <small>Qualytiq · {subscriptionName || "İşletme"}</small>
                          <h3>{title}</h3>
                          <p>{periodLabel} · {scopeLabel}</p>
                          {cover ? (
                            <ul>
                              <li><span>Tür</span>{typeCopy[type].label}</li>
                              {compareLabel ? <li><span>Karşılaştırma</span>{compareLabel.replace(" göre", "")}</li> : null}
                              {filterSummary.map((item) => <li key={item.label}><span>{item.label}</span>{item.value}</li>)}
                            </ul>
                          ) : null}
                        </header>
                      ) : (
                        <header className={styles.paperRun}>
                          <b>Qualytiq</b>
                          <span>{title}</span>
                        </header>
                      )}
                      {pageSections.map((section) => (
                        <section key={section.id} className={styles.paperSection}>
                          <h4>{section.label}</h4>
                          <ReportPreviewBlock id={section.id} kpis={kpis} data={data} compare={compare !== "none"} branch={type === "branch" ? singleBranch : undefined} />
                        </section>
                      ))}
                    </div>
                    <footer className={styles.paperFoot}><span>{subscriptionName || "Qualytiq"}</span><span>Sayfa {pageIndex + 1} / {previewPages.length}</span></footer>
                  </article>
                  </div>
                  );
                })}
              </motion.div>
            </AnimatePresence>
          </div>
        </section>

        {/* Ayarlar ferah kartlara bölünür: her kart tek karar (şablon, tür, dönem, kapsam, bölümler); oluşturma kartı altta yapışık. */}
        {/* Ayarlar kendi içinde kayar; oluşturma kartı kaydırma alanının dışında, altta sabit durur (kartların üstüne binmez). */}
        <div className={styles.studioSide}>
          <SegmentedControl value={sectionTab} onValueChange={setSectionTab} ariaLabel="Rapor ayarları" options={[
            { value: "type", label: "Rapor" },
            { value: "period", label: "Dönem" },
            { value: "scope", label: "Kapsam" },
            { value: "sections", label: "Bölümler" },
          ]} />
        <div key={sectionTab} className={styles.studioSettings}>
          {sectionTab === "type" && (
            <section className={styles.rsCard} aria-labelledby="rs-type-title">
              <h2 className="sr-only" id="rs-type-title">Rapor ayarları</h2>
              <UnifiedSelect className={styles.fullButton} value="" onValueChange={applyTemplate} ariaLabel="Hazır şablon uygula" placeholder="Şablonla başlayın" icon={<LayoutTemplate size={16} />}
                options={reportTemplates.map((template) => ({ value: template.id, label: template.name + " · " + template.sections.length + " bölüm" }))} />
              <span className={styles.fieldLabel}>Rapor türü</span>
              <SegmentedControl value={type} onValueChange={(value) => { setType(value); setState("idle"); }} ariaLabel="Rapor türü" options={[...(brandAllowed ? [{ value: "brand" as const, label: "Marka" }] : []), { value: "branch" as const, label: "Şube" }, { value: "custom" as const, label: "Özel" }]} />
              <p className={styles.fieldHint}>{typeCopy[type].description}</p>
              {brandAllowed ? null : <PlanLockNote feature="reports.brand" />}
              <div className={styles.field}>
                <label htmlFor="report-title" className={styles.fieldLabel}>Rapor adı</label>
                <Input id="report-title" value={title} onChange={(event) => setCustomTitle(event.target.value)} />
                {customTitle !== null ? <button type="button" className={styles.inlineLink} onClick={() => setCustomTitle(null)}>Otomatik ada dön</button> : null}
              </div>
            </section>
          )}

          {sectionTab === "period" && (
            <section className={styles.rsCard} aria-labelledby="rs-period-title">
              <header className={styles.rsCardHead}><h2 id="rs-period-title">Dönem</h2><p>KPI değişimleri seçilen dönemle aynı filtrelerden hesaplanır.</p></header>
              <UnifiedSelect value={range} onValueChange={setRange} ariaLabel="Tarih aralığı" icon={<CalendarDays size={16} />} options={reportDatePresets.map((item) => ({ value: item.value, label: item.period ? `${item.label} · ${item.period}` : item.label }))} />
              <AnimatePresence initial={false}>
                {range === "custom" ? (
                  <motion.div key="custom" className={cn(styles.dateRow, styles.collapse)} initial={reducedMotion ? false : { opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: reducedMotion ? 0 : 0.2 }}>
                    <div className={styles.field}><label htmlFor="report-start" className={styles.fieldHint}>Başlangıç</label><Input id="report-start" type="date" value={customStart} max={customEnd} onChange={(event) => setCustomStart(event.target.value)} /></div>
                    <div className={styles.field}><label htmlFor="report-end" className={styles.fieldHint}>Bitiş</label><Input id="report-end" type="date" value={customEnd} min={customStart} onChange={(event) => setCustomEnd(event.target.value)} /></div>
                  </motion.div>
                ) : null}
              </AnimatePresence>
              <div className={styles.field}>
                <span className={styles.fieldLabel}>Karşılaştırma</span>
                <UnifiedSelect value={compare} onValueChange={(value) => setCompare(value as Compare)} ariaLabel="Karşılaştırma" options={[{ value: "previous", label: "Önceki dönem" }, { value: "last-year", label: "Geçen yılın aynı dönemi" }, { value: "none", label: "Karşılaştırma yok" }]} />
              </div>
            </section>
          )}

          {sectionTab === "scope" && (
            <section className={styles.rsCard} aria-labelledby="rs-scope-title">
              <header className={styles.rsCardHead}><h2 id="rs-scope-title">Kapsam ve filtreler</h2><p>Rapor yalnız seçtiğiniz şube, platform ve duygudaki yorumları içerir.</p></header>
              {type === "branch" ? (
                <div className={styles.field}><span className={styles.fieldLabel}>Şube</span><UnifiedSelect value={singleBranch} onValueChange={setSingleBranch} ariaLabel="Şube" icon={<Building2 size={16} />} options={branchStats.map((branch) => ({ value: branch.name, label: `${branch.name} · ${branch.region}` }))} /></div>
              ) : (
                <div className={styles.chipGroup} role="group" aria-label="Şubeler">
                  <span className={styles.fieldLabel}>Şubeler</span>
                  <div>{branchOptions.map((name) => <ToggleChip showCheck key={name} active={branches.includes(name)} onClick={() => setBranches(toggleIn(branches, name))}>{name}</ToggleChip>)}</div>
                </div>
              )}
              <div className={styles.chipGroup} role="group" aria-label="Platformlar">
                <span className={styles.fieldLabel}>Platformlar</span>
                <div>{platformOptions.map((platform) => <ToggleChip showCheck key={platform} active={platforms.includes(platform)} onClick={() => setPlatforms(toggleIn(platforms, platform))}>{platform}</ToggleChip>)}</div>
              </div>
              <div className={styles.chipGroup} role="group" aria-label="Duygu">
                <span className={styles.fieldLabel}>Duygu</span>
                <div>{SENTIMENTS.map((sentiment) => <ToggleChip showCheck key={sentiment} active={sentiments.includes(sentiment)} onClick={() => setSentiments((current) => toggleIn(current, sentiment))}>{sentiment}</ToggleChip>)}</div>
              </div>
              <SettingRow title="Yalnız riskli yorumlar" description="Yüksek/kritik riskli veya kritik öncelikli yorumlar" control={<Switch checked={riskOnly} onCheckedChange={setRiskOnly} label="Yalnız riskli yorumlar" />} />
            </section>
          )}

          {sectionTab === "sections" && (
            <section className={styles.rsCard} aria-labelledby="rs-sections-title">
              <header className={styles.rsCardHead}>
                <h2 id="rs-sections-title">Bölümler <small>{chosen.length} seçili</small></h2>
                <span className={styles.legendActions}>
                  <button type="button" className={styles.inlineLink} onClick={() => setSections(available.map((section) => section.id))}>Tümü</button>
                  <button type="button" className={styles.inlineLink} onClick={() => setSections([])}>Temizle</button>
                </span>
              </header>
              <div className={styles.rsChecks} role="group" aria-labelledby="rs-sections-title">
                {reportSections.map((section) => {
                  const locked = Boolean(section.minPlan && planRank(section.minPlan) > currentRank);
                  return (
                    <div key={section.id} className={cn(styles.checkItem, styles.checkItemRich, locked && styles.checkItemLocked)}>
                      <Checkbox id={`report-section-${section.id}`} disabled={locked} checked={sections.includes(section.id)} onCheckedChange={(value) => setSections((current) => value === true ? [...current, section.id] : current.filter((item) => item !== section.id))} />
                      <label htmlFor={`report-section-${section.id}`}><strong>{section.label}</strong><small>{section.description}</small></label>
                      {locked && section.minPlan ? <Chip tone="info"><Lock size={11} aria-hidden="true" />{PLAN_NAMES[section.minPlan] ?? section.minPlan}+</Chip> : <small className={styles.muted}>{section.pages} sf</small>}
                    </div>
                  );
                })}
              </div>
              <SettingRow title="Kapak sayfası" description="Başlık, dönem, kapsam ve uygulanan filtreler" control={<Switch checked={cover} onCheckedChange={setCover} label="Kapak sayfası" />} />
              <p className={styles.rsHint}><CalendarClock size={14} aria-hidden="true" /><span>Raporların e-postayla otomatik gönderimi <Link href="/dashboard/settings?tab=reports">Şirket ayarları › Otomatik raporlar</Link> bölümündedir.</span></p>
            </section>
          )}

          {/* Özet ve ana eylem sütunun altına yapışır; kaydırmadan oluşturulabilir. */}
        </div>
          <section className={cn(styles.rsCard, styles.reportDock)} aria-label="Raporu oluştur">
            <ReportQuotaMeter quota={quota} />
            <p className={styles.reportSummary} aria-live="polite"><FileText size={15} aria-hidden="true" />PDF tahmini · {pageCount} sayfa · {data.count.toLocaleString("tr-TR")} yorum</p>
            {!data.count && !done ? <p className={styles.note} role="status"><Info size={14} aria-hidden="true" />Seçili dönemde yorum yok. Rapor oluşturmak için daha uzun bir dönem seçin.</p> : null}
            {done ? <p className={styles.successLine} role="status"><CheckCircle2 size={15} aria-hidden="true" />Rapor hazır ve arşive eklendi</p> : null}
            {done && generateError ? <p className={styles.saveError} role="alert"><AlertTriangle size={14} aria-hidden="true" />{generateError}</p> : null}
            {done ? (
              <div className={styles.buttonRow}>
                {reportId ? <Button onClick={() => void openPdf()} disabled={pdfBusy} aria-busy={pdfBusy}>{pdfBusy ? <LoaderCircle size={16} className={styles.spin} aria-hidden="true" /> : <InteractiveAnimatedIcon icon={AnimatedDownloadIcon} size={16} />}{pdfBusy ? "PDF oluşturuluyor…" : "PDF indir"}</Button> : null}
                <Button variant="outline" asChild><Link href="/dashboard/reports/archive"><InteractiveAnimatedIcon icon={AnimatedShareIcon} size={16} />Arşivde aç</Link></Button>
                <Button variant="ghost" onClick={() => setState("idle")}>Yeni rapor</Button>
                {pdfError ? <p className={styles.saveError} role="alert">{pdfError}</p> : null}
              </div>
            ) : (
              <>
                <Button onClick={() => void generate()} disabled={generating || invalid || !quota.canGenerate || (!data.count && !done)} aria-busy={generating || undefined} className={styles.fullButton}>{generating ? <LoaderCircle size={16} className={styles.spin} aria-hidden="true" /> : <InteractiveAnimatedIcon icon={AnimatedFileTextIcon} size={16} />}{generating ? "Hazırlanıyor…" : "Raporu oluştur"}</Button>
                {invalid ? <p className={styles.note} role="status"><AlertTriangle size={14} aria-hidden="true" />{!sections.length ? "En az bir bölüm seçin." : range === "custom" && customStart > customEnd ? "Başlangıç tarihi bitişten sonra olamaz." : type === "branch" && !singleBranch ? "Şube raporu için önce bir şube gerekir; şubeler platform bağlantılarından oluşur." : "Kapsam ve filtrelerde en az bir seçim yapın."}</p> : null}
              </>
            )}
          </section>
        </div>
      </div>
    </Page>
  );
}

/** Rapor dönemi tarihleri işletmenin tarih biçimiyle (Şirket ayarları › Dil ve bölge). */
function formatDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return value;
  return formatOrgDate(new Date(Date.UTC(year, month - 1, day, 12)), { ...orgLocale(readLiveSettings()), timeZone: "UTC" });
}

/* Önizlemede her bölüm kendi mini görseliyle temsil edilir; değerler formdaki filtrelerle süzülmüş yorumlardan hesaplanır. */
function ReportPreviewBlock({ id, kpis, data, compare, branch }: { id: string; kpis: { label: string; value: string; delta: string }[]; data: ReportData; compare: boolean; branch?: string }) {
  const selectedBranch = branchStats.find((item) => item.name === branch);
  const maxVolume = Math.max(1, ...data.platforms.map((item) => item.volume));
  if (!data.count && id !== "summary") return <p className={styles.paperText}>Bu dönem ve filtrelerde yorum yok.</p>;
  switch (id) {
    case "kpi":
      return <div className={styles.paperKpis}>{kpis.slice(0, 3).map((kpi) => <span key={kpi.label}><b>{kpi.value}</b><small>{kpi.label}{compare && kpi.delta ? ` · ${kpi.delta}` : ""}</small></span>)}</div>;
    case "rating":
      return <div className={styles.miniBars}>{data.stars.map((row) => <span key={row.star}><small>{row.star}★</small><i style={{ "--w": `${row.value}%` } as CSSProperties} /><small>%{row.value}</small></span>)}</div>;
    case "platforms":
      return <div className={styles.miniBars}>{data.platforms.map((platform) => <span key={platform.name}><small>{platform.name}</small><i style={{ "--w": `${(platform.volume / maxVolume) * 100}%` } as CSSProperties} /><small>{formatScore(platform.score)}</small></span>)}</div>;
    case "sentiment":
      return <div className={styles.stackBar} role="img" aria-label={`Olumlu yüzde ${data.sentiment.positive}, nötr yüzde ${data.sentiment.neutral}, olumsuz yüzde ${data.sentiment.negative}`}><i style={{ "--w": `${data.sentiment.positive}%` } as CSSProperties} /><i style={{ "--w": `${data.sentiment.neutral}%` } as CSSProperties} /><i style={{ "--w": `${data.sentiment.negative}%` } as CSSProperties} /></div>;
    case "trends":
    case "volume":
      return <Sparkline points={selectedBranch?.trend ?? platformStats[0]?.trend ?? [0, 0]} tone={id === "volume" ? "teal" : "violet"} className={styles.paperSpark} />;
    case "topics":
      return <p className={styles.paperText}>Övülen: {data.topics.praise.slice(0, 2).join(", ") || "—"} · Şikâyet: {data.topics.complaints.slice(0, 2).join(", ") || "—"}</p>;
    case "ai":
      return <div className={styles.paperKpis}><span><b>%{data.response}</b><small>Yanıt oranı</small></span><span><b>{data.count.toLocaleString("tr-TR")}</b><small>Yorum</small></span></div>;
    case "risk":
      return <p className={styles.paperText}>{data.risk} riskli yorum{data.topics.complaints.length ? ` · öne çıkan: ${data.topics.complaints.slice(0, 2).join(", ")}` : ""}.</p>;
    case "branches":
      return <div className={styles.miniBars}>{data.branches.map((item) => <span key={item.name} className={item.name === branch ? styles.miniBarActive : undefined}><small>{item.name}</small><i style={{ "--w": `${Math.max(0, Math.min(100, ((item.score - 4) / 1) * 100))}%` } as CSSProperties} /><small>{formatScore(item.score)}</small></span>)}</div>;
    default:
      return <><i /><i /><i className={styles.paperShort} /></>;
  }
}

function ReportArchive() {
  const { archive, quota } = useReportStore();
  const [pdfBusy, setPdfBusy] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState("");
  const downloadPdf = async (id: string, content: ReportContent) => {
    if (pdfBusy) return;
    setPdfBusy(id);
    setPdfError("");
    try { await downloadReportPdf(content); } catch { setPdfError("PDF oluşturulamadı. Tekrar deneyin."); } finally { setPdfBusy(null); }
  };
  const [query, setQuery] = useState("");
  const [type, setType] = useState("all");
  // Silme geri alınamaz: satırda onay istenir, hata satırın üstünde gösterilir.
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const confirmRemove = async (id: string) => {
    setDeleting(id);
    setDeleteError("");
    try { await removeArchivedReport(id); setConfirmId(null); } catch (failure) { setDeleteError(failure instanceof Error ? failure.message : "Rapor silinemedi."); } finally { setDeleting(null); }
  };
  const normalized = query.trim().toLocaleLowerCase("tr-TR");
  const rows = archive.filter((report) => (type === "all" || report.type === type) && (!normalized || `${report.name} ${report.author}`.toLocaleLowerCase("tr-TR").includes(normalized)));
  const created = (iso: string) => new Date(iso).toLocaleDateString("tr-TR", { day: "numeric", month: "short", year: "numeric" });
  const quotaLine = quota.limit === null ? `Bu ay ${quota.used} rapor · sınırsız` : `Bu ay ${quota.used} / ${quota.limit} rapor hakkı kullanıldı${quota.remaining === null ? "" : ` · yenilenme ${quota.resetsAt}`}`;
  return (
    <Page className={styles["fx-tone-slate"]}>
      <SectionHeader menu="reports" view="archive" actions={<Button asChild><Link href="/dashboard/reports"><InteractiveAnimatedIcon icon={AnimatedPlusIcon} size={16} />Rapor oluştur</Link></Button>} />
      {/* Kullanıcı kararı (2026-12-11 · 6): Yeni dışa aktarım ve Son dışa aktarımlar en üstte, raporlar altında. */}
      <Exports embedded />
      {/* Arşiv: üstte arama ve tür, altında her rapor kendi kartında (tür, ad, dönem, sayfa, tarih, hazırlayan; PDF ve sil). */}
      <Reveal index={0}>
        <div className={styles.rsArchiveBar}>
          <p className={styles.rsArchiveCount}><strong>{archive.length ? `${archive.length} rapor` : "Rapor hakkı"}</strong><span>{quotaLine}</span></p>
          {archive.length ? (
            <div className={styles.archiveTools}>
              <SearchField value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rapor veya kişi ara" label="Raporlarda ara" />
              <SegmentedControl value={type} onValueChange={setType} ariaLabel="Rapor türü" options={[{ value: "all", label: "Tümü" }, { value: "Marka", label: "Marka" }, { value: "Şube", label: "Şube" }, { value: "Özel", label: "Özel" }]} className={styles.compactSegment} />
            </div>
          ) : null}
        </div>
      </Reveal>
      {deleteError ? <p className={styles.saveError} role="alert"><AlertTriangle size={14} aria-hidden="true" />{deleteError}</p> : null}
      {pdfError ? <p className={styles.saveError} role="alert"><AlertTriangle size={14} aria-hidden="true" />{pdfError}</p> : null}
      {rows.length ? (
        <ul className={styles.rsGrid} aria-label="Rapor listesi">
          {rows.map((report, index) => (
            <Reveal as="li" index={Math.min(index, 6) + 1} key={report.id}>
              <article className={styles.rsReport}>
                <header className={styles.rsReportHead}>
                  <IconTile tone={report.type === "Marka" ? "violet" : report.type === "Şube" ? "teal" : "amber"}><FileText size={18} /></IconTile>
                  <Chip tone="neutral">{report.type}{report.automatic ? " · otomatik" : ""}</Chip>
                  {report.status === "generating" ? <Chip tone="info"><LoaderCircle size={11} className={styles.spin} aria-hidden="true" />Hazırlanıyor</Chip> : report.status === "failed" ? <Chip tone="warning">AI özeti yok</Chip> : null}
                </header>
                <h2 className={styles.rsReportTitle}>{report.name}</h2>
                <KeyValueList className={styles.rsReportMeta} items={[
                  { label: "Dönem", value: report.period || "—" },
                  { label: "Sayfa", value: `${report.pages} sayfa` },
                  { label: "Oluşturma", value: created(report.createdAt) },
                  { label: "Hazırlayan", value: report.author || "—" },
                ]} />
                <footer className={styles.rsReportFoot}>
                  {confirmId === report.id ? (
                    <>
                      <span className={styles.muted}>Kalıcı olarak silinsin mi?</span>
                      <Button variant="ghost" onClick={() => setConfirmId(null)} disabled={deleting === report.id}>Vazgeç</Button>
                      <Button variant="destructive" onClick={() => void confirmRemove(report.id)} disabled={deleting === report.id} aria-label={`${report.name} raporunu kalıcı olarak sil`}>{deleting === report.id ? "Siliniyor…" : "Sil"}</Button>
                    </>
                  ) : (
                    <>
                      {report.content ? <Button variant="outline" className={styles.rsReportPdf} onClick={() => void downloadPdf(report.id, report.content!)} disabled={pdfBusy !== null} aria-busy={pdfBusy === report.id} aria-label={pdfBusy === report.id ? `${report.name} için PDF oluşturuluyor` : `${report.name} raporunu PDF olarak indir`}>{pdfBusy === report.id ? <LoaderCircle size={16} className={styles.spin} aria-hidden="true" /> : <InteractiveAnimatedIcon icon={AnimatedDownloadIcon} size={16} />}{pdfBusy === report.id ? "PDF oluşturuluyor…" : "PDF indir"}</Button> : <span className={styles.muted}>PDF içeriği yok</span>}
                      <Button variant="ghost" size="icon" aria-label={`${report.name} raporunu arşivden sil`} onClick={() => { setConfirmId(report.id); setDeleteError(""); }}><Trash2 size={16} aria-hidden="true" /></Button>
                    </>
                  )}
                </footer>
              </article>
            </Reveal>
          ))}
        </ul>
      ) : archive.length ? <EmptyState icon={<FileText size={22} />} title="Bu filtrede rapor yok" description="Arama veya tür filtresini değiştirin." /> : <EmptyState icon={<FileText size={22} />} title="Henüz rapor yok" description="Oluşturduğunuz raporlar burada kart olarak listelenir; buradan PDF olarak indirebilirsiniz. Sağ üstteki Rapor oluştur ile başlayın." />}
    </Page>
  );
}

type ExportDataset = "reviews" | "replies" | "platforms" | "branches" | "topics";
type ExportEntry = { id: string; name: string; format: "CSV" | "Excel"; rows: number; at: string };
const EXPORT_HISTORY_KEY = "qualytiq:exports:v1";
const exportDatasets: { value: ExportDataset; label: string; description: string }[] = [
  { value: "reviews", label: "Yorumlar", description: "Tarih, platform, şube, puan, metin, duygu, öncelik, konu ve durum" },
  { value: "replies", label: "Yanıtlar", description: "Yayınlanan yanıt metni, kaynağı (AI/düzenlenmiş/manuel) ve tarih" },
  { value: "platforms", label: "Platform özeti", description: "Platform başına puan, hacim, yanıt oranı ve duygu dağılımı" },
  { value: "branches", label: "Şube özeti", description: "Şube başına puan, hacim, yanıt süresi ve açık risk" },
  { value: "topics", label: "Konular", description: "Övülen ve şikâyet edilen konular, bahsedilme ve değişim" },
];
const exportStatusLabel: Record<string, string> = { pending: "Yanıt bekliyor", draft: "AI önerisi hazır", "manual-review": "Manuel inceleme", answered: "Yayınlandı", archived: "Arşivlendi" };
const exportSourceLabel: Record<string, string> = { ai: "AI", ai_edited: "AI (düzenlenmiş)", manual: "Manuel" };

function readExportHistory(): ExportEntry[] {
  try { const parsed = JSON.parse(window.localStorage.getItem(EXPORT_HISTORY_KEY) ?? "[]"); return Array.isArray(parsed) ? parsed : []; } catch { return []; }
}

/** Dışa aktarım: canlı veriden dosya tarayıcıda hazırlanır ve hemen indirilir; son 20 işlem bu cihazda listelenir. */
function Exports({ embedded = false }: { embedded?: boolean }) {
  const [dataset, setDataset] = useState<ExportDataset>("reviews");
  const [range, setRange] = useState("30");
  const [status, setStatus] = useState("all");
  const [branch, setBranch] = useState("all");
  const [format, setFormat] = useState<"CSV" | "Excel">("Excel");
  const [history, setHistory] = useState<ExportEntry[]>([]);
  const [now] = useState(() => Date.now());
  useEffect(() => { const frame = window.requestAnimationFrame(() => setHistory(readExportHistory())); return () => window.cancelAnimationFrame(frame); }, []);
  const since = range === "all" ? 0 : now - Number(range) * 86_400_000;
  const scoped = demoReviews.filter((review) => (!since || new Date(review.reviewAt ?? 0).getTime() >= since) && (branch === "all" || review.branch === branch));
  const reviewRows = dataset === "replies" ? scoped.filter((review) => review.status === "answered" && review.reply) : scoped.filter((review) => status === "all" || review.status === status);
  const rows = (): CsvRow[] => {
    if (dataset === "reviews") return reviewRows.map((review) => ({ tarih: review.reviewAt ? new Date(review.reviewAt).toLocaleString("tr-TR") : "", platform: review.platform, sube: review.branch, musteri: review.name, puan: review.rating, yorum: review.text, duygu: review.sentiment, oncelik: review.priority, konu: review.topic, risk: review.riskCategory ?? "", durum: exportStatusLabel[review.status] ?? review.status }));
    if (dataset === "replies") return reviewRows.map((review) => ({ yanit_tarihi: review.repliedAt ? new Date(review.repliedAt).toLocaleString("tr-TR") : "", platform: review.platform, sube: review.branch, musteri: review.name, puan: review.rating, yorum: review.text, yanit: review.reply ?? "", kaynak: exportSourceLabel[review.replySource ?? ""] ?? "" }));
    if (dataset === "platforms") return platformStats.map((item) => ({ platform: item.name, puan: item.score, yorum: item.volume, yanit_orani: item.response, yanit_suresi_dk: item.responseMinutes, olumlu: item.positive, olumsuz: item.negative }));
    if (dataset === "branches") return branchStats.map((item) => ({ sube: item.name, puan: item.score, yorum: item.volume, yanit_suresi_dk: item.responseMinutes, acik_risk: item.risk, one_cikan_sikayet: item.issue }));
    return [...topicsBySentiment.positive.map((topic) => ({ konu: topic.label, tur: "Övgü", bahsedilme: topic.mentions, degisim: topic.change })), ...topicsBySentiment.negative.map((topic) => ({ konu: topic.label, tur: "Şikâyet", bahsedilme: topic.mentions, degisim: topic.change }))];
  };
  const preview = rows();
  const label = exportDatasets.find((item) => item.value === dataset)?.label ?? "Veri";
  const reviewScoped = dataset === "reviews" || dataset === "replies";
  const run = () => {
    const data = rows();
    if (!data.length) return;
    const name = label.toLocaleLowerCase("tr-TR").replace(/[^\p{L}\p{N}]+/gu, "-");
    if (format === "CSV") downloadCsv(name, data); else downloadExcel(name, data);
    const at = new Date();
    const entry: ExportEntry = { id: `exp-${at.getTime().toString(36)}`, name: reviewScoped ? `${label} · ${range === "all" ? "tüm zamanlar" : `son ${range} gün`}` : label, format, rows: data.length, at: at.toISOString() };
    const next = [entry, ...history].slice(0, 20);
    setHistory(next);
    try { window.localStorage.setItem(EXPORT_HISTORY_KEY, JSON.stringify(next)); } catch { /* depolama kapalı */ }
  };
  return (
    <section id="exports" aria-label={embedded ? "Dışa aktarımlar" : undefined}><Grid columns="aside" className={styles["fx-stretch"]}>
        <Reveal index={0}>
          <Panel id="export-builder" title="Yeni dışa aktarım" description="Dosya canlı veriden hazırlanır ve hemen indirilir.">
            <div className={styles.detailStack}>
              <div className={styles.field}><span className={styles.fieldLabel}>Veri</span><UnifiedSelect value={dataset} onValueChange={(value) => setDataset(value as ExportDataset)} ariaLabel="Dışa aktarılacak veri" options={exportDatasets.map((item) => ({ value: item.value, label: item.label }))} /></div>
              <p className={styles.note}><FileSpreadsheet size={14} aria-hidden="true" />{exportDatasets.find((item) => item.value === dataset)?.description}</p>
              {reviewScoped ? (
                <div className={styles.inviteGrid}>
                  <div className={styles.field}><span className={styles.fieldLabel}>Dönem</span><UnifiedSelect value={range} onValueChange={setRange} ariaLabel="Dönem" options={[{ value: "7", label: "Son 7 gün" }, { value: "30", label: "Son 30 gün" }, { value: "90", label: "Son 90 gün" }, { value: "365", label: "Son 12 ay" }, { value: "all", label: "Tüm zamanlar" }]} /></div>
                  <div className={styles.field}><span className={styles.fieldLabel}>Şube</span><UnifiedSelect value={branch} onValueChange={setBranch} ariaLabel="Şube" options={[{ value: "all", label: "Tüm şubeler" }, ...branchStats.map((item) => ({ value: item.name, label: item.name }))]} /></div>
                  {dataset === "reviews" ? <div className={styles.field}><span className={styles.fieldLabel}>Durum</span><UnifiedSelect value={status} onValueChange={setStatus} ariaLabel="Durum" options={[{ value: "all", label: "Tüm durumlar" }, ...Object.entries(exportStatusLabel).map(([value, text]) => ({ value, label: text }))]} /></div> : null}
                </div>
              ) : null}
              <SegmentedControl value={format} onValueChange={(value) => setFormat(value as "CSV" | "Excel")} ariaLabel="Dosya biçimi" options={[{ value: "Excel", label: "Excel (.xls)" }, { value: "CSV", label: "CSV" }]} />
              <div className={styles.buttonRow}>
                <Button onClick={run} disabled={!preview.length}><InteractiveAnimatedIcon icon={AnimatedDownloadIcon} size={16} />{preview.length ? `${preview.length.toLocaleString("tr-TR")} satırı indir` : "Bu kapsamda veri yok"}</Button>
              </div>
            </div>
          </Panel>
        </Reveal>
        <Reveal index={1}>
          <Panel id="export-jobs" title="Son dışa aktarımlar" description="Bu cihazda yapılan son 20 işlem.">
            {history.length ? (
              <ul className={styles.exportList}>
                {history.map((entry) => <li key={entry.id}><span><strong>{entry.name}</strong><small>{new Date(entry.at).toLocaleString("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · {entry.rows.toLocaleString("tr-TR")} satır</small></span><Chip tone="neutral">{entry.format}</Chip></li>)}
              </ul>
            ) : <EmptyState icon={<FileSpreadsheet size={22} />} title="Henüz dışa aktarım yok" description="Soldan veri ve biçim seçip indirin; işlem burada listelenir." />}
          </Panel>
        </Reveal>
      </Grid>
    </section>
  );
}

