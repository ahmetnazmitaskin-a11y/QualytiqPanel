"use client";

import { Check, CircleAlert, LoaderCircle, Play, Star, X } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Textarea } from "@/components/ui/textarea";
import { UnifiedSelect } from "@/components/ui/controls";
import { Chip, DataTable, CellTitle, Panel, StatStrip } from "../workspace-kit";
import { Field, EmptyNote, LoadState, adminFetch, dateTime, kpiTone, num, useAdmin, useAdminAction, useAdminQuery } from "./admin-kit";
import { OUTCOME_TEXT, PipelineTree, STATIONS, type EngineOutcome, type LabNode, type LabResult } from "./ai-lab-tree";
import { rolesWith } from "@/lib/admin/permissions";
import styles from "./admin.module.css";

/*
 * /admin → AI test laboratuvarı. Müşteri kuyruğundaki yanıt motorunun aynısı (lib/reviews/engine) seçilen işletmenin ayarları ve
 * belleğiyle çalışır: Analist ∥ Yasal Denetçi → kod kuralları → Brif → Yazar → kod kilitleri (↻ onarım) → Kör Denetçi ∥ Karar Verici →
 * seçim → Son Kontrol (↻) → Karar Denetçisi. Düğüm durumları canlı akar; her düğümün model çağrıları, istemleri ve ham çıktıları görülür.
 * Hiçbir yanıt yayımlanmaz. Sonuç doğru/yanlış ve açıklamayla kaydedilir.
 */

type OrgOption = { id: string; name: string; plan: string; tags: string };
type Evaluation = { id: string; created_at: string; admin_email: string; review: { author: string; rating: number; text: string }; final_reply: string; verdict: string; note: string; model: string; cost_micros: number };

const OUTCOME_TONE: Record<EngineOutcome, "success" | "warning" | "danger" | "neutral"> = { AUTO: "success", DRAFT_ONLY: "warning", HOLD_AND_ALERT: "danger", REMOVAL_REQUEST: "neutral", BLOCKED: "danger" };
const fineUsd = (value: number) => `${value.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 5 })} USD`;
const seconds = (ms: number | null | undefined) => (ms === null || ms === undefined ? "—" : `${(ms / 1000).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} sn`);

