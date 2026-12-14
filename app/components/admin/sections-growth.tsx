"use client";

import Link from "next/link";
import { CircleDollarSign, HeartPulse, ListPlus, Plus, Repeat, TrendingDown } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { UnifiedSelect, ToggleChip } from "@/components/ui/controls";
import { PLAN_KEYS, PLAN_LABELS, parseUsdToCents, type PlanKey } from "@/lib/admin/permissions";
import { cn } from "@/lib/utils";
import { CellTitle, Chip, DataTable, Grid, Panel, Switch } from "../workspace-kit";
import {
  AdminDialog, AdminTabs, ExportButton, Field, HealthBadge, LoadState, MiniBars, Spotlight, SpotlightRow, adminFetch, dateTime, monthShort, num, percent, relative,
  useAdmin, useAdminAction, useAdminQuery, usd,
  HoverSparkline,
} from "./admin-kit";
import styles from "./admin.module.css";

export default function Growth({ section }: { section: "revenue" | "health" | "coupons" | "referrals" }) {
  if (section === "health") return <Health />;
  if (section === "coupons") return <Coupons />;
  if (section === "referrals") return <Referrals />;
  return <RevenueAnalytics />;
}

/* --------------------------------------------------------------- Gelir analitiği */

type SeriesRow = { month: string; new: number; expansion: number; contraction: number; churn: number; reactivation: number; net: number; startMrr: number; endMrr: number; churnRate: number; newCount: number; churnedCount: number };
type RevenueData = {
  series: SeriesRow[]; currentMrr: number; payingOrgs: number; arpa: number; avgChurnRate: number; ltvCents: number | null; nrr: number | null; trialConversion: number | null;
  reasons: { reason: string | null; label: string; count: number; lost: number }[];
  topMoves: { id: string; org_id: string; org_name: string; plan: PlanKey; type: string; amount_cents: number; note: string; created_at: string }[];
  cohorts: { month: string; size: number; retention: (number | null)[] }[];
};

const MOVE_LABELS: Record<string, string> = { new: "Yeni", expansion: "Büyüme", contraction: "Küçülme", churn: "Kayıp", reactivation: "Geri dönüş" };
const MOVE_TONES: Record<string, "success" | "info" | "warning" | "danger" | "brand"> = { new: "success", expansion: "info", contraction: "warning", churn: "danger", reactivation: "brand" };
const signed = (cents: number) => `${cents > 0 ? "+" : cents < 0 ? "−" : ""}${usd(Math.abs(cents))}`;

