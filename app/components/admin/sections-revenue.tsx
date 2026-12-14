"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { SearchField } from "@/components/ui/search-field";
import { UnifiedSelect } from "@/components/ui/controls";
import { INVOICE_STATUS_LABELS, PLAN_LABELS, parseUsdToCents, type PlanKey } from "@/lib/admin/permissions";
import { CellTitle, DataTable, KeyValueList, Panel, StatStrip, Toolbar } from "../workspace-kit";
import { AdminConfirm, AdminDialog, ExportButton, Field, LoadState, Pager, StatusChip, adminFetch, dateTime, kpiTone, num, toneDetail, useAdmin, useAdminAction, useAdminQuery, usd } from "./admin-kit";
import { useDebounced } from "./sections-customers";
import styles from "./admin.module.css";

/** Paketler ve fiyatlar bölümü kaldırıldı (7 Ara 2026, kullanıcı kararı); fiyatlar paket tablosunda sabit kalır. */
export default function Revenue() {
  return <Invoices />;
}

/* -------------------------------------------------------------- Faturalar */

type Invoice = { id: string; org_id: string; org_name: string; org_plan: PlanKey; number: string; period: string; amount_cents: number; status: string; issued_at: string; paid_at: string | null; refunded_cents: number };
type InvoiceList = { items: Invoice[]; total: number; page: number; pageSize: number; totals: { status: string; total: number; count: number; refunded: number }[] };

function Invoices() {
  const { can } = useAdmin();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Invoice | null>(null);
  const org = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("org") : null;
  const query = useDebounced(search);
  const params = new URLSearchParams({ page: String(page), status, ...(query ? { query } : {}), ...(org ? { org } : {}) });
  const list = useAdminQuery<InvoiceList>(`invoices?${params}`);
  const totalOf = (key: string) => list.data?.totals.find((row) => row.status === key);
  const pendingTone = kpiTone(totalOf("pending")?.count ?? 0, { warn: 1 });
  const failedTone = kpiTone(totalOf("failed")?.count ?? 0, { risk: 1 });

  return (
    <div className={styles.page}>
      <PageHeader title="Faturalar ve tahsilat" description="Tüm işletmelerin faturaları; tahsilat, iade ve düzeltme işlemleri." actions={<ExportButton resource="invoices" query={`${params}`} />} />
      {list.data ? (
        <StatStrip label="Son 30 gün" items={[
          { label: "Tahsil edilen", value: (totalOf("paid")?.total ?? 0) / 100, decimals: 2, suffix: " USD", tone: "slate", detail: `${totalOf("paid")?.count ?? 0} fatura` },
          { label: "Bekleyen", value: (totalOf("pending")?.total ?? 0) / 100, decimals: 2, suffix: " USD", tone: pendingTone, detail: toneDetail(pendingTone, `${totalOf("pending")?.count ?? 0} fatura`) },
          { label: "Başarısız", value: (totalOf("failed")?.total ?? 0) / 100, decimals: 2, suffix: " USD", tone: failedTone, detail: toneDetail(failedTone, totalOf("failed")?.count ? `${totalOf("failed")?.count} fatura · yeniden deneme bekliyor` : "Başarısız tahsilat yok") },
          { label: "İade", value: (list.data.totals.reduce((sum, row) => sum + (row.refunded ?? 0), 0)) / 100, decimals: 2, suffix: " USD", tone: "slate", detail: "Kısmi ve tam iadeler" },
        ]} />
      ) : null}
      <Panel title={list.data ? `${num(list.data.total)} fatura` : "Faturalar"} description={org ? "Tek işletmeye filtreli" : "Satıra tıklayarak işlemleri açın."} action={org ? <Link className={styles.linkButton} href="/admin/invoices">Filtreyi kaldır</Link> : undefined}>
        <Toolbar>
          <SearchField value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Fatura no veya işletme" label="Faturalarda ara" />
          <UnifiedSelect value={status} onValueChange={(value) => { setStatus(value); setPage(1); }} ariaLabel="Durum" options={[{ value: "all", label: "Tüm durumlar" }, ...Object.entries(INVOICE_STATUS_LABELS).map(([value, label]) => ({ value, label }))]} />
        </Toolbar>
        <LoadState loading={list.loading} error={list.error} onRetry={list.reload} empty={!list.data}>
          <DataTable label="Faturalar" empty="Bu süzgeçle eşleşen fatura yok; süzgeci değiştirin. Paddle ödemeleri geldikçe burada listelenir." onRowClick={(id) => setSelected(list.data?.items.find((invoice) => invoice.id === id) ?? null)}
            columns={[{ key: "number", label: "Fatura", width: "minmax(200px, 1.4fr)" }, { key: "period", label: "Dönem", width: "minmax(110px, 0.8fr)", hideOnMobile: true }, { key: "amount", label: "Tutar", width: "130px", align: "end" }, { key: "status", label: "Durum", width: "130px" }, { key: "issued", label: "Düzenlenme", width: "120px", align: "end", hideOnMobile: true }]}
            rows={(list.data?.items ?? []).map((invoice) => ({ id: invoice.id, cells: {
              number: <CellTitle title={invoice.number} meta={`${invoice.org_name} · ${PLAN_LABELS[invoice.org_plan] ?? invoice.org_plan}`} />,
              period: <span className={styles.muted}>{invoice.period}</span>,
              amount: <span className={styles.strong}>{usd(invoice.amount_cents)}{invoice.refunded_cents ? <small className={styles.muted}> · iade {usd(invoice.refunded_cents)}</small> : null}</span>,
              status: <StatusChip value={invoice.status} label={INVOICE_STATUS_LABELS[invoice.status] ?? invoice.status} />,
              issued: <span className={styles.muted}>{dateTime(invoice.issued_at, false)}</span>,
            } }))} />
          {list.data ? <Pager page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} /> : null}
        </LoadState>
      </Panel>
      <InvoiceDialog invoice={selected} canWrite={can("billing.write")} onClose={() => setSelected(null)} onChanged={() => { setSelected(null); list.reload(); }} />
    </div>
  );
}

