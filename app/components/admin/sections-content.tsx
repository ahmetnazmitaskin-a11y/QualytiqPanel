"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Textarea } from "@/components/ui/textarea";
import { UnifiedSelect, ToggleChip } from "@/components/ui/controls";
import { PLAN_KEYS, PLAN_LABELS } from "@/lib/admin/permissions";
import { cn } from "@/lib/utils";
import { Panel, Switch } from "../workspace-kit";
import { AdminDialog, Field, LoadState, StatusChip, adminFetch, dateTime, relative, useAdmin, useAdminAction, useAdminQuery } from "./admin-kit";
import styles from "./admin.module.css";
import extra from "./admin-content.module.css";

export default function Content({ section }: { section: "announcements" | "flags" }) {
  return section === "flags" ? <Flags /> : <Announcements />;
}

/* --------------------------------------------------------------- Duyurular */

type Announcement = { id: string; title: string; body: string; level: string; audience: string; active: number; starts_at: string; ends_at: string | null; created_by: string; created_at: string };
const LEVEL_LABELS: Record<string, string> = { info: "Bilgi", warning: "Uyarı", critical: "Kritik" };
const audienceLabel = (value: string) => (value === "all" ? "Tüm müşteriler" : PLAN_LABELS[value as keyof typeof PLAN_LABELS] ?? value);
const toLocalInput = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : "");

function Announcements() {
  const { can } = useAdmin();
  const list = useAdminQuery<{ items: Announcement[] }>("announcements");
  const [editing, setEditing] = useState<Announcement | "new" | null>(null);
  const [removing, setRemoving] = useState<Announcement | null>(null);
  const { busy, run } = useAdminAction();
  const writable = can("announcements.write");
  const [now] = useState(() => Date.now());
  const live = (item: Announcement) => Boolean(item.active) && new Date(item.starts_at).getTime() <= now && (!item.ends_at || new Date(item.ends_at).getTime() > now);
  const toggle = async (item: Announcement, active: boolean) => { if (await run(() => adminFetch(`announcements/${item.id}`, { method: "PATCH", body: { title: item.title, body: item.body, level: item.level, audience: item.audience, startsAt: item.starts_at, endsAt: item.ends_at, active } }), active ? "Duyuru açıldı." : "Duyuru kapatıldı.")) list.reload(); };
  return (
    <div className={styles.page}>
      <PageHeader title="Panel duyuruları" description="Müşteri panelinin üstünde gösterilen bant duyuruları; paket bazında hedeflenebilir." actions={writable ? <Button onClick={() => setEditing("new")}><Plus size={16} aria-hidden="true" />Yeni duyuru</Button> : undefined} />
      <LoadState loading={list.loading} error={list.error} onRetry={list.reload} empty={!list.data}>
        <div className={extra.cardList}>
          {(list.data?.items ?? []).map((item) => (
            <article key={item.id} className={cn(extra.card, !item.active && extra.cardMuted)}>
              <header className={extra.cardHead}>
                <StatusChip value={item.level} label={LEVEL_LABELS[item.level] ?? item.level} />
                <span className={styles.muted}>{live(item) ? "Yayında" : item.active ? "Planlandı / süresi doldu" : "Kapalı"}</span>
                {writable ? <Switch checked={Boolean(item.active)} onCheckedChange={(value) => toggle(item, value)} label={`${item.title} duyurusunu ${item.active ? "kapat" : "aç"}`} disabled={busy} /> : null}
              </header>
              <h2>{item.title}</h2>
              <p>{item.body}</p>
              <footer className={extra.cardFoot}>
                <span className={styles.muted}>{audienceLabel(item.audience)} · {dateTime(item.starts_at)} → {item.ends_at ? dateTime(item.ends_at) : "süresiz"} · {item.created_by}</span>
                {writable ? <span className={styles.actionsRow}><Button variant="ghost" onClick={() => setEditing(item)}><Pencil size={15} aria-hidden="true" />Düzenle</Button><Button variant="ghost" onClick={() => setRemoving(item)}><Trash2 size={15} aria-hidden="true" />Sil</Button></span> : null}
              </footer>
            </article>
          ))}
          {list.data && !list.data.items.length ? <Panel title="Panel duyuruları"><p className={styles.muted}>Henüz duyuru yok. Yeni duyuru ile müşteri panelinin üstünde görünen bir bant yayınlayın; paket bazında hedefleyebilirsiniz.</p></Panel> : null}
        </div>
      </LoadState>
      {editing ? <AnnouncementDialog item={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); list.reload(); }} /> : null}
      <AdminDialog open={Boolean(removing)} onClose={() => setRemoving(null)} title="Duyuru silinsin mi?" description={removing ? `“${removing.title}” panelden kaldırılır ve kalıcı olarak silinir; geri alınamaz.` : undefined} footer={<><Button variant="outline" onClick={() => setRemoving(null)}>Vazgeç</Button><Button variant="destructive" disabled={busy} onClick={async () => { if (removing && await run(() => adminFetch(`announcements/${removing.id}`, { method: "DELETE" }), "Duyuru silindi.")) { setRemoving(null); list.reload(); } }}>Sil</Button></>} />
    </div>
  );
}

