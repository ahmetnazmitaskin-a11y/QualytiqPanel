"use client";

import { BrainCircuit, Check, LoaderCircle, Pencil, Send, Workflow, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Textarea } from "@/components/ui/textarea";
import { ToggleChip, UnifiedSelect } from "@/components/ui/controls";
import { OUTCOME_LABELS, REASON_INFO, type Outcome } from "@/lib/reviews/policy";
import { Chip, Panel, Toolbar } from "../workspace-kit";
import { EmptyNote, LoadState, Spotlight, SpotlightRow, adminFetch, num, useAdmin, useAdminAction, useAdminQuery } from "./admin-kit";
import { rolesWith } from "@/lib/admin/permissions";
import adminStyles from "./admin.module.css";
import styles from "./reply-audit.module.css";

/*
 * /admin → Yanıt denetimi. Veri setindeki yorumlar 100'er 100'er test mağazasına gönderilir; motor normal ayarlarla karar verir ve
 * yanıt yazar. Yönetici her yorumda yayın kararını ve yanıtı Doğru / Yanlış olarak değerlendirir; yanlışta hata türlerini işaretler
 * ve not yazar. Kayıtlar (review_audits) iyileştirme çalışmasının girdisidir.
 */

type Item = {
  reviewId: number; sourceId: number; label: string; batch: number; rating: number; text: string; pipelineStatus: string; pipelineNote: string | null;
  outcome: Outcome | null; reasons: string[]; why: string[]; urgent: boolean; reply: string; published: boolean; publishAt: string | null; quality: number | null;
  audit: { verdict: "correct" | "incorrect"; issues: string[]; note: string; at: string } | null;
};
type Data = {
  org: { id: string; name: string } | null; dataset: { total: number; sent: number; lastBatch: number };
  stats: { sent: number; queued: number; auto: number; draft: number; blocked: number; correct: number; incorrect: number }; items: Item[]; page: number;
};

const ISSUES: { value: string; label: string; group: "decision" | "reply" }[] = [
  { value: "should_not_publish", label: "Yayınlanmamalıydı", group: "decision" },
  { value: "should_publish", label: "Gereksiz onaya düştü", group: "decision" },
  { value: "wrong_block", label: "Yanlış engellendi", group: "decision" },
  { value: "missed_topic", label: "Konuyu kaçırdı", group: "reply" },
  { value: "unnatural", label: "Doğal / insan gibi değil", group: "reply" },
  { value: "template", label: "Kalıp / tekrar", group: "reply" },
  { value: "wrong_tone", label: "Ton yanlış", group: "reply" },
  { value: "too_long", label: "Çok uzun", group: "reply" },
  { value: "grammar", label: "Yazım / dil hatası", group: "reply" },
  { value: "promise_or_fault", label: "Vaat / kusur kabulü", group: "reply" },
  { value: "invented", label: "Uydurma bilgi", group: "reply" },
  { value: "other", label: "Diğer", group: "reply" },
];
const ISSUE_LABEL = Object.fromEntries(ISSUES.map((item) => [item.value, item.label]));
const LABEL_TEXT: Record<string, string> = { Positive: "Olumlu", Neutral: "Nötr", Negative: "Olumsuz" };
const ACTIVE = ["queued", "requeued", "processing", "analysis", "generation", "quality", "humanize", "publishing"];

function outcomeChip(item: Item) {
  if (ACTIVE.includes(item.pipelineStatus) || !item.outcome) return <Chip tone="info"><LoaderCircle size={12} className={styles.spin} aria-hidden="true" />İşleniyor</Chip>;
  if (item.outcome === "AUTO") return <Chip tone="success" dot>{item.published ? "Otomatik kaydedildi" : "Otomatik kaydedilecek"}</Chip>;
  if (item.outcome === "DRAFT_ONLY") return <Chip tone="warning" dot>Onaya düştü</Chip>;
  if (item.outcome === "BLOCKED") return <Chip tone="danger" dot>Yanıt üretilmedi</Chip>;
  return <Chip tone="neutral" dot>{OUTCOME_LABELS[item.outcome]}</Chip>;
}

