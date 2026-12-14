"use client";

import { Database, LogOut, Plus, ServerCog, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Textarea } from "@/components/ui/textarea";
import { UnifiedSelect, ToggleChip } from "@/components/ui/controls";
import { isValidIpRule } from "@/lib/admin/health";
import { ADMIN_ROLE_LABELS, isAdminRole } from "@/lib/admin/permissions";
import { cn } from "@/lib/utils";
import { CellTitle, Chip, DataTable, Grid, KeyValueList, Panel, StatStrip, type ChipTone } from "../workspace-kit";
import { AdminConfirm, AdminDialog, Field, EmptyNote, LoadState, MiniBars, Spotlight, SpotlightRow, adminFetch, dateTime, kpiTone, num, relative, useAdmin, useAdminAction, useAdminQuery } from "./admin-kit";
import styles from "./admin.module.css";

export default function StatusSection({ section }: { section: "status" | "security" }) {
  return section === "security" ? <Security /> : <SystemStatus />;
}

/* ------------------------------------------------------------------ Sistem durumu */

type ComponentState = "operational" | "degraded" | "down" | "not_configured";
type Incident = { id: string; title: string; impact: "minor" | "major" | "critical"; status: string; components: string; created_by: string; created_at: string; resolved_at: string | null };
type IncidentUpdate = { id: string; incident_id: string; status: string; body: string; author: string; created_at: string };
type StatusData = {
  components: { key: string; name: string; state: ComponentState; detail: string }[];
  incidents: Incident[]; updates: IncidentUpdate[]; openIncidents: number; maintenance: boolean; maintenanceScopes?: { site: boolean; panel: boolean }; signupOpen: boolean;
  database: { latencyMs: number; tables: { table: string; rows: number }[]; migrations: string[] };
  runtime: { checkedAt: string; node: string | null };
};

const STATE_META: Record<ComponentState, { label: string; dot: string }> = {
  operational: { label: "Çalışıyor", dot: styles.dotOk }, degraded: { label: "Yavaş / kısmi", dot: styles.dotWarn }, down: { label: "Çalışmıyor", dot: styles.dotDown }, not_configured: { label: "Bağlı değil", dot: styles.dotOff },
};
/**
 * Yalnız "anahtar tanımlı mı" kontrolüne dayanan bileşenler (sunucu API'si ve detayı "Anahtar tanımlı" olanlar) gerçek bir istekle
 * ölçülmez; "Çalışıyor" yerine "Yapılandırıldı" yazılır. Canlı ölçüm yalnız veritabanı (sorgu gecikmesi) ve entegrasyonlardadır.
 */
const configOnly = (item: { key: string; detail: string }) => item.detail.startsWith("Anahtar tanımlı");
const stateLabel = (item: { key: string; state: ComponentState; detail: string }) => (item.state === "operational" && configOnly(item) ? "Yapılandırıldı" : STATE_META[item.state].label);
const checkLabel = (item: { key: string; detail: string }) => (configOnly(item) ? "Yapılandırma kontrolü" : "Canlı kontrol");

const INCIDENT_STATUS: Record<string, string> = { investigating: "İnceleniyor", identified: "Neden bulundu", monitoring: "İzleniyor", resolved: "Çözüldü" };
const IMPACT: Record<Incident["impact"], { label: string; tone: ChipTone }> = { minor: { label: "Düşük etki", tone: "info" }, major: { label: "Yüksek etki", tone: "warning" }, critical: { label: "Kritik", tone: "danger" } };

const STATE_TEXT: Record<string, string> = { down: "Çalışmıyor", degraded: "Yavaş", not_configured: "Bağlı değil" };

