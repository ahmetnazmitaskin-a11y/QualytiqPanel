"use client";

import Link from "next/link";
import { KeyRound, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { SearchField } from "@/components/ui/search-field";
import { Textarea } from "@/components/ui/textarea";
import { UnifiedSelect } from "@/components/ui/controls";
import { AdminTwoFactor } from "./two-factor-panel";
import { ADMIN_ROLE_LABELS, ADMIN_ROLES, CONSENT_TYPE_LABELS, DATA_REQUEST_STATUS_LABELS, DATA_REQUEST_TYPE_LABELS, EMAIL_PATTERN, passwordProblem, type AdminRole } from "@/lib/admin/permissions";
import { CellTitle, Chip, DataTable, Grid, KeyValueList, Panel, SettingRow, StatStrip, Switch, Toolbar } from "../workspace-kit";
import { AdminConfirm, AdminDialog, ExportButton, Field, LoadState, useUnsavedWarning, Pager, StatusChip, adminFetch, dateTime, num, relative, useAdmin, useAdminAction, useAdminQuery } from "./admin-kit";
import { useDebounced } from "./sections-customers";
import styles from "./admin.module.css";

/** Türkçe etiket önde, iç kod ikincil meta olarak sonda. */
const EFFORT_OPTIONS = [{ value: "none", label: "Yok · en hızlı (none)" }, { value: "low", label: "Düşük (low)" }, { value: "medium", label: "Orta (medium)" }, { value: "high", label: "Yüksek · en derin (high)" }];
const EFFORT_FIELDS: [string, string, string][] = [
  ["ai_effort_analysis", "Sınıflandırma", "Niyet, 9 risk başlığı, güven, dil"],
  ["ai_effort_reply", "Yanıt (tam yol)", "Standart taslak"],
  ["ai_effort_reply_fast", "Yanıt (hızlı yol)", "Kısa teşekkür / genel memnuniyet, tek çağrı"],
  ["ai_effort_reply_complex", "Yanıt (karmaşık)", "Riskli, 1–2★, uzun veya çok konulu (D14)"],
  ["ai_effort_quality", "Safety Review + Quality", "Taslak denetimi"],
  ["ai_effort_humanize", "Doğallaştırma", "Anlamı değiştirmeden dil"],
  ["ai_effort_insights", "AI İçgörüler", "Analiz belgesi"],
  ["ai_effort_report", "Rapor özeti", "Yönetici özeti"],
  ["ai_effort_sample", "Örnek yorum üretimi", "Demo ve test"],
  ["ai_effort_assistant", "Asistan ve destek", "Qualytiq AI ve destek botu (en fazla low)"],
];

/** AI Yanıt Karar Politikası eşikleri (lib/reviews/policy.ts › THRESHOLD_KEYS). "ratio" alanları 0–1, "count" alanları 0 veya pozitif tam sayıdır. */
const POLICY_FIELDS: [string, string, string, "ratio" | "count"][] = [
  ["policy_conf_block", "Güven: engel sınırı", "Altında yanıt üretilmez · B10", "ratio"],
  ["policy_conf_auto", "Güven: otomatik sınırı", "Altında taslak + onay · D12", "ratio"],
  ["policy_lang_block", "Dil güveni: engel", "Altında yanıt üretilmez · B10", "ratio"],
  ["policy_lang_auto", "Dil güveni: otomatik", "Altında otomatik yayın olmaz · A7", "ratio"],
  ["policy_quality_auto", "Kalite eşiği", "Altında yeniden üretilir; 2 denemede engel · B11", "ratio"],
  ["policy_spam_block", "Spam: engel", "Üstünde yanıt üretilmez · B02", "ratio"],
  ["policy_spam_draft", "Spam: onay", "Üstünde taslak + onay", "ratio"],
  ["policy_learning_min", "Öğrenme dönemi", "Onaylı AI yanıtı sayısı · D15", "count"],
  ["policy_edit_rate_max", "Düzenleme oranı sınırı", "Son 30 gün · A10", "ratio"],
  ["policy_auto_per_hour", "Saatlik otomatik yanıt", "Şube başına · A13", "count"],
  ["policy_fast_max_chars", "Hızlı yol karakter sınırı", "Tek çağrılı kısa yanıt yolu", "count"],
  ["policy_long_chars", "Uzun yorum sınırı", "Üstünde karmaşık yanıt yolu · D14", "count"],
  ["policy_crisis_count", "Kriz eşiği", "Penceredeki ≤2★ yorum sayısı · B09", "count"],
  ["policy_crisis_window_min", "Kriz penceresi (dk)", "Kriz sayım süresi · B09", "count"],
];

/** Eşik değeri geçersizse kısa Türkçe açıklama döndürür. */
function policyProblem(kind: "ratio" | "count", raw: string | undefined) {
  const value = (raw ?? "").trim().replace(",", ".");
  if (!value) return "Değer gerekli";
  const number = Number(value);
  if (!Number.isFinite(number)) return "Sayı yazın";
  if (kind === "ratio" && (number < 0 || number > 1)) return "0 ile 1 arasında olmalı (ör. 0,85)";
  if (kind === "count" && (number < 0 || !Number.isInteger(number))) return "0 veya pozitif tam sayı olmalı";
  return null;
}

const ACCESS_KEYS = ["maintenance_mode", "maintenance_message", "maintenance_until", "site_maintenance_mode", "site_maintenance_message", "site_maintenance_until", "signup_open"];

export default function System({ section }: { section: "compliance" | "audit" | "settings" | "admins" }) {
  if (section === "compliance") return <Compliance />;
  if (section === "audit") return <Audit />;
  if (section === "admins") return <Admins />;
  return <Settings />;
}

/* ------------------------------------------------------------ KVKK ve rızalar */

type DataRequest = { id: string; org_id: string; org_name: string; email: string; type: string; status: string; due_at: string; created_at: string; resolved_at: string | null; note: string };
type ComplianceData = { summary: { type: string; granted: number; count: number }[]; records: { items: { id: string; org_id: string; org_name: string; email: string; last_at: string; types: { type: string; granted: number; version: string; at: string }[] }[]; total: number; page: number; pageSize: number }; requests: DataRequest[] };

function Compliance() {
  const { can } = useAdmin();
  const [type, setType] = useState("all");
  const [page, setPage] = useState(1);
  const data = useAdminQuery<ComplianceData>(`compliance?type=${type}&page=${page}`);
  const [editing, setEditing] = useState<DataRequest | null>(null);
  const [now] = useState(() => Date.now());
  const count = (consentType: string, granted: number) => data.data?.summary.find((row) => row.type === consentType && row.granted === granted)?.count ?? 0;
  return (
    <div className={styles.page}>
      <PageHeader title="KVKK ve rızalar" description="Kullanıcı rızaları, geri alımlar ve veri sahibi başvuruları. Başvurular en geç 30 gün içinde sonuçlandırılır." />
      <LoadState loading={data.loading} error={data.error} onRetry={data.reload} empty={!data.data}>
        {data.data ? (
          <div className={styles.page}>
            <StatStrip label="Rıza özeti" items={Object.entries(CONSENT_TYPE_LABELS).map(([key, label], index) => ({ label, value: count(key, 1), tone: (["violet", "teal", "amber", "green"] as const)[index], detail: count(key, 0) ? `${count(key, 0)} geri alındı / reddedildi` : "Geri alma yok" }))} />
            <Panel title="Veri sahibi başvuruları" description="Erişim, kopya, silme ve düzeltme talepleri">
              <DataTable label="Veri sahibi başvuruları" empty="Veri sahibi başvurusu yok." onRowClick={can("compliance.write") ? (id) => setEditing(data.data!.requests.find((item) => item.id === id) ?? null) : undefined}
                columns={[{ key: "who", label: "Başvuran", width: "minmax(190px, 1.4fr)" }, { key: "type", label: "Tür", width: "110px" }, { key: "status", label: "Durum", width: "130px" }, { key: "due", label: "Son tarih", width: "130px", align: "end" }]}
                rows={data.data.requests.map((request) => { const overdue = !["completed", "rejected"].includes(request.status) && new Date(request.due_at).getTime() < now; return { id: request.id, cells: {
                  who: <CellTitle title={request.email} meta={<Link className={styles.linkButton} href={`/admin/organizations/${request.org_id}`}>{request.org_name}</Link>} />,
                  type: DATA_REQUEST_TYPE_LABELS[request.type] ?? request.type,
                  status: <StatusChip value={request.status} label={DATA_REQUEST_STATUS_LABELS[request.status] ?? request.status} />,
                  due: <span className={overdue ? styles.danger : styles.muted}>{["completed", "rejected"].includes(request.status) ? dateTime(request.resolved_at, false) : relative(request.due_at)}</span>,
                } }; })} />
            </Panel>
            <Panel title="Rıza kayıtları" description={`${num(data.data.records.total)} kişi · her türün en son durumu; ayrıntı için çipin üzerine gelin`}>
              <Toolbar><UnifiedSelect value={type} onValueChange={(value) => { setType(value); setPage(1); }} ariaLabel="Rıza türü" options={[{ value: "all", label: "Tüm türler" }, ...Object.entries(CONSENT_TYPE_LABELS).map(([value, label]) => ({ value, label }))]} /></Toolbar>
              <DataTable label="Rıza kayıtları" empty="Rıza kaydı yok." columns={[{ key: "email", label: "Kullanıcı", width: "minmax(200px, 1.2fr)" }, { key: "types", label: "Türler", width: "minmax(260px, 2fr)" }, { key: "at", label: "Son değişiklik", width: "150px", align: "end", hideOnMobile: true }]}
                rows={data.data.records.items.map((record) => ({ id: record.id, cells: {
                  email: <CellTitle title={record.email} meta={record.org_name} />,
                  // Her tür için en son durum: verilenler yeşil, geri alınanlar gri; sürüm ve zaman ipucunda.
                  types: <span className={styles.chipRow}>{record.types.map((item) => <span key={item.type} title={`${CONSENT_TYPE_LABELS[item.type] ?? item.type} · ${item.granted ? "verildi" : "geri alındı"} · sürüm ${item.version} · ${dateTime(item.at)}`}><Chip tone={item.granted ? "success" : "neutral"} dot>{CONSENT_TYPE_LABELS[item.type] ?? item.type}{item.granted ? "" : " · geri alındı"}</Chip></span>)}</span>,
                  at: <span className={styles.muted}>{dateTime(record.last_at)}</span>,
                } }))} />
              <Pager page={data.data.records.page} pageSize={data.data.records.pageSize} total={data.data.records.total} onPage={setPage} />
            </Panel>
          </div>
        ) : null}
      </LoadState>
      <DataRequestDialog request={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); data.reload(); }} />
    </div>
  );
}

