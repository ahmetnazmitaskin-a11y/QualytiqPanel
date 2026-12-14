"use client";

import Link from "next/link";
import { Check, Plus, RotateCcw, Send, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Textarea } from "@/components/ui/textarea";
import { UnifiedSelect, ToggleChip } from "@/components/ui/controls";
import { ORG_STATUSES, ORG_STATUS_LABELS, PLAN_KEYS, PLAN_LABELS } from "@/lib/admin/permissions";
import { CellTitle, Chip, DataTable, Panel, type ChipTone } from "../workspace-kit";
import {
  AdminConfirm, AdminDialog, AdminDrawer, AdminTabs, Field, EmptyNote, LoadState, TagInput, adminFetch, dateTime, num, relative, useAdmin, useAdminAction, useAdminQuery,
} from "./admin-kit";
import styles from "./admin.module.css";

export default function Engage({ section }: { section: "tasks" | "campaigns" | "templates" | "leads" }) {
  if (section === "leads") return <Leads />;
  if (section === "campaigns") return <Campaigns />;
  if (section === "templates") return <Templates />;
  return <Tasks />;
}

/* ----------------------------------------------------------------- Site talepleri */

type Lead = { id: string; name: string; email: string; company: string; phone: string; topic: string; branches: string; message: string; status: "new" | "contacted" | "closed"; created_at: string };
const LEAD_TOPIC_LABELS: Record<string, string> = { sales: "Satış ve paketler", enterprise: "Enterprise teklifi", integration: "Entegrasyon talebi", partnership: "İş ortaklığı", other: "Diğer" };
const LEAD_STATUS_LABELS = { new: "Yeni", contacted: "İletişime geçildi", closed: "Kapatıldı" } as const;
const LEAD_STATUS_TONES: Record<Lead["status"], ChipTone> = { new: "danger", contacted: "info", closed: "neutral" };

/** Sitedeki iletişim formundan (/iletisim) gelen talepler. */
function Leads() {
  const { can } = useAdmin();
  const [status, setStatus] = useState("open");
  const list = useAdminQuery<{ items: Lead[]; counts: Record<Lead["status"], number> }>(`leads?status=${status}`);
  const [openId, setOpenId] = useState<string | null>(null);
  const { busy, run } = useAdminAction();
  const current = list.data?.items.find((item) => item.id === openId) ?? null;
  const counts = list.data?.counts;
  const update = async (lead: Lead, next: Lead["status"]) => { if (await run(() => adminFetch(`leads/${lead.id}`, { method: "PATCH", body: { status: next } }), "Talep güncellendi.")) list.reload(); };
  return (
    <div className={styles.page}>
      <PageHeader title="Site talepleri" description="Tanıtım sitesindeki iletişim formundan gelen satış, Enterprise ve entegrasyon talepleri. Her talep destek adresine de e-postayla bildirilir; yanıtla dediğinizde talep sahibine gider." />
      <AdminTabs label="Talep filtresi" value={status} onChange={setStatus} tabs={[
        { value: "open", label: "Açık", count: counts ? counts.new + counts.contacted : undefined }, { value: "new", label: "Yeni", count: counts?.new },
        { value: "contacted", label: "İletişime geçildi", count: counts?.contacted }, { value: "closed", label: "Kapatıldı", count: counts?.closed }, { value: "all", label: "Tümü" },
      ]} />
      <LoadState loading={list.loading} error={list.error} onRetry={list.reload} empty={!list.data}>
        {list.data ? (
          <Panel title={`${list.data.items.length} talep`} description="Yeniler üstte">
            {list.data.items.length ? (
              <DataTable label="Site talepleri" onRowClick={setOpenId} columns={[
                { key: "who", label: "Kişi", width: "minmax(220px, 1.6fr)" }, { key: "topic", label: "Konu", width: "minmax(150px, 1fr)", hideOnMobile: true },
                { key: "status", label: "Durum", width: "150px" }, { key: "date", label: "Tarih", width: "130px", align: "end" },
              ]} rows={list.data.items.map((lead) => ({ id: lead.id, cells: {
                who: <CellTitle title={lead.company ? `${lead.name} · ${lead.company}` : lead.name} meta={lead.email} />,
                topic: <span className={styles.muted}>{LEAD_TOPIC_LABELS[lead.topic] ?? lead.topic}</span>,
                status: <Chip tone={LEAD_STATUS_TONES[lead.status]}>{LEAD_STATUS_LABELS[lead.status]}</Chip>,
                date: <span className={styles.muted}>{relative(lead.created_at)}</span>,
              } }))} />
            ) : <EmptyNote>Bu süzgeçte talep yok; başka bir durum seçin.</EmptyNote>}
          </Panel>
        ) : null}
      </LoadState>
      <AdminDrawer open={Boolean(current)} label="Site talebi" onClose={() => setOpenId(null)} title={current?.name ?? ""} subtitle={current ? <span>{LEAD_TOPIC_LABELS[current.topic] ?? current.topic} · {dateTime(current.created_at)}</span> : undefined}>
        {current ? (
          <div className={styles.form}>
            <Field label="E-posta"><a href={`mailto:${current.email}`}>{current.email}</a></Field>
            {current.company ? <Field label="Şirket">{current.company}</Field> : null}
            {current.phone ? <Field label="Telefon"><a href={`tel:${current.phone.replace(/[^\d+]/g, "")}`}>{current.phone}</a></Field> : null}
            {current.branches ? <Field label="Şube sayısı">{current.branches}</Field> : null}
            <Field label="Mesaj"><p style={{ margin: 0, whiteSpace: "pre-line" }}>{current.message}</p></Field>
            {can("comms.write") ? (
              <Field label="Durum">
                <SegmentedControl ariaLabel="Talep durumu" value={current.status} disabled={busy} onValueChange={(next) => void update(current, next)} options={(Object.keys(LEAD_STATUS_LABELS) as Lead["status"][]).map((value) => ({ value, label: LEAD_STATUS_LABELS[value] }))} />
              </Field>
            ) : null}
            <Button asChild variant="outline"><a href={`mailto:${current.email}?subject=${encodeURIComponent("Qualytiq — talebiniz hakkında")}`}><Send size={16} aria-hidden="true" />E-postayla yanıtla</a></Button>
          </div>
        ) : null}
      </AdminDrawer>
    </div>
  );
}