function SystemStatus() {
  const { can } = useAdmin();
  const { data, loading, error, reload } = useAdminQuery<StatusData>("status");
  const [creating, setCreating] = useState(false);
  const writable = can("status.write");
  const worst = data?.components.some((item) => item.state === "down") ? "down" : data?.components.some((item) => item.state === "degraded") ? "degraded" : "operational";
  const problems = data?.components.filter((item) => item.state !== "operational") ?? [];
  return (
    <div className={styles.page}>
      <PageHeader title="Sistem durumu" description="Bileşen durumu, açık olaylar ve veritabanı. Durumlar canlıdır: OpenRouter (anahtar ve bakiye) ve Paddle sorgulanır, e-posta son 24 saatin gönderimlerine, platformlar bağlantı sağlığına bakar. Olay güncellemeleri denetim kaydına yazılır." actions={<><Button variant="outline" onClick={reload} disabled={loading}>Yeniden kontrol et</Button>{writable ? <Button onClick={() => setCreating(true)}><Plus size={16} aria-hidden="true" />Olay aç</Button> : null}</>} />
      <LoadState loading={loading} error={error} onRetry={reload} empty={!data}>
        {data ? (
          <div className={styles.page}>
            <SpotlightRow columns={2}>
              <Spotlight index={0} tone={worst === "operational" ? "teal" : worst === "degraded" ? "amber" : "rose"} eyebrow="Bileşenler" watermark={<ServerCog />}
                title={problems.length ? `${data.components.length - problems.length}/${data.components.length} bileşen sorunsuz` : "Bütün bileşenler çalışıyor"}
                items={problems.length ? problems.map((item) => ({ key: item.key, label: item.name, value: STATE_TEXT[item.state] ?? item.state, alert: item.state !== "not_configured" })) : [
                  { key: "live", label: "Canlı ölçülen bileşen", value: data.components.filter((item) => !configOnly(item)).length },
                  { key: "config", label: "Yalnız yapılandırması kontrol edilen", value: data.components.filter(configOnly).length },
                ]} />
              <Spotlight index={1} tone="midnight" eyebrow="Veritabanı ve olaylar" watermark={<Database />}
                metric={{ value: data.database.latencyMs, suffix: " ms", caption: data.database.latencyMs > 500 ? "Veritabanı yavaş (500 ms üstü)" : "Veritabanı gecikmesi · canlı ölçüm" }}
                items={[
                  { key: "incidents", label: "Açık olay", value: data.openIncidents, alert: data.openIncidents > 0 },
                  { key: "maintenance", label: "Bakım modu", value: data.maintenanceScopes ? (data.maintenanceScopes.site && data.maintenanceScopes.panel ? "Site ve panel" : data.maintenanceScopes.site ? "Site bakımda" : data.maintenanceScopes.panel ? "Panel bakımda" : "Kapalı") : data.maintenance ? "Açık" : "Kapalı", alert: data.maintenance, href: "/admin/settings" },
                  { key: "signup", label: "Yeni kayıt", value: data.signupOpen ? "Açık" : "Kapalı", alert: !data.signupOpen },
                ]} />
            </SpotlightRow>
            <Grid columns="wide">
              <Panel title="Bileşenler" description={`Son kontrol ${dateTime(data.runtime.checkedAt)}`}>
                <div>{data.components.map((item) => (
                  <div key={item.key} className={styles.componentRow}>
                    <span className={cn(styles.dot, STATE_META[item.state].dot)} aria-hidden="true" />
                    <span><strong>{item.name}</strong><small>{item.detail} · {checkLabel(item)}</small></span>
                    <span className={styles.muted}>{stateLabel(item)}</span>
                  </div>
                ))}</div>
              </Panel>
              <Panel title="Veritabanı" description={`${data.database.migrations.length} migration uygulandı`}>
                {/* Tablolar iki sütunda; migration listesi açılır: kart Bileşenler kartıyla aynı boya yakın kalır. */}
                <div className={styles.kvTwoCol}><KeyValueList items={data.database.tables.map((row) => ({ label: <span className={styles.mono}>{row.table}</span>, value: num(row.rows) }))} /></div>
                <details className={styles.migrations}><summary>{data.database.migrations.length} migration dosyasını göster</summary><ul className={styles.factorList}>{data.database.migrations.map((name) => <li key={name}><span className={styles.mono}>{name}</span></li>)}</ul></details>
              </Panel>
            </Grid>
            <Panel title="Olaylar" description="Açık olaylar üstte">
              {data.incidents.length ? <div className={styles.page}>{data.incidents.map((incident) => <IncidentCard key={incident.id} incident={incident} updates={data.updates.filter((update) => update.incident_id === incident.id)} writable={writable} onChanged={reload} />)}</div> : <p className={styles.muted}>Kayıtlı olay yok.</p>}
            </Panel>
          </div>
        ) : null}
      </LoadState>
      <CreateIncidentDialog open={creating} components={data?.components.map((item) => item.name) ?? []} onClose={() => setCreating(false)} onCreated={() => { setCreating(false); reload(); }} />
    </div>
  );
}

