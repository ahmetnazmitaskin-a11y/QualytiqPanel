"use client";

import { Check, LoaderCircle, X } from "lucide-react";
import { cn } from "@/lib/utils";
import styles from "./ai-lab-tree.module.css";

/*
 * /admin → AI test laboratuvarı › Karar hattı. Yanıt motorunun düğümleri metro hattı gibi okunur: yorumun geçtiği düğümler kalın
 * renkli hat ve dolu durakla bağlanır, atlananlar hattın yanında soluk durak olarak kalır, henüz çalışmayanlar kesikli hattır; hat
 * sonuç durağında biter. Her durak tek satırdır: solda düğüm ve notu, sağda tür ve ölçüler (model · effort · token · süre · maliyet;
 * kod düğümünde "Kod · 0 USD"). Düğüme tıklanınca ayrıntısı altta açılır.
 */

export type EngineOutcome = "AUTO" | "DRAFT_ONLY" | "HOLD_AND_ALERT" | "REMOVAL_REQUEST" | "BLOCKED";
export type LabCall = { label: string; model: string; effort?: string; inputTokens: number; cachedTokens: number; outputTokens: number; reasoningTokens: number; cost: number; ms: number; system?: string; user?: string; output?: unknown };
export type LabNode = { status: string; notes: string[]; cost?: number; ms?: number; calls?: LabCall[]; output?: unknown };
export type LabResult = {
  outcome: EngineOutcome; reply: string | null; reasons: string[]; riskCodes: string[]; reviewers: string[]; language: string | null; repaired: boolean;
  legal: { violation: boolean; removable: boolean; summary?: string } | null; checker: unknown; cost: number; calls: number; ms: number; nodes: Record<string, LabNode>; presetVersion: number;
};
type StationState = "taken" | "running" | "error" | "pending" | "skipped";
type DotOutcome = "AUTO" | "DRAFT_ONLY" | "BLOCKED" | "NO_ACTION";

export const OUTCOME_TEXT: Record<EngineOutcome, string> = {
  AUTO: "Otomatik yayın", DRAFT_ONLY: "Onay gerekli", HOLD_AND_ALERT: "Yayınlanmaz · sorumluya alarm", REMOVAL_REQUEST: "Yanıt yok · kaldırma önerisi", BLOCKED: "Yanıt verilmez",
};
const DOT: Record<EngineOutcome, DotOutcome> = { AUTO: "AUTO", DRAFT_ONLY: "DRAFT_ONLY", HOLD_AND_ALERT: "DRAFT_ONLY", REMOVAL_REQUEST: "BLOCKED", BLOCKED: "BLOCKED" };

/** Motorun düğüm sırası (lib/reviews/engine/core/composer.js) ve kısa açıklamaları. */
export const STATIONS: { id: string; title: string; kind: "model" | "rule"; hint: string }[] = [
  { id: "legal", title: "Yasal Denetçi", kind: "model", hint: "Google içerik politikası: önce kısa özet, şüphede tam metin" },
  { id: "analyst", title: "Analist", kind: "model", hint: "duygu, şikâyetler, övgüler, riskler, onay puanları" },
  { id: "blocked", title: "Kırmızı çizgiler", kind: "rule", hint: "kesin risk veya platform ihlali → yanıt yok" },
  { id: "stock", title: "Hazır yanıt", kind: "rule", hint: "metinsiz 4–5★: havuzdan, Yazar çalışmaz" },
  { id: "brief", title: "Brif", kind: "rule", hint: "iskelet, yasaklı ve yıpranmış ifadeler, dil" },
  { id: "writer", title: "Yazar", kind: "model", hint: "yanıt adayı" },
  { id: "locks", title: "Kod kilitleri", kind: "rule", hint: "vaat, yankı, kalıp, soru, özür, dil, yasaklı ifade" },
  { id: "repair", title: "Onarım", kind: "model", hint: "kilit ihlalinde bir kez" },
  { id: "auditor", title: "Kör Denetçi", kind: "model", hint: "taahhüt, kusur kabulü, kişisel veri" },
  { id: "decider", title: "Karar Verici", kind: "model", hint: "sıralama ve karar" },
  { id: "select", title: "Seçim", kind: "rule", hint: "kod kuralları her zaman geçerli" },
  { id: "review", title: "Son Kontrol", kind: "model", hint: "ciddi sorunda en fazla 2 yeniden yazım" },
  { id: "checker", title: "Karar Denetçisi", kind: "model", hint: "yalnız yorum + yanıt + karar; itirazda yeniden karar" },
  { id: "memory", title: "Bellek", kind: "rule", hint: "yanıt işletmenin belleğine (laboratuvarda kalıcı değil)" },
];

const usd = (value: number) => `${value.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 5 })} USD`;
const sec = (ms: number) => `${(ms / 1000).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} sn`;
const kTok = (value: number) => (value >= 1000 ? `${(value / 1000).toLocaleString("tr-TR", { maximumFractionDigits: 1 })}k` : String(value));

const stateOf = (status: string | undefined, settled: boolean): StationState => {
  if (status === "running") return "running";
  if (status === "error") return "error";
  if (status === "done") return "taken";
  if (status === "skipped" || (settled && (!status || status === "pending"))) return "skipped";
  return "pending";
};

function Dot({ state, outcome }: { state: StationState; outcome?: DotOutcome }) {
  return (
    <span className={cn(styles.dot, styles[`dot-${state}`], outcome && styles[`dot-${outcome}`])} aria-hidden="true">
      {state === "running" ? <LoaderCircle size={12} className={styles.spin} /> : state === "error" ? <X size={11} /> : state === "taken" && !outcome ? <Check size={10} strokeWidth={3} /> : null}
    </span>
  );
}