/* ----------------------------------------------------------------------- Görevler */

type Task = { id: string; title: string; org_id: string | null; org_name: string | null; assignee_id: string | null; assignee_name: string | null; priority: "low" | "normal" | "high"; status: "open" | "done"; due_at: string | null; created_by: string; created_at: string; done_at: string | null };
type TaskList = { items: Task[]; counts: { open: number; mine: number; overdue: number; done7: number }; admins: { id: string; name: string }[] };
type AdminOption = { id: string; name: string };

const PRIORITY_LABELS = { low: "Düşük", normal: "Normal", high: "Yüksek" } as const;
const PRIORITY_TONES: Record<Task["priority"], ChipTone> = { low: "neutral", normal: "info", high: "danger" };

function Tasks() {
  const { can, session } = useAdmin();
  const [scope, setScope] = useState("mine");
  const query = scope === "done" ? "tasks?status=done" : `tasks?status=open${scope === "all" ? "" : `&scope=${scope}`}`;
  const list = useAdminQuery<TaskList>(query);
  const [creating, setCreating] = useState(false);
  const { busy, run } = useAdminAction();
  const [now] = useState(() => Date.now());
  const writable = can("tasks.write");
  const setStatus = async (task: Task, status: Task["status"]) => { if (await run(() => adminFetch(`tasks/${task.id}`, { method: "PATCH", body: { status } }), status === "done" ? "Görev tamamlandı." : "Görev yeniden açıldı.")) list.reload(); };
  /* Silme kalıcıdır (çöp kutusu yok); önce onay istenir. */
  const [deleting, setDeleting] = useState<Task | null>(null);
  const remove = async (task: Task) => { if (await run(() => adminFetch(`tasks/${task.id}`, { method: "DELETE" }), "Görev silindi.")) { setDeleting(null); list.reload(); } };
  const counts = list.data?.counts;
  return (
    <div className={styles.page}>
      <AdminConfirm open={Boolean(deleting)} onClose={() => setDeleting(null)} busy={busy} tone="destructive" title="Görev silinsin mi?"
        description={deleting ? `"${deleting.title}" kalıcı olarak silinir ve geri alınamaz. Yalnız kapatmak için Tamamlandı olarak işaretleyin.` : undefined} confirmLabel="Görevi sil" onConfirm={() => { if (deleting) void remove(deleting); }} />
      <PageHeader title="Görevler" description="Yönetici ekibinin takip listesi. İşletmeye bağlı görevler işletme ayrıntısında da görünür; tamamlanan ve silinen her görev denetim kaydına yazılır." actions={writable ? <Button onClick={() => setCreating(true)}><Plus size={16} aria-hidden="true" />Yeni görev</Button> : undefined} />
      <AdminTabs label="Görev filtresi" value={scope} onChange={setScope} tabs={[
        { value: "mine", label: "Bana atanan", count: counts?.mine }, { value: "overdue", label: "Gecikmiş", count: counts?.overdue }, { value: "unassigned", label: "Atanmamış" },
        { value: "all", label: "Tüm açıklar", count: counts?.open }, { value: "done", label: "Tamamlanan", count: counts?.done7 },
      ]} />
      <LoadState loading={list.loading} error={list.error} onRetry={list.reload} empty={!list.data}>
        {list.data ? (
          <Panel title={scope === "done" ? "Tamamlanan görevler" : "Açık görevler"} description={scope === "done" ? `Son 7 günde ${counts?.done7 ?? 0} görev kapandı` : "Son tarihi en yakın olan üstte"}>
            {list.data.items.length ? (
              <DataTable label="Görevler" columns={[
                { key: "done", label: <span className="sr-only">Durum</span>, width: "56px" }, { key: "title", label: "Görev", width: "minmax(220px, 2fr)" }, { key: "assignee", label: "Atanan", width: "minmax(120px, 1fr)", hideOnMobile: true },
                { key: "priority", label: "Öncelik", width: "100px" }, { key: "due", label: "Son tarih", width: "130px" }, { key: "actions", label: <span className="sr-only">İşlem</span>, width: "56px", align: "end" },
              ]} rows={list.data.items.map((task) => {
                const overdue = task.status === "open" && task.due_at && Date.parse(task.due_at) < now;
                return { id: task.id, cells: {
                  done: writable ? <Button variant="ghost" size="icon" disabled={busy} onClick={() => setStatus(task, task.status === "open" ? "done" : "open")} aria-label={task.status === "open" ? `${task.title} görevini tamamla` : `${task.title} görevini yeniden aç`}>{task.status === "open" ? <Check size={16} /> : <RotateCcw size={16} />}</Button> : null,
                  title: <CellTitle title={<span style={task.status === "done" ? { textDecoration: "line-through", color: "var(--muted)" } : undefined}>{task.title}</span>} meta={<>{task.org_id ? <Link href={`/admin/organizations/${task.org_id}`}>{task.org_name}</Link> : "Genel"} · {task.created_by} · {relative(task.created_at)}</>} />,
                  assignee: <span className={styles.muted}>{task.assignee_id === session.admin.id ? "Siz" : task.assignee_name ?? "Atanmamış"}</span>,
                  priority: <Chip tone={PRIORITY_TONES[task.priority]}>{PRIORITY_LABELS[task.priority]}</Chip>,
                  due: <span className={overdue ? styles.danger : styles.muted}>{task.status === "done" ? `Bitti ${relative(task.done_at ?? task.created_at)}` : task.due_at ? dateTime(task.due_at, false) : "Yok"}</span>,
                  actions: writable ? <Button variant="ghost" size="icon" disabled={busy} onClick={() => setDeleting(task)} aria-label={`${task.title} görevini sil`}><Trash2 size={16} /></Button> : null,
                } };
              })} />
            ) : <EmptyNote>Bu süzgeçte görev yok; başka bir kapsam seçin.</EmptyNote>}
          </Panel>
        ) : null}
      </LoadState>
      <CreateTaskDialog open={creating} admins={list.data?.admins ?? []} onClose={() => setCreating(false)} onCreated={() => { setCreating(false); list.reload(); }} />
    </div>
  );
}

