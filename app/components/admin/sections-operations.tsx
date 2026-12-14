"use client";

import Link from "next/link";
import { useState } from "react";
import { BrandLogo, brandForName } from "@/components/ui/brand-logo";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { PageHeader } from "@/components/ui/page-header";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Textarea } from "@/components/ui/textarea";
import { UnifiedSelect } from "@/components/ui/controls";
import { ORG_STATUS_LABELS, rolesWith, PLAN_LABELS, TICKET_CATEGORY_LABELS, TICKET_PRIORITY_LABELS, TICKET_STATUS_LABELS, type OrgStatus, type PlanKey } from "@/lib/admin/permissions";
import { aiFeatureLabel, providerLabel } from "@/lib/admin/labels";
import { cn } from "@/lib/utils";
import { CellTitle, DataTable, Grid, KeyValueList, Meter, Panel, StatStrip, Toolbar } from "../workspace-kit";
import { AdminDrawer, ExportButton, Field, EmptyNote, LoadState, dayLabel, MiniBars, Pager, StatusChip, adminFetch, dateTime, kpiTone, num, relative, tokens, useAdmin, useAdminAction, useAdminQuery } from "./admin-kit";
import { useDebounced } from "./sections-customers";
import styles from "./admin.module.css";

export default function Operations({ section, detailId }: { section: "ai" | "integrations" | "tickets"; detailId: string | null }) {
  if (section === "ai") return <AiUsage />;
  if (section === "integrations") return <Integrations />;
  return <Tickets detailId={detailId} />;
}

/* ------------------------------------------------------------- AI kullanımı */

type AiFeatureRow = { feature: string; label: string; requests: number; cost: number; tokens: number };
type AiUserRow = { user_key: string; name: string | null; email: string; org_id: string | null; org_name: string | null; requests: number; assistant: number; support: number; reply: number; tokens: number; cost: number; actual: number | null; last_at: string };
type AiRecent = { id: string; created_at: string; feature: string; model: string; service_tier: string; input_tokens: number; cached_tokens?: number; output_tokens: number; cost_micros: number; latency_ms: number; status: string; error_code?: string | null; user_email?: string; org_name?: string | null };
type AiData = {
  days: number; model: string; dailyLimit: number; todayRequests: number; prices: Record<string, number>; ratio: number | null;
  totals: { requests: number; input_tokens: number; cached_tokens: number; output_tokens: number; reasoning_tokens: number; cost: number; errors: number; latency: number; flex: number; users: number; orgs: number } | null;
  daily: { day: string; requests: number; cost: number; assistant: number; support: number; reply: number; errors: number }[];
  byFeature: AiFeatureRow[];
  byModel: { model: string; service_tier: string; requests: number; cost: number }[];
  topOrgs: { org_id: string; name: string; plan: PlanKey; mrr_cents: number; requests: number; cost: number; users: number }[];
  topUsers: AiUserRow[];
  recent: AiRecent[];
  nearQuota: { id: string; name: string; plan: PlanKey; ai_used: number; ai_quota: number; ai_bonus: number }[];
  openai: { configured: boolean; error: string | null; actual: number; lastFetchedAt: string | null; daily: { day: string; amount: number }[]; lineItems: { item: string; micros: number }[] };
};

const FEATURE_TONES: Record<string, string> = { assistant: "var(--feature-violet)", support: "var(--feature-teal)", reply: "var(--feature-amber)" };
const FEATURE_NAMES: Record<string, string> = { assistant: "Qualytiq AI", support: "Destek botu", reply: "AI yanıt" };
const featureName = (feature: string) => FEATURE_NAMES[feature] ?? aiFeatureLabel(feature);
/** Küçük tutarlar için 4 hane: tek istek genellikle bir sentin altındadır. */
const fineUsd = (micros: number | null | undefined) => `${((micros ?? 0) / 1_000_000).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: (micros ?? 0) < 1_000_000 ? 4 : 2 })} USD`;

