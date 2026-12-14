"use client";

import { platformByName } from "@/lib/platforms";
import { useCan } from "@/lib/team-store";
import { PERMISSION } from "@/lib/team-permissions";
import {
  ArrowRightIcon as AnimatedArrowRightIcon,
  BookOpenTextIcon as AnimatedBookOpenTextIcon,
  CheckIcon as AnimatedCheckIcon,
  CopyIcon as AnimatedCopyIcon,
  SaveIcon as AnimatedSaveIcon,
  SendIcon as AnimatedSendIcon,
  SkipForwardIcon as AnimatedSkipForwardIcon,
} from "@animateicons/react/lucide";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { useSubscription } from "@/lib/customer/client";
import { publishReview, rejectReviewDraft, requestDraft, saveDraft, useLiveData } from "@/lib/live-data";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ChevronDown, CircleCheckBig, History, LoaderCircle, MessageSquareWarning, ThumbsDown, TriangleAlert, Info, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { BrandLogo, brandForName } from "@/components/ui/brand-logo";
import { InteractiveAnimatedIcon } from "@/components/ui/interactive-animated-icon";
import { LanguageFlag } from "@/components/ui/language-flag";
import { PersonaAvatar } from "@/components/ui/persona-avatar";
import { Rating } from "@/components/ui/rating";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Textarea } from "@/components/ui/textarea";
import { demoReviews, replyableStatuses, type DemoReview } from "@/lib/demo/workspace-demo";
import { cn } from "@/lib/utils";
import { Chip, EASE_OUT, EmptyState, Panel, Reveal, Ring, type ChipTone } from "../workspace-kit";
import { AI_THRESHOLDS, AiHeader, thresholdTone } from "./ai-shared";
import { PipelineChip, PipelineTrack, isPipelineActive } from "../review-pipeline";
import styles from "./ai-center.module.css";