/** Görev oluşturma; işletme ayrıntısından orgId ile de açılır. */
export function CreateTaskDialog({ open, onClose, onCreated, admins, orgId, orgName }: { open: boolean; onClose: () => void; onCreated: () => void; admins: AdminOption[]; orgId?: string; orgName?: string }) {
  const { session } = useAdmin();
  const [form, setForm] = useState({ title: "", assigneeId: "", priority: "normal", due: "" });
  const { busy, run } = useAdminAction();
  const submit = async () => {
    const body = { title: form.title, orgId, assigneeId: form.assigneeId || session.admin.id, priority: form.priority, dueAt: form.due ? new Date(`${form.due}T18:00:00`).toISOString() : null };
    if (await run(() => adminFetch("tasks", { method: "POST", body }), "Görev oluşturuldu.")) { setForm({ title: "", assigneeId: "", priority: "normal", due: "" }); onCreated(); }
  };
  const options = (admins.length ? admins : [{ id: session.admin.id, name: session.admin.name }]).map((admin) => ({ value: admin.id, label: admin.id === session.admin.id ? `${admin.name} (siz)` : admin.name }));
  return (
    <AdminDialog open={open} onClose={onClose} title="Yeni görev" description={orgName ? `${orgName} işletmesine bağlanır.` : undefined} footer={<><Button variant="outline" onClick={onClose}>Vazgeç</Button><Button onClick={submit} disabled={busy || form.title.trim().length < 3}>Oluştur</Button></>}>
      <div className={styles.formGrid}>
        <Field label="Görev" htmlFor="task-title" wide required><Input id="task-title" value={form.title} maxLength={200} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Ör. Yenileme öncesi arama yap" /></Field>
        <Field label="Atanan"><UnifiedSelect value={form.assigneeId || session.admin.id} onValueChange={(value) => setForm({ ...form, assigneeId: value })} ariaLabel="Atanan" options={options} /></Field>
        <Field label="Öncelik"><SegmentedControl value={form.priority as Task["priority"]} onValueChange={(value) => setForm({ ...form, priority: value })} ariaLabel="Öncelik" options={[{ value: "low", label: "Düşük" }, { value: "normal", label: "Normal" }, { value: "high", label: "Yüksek" }]} /></Field>
        <Field label="Son tarih (isteğe bağlı)" htmlFor="task-due"><Input id="task-due" type="date" value={form.due} onChange={(event) => setForm({ ...form, due: event.target.value })} /></Field>
      </div>
    </AdminDialog>
  );
}