/** Günlük tahmini maliyet (özelliğe göre yığılmış sütun) ve OpenAI gerçek maliyeti (kesikli çizgi). */
function CostChart({ days, daily, actual }: { days: number; daily: AiData["daily"]; actual: AiData["openai"]["daily"] }) {
  const [now] = useState(() => Date.now());
  const span = Array.from({ length: days }, (_, index) => new Date(now - (days - 1 - index) * 86_400_000).toISOString().slice(0, 10));
  const byDay = new Map(daily.map((row) => [row.day, row]));
  const actualByDay = new Map(actual.map((row) => [row.day, row.amount]));
  const max = Math.max(1, ...span.map((day) => Math.max(byDay.get(day)?.cost ?? 0, actualByDay.get(day) ?? 0)));
  const width = 720;
  const height = 200;
  const slot = width / span.length;
  const y = (value: number) => height - (value / max) * (height - 12);
  const line = actual.length ? span.map((day, index) => `${index ? "L" : "M"}${(index + 0.5) * slot},${y(actualByDay.get(day) ?? 0)}`).join(" ") : "";
  return (
    <div className={styles.costChart}>
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label={`Son ${days} günün günlük AI maliyeti`}>
        {[0.25, 0.5, 0.75].map((ratio) => <line key={ratio} x1={0} x2={width} y1={height - ratio * (height - 12)} y2={height - ratio * (height - 12)} className={styles.costGrid} />)}
        {span.map((day, index) => {
          const row = byDay.get(day);
          let top = height;
          return (
            <g key={day}>
              <title>{`${dayLabel(day)} · tahmini ${fineUsd(row?.cost)} · ${num(row?.requests ?? 0)} istek${actualByDay.has(day) ? ` · OpenAI ${fineUsd(actualByDay.get(day))}` : ""}`}</title>
              {(["assistant", "support", "reply"] as const).map((feature) => {
                const value = row?.[feature] ?? 0;
                if (!value) return null;
                const h = (value / max) * (height - 12);
                top -= h;
                return <rect key={feature} x={index * slot + slot * 0.18} width={slot * 0.64} y={top} height={h} rx={Math.min(3, slot * 0.2)} fill={FEATURE_TONES[feature]} />;
              })}
            </g>
          );
        })}
        {line ? <path d={line} className={styles.costLine} /> : null}
      </svg>
      <div className={styles.barsLegend}><span>{dayLabel(span[0])}</span><span>{dayLabel(span.at(-1) ?? span[0])}</span></div>
      <ul className={styles.costLegend}>
        {(["assistant", "support", "reply"] as const).map((feature) => <li key={feature}><i style={{ background: FEATURE_TONES[feature] }} />{FEATURE_NAMES[feature]} (tahmini)</li>)}
        {actual.length ? <li><i className={styles.costLegendLine} />OpenAI gerçek maliyet</li> : null}
      </ul>
    </div>
  );
}