const priorityTone: Record<DemoReview["priority"], ChipTone> = { Kritik: "danger", Yüksek: "warning", Normal: "neutral" };
const historyLabels: Record<string, { label: string; tone: ChipTone }> = {
  ai: { label: "AI taslağı", tone: "brand" }, edit: { label: "Düzenleme", tone: "neutral" }, rejected: { label: "Reddedildi", tone: "danger" }, published: { label: "Kaydedildi", tone: "success" },
};
const timeLabel = (iso: string) => new Date(iso).toLocaleString("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Yayın sonucu: platformda, platform onayında veya elle yayınlanacak (lib/integrations). */
const PUBLISH_RESULT: Record<string, string> = { sent: "Yanıt platformda yayımlandı.", moderation: "Yanıt platforma gönderildi; platform onayından sonra görünür.", manual: "Yanıt kaydedildi. Bu platform yanıt API'si sunmuyor: Yorumlar'dan kopyalayıp platformda yayınlayın.", failed: "Yanıt kaydedildi ancak platforma gönderilemedi; Yorumlar'dan tekrar deneyin." };
/** Sunucu kuyruğunda sırasını bekleyen yorum: taslak yazılmıyor, ekran kilitlenmez. */
const WAITING = ["queued", "requeued"];

type Feedback = { kind: "success" | "error" | "quota"; text: string };

/* Dar görünüm (DESIGN/PLAN §4, 1180 px altı): kuyruk ve ayrıntılar açılır özettir. */
const NARROW_QUERY = "(max-width: 1180px)";
const subscribeNarrow = (onChange: () => void) => {
  const media = window.matchMedia(NARROW_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
};
const useNarrow = () => useSyncExternalStore(subscribeNarrow, () => window.matchMedia(NARROW_QUERY).matches, () => false);

/** `?reviews=1,2,3` (Yorumlar toplu seçimi) listesini sayıya çevirir; geçersiz değerler atılır. */
const parseIds = (value: string | null) => (value ?? "").split(",").map((part) => Number.parseInt(part.trim(), 10)).filter((id, index, list) => Number.isFinite(id) && id > 0 && list.indexOf(id) === index);


export function AiReplies({ initialReviewId }: { initialReviewId?: number }) {
  const reducedMotion = useReducedMotion();
  const live = useLiveData();
  const searchParams = useSearchParams();
  const narrow = useNarrow();
  const reviewsParam = searchParams?.get("reviews") ?? "";
  const singleParam = Number.parseInt(searchParams?.get("review") ?? "", 10);
  const focusId = initialReviewId ?? (Number.isFinite(singleParam) && singleParam > 0 ? singleParam : undefined);
  const selectedIds = useMemo(() => parseIds(reviewsParam), [reviewsParam]);
  const selection = selectedIds.length > 0;

  // Oturum kuyruğu: toplu seçimle gelindiyse yalnız seçilen yorumlar (seçim sırasıyla); aksi halde açık yorumlar eskiden
  // yeniye (sunucudaki işleyiciyle aynı sıra), tekil `?review=` en başta. Yeni gelen yorumlar sona eklenir.
  const buildIds = () => {
    if (selection) return selectedIds.filter((id) => demoReviews.some((review) => review.id === id));
    const list = demoReviews.filter((review) => replyableStatuses.includes(review.status) || review.status === "manual-review" || isPipelineActive(review.pipelineStatus))
      .toSorted((left, right) => (left.reviewAt ?? "").localeCompare(right.reviewAt ?? "") || left.id - right.id).map((review) => review.id);
    return focusId && demoReviews.some((review) => review.id === focusId) ? [focusId, ...list.filter((id) => id !== focusId)] : list;
  };
  const [sessionIds, setSessionIds] = useState<number[]>(buildIds);
  const [seenVersion, setSeenVersion] = useState(live.version);
  const [seenSelection, setSeenSelection] = useState(reviewsParam);
  if (seenSelection !== reviewsParam) {
    // Yeni bir toplu seçimle gelindi: kuyruk baştan kurulur.
    setSeenSelection(reviewsParam);
    setSessionIds(buildIds());
  } else if (seenVersion !== live.version) {
    setSeenVersion(live.version);
    const fresh = buildIds().filter((id) => !sessionIds.includes(id));
    if (fresh.length) setSessionIds((current) => [...current, ...fresh]);
  }
  const queue = useMemo(() => sessionIds.map((id) => demoReviews.find((review) => review.id === id)).filter((review): review is DemoReview => Boolean(review)), [sessionIds, live.version]); // eslint-disable-line react-hooks/exhaustive-deps

  const [activeId, setActiveId] = useState(queue[0]?.id ?? 0);
  const [skipped, setSkipped] = useState<number[]>([]);
  // Kullanıcının düzenlemeleri; düzenlenmemiş taslak her zaman sunucudaki son taslaktır.
  const [edits, setEdits] = useState<Record<number, string>>({});
  const [mode, setMode] = useState<"ai" | "manual">("ai");
  const [copied, setCopied] = useState<"ok" | "failed" | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const subscription = useSubscription();
  const credits = Math.max(0, subscription.aiQuota - subscription.aiUsed);
  // Geri bildirim üç ayrı türdür: başarı (role=status), genel hata ve kota hatası (role=alert; yalnız kotada "Paketleri gör").
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  // Reddet (Envanter §9.1): isteğe bağlı geri bildirim; geri bildirimle yeniden üretim veya yalnız ret.
  const [rejecting, setRejecting] = useState(false);
  const [rejectNote, setRejectNote] = useState("");
  const [rejectBusy, setRejectBusy] = useState<"reject" | "regenerate" | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const editorRef = useRef<HTMLElement>(null);
  const focusEditor = useRef(false);
  // Kayıt sonrası sonraki yoruma geçilirken başarı satırı korunur (yorum değişiminde geri bildirim normalde sıfırlanır).
  const keepFeedback = useRef(false);

  const active = queue.find((review) => review.id === activeId) ?? queue[0];
  const answered = (review: DemoReview) => review.status === "answered";
  const completedReviews = queue.filter(answered);
  const completed = completedReviews.map((review) => review.id);
  const autoCount = completedReviews.filter((review) => review.replySource === "ai" && review.pipelineStatus === "done" && review.pipelineNote === "Otomatik yayımlandı").length;
  const manualCount = completedReviews.filter((review) => review.replySource === "manual").length;
  const approvedCount = completedReviews.length - autoCount - manualCount;
  const draft = active ? edits[active.id] ?? (mode === "manual" ? "" : active.draft ?? "") : "";
  const doneCount = completed.length + skipped.filter((id) => !completed.includes(id)).length;
  const remaining = Math.max(0, queue.length - doneCount);
  const finished = queue.length > 0 && doneCount >= queue.length;
  const pipelineRunning = isPipelineActive(active?.pipelineStatus);
  // Sırada bekleyen yorum (queued) gezinmeyi ve mod seçimini kilitlemez; yalnız AI taslağı yazılırken taslak alanı salt okunurdur.
  const pipelineWriting = pipelineRunning && !WAITING.includes(active?.pipelineStatus ?? "");
  // Karar politikası: engellenen yorumda AI taslağı yoktur, yanıt yalnız insan tarafından yazılır (risk onayıyla).
  const blocked = active?.decisionOutcome === "BLOCKED";
  const unfilled = /\[işletme dolduracak\]/i.test(draft);
  const legalText = String(((live.settings as { fixedTexts?: { legal?: string } }).fixedTexts?.legal) ?? "").trim();
  // Gezinme kilidi (Atla, kuyruk seçimi, AI/Manuel) yalnız bu ekrandaki istek sürerken.
  const navLocked = publishing || requesting;
  // Taslak üzerindeki eylemler sunucu hattı çalışırken de kapalıdır (aynı yoruma çakışan yazım olmasın).
  const busy = navLocked || pipelineRunning || saving || rejectBusy !== null;
  const draftReadOnly = mode === "ai" && pipelineWriting;
  const hasConfidence = Boolean(active?.draft) && (active?.confidence ?? 0) > 0;

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => { setCopied(null); setSaved(false); if (keepFeedback.current) keepFeedback.current = false; else setFeedback(null); setRejecting(false); setRejectNote(""); setHistoryOpen(false); setMode(active?.decisionOutcome === "BLOCKED" ? "manual" : "ai"); });
    return () => window.cancelAnimationFrame(frame);
  }, [active?.id]); // eslint-disable-line react-hooks/exhaustive-deps -- mod yalnız yorum değişince sıfırlanır

  // Dar görünümde kuyruktan seçim editörün altında kalır: editöre kaydırılır ve odak editöre taşınır.
  useEffect(() => {
    if (!focusEditor.current) return;
    focusEditor.current = false;
    const editor = editorRef.current;
    if (!editor) return;
    editor.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
    editor.focus({ preventScroll: true });
  }, [active?.id, reducedMotion]);

  // Rol izni sunucuda denetlenir; düğme de izinsiz rolde kapanır (lib/team-permissions.ts).
  const canPublish = useCan(PERMISSION.publish);
  // Masaüstünde ekran tek sayfadır: düzen görünüm yüksekliğini doldurur, editör ve kuyruk kendi içinde kayar.
  const layoutRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const fit = () => {
      const layout = layoutRef.current;
      if (!layout) return;
      if (window.innerWidth <= 1180) { layout.style.height = ""; return; }
      const top = layout.getBoundingClientRect().top + window.scrollY;
      const main = layout.closest("main");
      const padBottom = main ? parseFloat(getComputedStyle(main).paddingBottom) || 0 : 0;
      layout.style.height = `${Math.max(420, window.innerHeight - top - padBottom)}px`;
      const overflow = document.documentElement.scrollHeight - window.innerHeight;
      if (overflow > 0) layout.style.height = `${Math.max(420, layout.offsetHeight - overflow)}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [finished, active]);
  const selectedRow = useRef<HTMLButtonElement>(null);
  const revealSelection = () => {
    const row = selectedRow.current;
    const list = row?.closest("ul");
    if (!row || !list || !list.clientHeight) return;
    const top = row.getBoundingClientRect().top - list.getBoundingClientRect().top;
    if (top < 0 || top + row.offsetHeight > list.clientHeight) list.scrollTop += top;
  };
  useEffect(() => {
    revealSelection();
  }, [active?.id, narrow, finished]);

  if (!active) {
    return (
      <div className={styles.page}>
        <AiHeader section="replies" actions={<Button variant="outline" asChild><Link href="/dashboard/settings?tab=ai">Yayın ve onay ayarları</Link></Button>} />
        <EmptyState icon={<CircleCheckBig size={20} aria-hidden="true" />} title="Yanıt bekleyen yorum yok" description={demoReviews.length ? "Bütün yorumlar yanıtlandı veya arşivlendi. Yeni yorum geldiğinde kuyruğa girer ve AI taslağı burada adım adım hazırlanır." : "Platformlarınızı bağladığınızda yeni yorumlar burada sıraya girer ve AI taslakları hazırlanır."} action={<Button asChild><Link href={demoReviews.length ? "/dashboard/reviews/answered" : "/dashboard/integration"}>{demoReviews.length ? "Yanıtlananları gör" : "Entegrasyonları aç"}</Link></Button>} />
      </div>
    );
  }

  const nextOpenId = (excluding: number[]) => queue.find((review) => !excluding.includes(review.id) && !answered(review))?.id;
  const choose = (id: number) => {
    if (navLocked) return;
    if (narrow) focusEditor.current = true;
    setActiveId(id);
  };
  const quotaText = () => `AI yanıt hakkınız doldu (${subscription.aiUsed}/${subscription.aiQuota}).`;
  const failure = (error: unknown, fallback: string): Feedback => ({ kind: "error", text: error instanceof Error && error.message ? error.message : fallback });
  const clearEdit = (id: number) => setEdits((current) => { const next = { ...current }; delete next[id]; return next; });

  // Taslak isteği yorumu sunucudaki kuyruğa alır; adımlar ve sonuç bu ekranda canlı görünür. Her üretim AI hakkından düşer.
  const regenerate = async () => {
    if (credits <= 0) { setFeedback({ kind: "quota", text: quotaText() }); return; }
    setRequesting(true);
    setFeedback(null);
    try {
      await requestDraft(active.id);
      clearEdit(active.id);
    } catch (error) {
      setFeedback(failure(error, "Taslak isteği gönderilemedi."));
    } finally {
      setRequesting(false);
    }
  };

  const skip = () => {
    const nextSkipped = [...skipped.filter((id) => id !== active.id), active.id];
    setSkipped(nextSkipped);
    const next = nextOpenId([...completed, ...nextSkipped]);
    if (next) { if (narrow) focusEditor.current = true; setActiveId(next); }
  };

  // Onaylanan yanıt kaydedilir ve bağlı platforma gönderilir; sonuç (platformda / onayda / elle / hata) açıkça yazılır.
  const publish = async () => {
    if (!draft.trim()) return;
    setPublishing(true);
    setFeedback(null);
    try {
      const result = await publishReview(active.id, draft.trim(), mode === "manual" ? "manual" : undefined);
      clearEdit(active.id);
      setFeedback({ kind: result.publishState === "failed" ? "error" : "success", text: result.publishState ? PUBLISH_RESULT[result.publishState] : "Yanıt kaydedildi." });
      const next = nextOpenId([...completed, active.id, ...skipped]);
      if (next && next !== active.id) { keepFeedback.current = true; setActiveId(next); }
    } catch (error) {
      setFeedback(failure(error, "Yanıt kaydedilemedi."));
    } finally {
      setPublishing(false);
    }
  };

  const copy = async () => {
    let ok = true;
    try { await navigator.clipboard.writeText(draft); } catch { ok = false; }
    setCopied(ok ? "ok" : "failed");
    window.setTimeout(() => setCopied(null), ok ? 1400 : 2400);
  };

  const save = async () => {
    setSaving(true);
    try {
      await saveDraft(active.id, draft);
      clearEdit(active.id);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 1600);
    } catch (error) {
      setFeedback(failure(error, "Taslak kaydedilemedi."));
    } finally {
      setSaving(false);
    }
  };

  const reject = async (regenerateAfter: boolean) => {
    if (regenerateAfter && credits <= 0) { setFeedback({ kind: "quota", text: quotaText() }); return; }
    setRejectBusy(regenerateAfter ? "regenerate" : "reject");
    setFeedback(null);
    try {
      await rejectReviewDraft(active.id, rejectNote.trim(), regenerateAfter);
      clearEdit(active.id);
      setRejecting(false);
      setRejectNote("");
    } catch (error) {
      setFeedback(failure(error, "Taslak reddedilemedi."));
    } finally {
      setRejectBusy(null);
    }
  };

  const revisitSkipped = () => { const first = skipped[0]; setSkipped([]); if (first) setActiveId(first); };
  const progress = Math.round((doneCount / Math.max(1, queue.length)) * 100);
  const spinner = <LoaderCircle size={16} className={styles.spin} aria-hidden="true" />;
  const completionParts = [
    approvedCount ? `${approvedCount} yanıt onayınızla` : "",
    manualCount ? `${manualCount} yanıt elle yazılarak` : "",
    autoCount ? `${autoCount} yanıt otomatik olarak` : "",
  ].filter(Boolean);

  const signals = (
    <div className={styles.signalTop}>
      {hasConfidence ? (
        <Ring key={active.id} value={active.confidence} size={84} tone={thresholdTone(active.confidence, AI_THRESHOLDS.publish)} label={`AI güveni yüzde ${active.confidence}, yayın eşiği yüzde ${AI_THRESHOLDS.publish}`}>
          <strong className={styles.ringNumber}>%{active.confidence}</strong>
        </Ring>
      ) : (
        <Ring key={`${active.id}-none`} value={0} size={84} tone="slate" label="AI güveni taslak üretilince hesaplanır">
          <strong className={styles.ringNumber} aria-hidden="true">—</strong>
        </Ring>
      )}
      <dl className={styles.signalList}>
        <div><dt>Güven</dt><dd>{hasConfidence ? `Yayın eşiği %${AI_THRESHOLDS.publish}` : "Taslak üretilince hesaplanır"}</dd></div>
        <div><dt>Duygu</dt><dd>{active.sentiment}</dd></div>
        <div><dt>Konu</dt><dd>{active.topic}</dd></div>
      </dl>
    </div>
  );

  const delivery = platformByName(active.platform)?.replies;
  const publishLabel = delivery === "manual" ? "Elle yayın için hazırla"
    : delivery === "moderated" ? "Platform onayına gönder" : "Onayla ve yayınla";

  const queueList = (
    <LayoutGroup id="ai-queue">
      <ul className={styles.queue}>
        {queue.map((review) => {
          const isActive = review.id === active.id;
          const isDone = completed.includes(review.id);
          const isSkipped = skipped.includes(review.id);
          return (
            <li key={review.id}>
              <button type="button" ref={isActive ? selectedRow : undefined} onClick={() => choose(review.id)} aria-pressed={isActive} disabled={navLocked && !isActive} className={cn(styles.queueItem, isDone && styles.queueDone)}>
                {isActive ? <motion.span layoutId="ai-queue-active" className={styles.queueActive} transition={reducedMotion ? { duration: 0 } : { duration: 0.28, ease: EASE_OUT }} /> : null}
                <PersonaAvatar name={review.name} seed={review.avatarSeed} className={styles.queueAvatar} initialsOnly />
                <span className={styles.queueCopy}><strong>{review.name}</strong><small>{review.platform} · {review.branch}</small></span>
                <span className={styles.queueStatus}>{isSkipped && !isDone ? <Chip tone="neutral">Atlandı</Chip> : <PipelineChip review={review} />}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </LayoutGroup>
  );

  return (
    <div className={styles.page}>
      <AiHeader section="replies" actions={<Button variant="outline" asChild><Link href="/dashboard/settings?tab=tone"><InteractiveAnimatedIcon icon={AnimatedBookOpenTextIcon} size={17} />Marka tonu</Link></Button>} />

      <Reveal index={0}>
        {/* Yanıt oturumu tek satırlık şerittir: editöre dikey alan kalır, sayılar ve çıkış her an görünür. */}
        <section className={styles.sessionBar} aria-labelledby="ai-session-title">
          <span className={styles.sessionLead}><strong id="ai-session-title">{finished ? "Kuyruk tamamlandı" : `${remaining} yorum kaldı`}</strong>{selection ? <small>Seçtiğiniz yorumlar</small> : null}</span>
          <span className={styles.sessionProgress} role="progressbar" aria-label="Kuyruk ilerlemesi" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-valuetext={`Kuyruğun yüzde ${progress} kadarı tamamlandı`}><i style={{ width: `${progress}%` }} /></span>
          <dl className={styles.sessionStats}>
            <div><dt>Yanıtlanan</dt><dd>{completed.length.toLocaleString("tr-TR")}</dd></div>
            <div><dt>Atlanan</dt><dd>{skipped.filter((id) => !completed.includes(id)).length.toLocaleString("tr-TR")}</dd></div>
            <div className={subscription.aiQuota && subscription.aiUsed / subscription.aiQuota >= 0.8 ? styles.sessionLow : undefined}><dt>Kalan AI hakkı</dt><dd>{credits.toLocaleString("tr-TR")}{subscription.aiQuota ? <small> / {subscription.aiQuota.toLocaleString("tr-TR")}</small> : null}</dd></div>
          </dl>
          <Button variant="outline" size="sm" asChild><Link href="/dashboard/reviews/pending">Kuyruktan çık</Link></Button>
        </section>
      </Reveal>

      <AnimatePresence mode="wait" initial={false}>
        {finished ? (
          <motion.section key="done" className={styles.complete} role="status" initial={reducedMotion ? false : { opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease: EASE_OUT }}>
            <motion.span className={styles.completeIcon} initial={reducedMotion ? false : { scale: 0.4, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={reducedMotion ? { duration: 0 } : { type: "spring", stiffness: 320, damping: 18, delay: 0.1 }}><CircleCheckBig size={30} aria-hidden="true" /></motion.span>
            <h2>Yanıt kuyruğu tamamlandı</h2>
            <p>{completionParts.length ? `${completionParts.join(", ")} yanıtlandı.` : "Bu oturumda yanıt kaydedilmedi."}{skipped.length ? ` ${skipped.length} yorum atlandı.` : ""}</p>
            <div className={styles.completeActions}>
              {skipped.length ? <Button variant="outline" onClick={revisitSkipped}>Atlananlara dön</Button> : null}
              <Button asChild><Link href="/dashboard/reviews">Yorumlara dön <AnimatedArrowRightIcon size={16} duration={0.6} aria-hidden="true" /></Link></Button>
            </div>
          </motion.section>
        ) : (
          <motion.div key="workspace" ref={layoutRef} className={styles.replyLayout} initial={false} exit={{ opacity: 0 }}>
            <Reveal index={1} className={styles.editorColumn}>
              <section ref={editorRef} tabIndex={-1} className={styles.editor} aria-labelledby="ai-reply-title">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div key={active.id} className={styles.editorInner} initial={reducedMotion ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }} transition={{ duration: reducedMotion ? 0 : 0.24, ease: EASE_OUT }}>
                    <header className={styles.editorHead}>
                      <PersonaAvatar name={active.name} seed={active.avatarSeed} className={styles.editorAvatar} initialsOnly />
                      <div>
                        <h2 id="ai-reply-title">{active.name} için yanıt</h2>
                        <p>{active.branch} · {active.age} önce</p>
                      </div>
                      <Chip tone={priorityTone[active.priority]} dot>{active.priority} öncelik</Chip>
                    </header>

                    <blockquote className={styles.source}>
                      <header><span>{brandForName(active.platform) ? <BrandLogo brand={brandForName(active.platform)!} size={14} /> : null}{active.platform}</span><Rating value={active.rating} size={14} /><LanguageFlag code={active.language} /></header>
                      <p>“{active.text}”</p>
                    </blockquote>

                    {active.pipelineStatus && active.pipelineStatus !== "idle" || active.decisionOutcome || active.status === "draft"
                      ? <PipelineTrack compact review={active} onAction={(message) => setFeedback({ kind: message.startsWith("Otomatik yayın iptal edildi") ? "success" : "error", text: message })} />
                      : <p className={styles.feedbackNote}><Info size={14} aria-hidden="true" />Bu yorum için henüz taslak istenmedi. “AI taslağı üret” ile başlatın veya kendiniz yazın.</p>}
                    <SegmentedControl value={mode} onValueChange={setMode} options={[{ value: "ai", label: "AI destekli" }, { value: "manual", label: "Manuel yanıt" }]} ariaLabel="Yanıt hazırlama yöntemi" disabled={navLocked} />


                    <div className={styles.draftField}>
                      <div className={styles.draftHead}>
                        <label htmlFor="ai-reply-draft" className={styles.draftLabel}>Yanıt taslağı<small>{draft.length} karakter</small></label>
                        {/* Taslağa ait araçlar taslağın yanında; alt satır yalnız karar eylemlerini taşır. */}
                        <div className={styles.draftTools}>
                          <Button variant="ghost" onClick={() => void copy()} disabled={!draft || busy} className={copied === "failed" ? styles.toolFailed : undefined}>
                            {copied === "failed" ? <TriangleAlert size={16} aria-hidden="true" /> : <InteractiveAnimatedIcon icon={copied === "ok" ? AnimatedCheckIcon : AnimatedCopyIcon} size={16} />}
                            {copied === "ok" ? "Kopyalandı" : copied === "failed" ? "Kopyalanamadı" : "Kopyala"}
                          </Button>
                          <Button variant="ghost" onClick={() => void save()} disabled={!draft || busy} aria-busy={saving || undefined}>
                            {saving ? spinner : <InteractiveAnimatedIcon icon={saved ? AnimatedCheckIcon : AnimatedSaveIcon} size={16} />}
                            {saving ? "Kaydediliyor…" : saved ? "Taslak kaydedildi" : "Taslağı kaydet"}
                          </Button>
                        </div>
                      </div>
                      <Textarea
                        id="ai-reply-draft"
                        rows={6}
                        value={draft}
                        readOnly={draftReadOnly}
                        onChange={(event) => setEdits((current) => ({ ...current, [active.id]: event.target.value }))}
                        placeholder={mode === "manual" ? "Müşteriye göndermek istediğiniz yanıtı yazın…" : pipelineRunning ? "AI taslağı kuyrukta hazırlanıyor…" : "Taslak yok. “AI taslağı üret” ile kuyruğa alın veya Manuel yanıt seçin."}
                        className={cn(styles.draftInput, draftReadOnly && styles.draftTyping)}
                      />
                    </div>

                    {active.userFeedback && !active.draft ? (
                      <p className={styles.feedbackNote}><MessageSquareWarning size={14} aria-hidden="true" />Geri bildiriminiz bir sonraki AI taslağında talimat olarak kullanılacak: “{active.userFeedback}”</p>
                    ) : null}

                    <AnimatePresence initial={false}>
                      {rejecting ? (
                        <motion.div key="reject" className={styles.rejectBox} initial={reducedMotion ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: reducedMotion ? 0 : 0.2, ease: EASE_OUT }}>
                          <label htmlFor="ai-reject-note"><strong>Taslağı reddet</strong><small>Neden uygun değil? Geri bildirim isteğe bağlıdır; yeniden üretimde AI’a talimat olarak verilir.</small></label>
                          <Textarea id="ai-reject-note" rows={2} value={rejectNote} maxLength={400} onChange={(event) => setRejectNote(event.target.value)} placeholder="Ör. Daha kısa olsun, şube adını kullanma, özür cümlesi ekle…" />
                          <div className={styles.rejectActions}>
                            <Button variant="ghost" onClick={() => { setRejecting(false); setRejectNote(""); }} disabled={rejectBusy !== null}>Vazgeç</Button>
                            <Button variant="outline" onClick={() => void reject(false)} disabled={rejectBusy !== null} aria-busy={rejectBusy === "reject" || undefined}>{rejectBusy === "reject" ? <>{spinner}Reddediliyor…</> : "Reddet (yanıtsız bırak)"}</Button>
                            <Button onClick={() => void reject(true)} disabled={rejectBusy !== null || credits <= 0} aria-busy={rejectBusy === "regenerate" || undefined}>{rejectBusy === "regenerate" ? spinner : <RotateCcw size={16} aria-hidden="true" />}{rejectBusy === "regenerate" ? "Gönderiliyor…" : "Reddet ve yeniden üret"}</Button>
                          </div>
                        </motion.div>
                      ) : null}
                    </AnimatePresence>

                    {active.draftHistory?.length ? (
                      <div className={styles.history}>
                        <button type="button" className={styles.historyToggle} onClick={() => setHistoryOpen((open) => !open)} aria-expanded={historyOpen} aria-controls="ai-draft-history">
                          <History size={15} aria-hidden="true" />Taslak geçmişi<span>{active.draftHistory.length}</span>
                        </button>
                        <AnimatePresence initial={false}>
                          {historyOpen ? (
                            <motion.ol id="ai-draft-history" className={styles.historyList} initial={reducedMotion ? false : { height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={reducedMotion ? { opacity: 0 } : { height: 0, opacity: 0 }} transition={{ duration: reducedMotion ? 0 : 0.22, ease: EASE_OUT }}>
                              {active.draftHistory.toReversed().map((entry, index) => (
                                <li key={`${entry.at}-${index}`}>
                                  <header>
                                    <Chip tone={historyLabels[entry.source]?.tone ?? "neutral"}>{historyLabels[entry.source]?.label ?? entry.source}</Chip>
                                    <small>{timeLabel(entry.at)}{entry.by ? ` · ${entry.by}` : ""}</small>
                                    {entry.text !== draft && entry.source !== "published" && !draftReadOnly && active.status !== "answered" ? <Button variant="ghost" onClick={() => setEdits((current) => ({ ...current, [active.id]: entry.text }))}>Editöre al</Button> : null}
                                  </header>
                                  {entry.note ? <em>{entry.note}</em> : null}
                                  <p>{entry.text}</p>
                                </li>
                              ))}
                            </motion.ol>
                          ) : null}
                        </AnimatePresence>
                      </div>
                    ) : null}

                    {feedback ? (
                      feedback.kind === "success"
                        ? <p className={cn(styles.feedbackLine, styles.feedbackSuccess)} role="status"><CircleCheckBig size={15} aria-hidden="true" />{feedback.text}</p>
                        : <p className={cn(styles.feedbackLine, styles.feedbackError)} role="alert"><TriangleAlert size={15} aria-hidden="true" />{feedback.text}{feedback.kind === "quota" ? <> <Link href="/dashboard/billing/plans">Paketleri gör</Link></> : null}</p>
                    ) : null}
                    {unfilled ? <p className={cn(styles.feedbackLine, styles.feedbackWarning)} role="status">“[işletme dolduracak]” alanını doldurun.</p> : null}

                    <div className={styles.actions}>
                      <Button variant="ghost" onClick={skip} disabled={navLocked}><InteractiveAnimatedIcon icon={AnimatedSkipForwardIcon} size={16} />Atla</Button>
                      {mode === "ai" && active.draft && active.status !== "answered" ? <Button variant="ghost" onClick={() => setRejecting((open) => !open)} disabled={busy} aria-expanded={rejecting}><ThumbsDown size={16} aria-hidden="true" />Reddet</Button> : null}
                      <span className={styles.actionsSpacer} />
                      {mode === "manual" && legalText && (active.decisionReasons ?? []).includes("B05_ACTIVE_LEGAL") ? <Button variant="outline" onClick={() => setEdits((current) => ({ ...current, [active.id]: legalText }))} disabled={busy}>Hukuki süreç sabit metnini kullan</Button> : null}
                      {mode === "ai" && !blocked ? <Button variant="outline" onClick={() => void regenerate()} disabled={busy || credits <= 0} aria-busy={requesting || undefined}>{requesting ? spinner : <RotateCcw size={16} aria-hidden="true" />}{draft ? "Yeniden üret" : "AI taslağı üret"}</Button> : null}
                      <Button onClick={() => void publish()} disabled={!canPublish || !draft.trim() || busy || unfilled} title={canPublish ? undefined : "Rolünüz yanıt yayınlamaya izin vermiyor"} className={styles.publish} aria-busy={publishing || undefined}>
                        {publishing ? spinner : <InteractiveAnimatedIcon icon={AnimatedSendIcon} size={16} />}
                        {publishing ? "Kaydediliyor…" : publishLabel}
                      </Button>
                    </div>
                  </motion.div>
                </AnimatePresence>
              </section>
            </Reveal>

            <aside className={styles.replyAside} aria-label="Sinyaller ve kuyruk">
              {narrow ? (
                <>
                  <details className={styles.disclosure}>
                    <summary><span>AI güveni</span><small>{hasConfidence ? `%${active.confidence}` : "Taslak bekleniyor"}</small><ChevronDown size={16} aria-hidden="true" className={styles.disclosureChevron} /></summary>
                    <div className={styles.disclosureBody}>{signals}</div>
                  </details>
                  <details className={styles.disclosure} onToggle={(event) => { if (event.currentTarget.open) revealSelection(); }}>
                    <summary><span>Kuyruk</span><small>{queue.length} yorum</small><ChevronDown size={16} aria-hidden="true" className={styles.disclosureChevron} /></summary>
                    <div className={styles.disclosureBody}>{queueList}</div>
                  </details>
                </>
              ) : (
                <>
                  <Reveal index={2}>
                    <Panel id="ai-signals" title="AI güveni">{signals}</Panel>
                  </Reveal>
                  <Reveal index={3}>
                    <Panel id="ai-queue" title={`Kuyruk · ${queue.indexOf(active) + 1} / ${queue.length}`}>{queueList}</Panel>
                  </Reveal>
                </>
              )}
            </aside>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