/** Motoru çalıştırır; SSE akışındaki düğüm durumları onProgress'e iletilir. */
async function streamEngine(body: Record<string, unknown>, onProgress: (nodes: Record<string, LabNode>) => void, onStart: (info: { model?: string }) => void, signal: AbortSignal) {
  const response = await fetch("/api/admin/ai-lab/run", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", "x-qualytiq-admin": "1" }, body: JSON.stringify(body), signal });
  if (!response.ok || !response.body) {
    const data = await response.json().catch(() => ({})) as { error?: string };
    throw new Error(data.error ?? `İstek başarısız (HTTP ${response.status}).`);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let final: LabResult | null = null;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split("\n\n");
    buffer = events.pop() ?? "";
    for (const event of events) {
      const name = /^event: (.+)$/m.exec(event)?.[1];
      const data = /^data: (.+)$/m.exec(event)?.[1];
      if (!name || !data) continue;
      const payload = JSON.parse(data);
      if (name === "start") onStart(payload);
      if (name === "progress") onProgress(payload.nodes);
      if (name === "result") final = payload.result;
      if (name === "error") throw new Error(payload.message);
    }
  }
  if (!final) throw new Error("Motor sonuç döndürmedi.");
  return final;
}

export default function AiLabSection() {
  const { can } = useAdmin();
  const orgs = useAdminQuery<{ orgs: OrgOption[] }>("demo");
  const evaluations = useAdminQuery<{ stats: { total: number; correct: number; cost: number }; items: Evaluation[] }>("ai-lab/evaluations");
  const { run, busy } = useAdminAction();
  const [orgId, setOrgId] = useState("");
  const [author, setAuthor] = useState("Ayşe Y.");
  const [rating, setRating] = useState("2");
  const [platform, setPlatform] = useState("Google");
  const [branch, setBranch] = useState("Merkez");
  const [text, setText] = useState("");
  const [model, setModel] = useState("gpt-6-luna");
  const [nodes, setNodes] = useState<Record<string, LabNode>>({});
  const [result, setResult] = useState<LabResult | null>(null);
  const [error, setError] = useState("");
  const [running, setRunning] = useState(false);
  const [verdict, setVerdict] = useState<"correct" | "incorrect" | null>(null);
  const [note, setNote] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);

  const review = { author, rating: Number(rating), text, platform, branch };

  const start = async () => {
    setNodes({});
    setResult(null);
    setError("");
    setVerdict(null);
    setNote("");
    setOpen(null);
    setRunning(true);
    controller.current = new AbortController();
    try {
      const final = await streamEngine({ orgId: orgId || null, review }, setNodes, (info) => { if (info.model) setModel(info.model); }, controller.current.signal);
      setResult(final);
      setNodes(final.nodes);
    } catch (problem) {
      if (!controller.current.signal.aborted) setError(problem instanceof Error ? problem.message : "Motor çalıştırılamadı.");
    } finally {
      setRunning(false);
    }
  };

  const save = async () => {
    if (!verdict || !result) return;
    const trace = Object.entries(result.nodes).filter(([, node]) => node.status === "done").map(([id, node]) => ({ step: id, notes: node.notes, calls: (node.calls ?? []).map(({ system: _system, user: _user, ...call }) => { void _system; void _user; return call; }) }));
    const ok = await run(() => adminFetch("ai-lab/evaluations", { method: "POST", body: { orgId: orgId || null, review, trace, finalReply: result.reply ?? "", verdict, note, costUsd: result.cost } }), "Değerlendirme kaydedildi.");
    if (ok) { setVerdict(null); setNote(""); evaluations.reload(); }
  };

  const selected = open ? result?.nodes[open] ?? nodes[open] : null;
  const selectedTitle = STATIONS.find((station) => station.id === open)?.title ?? open;
  const stats = evaluations.data?.stats;
  const writable = can("orgs.write");
  const wrong = (stats?.total ?? 0) - (stats?.correct ?? 0);
  return (
    <div className={styles.page}>
      <PageHeader title="AI test laboratuvarı" description="Müşteri kuyruğundaki yanıt motoru burada adım adım çalışır. Hiçbir yanıt yayımlanmaz; sonucu doğru/yanlış olarak kaydedin." />
      <StatStrip label="Değerlendirmeler" items={[
        { label: "Değerlendirme", value: stats?.total ?? 0, tone: "slate" },
        { label: "Doğru", value: stats?.correct ?? 0, tone: "slate", detail: stats?.total ? `%${Math.round(((stats.correct ?? 0) / stats.total) * 100)} doğruluk` : "Henüz kayıt yok" },
        { label: "Yanlış", value: wrong, tone: kpiTone(wrong, { warn: 1 }) },
        { label: "Test maliyeti", value: (stats?.cost ?? 0) / 1_000_000, decimals: 4, suffix: " USD", tone: "slate" },
      ]} />
      <Panel title="Test yorumu" description="İşletme seçerseniz o işletmenin marka tonu, kuralları, bilgi kayıtları ve yanıt belleği kullanılır (bellek değişmez).">
        <div className={styles.formGrid}>
          <Field label="İşletme bağlamı"><UnifiedSelect value={orgId || "none"} onValueChange={(value) => setOrgId(value === "none" ? "" : value)} ariaLabel="İşletme bağlamı" options={[{ value: "none", label: "Örnek restoran" }, ...(orgs.data?.orgs ?? []).map((org) => ({ value: org.id, label: `${org.name}${org.tags.includes("demo") ? " · demo" : ""}` }))]} /></Field>
          <Field label="Yazar" htmlFor="lab-author"><Input id="lab-author" value={author} maxLength={80} onChange={(event) => setAuthor(event.target.value)} /></Field>
          <Field label="Puan"><UnifiedSelect value={rating} onValueChange={setRating} ariaLabel="Puan" icon={<Star size={15} />} options={["5", "4", "3", "2", "1"].map((value) => ({ value, label: `${value} yıldız` }))} /></Field>
          <Field label="Platform"><UnifiedSelect value={platform} onValueChange={setPlatform} ariaLabel="Platform" options={["Google", "Trendyol", "Trustpilot", "Amazon"].map((value) => ({ value, label: value }))} /></Field>
          <Field label="Şube" htmlFor="lab-branch"><Input id="lab-branch" value={branch} maxLength={80} onChange={(event) => setBranch(event.target.value)} /></Field>
          <Field label="Yorum" htmlFor="lab-text" wide><Textarea id="lab-text" rows={4} maxLength={4000} value={text} onChange={(event) => setText(event.target.value)} placeholder="Müşterinin yazdığı yorum" /></Field>
        </div>
        <div className={styles.actionsRow}>
          <span className={styles.muted}>Bir yorum 6–13 model çağrısı ve yaklaşık 40–60 sn sürer. Metinsiz puan da denenebilir.</span>
          <Button onClick={() => void start()} disabled={running || !writable || text.trim().length === 1}>{running ? <LoaderCircle size={16} className={styles.spin} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}{running ? "Çalışıyor…" : "Motoru çalıştır"}</Button>
          {running ? <Button variant="ghost" onClick={() => controller.current?.abort()}>Durdur</Button> : null}
          {!writable ? <span className={styles.muted} role="note">Motoru çalıştırmak için {rolesWith("orgs.write")} rolü gerekir.</span> : null}
        </div>
        {error ? <p className={styles.danger} role="alert">{error}</p> : null}
      </Panel>

      <Panel title="Karar hattı" description={result || running ? "Yorum yukarıdan girer; dolu duraklar motorun geçtiği düğümlerdir. Bir düğüme tıklayın, ayrıntısı altta açılır." : "Motoru çalıştırınca yorumun geçtiği her düğüm canlı olarak işaretlenir."}>
        <PipelineTree review={review} nodes={nodes} result={result} running={running} model={model} selected={open} onSelect={(key) => setOpen(open === key ? null : key)} />
      </Panel>

      {result ? (
        <Panel title="Karar" description={`İstem sürümü ${result.presetVersion} · ${result.calls} model çağrısı · ${seconds(result.ms)} · ${fineUsd(result.cost)}`}>
          <div className={styles.labDecision} role="status">
            <Chip tone={OUTCOME_TONE[result.outcome]} dot>{OUTCOME_TEXT[result.outcome]}</Chip>
            {result.outcome === "HOLD_AND_ALERT" ? <Chip tone="danger"><CircleAlert size={12} aria-hidden="true" />Sorumluya alarm{result.reviewers.length ? ` · ${result.reviewers.join(", ")}` : ""}</Chip> : null}
            {result.repaired ? <Chip tone="info">Onarımdan geçti</Chip> : null}
            {result.language ? <span>Yanıt dili: <strong>{result.language}</strong></span> : null}
            {result.reasons.length ? <ul>{result.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul> : <small className={styles.muted}>Gerekçe yok.</small>}
            {result.legal?.violation ? <small className={styles.muted}>Yasal Denetçi: {result.legal.summary}</small> : null}
          </div>
        </Panel>
      ) : null}

      {selected && open ? (
        <Panel title={`${selectedTitle} · ayrıntı`} description="Düğümün notları, model çağrıları, sistem istemi, kullanıcı girdisi ve ayrıştırılmış çıktı.">
          {selected.notes.length ? <ul className={styles.muted}>{selected.notes.map((item) => <li key={item}>{item}</li>)}</ul> : null}
          {(selected.calls ?? []).map((call, index) => (
            <div key={`${call.label}-${index}`} className={styles.labBody}>
              <strong>{call.label}</strong>
              <dl className={styles.labGrid}>
                <div><dt>Model · effort</dt><dd>{call.model} · {call.effort ?? "—"}</dd></div>
                <div><dt>Girdi token</dt><dd>{num(call.inputTokens)} <small>({num(call.cachedTokens)} önbellek)</small></dd></div>
                <div><dt>Çıktı token</dt><dd>{num(call.outputTokens)} <small>({num(call.reasoningTokens)} düşünme)</small></dd></div>
                <div><dt>Süre</dt><dd>{seconds(call.ms)}</dd></div>
                <div><dt>Maliyet</dt><dd>{fineUsd(call.cost)}</dd></div>
              </dl>
              {call.output !== undefined ? <details className={styles.labDetails}><summary>Ayrıştırılmış çıktı</summary><pre>{JSON.stringify(call.output, null, 2)}</pre></details> : null}
              {call.system ? <details className={styles.labDetails}><summary>Sistem istemi</summary><pre>{call.system}</pre></details> : null}
              {call.user ? <details className={styles.labDetails}><summary>Kullanıcı girdisi</summary><pre>{call.user}</pre></details> : null}
            </div>
          ))}
          {!(selected.calls ?? []).length && selected.output !== undefined ? <details className={styles.labDetails} open><summary>Kod çıktısı</summary><pre>{JSON.stringify(selected.output, null, 2)}</pre></details> : null}
        </Panel>
      ) : null}

      {!running && result ? (
        <Panel title="Sonuç ve değerlendirme" description="Yanıt yayımlanmaz. Doğru mu? Yanlışsa neyin hatalı olduğunu yazın; kayıtlar istem iyileştirmede kullanılır.">
          <Field label="Son yanıt" htmlFor="lab-final" wide><Textarea id="lab-final" rows={5} value={result.reply ?? "(yanıt yazılmadı)"} readOnly /></Field>
          <div className={styles.actionsRow}>
            <Button variant={verdict === "correct" ? "default" : "outline"} onClick={() => setVerdict("correct")}><Check size={16} aria-hidden="true" />Doğru</Button>
            <Button variant={verdict === "incorrect" ? "destructive" : "outline"} onClick={() => setVerdict("incorrect")}><X size={16} aria-hidden="true" />Yanlış</Button>
          </div>
          {verdict ? <Field label={verdict === "incorrect" ? "Neden yanlış?" : "Not (isteğe bağlı)"} htmlFor="lab-note" wide><Textarea id="lab-note" rows={3} maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} placeholder={verdict === "incorrect" ? "Ör. Yorumdaki asıl şikâyet bekleme süresiydi, yanıt lezzetten bahsediyor." : ""} /></Field> : null}
          {verdict ? <div className={styles.actionsRow}><Button onClick={() => void save()} disabled={busy || (verdict === "incorrect" && note.trim().length < 5)}>Değerlendirmeyi kaydet</Button></div> : null}
        </Panel>
      ) : null}

      <Panel title="Kayıtlı değerlendirmeler" description="Son 100 test">
        <LoadState loading={evaluations.loading} error={evaluations.error} onRetry={evaluations.reload} empty={!evaluations.data}>
          {evaluations.data?.items.length ? (
            <DataTable label="AI değerlendirmeleri" columns={[{ key: "review", label: "Yorum", width: "minmax(200px, 1.4fr)" }, { key: "reply", label: "Yanıt", width: "minmax(200px, 1.6fr)", hideOnMobile: true }, { key: "verdict", label: "Sonuç", width: "90px" }, { key: "note", label: "Açıklama", width: "minmax(160px, 1fr)", hideOnMobile: true }, { key: "when", label: "Tarih", width: "120px", hideOnMobile: true }]}
              rows={evaluations.data.items.map((item) => ({ id: item.id, cells: {
                review: <CellTitle title={`${item.review.author} · ${item.review.rating}★`} meta={item.review.text.slice(0, 120)} />,
                reply: <span className={styles.muted}>{item.final_reply.slice(0, 160) || "—"}</span>,
                verdict: <Chip tone={item.verdict === "correct" ? "success" : "danger"} dot>{item.verdict === "correct" ? "Doğru" : "Yanlış"}</Chip>,
                note: <span className={styles.muted}>{item.note || "—"}</span>,
                when: <span className={styles.muted}>{dateTime(item.created_at)}</span>,
              } }))} />
          ) : <EmptyNote>Henüz değerlendirme yok.</EmptyNote>}
        </LoadState>
      </Panel>
    </div>
  );
}