function AiUsage() {
  const [days, setDays] = useState("30");
  const [userKey, setUserKey] = useState<string | null>(null);
  const { data, loading, error, reload } = useAdminQuery<AiData>(`ai-usage?days=${days}`);
  const { run, busy } = useAdminAction();
  const { can } = useAdmin();
  const totals = data?.totals;
  const estimated = totals?.cost ?? 0;
  const refresh = async () => { if (await run(() => adminFetch("ai-usage/refresh", { method: "POST", body: { days: Number(days) === 7 ? 30 : Number(days) } }), "OpenAI maliyetleri güncellendi.")) reload(); };
  const emptyRow = (key: string) => [{ id: "empty", cells: { [key]: <span className={styles.muted}>Kayıt yok</span> } }];
  return (
    <div className={styles.page}>
      <PageHeader title="AI kullanımı ve maliyet" description="Yapay zekâya giden her istek (yanıt motoru, Qualytiq AI, Qubi, analiz) kişi ve işletme bazında. OpenAI yönetici anahtarı bağlıysa gerçek harcamayla karşılaştırılır." actions={<>
        <SegmentedControl value={days} onValueChange={setDays} ariaLabel="Dönem" options={[{ value: "7", label: "7 gün" }, { value: "30", label: "30 gün" }, { value: "90", label: "90 gün" }]} />
        {data?.openai.configured && can("ai.write") ? <Button variant="outline" onClick={() => void refresh()} disabled={busy}>OpenAI&apos;dan güncelle</Button> : null}
      </>} />
      <LoadState loading={loading} error={error} onRetry={reload} empty={!data}>
        {data ? (
          <div className={styles.page}>
            <StatStrip label="AI maliyet özeti" items={[
              { label: "Tahmini maliyet", value: estimated / 1_000_000, decimals: 4, suffix: " USD", tone: "slate", detail: totals?.requests ? `İstek başına ${fineUsd(estimated / totals.requests)}` : "Henüz istek yok" },
              { label: "OpenAI gerçek maliyet", value: data.openai.actual / 1_000_000, decimals: 4, suffix: " USD", tone: "slate", detail: !data.openai.configured ? "OPENAI_ADMIN_KEY bağlı değil" : data.ratio !== null ? `Tahminin %${Math.round(data.ratio * 100)}'i · ${relative(data.openai.lastFetchedAt)}` : `Son güncelleme ${relative(data.openai.lastFetchedAt)}` },
              { label: "İstek", value: totals?.requests ?? 0, tone: data.dailyLimit && data.todayRequests >= data.dailyLimit * 0.9 ? "amber" : "slate", detail: `${num(totals?.users ?? 0)} kişi · ${num(totals?.orgs ?? 0)} işletme · bugün ${num(data.todayRequests)}/${num(data.dailyLimit)}` },
              { label: "Token", ...(() => { const total = (totals?.input_tokens ?? 0) + (totals?.output_tokens ?? 0); return total < 1000 ? { value: total } : { value: Math.round(total / 1000), suffix: " bin" }; })(), tone: "slate", detail: `Girdi ${tokens(totals?.input_tokens)} (önbellek ${tokens(totals?.cached_tokens)}) · çıktı ${tokens(totals?.output_tokens)}` },
            ]} />
            {data.openai.error ? <p className={styles.muted} role="alert">{data.openai.error}</p> : null}
            {!data.openai.configured ? <p className={styles.muted}>Gerçek maliyet OpenAI Costs API&apos;den okunur. OpenAI panelinde Settings → Admin keys&apos;den bir yönetici anahtarı oluşturup <code>OPENAI_ADMIN_KEY</code> olarak ekleyin (.env.local veya <code>wrangler secret put</code>); o zamana kadar maliyetler Ayarlar&apos;daki fiyatla tahmin edilir.</p> : null}
            <Panel title="Günlük maliyet" description={`Model ${data.model} · girdi ${data.prices.ai_price_input_per_mtok ?? "—"} / önbellek ${data.prices.ai_price_cached_per_mtok ?? "—"} / çıktı ${data.prices.ai_price_output_per_mtok ?? "—"} USD (1M token) · flex yarı fiyat`} action={<Link className={styles.linkButton} href="/admin/settings">Model, fiyat ve sınırlar</Link>}>
              {data.daily.length || data.openai.daily.length ? <CostChart days={data.days} daily={data.daily} actual={data.openai.daily} /> : <p className={styles.muted}>Bu dönemde AI isteği yok. Müşteriler Qualytiq AI, destek botu veya AI yanıt kullandıkça burada görünür.</p>}
            </Panel>
            <Grid columns="2">
              <Panel title="Özelliğe göre" description="Destek botu dahil her istek sayılır">
                <DataTable label="Özelliğe göre AI maliyeti" columns={[{ key: "feature", label: "Özellik", width: "minmax(140px, 1.4fr)" }, { key: "requests", label: "İstek", width: "64px", align: "end" }, { key: "cost", label: "Maliyet", width: "100px", align: "end" }, { key: "share", label: "Pay", width: "56px", align: "end" }]}
                  rows={data.byFeature.length ? data.byFeature.map((row) => ({ id: row.feature, cells: { feature: <span className={styles.inlineDot}><i style={{ background: FEATURE_TONES[row.feature] }} />{row.label}</span>, requests: <span className={styles.numeric}>{num(row.requests)}</span>, tokens: <span className={styles.muted}>{tokens(row.tokens)}</span>, cost: <span className={styles.strong}>{fineUsd(row.cost)}</span>, share: <span className={styles.numeric}>{estimated ? `%${Math.round((row.cost / estimated) * 100)}` : "—"}</span> } })) : emptyRow("feature")} />
              </Panel>
              <Panel title="Model ve katman" description="Flex %50 indirimlidir; kapasite yoksa standarda düşer">
                <DataTable label="Model ve hizmet katmanı" columns={[{ key: "model", label: "Model", width: "minmax(140px, 1.4fr)" }, { key: "tier", label: "Katman", width: "90px" }, { key: "requests", label: "İstek", width: "80px", align: "end" }, { key: "cost", label: "Maliyet", width: "120px", align: "end" }]}
                  rows={data.byModel.length ? data.byModel.map((row) => ({ id: `${row.model}-${row.service_tier}`, cells: { model: <code>{row.model}</code>, tier: row.service_tier === "flex" ? "Flex" : "Standart", requests: <span className={styles.numeric}>{num(row.requests)}</span>, cost: <span className={styles.strong}>{fineUsd(row.cost)}</span> } })) : emptyRow("model")} />
              </Panel>
            </Grid>
            <Panel title="Kişi başı maliyet" description={data.ratio !== null ? "Gerçek pay = kişinin tahmini maliyeti × (OpenAI gerçek toplamı ÷ tahmini toplam). Ayrıntı için satıra tıklayın." : "Ayrıntı için satıra tıklayın: günlük kullanım ve son istekler."}>
              {data.topUsers.length ? (
                <DataTable label="Kişi başı AI maliyeti" onRowClick={setUserKey} activeRow={userKey ?? undefined}
                  columns={[{ key: "user", label: "Kişi", width: "minmax(180px, 1.5fr)" }, { key: "org", label: "İşletme", width: "minmax(130px, 1fr)", hideOnMobile: true }, { key: "mix", label: "AI · Destek · Yanıt", width: "140px", align: "end", hideOnMobile: true }, { key: "tokens", label: "Token", width: "90px", align: "end", hideOnMobile: true }, { key: "cost", label: "Tahmini", width: "110px", align: "end" }, { key: "actual", label: "Gerçek pay", width: "110px", align: "end" }, { key: "last", label: "Son istek", width: "110px", hideOnMobile: true }]}
                  rows={data.topUsers.map((row) => ({ id: row.user_key, cells: {
                    user: <CellTitle title={row.user_key === "anon" ? "Kimliksiz ziyaretçiler" : row.name || row.email || "Adsız kullanıcı"} meta={row.user_key === "anon" ? "Panel kaydı olmadan destek sohbeti" : row.email || "E-posta yok"} />,
                    org: row.org_id ? <Link className={styles.linkButton} href={`/admin/organizations/${row.org_id}`} onClick={(event) => event.stopPropagation()}>{row.org_name}</Link> : <span className={styles.muted}>—</span>,
                    mix: <span className={styles.numeric}>{num(row.assistant)} · {num(row.support)} · {num(row.reply)}</span>,
                    tokens: <span className={styles.muted}>{tokens(row.tokens)}</span>,
                    cost: <span className={styles.strong}>{fineUsd(row.cost)}</span>,
                    actual: <span className={styles.numeric}>{row.actual === null ? "—" : fineUsd(row.actual)}</span>,
                    last: <span className={styles.muted}>{relative(row.last_at)}</span>,
                  } }))} />
              ) : <EmptyNote>Bu dönemde kişi bazında AI isteği yok.</EmptyNote>}
            </Panel>
            <Grid columns="wide">
              <Panel title="İşletme başı maliyet" description="MRR içindeki AI payı kârlılığı gösterir">
                {data.topOrgs.length ? <DataTable label="İşletme başı AI maliyeti" columns={[{ key: "name", label: "İşletme", width: "minmax(170px, 1.4fr)" }, { key: "users", label: "Kişi", width: "60px", align: "end", hideOnMobile: true }, { key: "requests", label: "İstek", width: "80px", align: "end" }, { key: "cost", label: "Maliyet", width: "110px", align: "end" }, { key: "share", label: "MRR payı", width: "90px", align: "end", hideOnMobile: true }]}
                  rows={data.topOrgs.map((row) => ({ id: row.org_id, cells: { name: <CellTitle title={<Link className={styles.linkButton} href={`/admin/organizations/${row.org_id}`}>{row.name}</Link>} meta={PLAN_LABELS[row.plan] ?? row.plan} />, users: <span className={styles.numeric}>{num(row.users)}</span>, requests: <span className={styles.numeric}>{num(row.requests)}</span>, cost: <span className={styles.strong}>{fineUsd(row.cost)}</span>, share: <span className={styles.numeric}>{row.mrr_cents ? `%${((row.cost / 10_000) / row.mrr_cents * 100 * (30 / data.days)).toLocaleString("tr-TR", { maximumFractionDigits: 1 })}` : "Deneme"}</span> } }))} /> : <p className={styles.muted}>Henüz işletmeye bağlı AI isteği yok.</p>}
              </Panel>
              <Panel title="Kotasına yaklaşanlar" description="AI yanıt hakkının %80'i ve üzeri">
                <ul className={styles.attentionList}>{data.nearQuota.length ? data.nearQuota.map((org) => { const quota = org.ai_quota + org.ai_bonus; const share = quota ? (org.ai_used / quota) * 100 : 0; return <li key={org.id} style={{ display: "grid", gap: 6, paddingBlock: 10 }}><span className={styles.spread}><Link href={`/admin/organizations/${org.id}`}>{org.name}</Link><span className={styles.muted}>{num(org.ai_used)} / {num(quota)}</span></span><Meter value={Math.min(100, share)} tone={share >= 95 ? "danger" : "warning"} label={`Kota kullanımı yüzde ${Math.round(share)}`} /></li>; }) : <li><span className={styles.muted}>Kotasına yaklaşan işletme yok.</span></li>}</ul>
              </Panel>
            </Grid>
            <Panel title="Son istekler" description={`Hata ${num(totals?.errors ?? 0)} · ortalama gecikme ${num(Math.round(totals?.latency ?? 0))} ms`}>
              {data.recent.length ? <DataTable label="Son AI istekleri" columns={[{ key: "time", label: "Zaman", width: "110px" }, { key: "who", label: "Kişi", width: "minmax(150px, 1.2fr)" }, { key: "feature", label: "Özellik", width: "160px", hideOnMobile: true }, { key: "tokens", label: "Girdi / çıktı", width: "120px", align: "end", hideOnMobile: true }, { key: "cost", label: "Maliyet", width: "110px", align: "end" }, { key: "status", label: "Durum", width: "90px" }]}
                rows={data.recent.map((row) => ({ id: row.id, cells: { time: <span className={styles.muted}>{relative(row.created_at)}</span>, who: <CellTitle title={row.user_email === "site-canli-deneme" ? "Site ziyaretçisi" : row.user_email || "Kimliksiz ziyaretçi"} meta={row.org_name ?? undefined} />, feature: featureName(row.feature), tokens: <span className={styles.numeric}>{num(row.input_tokens)} / {num(row.output_tokens)}</span>, cost: <span className={styles.strong}>{fineUsd(row.cost_micros)}</span>, status: row.status === "ok" ? <StatusChip value="active" label={`${num(row.latency_ms)} ms`} /> : <StatusChip value="failed" label="Hata" /> } }))} /> : <p className={styles.muted}>Henüz istek yok.</p>}
            </Panel>
            {data.openai.configured ? (
              <Panel title="OpenAI fatura kalemleri" description={data.openai.configured ? `Costs API · ${relative(data.openai.lastFetchedAt)}` : "Bağlı değil"}>
                {data.openai.lineItems.length ? <KeyValueList items={data.openai.lineItems.slice(0, 8).map((row) => ({ label: row.item, value: fineUsd(row.micros) }))} /> : <p className={styles.muted}>{data.openai.configured ? "Bu dönemde OpenAI harcaması yok." : "Yönetici anahtarı eklendiğinde OpenAI faturasının kalemleri burada görünür."}</p>}
              </Panel>
            ) : null}
          </div>
        ) : null}
      </LoadState>
      <AiUserDrawer userKey={userKey} days={days} onClose={() => setUserKey(null)} />
    </div>
  );
}