function RevenueAnalytics() {
  const { data, loading, error, reload } = useAdminQuery<RevenueData>("revenue");
  return (
    <div className={styles.page}>
      <PageHeader title="Gelir analitiği" description="Aylık yinelenen gelirin hareketleri, kayıp, müşteri değeri ve kohort tutma. Hareketler her paket, kupon, askı ve iptal işleminde otomatik yazılır." actions={<ExportButton resource="revenue" />} />
      <LoadState loading={loading} error={error} onRetry={reload} empty={!data}>
        {data ? (
          <div className={styles.page}>
            <SpotlightRow columns={2}>
              <Spotlight index={0} tone="midnight" eyebrow="MRR" watermark={<CircleDollarSign />}
                metric={{ value: data.currentMrr / 100, decimals: 2, suffix: " USD", caption: `ARR ${usd(data.currentMrr * 12, 0)} · ${data.payingOrgs} ödeyen işletme · ARPA ${usd(data.arpa)}` }}>
                {data.series.some((row) => row.endMrr) ? <HoverSparkline points={data.series.map((row) => row.endMrr / 100)} labels={data.series.map((row) => monthShort(row.month))} format={(value) => `${value.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} USD`} label="Son 12 ayın ay sonu MRR eğrisi" className={styles.spotlightSpark} /> : null}
              </Spotlight>
              <Spotlight index={1} tone="teal" eyebrow="Tutma ve kayıp" watermark={<Repeat />}
                ring={data.trialConversion !== null ? { value: data.trialConversion * 100, label: "deneme dönüşümü", sub: "son 180 gün" } : undefined}
                title={data.trialConversion === null ? "Dönüşüm verisi henüz yok" : undefined}
                items={[
                  { key: "churn", label: "Aylık gelir kaybı (son 3 ay ort.)", value: percent(data.avgChurnRate, 1), alert: data.avgChurnRate * 100 >= 3 },
                  { key: "nrr", label: "Net gelir tutma (12 ay)", value: data.nrr === null ? "Veri yetersiz" : percent(data.nrr, 0), alert: data.nrr !== null && data.nrr < 1 },
                  { key: "ltv", label: "Müşteri ömür değeri (LTV)", value: data.ltvCents ? usd(data.ltvCents, 0) : "Veri yetersiz" },
                ]} />
            </SpotlightRow>
            <Grid columns="2">
              <Panel title="MRR trendi" description="Ay sonu MRR · son 12 ay">
                <MiniBars values={data.series.map((row) => row.endMrr / 100)} labels={data.series.map((row) => monthShort(row.month))} ariaLabel="Aylık MRR trendi" format={(value) => `${value.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} USD`} />
              </Panel>
              <Panel title="Net yeni MRR" description="Yeni + büyüme + geri dönüş − küçülme − kayıp">
                <MiniBars values={data.series.map((row) => row.net / 100)} labels={data.series.map((row) => monthShort(row.month))} tone="success" ariaLabel="Aylık net yeni MRR" format={(value) => `${value.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} USD`} />
              </Panel>
            </Grid>
            <Panel title="MRR hareketleri" description="Aylara göre gelir değişiminin kaynağı · hareketi ve geliri olmayan aylar gizlenir">
              <DataTable label="Aylık MRR hareketleri" empty="Henüz MRR hareketi yok; ilk ödeme gelince aylar burada listelenir." columns={[
                { key: "month", label: "Ay", width: "90px" }, { key: "new", label: "Yeni", width: "minmax(90px, 1fr)", align: "end" }, { key: "expansion", label: "Büyüme", width: "minmax(90px, 1fr)", align: "end" },
                { key: "reactivation", label: "Geri dönüş", width: "minmax(90px, 1fr)", align: "end", hideOnMobile: true }, { key: "contraction", label: "Küçülme", width: "minmax(90px, 1fr)", align: "end", hideOnMobile: true },
                { key: "churn", label: "Kayıp", width: "minmax(90px, 1fr)", align: "end" }, { key: "net", label: "Net", width: "minmax(90px, 1fr)", align: "end" }, { key: "end", label: "Ay sonu MRR", width: "minmax(110px, 1fr)", align: "end", hideOnMobile: true },
                { key: "rate", label: "Kayıp oranı", width: "90px", align: "end", hideOnMobile: true },
              ]} rows={data.series.slice().reverse().filter((row) => row.new || row.expansion || row.reactivation || row.contraction || row.churn || row.endMrr).map((row) => ({ id: row.month, cells: {
                month: <span className={styles.strong}>{monthShort(row.month)} {row.month.slice(0, 4)}</span>,
                new: <span className={styles.numeric}>{row.new ? usd(row.new) : "—"}{row.newCount ? <small className={styles.muted}> · {row.newCount}</small> : null}</span>,
                expansion: <span className={styles.numeric}>{row.expansion ? usd(row.expansion) : "—"}</span>,
                reactivation: <span className={styles.numeric}>{row.reactivation ? usd(row.reactivation) : "—"}</span>,
                contraction: <span className={cn(styles.numeric, row.contraction && styles.danger)}>{row.contraction ? signed(row.contraction) : "—"}</span>,
                churn: <span className={cn(styles.numeric, row.churn && styles.danger)}>{row.churn ? signed(row.churn) : "—"}{row.churnedCount ? <small className={styles.muted}> · {row.churnedCount}</small> : null}</span>,
                net: <span className={cn(styles.strong, row.net < 0 && styles.danger)}>{signed(row.net)}</span>,
                end: <span className={styles.numeric}>{usd(row.endMrr)}</span>,
                rate: <span className={styles.numeric}>{percent(row.churnRate)}</span>,
              } }))} />
            </Panel>
            <Grid columns="2">
              <Panel title="Kayıp nedenleri" description="İptal edilen ve silinen işletmeler">
                <ul className={styles.attentionList}>{data.reasons.length ? data.reasons.map((row) => <li key={row.reason ?? "none"}><span className={styles.strong}>{row.label}<span className={styles.muted}> · {row.count} işletme</span></span><span className={styles.danger}>{usd(row.lost)} MRR</span></li>) : <li><span className={styles.muted}>Kayıp yok.</span></li>}</ul>
              </Panel>
              <Panel title="Son 90 günün büyük hareketleri" description={data.topMoves.length > 3 ? `En büyük 3 hareket (toplam ${data.topMoves.length}) · hepsi MRR hareketleri tablosunda` : undefined}>
                <ul className={styles.attentionList}>{data.topMoves.slice(0, 3).map((move) => (
                  <li key={move.id}><span style={{ display: "grid", gap: 2 }}><Link href={`/admin/organizations/${move.org_id}`}>{move.org_name}</Link><small className={styles.muted}>{move.note || MOVE_LABELS[move.type]} · {relative(move.created_at)}</small></span><span className={styles.actionsRow}><Chip tone={MOVE_TONES[move.type] ?? "neutral"}>{MOVE_LABELS[move.type] ?? move.type}</Chip><b className={cn(styles.strong, move.amount_cents < 0 && styles.danger)}>{signed(move.amount_cents)}</b></span></li>
                ))}</ul>
              </Panel>
            </Grid>
            <Panel title="Kohort tutma" description="İlk ödeme ayına göre, sonraki aylarda hâlâ müşteri olanların oranı · ödeme almayan aylar gizlenir">
              {data.cohorts.some((cohort) => cohort.size) ? <div style={{ overflowX: "auto" }}>
                <table className={styles.cohort}>
                  <thead><tr><th>Kohort</th><th>İşletme</th>{data.cohorts.map((_, index) => <th key={index}>Ay {index}</th>)}</tr></thead>
                  <tbody>{data.cohorts.filter((cohort) => cohort.size).map((cohort) => (
                    <tr key={cohort.month}>
                      <th>{monthShort(cohort.month)} {cohort.month.slice(0, 4)}</th>
                      <td>{cohort.size}</td>
                      {data.cohorts.map((_, index) => { const value = cohort.retention[index]; return <td key={index} style={value === undefined || value === null ? undefined : { background: `color-mix(in srgb, var(--success) ${Math.round(value * 45)}%, var(--surface-subtle))` }}>{value === undefined ? "" : value === null ? "—" : percent(value, 0)}</td>; })}
                    </tr>
                  ))}</tbody>
                </table>
              </div> : <p className={styles.chartEmpty}>Henüz ilk ödemesini yapan işletme yok.</p>}
            </Panel>
          </div>
        ) : null}
      </LoadState>
    </div>
  );
}

