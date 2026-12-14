"use client";

import { AnimatePresence, motion } from "motion/react";
import { CircleAlert, CircleCheckBig, Clock3, LoaderCircle, Siren, Timer } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cancelAutoReply, markPublished, retryPublish } from "@/lib/live-data";
import { OUTCOME_LABELS, REASON_INFO } from "@/lib/reviews/policy";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import type { DemoReview } from "@/lib/demo/workspace-demo";
import { cn } from "@/lib/utils";
import styles from "./review-pipeline.module.css";

/*
 * Yorumun güncel durumu tek bir sade cümledir ("Yanıt yazılıyor", "Karar veriliyor", "Onayınızı bekliyor").
 * Cümle sunucudaki kuyruktan anlık gelir; değişince yenisi yukarıdan kayarak gelir ve her durum en az 1 sn
 * ekranda kalır (hızlı geçen adımlar sırayla gösterilir). Durduğunda neden durduğu ve kullanıcının ne yapması
 * gerektiği düz Türkçe yazılır; iç kodlar, düğüm adları ve süreler gösterilmez.
 */

type Tone = "active" | "waiting" | "done" | "attention" | "muted";
type StatusLine = { text: string; tone: Tone };

const RUNNING: Record<string, string> = {
  processing: "Yorum okunuyor",
  analysis: "Yanıt yazılıyor",
  generation: "Yanıt yazılıyor",
  humanize: "Yanıt yazılıyor",
  quality: "Karar veriliyor",
  publishing: "Yayımlanıyor…",
};

const ACTIVE = ["queued", "requeued", "processing", "analysis", "generation", "quality", "humanize", "publishing"];
export const isPipelineActive = (status?: string) => Boolean(status && ACTIVE.includes(status));

/* Hesap düzeyindeki duraklamalar (abonelik, kota, bağlantı) yorumun "yanıt gerekmiyor" kararı değildir: yorum yanıt bekler,
   neden hesaptadır (2026-12-13 denetim İ-1). Bu kodlarla gelen NO_ACTION "Bekletiliyor · <neden>" olarak gösterilir. */
const PAUSE_CODES = ["T03_CONNECTION_LOST", "T04_QUOTA_EXHAUSTED", "T05_SUBSCRIPTION_INACTIVE"];
const pauseReason = (review: DemoReview) => (review.decisionReasons ?? []).find((code) => PAUSE_CODES.includes(code));

/** Yorumun tek cümlelik güncel durumu: önce çalışan hat, sonra karar, en son yorumun kendi durumu. */
export function reviewStatusLine(review: DemoReview): StatusLine {
  const pipeline = review.pipelineStatus ?? "idle";
  if (pipeline === "queued" || pipeline === "requeued") return { text: review.queuePosition && review.queuePosition > 1 ? `Sırada · ${review.queuePosition}.` : "Sırada", tone: "waiting" };
  if (RUNNING[pipeline]) return { text: RUNNING[pipeline], tone: "active" };
  if (pipeline === "scheduled") return { text: "Otomatik yayınlanacak", tone: "waiting" };
  if (pipeline === "failed") return { text: "Yanıt üretilemedi", tone: "attention" };
  // Platforma yayın durumu (lib/integrations): platformda, platform onayında, elle yayınlanacak veya gönderilemedi; test yorumunda yalnız "Yanıtlandı".
  if (review.status === "answered") {
    if (review.publishState === "moderation") return { text: "Yanıtlandı · platform onayında", tone: "waiting" };
    // Elle yayın bir hata değil, sıradaki adımdır: nötr bekleme tonu (risk rengi yalnız gerçek sorunlara).
    if (review.publishState === "manual") return { text: "Yanıt hazır · platformda elle yayınlayın", tone: "waiting" };
    if (review.publishState === "failed") return { text: "Yanıt platforma gönderilemedi", tone: "attention" };
    return { text: review.publishState === "sent" ? "Yanıtlandı · platformda" : "Yanıtlandı", tone: "done" };
  }
  if (review.status === "archived") return { text: "Arşivde", tone: "muted" };
  if (review.decisionOutcome === "BLOCKED" || pipeline === "blocked") return { text: "Yanıt yazılmadı", tone: "attention" };
  const paused = pauseReason(review);
  if (paused) return { text: `Bekletiliyor · ${REASON_INFO[paused]?.label.toLocaleLowerCase("tr-TR") ?? "hesap"}`, tone: "waiting" };
  if (review.decisionOutcome === "NO_ACTION" || pipeline === "skipped") return { text: "Yanıt gerekmiyor", tone: "muted" };
  if (review.status === "manual-review" || pipeline === "manual") return { text: "İncelemeniz gerekiyor", tone: "attention" };
  if (review.status === "draft") return { text: "Onayınızı bekliyor", tone: "active" };
  return { text: "Yanıt bekliyor", tone: "waiting" };
}