type AiUserData = { user: { id: string; name: string; email: string; role: string; status: string; org_id: string; org_name: string | null; plan: PlanKey | null } | null; anon: boolean; daily: { day: string; requests: number; cost: number }[]; features: { feature: string; label: string; requests: number; input_tokens: number; output_tokens: number; cost: number }[]; recent: AiRecent[] };

function AiUserDrawer({ userKey, days, onClose }: { userKey: string | null; days: string; onClose: () => void }) {
  const { data, loading, error, reload } = useAdminQuery<AiUserData>(userKey ? `ai-usage/users/${encodeURIComponent(userKey)}?days=${days}` : null);
  const total = data?.features.reduce((sum, row) => sum + row.cost, 0) ?? 0;
  const labels = data?.daily.map((row, index, list) => (index === 0 || index === list.length - 1 ? dayLabel(row.day) : "")) ?? [];
  return (
    <AdminDrawer open={Boolean(userKey)} label="Kişi AI kullanımı" title={data?.anon ? "Kimliksiz ziyaretçiler" : data?.user?.name || data?.user?.email || "Kullanıcı"} subtitle={data?.user ? <>{data.user.email} · {data.user.org_name ?? "—"}{data.user.plan ? ` · ${PLAN_LABELS[data.user.plan]}` : ""}</> : null} onClose={onClose} wide>
      <LoadState loading={loading} error={error} onRetry={reload} empty={!data}>
        {data ? (
          <div className={styles.page}>
            <KeyValueList items={[{ label: `Son ${days} gün maliyet`, value: fineUsd(total) }, { label: "İstek", value: num(data.features.reduce((sum, row) => sum + row.requests, 0)) }, ...data.features.map((row) => ({ label: row.label, value: `${num(row.requests)} istek · ${fineUsd(row.cost)}` }))]} />
            {data.daily.length ? <MiniBars ariaLabel="Günlük maliyet" values={data.daily.map((row) => row.cost / 1_000_000)} labels={labels} format={(value) => `${value.toLocaleString("tr-TR", { maximumFractionDigits: 4 })} USD`} /> : null}
            {data.user ? <Link className={styles.linkButton} href={`/admin/users?query=${encodeURIComponent(data.user.email)}`}>Kullanıcı kaydını aç</Link> : null}
            <DataTable label="Kişinin son istekleri" empty="Bu dönemde bu kişinin isteği yok." columns={[{ key: "time", label: "Zaman", width: "130px" }, { key: "feature", label: "Özellik", width: "110px" }, { key: "tokens", label: "Girdi / çıktı", width: "minmax(110px, 1fr)", align: "end" }, { key: "cost", label: "Maliyet", width: "110px", align: "end" }]}
              rows={data.recent.map((row) => ({ id: row.id, cells: { time: <span className={styles.muted}>{dateTime(row.created_at)}</span>, feature: featureName(row.feature), tokens: <span className={styles.numeric}>{num(row.input_tokens)} / {num(row.output_tokens)}</span>, cost: <span className={styles.strong}>{fineUsd(row.cost_micros)}</span> } }))} />
          </div>
        ) : null}
      </LoadState>
    </AdminDrawer>
  );
}