function AnnouncementDialog({ item, onClose, onSaved }: { item: Announcement | null; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({ title: item?.title ?? "", body: item?.body ?? "", level: item?.level ?? "info", audience: item?.audience ?? "all", startsAt: toLocalInput(item?.starts_at ?? new Date().toISOString()), endsAt: toLocalInput(item?.ends_at ?? null), active: item ? Boolean(item.active) : true });
  const [initial] = useState(() => JSON.stringify(form));
  const { busy, run } = useAdminAction();
  const save = async () => {
    const body = { ...form, startsAt: new Date(form.startsAt).toISOString(), endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null };
    if (await run(() => adminFetch(item ? `announcements/${item.id}` : "announcements", { method: item ? "PATCH" : "POST", body }), item ? "Duyuru güncellendi." : "Duyuru oluşturuldu.")) onSaved();
  };
  return (
    <AdminDialog open onClose={onClose} dirty={!busy && JSON.stringify(form) !== initial} title={item ? "Duyuruyu düzenle" : "Yeni duyuru"} size="lg" footer={<><Button variant="outline" onClick={onClose}>Vazgeç</Button><Button onClick={save} disabled={busy || !form.title.trim() || !form.body.trim() || !form.startsAt || Boolean(form.endsAt && form.endsAt <= form.startsAt)}>Kaydet</Button></>}>
      <div className={styles.formGrid}>
        <Field label="Başlık" htmlFor="ann-title" wide required><Input id="ann-title" value={form.title} maxLength={120} onChange={(event) => setForm({ ...form, title: event.target.value })} /></Field>
        <Field label="Metin" htmlFor="ann-body" wide required hint={`${form.body.length} / 600`}><Textarea id="ann-body" rows={3} maxLength={600} value={form.body} onChange={(event) => setForm({ ...form, body: event.target.value })} /></Field>
        <Field label="Seviye"><UnifiedSelect value={form.level} onValueChange={(value) => setForm({ ...form, level: value })} ariaLabel="Seviye" options={Object.entries(LEVEL_LABELS).map(([value, label]) => ({ value, label }))} /></Field>
        <Field label="Hedef"><UnifiedSelect value={form.audience} onValueChange={(value) => setForm({ ...form, audience: value })} ariaLabel="Hedef kitle" options={[{ value: "all", label: "Tüm müşteriler" }, ...PLAN_KEYS.map((key) => ({ value: key, label: PLAN_LABELS[key] }))]} /></Field>
        <Field label="Başlangıç" htmlFor="ann-start" required><Input id="ann-start" type="datetime-local" value={form.startsAt} onChange={(event) => setForm({ ...form, startsAt: event.target.value })} /></Field>
        <Field label="Bitiş (isteğe bağlı)" htmlFor="ann-end" error={form.endsAt && form.startsAt && form.endsAt <= form.startsAt ? "Bitiş başlangıçtan sonra olmalı." : null}><Input id="ann-end" type="datetime-local" value={form.endsAt} onChange={(event) => setForm({ ...form, endsAt: event.target.value })} /></Field>
        <div className={styles.actionsRow}><Switch checked={form.active} onCheckedChange={(value) => setForm({ ...form, active: value })} label="Duyuru açık" /><span className={styles.muted}>{form.active ? "Açık" : "Kapalı"}</span></div>
      </div>
    </AdminDialog>
  );
}

/* ------------------------------------------------------ Özellik bayrakları */

type FeatureFlag = { key: string; description: string; enabled: number; rollout: number; plans: string; updated_at: string; updated_by: string | null };

function Flags() {
  const { can } = useAdmin();
  const list = useAdminQuery<{ items: FeatureFlag[] }>("flags");
  const [creating, setCreating] = useState(false);
  const writable = can("flags.write");
  return (
    <div className={styles.page}>
      <PageHeader title="Özellik bayrakları" description="Yeni özellikleri paket ve yüzdeye göre kademeli açın; kapatmak anında geri alır." actions={writable ? <Button onClick={() => setCreating(true)}><Plus size={16} aria-hidden="true" />Yeni bayrak</Button> : undefined} />
      <LoadState loading={list.loading} error={list.error} onRetry={list.reload} empty={!list.data}>
        {/* Bayraklar ayrı kartlar yerine tek panelde ayraçlı satırlardır; Kaydet yalnız değişiklik varken görünür. */}
        <Panel title={list.data ? `${list.data.items.length} bayrak` : "Bayraklar"} description={`Açık: ${(list.data?.items ?? []).filter((flag) => flag.enabled).length}`}>
          {list.data?.items.length ? <ul className={extra.flagList}>{list.data.items.map((flag) => <FlagRow key={`${flag.key}-${flag.updated_at}`} flag={flag} writable={writable} onSaved={list.reload} />)}</ul> : <p className={styles.muted}>Henüz bayrak yok.</p>}
        </Panel>
      </LoadState>
      <CreateFlagDialog open={creating} onClose={() => setCreating(false)} onCreated={() => { setCreating(false); list.reload(); }} />
    </div>
  );
}

function FlagRow({ flag, writable, onSaved }: { flag: FeatureFlag; writable: boolean; onSaved: () => void }) {
  const initialPlans = flag.plans === "all" ? [...PLAN_KEYS] : flag.plans.split(",").filter(Boolean);
  const [enabled, setEnabled] = useState(Boolean(flag.enabled));
  const [rollout, setRollout] = useState(flag.rollout);
  const [plans, setPlans] = useState<string[]>(initialPlans);
  const { busy, run } = useAdminAction();
  const dirty = enabled !== Boolean(flag.enabled) || rollout !== flag.rollout || plans.slice().sort().join(",") !== initialPlans.slice().sort().join(",");
  const save = async () => { if (await run(() => adminFetch(`flags/${flag.key}`, { method: "PATCH", body: { enabled, rollout, plans } }), `${flag.key} güncellendi.`)) onSaved(); };
  const reset = () => { setEnabled(Boolean(flag.enabled)); setRollout(flag.rollout); setPlans(initialPlans); };
  return (
    <li className={extra.flagRow}>
      <div className={extra.flagHead}>
        <span className={extra.flagName}><b className={styles.monoTitle}>{flag.key}</b><small className={styles.muted}>{flag.description}</small></span>
        <span className={styles.switchLabel}><Switch checked={enabled} onCheckedChange={setEnabled} label={`${flag.key} bayrağı`} disabled={!writable} /><span className={styles.muted}>{enabled ? "Açık" : "Kapalı"}</span></span>
      </div>
      <div className={extra.flagGrid}>
        <Field label={`Yayılım: %${rollout}`} htmlFor={`flag-${flag.key}`}><input id={`flag-${flag.key}`} className={extra.range} type="range" min={0} max={100} step={5} value={rollout} onChange={(event) => setRollout(Number(event.target.value))} disabled={!writable || !enabled} /></Field>
        <Field label="Paketler">
          <span className={styles.actionsRow} role="group" aria-label={`${flag.key} paketleri`}>
            {PLAN_KEYS.map((key) => { const on = plans.includes(key); return <ToggleChip key={key} disabled={!writable} onClick={() => setPlans((current) => on ? current.filter((item) => item !== key) : [...current, key])} active={on}>{PLAN_LABELS[key]}</ToggleChip>; })}
          </span>
        </Field>
      </div>
      {dirty && writable ? (
        <div className={styles.spread}>
          <span className={styles.warn} role="status">Kaydedilmemiş değişiklik</span>
          <span className={styles.actionsRow}><Button variant="ghost" onClick={reset} disabled={busy}>Vazgeç</Button><Button onClick={save} disabled={busy}>Kaydet</Button></span>
        </div>
      ) : <small className={styles.muted}>Son değişiklik {relative(flag.updated_at)}{flag.updated_by ? ` · ${flag.updated_by}` : ""}</small>}
    </li>
  );
}

function CreateFlagDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const [key, setKey] = useState("");
  const [description, setDescription] = useState("");
  const { busy, run } = useAdminAction();
  const valid = /^[a-z][a-z0-9_]{2,59}$/.test(key);
  return (
    <AdminDialog open={open} onClose={onClose} title="Yeni özellik bayrağı" description="Bayrak kapalı ve %0 yayılımla oluşturulur." footer={<><Button variant="outline" onClick={onClose}>Vazgeç</Button><Button disabled={busy || !valid || !description.trim()} onClick={async () => { if (await run(() => adminFetch("flags", { method: "POST", body: { key, description } }), "Bayrak oluşturuldu.")) { setKey(""); setDescription(""); onCreated(); } }}>Oluştur</Button></>}>
      <div className={styles.form}>
        <Field label="Anahtar" htmlFor="flag-key" required error={key && !valid ? "Küçük harfle başlayan 3–60 karakter: küçük harf, rakam, alt çizgi." : null} hint="Küçük harf, rakam ve alt çizgi (ör. new_report_builder)"><Input id="flag-key" value={key} onChange={(event) => setKey(event.target.value.trim())} className={styles.monoInput} /></Field>
        <Field label="Açıklama" htmlFor="flag-description" required><Input id="flag-description" value={description} maxLength={200} onChange={(event) => setDescription(event.target.value)} /></Field>
      </div>
    </AdminDialog>
  );
}