/* -------------------------------------------------------------------- Kampanyalar */

type Audience = { plans: string[]; statuses: string[]; tags: string[]; roles: string[] };
type Campaign = { id: string; title: string; channel: "email" | "in_app"; subject: string; body: string; audience: string; recipients: number; status: "draft" | "scheduled" | "queued" | "sending" | "sent" | "cancelled"; scheduled_at: string | null; created_by: string; created_at: string; updated_at: string };

const CAMPAIGN_STATUS: Record<Campaign["status"], { label: string; tone: ChipTone }> = { draft: { label: "Taslak", tone: "neutral" }, scheduled: { label: "Planlandı", tone: "info" }, queued: { label: "Kuyrukta", tone: "info" }, sending: { label: "Gönderiliyor", tone: "info" }, sent: { label: "Gönderildi", tone: "success" }, cancelled: { label: "İptal", tone: "warning" } };
const ROLES = [{ value: "Owner", label: "İşletme sahibi" }, { value: "Admin", label: "Yönetici" }, { value: "Manager", label: "Şube müdürü" }, { value: "Viewer", label: "İzleyici" }];
const EMPTY_AUDIENCE: Audience = { plans: [], statuses: ["active", "trial"], tags: [], roles: ["Owner"] };

function Campaigns() {
  const { can } = useAdmin();
  const list = useAdminQuery<{ items: Campaign[] }>("campaigns");
  const [editing, setEditing] = useState<Campaign | "new" | null>(null);
  return (
    <div className={styles.page}>
      <PageHeader title="Kampanyalar" description="Müşterilere e-posta veya uygulama içi duyuru. Kitle paket, durum, etiket ve role göre seçilir; alıcı sayısı canlı hesaplanır. Gönderim e-posta servisi bağlanınca kuyruktan yapılır." actions={can("comms.write") ? <Button onClick={() => setEditing("new")}><Plus size={16} aria-hidden="true" />Yeni kampanya</Button> : undefined} />
      <LoadState loading={list.loading} error={list.error} onRetry={list.reload} empty={!list.data}>
        {list.data ? (
          <Panel title={list.data.items.length ? `${list.data.items.length} kampanya` : "Kampanyalar"}>
            <DataTable label="Kampanyalar" empty="Henüz kampanya yok. Yeni kampanya ile e-posta veya uygulama içi duyuru hazırlayın." onRowClick={(id) => setEditing(list.data!.items.find((item) => item.id === id) ?? null)} columns={[
              { key: "title", label: "Kampanya", width: "minmax(220px, 2fr)" }, { key: "channel", label: "Kanal", width: "130px", hideOnMobile: true }, { key: "recipients", label: "Alıcı", width: "90px", align: "end" },
              { key: "when", label: "Zaman", width: "minmax(130px, 1fr)", hideOnMobile: true }, { key: "status", label: "Durum", width: "120px", align: "end" },
            ]} rows={list.data.items.map((item) => ({ id: item.id, cells: {
              title: <CellTitle title={item.title} meta={`${item.created_by} · ${relative(item.created_at)}`} />,
              channel: <span className={styles.muted}>{item.channel === "email" ? "E-posta" : "Uygulama içi"}</span>,
              recipients: <span className={styles.strong}>{num(item.recipients)}</span>,
              when: <span className={styles.muted}>{item.scheduled_at ? dateTime(item.scheduled_at) : "—"}</span>,
              status: <Chip tone={CAMPAIGN_STATUS[item.status].tone} dot>{CAMPAIGN_STATUS[item.status].label}</Chip>,
            } }))} />
          </Panel>
        ) : null}
      </LoadState>
      <CampaignDrawer campaign={editing} onClose={() => setEditing(null)} onChanged={list.reload} />
    </div>
  );
}