/* ------------------------------------------------------------ Entegrasyonlar */

type Connection = { id: string; org_id: string; org_name: string; provider: string; status: string; last_sync_at: string | null; error: string | null; sync_count: number };

function Integrations() {
  const { can } = useAdmin();
  const [status, setStatus] = useState("all");
  const [provider, setProvider] = useState("all");
  const list = useAdminQuery<{ items: Connection[]; summary: { provider: string; status: string; count: number }[] }>(`integrations?status=${status}&provider=${encodeURIComponent(provider)}`);
  const { busy, run } = useAdminAction();
  const providers = Array.from(new Set((list.data?.summary ?? []).map((row) => row.provider))).sort();
  const act = async (id: string, type: string) => { if (await run(() => adminFetch<{ message: string }>(`integrations/${id}/actions`, { method: "POST", body: { type } }))) list.reload(); };
  return (
    <div className={styles.page}>
      <PageHeader title="Entegrasyon sağlığı" description="Tüm işletmelerin platform bağlantıları; hatalı bağlantıları yeniden deneyin veya kapatın." />
      {list.data && providers.length ? (
        // Platform başına tek satır: ayrı kartlar yerine tek panelde bağlı / hatalı / kapalı sayıları.
        <Panel title="Platformlar" description="Silinmemiş işletmelerin bağlantıları">
          <ul className={styles.attentionList}>
            {providers.map((name) => {
              const count = (value: string) => list.data!.summary.find((row) => row.provider === name && row.status === value)?.count ?? 0;
              const brand = brandForName(name);
              return (
                <li key={name}>
                  <button type="button" className={styles.linkButton} style={{ display: "inline-flex", alignItems: "center", gap: 8 }} onClick={() => setProvider(name)} aria-pressed={provider === name}>{brand ? <BrandLogo brand={brand} size={18} /> : null}{providerLabel(name)}</button>
                  <span className={styles.muted}><b className={styles.strong}>{count("connected")}</b> bağlı · {count("error") ? <b className={styles.danger}>{count("error")} hatalı</b> : "0 hatalı"} · {count("stale") ? <>{count("stale")} okuma yok · </> : null}{count("disabled")} kapalı</span>
                </li>
              );
            })}
          </ul>
        </Panel>
      ) : null}
      <Panel title="Bağlantılar" description="Hatalılar üstte">
        <Toolbar>
          <UnifiedSelect value={status} onValueChange={setStatus} ariaLabel="Durum" options={[{ value: "all", label: "Tüm durumlar" }, { value: "error", label: "Hatalı" }, { value: "stale", label: "Okuma yok" }, { value: "connected", label: "Bağlı" }, { value: "disabled", label: "Kapalı" }]} />
          <UnifiedSelect value={provider} onValueChange={setProvider} ariaLabel="Platform" options={[{ value: "all", label: "Tüm platformlar" }, ...providers.map((value) => ({ value, label: providerLabel(value) }))]} />
        </Toolbar>
        <LoadState loading={list.loading} error={list.error} onRetry={list.reload} empty={!list.data}>
          <DataTable label="Entegrasyon bağlantıları" empty="Bu süzgeçle eşleşen bağlantı yok. Aramayı ya da süzgeci değiştirin." columns={[{ key: "provider", label: "Platform", width: "minmax(210px, 1.1fr)" }, { key: "org", label: "İşletme", width: "minmax(160px, 1.1fr)" }, { key: "status", label: "Durum", width: "110px" }, { key: "sync", label: "Son senkron", width: "120px", hideOnMobile: true }, { key: "error", label: "Hata", width: "minmax(160px, 1.4fr)", hideOnMobile: true }, { key: "actions", label: <span className="sr-only">İşlemler</span>, width: "minmax(150px, auto)", align: "end" }]}
            rows={(list.data?.items ?? []).map((row) => {
              const brand = brandForName(row.provider);
              return { id: row.id, cells: {
                provider: <span className={styles.strong} style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>{brand ? <BrandLogo brand={brand} size={16} /> : null}{providerLabel(row.provider)}</span>,
                org: <Link className={styles.linkButton} href={`/admin/organizations/${row.org_id}`}>{row.org_name}</Link>,
                status: <StatusChip value={row.status} label={row.status === "connected" ? "Bağlı" : row.status === "error" ? "Hata" : row.status === "stale" ? "Okuma yok" : "Kapalı"} />,
                sync: <span className={styles.muted}>{relative(row.last_sync_at)}</span>,
                error: <span className={row.error ? styles.danger : styles.muted}>{row.error ?? "—"}</span>,
                actions: can("integrations.write") ? <span className={styles.actionsRow}>{row.status === "error" || row.status === "stale" ? <Button variant="outline" onClick={() => act(row.id, "retry")} disabled={busy}>Yeniden dene</Button> : null}{row.status === "disabled" ? <Button variant="ghost" onClick={() => act(row.id, "enable")} disabled={busy}>Aç</Button> : <Button variant="ghost" onClick={() => act(row.id, "disable")} disabled={busy}>Kapat</Button>}</span> : null,
              } };
            })} />
        </LoadState>
      </Panel>
    </div>
  );
}