/* --------------------------------------------------------------- Müşteri sağlığı */

type HealthRow = { id: string; name: string; plan: PlanKey; status: string; mrr_cents: number; manager_name: string | null; renews_at: string | null; trial_ends_at: string | null; health: { score: number; tier: string; factors: { label: string; impact: number }[] } };
type HealthData = { items: HealthRow[]; distribution: { healthy: number; watch: number; risk: number }; mrrAtRisk: number; averageScore: number; topFactors: { label: string; count: number }[] };

function Health() {
  const { can, navigate } = useAdmin();
  const [tier, setTier] = useState("risk");
  const { data, loading, error, reload } = useAdminQuery<HealthData>(`health?tier=${tier}`);
  const { busy, run } = useAdminAction();
  const followUp = async (row: HealthRow) => {
    await run(() => adminFetch("tasks", { method: "POST", body: { title: `Sağlık takibi: ${row.health.factors[0]?.label ?? "genel kontrol"} — ${row.name}`, orgId: row.id, priority: row.health.tier === "risk" ? "high" : "normal", dueAt: new Date(Date.now() + 2 * 86_400_000).toISOString() } }), `${row.name} için takip görevi oluşturuldu.`);
  };
  return (
    <div className={styles.page}>
      <PageHeader title="Müşteri sağlığı" description="Her işletme için 0–100 skor: kullanım, son giriş, ödeme, açık talepler, entegrasyon hataları, 2FA ve deneme süresi. Skorun nedenleri satırda yazılıdır." />
      <LoadState loading={loading} error={error} onRetry={reload} empty={!data}>
        {data ? (
          <div className={styles.page}>
            <SpotlightRow columns={2}>
              <Spotlight index={0} tone={data.averageScore < 50 ? "rose" : data.averageScore < 75 ? "amber" : "teal"} eyebrow="Ortalama sağlık" watermark={<HeartPulse />}
                ring={{ value: data.averageScore, unit: "score", label: "ortalama skor", sub: data.distribution.risk ? `Riskteki MRR ${usd(data.mrrAtRisk)}` : "Riskli işletme yok" }}
                items={[
                  { key: "risk", label: "Riskli (<50)", value: data.distribution.risk, alert: data.distribution.risk > 0 },
                  { key: "watch", label: "İzlenmeli (50–74)", value: data.distribution.watch, alert: data.distribution.watch > 0 },
                  { key: "healthy", label: "Sağlıklı (75+)", value: data.distribution.healthy },
                ]} />
              <Spotlight index={1} tone="slate" eyebrow="En sık düşüş nedenleri" watermark={<TrendingDown />}
                title={data.topFactors[0]?.label ?? "Belirgin düşüş nedeni yok"}
                items={data.topFactors.slice(1, 5).map((factor) => ({ key: factor.label, label: factor.label, value: factor.count, alert: true }))}>
                {data.topFactors[0] ? <p>Tüm aktif işletmelerden {data.topFactors[0].count} tanesinde görülüyor.</p> : null}
              </Spotlight>
            </SpotlightRow>
              <Panel title="İşletmeler" description="En düşük skor üstte" action={<AdminTabs label="Sağlık filtresi" value={tier} onChange={setTier} tabs={[{ value: "risk", label: "Riskli", count: data.distribution.risk }, { value: "watch", label: "İzlenmeli", count: data.distribution.watch }, { value: "healthy", label: "Sağlıklı", count: data.distribution.healthy }, { value: "all", label: "Tümü" }]} />}>
                <DataTable label="Müşteri sağlığı" empty={tier === "all" ? "Henüz sağlık skoru hesaplanan işletme yok." : "Bu süzgeçte işletme yok; başka bir sağlık düzeyi seçin."} onRowClick={(id) => navigate(`organizations/${id}`)} columns={[
                  { key: "name", label: "İşletme", width: "minmax(170px, 1.2fr)" }, { key: "score", label: "Skor", width: "150px" }, { key: "why", label: "Başlıca neden", width: "minmax(200px, 1.8fr)", hideOnMobile: true },
                  { key: "mrr", label: "MRR", width: "100px", align: "end" }, { key: "actions", label: <span className="sr-only">İşlem</span>, width: "minmax(130px, auto)", align: "end" },
                ]} rows={data.items.map((row) => ({ id: row.id, cells: {
                  name: <CellTitle title={row.name} meta={`${PLAN_LABELS[row.plan]} · ${row.manager_name ?? "hesap yöneticisi yok"}`} />,
                  score: <HealthBadge score={row.health.score} tier={row.health.tier} />,
                  why: <span className={styles.muted}>{row.health.factors.filter((factor) => factor.impact < 0).slice(0, 2).map((factor) => factor.label).join(" · ") || "Belirgin risk yok"}</span>,
                  mrr: <span className={styles.strong}>{usd(row.mrr_cents)}</span>,
                  actions: can("tasks.write") ? <Button variant="ghost" onClick={(event) => { event.stopPropagation(); void followUp(row); }} disabled={busy}><ListPlus size={15} aria-hidden="true" />Takip görevi</Button> : null,
                } }))} />
              </Panel>

          </div>
        ) : null}
      </LoadState>
    </div>
  );
}

