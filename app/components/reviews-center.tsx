"use client";

/*
 * Yorumlar — gelen kutusu düzeni (2026-12-14, sıfırdan).
 * Tek beyaz yüzey, ortada ince bir ayraç: solda sakin bir liste, sağda okuma alanı. Sekmeler alt çizgili düz metin,
 * durumlar renkli nokta + kısa cümle, rozet ve kapsül yok. Dağılım grafikleri Analizler'dedir (tek kaynak kuralı).
 */

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Archive,
  ArchiveRestore,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  ExternalLink,
  History,
  Inbox,
  LoaderCircle,
  RefreshCw,
  Settings2,
  ShieldAlert,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useDeferredValue, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { LanguageFlag } from "@/components/ui/language-flag";
import { PageHeader } from "@/components/ui/page-header";
import { PersonaAvatar } from "@/components/ui/persona-avatar";
import { Rating } from "@/components/ui/rating";
import { SearchField } from "@/components/ui/search-field";
import { SwapText } from "@/components/ui/swap-text";
import { RollText } from "@/components/ui/roll-text";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { BulkActionBar } from "@/components/ui/bulk-action-bar";
import { BrandLogo, brandForName } from "@/components/ui/brand-logo";
import { UnifiedSelect } from "@/components/ui/controls";
import { activeCrises, demoReviews, type DemoReview, type DemoReviewStatus } from "@/lib/demo/workspace-demo";
import { cn } from "@/lib/utils";
import { cancelAutoReply, endCrisisMode, markPublished, refreshLiveData, retryPublish, setReviewStatus, useLiveData } from "@/lib/live-data";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { StatusIcon, explanation, reviewStatusLine, useCountdown } from "./review-pipeline";
import { EASE_OUT, EmptyState } from "./workspace-kit";
import styles from "./reviews-center.module.css";

type StatusKey = "all" | "pending" | "manual-review" | "answered" | "archive";

const statusTabs: { key: StatusKey; label: string; path: string; match: (status: DemoReviewStatus) => boolean }[] = [
  { key: "all", label: "Tümü", path: "/dashboard/reviews", match: (status) => status !== "archived" },
  { key: "pending", label: "Yanıt bekleyen", path: "/dashboard/reviews/pending", match: (status) => status === "pending" || status === "draft" },
  { key: "manual-review", label: "İncelenecek", path: "/dashboard/reviews/manual-review", match: (status) => status === "manual-review" },
  { key: "answered", label: "Yanıtlanan", path: "/dashboard/reviews/answered", match: (status) => status === "answered" },
  { key: "archive", label: "Arşiv", path: "/dashboard/reviews/archive", match: (status) => status === "archived" },
];

const sortOptions = [{ value: "queue", label: "Önce kritik" }, { value: "recent", label: "En yeni" }, { value: "priority", label: "Önceliğe göre" }, { value: "rating", label: "Düşük puan önce" }];
/** İş kuyruğu sekmelerinde varsayılan sıra bekleme sırasıdır; diğerlerinde en yeni. */
const defaultSortFor = (status: StatusKey) => status === "pending" || status === "manual-review" ? "queue" : "recent";
const sentimentOptions = [{ value: "all", label: "Tüm duygular" }, { value: "Olumlu", label: "Olumlu" }, { value: "Nötr", label: "Nötr" }, { value: "Olumsuz", label: "Olumsuz" }];
const ratingOptions = [{ value: "all", label: "Tüm puanlar" }, { value: "low", label: "1–2 yıldız" }, { value: "mid", label: "3 yıldız" }, { value: "high", label: "4–5 yıldız" }];
const ratingMatches = (rating: number, filter: string) => filter === "low" ? rating <= 2 : filter === "mid" ? rating === 3 : filter === "high" ? rating >= 4 : true;
const byNewest = (left: DemoReview, right: DemoReview) => (right.reviewAt ?? "").localeCompare(left.reviewAt ?? "") || right.id - left.id;
const byOldest = (left: DemoReview, right: DemoReview) => (left.reviewAt ?? "").localeCompare(right.reviewAt ?? "") || left.id - right.id;
const priorityRank: Record<DemoReview["priority"], number> = { Kritik: 0, Yüksek: 1, Normal: 2 };
/** Son 10 dakikada panele düşen yorum "Yeni" işareti taşır. */
const isFresh = (review: DemoReview) => Boolean(review.receivedAt && Date.now() - new Date(review.receivedAt).getTime() < 10 * 60_000 && review.status !== "answered");
const PAGE_SIZE = 40;

const EMPTY_TAB: Record<StatusKey, { title: string; description: string }> = {
  all: { title: "Henüz yorum yok", description: "Yeni yorumlar geldikçe burada listelenir." },
  pending: { title: "Yanıt bekleyen yorum yok", description: "Her şey yanıtlandı. Yeni yorum geldiğinde burada sıraya girer." },
  "manual-review": { title: "İncelenecek yorum yok", description: "Kontrol isteyen bir yorum geldiğinde burada listelenir." },
  answered: { title: "Henüz yanıtlanan yorum yok", description: "Onaylanan yanıtlar burada görünür." },
  archive: { title: "Arşiv boş", description: "Arşivlediğiniz yorumlar burada saklanır ve geri alınabilir." },
};
const OPEN_IN_AI = "AI Yanıtlar'da aç";
const aiHref = (ids: readonly number[]) => ids.length > 1 ? `/dashboard/ai?reviews=${ids.join(",")}` : ids.length ? `/dashboard/ai?review=${ids[0]}` : "/dashboard/ai";
const restorableStatus = (status: DemoReviewStatus): "pending" | "manual-review" => status === "manual-review" ? "manual-review" : "pending";

function resolveStatus(pathname: string): StatusKey {
  const segment = pathname.split("/").filter(Boolean)[2];
  return statusTabs.some((tab) => tab.key === segment) ? segment as StatusKey : "all";
}