function AuditCard({ item, onSaved, canEvaluate }: { item: Item; onSaved: () => void; canEvaluate: boolean }) {
  const { run, busy } = useAdminAction();
  const [editing, setEditing] = useState(!item.audit && canEvaluate);
  const [verdict, setVerdict] = useState<"correct" | "incorrect" | null>(item.audit?.verdict ?? null);
  const [issues, setIssues] = useState<string[]>(item.audit?.issues ?? []);
  const [note, setNote] = useState(item.audit?.note ?? "");
  const processing = ACTIVE.includes(item.pipelineStatus) || !item.outcome;
  const save = async (value: "correct" | "incorrect") => {
    const ok = await run(() => adminFetch("reply-audit/evaluate", { method: "POST", body: { reviewId: item.reviewId, verdict: value, issues: value === "correct" ? [] : issues, note } }), value === "correct" ? "Doğru olarak kaydedildi." : "Yanlış olarak kaydedildi.");
    if (ok) { setEditing(false); onSaved(); }
  };
  const toggle = (value: string) => setIssues((current) => (current.includes(value) ? current.filter((entry) => entry !== value) : [...current, value]));
  return (
    <article className={styles.card} aria-label={`Yorum #${item.sourceId}`}>
      <header className={styles.cardHead}>
        <span className={styles.meta}>#{item.sourceId} · parti {item.batch} · {item.rating}★ · veri seti: {item.label.startsWith("stars:") ? `${item.label.slice(6)}★ (orijinal puan)` : LABEL_TEXT[item.label] ?? item.label}</span>
        {outcomeChip(item)}
      </header>
      <p className={styles.review}>{item.text}</p>
      {!processing ? (
        <>
          {item.reasons.length ? (
            <ul className={styles.reasons} aria-label="Karar gerekçeleri">
              {item.reasons.map((code) => <li key={code}><code>{code.startsWith("R_") ? "Risk" : code.split("_")[0]}</code>{REASON_INFO[code]?.label ?? code}</li>)}
            </ul>
          ) : null}
          {item.why.length ? (
            <ul className={styles.why} aria-label="Yanıt motorunun gerekçeleri">
              {item.why.map((reason) => <li key={reason}>{reason}</li>)}
            </ul>
          ) : null}
          <div className={styles.reply}>
            <span className={styles.replyLabel}>{item.outcome === "AUTO" ? "Kaydedilen yanıt" : item.outcome === "DRAFT_ONLY" ? "Onaya düşen taslak" : "Yanıt"}{item.quality !== null ? ` · kalite %${item.quality}` : ""}</span>
            {item.reply ? <p>{item.reply}</p> : <p className={styles.muted}>Yanıt üretilmedi.</p>}
          </div>
          {!canEvaluate && !item.audit ? <p className={styles.muted}>Henüz değerlendirilmedi. Değerlendirmeyi {rolesWith("ai.write")} rolü yapabilir.</p> : item.audit && !editing ? (
            <div className={styles.saved}>
              <Chip tone={item.audit.verdict === "correct" ? "success" : "danger"} dot>{item.audit.verdict === "correct" ? "Doğru" : "Yanlış"}</Chip>
              {item.audit.issues.map((issue) => <span key={issue} className={styles.issue}>{ISSUE_LABEL[issue] ?? issue}</span>)}
              {item.audit.note ? <span className={styles.note}>“{item.audit.note}”</span> : null}
              {canEvaluate ? <Button variant="ghost" onClick={() => setEditing(true)}><Pencil size={15} aria-hidden="true" />Düzenle</Button> : null}
            </div>
          ) : (
            <div className={styles.evaluate}>
              <div className={styles.verdicts}>
                <Button variant="outline" disabled={busy} onClick={() => { setVerdict("correct"); void save("correct"); }}><Check size={16} aria-hidden="true" />Doğru</Button>
                <Button variant={verdict === "incorrect" ? "destructive" : "outline"} disabled={busy} onClick={() => setVerdict("incorrect")}><X size={16} aria-hidden="true" />Yanlış</Button>
              </div>
              {verdict === "incorrect" ? (
                <div className={styles.issues}>
                  <span className={styles.groupLabel}>Yayın kararı</span>
                  <div className={styles.chips}>{ISSUES.filter((entry) => entry.group === "decision").map((entry) => <ToggleChip key={entry.value} showCheck active={issues.includes(entry.value)} onClick={() => toggle(entry.value)}>{entry.label}</ToggleChip>)}</div>
                  <span className={styles.groupLabel}>Yanıt</span>
                  <div className={styles.chips}>{ISSUES.filter((entry) => entry.group === "reply").map((entry) => <ToggleChip key={entry.value} showCheck active={issues.includes(entry.value)} onClick={() => toggle(entry.value)}>{entry.label}</ToggleChip>)}</div>
                  <label className={styles.groupLabel} htmlFor={`note-${item.reviewId}`}>Not (neyin yanlış olduğu, nasıl olmalıydı)</label>
                  <Textarea id={`note-${item.reviewId}`} rows={2} maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Ör. Ürün kokusuna değinmeliydi; “kusura bakmayın” gereksiz." />
                  <div className={styles.verdicts}><Button disabled={busy || (!issues.length && note.trim().length < 3)} onClick={() => void save("incorrect")}>Kaydet</Button></div>
                </div>
              ) : null}
            </div>
          )}
        </>
      ) : <p className={styles.muted}>{item.pipelineNote ?? "Motor bu yorumu işliyor…"}</p>}
    </article>
  );
}