function IncidentCard({ incident, updates, writable, onChanged }: { incident: Incident; updates: IncidentUpdate[]; writable: boolean; onChanged: () => void }) {
  const open = incident.status !== "resolved";
  const [next, setNext] = useState(incident.status === "investigating" ? "identified" : incident.status === "identified" ? "monitoring" : "resolved");
  const [text, setText] = useState("");
  const { busy, run } = useAdminAction();
  const post = async () => { if (await run(() => adminFetch(`incidents/${incident.id}/updates`, { method: "POST", body: { status: next, body: text } }), next === "resolved" ? "Olay çözüldü olarak kapatıldı." : "Güncelleme eklendi.")) { setText(""); onChanged(); } };
  return (
    <article className={styles.preview} style={open ? undefined : { background: "var(--surface)" }}>
      <div className={styles.actionsRow} style={{ justifyContent: "space-between" }}>
        <CellTitle title={incident.title} meta={`${incident.components || "Genel"} · ${dateTime(incident.created_at)}${incident.resolved_at ? ` · ${relative(incident.resolved_at)} çözüldü` : ""}`} />
        <span className={styles.actionsRow}><Chip tone={IMPACT[incident.impact].tone}>{IMPACT[incident.impact].label}</Chip><Chip tone={open ? "warning" : "success"} dot>{INCIDENT_STATUS[incident.status] ?? incident.status}</Chip></span>
      </div>
      <ol className={styles.timeline} style={{ marginTop: 14 }}>{updates.map((update) => <li key={update.id}><strong>{INCIDENT_STATUS[update.status] ?? update.status}</strong><span>{update.author} · {dateTime(update.created_at)}</span><p>{update.body}</p></li>)}</ol>
      {open && writable ? (
        <div className={styles.formGrid} style={{ marginTop: 8 }}>
          <Field label="Yeni durum"><UnifiedSelect value={next} onValueChange={setNext} ariaLabel="Yeni durum" options={["investigating", "identified", "monitoring", "resolved"].map((value) => ({ value, label: INCIDENT_STATUS[value] }))} /></Field>
          <Field label="Güncelleme" htmlFor={`inc-${incident.id}`}><Input id={`inc-${incident.id}`} value={text} maxLength={2000} onChange={(event) => setText(event.target.value)} placeholder="Ne değişti, müşteriler ne görüyor?" /></Field>
          <div className={styles.actionsRow}><Button onClick={post} disabled={busy || text.trim().length < 3}>{next === "resolved" ? "Çözüldü olarak kapat" : "Güncelleme ekle"}</Button></div>
        </div>
      ) : null}
    </article>
  );
}