/* URL ↔ filtre eşlemesi (varsayılan değerler adrese yazılmaz). */
type Filters = { query: string; platform: string; branch: string; sentiment: string; rating: string; sort: string; page: number };
const DEFAULT_FILTERS: Filters = { query: "", platform: "all", branch: "all", sentiment: "all", rating: "all", sort: "", page: 1 };

function readFilters(params: { get: (key: string) => string | null }): Filters {
  const sort = params.get("sort") ?? "";
  const sentiment = params.get("sentiment") ?? "";
  const rating = params.get("rating") ?? "";
  const page = Number.parseInt(params.get("page") ?? "", 10);
  return {
    query: params.get("query") ?? "",
    platform: params.get("platform") || "all",
    branch: params.get("branch") || "all",
    sentiment: sentimentOptions.some((option) => option.value === sentiment) ? sentiment : "all",
    rating: ratingOptions.some((option) => option.value === rating) ? rating : "all",
    sort: sortOptions.some((option) => option.value === sort) ? sort : "",
    page: Number.isFinite(page) && page > 1 ? page : 1,
  };
}

function filterSearch(filters: Filters, base?: URLSearchParams) {
  const params = new URLSearchParams(base);
  const put = (key: keyof Filters, value: string) => { if (value && value !== String(DEFAULT_FILTERS[key])) params.set(key, value); else params.delete(key); };
  put("query", filters.query.trim());
  put("platform", filters.platform);
  put("branch", filters.branch);
  put("sentiment", filters.sentiment);
  put("rating", filters.rating);
  put("sort", filters.sort);
  put("page", String(filters.page));
  const search = params.toString();
  return search ? `?${search}` : "";
}

const withCurrent = (options: { value: string; label: string }[], current: string) => current === "all" || options.some((option) => option.value === current) ? options : [...options, { value: current, label: current }];
const optionsOf = (values: readonly string[], allLabel: string, current: string) => withCurrent([{ value: "all", label: allLabel }, ...Array.from(new Set(values)).sort((a, b) => a.localeCompare(b, "tr")).map((value) => ({ value, label: value }))], current);

type Notice = { id: number; text: string; tone: "success" | "danger"; undo?: () => Promise<void> };

/** Listede durum: renkli nokta + tek kısa cümle (kapsül yok). Renk tek başına anlam taşımaz; cümle her zaman yazılı. */
function StatusText({ review }: { review: DemoReview }) {
  const line = reviewStatusLine(review);
  return <span className={styles.status} data-tone={line.tone}><i aria-hidden="true" />{line.text}</span>;
}

/** ISO zamanı "9 Aralık 2026, 14:05" biçiminde; yoksa tire. */
function dateTime(iso?: string | null) {
  const dated = iso ? new Date(iso) : null;
  if (!dated || !Number.isFinite(dated.getTime())) return "—";
  // Bu yılın tarihinde yıl yazılmaz; kutu tek satırda kalır.
  return dated.toLocaleString("tr-TR", { day: "numeric", month: "short", ...(dated.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }), hour: "2-digit", minute: "2-digit" });
}

/** Yanıt kartının sağ üstündeki kısa durum: yanıtın nerede olduğunu söyler. */
function replyLabel(review: DemoReview) {
  if (review.reply) return review.publishState === "manual" || review.publishState === "failed" ? "Hazır · platformda yayınlanmadı" : review.publishState === "moderation" ? "Platform onayında" : "Yayınlandı";
  if (review.archiveReason) return "Arşivde";
  if (review.draft) return "Taslak";
  return "Yanıt yok";
}

/** Yanıt kartının gövdesi: yayınlanan/hazır yanıt, arşiv nedeni ya da taslak. */
function replyBody(review: DemoReview) {
  return review.reply ?? (review.archiveReason ? `Arşiv nedeni: ${review.archiveReason}` : review.draft) ?? "";
}

/**
 * Sığmayan metin kaydırılmaz: kutu sabit kalır, taşan son kısım bulanıklaşarak solar.
 * Taşma ResizeObserver ile ölçülür; yalnız taşarken `data-clipped` işareti konur.
 */
function ClipFade({ className, watch, children }: { className?: string; watch: unknown; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const check = () => { box.toggleAttribute("data-clipped", box.scrollHeight > box.clientHeight + 2); };
    check();
    const timer = window.setTimeout(check, 900);
    const observer = new ResizeObserver(check);
    observer.observe(box);
    if (box.firstElementChild) observer.observe(box.firstElementChild);
    return () => { observer.disconnect(); window.clearTimeout(timer); };
  }, [watch]);
  return <div ref={ref} className={cn(styles.clip, className)} dir="auto">{children}</div>;
}

type ActionNotify = (message: string, tone?: "success" | "danger") => void;

/** Tek uyarı satırı: risk (kırmızı), dikkat (amber) veya bilgi (nötr). */
type Alert = { tone: "danger" | "warning" | "info"; title: string; text?: string };