function DataRequestDialog({ request, onClose, onSaved }: { request: DataRequest | null; onClose: () => void; onSaved: () => void }) {
  const [status, setStatus] = useState("received");
  const [note, setNote] = useState("");
  const { busy, run } = useAdminAction();
  useEffect(() => { if (request) { const frame = window.requestAnimationFrame(() => { setStatus(request.status); setNote(request.note); }); return () => window.cancelAnimationFrame(frame); } }, [request]);
  return (
    <AdminDialog open={Boolean(request)} onClose={onClose} title="Başvuruyu güncelle" description={request ? `${request.email} · ${DATA_REQUEST_TYPE_LABELS[request.type] ?? request.type} · son tarih ${dateTime(request.due_at, false)}` : undefined} footer={<><Button variant="outline" onClick={onClose}>Vazgeç</Button><Button disabled={busy || (status === "rejected" && !note.trim())} onClick={async () => { if (request && await run(() => adminFetch(`data-requests/${request.id}`, { method: "PATCH", body: { status, note } }), "Başvuru güncellendi.")) onSaved(); }}>Kaydet</Button></>}>
      <div className={styles.form}>
        <Field label="Durum"><UnifiedSelect value={status} onValueChange={setStatus} ariaLabel="Başvuru durumu" options={Object.entries(DATA_REQUEST_STATUS_LABELS).map(([value, label]) => ({ value, label }))} /></Field>
        {request?.type === "delete" && status === "completed" && request.status !== "completed" ? <p className={styles.danger} role="note">Kaydedince kullanıcının kimlik bilgileri anonimleşir, oturum ve giriş kayıtları silinir. Bu işlem geri alınamaz.</p> : null}
        <Field label={status === "rejected" ? "Ret gerekçesi (zorunlu)" : "Not"} htmlFor="dsr-note"><Textarea id="dsr-note" rows={3} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} /></Field>
      </div>
    </AdminDialog>
  );
}

/* ---------------------------------------------------------------- Denetim */

type AuditRow = { id: string; admin_email: string; action: string; target_type: string; target_id: string | null; summary: string; detail: string | null; ip: string | null; created_at: string };
const AREAS = [["all", "Tüm alanlar"], ["orgs", "İşletmeler"], ["users", "Kullanıcılar"], ["billing", "Faturalar"], ["plans", "Paketler"], ["tickets", "Destek"], ["integrations", "Entegrasyonlar"], ["announcements", "Duyurular"], ["flags", "Bayraklar"], ["settings", "Ayarlar"], ["compliance", "KVKK"], ["admins", "Yöneticiler"], ["auth", "Giriş, çıkış ve 2FA"], ["security", "Güvenlik ve IP kuralları"], ["tasks", "Görevler"], ["comms", "Kampanya ve şablonlar"], ["site", "Site"], ["demo", "Demo"], ["status", "Sistem durumu"], ["ai", "AI ayarları"], ["reply_audit", "AI kalite"], ["ai_lab", "AI laboratuvarı"], ["export", "Dışa aktarım"]] as const;

