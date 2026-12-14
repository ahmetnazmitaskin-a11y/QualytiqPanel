"use client";

import Link from "next/link";
import { Check, ChevronDown, ListPlus, Pin, PinOff, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { BrandLogo, brandForName } from "@/components/ui/brand-logo";
import { providerLabel } from "@/lib/admin/labels";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { SearchField } from "@/components/ui/search-field";
import { Textarea } from "@/components/ui/textarea";
import { UnifiedSelect } from "@/components/ui/controls";
import {
  CHURN_REASONS, CHURN_REASON_LABELS, CONSENT_TYPE_LABELS, EMAIL_PATTERN, INVOICE_STATUS_LABELS, ORG_STATUS_LABELS, PLAN_KEYS, PLAN_LABELS, TICKET_STATUS_LABELS, USER_STATUS_LABELS,
  type OrgStatus, type PlanKey,
} from "@/lib/admin/permissions";
import { CellTitle, Chip, DataTable, KeyValueList, Meter, Panel, Toolbar, type ChipTone } from "../workspace-kit";
import {
  AdminConfirm, AdminDialog, AdminDrawer, AdminTabs, ChangeSummary, ExportButton, Field, HealthBadge, EmptyNote, LoadState, dayLabel, MiniBars, Pager, StatusChip, TagInput, adminFetch, dateTime, microsUsd, num, relative, tokens,
  useAdmin, useAdminAction, useAdminQuery, usd,
} from "./admin-kit";
import { CreateTaskDialog } from "./sections-engage";
import styles from "./admin.module.css";

type Health = { score: number; tier: string; factors: { label: string; impact: number }[] };
type Org = {
  id: string; name: string; sector: string; city: string; owner_email: string; plan: PlanKey; billing_cycle: string; status: OrgStatus; mrr_cents: number; extra_seats: number; branches: number;
  ai_quota: number; ai_used: number; ai_bonus: number; trial_ends_at: string | null; renews_at: string | null; notes: string; created_at: string; tags: string; account_manager_id: string | null;
  custom_user_limit: number | null; custom_branch_limit: number | null; churn_reason: string | null; cancelled_at: string | null;
  user_count?: number; integration_errors?: number; manager_name?: string | null; health?: Health | null;
};
type OrgList = { items: Org[]; total: number; page: number; pageSize: number; tags: { name: string; count: number }[] };
type User = { id: string; org_id: string; org_name?: string; name: string; email: string; role: string; status: string; two_factor: number; sessions: number; last_active_at: string | null; created_at: string };
type Task = { id: string; title: string; status: "open" | "done"; priority: string; due_at: string | null; assignee_name: string | null };
type OrgDetail = {
  org: Org; plan: { name: string; ai_quota: number; users: number; extra_user_cents: number; branches?: number } | null; users: User[];
  invoices: { id: string; number: string; period: string; amount_cents: number; status: string; issued_at: string; refunded_cents: number }[];
  integrations: { id: string; provider: string; status: string; last_sync_at: string | null; error: string | null }[];
  tickets: { id: string; number: number; subject: string; priority: string; status: string; created_at: string }[];
  consents: { type: string; granted: number; count: number }[];
  usage: { requests: number; costMicros: number; tokens: number }; usageDaily: { day: string; requests: number; cost: number }[];
  history: { id: string; admin_email: string; summary: string; created_at: string }[];
  notes: { id: string; author: string; author_id: string | null; body: string; pinned: number; created_at: string }[];
  branches: { id: string; name: string; city: string; rating_x100: number; reviews_30d: number; response_rate: number; platforms: number; status: string }[];
  tasks: Task[];
  redemptions: { id: string; code: string; description: string; discount_cents: number; created_by: string; created_at: string }[];
  mrrEvents: { id: string; type: string; amount_cents: number; mrr_after_cents: number; note: string; created_at: string }[];
  admins: { id: string; name: string; role: string }[];
  coupons: { code: string; description: string; kind: "percent" | "amount"; value: number }[];
  health: Health | null; lifetimeValueCents: number;
};

export function useDebounced<T>(value: T, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => { const timer = window.setTimeout(() => setDebounced(value), delay); return () => window.clearTimeout(timer); }, [value, delay]);
  return debounced;
}

const planOptions = [{ value: "all", label: "Tüm paketler" }, ...PLAN_KEYS.map((key) => ({ value: key, label: PLAN_LABELS[key] }))];
const statusOptions = [{ value: "live", label: "Tüm durumlar" }, ...(["active", "trial", "past_due", "suspended", "cancelled", "deleted"] as const).map((key) => ({ value: key, label: ORG_STATUS_LABELS[key] }))];
const MOVE_LABELS: Record<string, string> = { new: "Yeni", expansion: "Büyüme", contraction: "Küçülme", churn: "Kayıp", reactivation: "Geri dönüş" };
const MOVE_TONES: Record<string, ChipTone> = { new: "success", expansion: "info", contraction: "warning", churn: "danger", reactivation: "brand" };
const signed = (cents: number) => `${cents > 0 ? "+" : cents < 0 ? "−" : ""}${usd(Math.abs(cents))}`;
const tagsOf = (value: string | undefined | null) => (value ?? "").split(",").filter(Boolean);

export default function Customers({ section, detailId }: { section: "organizations" | "users"; detailId: string | null }) {
  return section === "users" ? <UsersSection detailId={detailId} /> : <Organizations detailId={detailId} />;
}

/* ------------------------------------------------------------ İşletmeler */

function Organizations({ detailId }: { detailId: string | null }) {
  const { can, navigate } = useAdmin();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("live");
  const [plan, setPlan] = useState("all");
  const [tag, setTag] = useState("all");
  const [manager, setManager] = useState("all");
  const [sort, setSort] = useState("recent");
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const query = useDebounced(search);
  const params = new URLSearchParams({ page: String(page), sort, plan, status, ...(query ? { query } : {}), ...(tag !== "all" ? { tag } : {}), ...(manager !== "all" ? { manager } : {}) });
  const list = useAdminQuery<OrgList>(`orgs?${params}`);
  const reset = <T,>(setter: (value: T) => void) => (value: T) => { setter(value); setPage(1); };

  return (
    <div className={styles.page}>
      <PageHeader title="İşletmeler" description="Tüm müşteri işletmeleri; abonelik, sağlık skoru, kullanım, notlar ve yönetim işlemleri." actions={<>
        <ExportButton resource="organizations" query={`${params}`} />
        {can("orgs.write") ? <Button onClick={() => setCreateOpen(true)}><Plus size={16} aria-hidden="true" />Yeni işletme</Button> : null}
      </>} />
      <Panel title={list.data ? `${num(list.data.total)} işletme` : "İşletmeler"} description="Satıra tıklayarak ayrıntıyı ve işlemleri açın.">
        <Toolbar className={styles.denseToolbar}>
          <SearchField value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Ad, e-posta, şehir veya kimlik" label="İşletmelerde ara" />
          <UnifiedSelect value={status} onValueChange={reset(setStatus)} ariaLabel="Durum" options={statusOptions} />
          <UnifiedSelect value={plan} onValueChange={reset(setPlan)} ariaLabel="Paket" options={planOptions} />
          <UnifiedSelect value={tag} onValueChange={reset(setTag)} ariaLabel="Etiket" options={[{ value: "all", label: "Tüm etiketler" }, ...(list.data?.tags ?? []).map((item) => ({ value: item.name, label: `${item.name} (${item.count})` }))]} />
          <UnifiedSelect value={manager} onValueChange={reset(setManager)} ariaLabel="Hesap yöneticisi" options={[{ value: "all", label: "Tüm yöneticiler" }, { value: "me", label: "Benim müşterilerim" }, { value: "none", label: "Yöneticisi atanmamış" }]} />
          <UnifiedSelect value={sort} onValueChange={setSort} ariaLabel="Sıralama" options={[{ value: "recent", label: "En yeni" }, { value: "mrr", label: "MRR (yüksek)" }, { value: "usage", label: "AI kullanımı (yüksek)" }, { value: "renewal", label: "Yenileme tarihi (yakın)" }, { value: "name", label: "Ada göre" }]} />
        </Toolbar>
        <LoadState loading={list.loading} error={list.error} onRetry={list.reload} empty={!list.data}>
          <DataTable
            label="İşletmeler"
            empty="Bu süzgeçle eşleşen işletme yok. Aramayı ya da süzgeci değiştirin."
            onRowClick={(id) => navigate(`organizations/${id}`)}
            activeRow={detailId ?? undefined}
            columns={[
              { key: "name", label: "İşletme", width: "minmax(210px, 1.7fr)" },
              { key: "plan", label: "Paket", width: "minmax(110px, 0.8fr)" },
              { key: "status", label: "Durum", width: "130px" },
              { key: "health", label: "Sağlık", width: "140px", hideOnMobile: true },
              { key: "mrr", label: "MRR", width: "100px", align: "end" },
              { key: "ai", label: "AI kullanımı", width: "minmax(120px, 1fr)", hideOnMobile: true },
              { key: "users", label: "Kullanıcı", width: "80px", align: "end", hideOnMobile: true },
            ]}
            rows={(list.data?.items ?? []).map((org) => {
              const quota = org.ai_quota + org.ai_bonus;
              const share = quota ? Math.min(100, (org.ai_used / quota) * 100) : 0;
              const tags = tagsOf(org.tags);
              return { id: org.id, cells: {
                name: <CellTitle title={org.name} meta={<>{org.city} · {org.manager_name ?? "yönetici yok"}{org.integration_errors ? <span className={styles.danger}> · {org.integration_errors} bağlantı hatası</span> : null}{tags.length ? <span className={styles.tagList} style={{ marginLeft: 6 }}>{tags.slice(0, 3).map((item) => <span key={item} className={styles.tag}>{item}</span>)}</span> : null}</>} />,
                plan: <span className={styles.strong}>{PLAN_LABELS[org.plan]}<span className={styles.muted}> · {org.billing_cycle === "yearly" ? "yıllık" : "aylık"}</span></span>,
                status: <StatusChip value={org.status} label={ORG_STATUS_LABELS[org.status]} />,
                health: org.health && !["deleted", "cancelled"].includes(org.status) ? <HealthBadge score={org.health.score} tier={org.health.tier} /> : <span className={styles.muted}>—</span>,
                mrr: <span className={styles.strong}>{usd(org.mrr_cents)}</span>,
                ai: <span style={{ display: "grid", gap: 4, width: "100%" }}><Meter value={share} tone={share >= 90 ? "danger" : share >= 75 ? "warning" : "violet"} label={`AI kullanımı yüzde ${Math.round(share)}`} /><small className={styles.muted}>{num(org.ai_used)} / {num(quota)}</small></span>,
                users: <span className={styles.numeric}>{org.user_count ?? "—"}</span>,
              } };
            })}
          />
          {list.data ? <Pager page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} /> : null}
        </LoadState>
      </Panel>
      <CreateOrgDialog open={createOpen} onClose={() => setCreateOpen(false)} onCreated={(id) => { setCreateOpen(false); list.reload(); navigate(`organizations/${id}`); }} />
      <OrgDrawer id={detailId} onClose={() => navigate("organizations")} onChanged={list.reload} />
    </div>
  );
}

function CreateOrgDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const [form, setForm] = useState({ name: "", ownerEmail: "", plan: "trial", sector: "", city: "" });
  const { busy, run } = useAdminAction();
  const emailOk = EMAIL_PATTERN.test(form.ownerEmail.trim().toLocaleLowerCase("en-US"));
  const submit = async () => {
    const result = await run(() => adminFetch<{ id: string }>("orgs", { method: "POST", body: form }), `${form.name} oluşturuldu.`);
    if (result) { setForm({ name: "", ownerEmail: "", plan: "trial", sector: "", city: "" }); onCreated(result.id); }
  };
  return (
    <AdminDialog open={open} onClose={onClose} title="Yeni işletme" description="Sahip e-postasına davet kaydı oluşturulur; deneme süresi sistem ayarından alınır." footer={<><Button variant="outline" onClick={onClose}>Vazgeç</Button><Button onClick={submit} disabled={busy || !form.name.trim() || !emailOk}>Oluştur</Button></>}>
      <div className={styles.formGrid}>
        <Field label="İşletme adı" htmlFor="new-org-name" wide required><Input id="new-org-name" maxLength={120} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></Field>
        <Field label="Sahip e-postası" htmlFor="new-org-email" wide required error={form.ownerEmail.trim() && !emailOk ? "Geçerli bir e-posta adresi girin." : null}><Input id="new-org-email" type="email" maxLength={160} value={form.ownerEmail} onChange={(event) => setForm({ ...form, ownerEmail: event.target.value })} /></Field>
        <Field label="Paket"><UnifiedSelect value={form.plan} onValueChange={(value) => setForm({ ...form, plan: value })} ariaLabel="Paket" options={PLAN_KEYS.map((key) => ({ value: key, label: PLAN_LABELS[key] }))} /></Field>
        <Field label="Sektör" htmlFor="new-org-sector"><Input id="new-org-sector" value={form.sector} onChange={(event) => setForm({ ...form, sector: event.target.value })} placeholder="Restoran" /></Field>
        <Field label="Şehir" htmlFor="new-org-city"><Input id="new-org-city" value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} placeholder="İstanbul" /></Field>
      </div>
    </AdminDialog>
  );
}

type OrgActionKind = "plan" | "extend_trial" | "add_ai_credits" | "suspend" | "cancel" | "delete" | null;
/** Kısa onay isteyen işletme işlemi (AI sayacı, kupon). */
type ConfirmAction = { title: string; description: string; confirmLabel: string; body: Record<string, unknown> };
type OrgTab = "summary" | "users" | "billing" | "usage" | "branches" | "notes" | "support" | "history";

function OrgDrawer({ id, onClose, onChanged }: { id: string | null; onClose: () => void; onChanged: () => void }) {
  const { can } = useAdmin();
  const detail = useAdminQuery<OrgDetail>(id ? `orgs/${id}` : null);
  const { busy, run } = useAdminAction();
  const [dialog, setDialog] = useState<OrgActionKind>(null);
  const [tab, setTab] = useState<OrgTab>("summary");
  const [taskOpen, setTaskOpen] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmAction | null>(null);
  const [lastId, setLastId] = useState(id);
  if (lastId !== id) { setLastId(id); setTab("summary"); }

  const refresh = () => { detail.reload(); onChanged(); };
  const action = async (body: Record<string, unknown>) => {
    const result = await run(() => adminFetch<{ message: string }>(`orgs/${id}/actions`, { method: "POST", body }), (data) => data.message);
    if (result) { setDialog(null); refresh(); }
  };
  const data = detail.data && detail.data.org.id === id ? detail.data : null;
  const org = data?.org;
  const openTasks = data?.tasks.filter((task) => task.status === "open").length ?? 0;

  return (
    <>
      <AdminDrawer open={Boolean(id)} wide label="İşletme ayrıntısı" onClose={onClose} title={org?.name ?? "Yükleniyor…"}
        subtitle={org ? <><StatusChip value={org.status} label={ORG_STATUS_LABELS[org.status]} />{data?.health && !["deleted", "cancelled"].includes(org.status) ? <HealthBadge score={data.health.score} tier={data.health.tier} /> : null}<span>{PLAN_LABELS[org.plan]} · {org.billing_cycle === "yearly" ? "yıllık" : "aylık"}</span><span className={styles.mono}>{org.id}</span></> : undefined}>
        <LoadState loading={detail.loading} error={detail.error} onRetry={detail.reload} empty={!data}>
          {org && data ? (
            <div className={styles.page}>
              <div className={styles.actionsRow}>
                {can("orgs.write") && org.status !== "deleted" ? <Button variant="outline" onClick={() => setDialog("plan")}>Paketi değiştir</Button> : null}
                {can("orgs.support") && org.status === "trial" ? <Button variant="outline" onClick={() => setDialog("extend_trial")}>Denemeyi uzat</Button> : null}
                {can("orgs.support") && org.status !== "deleted" ? <Button variant="outline" onClick={() => setDialog("add_ai_credits")}>AI hakkı ekle</Button> : null}
                {can("orgs.write") && ["suspended", "past_due", "cancelled"].includes(org.status) ? <Button onClick={() => action({ type: "activate" })} disabled={busy}>Etkinleştir</Button> : null}
                {(() => {
                  // Seyrek ve etkisi büyük işlemler tek "Diğer işlemler" menüsünde; görünür sırada yalnız günlük işlemler kalır.
                  const more = [
                    can("orgs.write") && org.ai_used > 0 ? { key: "reset", label: "AI sayacını sıfırla", onSelect: () => setConfirm({ title: "AI sayacı sıfırlansın mı?", description: `${org.name} için bu dönem kullanılan ${num(org.ai_used)} AI yanıtı sayacı 0'a döner; işletme kotasını yeniden kullanabilir.`, confirmLabel: "Sayacı sıfırla", body: { type: "reset_ai_usage" } }) } : null,
                    can("orgs.write") && !["suspended", "deleted"].includes(org.status) ? { key: "suspend", label: "Askıya al", onSelect: () => setDialog("suspend") } : null,
                    can("orgs.write") && !["cancelled", "deleted"].includes(org.status) ? { key: "cancel", label: "Aboneliği iptal et", onSelect: () => setDialog("cancel") } : null,
                  ].filter((item) => item !== null);
                  const canDelete = can("orgs.delete") && org.status !== "deleted";
                  if (!more.length && !canDelete) return null;
                  return (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild><Button variant="outline" disabled={busy}>Diğer işlemler<ChevronDown size={16} aria-hidden="true" /></Button></DropdownMenuTrigger>
                      <DropdownMenuContent className="ql-dropdown-content" align="start" sideOffset={6} style={{ minWidth: 220 }}>
                        {more.map((item) => <DropdownMenuItem key={item.key} onSelect={item.onSelect}>{item.label}</DropdownMenuItem>)}
                        {canDelete && more.length ? <DropdownMenuSeparator /> : null}
                        {canDelete ? <DropdownMenuItem variant="destructive" onSelect={() => setDialog("delete")}>İşletmeyi sil</DropdownMenuItem> : null}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  );
                })()}
                {can("orgs.delete") && org.status === "deleted" ? <Button onClick={() => action({ type: "restore" })} disabled={busy}>Silmeyi geri al</Button> : null}
              </div>
              <AdminTabs<OrgTab> label="İşletme bölümleri" value={tab} onChange={setTab} tabs={[
                { value: "summary", label: "Özet" }, { value: "users", label: "Kullanıcılar", count: data.users.length }, { value: "billing", label: "Abonelik" }, { value: "usage", label: "Kullanım" },
                { value: "branches", label: "Şubeler", count: data.branches.length }, { value: "notes", label: "Notlar ve görevler", count: data.notes.length + openTasks }, { value: "support", label: "Destek ve bağlantılar", count: data.tickets.filter((ticket) => !["resolved", "closed"].includes(ticket.status)).length || undefined }, { value: "history", label: "Geçmiş" },
              ]} />
              <div role="tabpanel" aria-label="Seçili bölüm">
                {tab === "summary" ? <OrgSummary data={data} onSaved={refresh} /> : null}
                {tab === "users" ? <OrgUsers data={data} /> : null}
                {tab === "billing" ? <OrgBilling data={data} onConfirm={setConfirm} busy={busy} /> : null}
                {tab === "usage" ? <OrgUsage data={data} /> : null}
                {tab === "branches" ? <OrgBranches data={data} /> : null}
                {tab === "notes" ? <OrgNotes data={data} onChanged={detail.reload} onNewTask={() => setTaskOpen(true)} /> : null}
                {tab === "support" ? <OrgSupport data={data} /> : null}
                {tab === "history" ? <OrgHistory data={data} /> : null}
              </div>
            </div>
          ) : null}
        </LoadState>
      </AdminDrawer>
      {org ? <OrgActionDialogs kind={dialog} org={org} busy={busy} onClose={() => setDialog(null)} onAction={action} onPlanSaved={() => { setDialog(null); refresh(); }} /> : null}
      <AdminConfirm open={Boolean(confirm)} onClose={() => setConfirm(null)} busy={busy} title={confirm?.title ?? ""} description={confirm?.description} confirmLabel={confirm?.confirmLabel ?? "Onayla"}
        onConfirm={() => { const current = confirm; setConfirm(null); if (current) void action(current.body); }} />
      {org && data ? <CreateTaskDialog open={taskOpen} orgId={org.id} orgName={org.name} admins={data.admins} onClose={() => setTaskOpen(false)} onCreated={() => { setTaskOpen(false); detail.reload(); }} /> : null}
    </>
  );
}