/* ---------------------------------------------------------------------- Kuponlar */

type Coupon = { code: string; description: string; kind: "percent" | "amount"; value: number; duration: string; duration_months: number | null; max_redemptions: number | null; redemptions: number; plans: string; expires_at: string | null; active: number; created_by: string; created_at: string; discount_total: number };
type Redemption = { id: string; code: string; org_id: string; org_name: string; discount_cents: number; created_by: string; created_at: string };

const discountLabel = (coupon: Pick<Coupon, "kind" | "value">) => (coupon.kind === "percent" ? `%${coupon.value}` : usd(coupon.value));
const durationLabel = (coupon: Pick<Coupon, "duration" | "duration_months">) => (coupon.duration === "once" ? "Tek sefer" : coupon.duration === "forever" ? "Süresiz" : `${coupon.duration_months} ay`);

type ReferralGrant = { id: string; org_id: string; org_name: string | null; kind: "referral_signup" | "referral_purchase"; amount_cents: number; status: string; flag: string | null; available_at: string | null; created_at: string; ref_org_id: string | null; ref_name: string | null };
const REFERRAL_FLAG: Record<string, string> = { monthly_cap: "Aylık sınır", duplicate_platform: "Aynı işletme başka hesapta", refunded: "Ödeme iade edildi", admin: "Yönetim iptali" };
const REFERRAL_STATUS: Record<string, { label: string; tone: "success" | "warning" | "danger" | "neutral" }> = { pending: { label: "Bekliyor", tone: "warning" }, active: { label: "Verildi", tone: "success" }, revoked: { label: "İptal", tone: "danger" }, expired: { label: "Süresi doldu", tone: "neutral" } };