function Audit() {
  const [search, setSearch] = useState("");
  const [area, setArea] = useState("all");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<AuditRow | null>(null);
  const url = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const targetType = url.get("targetType");
  const targetId = url.get("targetId");
  const query = useDebounced(search);
  const params = new URLSearchParams({ page: String(page), area, ...(query ? { query } : {}), ...(targetType && targetId ? { targetType, targetId } : {}) });
  const list = useAdminQuery<{ items: AuditRow[]; total: number; page: number; pageSize: number }>(`audit?${params}`);
  return (
    <div className={styles.page}>
      <PageHeader title="Denetim kaydı" description="Tüm yönetici işlemleri, girişler ve başarısız denemeler. Kayıtlar değiştirilemez." actions={<ExportButton resource="audit" query={`${params}`} />} />
      <Panel title={list.data ? `${num(list.data.total)} kayıt` : "Kayıtlar"} description={targetId ? `Hedef: ${targetType} · ${targetId}` : "Satıra tıklayarak ayrıntıyı açın."} action={targetId ? <Link className={styles.linkButton} href="/admin/audit">Filtreyi kaldır</Link> : undefined}>
        <Toolbar>
          <SearchField value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Özet, e-posta veya hedef kimliği" label="Denetim kaydında ara" />
          <UnifiedSelect value={area} onValueChange={(value) => { setArea(value); setPage(1); }} ariaLabel="Alan" options={AREAS.map(([value, label]) => ({ value, label }))} />
        </Toolbar>
        <LoadState loading={list.loading} error={list.error} onRetry={list.reload} empty={!list.data}>
          <DataTable label="Denetim kaydı" empty="Bu süzgeçle eşleşen kayıt yok. Aramayı ya da süzgeci değiştirin." onRowClick={(id) => setSelected(list.data?.items.find((row) => row.id === id) ?? null)}
            columns={[{ key: "at", label: "Zaman", width: "140px" }, { key: "summary", label: "İşlem", width: "minmax(240px, 2.2fr)" }, { key: "admin", label: "Yönetici", width: "minmax(150px, 1fr)", hideOnMobile: true }, { key: "ip", label: "IP", width: "120px", hideOnMobile: true }]}
            rows={(list.data?.items ?? []).map((row) => ({ id: row.id, cells: { at: <span className={styles.muted}>{dateTime(row.created_at)}</span>, summary: <CellTitle title={row.summary} meta={<span className={styles.mono}>{row.action}</span>} />, admin: <span className={row.action === "auth.login_failed" ? styles.danger : styles.muted}>{row.admin_email}</span>, ip: <span className={styles.mono}>{row.ip ?? "—"}</span> } }))} />
          {list.data ? <Pager page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} /> : null}
        </LoadState>
      </Panel>
      <AdminDialog open={Boolean(selected)} onClose={() => setSelected(null)} title="Kayıt ayrıntısı" description={selected?.summary} size="lg">
        {selected ? (
          <div className={styles.page}>
            <KeyValueList items={[{ label: "Zaman", value: dateTime(selected.created_at) }, { label: "Yönetici", value: selected.admin_email }, { label: "İşlem", value: <span className={styles.mono}>{selected.action}</span> }, { label: "Hedef", value: `${selected.target_type}${selected.target_id ? ` · ${selected.target_id}` : ""}` }, { label: "IP", value: selected.ip ?? "—" }]} />
            {selected.detail ? <pre className={styles.codeBlock}>{(() => { try { return JSON.stringify(JSON.parse(selected.detail), null, 2); } catch { return selected.detail; } })()}</pre> : null}
            {selected.target_type === "organization" && selected.target_id ? <Link className={styles.linkButton} href={`/admin/organizations/${selected.target_id}`}>İşletmeyi aç</Link> : null}
          </div>
        ) : null}
      </AdminDialog>
    </div>
  );
}

/* ------------------------------------------------------------------ Ayarlar */

type Setting = { key: string; value: string; updated_at: string; updated_by: string | null };

function Settings() {
  const { can } = useAdmin();
  const list = useAdminQuery<{ items: Setting[] }>("settings");
  return (
    <div className={styles.page}>
      <PageHeader title="Sistem ayarları" description="Platform genelindeki davranışlar, dış servisler ve API anahtarları. Her değişiklik denetim kaydına yazılır." />
      <Services />
      <LoadState loading={list.loading} error={list.error} onRetry={list.reload} empty={!list.data}>
        {list.data ? <SettingsForm key={list.data.items.map((item) => item.updated_at).join("|")} items={list.data.items} writable={can("settings.write")} onSaved={list.reload} /> : null}
      </LoadState>
      <OwnAccount />
    </div>
  );
}

/* ------------------------------------------------- Servisler ve API anahtarları */

type ServiceFieldDto = { key: string; label: string; hint: string | null; secret: boolean; options: string[] | null; placeholder: string | null; source: "env" | "panel" | "generated" | null; value: string | null };
type ServiceGroupDto = { id: string; title: string; description: string; test: string | null; links: { label: string; url: string }[]; fields: ServiceFieldDto[] };
type ServicesData = { groups: ServiceGroupDto[]; appSecret: "env" | "panel" | "generated" | null; canEdit: boolean };

const SOURCE_LABEL: Record<string, { label: string; tone: "success" | "info" | "neutral" }> = { env: { label: "Ortam değişkeni", tone: "success" }, panel: { label: "Panelde kayıtlı", tone: "info" }, generated: { label: "Otomatik üretildi", tone: "neutral" } };

/** Yayına hazırlık listesi + servis grupları. Değerler önce ortam değişkeninden, yoksa burada kaydedilenden okunur. */
function Services() {
  const list = useAdminQuery<ServicesData>("services");
  const ready = useAdminQuery<{ items: { label: string; ok: boolean; required: boolean }[] }>("services/readiness");
  const reload = () => { list.reload(); ready.reload(); };
  const missing = ready.data?.items.filter((item) => item.required && !item.ok).length ?? 0;
  return (
    <section className={styles.page} aria-labelledby="services-title">
      <h2 className={styles.subhead} id="services-title">Servisler ve API anahtarları</h2>
      <p className={styles.muted}>Yayın için gereken bütün dış servisler buradan yapılandırılır. Ortam değişkeni (Cloudflare gizli değeri) tanımlıysa o geçerlidir; değilse burada kaydedilen değer kullanılır. Gizli alanlar şifreli saklanır ve yalnız son 4 karakteri gösterilir; değiştirme yalnız Owner rolündedir.</p>
      <LoadState loading={ready.loading} error={ready.error} onRetry={ready.reload} empty={!ready.data}>
        {ready.data ? (
          <Panel title="Yayına hazırlık" description={missing ? `${missing} zorunlu ayar eksik` : "Zorunlu ayarların hepsi tamam"}>
            <ul className={styles.readyList}>{ready.data.items.map((item) => <li key={item.label}><Chip tone={item.ok ? "success" : item.required ? "danger" : "warning"} dot>{item.ok ? "Tamam" : item.required ? "Eksik" : "Önerilir"}</Chip><span>{item.label}</span></li>)}</ul>
          </Panel>
        ) : null}
      </LoadState>
      <LoadState loading={list.loading} error={list.error} onRetry={list.reload} empty={!list.data}>
        {list.data ? <>
          {list.data.appSecret !== "env" ? <p className={styles.warnNote} role="note">Uygulama sırrı (APP_SECRET) {list.data.appSecret === "generated" ? "veritabanında otomatik üretildi" : "tanımlı değil"}. Üretimde <span className="mono">npx wrangler secret put APP_SECRET</span> ile ortam değişkeni olarak tanımlamanız önerilir; sonradan değiştirilirse burada kayıtlı gizli değerler ve platform bağlantıları yeniden girilmelidir.</p> : null}
          <Grid columns="2">{list.data.groups.map((group) => <ServicePanel key={group.id + group.fields.map((field) => `${field.source}${field.value}`).join("|")} group={group} canEdit={list.data!.canEdit} onSaved={reload} />)}</Grid>
        </> : null}
      </LoadState>
    </section>
  );
}