function CampaignDrawer({ campaign, onClose, onChanged }: { campaign: Campaign | "new" | null; onClose: () => void; onChanged: () => void }) {
  const open = campaign !== null;
  const key = campaign === "new" ? "new" : campaign?.id ?? "none";
  const [dirty, setDirty] = useState(false);
  return (
    <AdminDrawer open={open} wide label="Kampanya" onClose={onClose} dirty={dirty} title={campaign === "new" ? "Yeni kampanya" : campaign?.title ?? ""} subtitle={campaign && campaign !== "new" ? <><Chip tone={CAMPAIGN_STATUS[campaign.status].tone} dot>{CAMPAIGN_STATUS[campaign.status].label}</Chip><span>{campaign.created_by} · {dateTime(campaign.created_at)}</span></> : undefined}>
      {open ? <CampaignEditor key={key} campaign={campaign === "new" ? null : campaign} onClose={onClose} onChanged={onChanged} onDirty={setDirty} /> : null}
    </AdminDrawer>
  );
}

function CampaignEditor({ campaign, onClose, onChanged, onDirty }: { campaign: Campaign | null; onClose: () => void; onChanged: () => void; onDirty: (dirty: boolean) => void }) {
  const { can } = useAdmin();
  const editable = can("comms.write") && (!campaign || campaign.status === "draft" || campaign.status === "scheduled");
  const [form, setForm] = useState(() => ({
    title: campaign?.title ?? "", channel: campaign?.channel ?? "email", subject: campaign?.subject ?? "", body: campaign?.body ?? "",
    audience: campaign ? { ...EMPTY_AUDIENCE, ...(JSON.parse(campaign.audience) as Partial<Audience>) } : EMPTY_AUDIENCE,
  }));
  const [initial, setInitial] = useState(() => JSON.stringify(form));
  const formDirty = editable && JSON.stringify(form) !== initial;
  useEffect(() => { onDirty(formDirty); return () => onDirty(false); }, [formDirty, onDirty]);
  const [estimate, setEstimate] = useState<{ users: number; orgs: number } | null>(null);
  const [scheduleAt, setScheduleAt] = useState("");
  const [confirmSend, setConfirmSend] = useState(false);
  const { busy, run } = useAdminAction();
  const audienceKey = JSON.stringify(form.audience);
  useEffect(() => {
    /* Kitle hızla değiştirilirken geç gelen eski tahmin yeni kitlenin sayısını ezmesin. */
    let stale = false;
    const timer = window.setTimeout(() => { adminFetch<{ users: number; orgs: number }>("campaigns/estimate", { method: "POST", body: { audience: JSON.parse(audienceKey) } }).then((value) => { if (!stale) setEstimate(value); }).catch(() => { if (!stale) setEstimate(null); }); }, 250);
    return () => { stale = true; window.clearTimeout(timer); };
  }, [audienceKey]);
  const toggle = (field: keyof Audience, value: string) => setForm((current) => {
    const list = current.audience[field];
    return { ...current, audience: { ...current.audience, [field]: list.includes(value) ? list.filter((item) => item !== value) : [...list, value] } };
  });
  const save = async () => {
    const body = { title: form.title, channel: form.channel, subject: form.subject, body: form.body, audience: form.audience };
    const result = await run(() => adminFetch<{ id: string }>(campaign ? `campaigns/${campaign.id}` : "campaigns", { method: campaign ? "PATCH" : "POST", body }), "Taslak kaydedildi.");
    if (result) { setInitial(JSON.stringify(form)); onChanged(); }
    return result?.id ?? null;
  };
  const act = async (type: "schedule" | "send" | "cancel") => {
    const id = campaign && type === "cancel" ? campaign.id : await save();
    if (!id) return;
    const result = await run(() => adminFetch<{ message: string }>(`campaigns/${id}/actions`, { method: "POST", body: { type, scheduledAt: type === "schedule" ? new Date(scheduleAt).toISOString() : undefined } }), (data) => data.message);
    if (result) { onChanged(); onClose(); }
  };
  const valid = form.title.trim().length >= 3 && form.body.trim().length > 0 && (form.channel === "in_app" || form.subject.trim().length > 0);
  const chips = (field: keyof Audience, options: { value: string; label: string }[], label: string) => (
    <span className={styles.actionsRow} role="group" aria-label={label}>{options.map((option) => { const on = form.audience[field].includes(option.value); return <ToggleChip key={option.value} disabled={!editable} onClick={() => toggle(field, option.value)} active={on}>{option.label}</ToggleChip>; })}</span>
  );
  return (
    <div className={styles.page}>
      <div className={styles.formGrid}>
        <Field label="Başlık (iç kullanım)" htmlFor="cmp-title"><Input id="cmp-title" value={form.title} disabled={!editable} maxLength={120} onChange={(event) => setForm({ ...form, title: event.target.value })} /></Field>
        <Field label="Kanal"><SegmentedControl value={form.channel} disabled={!editable} onValueChange={(value) => setForm({ ...form, channel: value })} ariaLabel="Kanal" options={[{ value: "email", label: "E-posta" }, { value: "in_app", label: "Uygulama içi" }]} /></Field>
        {form.channel === "email" ? <Field label="E-posta konusu" htmlFor="cmp-subject" wide><Input id="cmp-subject" value={form.subject} disabled={!editable} maxLength={160} onChange={(event) => setForm({ ...form, subject: event.target.value })} /></Field> : null}
        <Field label="Metin" htmlFor="cmp-body" hint="{{first_name}} ve {{business_name}} alıcıya göre doldurulur." wide><Textarea id="cmp-body" rows={7} value={form.body} disabled={!editable} maxLength={6000} onChange={(event) => setForm({ ...form, body: event.target.value })} /></Field>
      </div>
      <Panel title="Hedef kitle" description="Boş bırakılan grup filtrelenmez" action={<span className={styles.strong} aria-live="polite">{estimate ? `${num(estimate.users)} kişi · ${num(estimate.orgs)} işletme` : "Hesaplanıyor…"}</span>}>
        <div className={styles.formGrid}>
          <Field label="Paketler" wide>{chips("plans", PLAN_KEYS.map((key) => ({ value: key, label: PLAN_LABELS[key] })), "Paketler")}</Field>
          <Field label="İşletme durumu" wide>{chips("statuses", ORG_STATUSES.filter((status) => status !== "deleted").map((status) => ({ value: status, label: ORG_STATUS_LABELS[status] })), "İşletme durumu")}</Field>
          <Field label="Kullanıcı rolü" wide>{chips("roles", ROLES, "Kullanıcı rolü")}</Field>
          <Field label="Etiketler (hepsini taşıyan işletmeler)" htmlFor="cmp-tags" wide><TagInput id="cmp-tags" value={form.audience.tags} disabled={!editable} onChange={(tags) => setForm({ ...form, audience: { ...form.audience, tags } })} /></Field>
        </div>
      </Panel>
      {editable ? (
        <Panel title="Gönderim">
          <div className={styles.actionsRow}>
            <Button variant="outline" onClick={() => void save()} disabled={busy || !valid}>Taslağı kaydet</Button>
            <label className="sr-only" htmlFor="cmp-at">Gönderim zamanı</label>
            <Input id="cmp-at" type="datetime-local" value={scheduleAt} onChange={(event) => setScheduleAt(event.target.value)} style={{ width: "auto" }} />
            <Button variant="outline" onClick={() => act("schedule")} disabled={busy || !valid || !scheduleAt || !estimate?.users}>Planla</Button>
            <Button onClick={() => setConfirmSend(true)} disabled={busy || !valid || !estimate?.users}><Send size={16} aria-hidden="true" />Şimdi gönder</Button>
            {campaign ? <Button variant="ghost" onClick={() => act("cancel")} disabled={busy}>Kampanyayı iptal et</Button> : null}
          </div>
        </Panel>
      ) : <p className={styles.muted}>{campaign?.status === "sent" ? `Gönderildi · ${num(campaign.recipients)} kişiye ulaştı · ${dateTime(campaign.updated_at)}` : campaign?.status === "queued" || campaign?.status === "sending" ? `Gönderiliyor · ${dateTime(campaign.scheduled_at ?? campaign.updated_at)}` : "Bu kampanya iptal edildi; düzenlenemez."}</p>}
      <AdminDialog open={confirmSend} onClose={() => setConfirmSend(false)} title="Kampanya gönderilsin mi?" description={`${num(estimate?.users ?? 0)} kişiye ${form.channel === "email" ? "e-posta gönderilecek (yalnız pazarlama izni verenlere)" : "uygulama içi duyuru gösterilecek (14 gün)"}. Bu işlem geri alınamaz.`} footer={<><Button variant="outline" onClick={() => setConfirmSend(false)}>Vazgeç</Button><Button onClick={() => { setConfirmSend(false); void act("send"); }} disabled={busy}>Gönder</Button></>} />
    </div>
  );
}