function InvoiceDialog({ invoice, canWrite, onClose, onChanged }: { invoice: Invoice | null; canWrite: boolean; onClose: () => void; onChanged: () => void }) {
  const [refund, setRefund] = useState("");
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState<"mark_paid" | "void" | "refund" | null>(null);
  const { busy, run } = useAdminAction();
  useEffect(() => { const frame = window.requestAnimationFrame(() => { setRefund(invoice ? ((invoice.amount_cents - invoice.refunded_cents) / 100).toFixed(2).replace(".", ",") : ""); setReason(""); }); return () => window.cancelAnimationFrame(frame); }, [invoice]);
  if (!invoice) return <AdminDialog open={false} title="" onClose={onClose} />;
  const act = async (body: Record<string, unknown>) => { setConfirming(null); if (await run(() => adminFetch<{ message: string }>(`invoices/${invoice.id}/actions`, { method: "POST", body }))) onChanged(); };
  const refundCents = parseUsdToCents(refund);
  const remaining = invoice.amount_cents - invoice.refunded_cents;
  return (
    <><AdminDialog open onClose={onClose} title={invoice.number} description={`${invoice.org_name} · ${invoice.period}`} size="lg">
      <div className={styles.page}>
        <KeyValueList items={[{ label: "Tutar", value: usd(invoice.amount_cents) }, { label: "Durum", value: <StatusChip value={invoice.status} label={INVOICE_STATUS_LABELS[invoice.status] ?? invoice.status} /> }, { label: "Düzenlenme", value: dateTime(invoice.issued_at) }, { label: "Ödeme", value: dateTime(invoice.paid_at) }, { label: "İade edilen", value: usd(invoice.refunded_cents) }]} />
        {canWrite ? (
          <>
            <div className={styles.actionsRow}>
              {["pending", "failed"].includes(invoice.status) ? <Button onClick={() => setConfirming("mark_paid")} disabled={busy}>Ödendi olarak işaretle</Button> : null}
              {invoice.status === "failed" ? <Button variant="outline" onClick={() => act({ type: "retry" })} disabled={busy}>Tahsilatı yeniden dene</Button> : null}
              {["pending", "failed"].includes(invoice.status) ? <Button variant="destructive" onClick={() => setConfirming("void")} disabled={busy}>Geçersiz kıl</Button> : null}
            </div>
            {["paid", "refunded"].includes(invoice.status) && remaining > 0 ? (
              <Panel title="İade" description={`En fazla ${usd(remaining)} iade edilebilir. Paddle ile tahsil edilen faturada iade Paddle'a iletilir; onaydan sonra karta döner.`}>
                <div className={styles.formGrid}>
                  <Field label="Tutar (USD)" htmlFor="refund-amount" hint={refundCents === null ? "Ör. 19,90" : undefined}><Input id="refund-amount" inputMode="decimal" value={refund} onChange={(event) => setRefund(event.target.value)} /></Field>
                  <Field label="Gerekçe (zorunlu)" htmlFor="refund-reason"><Input id="refund-reason" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Ör. 14 gün içinde iptal" /></Field>
                </div>
                <div style={{ marginTop: 12 }}><Button variant="destructive" onClick={() => setConfirming("refund")} disabled={busy || refundCents === null || refundCents <= 0 || refundCents > remaining || !reason.trim()}>İadeyi kaydet</Button></div>
              </Panel>
            ) : null}
          </>
        ) : <p className={styles.muted}>Fatura işlemleri için Finans veya Admin rolü gerekir.</p>}
        <Link className={styles.linkButton} href={`/admin/organizations/${invoice.org_id}`}>İşletmeyi aç</Link>
      </div>
    </AdminDialog>
      <AdminConfirm open={confirming === "mark_paid"} onClose={() => setConfirming(null)} busy={busy} title="Ödendi olarak işaretlensin mi?"
        description={`${invoice.number} · ${invoice.org_name} · ${usd(invoice.amount_cents)}. Tahsilat elle kaydedilir; ödeme sağlayıcısında işlem yapılmaz.`} confirmLabel="Ödendi olarak işaretle" onConfirm={() => void act({ type: "mark_paid" })} />
      <AdminConfirm open={confirming === "void"} onClose={() => setConfirming(null)} busy={busy} tone="destructive" title="Fatura geçersiz kılınsın mı?"
        description={`${invoice.number} · ${invoice.org_name} · ${usd(invoice.amount_cents)}. Fatura tahsil edilmez ve geri alınamaz; gerekirse yeni fatura düzenlenir.`}
        confirmLabel="Geçersiz kıl" reasonLabel="Gerekçe (zorunlu)" onConfirm={(text) => void act({ type: "void", reason: text })} />
      <AdminConfirm open={confirming === "refund"} onClose={() => setConfirming(null)} busy={busy} tone="destructive" title={`${refundCents !== null ? usd(refundCents) : ""} iade edilsin mi?`}
        description={`${invoice.number} · ${invoice.org_name}. Paddle ile tahsil edilen faturada iade Paddle'a iletilir ve karta döner; işlem geri alınamaz. Gerekçe: ${reason.trim()}`}
        confirmLabel="İadeyi onayla" onConfirm={() => void act({ type: "refund", amountCents: refundCents, reason })} />
    </>
  );
}

/* ---------------------------------------------------------------- Paketler */