function ServicePanel({ group, canEdit, onSaved }: { group: ServiceGroupDto; canEdit: boolean; onSaved: () => void }) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState("");
  const { busy, run } = useAdminAction();
  const changed = Object.keys(drafts);
  useUnsavedWarning(changed.length > 0);
  const set = (key: string, value: string) => setDrafts((current) => ({ ...current, [key]: value }));
  const save = async () => { if (await run(() => adminFetch<{ message: string }>("services", { method: "PATCH", body: { values: drafts } }))) { setDrafts({}); onSaved(); } };
  const test = () => void run(() => adminFetch<{ message: string }>(`services/${group.test}/test`, { method: "POST", body: {} }));
  const generate = async (key: string) => { const result = await run(() => adminFetch<{ value: string }>("services/generate", { method: "POST", body: {} }), "Rastgele anahtar üretildi; kaydetmeyi unutmayın."); if (result) set(key, result.value); };
  const copy = (url: string) => void navigator.clipboard.writeText(url).then(() => { setCopied(url); window.setTimeout(() => setCopied(""), 1600); });
  return (
    <Panel title={group.title} description={group.description}>
      <div className={styles.formGrid}>
        {group.fields.map((field) => {
          const fromEnv = field.source === "env";
          const draft = drafts[field.key];
          const id = `svc-${field.key}`;
          const status = field.source ? SOURCE_LABEL[field.source] : null;
          const hint = <>{status ? <Chip tone={status.tone}>{status.label}</Chip> : <Chip tone="warning">Tanımlı değil</Chip>}{field.hint ? ` ${field.hint}` : ""}</>;
          return (
            <Field key={field.key} label={field.label} htmlFor={id} hint={hint} wide={!field.options}>
              {field.options ? (
                <UnifiedSelect value={draft ?? field.value ?? field.options[0]} onValueChange={(value) => set(field.key, value)} ariaLabel={field.label} options={field.options.map((option) => ({ value: option, label: option }))} disabled={!canEdit || fromEnv} />
              ) : (
                <span className={styles.actionsRow}>
                  <Input id={id} className={styles.monoInput} type={field.secret ? "password" : "text"} autoComplete="off" spellCheck={false} disabled={!canEdit || fromEnv}
                    value={draft ?? (field.secret ? "" : field.value ?? "")} placeholder={fromEnv ? "Ortam değişkeninden okunuyor" : field.secret && field.value ? `${field.value} · değiştirmek için yazın` : field.placeholder ?? ""}
                    onChange={(event) => set(field.key, event.target.value)} />
                  {canEdit && !fromEnv && field.key === "CRON_SECRET" ? <Button type="button" variant="outline" onClick={() => void generate(field.key)} disabled={busy}>Oluştur</Button> : null}
                  {canEdit && field.source === "panel" ? <Button type="button" variant="ghost" onClick={() => set(field.key, "")} disabled={busy} aria-label={`${field.label} değerini sil`}><Trash2 size={16} aria-hidden="true" /></Button> : null}
                </span>
              )}
            </Field>
          );
        })}
      </div>
      {group.links.length ? <ul className={styles.linkList}>{group.links.map((link) => <li key={link.label}><span className={styles.muted}>{link.label}</span><span className="mono">{link.url}</span><Button type="button" variant="ghost" onClick={() => copy(link.url)}>{copied === link.url ? "Kopyalandı" : "Kopyala"}</Button></li>)}</ul> : null}
      {canEdit ? (
        <div className={styles.spread}>
          <span className={styles.muted}>{changed.length ? `${changed.length} kaydedilmemiş değişiklik${changed.some((key) => drafts[key] === "") ? " (boş alan silinir)" : ""}` : "Değişiklik yok"}</span>
          <span className={styles.actionsRow}>
            {group.test ? <Button type="button" variant="outline" onClick={test} disabled={busy || changed.length > 0}>Bağlantıyı test et</Button> : null}
            {changed.length ? <Button type="button" variant="ghost" onClick={() => setDrafts({})} disabled={busy}>Vazgeç</Button> : null}
            <Button type="button" onClick={() => void save()} disabled={busy || !changed.length}>Kaydet</Button>
          </span>
        </div>
      ) : <p className={styles.muted}>Servis anahtarlarını yalnız Owner rolü değiştirebilir.</p>}
    </Panel>
  );
}