function CreateIncidentDialog({ open, components, onClose, onCreated }: { open: boolean; components: string[]; onClose: () => void; onCreated: () => void }) {
  const [form, setForm] = useState({ title: "", impact: "minor" as Incident["impact"], components: [] as string[], body: "" });
  const { busy, run } = useAdminAction();
  const submit = async () => { if (await run(() => adminFetch("incidents", { method: "POST", body: form }), "Olay açıldı.")) { setForm({ title: "", impact: "minor", components: [], body: "" }); onCreated(); } };
  return (
    <AdminDialog open={open} onClose={onClose} title="Olay aç" size="lg" footer={<><Button variant="outline" onClick={onClose}>Vazgeç</Button><Button onClick={submit} disabled={busy || form.title.trim().length < 3 || form.body.trim().length < 3}>Olayı aç</Button></>}>
      <div className={styles.formGrid}>
        <Field label="Başlık" htmlFor="inc-title" wide><Input id="inc-title" value={form.title} maxLength={160} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Ör. Google yorumları gecikmeli geliyor" /></Field>
        <Field label="Etki" wide><SegmentedControl value={form.impact} onValueChange={(impact) => setForm({ ...form, impact })} ariaLabel="Etki" options={[{ value: "minor", label: "Düşük" }, { value: "major", label: "Yüksek" }, { value: "critical", label: "Kritik" }]} /></Field>
        <Field label="Etkilenen bileşenler" wide>
          <span className={styles.actionsRow} role="group" aria-label="Etkilenen bileşenler">{components.map((name) => { const on = form.components.includes(name); return <ToggleChip key={name} onClick={() => setForm({ ...form, components: on ? form.components.filter((item) => item !== name) : [...form.components, name] })} active={on}>{name}</ToggleChip>; })}</span>
        </Field>
        <Field label="İlk güncelleme" htmlFor="inc-body" wide><Textarea id="inc-body" rows={4} value={form.body} maxLength={2000} onChange={(event) => setForm({ ...form, body: event.target.value })} /></Field>
      </div>
    </AdminDialog>
  );
}

/* ----------------------------------------------------------------------- Güvenlik */

/** Denetim özeti "Başarısız yönetici girişi: <e-posta>" ise satırda e-posta zaten yazdığından tekrar gösterilmez. */
const failureNote = (summary: string, email: string | null) => { const rest = summary.replace(/^Başarısız yönetici girişi:\s*/, ""); return rest && rest !== email ? rest : ""; };

type SecurityData = {
  daily: { day: string; failed: number; ok: number }[];
  topKeys: { key: string; failed: number; last: string }[];
  rules: { id: string; kind: "allow" | "block"; rule: string; note: string; created_by: string; created_at: string }[];
  activeSessions: number;
  adminsStale: { id: string; name: string; email: string; role: string; last_login_at: string | null }[];
  customer2fa: { total: number; enabled: number; owners: number; owners_enabled: number } | null;
  admin2fa: { total: number; enabled: number; required: boolean; idleMinutes: number; missing: { id: string; name: string; email: string; role: string }[] };
  recentFailures: { admin_email: string; summary: string; ip: string | null; created_at: string }[];
  yourIp: string | null;
};

function lastDays(count: number) {
  return Array.from({ length: count }, (_, index) => { const date = new Date(); date.setUTCDate(date.getUTCDate() - (count - 1 - index)); return date.toISOString().slice(0, 10); });
}