/* --------------------------------------------------------------- E-posta şablonları */

type Template = { key: string; name: string; description: string; subject: string; body: string; variables: string; updated_at: string; updated_by: string | null };

const SAMPLE: Record<string, string> = {
  first_name: "Elif", business_name: "Moda Kahve", dashboard_url: "https://app.qualytiq.com", days_left: "3", trial_end_date: "4 Ekim 2026", trial_days: "14", trial_ai_quota: "10",
  plans_url: "https://app.qualytiq.com/paketler", invoice_number: "QTQ-2026-0412", amount: "79,00 USD", billing_url: "https://app.qualytiq.com/fatura", invoice_url: "https://app.qualytiq.com/fatura/QTQ-2026-0412",
  grace_days: "7", reset_url: "https://app.qualytiq.com/sifre", expires_minutes: "30", inviter_name: "Mert Kaya", role: "Şube müdürü", invite_url: "https://app.qualytiq.com/davet",
  period: "22–28 Eylül", new_reviews: "48", reviews_answered: "41", rating: "4,6", pending: "7", top_topic: "Servis hızı", report_url: "https://app.qualytiq.com/raporlar",
  branch_name: "Kadıköy", platform: "Google", review_excerpt: "Siparişim 40 dakika gecikti, kimse ilgilenmedi…", review_url: "https://app.qualytiq.com/yorumlar/123",
};
const fill = (text: string) => text.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (match, name: string) => SAMPLE[name] ?? match);

