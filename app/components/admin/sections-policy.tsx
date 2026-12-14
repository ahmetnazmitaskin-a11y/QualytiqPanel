"use client";

import Link from "next/link";
import { Siren } from "lucide-react";
import { useState } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { UnifiedSelect } from "@/components/ui/controls";
import { OUTCOME_LABELS, REASON_INFO, type Outcome } from "@/lib/reviews/policy";
import { CellTitle, Chip, DataTable, Grid, Meter, Panel, StatStrip } from "../workspace-kit";
import { EmptyNote, LoadState, dateTime, kpiTone, num, toneDetail, useAdmin, useAdminQuery } from "./admin-kit";
import styles from "./admin.module.css";

/*
 * /admin → Karar politikası. AI Yanıt Karar Politikası'nın izlenecek metrikleri: sonuç dağılımı, gerekçe kodu sıklığı,
 * AUTO'da geri alma süresinde iptal oranı (hedef < %1), DRAFT_ONLY'de düzenlemeden onay oranı (yükseliyorsa eşikler gevşetilebilir),
 * BLOCKED'da kullanıcının yine de yanıt yazma oranı (çok yüksekse kural fazla sıkı). Veri değiştirilemez karar kaydından gelir.
 */

type Rate = { value: number | null; part: number; total: number; target?: string };
type Metrics = {
  policyVersion: string; days: number; total: number; urgent: number;
  distribution: { outcome: Outcome; label: string; count: number }[];
  reasons: { code: string; label: string; count: number }[];
  rates: { autoCancel: Rate; draftApprovedUnchanged: Rate; blockedButReplied: Rate };
  paths: { path: string; count: number }[];
  recent: { id: string; orgName: string; reviewId: number; outcome: Outcome; reasons: string[]; urgent: boolean; model: string; policyVersion: string; createdAt: string; events: string[] }[];
  crises: { orgName: string; branch: string; reviewCount: number; startedAt: string; endedAt: string | null }[];
};

const TONE: Record<Outcome, "success" | "warning" | "danger" | "neutral"> = { AUTO: "success", DRAFT_ONLY: "warning", BLOCKED: "danger", NO_ACTION: "neutral" };
const EVENT_LABELS: Record<string, string> = { approved: "onaylandı", edited: "düzenlendi", rejected: "reddedildi", cancelled_in_window: "geri alındı", published: "yayımlandı", manual_reply: "manuel yanıt", invalidated: "geçersiz" };