function Security() {
  const { can, navigate } = useAdmin();
  const { data, loading, error, reload } = useAdminQuery<SecurityData>("security");
  const [ruleOpen, setRuleOpen] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [removing, setRemoving] = useState<SecurityData["rules"][number] | null>(null);
  const [days] = useState(() => lastDays(7));
  const { busy, run } = useAdminAction();
  const writable = can("security.write");
  const removeRule = async (id: string) => { setRemoving(null); if (await run(() => adminFetch(`ip-rules/${id}`, { method: "DELETE" }), "Kural silindi.")) reload(); };
  const revokeAll = async () => { setConfirmRevoke(false); if (await run(() => adminFetch<{ message: string }>("security/revoke-sessions", { method: "POST" }), (result) => result.message)) reload(); };
  const failed = data ? days.map((day) => data.daily.find((row) => row.day === day)?.failed ?? 0) : [];
  const twoFa = data?.customer2fa;
  const ownerShare = twoFa?.owners ? (twoFa.owners_enabled ?? 0) / twoFa.owners : 0;
  return (
    <div className={styles.page}>
      <PageHeader title="Güvenlik" description="Yönetici girişleri, IP erişim kuralları ve oturumlar. İzin listesi doluysa panele yalnız listedeki adreslerden girilir; engellenen adresler her istekte reddedilir." actions={writable ? <Button variant="outline" onClick={() => setConfirmRevoke(true)} disabled={busy}><LogOut size={16} aria-hidden="true" />Diğer oturumları kapat</Button> : undefined} />
      <LoadState loading={loading} error={error} onRetry={reload} empty={!data}>
        {data ? (
          <div className={styles.page}>
            <StatStrip label="Güvenlik özeti" items={[
              { label: "Başarısız giriş (7 gün)", value: failed.reduce((sum, value) => sum + value, 0), tone: failed.some((value) => value > 10) ? "rose" : kpiTone(failed.reduce((sum, value) => sum + value, 0), { warn: 1 }) },
              { label: "Aktif yönetici oturumu", value: data.activeSessions, tone: "slate" },
              { label: "Yöneticilerde 2FA", value: data.admin2fa.enabled, suffix: ` / ${data.admin2fa.total}`, tone: data.admin2fa.missing.length && !data.admin2fa.required ? "amber" : "slate", detail: data.admin2fa.required ? "Tüm yöneticilere zorunlu" : "İsteğe bağlı" },
              { label: "IP kuralı", value: data.rules.length, tone: "slate", detail: `${data.rules.filter((rule) => rule.kind === "allow").length} izin · ${data.rules.filter((rule) => rule.kind === "block").length} engel` },
              { label: "Müşteri sahiplerinde 2FA", value: Math.round(ownerShare * 100), suffix: "%", tone: twoFa?.owners ? (ownerShare < 0.5 ? "amber" : "slate") : "slate", detail: twoFa ? `Tüm kullanıcılar ${num(twoFa.enabled ?? 0)} / ${num(twoFa.total)}` : undefined },
            ]} />
            <Grid columns="2">
              <Panel title="Başarısız yönetici girişleri" description="Son 7 gün">
                <MiniBars values={failed} labels={days.map((day) => new Date(`${day}T00:00:00Z`).toLocaleDateString("tr-TR", { weekday: "short", timeZone: "UTC" }))} tone="danger" height={120} ariaLabel="Son 7 günde günlük başarısız yönetici girişleri" />
              </Panel>
              <Panel title="En çok denenen hesap ve IP'ler" description="Hız sınırı 15 dakikada uygulanır">
                <ul className={styles.attentionList}>{data.topKeys.length ? data.topKeys.map((row) => <li key={row.key}><span className={styles.mono}>{row.key.replace(/^email:/, "e-posta · ").replace(/^ip:/, "IP · ")}</span><span className={styles.muted}><b className={styles.danger}>{row.failed}</b> deneme · {relative(row.last)}</span></li>) : <li><span className={styles.muted}>Son 7 günde başarısız deneme yok.</span></li>}</ul>
              </Panel>
            </Grid>
            <Grid columns="2">
              <div className={styles.stackCol}>
                <Panel title="Yönetici hesap güvenliği" description={`İki adımlı doğrulama ${data.admin2fa.required ? "tüm yöneticilere zorunlu" : "isteğe bağlı"} · boşta kalma süresi ${data.admin2fa.idleMinutes ? `${data.admin2fa.idleMinutes} dakika` : "kapalı"}`}
                  action={can("settings.read") ? <Button variant="ghost" onClick={() => navigate("settings")}>Ayarlara git</Button> : undefined}>
                  {data.admin2fa.missing.length ? (
                    <>
                      <p className={styles.muted}>{data.admin2fa.required ? "Bu yöneticiler bir sonraki girişte panele geçmeden önce iki adımlı doğrulamayı kurmak zorunda." : "Bu yöneticilerde iki adımlı doğrulama kapalı. Owner, Ayarlar › Yönetici güvenliği'nden tüm yöneticilere zorunlu kılabilir."}</p>
                      <ul className={styles.attentionList}>{data.admin2fa.missing.map((admin) => <li key={admin.id}><span><span className={styles.strong}>{admin.name}</span><small className={styles.muted}> · {admin.email}</small></span><span className={styles.muted}>{isAdminRole(admin.role) ? ADMIN_ROLE_LABELS[admin.role] : admin.role}</span></li>)}</ul>
                    </>
                  ) : <EmptyNote>Bütün aktif yöneticilerde iki adımlı doğrulama açık.</EmptyNote>}
                </Panel>
                <Panel title="30 gündür giriş yapmayan yöneticiler" description="Gerekmiyorsa askıya alın">
                  <ul className={styles.attentionList}>{data.adminsStale.length ? data.adminsStale.map((admin) => <li key={admin.id}><span><span className={styles.strong}>{admin.name}</span><small className={styles.muted}> · {admin.email}</small></span><span className={styles.muted}>{admin.last_login_at ? relative(admin.last_login_at) : "Hiç girmedi"}</span></li>) : <li><span className={styles.muted}>Tüm yöneticiler son 30 günde giriş yaptı.</span></li>}</ul>
                  {can("admins.read") && data.adminsStale.length ? <Button variant="ghost" onClick={() => navigate("admins")} style={{ marginTop: 8 }}>Yöneticilere git</Button> : null}
                </Panel>
                <Panel title="IP erişim kuralları" description={data.yourIp ? `Şu anki adresiniz: ${data.yourIp}` : "Adresiniz algılanamadı (yerel ortam); izin listesi yerelde uygulanmaz."} action={writable ? <Button variant="outline" onClick={() => setRuleOpen(true)}><Plus size={16} aria-hidden="true" />Kural ekle</Button> : undefined}>
                  {data.rules.length ? (
                    <DataTable label="IP kuralları" empty="IP kuralı yok; yönetim paneline her IP adresinden girilebilir." columns={[
                      { key: "kind", label: "Tür", width: "100px" }, { key: "rule", label: "Adres", width: "minmax(160px, 1fr)" }, { key: "note", label: "Not", width: "minmax(160px, 1.5fr)", hideOnMobile: true },
                      { key: "by", label: "Ekleyen", width: "minmax(150px, 1fr)", hideOnMobile: true }, { key: "actions", label: <span className="sr-only">İşlem</span>, width: "56px", align: "end" },
                    ]} rows={data.rules.map((rule) => ({ id: rule.id, cells: {
                      kind: <Chip tone={rule.kind === "allow" ? "success" : "danger"} dot>{rule.kind === "allow" ? "İzin" : "Engel"}</Chip>,
                      rule: <span className={styles.mono}>{rule.rule}</span>,
                      note: <span className={styles.muted}>{rule.note || "—"}</span>,
                      by: <span className={styles.muted}>{rule.created_by} · {relative(rule.created_at)}</span>,
                      actions: writable ? <Button variant="ghost" size="icon" disabled={busy} onClick={() => setRemoving(rule)} aria-label={`${rule.rule} kuralını sil`}><Trash2 size={16} /></Button> : null,
                    } }))} />
                  ) : <EmptyNote>Kural yok; panele her adresten giriş yapılabilir (parola, hız sınırı ve oturum kuralları geçerli).</EmptyNote>}
                </Panel>
              </div>
              <Panel title="Son başarısız girişler">
                <ul className={styles.attentionList}>{data.recentFailures.length ? data.recentFailures.map((row, index) => <li key={index}><span style={{ display: "grid" }}><span className={styles.strong}>{row.admin_email || "—"}</span>{failureNote(row.summary, row.admin_email) ? <small className={styles.muted}>{failureNote(row.summary, row.admin_email)}</small> : null}</span><span className={styles.muted}>{row.ip ?? "IP yok"} · {relative(row.created_at)}</span></li>) : <li><span className={styles.muted}>Kayıt yok.</span></li>}</ul>
              </Panel>
            </Grid>
          </div>
        ) : null}
      </LoadState>
      <AdminConfirm open={Boolean(removing)} onClose={() => setRemoving(null)} busy={busy} tone="destructive" title="IP kuralı silinsin mi?"
        description={removing ? (removing.kind === "allow" ? `${removing.rule} izin listesinden çıkar. Bu adresten gelen yöneticiler, başka izinli adres yoksa panele giremeyebilir; son izin kuralıysa panel tüm adreslere açılır.` : `${removing.rule} engeli kalkar; bu adresten gelen istekler yeniden kabul edilir.`) : undefined}
        confirmLabel="Kuralı sil" onConfirm={() => { if (removing) void removeRule(removing.id); }} />
      <IpRuleDialog open={ruleOpen} yourIp={data?.yourIp ?? null} onClose={() => setRuleOpen(false)} onCreated={() => { setRuleOpen(false); reload(); }} />
      <AdminDialog open={confirmRevoke} onClose={() => setConfirmRevoke(false)} title="Diğer oturumlar kapatılsın mı?" description="Sizin dışınızdaki tüm yöneticiler panelden çıkarılır ve yeniden giriş yapmaları gerekir. Şüpheli bir girişten sonra kullanın." footer={<><Button variant="outline" onClick={() => setConfirmRevoke(false)}>Vazgeç</Button><Button onClick={revokeAll} disabled={busy}>Oturumları kapat</Button></>} />
    </div>
  );
}