function Templates() {
  const list = useAdminQuery<{ items: Template[] }>("templates");
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [templateDirty, setTemplateDirty] = useState(false);
  const current = list.data?.items.find((item) => item.key === openKey) ?? null;
  return (
    <div className={styles.page}>
      <PageHeader title="E-posta şablonları" description="Sistemin otomatik gönderdiği e-postalar. Yalnız her şablonun tanımlı değişkenleri kullanılabilir; kaydederken tanımsız değişken reddedilir." />
      <LoadState loading={list.loading} error={list.error} onRetry={list.reload} empty={!list.data}>
        {list.data ? (
          <Panel title={`${list.data.items.length} şablon`}>
            <DataTable label="E-posta şablonları" onRowClick={setOpenKey} columns={[
              { key: "name", label: "Şablon", width: "minmax(200px, 1.2fr)" }, { key: "subject", label: "Konu", width: "minmax(220px, 2fr)", hideOnMobile: true }, { key: "updated", label: "Son değişiklik", width: "minmax(150px, 1fr)", align: "end" },
            ]} rows={list.data.items.map((item) => ({ id: item.key, cells: {
              name: <CellTitle title={item.name} meta={item.description} />,
              subject: <span className={styles.muted}>{item.subject}</span>,
              updated: <span className={styles.muted}>{relative(item.updated_at)} · {item.updated_by ?? "sistem"}</span>,
            } }))} />
          </Panel>
        ) : null}
      </LoadState>
      <AdminDrawer open={Boolean(current)} wide label="Şablon düzenleyici" onClose={() => setOpenKey(null)} dirty={templateDirty} title={current?.name ?? ""} subtitle={current ? <span>{current.description}</span> : undefined}>
        {current ? <TemplateEditor key={current.key} template={current} onSaved={list.reload} onDirty={setTemplateDirty} /> : null}
      </AdminDrawer>
    </div>
  );
}