/** Davet ödülleri: kural ihlali şüphesi (işaretli) ve bekleyen ödüller incelenir; geri alma bekleyeni iptal eder, verilmişse kalan krediyi düşer. */
function Referrals() {
  const { can } = useAdmin();
  const [filter, setFilter] = useState<"flagged" | "pending" | "all">("flagged");
  const list = useAdminQuery<{ items: ReferralGrant[] }>(`referrals?filter=${filter}`);
  const { busy, run } = useAdminAction();
  const writable = can("billing.write");
  const revoke = async (grant: ReferralGrant) => { if (await run(() => adminFetch(`referrals/${grant.id}/revoke`, { method: "POST", body: {} }), "Ödül geri alındı.")) list.reload(); };
  return (
    <div className={styles.page}>
      <PageHeader title="Davet ödülleri" description="Kayıt + ilk entegrasyon 1 $ + 1 $, paket satın alma 10 $. Ödüller 14 gün bekler; şüpheli olanları buradan geri alın." actions={<SegmentedControl value={filter} onValueChange={setFilter} ariaLabel="Filtre" options={[{ value: "flagged", label: "İşaretli" }, { value: "pending", label: "Bekleyen" }, { value: "all", label: "Tümü" }]} />} />
      <LoadState loading={list.loading} error={list.error} onRetry={list.reload} empty={!list.data}>
        {list.data ? (
          <Panel title={`${list.data.items.length} ödül`}>
            <DataTable label="Davet ödülleri" empty="Bu filtrede ödül yok." columns={[
              { key: "org", label: "Alan işletme", width: "minmax(160px, 1.2fr)" }, { key: "ref", label: "İlgili işletme", width: "minmax(140px, 1fr)", hideOnMobile: true },
              { key: "kind", label: "Tür", width: "130px" }, { key: "amount", label: "Tutar", width: "80px", align: "end" }, { key: "status", label: "Durum", width: "minmax(150px, 1fr)" }, { key: "action", label: "", width: "110px", align: "end" },
            ]} rows={list.data.items.map((grant) => {
              const status = REFERRAL_STATUS[grant.status] ?? REFERRAL_STATUS.expired;
              return { id: grant.id, cells: {
                org: <CellTitle title={<Link href={`/admin/organizations/${grant.org_id}`}>{grant.org_name ?? grant.org_id}</Link>} meta={relative(grant.created_at)} />,
                ref: grant.ref_org_id ? <Link href={`/admin/organizations/${grant.ref_org_id}`}>{grant.ref_name ?? grant.ref_org_id}</Link> : <span className={styles.muted}>—</span>,
                kind: <span>{grant.kind === "referral_signup" ? "Kayıt" : "Satın alma"}</span>,
                amount: <span className={styles.numeric}>{usd(grant.amount_cents)}</span>,
                status: <span className={styles.actionsRow}><Chip tone={status.tone} dot>{status.label}</Chip>{grant.flag ? <small className={styles.muted}>{REFERRAL_FLAG[grant.flag] ?? grant.flag}</small> : null}</span>,
                action: writable && (grant.status === "pending" || grant.status === "active") ? <Button variant="outline" size="sm" onClick={() => void revoke(grant)} disabled={busy}>Geri al</Button> : null,
              } };
            })} />
          </Panel>
        ) : null}
      </LoadState>
    </div>
  );
}