/** Yorumun uyarıları: durma nedeni ve yapılacak, acil/risk, kriz modu, yayın sorunu, sıra bilgisi. Yoksa boş liste. */
function alertsFor(review: DemoReview): Alert[] {
  const line = reviewStatusLine(review);
  const { why, todo } = explanation(review);
  const stopped = review.status !== "answered" && review.status !== "archived" && (line.tone === "attention" || line.text === "Onayınızı bekliyor" || line.text === "Yanıt gerekmiyor" || line.text.startsWith("Bekletiliyor"));
  const out: Alert[] = [];
  if (activeCrises.some((crisis) => crisis.branch === review.branch)) out.push({ tone: "danger", title: "Kriz modu", text: `${review.branch} şubesinde otomasyon durdu; yorumlar incelemenize düşer.` });
  if (review.decisionUrgent) out.push({ tone: "danger", title: "Acil", text: why[0] ?? "Bu yorum hızlı yanıt bekliyor." });
  if (review.analyzed && review.riskReason && (review.riskLevel === "medium" || review.riskLevel === "high" || review.riskLevel === "critical")) out.push({ tone: review.riskLevel === "medium" ? "warning" : "danger", title: "Risk", text: review.riskReason });
  if (stopped && why.length) out.push({ tone: line.tone === "attention" ? "danger" : "warning", title: "Neden durdu?", text: why.join(" · ") });
  if (stopped && todo.length) out.push({ tone: "info", title: "Ne yapmalısınız?", text: todo.join(" · ") });
  if (review.status === "answered" && review.publishState === "manual") out.push({ tone: "warning", title: `${review.platform} yanıt yayınlamaya izin vermiyor`, text: "Yanıtı kopyalayıp platformda yorumun altına yapıştırın, sonra Yayınladım'a basın." });
  if (review.status === "answered" && review.publishState === "failed") out.push({ tone: "danger", title: "Yanıt platforma gönderilemedi", text: review.publishError ?? "Platform yanıtı kabul etmedi." });
  if (review.status === "answered" && review.publishState === "moderation") out.push({ tone: "info", title: "Platform onayında", text: `${review.platform} yanıtı inceledikten sonra yayımlar (48 saate kadar sürebilir).` });
  const ahead = (review.pipelineStatus === "queued" || review.pipelineStatus === "requeued") && review.queuePosition && review.queuePosition > 1 ? review.queuePosition - 1 : 0;
  if (ahead) out.push({ tone: "info", title: "Sırada", text: `Önünde ${ahead} yorum var; yorumlar geliş sırasına göre yanıtlanır.` });
  return out;
}