function StatBox({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return <div className={styles.statBox}><small>{label}</small><strong>{value}</strong>{detail ? <span>{detail}</span> : null}</div>;
}

function OrgSummary({ data, onSaved }: { data: OrgDetail; onSaved: () => void }) {
  const { can } = useAdmin();
  const { org } = data;
  const [form, setForm] = useState(() => ({ tags: tagsOf(org.tags), manager: org.account_manager_id ?? "none", users: org.custom_user_limit ? String(org.custom_user_limit) : "", branches: org.custom_branch_limit ? String(org.custom_branch_limit) : "" }));
  const { busy, run } = useAdminAction();
  const writable = can("orgs.write");
  const dirty = form.tags.join(",") !== tagsOf(org.tags).join(",") || form.manager !== (org.account_manager_id ?? "none") || form.users !== (org.custom_user_limit ? String(org.custom_user_limit) : "") || form.branches !== (org.custom_branch_limit ? String(org.custom_branch_limit) : "");
  const save = async () => {
    const body = { tags: form.tags, accountManagerId: form.manager === "none" ? null : form.manager, customUserLimit: form.users || null, customBranchLimit: form.branches || null };
    if (await run(() => adminFetch(`orgs/${org.id}`, { method: "PATCH", body }), "Hesap ayarları kaydedildi.")) onSaved();
  };
  const quota = org.ai_quota + org.ai_bonus;
  const userLimit = org.custom_user_limit ?? (data.plan ? data.plan.users + org.extra_seats : null);
  return (
    <div className={styles.page}>
      <div className={styles.statGrid}>
        <StatBox label="MRR" value={usd(org.mrr_cents)} detail={org.billing_cycle === "yearly" ? "Yıllık ödeme" : "Aylık ödeme"} />
        <StatBox label="Toplam tahsilat (LTV)" value={usd(data.lifetimeValueCents, 0)} detail={`Kayıt ${dateTime(org.created_at, false)}`} />
        <StatBox label="Kullanıcı" value={`${data.users.length}${userLimit ? ` / ${userLimit}` : ""}`} detail={userLimit && data.users.length > userLimit ? "Sınır aşıldı" : org.custom_user_limit ? "Özel sınır" : "Paket sınırı"} />
        <StatBox label="AI kullanımı" value={`${num(org.ai_used)} / ${num(quota)}`} detail={org.ai_bonus ? `${num(org.ai_bonus)} ek hak dahil` : "Bu dönem"} />
      </div>
      <div className={styles.detailGrid}>
        <Panel title="Sağlık skoru" description={data.health ? `${data.health.score} / 100` : "Hesaplanmadı"}>
          {data.health?.factors.length ? <ul className={styles.factorList}>{data.health.factors.map((factor) => <li key={factor.label}><span>{factor.label}</span><b style={factor.impact === 0 ? { color: "var(--muted)" } : undefined}>{factor.impact === 0 ? "fırsat" : factor.impact}</b></li>)}</ul> : <p className={styles.muted}>Belirgin risk yok.</p>}
        </Panel>
        <Panel title="Bilgiler">
          <KeyValueList items={[
            { label: "Sahip", value: org.owner_email },
            { label: "Sektör · şehir", value: `${org.sector} · ${org.city}` },
            { label: org.status === "trial" ? "Deneme bitişi" : "Yenileme", value: org.status === "trial" ? `${dateTime(org.trial_ends_at, false)} (${relative(org.trial_ends_at)})` : dateTime(org.renews_at, false) },
            { label: "Şube · ek kullanıcı", value: `${org.branches} · ${org.extra_seats}` },
            ...(org.churn_reason ? [{ label: "Kayıp nedeni", value: CHURN_REASON_LABELS[org.churn_reason as keyof typeof CHURN_REASON_LABELS] ?? org.churn_reason }] : []),
            { label: "Kayıt", value: dateTime(org.created_at, false) },
          ]} />
        </Panel>
      </div>
      <Panel title="Hesap yönetimi" description="Etiketler listede filtrelenir ve kampanya kitlesinde kullanılır.">
        <div className={styles.formGrid}>
          <Field label="Etiketler" htmlFor="org-tags" wide hint="Enter veya virgül ile ekleyin; en fazla 8"><TagInput id="org-tags" value={form.tags} disabled={!writable} onChange={(tags) => setForm({ ...form, tags })} /></Field>
          <Field label="Hesap yöneticisi"><UnifiedSelect value={form.manager} disabled={!writable} onValueChange={(manager) => setForm({ ...form, manager })} ariaLabel="Hesap yöneticisi" options={[{ value: "none", label: "Atanmamış" }, ...data.admins.map((admin) => ({ value: admin.id, label: admin.name }))]} /></Field>
          <span />
          <Field label="Özel kullanıcı sınırı" htmlFor="org-user-limit" hint={data.plan ? `Paket: ${data.plan.users} + ${org.extra_seats} ek` : undefined}><Input id="org-user-limit" type="number" min={1} disabled={!writable} value={form.users} onChange={(event) => setForm({ ...form, users: event.target.value })} placeholder="Paket sınırı" /></Field>
          <Field label="Özel şube sınırı" htmlFor="org-branch-limit"><Input id="org-branch-limit" type="number" min={1} disabled={!writable} value={form.branches} onChange={(event) => setForm({ ...form, branches: event.target.value })} placeholder="Paket sınırı" /></Field>
        </div>
        {writable ? <div className={styles.actionsRow} style={{ marginTop: 12 }}><Button onClick={save} disabled={busy || !dirty}>Kaydet</Button></div> : null}
      </Panel>
      <Panel title="Rızalar">
        <KeyValueList items={Object.keys(CONSENT_TYPE_LABELS).map((type) => { const granted = data.consents.find((row) => row.type === type && row.granted)?.count ?? 0; const revoked = data.consents.find((row) => row.type === type && !row.granted)?.count ?? 0; return { label: CONSENT_TYPE_LABELS[type], value: `${granted} verildi${revoked ? ` · ${revoked} geri alındı` : ""}` }; })} />
      </Panel>
    </div>
  );
}

function OrgUsers({ data }: { data: OrgDetail }) {
  const { navigate } = useAdmin();
  return (
    <Panel title={`${data.users.length} kullanıcı`} description="Satıra tıklayınca kullanıcı ayrıntısı açılır" action={<Link className={styles.linkButton} href={`/admin/users?org=${data.org.id}`}>Kullanıcılarda filtrele</Link>}>
      <DataTable label="İşletme kullanıcıları" empty="Bu işletmede kullanıcı yok." onRowClick={(userId) => navigate(`users?user=${userId}`)} columns={[{ key: "name", label: "Kullanıcı", width: "minmax(180px, 1.5fr)" }, { key: "role", label: "Rol", width: "90px" }, { key: "status", label: "Durum", width: "120px" }, { key: "tfa", label: "2FA", width: "60px", hideOnMobile: true }, { key: "last", label: "Son etkinlik", width: "120px", align: "end", hideOnMobile: true }]}
        rows={data.users.map((user) => ({ id: user.id, cells: { name: <CellTitle title={user.name} meta={user.email} />, role: user.role, status: <StatusChip value={user.status} label={USER_STATUS_LABELS[user.status] ?? user.status} />, tfa: user.two_factor ? <span className={styles.positive}>Açık</span> : <span className={styles.muted}>Kapalı</span>, last: <span className={styles.muted}>{relative(user.last_active_at)}</span> } }))} />
    </Panel>
  );
}

function OrgBilling({ data, onConfirm, busy }: { data: OrgDetail; onConfirm: (action: ConfirmAction) => void; busy: boolean }) {
  const { can } = useAdmin();
  const [coupon, setCoupon] = useState(data.coupons[0]?.code ?? "");
  const { org } = data;
  return (
    <div className={styles.page}>
      <div className={styles.statGrid}>
        <StatBox label="Paket" value={PLAN_LABELS[org.plan]} detail={org.billing_cycle === "yearly" ? "Yıllık" : "Aylık"} />
        <StatBox label="MRR" value={usd(org.mrr_cents)} detail={data.redemptions.length ? `${data.redemptions.length} kupon uygulandı` : "İndirim yok"} />
        <StatBox label="Ek kullanıcı" value={String(org.extra_seats)} detail={data.plan ? `${usd(data.plan.extra_user_cents)} / kişi` : undefined} />
        <StatBox label={org.status === "trial" ? "Deneme bitişi" : "Yenileme"} value={dateTime(org.status === "trial" ? org.trial_ends_at : org.renews_at, false)} />
      </div>
      {can("billing.write") && !["deleted", "cancelled"].includes(org.status) ? (
        <Panel title="Kupon uygula" description="MRR düşer ve gelir hareketi olarak kaydedilir. Aynı kupon bir işletmeye bir kez uygulanır.">
          {data.coupons.length ? (
            <div className={styles.actionsRow}>
              <UnifiedSelect value={coupon} onValueChange={setCoupon} ariaLabel="Kupon" options={data.coupons.map((item) => ({ value: item.code, label: `${item.code} · ${item.kind === "percent" ? `%${item.value}` : usd(item.value)} — ${item.description}` }))} />
              <Button onClick={() => { const item = data.coupons.find((entry) => entry.code === coupon); onConfirm({ title: `${coupon} kuponu uygulansın mı?`, description: `${org.name} için ${item ? (item.kind === "percent" ? `%${item.value}` : usd(item.value)) : ""} indirim uygulanır; MRR düşer ve gelir hareketi olarak kaydedilir. Aynı kupon bu işletmeye bir daha uygulanamaz.`, confirmLabel: "Kuponu uygula", body: { type: "apply_coupon", code: coupon } }); }} disabled={busy || !coupon}>Uygula</Button>
            </div>
          ) : <EmptyNote>Bu pakete uygun aktif kupon yok.</EmptyNote>}
        </Panel>
      ) : null}
      <div className={styles.detailGrid}>
        <Panel title="Gelir hareketleri" description="Son 30 kayıt">
          <ul className={styles.attentionList}>{data.mrrEvents.length ? data.mrrEvents.map((event) => <li key={event.id}><span style={{ display: "grid", gap: 2 }}><span className={styles.actionsRow}><Chip tone={MOVE_TONES[event.type] ?? "neutral"}>{MOVE_LABELS[event.type] ?? event.type}</Chip><b className={event.amount_cents < 0 ? styles.danger : styles.strong}>{signed(event.amount_cents)}</b></span><small className={styles.muted}>{event.note || "—"}</small></span><span className={styles.muted}>{usd(event.mrr_after_cents)} · {relative(event.created_at)}</span></li>) : <li><span className={styles.muted}>Hareket yok.</span></li>}</ul>
        </Panel>
        <Panel title="Faturalar" action={<Link className={styles.linkButton} href={`/admin/invoices?org=${org.id}`}>Tümü</Link>}>
          <ul className={styles.attentionList}>{data.invoices.length ? data.invoices.slice(0, 10).map((invoice) => <li key={invoice.id}><span className={styles.strong}>{invoice.number}<span className={styles.muted}> · {invoice.period}</span></span><span className={styles.actionsRow}>{usd(invoice.amount_cents)} <StatusChip value={invoice.status} label={INVOICE_STATUS_LABELS[invoice.status] ?? invoice.status} /></span></li>) : <li><span className={styles.muted}>Fatura yok.</span></li>}</ul>
        </Panel>
      </div>
      {data.redemptions.length ? (
        <Panel title="Uygulanan kuponlar">
          <ul className={styles.attentionList}>{data.redemptions.map((row) => <li key={row.id}><span><span className={styles.mono}>{row.code}</span><small className={styles.muted}> · {row.description}</small></span><span className={styles.muted}>−{usd(row.discount_cents)}/ay · {row.created_by} · {relative(row.created_at)}</span></li>)}</ul>
        </Panel>
      ) : null}
    </div>
  );
}

function OrgUsage({ data }: { data: OrgDetail }) {
  const { org } = data;
  const quota = org.ai_quota + org.ai_bonus;
  const label = dayLabel;
  return (
    <div className={styles.page}>
      <div className={styles.statGrid}>
        <StatBox label="Bu dönem" value={`${num(org.ai_used)} / ${num(quota)}`} detail={quota ? `%${Math.round((org.ai_used / quota) * 100)} kullanıldı` : undefined} />
        <StatBox label="İstek (30 gün)" value={num(data.usage.requests)} />
        <StatBox label="Token (30 gün)" value={tokens(data.usage.tokens)} />
        <StatBox label="Maliyet (30 gün)" value={microsUsd(data.usage.costMicros)} detail={org.mrr_cents ? `MRR'nin %${((data.usage.costMicros / 10_000 / org.mrr_cents) * 100).toLocaleString("tr-TR", { maximumFractionDigits: 1 })}'i` : undefined} />
      </div>
      <Panel title="Günlük AI isteği" description="Son 30 gün">
        {data.usageDaily.length ? <MiniBars values={data.usageDaily.map((row) => row.requests)} labels={data.usageDaily.map((row, index) => (index % 5 === 0 ? label(row.day) : ""))} ariaLabel="Son 30 günde günlük AI isteği" format={(value) => `${num(value)} istek`} /> : <p className={styles.muted}>Son 30 günde kullanım yok.</p>}
      </Panel>
      <Panel title="Kota kullanımı">
        <Meter value={quota ? (org.ai_used / quota) * 100 : 0} tone={quota && org.ai_used / quota >= 0.9 ? "danger" : "violet"} label="AI kullanım oranı" />
      </Panel>
    </div>
  );
}

function OrgBranches({ data }: { data: OrgDetail }) {
  if (!data.branches.length) return <p className={styles.muted}>Şube kaydı yok.</p>;
  return (
    <Panel title={`${data.branches.length} şube`} description={data.org.custom_branch_limit ? `Özel sınır ${data.org.custom_branch_limit}` : undefined}>
      <DataTable label="Şubeler" empty="Bu işletmede şube yok." columns={[
        { key: "name", label: "Şube", width: "minmax(160px, 1.5fr)" }, { key: "rating", label: "Puan", width: "80px", align: "end" }, { key: "reviews", label: "Yorum (30 gün)", width: "120px", align: "end" },
        { key: "rate", label: "Yanıt oranı", width: "minmax(120px, 1fr)", hideOnMobile: true }, { key: "platforms", label: "Platform", width: "90px", align: "end", hideOnMobile: true }, { key: "status", label: "Durum", width: "100px", align: "end" },
      ]} rows={data.branches.map((branch) => ({ id: branch.id, cells: {
        name: <CellTitle title={branch.name} meta={branch.city} />,
        rating: <span className={branch.rating_x100 < 400 ? styles.danger : styles.strong}>{(branch.rating_x100 / 100).toLocaleString("tr-TR", { minimumFractionDigits: 1, maximumFractionDigits: 2 })}</span>,
        reviews: <span className={styles.numeric}>{num(branch.reviews_30d)}</span>,
        rate: <span style={{ display: "grid", gap: 4, width: "100%" }}><Meter value={branch.response_rate} tone={branch.response_rate < 50 ? "danger" : branch.response_rate < 80 ? "warning" : "success"} label={`Yanıt oranı yüzde ${branch.response_rate}`} /><small className={styles.muted}>%{branch.response_rate}</small></span>,
        platforms: <span className={styles.numeric}>{branch.platforms}</span>,
        status: <Chip tone={branch.status === "active" ? "success" : "neutral"} dot>{branch.status === "active" ? "Aktif" : "Duraklatıldı"}</Chip>,
      } }))} />
    </Panel>
  );
}

function OrgNotes({ data, onChanged, onNewTask }: { data: OrgDetail; onChanged: () => void; onNewTask: () => void }) {
  const { can, session } = useAdmin();
  const [text, setText] = useState("");
  const [pinned, setPinned] = useState(false);
  const { busy, run } = useAdminAction();
  const support = can("orgs.support");
  const add = async () => { if (await run(() => adminFetch(`orgs/${data.org.id}/notes`, { method: "POST", body: { body: text, pinned } }), "Not eklendi.")) { setText(""); setPinned(false); onChanged(); } };
  const pin = async (id: string, value: boolean) => { if (await run(() => adminFetch(`org-notes/${id}`, { method: "PATCH", body: { pinned: value } }))) onChanged(); };
  /* Not silme kalıcıdır; önce onay istenir. */
  const [deletingNote, setDeletingNote] = useState<string | null>(null);
  const remove = async (id: string) => { if (await run(() => adminFetch(`org-notes/${id}`, { method: "DELETE" }), "Not silindi.")) { setDeletingNote(null); onChanged(); } };
  const toggleTask = async (task: Task) => { if (await run(() => adminFetch(`tasks/${task.id}`, { method: "PATCH", body: { status: task.status === "open" ? "done" : "open" } }))) onChanged(); };
  return (
    <div className={styles.page}>
      <AdminConfirm open={Boolean(deletingNote)} onClose={() => setDeletingNote(null)} busy={busy} tone="destructive" title="Not silinsin mi?"
        description="Not kalıcı olarak silinir ve geri alınamaz." confirmLabel="Notu sil" onConfirm={() => { if (deletingNote) void remove(deletingNote); }} />
      <Panel title="Görevler" action={can("tasks.write") ? <Button variant="outline" onClick={onNewTask}><ListPlus size={16} aria-hidden="true" />Görev ekle</Button> : undefined}>
        <ul className={styles.attentionList}>{data.tasks.length ? data.tasks.map((task) => (
          <li key={task.id}>
            <span className={styles.actionsRow}>
              {can("tasks.write") ? <Button variant="ghost" size="icon" disabled={busy} onClick={() => toggleTask(task)} aria-label={task.status === "open" ? `${task.title} görevini tamamla` : `${task.title} görevini yeniden aç`}>{task.status === "open" ? <Check size={16} /> : <RotateCcw size={16} />}</Button> : null}
              <span style={task.status === "done" ? { textDecoration: "line-through", color: "var(--muted)" } : undefined} className={styles.strong}>{task.title}</span>
            </span>
            <span className={styles.muted}>{task.assignee_name ?? "Atanmamış"}{task.due_at ? ` · ${dateTime(task.due_at, false)}` : ""}</span>
          </li>
        )) : <li><span className={styles.muted}>Bu işletmeye bağlı görev yok.</span></li>}</ul>
      </Panel>
      <Panel title="İç notlar" description="Yalnız Qualytiq ekibi görür; sabitlenen notlar üstte kalır.">
        {support ? (
          <div className={styles.form} style={{ marginBottom: 12 }}>
            <Textarea aria-label="Yeni not" rows={3} value={text} maxLength={2000} onChange={(event) => setText(event.target.value)} placeholder="Görüşme özeti, özel anlaşma, dikkat edilecek konu…" />
            <div className={styles.actionsRow}>
              <span className={styles.actionsRow}><Checkbox id="note-pin" checked={pinned} onCheckedChange={(value) => setPinned(value === true)} /><label htmlFor="note-pin" className={styles.muted}>Sabitle</label></span>
              <Button onClick={add} disabled={busy || text.trim().length < 2}>Not ekle</Button>
            </div>
          </div>
        ) : null}
        <ul className={styles.attentionList}>
          {data.notes.map((note) => (
            <li key={note.id} style={{ alignItems: "flex-start" }}>
              <span style={{ display: "grid", gap: 4 }}>
                <span style={{ whiteSpace: "pre-wrap", color: "var(--ink)" }}>{note.pinned ? <><Chip tone="brand">Sabit</Chip>{" "}</> : null}{note.body}</span>
                <small className={styles.muted}>{note.author} · {dateTime(note.created_at)}</small>
              </span>
              {support ? (
                <span className={styles.actionsRow} style={{ flexWrap: "nowrap" }}>
                  <Button variant="ghost" size="icon" disabled={busy} onClick={() => pin(note.id, !note.pinned)} aria-label={note.pinned ? "Sabitlemeyi kaldır" : "Sabitle"}>{note.pinned ? <PinOff size={16} /> : <Pin size={16} />}</Button>
                  {note.author_id === session.admin.id || can("orgs.write") ? <Button variant="ghost" size="icon" disabled={busy} onClick={() => setDeletingNote(note.id)} aria-label="Notu sil"><Trash2 size={16} /></Button> : null}
                </span>
              ) : null}
            </li>
          ))}
          {data.org.notes ? <li><span style={{ display: "grid", gap: 4 }}><span style={{ whiteSpace: "pre-wrap", color: "var(--ink)" }}>{data.org.notes}</span><small className={styles.muted}>Kayıt sırasındaki genel not</small></span></li> : null}
          {!data.notes.length && !data.org.notes ? <li><span className={styles.muted}>Henüz not yok.</span></li> : null}
        </ul>
      </Panel>
    </div>
  );
}

function OrgSupport({ data }: { data: OrgDetail }) {
  return (
    <div className={styles.detailGrid}>
      <Panel title="Destek talepleri" action={<Link className={styles.linkButton} href="/admin/tickets">Tüm talepler</Link>}>
        <ul className={styles.attentionList}>{data.tickets.length ? data.tickets.map((ticket) => <li key={ticket.id}><span style={{ display: "grid" }}><Link href={`/admin/tickets/${ticket.id}`}>#{ticket.number} {ticket.subject}</Link><small className={styles.muted}>{relative(ticket.created_at)}</small></span><StatusChip value={ticket.status} label={TICKET_STATUS_LABELS[ticket.status] ?? ticket.status} /></li>) : <li><span className={styles.muted}>Talep yok.</span></li>}</ul>
      </Panel>
      <Panel title="Entegrasyonlar">
        <ul className={styles.attentionList}>{data.integrations.length ? data.integrations.map((integration) => { const brand = brandForName(integration.provider); return (
          <li key={integration.id} style={{ alignItems: "flex-start" }}>
            <span style={{ display: "grid", gap: 2 }}>
              <span className={styles.strong} style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>{brand ? <BrandLogo brand={brand} size={16} /> : null}{providerLabel(integration.provider)}</span>
              <small className={integration.error ? styles.danger : styles.muted}>{integration.error ?? (integration.last_sync_at ? `Son eşitleme ${relative(integration.last_sync_at)}` : "Henüz eşitlenmedi")}</small>
            </span>
            <StatusChip value={integration.status} label={integration.status === "connected" ? "Bağlı" : integration.status === "error" ? "Hata" : integration.status === "stale" ? "Okuma yok" : integration.status === "disconnected" ? "İşletme kaldırdı" : "Kapalı"} />
          </li>
        ); }) : <li><span className={styles.muted}>Bağlantı yok.</span></li>}</ul>
      </Panel>
    </div>
  );
}

function OrgHistory({ data }: { data: OrgDetail }) {
  return (
    <Panel title="İşlem geçmişi" description="Son 40 yönetici işlemi" action={<Link className={styles.linkButton} href={`/admin/audit?targetType=organization&targetId=${data.org.id}`}>Denetim kaydında aç</Link>}>
      {data.history.length ? <ol className={styles.timeline}>{data.history.map((row) => <li key={row.id}><strong>{row.summary}</strong><span>{row.admin_email} · {dateTime(row.created_at)}</span></li>)}</ol> : <p className={styles.muted}>Henüz yönetici işlemi yok.</p>}
    </Panel>
  );
}

function OrgActionDialogs({ kind, org, busy, onClose, onAction, onPlanSaved }: { kind: OrgActionKind; org: Org; busy: boolean; onClose: () => void; onAction: (body: Record<string, unknown>) => void; onPlanSaved: () => void }) {
  const [plan, setPlan] = useState<string>(org.plan);
  const [cycle, setCycle] = useState(org.billing_cycle);
  const [seats, setSeats] = useState(String(org.extra_seats));
  const [days, setDays] = useState("7");
  const [amount, setAmount] = useState("100");
  const [reason, setReason] = useState("");
  const [churnReason, setChurnReason] = useState<string>("price");
  const [confirm, setConfirm] = useState("");
  const { busy: saving, run } = useAdminAction();
  useEffect(() => { const frame = window.requestAnimationFrame(() => { setReason(""); setConfirm(""); setChurnReason("price"); setPlan(org.plan); setCycle(org.billing_cycle); setSeats(String(org.extra_seats)); }); return () => window.cancelAnimationFrame(frame); }, [kind, org]);

  const planChanged = plan !== org.plan || cycle !== org.billing_cycle || Number(seats) !== org.extra_seats;
  const seatsInvalid = !/^\d+$/.test(seats) || Number(seats) > 500;
  const savePlan = async () => {
    const result = await run(() => adminFetch(`orgs/${org.id}`, { method: "PATCH", body: { plan, billingCycle: cycle, extraSeats: Number(seats) } }), "Paket güncellendi; MRR ve AI hakkı yeniden hesaplandı.");
    if (result) onPlanSaved();
  };

  return (
    <>
      <AdminDialog open={kind === "plan"} onClose={onClose} title="Paketi değiştir" description="MRR ve AI hakkı yeni pakete göre yeniden hesaplanır; fark gelir hareketi olarak kaydedilir." footer={<><Button variant="outline" onClick={onClose}>Vazgeç</Button><Button onClick={savePlan} disabled={saving || !planChanged || seatsInvalid}>Kaydet</Button></>}>
        <div className={styles.form}>
        <div className={styles.formGrid}>
          <Field label="Paket"><UnifiedSelect value={plan} onValueChange={setPlan} ariaLabel="Paket" options={PLAN_KEYS.map((key) => ({ value: key, label: PLAN_LABELS[key] }))} /></Field>
          <Field label="Ödeme dönemi"><UnifiedSelect value={cycle} onValueChange={setCycle} ariaLabel="Ödeme dönemi" options={[{ value: "monthly", label: "Aylık" }, { value: "yearly", label: "Yıllık" }]} /></Field>
          <Field label="Ek kullanıcı" htmlFor="plan-seats" required error={seatsInvalid ? "0–500 arası tam sayı girin." : null}><Input id="plan-seats" type="number" min={0} max={500} value={seats} onChange={(event) => setSeats(event.target.value)} /></Field>
        </div>
        {planChanged ? <ChangeSummary rows={[
          { label: "Paket", before: PLAN_LABELS[org.plan], after: PLAN_LABELS[plan as PlanKey] ?? plan, changed: plan !== org.plan },
          { label: "Ödeme dönemi", before: org.billing_cycle === "yearly" ? "Yıllık" : "Aylık", after: cycle === "yearly" ? "Yıllık" : "Aylık", changed: cycle !== org.billing_cycle },
          { label: "Ek kullanıcı", before: String(org.extra_seats), after: seats, changed: Number(seats) !== org.extra_seats },
          { label: "MRR", before: usd(org.mrr_cents), after: "yeniden hesaplanır", changed: true },
        ]} /> : <p className={styles.muted}>Değişiklik yok; kaydetmek için paket, dönem veya ek kullanıcıyı değiştirin.</p>}
        </div>
      </AdminDialog>
      <AdminDialog open={kind === "extend_trial"} onClose={onClose} title="Denemeyi uzat" description={`Mevcut bitiş: ${dateTime(org.trial_ends_at, false)}`} footer={<><Button variant="outline" onClick={onClose}>Vazgeç</Button><Button onClick={() => onAction({ type: "extend_trial", days: Number(days) })} disabled={busy}>Uzat</Button></>}>
        <Field label="Gün (1–30)" htmlFor="trial-days"><Input id="trial-days" type="number" min={1} max={30} value={days} onChange={(event) => setDays(event.target.value)} /></Field>
      </AdminDialog>
      <AdminDialog open={kind === "add_ai_credits"} onClose={onClose} title="Ek AI yanıt hakkı" description="Bu dönemin kotasına eklenir; dönem yenilendiğinde sıfırlanmaz, ayrıca izlenir." footer={<><Button variant="outline" onClick={onClose}>Vazgeç</Button><Button onClick={() => onAction({ type: "add_ai_credits", amount: Number(amount), reason })} disabled={busy}>Ekle</Button></>}>
        <div className={styles.form}>
          <Field label="Yanıt sayısı (1–10.000)" htmlFor="ai-amount"><Input id="ai-amount" type="number" min={1} max={10000} value={amount} onChange={(event) => setAmount(event.target.value)} /></Field>
          <Field label="Gerekçe" htmlFor="ai-reason"><Input id="ai-reason" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Ör. destek telafisi" /></Field>
        </div>
      </AdminDialog>
      <AdminDialog open={kind === "suspend"} onClose={onClose} title="İşletmeyi askıya al" description="Tüm kullanıcıların erişimi durur, oturumlar kapanır, MRR sıfırlanır. Etkinleştir ile geri alınır." footer={<><Button variant="outline" onClick={onClose}>Vazgeç</Button><Button variant="destructive" onClick={() => onAction({ type: "suspend", reason })} disabled={busy || !reason.trim()}>Askıya al</Button></>}>
        <Field label="Neden (zorunlu)" htmlFor="suspend-reason"><Textarea id="suspend-reason" rows={3} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Ör. ödeme 30 gündür alınamadı" /></Field>
      </AdminDialog>
      <AdminDialog open={kind === "cancel"} onClose={onClose} title="Aboneliği iptal et" description="Otomatik yenileme durur ve MRR sıfırlanır. Kayıp nedeni gelir analitiğinde raporlanır; veriler saklama politikasına göre korunur." footer={<><Button variant="outline" onClick={onClose}>Vazgeç</Button><Button variant="destructive" onClick={() => onAction({ type: "cancel", churnReason, reason })} disabled={busy}>İptal et</Button></>}>
        <div className={styles.form}>
          <Field label="Kayıp nedeni"><UnifiedSelect value={churnReason} onValueChange={setChurnReason} ariaLabel="Kayıp nedeni" options={CHURN_REASONS.map((value) => ({ value, label: CHURN_REASON_LABELS[value] }))} /></Field>
          <Field label="Ayrıntı (isteğe bağlı)" htmlFor="cancel-reason"><Textarea id="cancel-reason" rows={3} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Müşterinin söylediği, rakip adı…" /></Field>
        </div>
      </AdminDialog>
      <AdminDialog open={kind === "delete"} onClose={onClose} title="İşletmeyi sil" description="Yumuşak silme: kullanıcı erişimi ve entegrasyonlar kapanır; veriler saklama süresi boyunca geri alınabilir." footer={<><Button variant="outline" onClick={onClose}>Vazgeç</Button><Button variant="destructive" onClick={() => onAction({ type: "delete", confirm })} disabled={busy || confirm !== org.name}>İşletmeyi sil (geri alınabilir)</Button></>}>
        <Field label={`Onay için “${org.name}” yazın`} htmlFor="delete-confirm"><Input id="delete-confirm" value={confirm} onChange={(event) => setConfirm(event.target.value)} autoComplete="off" /></Field>
      </AdminDialog>
    </>
  );
}

/* ------------------------------------------------------------ Kullanıcılar */

function readParam(name: string) {
  return typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get(name);
}

/** Kullanıcı ayrıntısı ?user= ile açılır; /admin/users/<id> bağlantısı da (işletmelerle aynı biçim) desteklenir. */
function UsersSection({ detailId }: { detailId: string | null }) {
  const { navigate } = useAdmin();
  const [search, setSearch] = useState(() => readParam("query") ?? "");
  const [status, setStatus] = useState("all");
  const [role, setRole] = useState("all");
  const [twoFactor, setTwoFactor] = useState("all");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string | null>(() => readParam("user") ?? detailId);
  const org = readParam("org");
  const urlUser = readParam("user") ?? detailId;
  const [seenUrlUser, setSeenUrlUser] = useState(urlUser);
  if (urlUser !== seenUrlUser) { setSeenUrlUser(urlUser); if (urlUser) setSelected(urlUser); }
  const query = useDebounced(search);
  const params = new URLSearchParams({ page: String(page), status, role, ...(twoFactor === "off" ? { twoFactor } : {}), ...(query ? { query } : {}), ...(org ? { org } : {}) });
  const list = useAdminQuery<{ items: User[]; total: number; page: number; pageSize: number }>(`users?${params}`);
  const close = () => { setSelected(null); if (urlUser) navigate(org ? `users?org=${org}` : "users"); };

  return (
    <div className={styles.page}>
      <PageHeader title="Kullanıcılar" description="Tüm işletmelerdeki kullanıcılar; rol, erişim, oturumlar, giriş geçmişi ve rızalar." actions={<ExportButton resource="users" query={`${params}`} />} />
      <Panel title={list.data ? `${num(list.data.total)} kullanıcı` : "Kullanıcılar"} description={org ? "Tek işletmeye filtreli" : "Satıra tıklayarak ayrıntıyı açın."} action={org ? <Link className={styles.linkButton} href="/admin/users">Filtreyi kaldır</Link> : undefined}>
        <Toolbar>
          <SearchField value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Ad, e-posta veya işletme" label="Kullanıcılarda ara" />
          <UnifiedSelect value={status} onValueChange={(value) => { setStatus(value); setPage(1); }} ariaLabel="Durum" options={[{ value: "all", label: "Tüm durumlar" }, { value: "active", label: "Aktif" }, { value: "invited", label: "Davet edildi" }, { value: "suspended", label: "Askıda" }]} />
          <UnifiedSelect value={role} onValueChange={(value) => { setRole(value); setPage(1); }} ariaLabel="Rol" options={[{ value: "all", label: "Tüm roller" }, ...["Owner", "Admin", "Manager", "Viewer"].map((value) => ({ value, label: value }))]} />
          <UnifiedSelect value={twoFactor} onValueChange={(value) => { setTwoFactor(value); setPage(1); }} ariaLabel="İki adımlı doğrulama" options={[{ value: "all", label: "2FA: tümü" }, { value: "off", label: "2FA kapalı olanlar" }]} />
        </Toolbar>
        <LoadState loading={list.loading} error={list.error} onRetry={list.reload} empty={!list.data}>
          <DataTable label="Kullanıcılar" empty="Bu süzgeçle eşleşen kullanıcı yok. Aramayı ya da süzgeci değiştirin." onRowClick={setSelected} activeRow={selected ?? undefined}
            columns={[{ key: "name", label: "Kullanıcı", width: "minmax(200px, 1.5fr)" }, { key: "org", label: "İşletme", width: "minmax(150px, 1.1fr)", hideOnMobile: true }, { key: "role", label: "Rol", width: "90px" }, { key: "status", label: "Durum", width: "130px" }, { key: "tfa", label: "2FA", width: "70px", hideOnMobile: true }, { key: "last", label: "Son etkinlik", width: "120px", align: "end", hideOnMobile: true }]}
            rows={(list.data?.items ?? []).map((user) => ({ id: user.id, cells: { name: <CellTitle title={user.name} meta={user.email} />, org: <span className={styles.muted}>{user.org_name}</span>, role: user.role, status: <StatusChip value={user.status} label={USER_STATUS_LABELS[user.status] ?? user.status} />, tfa: user.two_factor ? <span className={styles.positive}>Açık</span> : <span className={styles.muted}>Kapalı</span>, last: <span className={styles.muted}>{relative(user.last_active_at)}</span> } }))} />
          {list.data ? <Pager page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} /> : null}
        </LoadState>
      </Panel>
      <UserDrawer id={selected} onClose={close} onChanged={list.reload} />
    </div>
  );
}

type UserDetail = {
  user: User & { org_name?: string };
  sessions: { id: string; device?: string; ip?: string; location?: string; auth_method?: string; created_at: string; last_seen_at: string; revoked_at: string | null }[];
  logins: { id: string; ip: string; device: string; method: string; success: number; created_at: string }[];
  consents: { type: string; granted: number; version: string; created_at: string }[];
  memberships: { id: string; role: string; status: string; org_id: string; org_name: string }[];
  history: { id: string; admin_email: string; summary: string; created_at: string }[];
  ai: { requests: number; cost: number | null; tokens: number | null; support: number | null; last_at: string | null } | null;
  tickets: { id: string; number: number; subject: string; status: string; priority: string; updated_at: string }[];
};
const LOGIN_METHODS: Record<string, string> = { password: "Şifre", google: "Google", linkedin: "LinkedIn", apple: "Apple" };

function UserDrawer({ id, onClose, onChanged }: { id: string | null; onClose: () => void; onChanged: () => void }) {
  const { can } = useAdmin();
  const detail = useAdminQuery<UserDetail>(id ? `users/${id}` : null);
  const data = detail.data && detail.data.user.id === id ? detail.data : null;
  const [tab, setTab] = useState("access");
  const [role, setRole] = useState<string | null>(null);
  const [profile, setProfile] = useState<{ name: string; email: string } | null>(null);
  const [confirming, setConfirming] = useState<"suspend" | "reset_2fa" | "delete" | null>(null);
  const [loginLink, setLoginLink] = useState("");
  const { busy, run } = useAdminAction();
  const [lastId, setLastId] = useState(id);
  if (lastId !== id) { setLastId(id); setTab("access"); setRole(null); setProfile(null); setLoginLink(""); }
  const user = data?.user;
  const refresh = () => { detail.reload(); onChanged(); };
  const act = async (body: Record<string, unknown>) => {
    if (!user) return;
    const result = await run(() => adminFetch<{ message: string; path?: string }>(`users/${user.id}/actions`, { method: "POST", body }), (response) => response.message);
    if (result && typeof result === "object" && "path" in result && result.path) setLoginLink(`${window.location.origin}${result.path}`);
    if (result) refresh();
  };;
  const patch = async (body: Record<string, unknown>, message: string) => { if (user && await run(() => adminFetch(`users/${user.id}`, { method: "PATCH", body }), message)) { setRole(null); setProfile(null); refresh(); } };
  const revoke = async (sessionId: string) => { if (await run(() => adminFetch(`user-sessions/${sessionId}/revoke`, { method: "POST" }), "Oturum kapatıldı.")) refresh(); };
  const activeSessions = data?.sessions.filter((session) => !session.revoked_at) ?? [];
  const failedLogins = data?.logins.filter((login) => !login.success).length ?? 0;
  return (
    <>
    <AdminDrawer open={Boolean(id)} wide label="Kullanıcı ayrıntısı" onClose={onClose} title={user?.name ?? "Yükleniyor…"} subtitle={user ? <><StatusChip value={user.status} label={USER_STATUS_LABELS[user.status] ?? user.status} /><span>{user.email}</span><Link className={styles.linkButton} href={`/admin/organizations/${user.org_id}`}>{user.org_name ?? "İşletmeyi aç"}</Link></> : undefined}>
      <LoadState loading={detail.loading} error={detail.error} onRetry={detail.reload} empty={!data}>
        {user && data ? (
          <div className={styles.page}>
            <div className={styles.statGrid}>
              <StatBox label="Rol" value={user.role} />
              <StatBox label="İki adımlı doğrulama" value={user.two_factor ? "Açık" : "Kapalı"} />
              <StatBox label="Açık oturum" value={String(activeSessions.length)} />
              <StatBox label="Başarısız giriş" value={String(failedLogins)} detail="Son 30 kayıtta" />
              <StatBox label="AI maliyeti (30 gün)" value={`${((data.ai?.cost ?? 0) / 1_000_000).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })} USD`} detail={`${num(data.ai?.requests ?? 0)} istek · ${num(data.ai?.support ?? 0)} destek botu`} />
              <StatBox label="Destek talebi" value={String(data.tickets.length)} detail={`${data.tickets.filter((ticket) => ticket.status === "open" || ticket.status === "pending").length} açık`} />
            </div>
            <AdminTabs label="Kullanıcı bölümleri" value={tab} onChange={setTab} tabs={[{ value: "access", label: "Erişim" }, { value: "support", label: "Destek ve AI", count: data.tickets.length }, { value: "sessions", label: "Oturumlar", count: activeSessions.length }, { value: "logins", label: "Girişler", count: data.logins.length }, { value: "consents", label: "Rızalar ve üyelikler" }, { value: "history", label: "Geçmiş" }]} />
            {tab === "access" ? (
              <div className={styles.page}>
                <KeyValueList items={[{ label: "Son etkinlik", value: dateTime(user.last_active_at) }, { label: "Kayıt", value: dateTime(user.created_at, false) }, { label: "İşletme", value: user.org_name ?? user.org_id }]} />
                {user.status === "deleted" ? <p className={styles.muted}>Bu kullanıcı silinmiş; profil, rol ve durum değiştirilemez. Kayıtları denetim ve destek geçmişi için saklanır.</p> : null}
                {can("users.write") && user.status !== "deleted" ? (
                  <Panel title="Profil" description="Ad ve e-posta değişikliği denetim kaydına yazılır">
                    <div className={styles.formGrid}>
                      <Field label="Ad soyad" htmlFor="user-name"><Input id="user-name" value={profile?.name ?? user.name} maxLength={80} onChange={(event) => setProfile({ name: event.target.value, email: profile?.email ?? user.email })} /></Field>
                      <Field label="E-posta" htmlFor="user-email"><Input id="user-email" type="email" value={profile?.email ?? user.email} maxLength={160} onChange={(event) => setProfile({ name: profile?.name ?? user.name, email: event.target.value })} /></Field>
                    </div>
                    <div className={styles.actionsRow}>
                      <Button variant="outline" disabled={busy || !profile} onClick={() => setProfile(null)}>Vazgeç</Button>
                      <Button disabled={busy || !profile || (profile.name === user.name && profile.email === user.email)} onClick={() => profile && patch({ ...(profile.name !== user.name ? { name: profile.name } : {}), ...(profile.email !== user.email ? { email: profile.email } : {}) }, "Profil güncellendi.")}>Profili kaydet</Button>
                    </div>
                  </Panel>
                ) : null}
                {can("users.write") && user.status !== "deleted" ? (
                  <Panel title="Rol ve durum">
                    <div className={styles.actionsRow}>
                      <UnifiedSelect value={role ?? user.role} onValueChange={setRole} ariaLabel="Rol" options={["Owner", "Admin", "Manager", "Viewer"].map((value) => ({ value, label: value }))} />
                      <Button variant="outline" disabled={busy || !role || role === user.role} onClick={() => patch({ role }, "Rol güncellendi.")}>Rolü kaydet</Button>
                      {user.status === "suspended" ? <Button onClick={() => patch({ status: "active" }, "Kullanıcı etkinleştirildi.")} disabled={busy}>Etkinleştir</Button> : <Button variant="destructive" onClick={() => setConfirming("suspend")} disabled={busy}>Askıya al</Button>}
                      <Button variant="ghost" onClick={() => setConfirming("delete")} disabled={busy}>Kullanıcıyı sil</Button>
                    </div>
                  </Panel>
                ) : null}
                {can("users.support") ? (
                  <Panel title="Destek işlemleri">
                    <div className={styles.actionsRow}>
                      {user.status !== "deleted" ? <Button variant="outline" onClick={() => setConfirming("reset_2fa")} disabled={busy || !user.two_factor}>2FA&apos;yı sıfırla</Button> : null}
                      <Button variant="outline" onClick={() => act({ type: "revoke_sessions" })} disabled={busy || !activeSessions.length}>Tüm oturumları kapat</Button>
                      {user.status !== "deleted" ? <Button variant="outline" onClick={() => act({ type: "login_link" })} disabled={busy || user.status === "suspended"}>Giriş / şifre bağlantısı oluştur</Button> : null}
                      {user.status === "invited" ? <Button variant="outline" onClick={() => act({ type: "resend_invite" })} disabled={busy}>Daveti yeniden gönder</Button> : null}
                    </div>
                    {loginLink ? (
                      <div className={styles.linkBox}>
                        <span className={styles.fieldHint}>Tek kullanımlık, 24 saat geçerli. Kullanıcı bu bağlantıyla girer ve 1 saat içinde mevcut şifre olmadan yeni şifre belirleyebilir. Yalnız kullanıcıya güvenli kanaldan iletin.</span>
                        <div className={styles.actionsRow}><Input readOnly value={loginLink} aria-label="Giriş bağlantısı" onFocus={(event) => event.currentTarget.select()} /><Button variant="outline" onClick={() => void navigator.clipboard?.writeText(loginLink)}>Kopyala</Button></div>
                      </div>
                    ) : null}
                  </Panel>
                ) : null}
              </div>
            ) : null}
            {tab === "support" ? (
              <div className={styles.detailGrid}>
                <Panel title="Destek talepleri" action={<Link className={styles.linkButton} href={`/admin/tickets?query=${encodeURIComponent(user.email)}`}>Tümünü aç</Link>}>
                  <ul className={styles.attentionList}>{data.tickets.length ? data.tickets.map((ticket) => <li key={ticket.id}><Link href={`/admin/tickets/${ticket.id}`}>#{ticket.number} · {ticket.subject}</Link><span className={styles.actionsRow}><StatusChip value={ticket.status} label={TICKET_STATUS_LABELS[ticket.status] ?? ticket.status} /><small className={styles.muted}>{relative(ticket.updated_at)}</small></span></li>) : <li><span className={styles.muted}>Destek talebi yok.</span></li>}</ul>
                </Panel>
                <Panel title="AI kullanımı" description="Son 30 gün · destek botu dahil" action={<Link className={styles.linkButton} href="/admin/ai">AI kullanımı</Link>}>
                  <KeyValueList items={[{ label: "İstek", value: num(data.ai?.requests ?? 0) }, { label: "Token", value: tokens(data.ai?.tokens) }, { label: "Tahmini maliyet", value: `${((data.ai?.cost ?? 0) / 1_000_000).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })} USD` }, { label: "Son istek", value: relative(data.ai?.last_at ?? null) }]} />
                </Panel>
              </div>
            ) : null}
            {tab === "sessions" ? (
              <Panel title="Oturumlar" description="Kapatılan oturumlar altta">
                {data.sessions.length ? <DataTable label="Kullanıcı oturumları" columns={[{ key: "device", label: "Cihaz", width: "minmax(160px, 1.4fr)" }, { key: "where", label: "Giriş yöntemi", width: "minmax(150px, 1fr)", hideOnMobile: true }, { key: "seen", label: "Son görülme", width: "130px" }, { key: "actions", label: <span className="sr-only">İşlem</span>, width: "minmax(110px, auto)", align: "end" }]}
                  rows={data.sessions.map((session) => ({ id: session.id, cells: {
                    device: <CellTitle title={session.device ?? "Tarayıcı oturumu"} meta={`Açılış ${dateTime(session.created_at)}`} />,
                    where: <span className={styles.muted}>{session.auth_method === "access" ? "Giriş bağlantısıyla" : session.auth_method === "password" ? "E-posta ve şifreyle" : session.auth_method === "google" ? "Google ile" : [session.location, session.ip].filter(Boolean).join(" · ") || "—"}</span>,
                    seen: <span className={styles.muted}>{relative(session.last_seen_at)}</span>,
                    actions: session.revoked_at ? <Chip tone="neutral">Kapatıldı</Chip> : can("users.support") ? <Button variant="ghost" onClick={() => revoke(session.id)} disabled={busy}>Kapat</Button> : <Chip tone="success" dot>Açık</Chip>,
                  } }))} /> : <p className={styles.muted}>Oturum kaydı yok.</p>}
              </Panel>
            ) : null}
            {tab === "logins" ? (
              <Panel title="Giriş geçmişi" description="Son 30 deneme">
                <ul className={styles.attentionList}>{data.logins.length ? data.logins.map((login) => <li key={login.id}><span style={{ display: "grid" }}><span className={styles.actionsRow}><Chip tone={login.success ? "success" : "danger"} dot>{login.success ? "Başarılı" : "Başarısız"}</Chip><span className={styles.strong}>{LOGIN_METHODS[login.method] ?? login.method}</span></span><small className={styles.muted}>{login.device}</small></span><span className={styles.muted}><span className={styles.mono}>{login.ip}</span> · {relative(login.created_at)}</span></li>) : <li><span className={styles.muted}>Giriş kaydı yok.</span></li>}</ul>
              </Panel>
            ) : null}
            {tab === "consents" ? (
              <div className={styles.detailGrid}>
                <Panel title="Rıza kayıtları">
                  <ul className={styles.attentionList}>{data.consents.length ? data.consents.map((consent, index) => <li key={index}><span className={styles.strong}>{CONSENT_TYPE_LABELS[consent.type] ?? consent.type}<small className={styles.muted}> · {consent.version}</small></span><span className={styles.actionsRow}><Chip tone={consent.granted ? "success" : "warning"}>{consent.granted ? "Verildi" : "Geri alındı"}</Chip><small className={styles.muted}>{dateTime(consent.created_at, false)}</small></span></li>) : <li><span className={styles.muted}>Rıza kaydı yok.</span></li>}</ul>
                </Panel>
                <Panel title="Diğer işletme üyelikleri" description="Aynı e-posta ile">
                  <ul className={styles.attentionList}>{data.memberships.length ? data.memberships.map((member) => <li key={member.id}><Link href={`/admin/organizations/${member.org_id}`}>{member.org_name}</Link><span className={styles.muted}>{member.role} · {USER_STATUS_LABELS[member.status] ?? member.status}</span></li>) : <li><span className={styles.muted}>Başka üyelik yok.</span></li>}</ul>
                </Panel>
              </div>
            ) : null}
            {tab === "history" ? (
              <Panel title="Yönetici işlemleri">
                {data.history.length ? <ol className={styles.timeline}>{data.history.map((row) => <li key={row.id}><strong>{row.summary}</strong><span>{row.admin_email} · {dateTime(row.created_at)}</span></li>)}</ol> : <p className={styles.muted}>Bu kullanıcı için işlem yok.</p>}
              </Panel>
            ) : null}
          </div>
        ) : null}
      </LoadState>
    </AdminDrawer>
    <AdminConfirm open={confirming === "suspend"} onClose={() => setConfirming(null)} busy={busy} tone="destructive" title="Kullanıcı askıya alınsın mı?"
      description={user ? `${user.name} (${user.email}) panele giremez ve açık oturumları kapatılır. Etkinleştir ile geri alınır.` : undefined}
      confirmLabel="Askıya al" reasonLabel="Gerekçe (zorunlu)" onConfirm={(reason) => { setConfirming(null); void patch({ status: "suspended", reason }, "Kullanıcı askıya alındı; oturumları kapatıldı."); }} />
    <AdminConfirm open={confirming === "delete"} onClose={() => setConfirming(null)} busy={busy} tone="destructive" title="Kullanıcı silinsin mi?"
      description={user ? `${user.name} (${user.email}) işletmeden kaldırılır, bütün oturumları kapanır ve panele giremez. Kayıt denetim için saklanır.` : undefined}
      confirmLabel="Kullanıcıyı sil" reasonLabel="Gerekçe (zorunlu)" onConfirm={(reason) => { setConfirming(null); void act({ type: "delete", reason }); }} />
    <AdminConfirm open={confirming === "reset_2fa"} onClose={() => setConfirming(null)} busy={busy} title="İki adımlı doğrulama sıfırlansın mı?"
      description={user ? `${user.name} bir sonraki girişte yalnız şifreyle girer ve 2FA'yı yeniden kurması gerekir.` : undefined}
      confirmLabel="2FA'yı sıfırla" onConfirm={() => { setConfirming(null); void act({ type: "reset_2fa" }); }} />
    </>
  );
}