const STATE_LABEL: Record<StationState, string> = { taken: "geçti", running: "çalışıyor", error: "hata", pending: "bekliyor", skipped: "atlandı" };

type Station = { key: string; title: string; kind: "input" | "model" | "rule" | "outcome"; state: StationState; detail: string; calls: LabCall[]; cost: number; ms: number };

export function PipelineTree({ review, nodes, result, running, model, selected, onSelect }: {
  review: { rating: number; text: string; platform: string; branch: string };
  nodes: Record<string, LabNode>; result: LabResult | null; running: boolean; model: string;
  selected: string | null; onSelect: (key: string) => void;
}) {
  const settled = Boolean(result) && !running;
  const outcome = result?.outcome;
  const stations: Station[] = [
    { key: "input", title: "Yorum", kind: "input", state: "taken", calls: [], cost: 0, ms: 0,
      detail: `${review.rating}★ · ${review.platform} · ${review.branch} — ${review.text.trim() ? `“${review.text.slice(0, 120)}${review.text.length > 120 ? "…" : ""}”` : "metinsiz puan"}` },
    ...STATIONS.map((station) => {
      const node = nodes[station.id];
      const calls = node?.calls ?? [];
      return { key: station.id, title: station.title, kind: station.kind, state: stateOf(node?.status, settled), detail: node?.notes?.length ? node.notes.join(" · ") : station.hint, calls,
        cost: node?.cost ?? calls.reduce((sum, call) => sum + call.cost, 0), ms: node?.ms ?? calls.reduce((sum, call) => sum + call.ms, 0) };
    }),
    { key: "outcome", title: outcome ? `Sonuç: ${OUTCOME_TEXT[outcome]}` : "Sonuç", kind: "outcome", state: settled ? "taken" : "pending", calls: [], cost: 0, ms: 0,
      detail: result ? (result.reasons.slice(0, 3).join(" · ") || "gerekçe yok") : "otomatik yayın · onay · alarm · kaldırma önerisi · engel" },
  ];
  const tokens = Object.values(result?.nodes ?? {}).flatMap((node) => node.calls ?? []).reduce((total, call) => total + call.inputTokens + call.outputTokens, 0);

  return (
    <div className={styles.wrap}>
      <div className={styles.summary} role="status">
        <span>{result?.calls ?? 0} model çağrısı</span><span>{kTok(tokens)} token</span><span>{sec(result?.ms ?? 0)}</span><strong>{usd(result?.cost ?? 0)}</strong>
      </div>
      <ol className={styles.rail} aria-label="Yorumun geçtiği motor düğümleri">
        {stations.map((station, index) => {
          // Ana hat atlanan durakların yanından geçer: bu noktadaki parça, önceki ve sonraki atlanmamış durağa göre çizilir.
          const prev = [...stations.slice(0, index + 1)].reverse().find((item) => item.state !== "skipped");
          const next = stations.slice(index + 1).find((item) => item.state !== "skipped");
          const reached = (item?: Station) => Boolean(item && (item.state === "taken" || item.state === "running" || item.state === "error"));
          const segment = !next ? null : prev?.state === "taken" && reached(next) ? "on" : prev?.state === "running" ? "live" : "off";
          const side = station.state === "skipped";
          const clickable = (station.kind === "model" || station.kind === "rule") && (station.state === "taken" || station.state === "error");
          const content = (
            <>
              <span className={styles.main}>
                <span className={styles.title}>{station.title}<span className={cn(styles.state, styles[`state-${station.state}`])}>{station.kind === "outcome" ? (settled ? "" : "bekleniyor") : STATE_LABEL[station.state]}</span></span>
                <span className={styles.detail}>{station.detail}</span>
                {station.kind === "outcome" && result?.riskCodes.length ? <span className={styles.codes}>{result.riskCodes.map((code) => <code key={code}>{code}</code>)}</span> : null}
              </span>
              {station.kind === "rule" ? <span className={styles.metrics}><span className={styles.tag}>Kod</span><span>0 USD</span></span> : null}
              {station.kind === "model" && station.calls.length ? (
                <span className={styles.metrics}>
                  <span className={cn(styles.tag, styles.tagModel)}>Model</span>
                  <span>{station.calls[0].model} · {station.calls[0].effort ?? "—"}{station.calls.length > 1 ? ` · ${station.calls.length} çağrı` : ""}</span>
                  <span>{kTok(station.calls.reduce((total, call) => total + call.inputTokens, 0))} → {kTok(station.calls.reduce((total, call) => total + call.outputTokens, 0))} tok</span>
                  <span>{sec(station.ms)}</span>
                  <strong>{usd(station.cost)}</strong>
                </span>
              ) : station.kind === "model" ? <span className={cn(styles.metrics, styles.metricsPlanned)}><span className={cn(styles.tag, styles.tagModel)}>Model</span><span>{model}</span></span> : null}
            </>
          );
          return (
            <li key={station.key} className={cn(styles.station, styles[`station-${station.state}`], side && styles.side, station.kind === "outcome" && styles.end, selected === station.key && styles.selected)}>
              <span className={styles.track}>
                {segment ? <span className={cn(styles.segment, styles[`segment-${segment}`])} /> : null}
                {side ? <span className={styles.elbow} /> : null}
                <Dot state={station.state} outcome={station.kind === "outcome" && settled && outcome ? DOT[outcome] : undefined} />
              </span>
              {clickable ? <button type="button" className={styles.body} onClick={() => onSelect(station.key)} aria-pressed={selected === station.key}>{content}</button> : <div className={styles.body}>{content}</div>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