function SettingsForm({ items, writable, onSaved }: { items: Setting[]; writable: boolean; onSaved: () => void }) {
  const isOwner = useAdmin().session.admin.role === "owner";
  const initial = Object.fromEntries(items.map((item) => [item.key, item.value]));
  const [values, setValues] = useState<Record<string, string>>(initial);
  const { busy, run } = useAdminAction();
  const set = (key: string, value: string) => setValues((current) => ({ ...current, [key]: value }));
  // Bakım ve kayıt anahtarları ayrı panelde, onayla anında kaydedilir; genel form onları içermez.
  const changed = Object.keys(values).filter((key) => !ACCESS_KEYS.includes(key) && values[key] !== initial[key]);
  useUnsavedWarning(changed.length > 0);
  const problems = Object.fromEntries(POLICY_FIELDS.map(([key, , , kind]) => [key, values[key] === initial[key] ? null : policyProblem(kind, values[key])]));
  const invalid = Object.values(problems).some(Boolean);
  const save = async () => { if (await run(() => adminFetch("settings", { method: "PATCH", body: Object.fromEntries(changed.map((key) => [key, values[key]])) }), "Ayarlar kaydedildi.")) onSaved(); };
  const crisisOn = values.policy_crisis_enabled === "1";
  const meta = (key: string) => { const item = items.find((entry) => entry.key === key); return item ? `Son değişiklik ${relative(item.updated_at)}${item.updated_by ? ` · ${item.updated_by}` : ""}` : undefined; };
  return (
    <div className={styles.page}>
      <AccessPanel items={items} writable={writable} onSaved={onSaved} />
      <Grid columns="2">
        <Panel title="Deneme ve AI">
          <div className={styles.formGrid}>
            <Field label="Deneme süresi (gün)" htmlFor="set-trial"><Input id="set-trial" type="number" min={1} max={60} value={values.trial_days ?? ""} onChange={(event) => set("trial_days", event.target.value)} disabled={!writable} /></Field>
            <Field label="Deneme AI hakkı" htmlFor="set-trial-ai"><Input id="set-trial-ai" type="number" min={0} max={1000} value={values.trial_ai_quota ?? ""} onChange={(event) => set("trial_ai_quota", event.target.value)} disabled={!writable} /></Field>
            <Field label="AI modeli" htmlFor="set-model" hint="Sabit: bütün AI işleri bu modelle; görevler yalnız effort ile ayrışır"><Input id="set-model" value="gpt-6-luna" readOnly className={styles.monoInput} disabled /></Field>
            <Field label="Günlük AI istek sınırı" htmlFor="set-ai-limit" hint="Platform geneli koruma · 0 = sınırsız"><Input id="set-ai-limit" type="number" min={0} value={values.ai_daily_request_limit ?? ""} onChange={(event) => set("ai_daily_request_limit", event.target.value)} disabled={!writable} /></Field>
                        <Field label="Hizmet katmanı" htmlFor="set-tier" hint="Flex: standardın yarı fiyatı, kapasite yoksa standarda düşer"><UnifiedSelect value={values.ai_service_tier ?? "flex"} onValueChange={(value) => set("ai_service_tier", value)} ariaLabel="Hizmet katmanı" options={[{ value: "flex", label: "Flex (yarı fiyat)" }, { value: "default", label: "Standart" }]} disabled={!writable} /></Field>
            <Field label="Girdi (USD / 1M token)" htmlFor="set-price-in" hint="Standart katman fiyatı; flex yarı fiyat"><Input id="set-price-in" type="number" min={0} step="0.001" value={values.ai_price_input_per_mtok ?? ""} onChange={(event) => set("ai_price_input_per_mtok", event.target.value)} disabled={!writable} /></Field>
            <Field label="Önbellekli girdi (USD / 1M)" htmlFor="set-price-cached"><Input id="set-price-cached" type="number" min={0} step="0.001" value={values.ai_price_cached_per_mtok ?? ""} onChange={(event) => set("ai_price_cached_per_mtok", event.target.value)} disabled={!writable} /></Field>
            <Field label="Çıktı (USD / 1M token)" htmlFor="set-price-out"><Input id="set-price-out" type="number" min={0} step="0.001" value={values.ai_price_output_per_mtok ?? ""} onChange={(event) => set("ai_price_output_per_mtok", event.target.value)} disabled={!writable} /></Field>
          </div>
        </Panel>
        <Panel title="İletişim">
          <Field label="Destek e-postası" htmlFor="set-support" hint={meta("support_email")}><Input id="set-support" type="email" value={values.support_email ?? ""} onChange={(event) => set("support_email", event.target.value)} disabled={!writable} /></Field>
        </Panel>
        <Panel title="Sitedeki canlı deneme" description="Ziyaretçiler yorum yazıp gerçek yanıt motorundan yanıt alır (IP başına saatte 3, günde 10). Her deneme AI kullanımına “demo” olarak yazılır.">
          <div className={styles.formGrid}>
            <Field label="Canlı deneme" hint={meta("demo_enabled")}>
              <span className={styles.switchLabel}><Switch checked={values.demo_enabled !== "false"} onCheckedChange={(value) => set("demo_enabled", value ? "true" : "false")} label="Canlı deneme" disabled={!writable} /><span>{values.demo_enabled !== "false" ? "Açık" : "Kapalı"}</span></span>
            </Field>
            <Field label="Platform günlük sınırı" htmlFor="set-demo-limit" hint="Son 24 saatte toplam deneme · 0 = kapalı"><Input id="set-demo-limit" type="number" min={0} max={5000} value={values.demo_daily_limit ?? ""} onChange={(event) => set("demo_daily_limit", event.target.value)} disabled={!writable} /></Field>
          </div>
        </Panel>
        <Panel title="Yönetici güvenliği">
          <div className={styles.formGrid}>
            <Field label="Oturum süresi (saat)" htmlFor="set-session" hint="1–72; yeni girişlere uygulanır"><Input id="set-session" type="number" min={1} max={72} value={values.admin_session_hours ?? ""} onChange={(event) => set("admin_session_hours", event.target.value)} disabled={!writable} /></Field>
            <Field label="Başarısız deneme sınırı" htmlFor="set-attempts" hint="15 dakikalık pencerede"><Input id="set-attempts" type="number" min={3} max={20} value={values.login_max_attempts ?? ""} onChange={(event) => set("login_max_attempts", event.target.value)} disabled={!writable} /></Field>
            <Field label="Boşta kalma süresi (dakika)" htmlFor="set-idle" hint="0 = kapalı; 10–1440. Bu süre işlem yapılmayan oturum kapanır (±5 dk)"><Input id="set-idle" type="number" min={0} max={1440} value={values.admin_idle_minutes ?? ""} onChange={(event) => set("admin_idle_minutes", event.target.value)} disabled={!writable} /></Field>
            <Field label="İki adımlı doğrulama" hint={isOwner ? "Açıkken 2FA'sı olmayan yönetici girişte önce kurulum yapar; kendi 2FA'nız açık olmalı" : "Yalnız Owner değiştirebilir"}>
              <span className={styles.switchLabel}><Switch checked={values.admin_require_2fa === "true"} onCheckedChange={(value) => set("admin_require_2fa", value ? "true" : "false")} label="Tüm yöneticilere zorunlu" disabled={!writable || !isOwner} /><span>{values.admin_require_2fa === "true" ? "Tüm yöneticilere zorunlu" : "İsteğe bağlı"}</span></span>
            </Field>
          </div>
        </Panel>
      </Grid>
      <Panel bodyClassName={styles.wideForm} title="Görev başına düşünme derinliği" description="Tek model; görevler düşünme derinliğiyle ayrışır (yok < düşük < orta < yüksek). Yanıt, riskli/kritik/düşük puanlı/uzun yorumda “karmaşık yanıt” değerini kullanır.">
        <div className={styles.formGrid}>
          {EFFORT_FIELDS.map(([key, label, hint]) => <Field key={key} label={label} hint={hint}><UnifiedSelect value={values[key] ?? ""} onValueChange={(value) => set(key, value)} ariaLabel={label} options={EFFORT_OPTIONS} disabled={!writable} /></Field>)}
        </div>
        <h3 className={styles.subhead} id="policy-thresholds">Karar politikası eşikleri</h3>
        <p className={styles.muted}>AI Yanıt Karar Politikası başlangıç değerleri; Faz 0 verisiyle kalibre edilir. Oranlar 0–1 arasıdır (ör. 0,85). Değişiklik yeni kararlara uygulanır; eski kararlar politika sürümüyle izlenir.</p>
        <div className={styles.formGrid}>
          <Field label="Kriz modu" hint="Açıkken kısa sürede çok sayıda ≤2★ yorum gelen şubede otomasyon durur · B09" wide>
            <span className={styles.switchLabel}><Switch checked={crisisOn} onCheckedChange={(value) => set("policy_crisis_enabled", value ? "1" : "0")} label="Kriz modu" disabled={!writable} /><span>{crisisOn ? "Açık" : "Kapalı"}</span></span>
          </Field>
          {POLICY_FIELDS.map(([key, label, hint, kind]) => (
            <Field key={key} label={label} hint={problems[key] ? <span className={styles.danger}>{problems[key]}</span> : `${hint}${kind === "ratio" ? " · 0–1" : ""}`} htmlFor={`set-${key}`}>
              <Input id={`set-${key}`} inputMode={kind === "ratio" ? "decimal" : "numeric"} value={values[key] ?? ""} onChange={(event) => set(key, event.target.value)} disabled={!writable} aria-invalid={Boolean(problems[key])} />
            </Field>
          ))}
        </div>
      </Panel>
      {writable ? <div className={styles.spread}><span className={invalid ? styles.danger : styles.muted}>{invalid ? "Geçersiz eşik değerlerini düzeltin" : changed.length ? `${changed.length} kaydedilmemiş değişiklik` : "Değişiklik yok"}</span><span className={styles.actionsRow}><Button variant="outline" onClick={() => setValues(initial)} disabled={!changed.length}>Vazgeç</Button><Button onClick={save} disabled={busy || !changed.length || invalid}>Kaydet</Button></span></div> : <p className={styles.muted}>Ayarları değiştirmek için Admin veya Owner rolü gerekir.</p>}
    </div>
  );
}