function Coupons() {
  const { can } = useAdmin();
  const list = useAdminQuery<{ items: Coupon[]; recent: Redemption[] }>("coupons");
  const [creating, setCreating] = useState(false);
  const { busy, run } = useAdminAction();
  const writable = can("billing.write");
  const [now] = useState(() => Date.now());
  const toggle = async (coupon: Coupon, active: boolean) => { if (await run(() => adminFetch(`coupons/${coupon.code}`, { method: "PATCH", body: { active } }), active ? `${coupon.code} etkinleştirildi.` : `${coupon.code} durduruldu.`)) list.reload(); };
  return (
    <div className={styles.page}>
      <PageHeader title="Kuponlar" description="İndirim kodları. Kupon işletme ayrıntısından uygulanır; MRR düşer ve gelir hareketi olarak kaydedilir." actions={writable ? <Button onClick={() => setCreating(true)}><Plus size={16} aria-hidden="true" />Yeni kupon</Button> : undefined} />
      <LoadState loading={list.loading} error={list.error} onRetry={list.reload} empty={!list.data}>
        {list.data ? (
          <div className={styles.page}>
            <Panel title={list.data.items.length ? `${list.data.items.length} kupon` : "Kuponlar"}>
              <DataTable label="Kuponlar" empty="Henüz kupon yok. Yeni kupon ile indirim kodu oluşturun; kupon işletme ayrıntısından uygulanır." columns={[
                { key: "code", label: "Kod", width: "minmax(170px, 1.2fr)" }, { key: "discount", label: "İndirim", width: "110px" }, { key: "plans", label: "Paketler", width: "minmax(120px, 1fr)", hideOnMobile: true },
                { key: "usage", label: "Kullanım", width: "110px", align: "end" }, { key: "total", label: "Toplam indirim", width: "120px", align: "end", hideOnMobile: true }, { key: "expires", label: "Son kullanma", width: "120px", hideOnMobile: true }, { key: "active", label: "Durum", width: "120px", align: "end" },
              ]} rows={list.data.items.map((coupon) => {
                const expired = Boolean(coupon.expires_at && Date.parse(coupon.expires_at) < now);
                return { id: coupon.code, cells: {
                  code: <CellTitle title={<span className={styles.monoRow}>{coupon.code}</span>} meta={coupon.description} />,
                  discount: <span className={styles.strong}>{discountLabel(coupon)}<small className={styles.muted}> · {durationLabel(coupon)}</small></span>,
                  plans: <span className={styles.muted}>{coupon.plans === "all" ? "Tümü" : coupon.plans.split(",").map((plan) => PLAN_LABELS[plan as PlanKey] ?? plan).join(", ")}</span>,
                  usage: <span className={styles.numeric}>{num(coupon.redemptions)}{coupon.max_redemptions ? ` / ${num(coupon.max_redemptions)}` : ""}</span>,
                  total: <span className={styles.numeric}>{usd(coupon.discount_total)}</span>,
                  expires: <span className={expired ? styles.danger : styles.muted}>{coupon.expires_at ? dateTime(coupon.expires_at, false) : "Yok"}</span>,
                  active: writable ? <span className={styles.actionsRow}><Switch checked={Boolean(coupon.active)} onCheckedChange={(value) => toggle(coupon, value)} label={`${coupon.code} kuponu`} disabled={busy} /></span> : <Chip tone={coupon.active ? "success" : "neutral"} dot>{coupon.active ? "Aktif" : "Pasif"}</Chip>,
                } };
              })} />
            </Panel>
            <Panel title="Son kullanımlar">
              <ul className={styles.attentionList}>{list.data.recent.length ? list.data.recent.map((row) => <li key={row.id}><span><Link href={`/admin/organizations/${row.org_id}`}>{row.org_name}</Link><small className={styles.muted}> · {row.code} · {row.created_by}</small></span><span className={styles.muted}>−{usd(row.discount_cents)}/ay · {relative(row.created_at)}</span></li>) : <li><span className={styles.muted}>Henüz bir işletmeye kupon uygulanmadı.</span></li>}</ul>
            </Panel>
          </div>
        ) : null}
      </LoadState>
      <CreateCouponDialog open={creating} onClose={() => setCreating(false)} onCreated={() => { setCreating(false); list.reload(); }} />
    </div>
  );
}

function CreateCouponDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const empty = { code: "", description: "", kind: "percent" as "percent" | "amount", value: "20", duration: "once", months: "3", max: "", plans: [] as string[], expires: "" };
  const [form, setForm] = useState(empty);
  const { busy, run } = useAdminAction();
  const amountCents = form.kind === "amount" ? parseUsdToCents(form.value) : Number(form.value);
  const codeOk = /^[A-Za-z0-9][A-Za-z0-9_-]{2,23}$/.test(form.code);
  const valueOk = Boolean(amountCents && amountCents > 0 && (form.kind !== "percent" || amountCents <= 100));
  const valid = codeOk && form.description.trim() && valueOk;
  const submit = async () => {
    const body = { code: form.code, description: form.description, kind: form.kind, value: amountCents, duration: form.duration, durationMonths: form.duration === "repeating" ? Number(form.months) : undefined, maxRedemptions: form.max || null, plans: form.plans, expiresAt: form.expires ? new Date(`${form.expires}T23:59:00`).toISOString() : null };
    if (await run(() => adminFetch("coupons", { method: "POST", body }), `${form.code.toUpperCase()} oluşturuldu.`)) { setForm(empty); onCreated(); }
  };
  return (
    <AdminDialog open={open} onClose={onClose} title="Yeni kupon" size="lg" footer={<><Button variant="outline" onClick={onClose}>Vazgeç</Button><Button onClick={submit} disabled={busy || !valid}>Oluştur</Button></>}>
      <div className={styles.formGrid}>
        <Field label="Kod" htmlFor="coupon-code" required hint="3–24 karakter; büyük harfe çevrilir" error={form.code && !codeOk ? "Harf veya rakamla başlayan 3–24 karakter: harf, rakam, - ve _." : null}><Input id="coupon-code" value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value.toUpperCase().replace(/\s/g, "") })} className={styles.monoInput} /></Field>
        <Field label="Açıklama" htmlFor="coupon-desc" required><Input id="coupon-desc" value={form.description} maxLength={160} onChange={(event) => setForm({ ...form, description: event.target.value })} /></Field>
        <Field label="İndirim türü"><SegmentedControl value={form.kind} onValueChange={(value) => setForm({ ...form, kind: value, value: value === "percent" ? "20" : "10,00" })} ariaLabel="İndirim türü" options={[{ value: "percent", label: "Yüzde" }, { value: "amount", label: "Sabit tutar" }]} /></Field>
        <Field label={form.kind === "percent" ? "Yüzde (1–100)" : "Tutar (USD)"} htmlFor="coupon-value" required error={form.value && !valueOk ? (form.kind === "percent" ? "1 ile 100 arasında bir yüzde girin." : "Sıfırdan büyük bir tutar girin (ör. 10,00).") : null}><Input id="coupon-value" inputMode="decimal" value={form.value} onChange={(event) => setForm({ ...form, value: event.target.value })} /></Field>
        <Field label="Süre"><UnifiedSelect value={form.duration} onValueChange={(value) => setForm({ ...form, duration: value })} ariaLabel="Süre" options={[{ value: "once", label: "Tek sefer" }, { value: "repeating", label: "Belirli ay sayısı" }, { value: "forever", label: "Süresiz" }]} /></Field>
        {form.duration === "repeating" ? <Field label="Ay sayısı" htmlFor="coupon-months"><Input id="coupon-months" type="number" min={1} max={36} value={form.months} onChange={(event) => setForm({ ...form, months: event.target.value })} /></Field> : <span />}
        <Field label="Kullanım sınırı (boş = sınırsız)" htmlFor="coupon-max"><Input id="coupon-max" type="number" min={1} value={form.max} onChange={(event) => setForm({ ...form, max: event.target.value })} /></Field>
        <Field label="Son kullanma (isteğe bağlı)" htmlFor="coupon-expires"><Input id="coupon-expires" type="date" value={form.expires} onChange={(event) => setForm({ ...form, expires: event.target.value })} /></Field>
        <Field label="Geçerli paketler (boş = tümü)" wide>
          <span className={styles.actionsRow} role="group" aria-label="Geçerli paketler">{PLAN_KEYS.filter((key) => key !== "trial").map((key) => { const on = form.plans.includes(key); return <ToggleChip key={key} onClick={() => setForm({ ...form, plans: on ? form.plans.filter((plan) => plan !== key) : [...form.plans, key] })} active={on}>{PLAN_LABELS[key]}</ToggleChip>; })}</span>
        </Field>
      </div>
    </AdminDialog>
  );
}