/* ------------------------------------------------------------ Destek talepleri */

type Ticket = { id: string; number: number; org_id: string; org_name: string; org_plan: PlanKey; requester_email: string; subject: string; category: string; priority: string; status: string; assignee_id: string | null; assignee_name: string | null; created_at: string; updated_at: string; message_count: number };

function Tickets({ detailId }: { detailId: string | null }) {
  const { navigate } = useAdmin();
  const [status, setStatus] = useState("active");
  const [priority, setPriority] = useState("all");
  const [mine, setMine] = useState(false);
  const [search, setSearch] = useState(() => (typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("query") ?? ""));
  const [page, setPage] = useState(1);
  const query = useDebounced(search);
  const params = new URLSearchParams({ page: String(page), status, priority, ...(mine ? { mine: "1" } : {}), ...(query ? { query } : {}) });
  const list = useAdminQuery<{ items: Ticket[]; total: number; page: number; pageSize: number; counts: { status: string; count: number }[] }>(`tickets?${params}`);
  const count = (key: string) => list.data?.counts.find((row) => row.status === key)?.count ?? 0;
  return (
    <div className={styles.page}>
      <PageHeader title="Destek talepleri" description="Müşteri talepleri; öncelik, atama, yanıt ve iç notlar. Yanıtlar talebi “müşteri bekleniyor” durumuna alır." actions={<ExportButton resource="tickets" query={`${params}`} />} />
      <StatStrip label="Talep durumu" items={[{ label: "Açık", value: count("open"), tone: kpiTone(count("open"), { warn: 1 }) }, { label: "Müşteri bekleniyor", value: count("pending"), tone: "slate" }, { label: "Çözüldü", value: count("resolved"), tone: "slate" }, { label: "Kapandı", value: count("closed"), tone: "slate" }]} />
      <Panel title={list.data ? `${num(list.data.total)} talep` : "Talepler"} description="Acil ve yüksek öncelikliler üstte">
        <Toolbar>
          <SearchField value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Konu, işletme, e-posta veya #numara" label="Taleplerde ara" />
          <UnifiedSelect value={status} onValueChange={(value) => { setStatus(value); setPage(1); }} ariaLabel="Durum" options={[{ value: "active", label: "Açık + bekleyen" }, { value: "all", label: "Tümü" }, ...Object.entries(TICKET_STATUS_LABELS).map(([value, label]) => ({ value, label }))]} />
          <UnifiedSelect value={priority} onValueChange={(value) => { setPriority(value); setPage(1); }} ariaLabel="Öncelik" options={[{ value: "all", label: "Tüm öncelikler" }, ...Object.entries(TICKET_PRIORITY_LABELS).map(([value, label]) => ({ value, label }))]} />
          <span className={styles.actionsRow}><Checkbox id="tickets-mine" checked={mine} onCheckedChange={(value) => { setMine(value === true); setPage(1); }} /><label htmlFor="tickets-mine" className={styles.muted}>Bana atananlar</label></span>
        </Toolbar>
        <LoadState loading={list.loading} error={list.error} onRetry={list.reload} empty={!list.data}>
          <DataTable label="Destek talepleri" empty="Bu süzgeçle eşleşen talep yok. Aramayı ya da süzgeci değiştirin." onRowClick={(id) => navigate(`tickets/${id}`)} activeRow={detailId ?? undefined}
            columns={[{ key: "subject", label: "Talep", width: "minmax(220px, 2fr)" }, { key: "priority", label: "Öncelik", width: "100px" }, { key: "status", label: "Durum", width: "150px" }, { key: "assignee", label: "Atanan", width: "minmax(110px, 0.8fr)", hideOnMobile: true }, { key: "updated", label: "Güncelleme", width: "110px", align: "end", hideOnMobile: true }]}
            rows={(list.data?.items ?? []).map((ticket) => ({ id: ticket.id, cells: {
              subject: <CellTitle title={`#${ticket.number} ${ticket.subject}`} meta={`${ticket.org_name} · ${PLAN_LABELS[ticket.org_plan] ?? ticket.org_plan} · ${TICKET_CATEGORY_LABELS[ticket.category] ?? ticket.category} · ${ticket.message_count} mesaj`} />,
              priority: <StatusChip value={ticket.priority} label={TICKET_PRIORITY_LABELS[ticket.priority] ?? ticket.priority} />,
              status: <StatusChip value={ticket.status} label={TICKET_STATUS_LABELS[ticket.status] ?? ticket.status} />,
              assignee: <span className={styles.muted}>{ticket.assignee_name ?? "Atanmamış"}</span>,
              updated: <span className={styles.muted}>{relative(ticket.updated_at)}</span>,
            } }))} />
          {list.data ? <Pager page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} /> : null}
        </LoadState>
      </Panel>
      <TicketDrawer id={detailId} onClose={() => navigate("tickets")} onChanged={list.reload} />
    </div>
  );
}