/** Her durumu en az `minMs` gösterir; arada gelen durumlar sırayla oynatılır. */
function useHeldLine(line: StatusLine, minMs = 1000, subject?: number) {
  const [shown, setShown] = useState(line);
  const queue = useRef<StatusLine[]>([]);
  const since = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  const current = useRef(subject);
  // Başka bir yoruma geçilince bekletme sırası sıfırlanır: yeni yorumun durumu hemen gösterilir (eski yorumunki beklemez).
  useEffect(() => {
    if (current.current === subject) return;
    current.current = subject;
    window.clearTimeout(timer.current);
    timer.current = undefined;
    queue.current = [];
    since.current = Date.now();
    setShown(line);
  }, [subject, line]);
  useEffect(() => {
    if (!since.current) since.current = Date.now();
    const last = queue.current.at(-1) ?? shown;
    if (line.text === last.text) return;
    queue.current.push(line);
    const pump = () => {
      const wait = minMs - (Date.now() - since.current);
      if (wait > 0) { timer.current = window.setTimeout(pump, wait); return; }
      const next = queue.current.shift();
      timer.current = undefined;
      if (!next) return;
      since.current = Date.now();
      setShown(next);
      if (queue.current.length) timer.current = window.setTimeout(pump, minMs);
    };
    if (timer.current === undefined) timer.current = window.setTimeout(pump, 0);
  }, [line, minMs, shown]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return shown;
}

/**
 * Değişen yazı: yeni durum yukarıdan kayarak gelir, eskisi aşağı çıkar (reduced-motion'da anlık).
 * Ekran okuyucu duyurusu yalnız ayrıntıdaki durum kartında yapılır (live); listedeki çiplerin her biri duyurmaz.
 */
function Ticker({ line, className, live = false }: { line: StatusLine; className?: string; live?: boolean }) {
  const reducedMotion = useReducedMotion();
  return (
    <span className={cn(styles.ticker, className)} aria-live={live ? "polite" : undefined}>
      <AnimatePresence initial={false}>
        <motion.span
          key={line.text}
          className={styles.tickerText}
          initial={reducedMotion ? { opacity: 0 } : { y: "-110%", opacity: 0 }}
          animate={{ y: "0%", opacity: 1 }}
          exit={reducedMotion ? { opacity: 0 } : { y: "110%", opacity: 0 }}
          transition={{ duration: reducedMotion ? 0 : 0.34, ease: [0.23, 1, 0.32, 1] }}
        >
          {line.text}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

export function StatusIcon({ tone, size }: { tone: Tone; size: number }) {
  if (tone === "active") return <LoaderCircle size={size} className={styles.spin} aria-hidden="true" />;
  if (tone === "done") return <CircleCheckBig size={size} aria-hidden="true" />;
  if (tone === "attention") return <CircleAlert size={size} aria-hidden="true" />;
  return <Clock3 size={size} aria-hidden="true" />;
}

/** Listede yorumun yanında tek durum çipi (değişen yazı). */
export function PipelineChip({ review }: { review: DemoReview; compact?: boolean }) {
  const line = useHeldLine(reviewStatusLine(review));
  return (
    <span className={cn(styles.chip, styles[`tone-${line.tone}`])}>
      <StatusIcon tone={line.tone} size={12} />
      <Ticker line={line} />
    </span>
  );
}

/* -------------------------------------------------------------- Neden */

/** Motor gerekçesini kullanıcı diline indirger: eşik ve iç ek bilgiler atılır. */
const plain = (reason: string) => reason
  .replace(/\s*\(eşik[^)]*\)/giu, "")
  .replace(/:\s*\d+\s*\/\s*10\b/gu, "")
  .replace(/\s+—\s+işletmeye uyarı gider/gu, "")
  .replace(/^Karar Denetçisi itiraz etti:\s*/u, "")
  .trim();

export function explanation(review: DemoReview) {
  const outcome = review.decisionOutcome;
  const codes = (review.decisionReasons ?? []).filter((code) => outcome === "DRAFT_ONLY" || !/^A\d/.test(code));
  const engine = (review.pipelineLog ?? []).findLast((entry) => entry.step === "decision")?.reasons ?? [];
  // Motorun açıklama cümleleri varsa kısa kod etiketleri ("Suç isnadı") aynı şeyi tekrarlar; yalnız cümle yoksa etiketler gösterilir.
  const labels = codes.filter((code) => !/^E1[0-3]_/.test(code)).map((code) => REASON_INFO[code]?.label).filter((label): label is string => Boolean(label));
  const why = Array.from(new Set([
    ...engine.map(plain),
    ...(engine.length ? [] : labels),
    ...(review.pipelineStatus === "failed" && review.pipelineNote ? [review.pipelineNote] : []),
  ].filter(Boolean)));
  const todo = Array.from(new Set(codes.map((code) => REASON_INFO[code]?.action).filter((action): action is string => Boolean(action))));
  return { why, todo };
}

export function useCountdown(target: string | null | undefined) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!target) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [target]);
  return target ? Math.max(0, new Date(target).getTime() - now) : 0;
}