function IpRuleDialog({ open, yourIp, onClose, onCreated }: { open: boolean; yourIp: string | null; onClose: () => void; onCreated: () => void }) {
  const [form, setForm] = useState({ kind: "block" as "allow" | "block", rule: "", note: "" });
  const { busy, run } = useAdminAction();
  const submit = async () => { if (await run(() => adminFetch("ip-rules", { method: "POST", body: form }), "Kural eklendi.")) { setForm({ kind: "block", rule: "", note: "" }); onCreated(); } };
  return (
    <AdminDialog open={open} onClose={onClose} title="IP kuralı ekle" description={form.kind === "allow" ? "İlk izin kuralı eklendiğinde panele yalnız izin listesindeki adreslerden girilebilir. Kendi adresinizi dışarıda bırakan kural reddedilir." : "Engellenen adresten gelen giriş ve istekler reddedilir. Kendi adresinizi engelleyemezsiniz."}
      footer={<><Button variant="outline" onClick={onClose}>Vazgeç</Button><Button onClick={submit} disabled={busy || !isValidIpRule(form.rule)}>Ekle</Button></>}>
      <div className={styles.formGrid}>
        <Field label="Tür" wide><SegmentedControl value={form.kind} onValueChange={(kind) => setForm({ ...form, kind })} ariaLabel="Kural türü" options={[{ value: "block", label: "Engelle" }, { value: "allow", label: "İzin ver" }]} /></Field>
        <Field label="IP veya CIDR" htmlFor="ip-rule" required error={form.rule && !isValidIpRule(form.rule) ? "Geçerli bir IPv4, IPv4 CIDR (ör. 85.105.12.0/24) veya IPv6 adresi yazın." : null} hint={yourIp ? <button type="button" className={styles.linkButton} onClick={() => setForm({ ...form, rule: yourIp })}>Kendi adresimi yaz ({yourIp})</button> : "Ör. 85.105.12.0/24"}><Input id="ip-rule" value={form.rule} onChange={(event) => setForm({ ...form, rule: event.target.value.trim() })} className={styles.monoInput} /></Field>
        <Field label="Not" htmlFor="ip-note"><Input id="ip-note" value={form.note} maxLength={120} onChange={(event) => setForm({ ...form, note: event.target.value })} placeholder="Ör. Ofis ağı" /></Field>
      </div>
    </AdminDialog>
  );
}