export default function PolicySection() {
  const [days, setDays] = useState("30");
  const metrics = useAdminQuery<Metrics>(`policy/metrics?days=${days}`);
  const data = metrics.data;
  const total = Math.max(1, data?.total ?? 0);
  const { can } = useAdmin();
  // Tonlar veriden: iptal oranı hedefin (%1) üstündeyse risk; engellenene yine yanıt oranı %20 ve üstüyse kural fazla sıkı olabilir (uyarı).
  const cancelTone = kpiTone(data?.rates.autoCancel.value ?? null, { risk: 1 });
  const blockedTone = kpiTone(data?.rates.blockedButReplied.value ?? null, { warn: 20 });
  return (
    <div className={styles.page}>
      <PageHeader title="Karar politikası" description="AI yanıt kararlarının dağılımı, gerekçe kodları ve kalibrasyon metrikleri."
        actions={<>{can("settings.read") ? <Link className={styles.linkButton} href="/admin/settings#policy-thresholds">Eşikleri düzenle</Link> : null}<UnifiedSelect value={days} onValueChange={setDays} ariaLabel="Dönem" options={[{ value: "7", label: "Son 7 gün" }, { value: "30", label: "Son 30 gün" }, { value: "90", label: "Son 90 gün" }]} /></>} />
      <LoadState loading={metrics.loading} error={metrics.error} onRetry={metrics.reload} empty={!data}>
        {data && !data.total ? (
          // Dönemde karar yoksa sıfır yüzdeler ve boş dağılım çubukları yerine tek açıklama.
          <Panel title="Bu dönemde karar yok" description="Motor bir yoruma karar verdiğinde dağılım, gerekçe kodları ve kalibrasyon oranları burada görünür. Daha uzun bir dönem seçebilirsiniz.">
            <p className={styles.muted}>Politika sürümü {data.policyVersion}</p>
          </Panel>
        ) : data ? <>
          <StatStrip label="Karar özeti" items={[
            { label: "Karar", value: data.total, tone: "slate", detail: `Politika sürümü ${data.policyVersion}` },
            { label: "Geri alma süresinde iptal", value: data.rates.autoCancel.value ?? 0, decimals: 1, suffix: "%", tone: cancelTone, detail: toneDetail(cancelTone, `${data.rates.autoCancel.part}/${data.rates.autoCancel.total} otomatik yayın · hedef < %1`) },
            { label: "Düzenlemeden onay", value: data.rates.draftApprovedUnchanged.value ?? 0, decimals: 1, suffix: "%", tone: "slate", detail: `${data.rates.draftApprovedUnchanged.part}/${data.rates.draftApprovedUnchanged.total} taslak + onay` },
            { label: "Engellenene yine yanıt", value: data.rates.blockedButReplied.value ?? 0, decimals: 1, suffix: "%", tone: blockedTone, detail: toneDetail(blockedTone, `${data.rates.blockedButReplied.part}/${data.rates.blockedButReplied.total} yanıt üretilmez kararı`) },
          ]} />
          <Grid columns="2">
            <Panel title="Sonuç dağılımı" description={`Tahmini paylar: ${OUTCOME_LABELS.AUTO} %50–65 · ${OUTCOME_LABELS.DRAFT_ONLY} %25–40 · ${OUTCOME_LABELS.BLOCKED} %3–8 · ${OUTCOME_LABELS.NO_ACTION} %2–5 · acil: ${num(data.urgent)}`}>
              <ul className={styles.policyBars}>
                {data.distribution.map((item) => (
                  <li key={item.outcome}>
                    <span><Chip tone={TONE[item.outcome]} dot>{OUTCOME_LABELS[item.outcome] ?? item.label}</Chip><small className={styles.muted}>{item.outcome}</small><strong>{num(item.count)} · %{Math.round((item.count / total) * 100)}</strong></span>
                    <Meter value={(item.count / total) * 100} tone={item.outcome === "AUTO" ? "green" : item.outcome === "DRAFT_ONLY" ? "amber" : item.outcome === "BLOCKED" ? "coral" : "slate"} label={`${item.label} payı`} />
                  </li>
                ))}
              </ul>
              <p className={styles.muted}>Model yolu: {data.paths.map((item) => `${item.path === "nano" ? "hızlı yol" : item.path === "advanced" ? "tam yol" : "model yok"} ${num(item.count)}`).join(" · ")}</p>
            </Panel>
            <Panel title="Gerekçe kodu sıklığı" description="Tetiklenen bütün kodlar (yalnız kazanan değil).">
              {data.reasons.length ? (
                <ul className={styles.policyBars}>
                  {data.reasons.slice(0, 14).map((item) => (
                    <li key={item.code}><span><span>{item.label}</span><code>{item.code}</code><strong>{num(item.count)}</strong></span><Meter value={(item.count / Math.max(1, data.reasons[0].count)) * 100} tone="violet" label={`${item.code} sıklığı`} /></li>
                  ))}
                </ul>
              ) : <EmptyNote>Henüz karar yok.</EmptyNote>}
            </Panel>
          </Grid>
          {data.crises.length ? (
            <Panel title="Kriz modu (B09)" description="Koordineli yorum saldırısı şüphesiyle otomasyonu duran şubeler.">
              <DataTable label="Krizler" empty="Etkin kriz yok." columns={[{ key: "org", label: "İşletme · şube", width: "minmax(200px, 1.5fr)" }, { key: "count", label: "Yorum", width: "80px", align: "end" }, { key: "state", label: "Durum", width: "140px" }]}
                rows={data.crises.map((item) => ({ id: `${item.orgName}-${item.branch}-${item.startedAt}`, cells: { org: <CellTitle title={`${item.orgName} · ${item.branch}`} meta={dateTime(item.startedAt)} />, count: num(item.reviewCount), state: item.endedAt ? <Chip tone="neutral">Bitti</Chip> : <Chip tone="danger" dot>Etkin</Chip> } }))} />
            </Panel>
          ) : null}
          <Panel title="Son kararlar" description="Karar kaydı değiştirilemez (append-only); insan eylemleri ayrı olay olarak eklenir.">
            {data.recent.length ? (
              <DataTable label="Son kararlar" empty="Henüz karar yok." columns={[{ key: "org", label: "İşletme · yorum", width: "minmax(170px, 1.2fr)" }, { key: "outcome", label: "Sonuç", width: "150px" }, { key: "reasons", label: "Gerekçe kodları", width: "minmax(220px, 2fr)", hideOnMobile: true }, { key: "events", label: "Eylem", width: "minmax(110px, 1fr)", hideOnMobile: true }, { key: "when", label: "Tarih", width: "120px", hideOnMobile: true }]}
                rows={data.recent.map((item) => ({ id: item.id, cells: {
                  org: <CellTitle title={item.orgName} meta={`#${item.reviewId} · ${item.model === "nano" ? "hızlı yol" : item.model === "advanced" ? "tam yol" : "model yok"}`} />,
                  outcome: <span className={styles.actionsRow}><Chip tone={TONE[item.outcome]} dot>{OUTCOME_LABELS[item.outcome]}</Chip>{item.urgent ? <Siren size={14} aria-label="Acil" /> : null}</span>,
                  reasons: <span className={styles.muted} title={item.reasons.join(", ")}>{item.reasons.map((code) => `${REASON_INFO[code]?.label ?? code} (${code})`).join(" · ") || "—"}</span>,
                  events: <span className={styles.muted}>{item.events.map((event) => EVENT_LABELS[event] ?? event).join(", ") || "—"}</span>,
                  when: <span className={styles.muted}>{dateTime(item.createdAt)}</span>,
                } }))} />
            ) : <EmptyNote>Bu dönemde karar yok.</EmptyNote>}
          </Panel>
        </> : null}
      </LoadState>
    </div>
  );
}