/**
 * Ayrıntıda tek durum kartı: değişen durum cümlesi, sıradaysa önündeki yorum sayısı, otomatik yayında geri sayım
 * ve iptal, durduysa nedenleri ve yapılacaklar. (Eski parçalı ilerleme çubuğu ve ayrı karar kartı yerine.)
 */
export function PipelineTrack({ review, onAction, compact = false }: { review: DemoReview; onAction?: (message: string, tone?: "success" | "danger") => void; compact?: boolean }) {
  const line = useHeldLine(reviewStatusLine(review), 1000, review.id);
  const remaining = useCountdown(review.pipelineStatus === "scheduled" ? review.publishAt : null);
  const [busy, setBusy] = useState(false);
  const { why, todo } = explanation(review);
  // Yanıtlanmış yorumda kararın gerekçesi gösterilmez (yanıt artık var; hesap durumu yorumun durumu değildir).
  const stopped = review.status !== "answered" && (line.tone === "attention" || line.text === "Onayınızı bekliyor" || line.text === "Yanıt gerekmiyor" || line.text.startsWith("Bekletiliyor"));
  const ahead = (review.pipelineStatus === "queued" || review.pipelineStatus === "requeued") && review.queuePosition && review.queuePosition > 1 ? review.queuePosition - 1 : 0;
  const cancel = async () => {
    setBusy(true);
    try { await cancelAutoReply(review.id); onAction?.("Otomatik yayın durduruldu; taslak onayınızı bekliyor.", "success"); } catch (error) { onAction?.(error instanceof Error ? error.message : "İptal edilemedi.", "danger"); } finally { setBusy(false); }
  };
  const publishTask = async (task: () => Promise<unknown>, success: string) => {
    setBusy(true);
    try { await task(); onAction?.(success, "success"); } catch (error) { onAction?.(error instanceof Error ? error.message : "İşlem tamamlanamadı.", "danger"); } finally { setBusy(false); }
  };
  const copyReply = () => { if (review.reply) void navigator.clipboard.writeText(review.reply).then(() => onAction?.("Yanıt kopyalandı; platformda yorumun altına yapıştırın.", "success")); };
  return (
    <section className={cn(styles.card, compact && styles.compact, styles[`tone-${line.tone}`])} aria-label="Yorumun durumu">
      <header className={styles.head}>
        <span className={styles.icon}><StatusIcon tone={line.tone} size={17} /></span>
        <Ticker line={line} className={styles.headText} live />
        {review.decisionUrgent ? <span className={styles.urgent}><Siren size={13} aria-hidden="true" />Acil</span> : null}
      </header>
      {ahead ? <p className={styles.note}>Önünde {ahead} yorum var; yorumlar geliş sırasına göre yanıtlanır.</p> : null}
      {review.pipelineStatus === "scheduled" && review.publishAt ? (
        <div className={styles.countdown}>
          <span><Timer size={14} aria-hidden="true" />{remaining > 0 ? `${Math.floor(remaining / 60_000)} dk ${String(Math.floor((remaining % 60_000) / 1000)).padStart(2, "0")} sn sonra yayınlanır` : "Yayımlanıyor…"}</span>
          <Button variant="outline" size="sm" onClick={() => void cancel()} disabled={busy || remaining <= 0}>Yayını durdur</Button>
        </div>
      ) : null}
      {review.status === "answered" && review.publishState === "moderation" ? <p className={styles.note}>{review.platform} yanıtı inceledikten sonra yayımlar (48 saate kadar sürebilir).</p> : null}
      {review.status === "answered" && (review.publishState === "manual" || review.publishState === "failed") ? (
        <div className={styles.block}>
          <small>{review.publishState === "manual" ? `${review.platform} yanıt yayınlamaya izin vermiyor` : "Neden?"}</small>
          <p className={styles.note}>{review.publishState === "manual" ? "Yanıtı kopyalayıp platformda yorumun altına yapıştırın, ardından yayınladığınızı işaretleyin." : review.publishError ?? "Platform yanıtı kabul etmedi."}</p>
          <div className={styles.actions}>
            {review.publishState === "failed" ? <Button variant="outline" size="sm" disabled={busy} onClick={() => void publishTask(() => retryPublish(review.id), "Yanıt yeniden gönderildi.")}>Tekrar dene</Button> : null}
            <Button variant="outline" size="sm" disabled={busy || !review.reply} onClick={copyReply}>Yanıtı kopyala</Button>
            {review.externalUrl ? <Button variant="outline" size="sm" asChild><a href={review.externalUrl} target="_blank" rel="noreferrer">Platformda aç</a></Button> : null}
            <Button size="sm" disabled={busy} onClick={() => void publishTask(() => markPublished(review.id), "Yanıt platformda yayımlandı olarak işaretlendi.")}>Yayınladım</Button>
          </div>
        </div>
      ) : null}
      {(stopped || review.decisionUrgent) && why.length ? (
        <div className={styles.block}>
          <small>Neden?</small>
          <ul>{why.map((reason) => <li key={reason}>{reason}</li>)}</ul>
        </div>
      ) : null}
      {(stopped || review.decisionUrgent) && todo.length ? (
        <div className={styles.block}>
          <small>Ne yapmalısınız?</small>
          <ul className={styles.todo}>{todo.map((action) => <li key={action}>{action}</li>)}</ul>
        </div>
      ) : null}
    </section>
  );
}

/* -------------------------------------------------------------- Uyum */

const OUTCOME_TONE: Record<string, string> = { AUTO: styles.outcomeAuto, DRAFT_ONLY: styles.outcomeDraft, BLOCKED: styles.outcomeBlocked, NO_ACTION: styles.outcomeNone };

/** Kararın kısa adı (eski yüzeyler için). */
export function DecisionChip({ review }: { review: DemoReview }) {
  if (!review.decisionOutcome) return null;
  const label = review.decisionOutcome === "AUTO" ? (review.pipelineStatus === "scheduled" ? "Otomatik · bekliyor" : "Otomatik") : OUTCOME_LABELS[review.decisionOutcome];
  return <span className={cn(styles.outcome, OUTCOME_TONE[review.decisionOutcome])}>{review.decisionUrgent ? <Siren size={12} aria-hidden="true" /> : null}{label}</span>;
}