export default function ReplyAuditSection() {
  const { can } = useAdmin();
  const { run, busy } = useAdminAction();
  const [filter, setFilter] = useState<"pending" | "all" | "correct" | "incorrect">("pending");
  const [outcome, setOutcome] = useState("all");
  const [batch, setBatch] = useState("all");
  const [page, setPage] = useState(1);
  const [source, setSource] = useState("TRSAv1");
  const query = useAdminQuery<Data>(`reply-audit?source=${source}&filter=${filter}&outcome=${outcome === "all" ? "" : outcome}&batch=${batch === "all" ? "" : batch}&page=${page}`);
  const data = query.data;
  const queued = data?.stats.queued ?? 0;
  const { reload } = query;
  // Kuyruk çalışırken liste 4 sn'de bir yenilenir (sunucu her okumada kuyruğu da ilerletir).
  useEffect(() => {
    if (!queued) return;
    const timer = window.setInterval(reload, 4000);
    return () => window.clearInterval(timer);
  }, [queued, reload]);

  const sending = useRef(false);
  const send = async () => {
    if (sending.current) return;
    sending.current = true;
    const result = await run(() => adminFetch<{ batch: number; count: number }>("reply-audit/batch", { method: "POST", body: { size: 20, source } }), (value) => `Parti ${value.batch}: ${value.count} yorum kuyruğa gönderildi.`);
    sending.current = false;
    if (result) { setFilter("all"); setBatch(String(result.batch)); setPage(1); reload(); }
  };
  const remaining = (data?.dataset.total ?? 0) - (data?.dataset.sent ?? 0);
  const audited = (data?.stats.correct ?? 0) + (data?.stats.incorrect ?? 0);
  const writable = can("orgs.write");

  return (
    <div className={styles.page}>
      <PageHeader title="Yanıt denetimi" description={`Veri setindeki yorumlar 20'şerlik partiler hâlinde ${data?.org?.name ? `${data.org.name} işletmesine` : "test mağazasına"} gönderilir; motor normal ayarlarla karar verir ve yanıt yazar. Her yorumu Doğru / Yanlış olarak değerlendirin.`}
        actions={<>{!writable ? <span className={adminStyles.muted} role="note">Göndermek için {rolesWith("orgs.write")} rolü gerekir.</span> : null}<Button onClick={() => void send()} disabled={busy || !writable || remaining <= 0}>{busy ? <LoaderCircle size={16} className={styles.spin} aria-hidden="true" /> : <Send size={16} aria-hidden="true" />}Sonraki 20 yorumu gönder</Button></>} />
      {data ? (
        <SpotlightRow columns={2}>
          <Spotlight index={0} tone="violet" eyebrow={`Yanıt denetimi · ${data.org?.name ?? "test mağazası"}`} watermark={<BrainCircuit />}
            ring={audited ? { value: (data.stats.correct / audited) * 100, label: "doğru karar", sub: `${num(data.stats.correct)}/${num(audited)} değerlendirme` } : undefined}
            title={audited ? undefined : "Henüz değerlendirme yok"}>
            <p>{audited ? `Veri setindeki yorumlar motordan geçti; her karar Doğru/Yanlış olarak işaretlendi. ${num(data.stats.incorrect)} yanlış, ${num(Math.max(0, data.stats.sent - audited))} yorum değerlendirme bekliyor. Gerçek müşteri yorumu değildir.` : "Yorum gönderip kararları Doğru/Yanlış işaretleyin; doğruluk burada halka olarak görünür."}</p>
          </Spotlight>
          <Spotlight index={1} tone="midnight" eyebrow="Motor kararları" watermark={<Workflow />}
            metric={{ value: data.stats.sent, caption: `gönderilen yorum · ${num(remaining)} kaldı · son parti ${data.dataset.lastBatch}` }}
            items={[
              { key: "auto", label: "Otomatik yayın", value: num(data.stats.auto) },
              { key: "draft", label: "Onaya düşen", value: num(data.stats.draft) },
              { key: "blocked", label: "Engellenen", value: num(data.stats.blocked), alert: data.stats.blocked > 0 },
              { key: "queued", label: "Kuyrukta", value: num(queued), alert: queued > 0 },
            ]} />
        </SpotlightRow>
      ) : null}
      <Panel title="Yorumlar" description="Değerlendirilmemiş görünüm yalnız işlenmesi bitmiş yorumları gösterir. Değerlendirmeyi daha sonra Düzenle ile değiştirebilirsiniz.">
        <Toolbar className={styles.toolbar}>
          <UnifiedSelect value={source} onValueChange={(value) => { setSource(value); setBatch("all"); setPage(1); }} ariaLabel="Veri seti" options={[{ value: "TRSAv1", label: "TRSAv1 · kozmetik" }, { value: "tum_veri", label: "tum_veri · e-ticaret" }]} />
          <SegmentedControl value={filter} onValueChange={(value) => { setFilter(value); setPage(1); }} ariaLabel="Değerlendirme filtresi"
            options={[{ value: "pending", label: "Değerlendirilmemiş" }, { value: "all", label: "Tümü" }, { value: "correct", label: "Doğru" }, { value: "incorrect", label: "Yanlış" }]} />
          <UnifiedSelect value={outcome} onValueChange={(value) => { setOutcome(value); setPage(1); }} ariaLabel="Karar" options={[{ value: "all", label: "Bütün kararlar" }, { value: "AUTO", label: "Otomatik yayın" }, { value: "DRAFT_ONLY", label: "Onaya düşen" }, { value: "BLOCKED", label: "Engellenen" }, { value: "NO_ACTION", label: "İşlem yok" }]} />
          <UnifiedSelect value={batch} onValueChange={(value) => { setBatch(value); setPage(1); }} ariaLabel="Parti" options={[{ value: "all", label: "Bütün partiler" }, ...Array.from({ length: data?.dataset.lastBatch ?? 0 }, (_, index) => ({ value: String(index + 1), label: `Parti ${index + 1}` })).reverse()]} />
        </Toolbar>
        <LoadState loading={query.loading && !data} error={query.error} onRetry={reload} empty={!data}>
          {data?.items.length ? (
            <div className={styles.list}>{data.items.map((item) => <AuditCard key={`${item.reviewId}-${item.audit?.at ?? ""}-${item.outcome ?? "p"}`} item={item} onSaved={reload} canEvaluate={can("ai.write")} />)}</div>
          ) : <EmptyNote>{data?.stats.sent ? "Bu filtrede yorum yok." : "Henüz yorum gönderilmedi. “Sonraki 20 yorumu gönder” ile başlayın."}</EmptyNote>}
          {data && (data.items.length === 50 || page > 1) ? (
            <footer className={adminStyles.pager}>
              <span>{(page - 1) * 50 + 1}–{(page - 1) * 50 + data.items.length}</span>
              <span className={adminStyles.pagerButtons}>
                <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Önceki</Button>
                <span aria-live="polite">Sayfa {page}</span>
                <Button variant="outline" disabled={data.items.length < 50} onClick={() => setPage(page + 1)}>Sonraki</Button>
              </span>
            </footer>
          ) : null}
        </LoadState>
      </Panel>
    </div>
  );
}