type TicketDetail = { ticket: Ticket & { org_status: string }; messages: { id: string; author: string; author_type: string; body: string; created_at: string }[]; admins: { id: string; name: string; role: string }[] };

/** Destek talebi ayrıntısı: ortak AdminDrawer (odak taşıma, odak tuzağı, Escape, odağı geri verme). */
function TicketDrawer({ id, onClose, onChanged }: { id: string | null; onClose: () => void; onChanged: () => void }) {
  const { can } = useAdmin();
  const detail = useAdminQuery<TicketDetail>(id ? `tickets/${id}` : null);
  const { busy, run } = useAdminAction();
  const [reply, setReply] = useState("");
  const [internal, setInternal] = useState(false);
  const refresh = () => { detail.reload(); onChanged(); };
  const patch = async (body: Record<string, unknown>) => { if (await run(() => adminFetch(`tickets/${id}`, { method: "PATCH", body }), "Talep güncellendi.")) refresh(); };
  const send = async () => {
    if (await run(() => adminFetch(`tickets/${id}/messages`, { method: "POST", body: { body: reply, internal } }), internal ? "İç not eklendi." : "Yanıt kaydedildi.")) { setReply(""); setInternal(false); refresh(); }
  };
  const ticket = detail.data?.ticket;
  const writable = can("tickets.write");
  return (
    <AdminDrawer open={Boolean(id)} label="Destek talebi" onClose={onClose} title={ticket ? `#${ticket.number} ${ticket.subject}` : "Yükleniyor…"}
      subtitle={ticket ? <><Link className={styles.linkButton} href={`/admin/organizations/${ticket.org_id}`}>{ticket.org_name}</Link><span>· {ticket.requester_email} · {TICKET_CATEGORY_LABELS[ticket.category] ?? ticket.category} · {dateTime(ticket.created_at)}</span></> : undefined}>
              <LoadState loading={detail.loading} error={detail.error} onRetry={detail.reload} empty={!detail.data}>
                {ticket && detail.data ? (
                  <div className={styles.page}>
                    <Panel>
                      <div className={styles.formGrid} style={{ gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))" }}>
                        <Field label="Durum"><UnifiedSelect value={ticket.status} onValueChange={(value) => patch({ status: value })} ariaLabel="Durum" disabled={!writable || busy} options={Object.entries(TICKET_STATUS_LABELS).map(([value, label]) => ({ value, label }))} /></Field>
                        <Field label="Öncelik"><UnifiedSelect value={ticket.priority} onValueChange={(value) => patch({ priority: value })} ariaLabel="Öncelik" disabled={!writable || busy} options={Object.entries(TICKET_PRIORITY_LABELS).map(([value, label]) => ({ value, label }))} /></Field>
                        <Field label="Atanan"><UnifiedSelect value={ticket.assignee_id ?? "none"} onValueChange={(value) => patch({ assigneeId: value === "none" ? null : value })} ariaLabel="Atanan yönetici" disabled={!writable || busy} options={[{ value: "none", label: "Atanmamış" }, ...detail.data.admins.map((admin) => ({ value: admin.id, label: admin.name }))]} /></Field>
                      </div>
                      {!writable ? <p className={styles.muted}>Salt okunur erişim: durum, öncelik ve atamayı {rolesWith("tickets.write")} rolü değiştirebilir.</p> : null}
                    </Panel>
                    <div className={styles.thread} aria-label="Mesajlar">
                      {detail.data.messages.map((message) => (
                        <article key={message.id} className={cn(styles.message, message.author_type === "admin" && styles.messageAdmin, message.author_type === "note" && styles.messageNote)}>
                          <header><strong>{message.author}{message.author_type === "note" ? " · iç not" : message.author_type === "admin" ? " · Qualytiq" : ""}</strong><time>{dateTime(message.created_at)}</time></header>
                          <p>{message.body}</p>
                        </article>
                      ))}
                    </div>
                    {writable ? (
                      <Panel title="Yanıt yaz">
                        <div className={styles.form}>
                          <Textarea aria-label="Yanıt" rows={4} value={reply} onChange={(event) => setReply(event.target.value)} maxLength={5000} placeholder={internal ? "Yalnız ekibin göreceği not…" : "Müşteriye yanıt…"} />
                          <div className={styles.spread}>
                            <span className={styles.actionsRow}><Checkbox id="ticket-internal" checked={internal} onCheckedChange={(value) => setInternal(value === true)} /><label htmlFor="ticket-internal" className={styles.muted}>İç not (müşteri görmez)</label></span>
                            <span className={styles.actionsRow}>
                              {ticket.status !== "resolved" ? <Button variant="outline" onClick={() => patch({ status: "resolved" })} disabled={busy}>Çözüldü olarak kapat</Button> : null}
                              <Button onClick={send} disabled={busy || !reply.trim()}>{internal ? "Notu kaydet" : "Yanıtı gönder"}</Button>
                            </span>
                          </div>
                          <p className={styles.muted}>Müşteriye gönderilen yanıtlar {ticket.requester_email} adresine de e-postalanır; iç notlar gönderilmez.</p>
                        </div>
                      </Panel>
                    ) : null}
                    <KeyValueList items={[{ label: "İşletme durumu", value: ORG_STATUS_LABELS[ticket.org_status as OrgStatus] ?? ticket.org_status }, { label: "Paket", value: PLAN_LABELS[ticket.org_plan] ?? ticket.org_plan }, { label: "Son güncelleme", value: relative(ticket.updated_at) }, { label: "Yanıt hedefi", value: ticket.org_plan === "pro" ? "12 saat" : ticket.org_plan === "growth" ? "24 saat" : ticket.org_plan === "enterprise" ? "SLA" : "48 saat" }]} />
                  </div>
                ) : null}
              </LoadState>
    </AdminDrawer>
  );
}