/** Uyarılar kartı: Durum şeridinin üstünde; uyarı yoksa bunu açıkça söyler. Sığmayan kısım solar. */
function AlertsCard({ review }: { review: DemoReview }) {
  const alerts = alertsFor(review);
  return (
    <section className={cn(styles.card, styles.cAlerts)} aria-label="Uyarılar">
      <div className={styles.cardHead}>
        <h3>Uyarılar</h3>
        <span><RollText text={alerts.length ? `${alerts.length} uyarı` : ""} /></span>
      </div>
      <ClipFade className={styles.alertList} watch={review.id}>
        {alerts.length ? (
          <ul>
            {alerts.map((alert) => (
              <li key={alert.title} data-tone={alert.tone}>
                <i aria-hidden="true" />
                <span><RollText wrap text={alert.title} />{alert.text ? <small><RollText wrap text={alert.text} /></small> : null}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.noAlerts}><CircleCheck size={16} aria-hidden="true" />Uyarı yok</p>
        )}
      </ClipFade>
    </section>
  );
}

/** İnce durum şeridi: tek durum cümlesi; otomatik yayında geri sayım ve durdurma. */
function StatusStrip({ review, onAction }: { review: DemoReview; onAction: ActionNotify }) {
  const line = reviewStatusLine(review);
  const remaining = useCountdown(review.pipelineStatus === "scheduled" ? review.publishAt : null);
  const [busy, setBusy] = useState(false);
  const cancel = async () => {
    setBusy(true);
    try { await cancelAutoReply(review.id); onAction("Otomatik yayın durduruldu; taslak onayınızı bekliyor."); } catch (error) { onAction(error instanceof Error ? error.message : "İptal edilemedi.", "danger"); } finally { setBusy(false); }
  };
  return (
    <section className={cn(styles.card, styles.cStatus)} data-tone={line.tone} aria-label="Yanıt durumu" aria-live="polite">
      <span className={styles.statusIcon}><StatusIcon tone={line.tone} size={16} /></span>
      <RollText text={line.text} className={styles.statusLine} />
      {review.pipelineStatus === "scheduled" && review.publishAt ? (
        <>
          <span className={styles.countdown}>{remaining > 0 ? `${Math.floor(remaining / 60_000)} dk ${String(Math.floor((remaining % 60_000) / 1000)).padStart(2, "0")} sn` : "Yayımlanıyor…"}</span>
          <Button variant="outline" size="sm" onClick={() => void cancel()} disabled={busy || remaining <= 0}>Yayını durdur</Button>
        </>
      ) : null}
    </section>
  );
}

/** Yanıtlanmış yorumun eylemleri: elle yayında kopyala / platformda aç / Yayınladım, hatada tekrar dene, aksi hâlde geçmiş. */
function ReplyActions({ review, onAction }: { review: DemoReview; onAction: ActionNotify }) {
  const [busy, setBusy] = useState(false);
  const run = async (task: () => Promise<unknown>, success: string) => {
    setBusy(true);
    try { await task(); onAction(success); } catch (error) { onAction(error instanceof Error ? error.message : "İşlem tamamlanamadı.", "danger"); } finally { setBusy(false); }
  };
  if (review.publishState !== "manual" && review.publishState !== "failed") {
    return <Button variant="outline" size="sm" asChild><Link href="/dashboard/audit/responses"><History size={15} aria-hidden="true" />Yanıt geçmişi</Link></Button>;
  }
  const copy = () => { if (review.reply) void navigator.clipboard.writeText(review.reply).then(() => onAction("Yanıt kopyalandı; platformda yorumun altına yapıştırın.")); };
  return (
    <>
      {review.publishState === "failed" ? <Button variant="outline" size="sm" disabled={busy} onClick={() => void run(() => retryPublish(review.id), "Yanıt yeniden gönderildi.")}>Tekrar dene</Button> : null}
      <Button variant="outline" size="sm" disabled={busy || !review.reply} onClick={copy}>Kopyala</Button>
      {review.externalUrl ? <Button variant="outline" size="sm" asChild><a href={review.externalUrl} target="_blank" rel="noreferrer">Platformda aç</a></Button> : null}
      <Button size="sm" disabled={busy} onClick={() => void run(() => markPublished(review.id), "Yanıt platformda yayımlandı olarak işaretlendi.")}>Yayınladım</Button>
    </>
  );
}

function fullDate(review: DemoReview) {
  const dated = review.reviewAt ? new Date(review.reviewAt) : null;
  return dated && Number.isFinite(dated.getTime())
    ? dated.toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" })
    : `${review.age} önce`;
}

export function ReviewsCenter() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const reducedMotion = useReducedMotion();
  const [status, setStatus] = useState<StatusKey>(() => resolveStatus(pathname));
  const [filters, setFilters] = useState<Filters>(() => readFilters(searchParams));
  const { query, platform, branch, sentiment, rating, sort: sortChoice, page } = filters;
  const sort = sortChoice || defaultSortFor(status);
  const deferredQuery = useDeferredValue(query);
  const [filtersOpen, setFiltersOpen] = useState(() => [filters.platform, filters.branch, filters.sentiment, filters.rating].some((value) => value !== "all"));
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  // Dar ekranda okuma alanı listenin yerine açılır; geniş ekranda her zaman yan yanadır.
  const [readerOpen, setReaderOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [bulkBusy, setBulkBusy] = useState<null | { action: "manual-review" | "archive"; done: number; total: number }>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [crisisConfirm, setCrisisConfirm] = useState<string | null>(null);
  const [crisisBusy, setCrisisBusy] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  const readerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const onPop = () => {
      setStatus(resolveStatus(window.location.pathname));
      setFilters(readFilters(new URLSearchParams(window.location.search)));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    const path = statusTabs.find((tab) => tab.key === status)?.path ?? "/dashboard/reviews";
    const next = path + filterSearch({ query: deferredQuery, platform, branch, sentiment, rating, sort: sortChoice, page }, new URLSearchParams(window.location.search));
    if (next !== window.location.pathname + window.location.search) window.history.replaceState(window.history.state, "", next);
  }, [status, deferredQuery, platform, branch, sentiment, rating, sortChoice, page]);

  useEffect(() => {
    if (!notice || notice.tone === "danger") return;
    const timer = window.setTimeout(() => setNotice((current) => current?.id === notice.id ? null : current), notice.undo ? 5000 : 2600);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const live = useLiveData();
  const reviews = useMemo(() => [...demoReviews], [live.version]); // eslint-disable-line react-hooks/exhaustive-deps
  const counts = useMemo(() => Object.fromEntries(statusTabs.map((tab) => [tab.key, reviews.filter((review) => tab.match(review.status)).length])) as Record<StatusKey, number>, [reviews]);
  const activeTab = statusTabs.find((tab) => tab.key === status) ?? statusTabs[0];
  const platformOptions = useMemo(() => optionsOf(reviews.map((review) => review.platform), "Tüm platformlar", platform), [reviews, platform]);
  const branchOptions = useMemo(() => optionsOf(reviews.map((review) => review.branch), "Tüm şubeler", branch), [reviews, branch]);

  const items = useMemo(() => {
    const normalized = deferredQuery.trim().toLocaleLowerCase("tr-TR");
    return reviews
      .filter((review) => activeTab.match(review.status))
      .filter((review) => platform === "all" || review.platform === platform)
      .filter((review) => branch === "all" || review.branch === branch)
      .filter((review) => sentiment === "all" || review.sentiment === sentiment)
      .filter((review) => ratingMatches(review.rating, rating))
      .filter((review) => !normalized || `${review.name} ${review.branch} ${review.platform} ${review.text} ${review.topic}`.toLocaleLowerCase("tr-TR").includes(normalized))
      .toSorted((left, right) => sort === "rating" ? left.rating - right.rating || byNewest(left, right) : sort === "priority" ? priorityRank[left.priority] - priorityRank[right.priority] || byNewest(left, right) : sort === "queue" ? priorityRank[left.priority] - priorityRank[right.priority] || byOldest(left, right) : byNewest(left, right));
  }, [activeTab, branch, deferredQuery, platform, sentiment, rating, sort, reviews]);

  const pageCount = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageStart = (currentPage - 1) * PAGE_SIZE;
  const pageItems = items.slice(pageStart, pageStart + PAGE_SIZE);
  const activeIndex = Math.max(0, pageItems.findIndex((review) => review.id === activeId));
  const activeReview = pageItems[activeIndex];
  const position = pageStart + activeIndex;
  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [currentPage, status, deferredQuery, platform, branch, sentiment, rating, sort]);
  useEffect(() => {
    if (readerRef.current) readerRef.current.scrollTop = 0;
  }, [activeReview?.id]);

  const activeFilterCount = [platform, branch, sentiment, rating].filter((value) => value !== "all").length;
  const pageSelected = pageItems.length > 0 && pageItems.every((review) => selectedIds.includes(review.id));
  const allSelected = items.length > 0 && items.every((review) => selectedIds.includes(review.id));
  const hasSelection = selectedIds.length > 0;
  const queueOpen = reviews.some((review) => tabMatches("pending", review.status) || review.status === "manual-review");

  const updateFilters = (patch: Partial<Filters>) => {
    if (!patch.page) setActiveId(null);
    setFilters((current) => ({ ...current, page: 1, ...patch }));
  };
  const selectStatus = (next: StatusKey) => {
    if (next === status) return;
    setStatus(next);
    setSelectedIds([]);
    setActiveId(null);
    setReaderOpen(false);
    setFilters((current) => ({ ...current, page: 1 }));
  };
  const onStatusClick = (event: MouseEvent<HTMLAnchorElement>, next: StatusKey) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    selectStatus(next);
  };
  const statusHref = (path: string) => path + filterSearch({ ...filters, page: 1 });
  const toggleSelected = (id: number) => setSelectedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  const clearFilters = () => updateFilters({ platform: "all", branch: "all", sentiment: "all", rating: "all", query: "" });
  const runSync = async () => { setSyncing(true); await refreshLiveData(); setSyncing(false); };
  const notify = (text: string, tone: Notice["tone"] = "success", undo?: Notice["undo"]) => setNotice((current) => ({ id: (current?.id ?? 0) + 1, text, tone, undo }));

  /** Seçilen satırı listede görünür tutar (yalnız liste kayar, sayfa kaymaz). */
  const revealRow = (id: number) => {
    window.requestAnimationFrame(() => {
      const list = listRef.current;
      const row = list?.querySelector<HTMLElement>(`[data-review="${id}"]`);
      if (!list || !row) return;
      const box = list.getBoundingClientRect();
      const target = row.getBoundingClientRect();
      const delta = target.top < box.top ? target.top - box.top : target.bottom > box.bottom ? target.bottom - box.bottom : 0;
      if (delta) list.scrollBy({ top: delta, behavior: reducedMotion ? "instant" : "smooth" });
    });
  };
  const openReview = (id: number) => { setActiveId(id); setReaderOpen(true); revealRow(id); };
  const moveReview = (offset: number) => {
    const index = position + offset;
    if (!items[index]) return;
    const nextPage = Math.floor(index / PAGE_SIZE) + 1;
    if (nextPage !== currentPage) setFilters((current) => ({ ...current, page: nextPage }));
    setActiveId(items[index].id);
    revealRow(items[index].id);
  };
  const changePage = (number: number) => {
    if (number < 1 || number > pageCount || number === currentPage) return;
    setActiveId(null);
    setFilters((current) => ({ ...current, page: number }));
  };
  // Liste içinde ↑/↓ ile yorumlar arasında gezinilir; odak yeni satıra taşınır.
  const onRowKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const index = activeIndex + (event.key === "ArrowDown" ? 1 : -1);
    const next = pageItems[index];
    if (!next) return;
    setActiveId(next.id);
    window.requestAnimationFrame(() => listRef.current?.querySelector<HTMLElement>(`[data-review="${next.id}"]`)?.focus({ preventScroll: false }));
  };

  const undoArchive = (previous: { id: number; status: DemoReviewStatus }[]) => async () => {
    setNotice(null);
    let failed = 0;
    for (const item of previous) {
      try { await setReviewStatus(item.id, restorableStatus(item.status)); } catch { failed += 1; }
    }
    if (failed) notify(`${failed} yorum arşivden geri alınamadı.`, "danger");
    else notify(previous.length > 1 ? `${previous.length} yorum arşivden geri alındı.` : "Arşivleme geri alındı.");
  };
  const archiveOne = async (review: DemoReview) => {
    try {
      await setReviewStatus(review.id, "archived");
      notify("Yorum arşivlendi.", "success", undoArchive([{ id: review.id, status: review.status }]));
    } catch (error) {
      notify(error instanceof Error ? error.message : "Yorum arşivlenemedi.", "danger");
    }
  };
  const unarchiveOne = async (review: DemoReview) => {
    try {
      await setReviewStatus(review.id, "pending");
      notify("Yorum arşivden çıkarıldı.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Yorum arşivden çıkarılamadı.", "danger");
    }
  };
  const runBulk = async (action: "manual-review" | "archive") => {
    if (bulkBusy) return;
    const targets = reviews.filter((review) => selectedIds.includes(review.id));
    const total = targets.length;
    const next = action === "archive" ? "archived" : "manual-review";
    const done: { id: number; status: DemoReviewStatus }[] = [];
    const failed: number[] = [];
    let lastError = "";
    setNotice(null);
    setBulkBusy({ action, done: 0, total });
    for (const review of targets) {
      try {
        await setReviewStatus(review.id, next);
        done.push({ id: review.id, status: review.status });
      } catch (error) {
        failed.push(review.id);
        lastError = error instanceof Error ? error.message : "";
      }
      setBulkBusy({ action, done: done.length + failed.length, total });
    }
    setBulkBusy(null);
    setSelectedIds(failed);
    const verb = action === "archive" ? "arşivlendi" : "incelemeye alındı";
    if (failed.length) notify(`${done.length}/${total} yorum ${verb}; ${failed.length} yorum işlenemedi${lastError ? ` (${lastError})` : ""}. İşlenemeyenler seçili kaldı.`, "danger");
    else notify(`${done.length}/${total} yorum ${verb}.`, "success", action === "archive" && done.length ? undoArchive(done) : undefined);
  };
  const finishCrisis = async (crisisBranch: string) => {
    setCrisisBusy(true);
    try {
      await endCrisisMode(crisisBranch);
      setCrisisConfirm(null);
      notify(`${crisisBranch} kriz modu bitirildi; otomasyon yeniden açıldı.`);
    } catch (error) {
      notify(error instanceof Error ? error.message : `${crisisBranch} kriz modu bitirilemedi.`, "danger");
    } finally {
      setCrisisBusy(false);
    }
  };

  const fade = { duration: reducedMotion ? 0 : 0.18, ease: EASE_OUT };
  const analyzed = Boolean(activeReview?.analyzed && activeReview.text.trim());
  const brand = (name: string) => brandForName(name);

  return (
    <div className={styles.page}>
      <PageHeader
        title="Yorumlar"
        actions={<>
          {queueOpen
            ? <Button asChild><Link href="/dashboard/ai">{OPEN_IN_AI}</Link></Button>
            : !demoReviews.length ? <Button asChild><Link href="/dashboard/integration">Platform bağla</Link></Button> : null}
          <Button variant="outline" size="icon" asChild><Link href="/dashboard/settings?tab=responses" aria-label="Yanıt kuralları" title="Yanıt kuralları"><Settings2 size={18} aria-hidden="true" /></Link></Button>
        </>}
      />

      {activeCrises.length ? (
        <div className={styles.crisis} role="alert">
          <ShieldAlert size={18} aria-hidden="true" />
          <p><strong>Kriz modu: {activeCrises.map((crisis) => crisis.branch).join(", ")}.</strong> Kısa sürede çok sayıda düşük puanlı yorum geldi; bu şubelerde otomasyon durdu ve yorumlar incelemenize düşer.</p>
          {activeCrises.map((crisis) => crisisConfirm === crisis.branch ? (
            <span key={crisis.branch} className={styles.crisisActions}>
              <Button type="button" variant="ghost" onClick={() => setCrisisConfirm(null)} disabled={crisisBusy}>Vazgeç</Button>
              <Button type="button" variant="destructive" onClick={() => void finishCrisis(crisis.branch)} disabled={crisisBusy} aria-busy={crisisBusy}>{crisisBusy ? <LoaderCircle size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}{crisis.branch}: otomasyonu aç</Button>
            </span>
          ) : (
            <Button key={crisis.branch} type="button" variant="outline" onClick={() => setCrisisConfirm(crisis.branch)}>{crisis.branch}: kriz modunu bitir</Button>
          ))}
        </div>
      ) : null}

      <div className={styles.board} data-reader={readerOpen && activeReview ? "open" : undefined}>
        <nav className={styles.tabs} aria-label="Yorum durumları">
          {statusTabs.map((tab) => {
            const active = tab.key === status;
            return (
              <Link key={tab.key} href={statusHref(tab.path)} scroll={false} onClick={(event) => onStatusClick(event, tab.key)} className={styles.tab} aria-current={active ? "page" : undefined}>
                {tab.label}
                <span className={styles.tabCount}>{counts[tab.key].toLocaleString("tr-TR")}</span>
                {active ? <motion.span layoutId="reviews-tab-line" className={styles.tabLine} transition={reducedMotion ? { duration: 0 } : { duration: 0.26, ease: EASE_OUT }} /> : null}
              </Link>
            );
          })}
        </nav>
        <div className={styles.split}>
        <section className={styles.list} aria-label="Yorum listesi">

          <div className={styles.tools}>
            <SearchField value={query} onChange={(event) => updateFilters({ query: event.target.value })} placeholder="Ara" label="Müşteri, şube veya yorum ara" containerClassName={styles.search} />
            <UnifiedSelect value={sort} onValueChange={(value) => updateFilters({ sort: value })} ariaLabel="Sıralama" options={sortOptions} className={styles.sort} />
            <Button type="button" variant={filtersOpen || activeFilterCount ? "secondary" : "ghost"} size="icon" className={styles.filterToggle} onClick={() => setFiltersOpen((open) => !open)} aria-controls="review-filters" aria-expanded={filtersOpen} aria-label={activeFilterCount ? `Filtreler, ${activeFilterCount} etkin` : "Filtreler"} title="Filtreler">
              <SlidersHorizontal size={18} aria-hidden="true" />
              {activeFilterCount ? <span className={styles.filterDot} aria-hidden="true">{activeFilterCount}</span> : null}
            </Button>
          </div>

          <AnimatePresence initial={false}>
            {filtersOpen && (
              <motion.div id="review-filters" className={styles.filters} initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={fade}>
                <div className={styles.filterGrid}>
                  <UnifiedSelect value={platform} onValueChange={(value) => updateFilters({ platform: value })} ariaLabel="Platform" options={platformOptions} />
                  <UnifiedSelect value={branch} onValueChange={(value) => updateFilters({ branch: value })} ariaLabel="Şube" options={branchOptions} />
                  <UnifiedSelect value={sentiment} onValueChange={(value) => updateFilters({ sentiment: value })} ariaLabel="Duygu" options={sentimentOptions} />
                  <UnifiedSelect value={rating} onValueChange={(value) => updateFilters({ rating: value })} ariaLabel="Puan" options={ratingOptions} />
                  {activeFilterCount || query ? <Button type="button" variant="link" className={styles.clear} onClick={clearFilters}>Temizle</Button> : null}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {items.length ? (
            <>
              <div className={styles.listHead}>
                <Checkbox
                  id="reviews-select-page"
                  checked={pageSelected}
                  onCheckedChange={(value) => setSelectedIds((current) => value === true ? Array.from(new Set([...current, ...pageItems.map((review) => review.id)])) : current.filter((id) => !pageItems.some((review) => review.id === id)))}
                  disabled={Boolean(bulkBusy)}
                  aria-label={pageCount > 1 ? "Bu sayfadakileri seç" : "Tümünü seç"}
                />
                <span className={styles.headCount}>
                  {hasSelection ? `${selectedIds.length.toLocaleString("tr-TR")} seçili` : `${items.length.toLocaleString("tr-TR")} yorum`}
                </span>
                {pageSelected && !allSelected ? <button type="button" className={styles.textButton} onClick={() => setSelectedIds(items.map((review) => review.id))} disabled={Boolean(bulkBusy)}>Tüm {items.length.toLocaleString("tr-TR")} yorumu seç</button> : null}
                <button type="button" className={cn(styles.refresh, live.error && !syncing && styles.refreshError)} onClick={() => void runSync()} disabled={syncing} aria-busy={syncing} title={live.error ? "Veri alınamadı · tekrar dene" : "Yenile"} aria-label={live.error ? "Veri alınamadı, tekrar dene" : "Yenile"}>
                  {live.error && !syncing ? <CircleAlert size={16} aria-hidden="true" /> : <RefreshCw size={16} aria-hidden="true" className={syncing ? "animate-spin motion-reduce:animate-none" : undefined} />}
                </button>
              </div>

              <ul key={`${status}-${currentPage}`} className={styles.rows} ref={listRef}>
                {pageItems.map((review) => {
                  const active = activeReview?.id === review.id;
                  const selected = selectedIds.includes(review.id);
                  const logo = brand(review.platform);
                  return (
                    <li key={review.id} className={styles.row} data-active={active || undefined} data-selected={selected || undefined} data-selecting={hasSelection || undefined}>
                      <Checkbox checked={selected} onCheckedChange={() => toggleSelected(review.id)} aria-label={`${review.name} yorumunu seç`} className={styles.rowCheck} disabled={Boolean(bulkBusy)} />
                      <button type="button" className={styles.rowButton} onClick={() => openReview(review.id)} aria-current={active ? "true" : undefined} aria-controls="review-reader" data-review={review.id} onKeyDown={onRowKey}>
                        <PersonaAvatar name={review.name} seed={review.avatarSeed} className={styles.avatar} initialsOnly />
                        <span className={styles.rowBody}>
                          <span className={styles.rowTop}>
                            <strong className={styles.name}>{review.name}</strong>
                            <Rating value={review.rating} size={12} className={styles.stars} />
                            {isFresh(review) ? <span className={styles.fresh}>Yeni</span> : null}
                            <time className={styles.time}>{review.age} önce</time>
                          </span>
                          <span className={styles.excerpt} dir="auto">{review.text.trim() || <em>Yalnızca puan verildi</em>}</span>
                          <span className={styles.rowMeta}>
                            <span className={styles.source}>{logo ? <BrandLogo brand={logo} size={13} /> : null}{review.platform}</span>
                            <StatusText review={review} />
                            {review.priority !== "Normal" ? <span className={styles.priority} data-level={review.priority}>{review.priority}</span> : null}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>

              {pageCount > 1 ? (
                <nav className={styles.pager} aria-label="Sayfalama">
                  <span>{(pageStart + 1).toLocaleString("tr-TR")}–{Math.min(pageStart + PAGE_SIZE, items.length).toLocaleString("tr-TR")} / {items.length.toLocaleString("tr-TR")}</span>
                  <Button variant="ghost" size="icon" aria-label="Önceki sayfa" disabled={currentPage === 1} onClick={() => changePage(currentPage - 1)}><ChevronLeft size={18} /></Button>
                  <Button variant="ghost" size="icon" aria-label="Sonraki sayfa" disabled={currentPage === pageCount} onClick={() => changePage(currentPage + 1)}><ChevronRight size={18} /></Button>
                </nav>
              ) : null}
            </>
          ) : (
            <div className={styles.empty}>
              {demoReviews.length
                ? activeFilterCount || query.trim()
                  ? <EmptyState icon={<Inbox size={22} />} title="Bu kapsamda yorum yok" description="Aramayı veya filtreleri değiştirerek diğer yorumları görebilirsiniz." action={<Button type="button" variant="outline" onClick={clearFilters}>Filtreleri temizle</Button>} />
                  : <EmptyState icon={<Inbox size={22} />} title={EMPTY_TAB[status].title} description={EMPTY_TAB[status].description} />
                : <EmptyState icon={<Inbox size={22} />} title="Henüz yorum yok" description="Bir platform bağladığınızda yorumlar burada tek listede toplanır." action={<Button asChild><Link href="/dashboard/integration">Platform bağla</Link></Button>} />}
            </div>
          )}
        </section>

        <article id="review-reader" ref={readerRef} className={styles.reader} aria-label={activeReview ? `${activeReview.name} yorumu` : "Yorum ayrıntısı"} aria-live="polite">
          {activeReview ? (
            <div className={styles.readerInner}>
                <header className={cn(styles.card, styles.headCard)}>
                  <div className={styles.headTop}>
                    <PersonaAvatar name={activeReview.name} seed={activeReview.avatarSeed} className={styles.authorAvatar} initialsOnly />
                    <div className={styles.headWho}>
                      <h2><RollText text={activeReview.name} /></h2>
                      <p>
                        <span className={styles.score}><Rating value={activeReview.rating} size={14} /><b><AnimatedNumber value={activeReview.rating} decimals={1} animateOnMount={false} /></b></span>
                        <span>{brand(activeReview.platform) ? <BrandLogo brand={brand(activeReview.platform)!} size={14} /> : null}<RollText text={activeReview.platform} /></span>
                        <span><RollText text={activeReview.branch} /></span>
                      </p>
                    </div>
                    <span className={styles.headActions}>
                      {activeReview.externalUrl && !(activeReview.status === "answered" && (activeReview.publishState === "manual" || activeReview.publishState === "failed")) ? <Button variant="ghost" size="sm" asChild><a href={activeReview.externalUrl} target="_blank" rel="noreferrer"><ExternalLink size={15} aria-hidden="true" />Platformda aç</a></Button> : null}
                      {activeReview.status === "archived" ? (
                        <Button type="button" variant="outline" size="sm" onClick={() => void unarchiveOne(activeReview)}><ArchiveRestore size={15} aria-hidden="true" />Arşivden çıkar</Button>
                      ) : (
                        <Button type="button" variant="outline" size="sm" onClick={() => void archiveOne(activeReview)}><Archive size={15} aria-hidden="true" />Arşivle</Button>
                      )}
                    </span>
                    <div className={styles.headNav}>
                      <Button type="button" variant="ghost" className={styles.back} onClick={() => setReaderOpen(false)}><ArrowLeft size={18} aria-hidden="true" />Liste</Button>
                      <span className={styles.position}><AnimatedNumber value={position + 1} animateOnMount={false} /> / <AnimatedNumber value={items.length} animateOnMount={false} /></span>
                      <Button type="button" size="icon" variant="ghost" aria-label="Önceki yorum" disabled={position === 0} onClick={() => moveReview(-1)}><ChevronLeft size={18} /></Button>
                      <Button type="button" size="icon" variant="ghost" aria-label="Sonraki yorum" disabled={position + 1 >= items.length} onClick={() => moveReview(1)}><ChevronRight size={18} /></Button>
                    </div>
                  </div>
                </header>

                <section className={cn(styles.card, styles.cReview)} aria-label="Yorum">
                  <div className={styles.cardHead}>
                    <h3>Yorum</h3>
                    <span><RollText text={fullDate(activeReview)} /></span>
                  </div>
                  <ClipFade className={cn(styles.quote, !activeReview.text.trim() && styles.quiet)} watch={activeReview.id}>
                    <SwapText text={activeReview.text.trim() || `Yorum metni yok; müşteri yalnız ${activeReview.rating} yıldız verdi.`} />
                  </ClipFade>
                </section>

                <section className={cn(styles.card, styles.cAnalysis)} aria-label="Analiz">
                  <div className={styles.cardHead}>
                    <h3>Analiz</h3>
                    <span><RollText text={analyzed ? "" : activeReview.text.trim() ? "Analiz bekleniyor" : "Metin yok"} /></span>
                  </div>
                  <dl className={styles.tiles}>
                    <div><dt>Duygu</dt><dd data-sentiment={analyzed ? activeReview.sentiment : undefined}><RollText text={analyzed ? activeReview.sentiment : "—"} /></dd></div>
                    <div><dt>Konu</dt><dd><RollText wrap text={analyzed ? activeReview.topic : "—"} /></dd></div>
                    <div><dt>Öncelik</dt><dd data-level={activeReview.priority}><RollText text={activeReview.priority} /></dd></div>
                    <div><dt>Dil</dt><dd>{analyzed ? <LanguageFlag code={activeReview.language} /> : "—"}</dd></div>
                    <div><dt>Panele geldi</dt><dd><RollText wrap text={dateTime(activeReview.receivedAt)} /></dd></div>
                    <div><dt>Yanıt verildi</dt><dd><RollText wrap text={dateTime(activeReview.repliedAt)} /></dd></div>
                  </dl>
                  {analyzed && activeReview.riskReason && activeReview.riskLevel && activeReview.riskLevel !== "none" && activeReview.riskLevel !== "low" ? (
                    <p className={styles.risk}><ShieldAlert size={15} aria-hidden="true" />{activeReview.riskReason}</p>
                  ) : null}
                </section>

                <section className={cn(styles.card, styles.cReply)} aria-label="Yanıt">
                  <div className={styles.cardHead}>
                    <h3>Yanıt</h3>
                    <span><RollText text={replyLabel(activeReview)} /></span>
                  </div>
                  <ClipFade className={replyBody(activeReview) ? styles.replyText : styles.quiet} watch={activeReview.id}>
                    <SwapText text={replyBody(activeReview) || "Bu yoruma henüz yanıt verilmedi."} />
                  </ClipFade>
                  <div className={styles.cardActions}>
                    {activeReview.status === "answered" ? (
                      <ReplyActions review={activeReview} onAction={(message, tone) => notify(message, tone)} />
                    ) : activeReview.status !== "archived" ? (
                      <Button size="sm" asChild><Link href={aiHref([activeReview.id])}>{activeReview.draft ? "Taslağı aç" : "Yanıt taslağı hazırla"}</Link></Button>
                    ) : null}
                  </div>
                </section>

                <div className={styles.lower}>
                  <div className={styles.lowerStack}>
                    <AlertsCard review={activeReview} />
                    <StatusStrip review={activeReview} onAction={(message, tone) => notify(message, tone)} />
                  </div>
                </div>

            </div>
          ) : (
            <p className={styles.readerEmpty}>Okumak için listeden bir yorum seçin.</p>
          )}
        </article>
        </div>
      </div>

      <AnimatePresence>
        {hasSelection ? (
          <BulkActionBar key="bulk" selectedCount={selectedIds.length} aria-busy={Boolean(bulkBusy)} summary={bulkBusy ? `${bulkBusy.done}/${bulkBusy.total} işleniyor…` : undefined}>
            <Button asChild><Link href={aiHref(selectedIds)}>{OPEN_IN_AI}</Link></Button>
            <Button type="button" variant="outline" onClick={() => void runBulk("manual-review")} disabled={Boolean(bulkBusy)} aria-busy={bulkBusy?.action === "manual-review"}>{bulkBusy?.action === "manual-review" ? <LoaderCircle size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}İncelemeye al</Button>
            <Button type="button" variant="outline" onClick={() => void runBulk("archive")} disabled={Boolean(bulkBusy)} aria-busy={bulkBusy?.action === "archive"}>{bulkBusy?.action === "archive" ? <LoaderCircle size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}Arşivle</Button>
            <Button type="button" variant="ghost" size="icon" onClick={() => setSelectedIds([])} aria-label="Seçimi temizle" disabled={Boolean(bulkBusy)}><X size={16} /></Button>
          </BulkActionBar>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {notice ? (
          <motion.div key={notice.id} className={styles.toast} data-tone={notice.tone} role={notice.tone === "danger" ? "alert" : "status"} initial={reducedMotion ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: reducedMotion ? 0 : 8 }} transition={{ duration: 0.2, ease: EASE_OUT }}>
            {notice.tone === "danger" ? <CircleAlert size={18} aria-hidden="true" /> : <CircleCheck size={18} aria-hidden="true" />}
            <span>{notice.text}</span>
            {notice.undo ? <Button type="button" variant="outline" onClick={() => void notice.undo?.()}>Geri al</Button> : null}
            {notice.tone === "danger" ? <Button type="button" variant="ghost" size="icon" onClick={() => setNotice(null)} aria-label="Bildirimi kapat"><X size={16} /></Button> : null}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

const tabMatches = (key: StatusKey, status: DemoReviewStatus) => statusTabs.find((tab) => tab.key === key)?.match(status) ?? false;

export default ReviewsCenter;