/** ISO zamanı tarayıcının yerel saatine göre datetime-local değerine çevirir (ve geri). */
const toLocalInput = (iso: string) => { if (!iso) return ""; const at = new Date(iso); if (Number.isNaN(at.getTime())) return ""; return new Date(at.getTime() - at.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };
const fromLocalInput = (local: string) => (local ? new Date(local).toISOString() : "");

const MAINTENANCE_SCOPES = {
  panel: { title: "Panel bakımı", who: "müşteri paneli", mode: "maintenance_mode", message: "maintenance_message", until: "maintenance_until", on: "Müşteriler panel, giriş ve kayıt sayfaları yerine bakım ekranını görür. Yönetim paneli ve site etkilenmez.", off: "Müşteriler panele yeniden erişir." },
  site: { title: "Site bakımı", who: "tanıtım sitesi", mode: "site_maintenance_mode", message: "site_maintenance_message", until: "site_maintenance_until", on: "Ziyaretçiler site sayfaları yerine bakım ekranını görür. Panel, giriş ve durum sayfası açık kalır.", off: "Site yeniden herkese açılır." },
} as const;
type MaintenanceScope = keyof typeof MAINTENANCE_SCOPES;

/** Bakım modu ve yeni kayıtlar: etkisi büyük olduğu için her açma/kapama etkisini yazan onayla anında kaydedilir. */
function AccessPanel({ items, writable, onSaved }: { items: Setting[]; writable: boolean; onSaved: () => void }) {
  const value = (key: string) => items.find((item) => item.key === key)?.value ?? "";
  const meta = (key: string) => { const item = items.find((entry) => entry.key === key); return item ? `Son değişiklik ${relative(item.updated_at)}${item.updated_by ? ` · ${item.updated_by}` : ""}` : undefined; };
  const signup = value("signup_open") === "true";
  const [pending, setPending] = useState<boolean | null>(null);
  const { busy, run } = useAdminAction();
  const patch = async (body: Record<string, string>, text: string) => { if (await run(() => adminFetch("settings", { method: "PATCH", body }), text)) onSaved(); };
  return (
    <Panel title="Bakım ve erişim" description="Site ve panel ayrı ayrı bakıma alınır; bakımdaki taraf yalnız bakım ekranını gösterir. Bitiş zamanı geçince bakım kendiliğinden biter.">
      <div className={styles.maintenanceGrid}>
        {(["panel", "site"] as const).map((scope) => <MaintenanceBlock key={scope} scope={scope} value={value} meta={meta} writable={writable} busy={busy} patch={patch} />)}
      </div>
      <SettingRow title="Yeni kayıtlar" description={`${signup ? "Açık" : "Kapalı: yalnız davetle katılım"}${meta("signup_open") ? ` · ${meta("signup_open")}` : ""}`} control={<Switch checked={signup} onCheckedChange={(next) => setPending(next)} label="Yeni kayıtlar" disabled={!writable || busy} />} />
      <AdminConfirm open={pending !== null} onClose={() => setPending(null)} busy={busy}
        title={pending ? "Yeni kayıtlar açılsın mı?" : "Yeni kayıtlar kapatılsın mı?"}
        description={pending ? "Herkes yeni hesap ve işletme oluşturabilir (deneme paketiyle)." : "Yeni kayıt kapanır; yalnız davetle katılım mümkün olur."} confirmLabel={pending ? "Aç ve kaydet" : "Kapat ve kaydet"}
        onConfirm={() => { const next = pending; setPending(null); if (next !== null) void patch({ signup_open: String(next) }, next ? "Yeni kayıtlar açıldı." : "Yeni kayıtlar kapatıldı."); }} />
    </Panel>
  );
}

function MaintenanceBlock({ scope, value, meta, writable, busy, patch }: { scope: MaintenanceScope; value: (key: string) => string; meta: (key: string) => string | undefined; writable: boolean; busy: boolean; patch: (body: Record<string, string>, text: string) => Promise<void> }) {
  const keys = MAINTENANCE_SCOPES[scope];
  const [now] = useState(() => Date.now());
  const savedUntil = value(keys.until);
  const expired = Boolean(savedUntil) && new Date(savedUntil).getTime() <= now;
  const on = value(keys.mode) === "true" && !expired;
  const [reason, setReason] = useState(value(keys.message));
  const [until, setUntil] = useState(expired ? "" : toLocalInput(savedUntil));
  const [confirm, setConfirm] = useState<boolean | null>(null);
  const dirty = reason !== value(keys.message) || fromLocalInput(until) !== (expired ? "" : savedUntil);
  const untilProblem = until && new Date(until).getTime() <= now ? "Bitiş zamanı gelecekte olmalı." : null;
  const details = () => ({ [keys.message]: reason, [keys.until]: fromLocalInput(until) });
  return (
    <section className={styles.maintenanceBlock} data-on={on || undefined} aria-label={keys.title}>
      <SettingRow title={keys.title} description={`${on ? `Açık${savedUntil ? ` · bitiş ${dateTime(savedUntil)}` : " · bitiş belirsiz"}` : "Kapalı"}${meta(keys.mode) ? ` · ${meta(keys.mode)}` : ""}`}
        control={<Switch checked={on} onCheckedChange={(next) => setConfirm(next)} label={keys.title} disabled={!writable || busy} />} />
      <Field label="Bakım nedeni" htmlFor={`maint-${scope}-reason`} hint="Bakım ekranında başlığın altında görünür."><Textarea id={`maint-${scope}-reason`} rows={2} maxLength={300} value={reason} onChange={(event) => setReason(event.target.value)} disabled={!writable} /></Field>
      <Field label="Tahmini bitiş" htmlFor={`maint-${scope}-until`} hint={untilProblem ?? "Boş bırakılırsa “bitiş saati henüz kesinleşmedi” yazar. Saat geçince bakım kendiliğinden kapanır."}>
        <Input id={`maint-${scope}-until`} type="datetime-local" value={until} onChange={(event) => setUntil(event.target.value)} disabled={!writable} aria-invalid={Boolean(untilProblem)} />
      </Field>
      <div className={styles.actionsRow}>
        {writable ? <Button variant="outline" disabled={busy || !dirty || Boolean(untilProblem)} onClick={() => void patch(details(), "Bakım bilgileri kaydedildi.")}>Bilgileri kaydet</Button> : null}
        <a className={styles.linkButton} href={`/bakim?scope=${scope}&preview=1`} target="_blank" rel="noreferrer">Ekranı önizle</a>
        {dirty ? <span className={styles.warn}>Kaydedilmedi</span> : null}
      </div>
      <AdminConfirm open={confirm !== null} onClose={() => setConfirm(null)} busy={busy}
        title={confirm ? `${keys.title} başlasın mı?` : `${keys.title} bitsin mi?`}
        description={confirm ? keys.on : keys.off} confirmLabel={confirm ? "Bakımı başlat" : "Bakımı bitir"} tone={confirm ? "destructive" : "default"}
        onConfirm={() => { const next = confirm; setConfirm(null); if (next === null) return; if (next && untilProblem) return; void patch({ [keys.mode]: String(next), ...(next ? details() : {}) }, next ? `${keys.title} başladı.` : `${keys.title} bitti.`); }}>
        {confirm ? <div className={styles.preview}><h3>Bakım ekranında görünecek</h3><p>{reason.trim() || "Varsayılan bakım metni"}</p><p className={styles.muted}>{until ? `Tahmini bitiş: ${dateTime(fromLocalInput(until))}` : "Bitiş belirsiz"}</p></div> : null}
      </AdminConfirm>
    </section>
  );
}

function OwnAccount() {
  const { session } = useAdmin();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const { busy, run } = useAdminAction();
  const problem = next ? passwordProblem(next) : null;
  const save = async () => { if (await run(() => adminFetch("auth/password", { method: "POST", body: { current, next } }), "Şifreniz değişti; diğer oturumlarınız kapatıldı.")) { setCurrent(""); setNext(""); setRepeat(""); } };
  return (
    <section id="account">
      <Panel title="Hesabım" description={`${session.admin.name} · ${session.admin.email} · ${ADMIN_ROLE_LABELS[session.admin.role]}`}>
        <div className={styles.formGrid}>
          <Field label="Mevcut şifre" htmlFor="own-current"><Input id="own-current" type="password" autoComplete="current-password" value={current} onChange={(event) => setCurrent(event.target.value)} /></Field>
          <span />
          <Field label="Yeni şifre" htmlFor="own-next" hint={problem ?? "En az 12 karakter, harf ve rakam"}><Input id="own-next" type="password" autoComplete="new-password" value={next} onChange={(event) => setNext(event.target.value)} /></Field>
          <Field label="Yeni şifre (tekrar)" htmlFor="own-repeat" hint={repeat && repeat !== next ? "Şifreler eşleşmiyor" : undefined}><Input id="own-repeat" type="password" autoComplete="new-password" value={repeat} onChange={(event) => setRepeat(event.target.value)} /></Field>
        </div>
        <div style={{ marginTop: 14 }}><Button onClick={save} disabled={busy || !current || !next || Boolean(problem) || next !== repeat}><KeyRound size={16} aria-hidden="true" />Şifreyi değiştir</Button></div>
      </Panel>
      <AdminTwoFactor />
    </section>
  );
}

/* ------------------------------------------------------------- Yöneticiler */

type AdminRow = { id: string; email: string; name: string; role: AdminRole; status: string; last_login_at: string | null; created_at: string; two_factor: number };
type SessionRow = { id: string; admin_id: string; email: string; ip: string | null; user_agent: string | null; created_at: string; last_seen_at: string; expires_at: string; current: boolean };

function generatePassword() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = new Uint32Array(16);
  crypto.getRandomValues(bytes);
  const body = Array.from(bytes, (value) => alphabet[value % alphabet.length]).join("");
  return `${body}7a`;
}