function TemplateEditor({ template, onSaved, onDirty }: { template: Template; onSaved: () => void; onDirty: (dirty: boolean) => void }) {
  const { can } = useAdmin();
  const editable = can("comms.write");
  const [subject, setSubject] = useState(template.subject);
  const [body, setBody] = useState(template.body);
  const area = useRef<HTMLTextAreaElement>(null);
  const { busy, run } = useAdminAction();
  const variables = template.variables.split(",").filter(Boolean);
  const unknown = Array.from(new Set(Array.from(`${subject} ${body}`.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/g), (match) => match[1]).filter((name) => !variables.includes(name))));
  const dirty = subject !== template.subject || body !== template.body;
  useEffect(() => { onDirty(dirty); return () => onDirty(false); }, [dirty, onDirty]);
  const insert = (name: string) => {
    const node = area.current;
    const token = `{{${name}}}`;
    if (!node) { setBody(body + token); return; }
    const start = node.selectionStart ?? body.length;
    const end = node.selectionEnd ?? start;
    setBody(body.slice(0, start) + token + body.slice(end));
    requestAnimationFrame(() => { node.focus(); node.setSelectionRange(start + token.length, start + token.length); });
  };
  const save = async () => { if (await run(() => adminFetch(`templates/${template.key}`, { method: "PATCH", body: { subject, body } }), "Şablon kaydedildi.")) onSaved(); };
  const test = () => run(() => adminFetch<{ message: string }>(`templates/${template.key}/test`, { method: "POST" }), (data) => data.message);
  return (
    <div className={styles.page}>
      <Field label="Konu" htmlFor="tpl-subject"><Input id="tpl-subject" value={subject} disabled={!editable} maxLength={160} onChange={(event) => setSubject(event.target.value)} /></Field>
      <Field label="Metin" htmlFor="tpl-body"><Textarea ref={area} id="tpl-body" rows={10} value={body} disabled={!editable} maxLength={6000} onChange={(event) => setBody(event.target.value)} /></Field>
      <div>
        <p className={styles.muted} style={{ margin: "0 0 6px" }}>Kullanılabilir değişkenler{editable ? " · eklemek için tıklayın" : ""}</p>
        <span className={styles.actionsRow}>{variables.map((name) => <ToggleChip key={name} disabled={!editable} onClick={() => insert(name)} active={false}><span className={styles.mono}>{`{{${name}}}`}</span></ToggleChip>)}</span>
      </div>
      {unknown.length ? <p className={styles.danger} role="alert">Tanımsız değişken: {unknown.map((name) => `{{${name}}}`).join(", ")}</p> : null}
      <section aria-label="Önizleme">
        <p className={styles.muted} style={{ margin: "0 0 6px" }}>Önizleme · örnek verilerle</p>
        <div className={styles.preview}><h3>{fill(subject)}</h3><p>{fill(body)}</p></div>
      </section>
      {editable ? (
        <div className={styles.actionsRow}>
          <Button onClick={save} disabled={busy || !dirty || unknown.length > 0 || !subject.trim() || !body.trim()}>Kaydet</Button>
          <Button variant="outline" onClick={() => { setSubject(template.subject); setBody(template.body); }} disabled={busy || !dirty}>Değişiklikleri geri al</Button>
          <Button variant="ghost" onClick={() => void test()} disabled={busy}><Send size={16} aria-hidden="true" />Kendime test gönder</Button>
        </div>
      ) : null}
      <p className={styles.muted}>Son değişiklik {dateTime(template.updated_at)} · {template.updated_by ?? "sistem"}</p>
    </div>
  );
}