function Admins() {
  const { can, session } = useAdmin();
  const list = useAdminQuery<{ items: AdminRow[]; sessions: SessionRow[] }>("admins");
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<AdminRow | null>(null);
  const { busy, run } = useAdminAction();
  const writable = can("admins.write");
  const revoke = async (id: string) => { const result = await run(() => adminFetch<{ self: boolean }>(`sessions/${id}/revoke`, { method: "POST" }), "Oturum kapatıldı."); if (result?.self) window.location.reload(); else if (result) list.reload(); };
  return (
    <div className={styles.page}>
      <PageHeader title="Yöneticiler" description="Qualytiq ekibinin yönetim erişimi. Rol değişikliği ve devre dışı bırakma kişinin oturumlarını kapatır." actions={writable ? <Button onClick={() => setCreating(true)}><Plus size={16} aria-hidden="true" />Yönetici ekle</Button> : undefined} />
      <LoadState loading={list.loading} error={list.error} onRetry={list.reload} empty={!list.data}>
        {list.data ? (
          <div className={styles.page}>
            <Panel title={`${list.data.items.length} yönetici`} description={writable ? "Satıra tıklayarak düzenleyin." : undefined}>
              <DataTable label="Yöneticiler" onRowClick={writable ? (id) => setSelected(list.data!.items.find((row) => row.id === id) ?? null) : undefined}
                columns={[{ key: "name", label: "Yönetici", width: "minmax(200px, 1.5fr)" }, { key: "role", label: "Rol", width: "120px" }, { key: "status", label: "Durum", width: "120px" }, { key: "tfa", label: "2FA", width: "90px", hideOnMobile: true }, { key: "last", label: "Son giriş", width: "130px", align: "end", hideOnMobile: true }]}
                rows={list.data.items.map((row) => ({ id: row.id, cells: { name: <CellTitle title={`${row.name}${row.id === session.admin.id ? " (siz)" : ""}`} meta={row.email} />, role: ADMIN_ROLE_LABELS[row.role], status: <StatusChip value={row.status === "active" ? "active" : "disabled"} label={row.status === "active" ? "Aktif" : "Devre dışı"} />, tfa: <Chip tone={row.two_factor ? "success" : "warning"} dot>{row.two_factor ? "Açık" : "Kapalı"}</Chip>, last: <span className={styles.muted}>{relative(row.last_login_at)}</span> } }))} />
            </Panel>
            <Panel title="Açık oturumlar" description="Süresi dolmamış ve kapatılmamış yönetici oturumları">
              <DataTable label="Yönetici oturumları" columns={[{ key: "who", label: "Yönetici", width: "minmax(180px, 1.2fr)" }, { key: "device", label: "Cihaz", width: "minmax(160px, 1.4fr)", hideOnMobile: true }, { key: "seen", label: "Son görülme", width: "120px" }, { key: "actions", label: <span className="sr-only">İşlem</span>, width: "120px", align: "end" }]}
                rows={list.data.sessions.map((row) => ({ id: row.id, cells: { who: <CellTitle title={row.email} meta={`${row.ip ?? "IP yok"}${row.current ? " · bu oturum" : ""}`} />, device: <span className={styles.muted}>{(row.user_agent ?? "—").slice(0, 70)}</span>, seen: <span className={styles.muted}>{relative(row.last_seen_at)}</span>, actions: row.admin_id === session.admin.id || writable ? <Button variant="ghost" onClick={() => revoke(row.id)} disabled={busy}>Kapat</Button> : null } }))} />
            </Panel>
          </div>
        ) : null}
      </LoadState>
      <Panel title="Rol yetkileri" description="Yönetici eklerken veya rol değiştirirken başvurun.">
        <KeyValueList items={[{ label: "Owner", value: "Her şey; yönetici ekleme ve kaldırma" }, { label: "Admin", value: "Yönetici yönetimi hariç her şey" }, { label: "Finans", value: "Faturalar, iadeler ve paket fiyatları; diğerlerini görüntüler" }, { label: "Destek", value: "Talepler, deneme/AI hakkı, 2FA ve oturum işlemleri, KVKK başvuruları" }, { label: "Salt okunur", value: "Yalnız görüntüleme" }]} />
      </Panel>
      <CreateAdminDialog open={creating} onClose={() => setCreating(false)} onCreated={() => { setCreating(false); list.reload(); }} />
      <EditAdminDialog admin={selected} selfId={session.admin.id} onClose={() => setSelected(null)} onChanged={() => { setSelected(null); list.reload(); }} />
    </div>
  );
}

function CreateAdminDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const [form, setForm] = useState({ email: "", name: "", role: "support", password: "" });
  const { busy, run } = useAdminAction();
  const problem = form.password ? passwordProblem(form.password) : null;
  const emailOk = EMAIL_PATTERN.test(form.email.trim().toLocaleLowerCase("en-US"));
  return (
    <AdminDialog open={open} onClose={onClose} title="Yönetici ekle" description="Geçici şifreyi güvenli bir kanaldan iletin; kişi ilk girişte Sistem ayarları > Hesabım'dan değiştirmeli." footer={<><Button variant="outline" onClick={onClose}>Vazgeç</Button><Button disabled={busy || !emailOk || !form.name.trim() || !form.password || Boolean(problem)} onClick={async () => { if (await run(() => adminFetch("admins", { method: "POST", body: form }), `${form.email} eklendi.`)) { setForm({ email: "", name: "", role: "support", password: "" }); onCreated(); } }}>Ekle</Button></>}>
      <div className={styles.formGrid}>
        <Field label="Ad soyad" htmlFor="new-admin-name" required><Input id="new-admin-name" maxLength={80} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></Field>
        <Field label="E-posta" htmlFor="new-admin-email" required error={form.email.trim() && !emailOk ? "Geçerli bir e-posta adresi girin." : null}><Input id="new-admin-email" type="email" maxLength={160} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></Field>
        <Field label="Rol"><UnifiedSelect value={form.role} onValueChange={(value) => setForm({ ...form, role: value })} ariaLabel="Rol" options={ADMIN_ROLES.map((role) => ({ value: role, label: ADMIN_ROLE_LABELS[role] }))} /></Field>
        <Field label="Geçici şifre" htmlFor="new-admin-password" required hint="En az 12 karakter, harf ve rakam" error={problem}>
          <span className={styles.actionsRow}><Input id="new-admin-password" type="text" autoComplete="off" aria-required aria-invalid={problem ? true : undefined} aria-describedby={problem ? "new-admin-password-hint new-admin-password-error" : "new-admin-password-hint"} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} className={styles.monoInput} /><Button type="button" variant="outline" onClick={() => setForm({ ...form, password: generatePassword() })}>Üret</Button></span>
        </Field>
      </div>
    </AdminDialog>
  );
}

function EditAdminDialog({ admin, selfId, onClose, onChanged }: { admin: AdminRow | null; selfId: string; onClose: () => void; onChanged: () => void }) {
  const [role, setRole] = useState<string>("support");
  const [password, setPassword] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmReset2fa, setConfirmReset2fa] = useState(false);
  const { busy, run } = useAdminAction();
  useEffect(() => { if (admin) { const frame = window.requestAnimationFrame(() => { setRole(admin.role); setPassword(""); setConfirmDelete(false); setConfirmReset2fa(false); }); return () => window.cancelAnimationFrame(frame); } }, [admin]);
  if (!admin) return <AdminDialog open={false} title="" onClose={onClose} />;
  const self = admin.id === selfId;
  const patch = async (body: Record<string, unknown>, message: string) => { if (await run(() => adminFetch(`admins/${admin.id}`, { method: "PATCH", body }), message)) onChanged(); };
  const problem = password ? passwordProblem(password) : null;
  return (
    <AdminDialog open onClose={onClose} title={admin.name} description={`${admin.email} · son giriş ${relative(admin.last_login_at)}`} size="lg">
      <div className={styles.page}>
        {self ? <p className={styles.muted}>Kendi rolünüzü ve durumunuzu değiştiremezsiniz; şifrenizi Sistem ayarları &gt; Hesabım&apos;dan değiştirin.</p> : (
          <>
            <div className={styles.spread}>
              <Field label="Rol"><UnifiedSelect value={role} onValueChange={setRole} ariaLabel="Rol" options={ADMIN_ROLES.map((value) => ({ value, label: ADMIN_ROLE_LABELS[value] }))} /></Field>
              <span className={styles.actionsRow}>
                <Button variant="outline" disabled={busy || role === admin.role} onClick={() => patch({ role }, "Rol güncellendi; kişinin oturumları kapatıldı.")}>Rolü kaydet</Button>
                {admin.status === "active" ? <Button variant="outline" disabled={busy} onClick={() => patch({ status: "disabled" }, "Yönetici devre dışı bırakıldı.")}>Devre dışı bırak</Button> : <Button disabled={busy} onClick={() => patch({ status: "active" }, "Yönetici etkinleştirildi.")}>Etkinleştir</Button>}
              </span>
            </div>
            <Field label="Yeni geçici şifre" htmlFor="reset-admin-password" hint={problem ?? "Sıfırlama tüm oturumlarını kapatır"}>
              <span className={styles.actionsRow}><Input id="reset-admin-password" type="text" autoComplete="off" value={password} onChange={(event) => setPassword(event.target.value)} className={styles.monoInput} /><Button type="button" variant="outline" onClick={() => setPassword(generatePassword())}>Üret</Button><Button disabled={busy || !password || Boolean(problem)} onClick={async () => { if (await run(() => adminFetch(`admins/${admin.id}/password`, { method: "POST", body: { password } }), "Şifre sıfırlandı.")) onChanged(); }}><KeyRound size={16} aria-hidden="true" />Sıfırla</Button></span>
            </Field>
            <div className={styles.spread}>
              <span className={styles.muted}>İki adımlı doğrulama: {admin.two_factor ? "açık. Telefonunu kaybettiyse sıfırlayın; açık oturumları kapanır, yeniden kurması gerekir." : "kapalı."}</span>
              {admin.two_factor ? (confirmReset2fa ? <span className={styles.actionsRow}><Button variant="ghost" onClick={() => setConfirmReset2fa(false)}>Vazgeç</Button><Button variant="destructive" disabled={busy} onClick={async () => { if (await run(() => adminFetch(`admins/${admin.id}/reset-2fa`, { method: "POST" }), "İki adımlı doğrulama sıfırlandı.")) onChanged(); }}>Sıfırlamayı onayla</Button></span> : <Button variant="outline" onClick={() => setConfirmReset2fa(true)}>2FA&apos;yı sıfırla</Button>) : null}
            </div>
            <div className={styles.spread}>
              <span className={styles.muted}>Silme geri alınamaz; geçmiş işlemleri denetim kaydında kalır.</span>
              {confirmDelete ? <span className={styles.actionsRow}><Button variant="ghost" onClick={() => setConfirmDelete(false)}>Vazgeç</Button><Button variant="destructive" disabled={busy} onClick={async () => { if (await run(() => adminFetch(`admins/${admin.id}`, { method: "DELETE" }), "Yönetici silindi.")) onChanged(); }}>Kalıcı olarak sil</Button></span> : <Button variant="ghost" onClick={() => setConfirmDelete(true)}><Trash2 size={15} aria-hidden="true" />Yöneticiyi sil</Button>}
            </div>
          </>
        )}
      </div>
    </AdminDialog>
  );
}
