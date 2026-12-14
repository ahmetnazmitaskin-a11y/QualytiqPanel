"use client";

import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { PLAN_LABELS, parseUsdToCents, type PlanKey } from "@/lib/admin/permissions";
import { CellTitle, Chip, DataTable, Grid, Panel, StatStrip, Switch } from "../workspace-kit";
import { AdminConfirm, AdminDialog, Field, LoadState, adminFetch, dateTime, num, relative, useAdmin, useAdminAction, useAdminQuery, usd } from "./admin-kit";
import styles from "./admin.module.css";

/*
 * Yönetim › Cüzdan ve vergi (2026-12-11, kullanıcı isteği): cüzdan bakiyeleri ve elle düzeltme, cüzdan kuponları, ülkeye göre
 * vergi oranları. Sade beyaz kartlar; tablo ve diyaloglar diğer yönetim bölümleriyle aynı ortak bileşenlerden gelir.
 */

export default function WalletSection({ section }: { section: "wallets" | "wallet-coupons" | "tax-rates" }) {
  if (section === "wallet-coupons") return <WalletCoupons />;
  if (section === "tax-rates") return <TaxRates />;
  return <Wallets />;
}

/* --------------------------------------------------------------- Cüzdanlar */

type WalletOrg = { id: string; name: string; plan: string; wallet_cents: number; gift_cents: number; last_at: string | null };
type WalletTx = { id: string; org_id: string; org_name: string | null; kind: string; amount_cents: number; status: string; note: string; created_at: string };
type WalletData = { totals: { paid: number; gift: number; holders: number; topups30: number }; orgs: WalletOrg[]; recent: WalletTx[] };

const KIND_LABELS: Record<string, string> = {
  topup: "Yükleme", bonus: "Yükleme hediyesi", spend: "Harcama", revoke: "Geri alma", referral_signup: "Davet · kayıt", referral_purchase: "Davet · satın alma",
  coupon: "Kupon", adjust: "Yönetici düzeltmesi", expire: "Süre sonu",
};
const signedUsd = (cents: number) => `${cents > 0 ? "+" : cents < 0 ? "−" : ""}${usd(Math.abs(cents))}`;

function Wallets() {
  const { can } = useAdmin();
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const data = useAdminQuery<WalletData>(`wallets${search ? `?q=${encodeURIComponent(search)}` : ""}`);
  const [adjusting, setAdjusting] = useState<WalletOrg | null>(null);
  const writable = can("billing.write");
  return (
    <div className={styles.page}>
      <PageHeader title="Cüzdanlar" description="İşletmelerin ödenmiş bakiyesi ve hediye kredisi. Düzeltme artı tutarda hediye kredi ekler, eksi tutarda önce hediyeden sonra bakiyeden düşer." />
      <LoadState loading={data.loading && !data.data} error={data.error} onRetry={data.reload} empty={!data.data}>
        {data.data ? (
          <div className={styles.page}>
            <StatStrip label="Cüzdan özeti" items={[
              { label: "Ödenmiş bakiye", value: data.data.totals.paid / 100, decimals: 2, suffix: " $" },
              { label: "Hediye kredi", value: data.data.totals.gift / 100, decimals: 2, suffix: " $" },
              { label: "Bakiyesi olan işletme", value: data.data.totals.holders },
              { label: "Son 30 gün yükleme", value: data.data.totals.topups30 / 100, decimals: 2, suffix: " $" },
            ]} />
            <Grid columns="wide">
              <Panel title="İşletmeler" description={search ? `“${search}” araması` : "Bakiyesi ya da cüzdan hareketi olanlar"}
                action={<form className={styles.walletSearch} role="search" onSubmit={(event) => { event.preventDefault(); setSearch(query.trim()); }}>
                  <Input aria-label="İşletme ara" placeholder="İşletme adı veya kimliği" value={query} onChange={(event) => { setQuery(event.target.value); if (!event.target.value) setSearch(""); }} />
                  <Button type="submit" variant="outline" size="icon" aria-label="Ara"><Search size={16} aria-hidden="true" /></Button>
                </form>}>
                <DataTable label="İşletme cüzdanları" empty={search ? "Bu aramayla işletme bulunamadı." : "Henüz bakiyesi olan işletme yok."} columns={[
                  { key: "org", label: "İşletme", width: "minmax(150px, 1.4fr)" }, { key: "paid", label: "Bakiye", width: "100px", align: "end" }, { key: "gift", label: "Hediye", width: "92px", align: "end" },
                  { key: "last", label: "Son hareket", width: "112px", hideOnMobile: true }, { key: "action", label: "", width: "84px", align: "end" },
                ]} rows={data.data.orgs.map((org) => ({ id: org.id, cells: {
                  org: <CellTitle title={<Link href={`/admin/organizations/${org.id}`}>{org.name}</Link>} meta={PLAN_LABELS[org.plan as PlanKey] ?? org.plan} />,
                  paid: <span className={styles.numeric}>{usd(org.wallet_cents)}</span>,
                  gift: <span className={styles.numeric}>{usd(org.gift_cents)}</span>,
                  last: <span className={styles.muted}>{org.last_at ? relative(org.last_at) : "—"}</span>,
                  action: writable ? <Button variant="outline" size="sm" onClick={() => setAdjusting(org)}>Düzelt</Button> : null,
                } }))} />
              </Panel>
              <Panel title="Son hareketler" description="Tüm işletmeler · son 40">
                <ul className={styles.walletFeed}>
                  {data.data.recent.length ? data.data.recent.map((tx) => (
                    <li key={tx.id}>
                      <span><Link href={`/admin/organizations/${tx.org_id}`}>{tx.org_name ?? tx.org_id}</Link><small>{KIND_LABELS[tx.kind] ?? tx.kind}{tx.status === "pending" ? " · bekliyor" : tx.status === "revoked" ? " · geri alındı" : ""} · {relative(tx.created_at)}</small></span>
                      <strong className={tx.amount_cents < 0 ? styles.muted : undefined}>{signedUsd(tx.amount_cents)}</strong>
                    </li>
                  )) : <li className={styles.muted}>Henüz cüzdan hareketi yok.</li>}
                </ul>
              </Panel>
            </Grid>
          </div>
        ) : null}
      </LoadState>
      <AdjustDialog org={adjusting} onClose={() => setAdjusting(null)} onDone={() => { setAdjusting(null); data.reload(); }} />
    </div>
  );
}

function AdjustDialog({ org, onClose, onDone }: { org: WalletOrg | null; onClose: () => void; onDone: () => void }) {
  const [direction, setDirection] = useState<"add" | "remove">("add");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const { busy, run } = useAdminAction();
  const cents = parseUsdToCents(amount);
  const valid = Boolean(cents && cents > 0 && note.trim());
  const reset = () => { setDirection("add"); setAmount(""); setNote(""); };
  const close = () => { reset(); onClose(); };
  const submit = async () => {
    if (!org || !cents) return;
    const signed = direction === "add" ? cents : -cents;
    if (await run(() => adminFetch(`wallets/${org.id}/adjust`, { method: "POST", body: { cents: signed, note } }), `${org.name}: ${signedUsd(signed)} uygulandı.`)) { reset(); onDone(); }
  };
  return (
    <AdminDialog open={Boolean(org)} onClose={close} title="Cüzdanı düzelt" description={org ? `${org.name} · bakiye ${usd(org.wallet_cents)} · hediye ${usd(org.gift_cents)}` : undefined} dirty={Boolean(amount || note)}
      footer={<><Button variant="outline" onClick={close}>Vazgeç</Button><Button onClick={submit} disabled={busy || !valid}>{direction === "add" ? "Kredi ekle" : "Tutarı düş"}</Button></>}>
      <div className={styles.formGrid}>
        <Field label="İşlem" wide><SegmentedControl value={direction} onValueChange={setDirection} ariaLabel="İşlem" options={[{ value: "add", label: "Hediye kredi ekle" }, { value: "remove", label: "Tutar düş" }]} /></Field>
        <Field label="Tutar (USD)" htmlFor="wallet-adjust-amount" required hint="En fazla 10.000 USD"><Input id="wallet-adjust-amount" inputMode="decimal" placeholder="10,00" value={amount} onChange={(event) => setAmount(event.target.value)} /></Field>
        <Field label="Gerekçe" htmlFor="wallet-adjust-note" required hint="Müşterinin cüzdan geçmişinde ve denetim kaydında görünür"><Input id="wallet-adjust-note" maxLength={160} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Örn. Destek talebi #1042 telafisi" /></Field>
      </div>
    </AdminDialog>
  );
}

/* --------------------------------------------------------------- Cüzdan kuponları */

type WalletCoupon = { code: string; description: string; amount_cents: number; max_redemptions: number | null; redemptions: number; expires_at: string | null; active: number; created_by: string | null; created_at: string };
type CouponUse = { code: string; org_id: string; org_name: string | null; amount_cents: number; created_at: string };

function WalletCoupons() {
  const { can } = useAdmin();
  const list = useAdminQuery<{ items: WalletCoupon[]; recent: CouponUse[] }>("wallet-coupons");
  const [creating, setCreating] = useState(false);
  const { busy, run } = useAdminAction();
  const writable = can("billing.write");
  const [now] = useState(() => Date.now());
  const toggle = async (coupon: WalletCoupon, active: boolean) => { if (await run(() => adminFetch(`wallet-coupons/${coupon.code}`, { method: "PATCH", body: { active } }), active ? `${coupon.code} etkinleştirildi.` : `${coupon.code} durduruldu.`)) list.reload(); };
  return (
    <div className={styles.page}>
      <PageHeader title="Cüzdan kuponları" description="Müşterinin Cüzdan sayfasında kullandığı kodlar. Tutar hediye kredi olarak hemen yüklenir ve 12 ay geçerlidir; her işletme bir kodu bir kez kullanır."
        actions={writable ? <Button onClick={() => setCreating(true)}><Plus size={16} aria-hidden="true" />Yeni cüzdan kuponu</Button> : undefined} />
      <LoadState loading={list.loading && !list.data} error={list.error} onRetry={list.reload} empty={!list.data}>
        {list.data ? (
          <Grid columns="wide">
            <Panel title={list.data.items.length ? `${list.data.items.length} kupon` : "Kuponlar"}>
              <DataTable label="Cüzdan kuponları" empty="Henüz cüzdan kuponu yok. Yeni cüzdan kuponu ile kampanya veya telafi kodu oluşturun." columns={[
                { key: "code", label: "Kod", width: "minmax(140px, 1.3fr)" }, { key: "amount", label: "Kredi", width: "92px", align: "end" },
                { key: "usage", label: "Kullanım", width: "76px", align: "end" }, { key: "expires", label: "Son kullanma", width: "104px", hideOnMobile: true }, { key: "active", label: "Durum", width: "64px", align: "end" },
              ]} rows={list.data.items.map((coupon) => {
                const expired = Boolean(coupon.expires_at && Date.parse(coupon.expires_at) < now);
                return { id: coupon.code, cells: {
                  code: <CellTitle title={<span className={styles.monoRow}>{coupon.code}</span>} meta={coupon.description || `${coupon.created_by ?? "—"} · ${dateTime(coupon.created_at, false)}`} />,
                  amount: <span className={styles.numeric}>{usd(coupon.amount_cents)}</span>,
                  usage: <span className={styles.numeric}>{num(coupon.redemptions)}{coupon.max_redemptions ? ` / ${num(coupon.max_redemptions)}` : ""}</span>,
                  expires: <span className={expired ? styles.danger : styles.muted}>{coupon.expires_at ? dateTime(coupon.expires_at, false) : "Yok"}</span>,
                  active: writable ? <span className={styles.actionsRow}><Switch checked={Boolean(coupon.active)} onCheckedChange={(value) => toggle(coupon, value)} label={`${coupon.code} cüzdan kuponu`} disabled={busy} /></span> : <Chip tone={coupon.active ? "success" : "neutral"} dot>{coupon.active ? "Aktif" : "Pasif"}</Chip>,
                } };
              })} />
            </Panel>
            <Panel title="Son kullanımlar">
              <ul className={styles.walletFeed}>
                {list.data.recent.length ? list.data.recent.map((row) => (
                  <li key={`${row.code}-${row.org_id}`}><span><Link href={`/admin/organizations/${row.org_id}`}>{row.org_name ?? row.org_id}</Link><small><span className={styles.monoRow}>{row.code}</span> · {relative(row.created_at)}</small></span><strong>+{usd(row.amount_cents)}</strong></li>
                )) : <li className={styles.muted}>Henüz kullanım yok.</li>}
              </ul>
            </Panel>
          </Grid>
        ) : null}
      </LoadState>
      <CreateWalletCouponDialog open={creating} onClose={() => setCreating(false)} onCreated={() => { setCreating(false); list.reload(); }} />
    </div>
  );
}

function CreateWalletCouponDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const empty = { code: "", description: "", amount: "10,00", max: "", expires: "" };
  const [form, setForm] = useState(empty);
  const { busy, run } = useAdminAction();
  const cents = parseUsdToCents(form.amount);
  const codeOk = /^[A-Z0-9][A-Z0-9-]{2,23}$/.test(form.code);
  const amountOk = Boolean(cents && cents >= 100 && cents <= 100_000);
  const valid = codeOk && amountOk;
  const close = () => { setForm(empty); onClose(); };
  const submit = async () => {
    const body = { code: form.code, description: form.description, amountCents: cents, maxRedemptions: form.max || null, expiresAt: form.expires ? new Date(`${form.expires}T23:59:00`).toISOString() : null };
    if (await run(() => adminFetch("wallet-coupons", { method: "POST", body }), `${form.code} oluşturuldu.`)) { setForm(empty); onCreated(); }
  };
  return (
    <AdminDialog open={open} onClose={close} title="Yeni cüzdan kuponu" dirty={form.code !== "" || form.description !== ""} footer={<><Button variant="outline" onClick={close}>Vazgeç</Button><Button onClick={submit} disabled={busy || !valid}>Oluştur</Button></>}>
      <div className={styles.formGrid}>
        <Field label="Kod" htmlFor="wcoupon-code" required hint="3–24 karakter: harf, rakam ve -" error={form.code && !codeOk ? "Harf veya rakamla başlayan 3–24 karakter girin." : null}><Input id="wcoupon-code" value={form.code} maxLength={24} onChange={(event) => setForm({ ...form, code: event.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "") })} placeholder="YILBASI10" /></Field>
        <Field label="Kredi tutarı (USD)" htmlFor="wcoupon-amount" required hint="1–1.000 USD" error={form.amount && !amountOk ? "1 ile 1.000 USD arasında bir tutar girin." : null}><Input id="wcoupon-amount" inputMode="decimal" value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} /></Field>
        <Field label="Açıklama (isteğe bağlı)" htmlFor="wcoupon-desc" wide hint="Yalnız yönetim panelinde görünür"><Input id="wcoupon-desc" maxLength={160} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Örn. Aralık bülteni okurları" /></Field>
        <Field label="Toplam kullanım sınırı (boş = sınırsız)" htmlFor="wcoupon-max"><Input id="wcoupon-max" type="number" min={1} value={form.max} onChange={(event) => setForm({ ...form, max: event.target.value })} /></Field>
        <Field label="Son kullanma (isteğe bağlı)" htmlFor="wcoupon-expires"><Input id="wcoupon-expires" type="date" value={form.expires} onChange={(event) => setForm({ ...form, expires: event.target.value })} /></Field>
      </div>
    </AdminDialog>
  );
}

/* --------------------------------------------------------------- Vergi oranları */

type TaxRow = { country: string; name: string; label: string; rate: number; active: boolean };

function TaxRates() {
  const { can } = useAdmin();
  const list = useAdminQuery<{ items: TaxRow[] }>("tax-rates");
  const [editing, setEditing] = useState<TaxRow | "new" | null>(null);
  const [removing, setRemoving] = useState<TaxRow | null>(null);
  const { busy, run } = useAdminAction();
  const writable = can("billing.write");
  const toggle = async (row: TaxRow, active: boolean) => { if (await run(() => adminFetch("tax-rates", { method: "POST", body: { ...row, active } }), `${row.name} ${active ? "açıldı" : "kapatıldı"}.`)) list.reload(); };
  const remove = async () => { if (removing && await run(() => adminFetch(`tax-rates/${removing.country}`, { method: "DELETE" }), `${removing.name} silindi.`)) { setRemoving(null); list.reload(); } };
  return (
    <div className={styles.page}>
      <PageHeader title="Vergi oranları" description="Ödeme ekranlarında fatura ülkesine göre gösterilen vergi. Listede olmayan ülkelerde vergi satırı “Ödeme adımında hesaplanır” olarak görünür; kesin tutarı Paddle hesaplar."
        actions={writable ? <Button onClick={() => setEditing("new")}><Plus size={16} aria-hidden="true" />Ülke ekle</Button> : undefined} />
      <LoadState loading={list.loading && !list.data} error={list.error} onRetry={list.reload} empty={!list.data}>
        {list.data ? (
          <Panel title={`${list.data.items.length} ülke`}>
            <DataTable label="Vergi oranları" empty="Henüz ülke yok. Ülke ekle ile vergi oranı tanımlayın." columns={[
              { key: "country", label: "Ülke", width: "minmax(180px, 1.4fr)" }, { key: "label", label: "Vergi", width: "minmax(110px, 1fr)" }, { key: "rate", label: "Oran", width: "90px", align: "end" },
              { key: "active", label: "Durum", width: "100px", align: "end" }, { key: "action", label: "", width: "170px", align: "end" },
            ]} rows={list.data.items.map((row) => ({ id: row.country, cells: {
              country: <CellTitle title={row.name} meta={row.country} />,
              label: <span>{row.label}</span>,
              rate: <span className={styles.numeric}>%{row.rate.toLocaleString("tr-TR")}</span>,
              active: writable ? <span className={styles.actionsRow}><Switch checked={row.active} onCheckedChange={(value) => toggle(row, value)} label={`${row.name} vergisi`} disabled={busy} /></span> : <Chip tone={row.active ? "success" : "neutral"} dot>{row.active ? "Açık" : "Kapalı"}</Chip>,
              action: writable ? <span className={styles.actionsRow}><Button variant="outline" size="sm" onClick={() => setEditing(row)}>Düzenle</Button><Button variant="ghost" size="sm" onClick={() => setRemoving(row)}>Sil</Button></span> : null,
            } }))} />
          </Panel>
        ) : null}
      </LoadState>
      <TaxDialog key={editing === "new" ? "new" : editing?.country ?? "none"} row={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); list.reload(); }} />
      <AdminConfirm open={Boolean(removing)} title="Vergi oranı silinsin mi?" description={removing ? `${removing.name} (${removing.country}) listeden kaldırılır; bu ülkede vergi satırı “Ödeme adımında hesaplanır” olarak görünür.` : ""} confirmLabel="Sil" tone="destructive" reasonRequired={false} busy={busy} onClose={() => setRemoving(null)} onConfirm={() => void remove()} />
    </div>
  );
}

function TaxDialog({ row, onClose, onSaved }: { row: TaxRow | "new" | null; onClose: () => void; onSaved: () => void }) {
  const initial = row && row !== "new" ? row : { country: "", name: "", label: "KDV", rate: 20, active: true };
  const [form, setForm] = useState({ country: initial.country, name: initial.name, label: initial.label, rate: String(initial.rate).replace(".", ","), active: initial.active });
  const { busy, run } = useAdminAction();
  const rate = Number(form.rate.replace(",", "."));
  const countryOk = /^[A-Z]{2}$/.test(form.country);
  const rateOk = Number.isFinite(rate) && rate >= 0 && rate <= 50 && form.rate !== "";
  const valid = countryOk && form.name.trim() && rateOk;
  const submit = async () => {
    if (await run(() => adminFetch("tax-rates", { method: "POST", body: { ...form, rate } }), `${form.name} kaydedildi.`)) onSaved();
  };
  return (
    <AdminDialog open={row !== null} onClose={onClose} title={row === "new" ? "Ülke ekle" : "Vergi oranını düzenle"} footer={<><Button variant="outline" onClick={onClose}>Vazgeç</Button><Button onClick={submit} disabled={busy || !valid}>Kaydet</Button></>}>
      <div className={styles.formGrid}>
        <Field label="Ülke kodu" htmlFor="tax-country" required hint="ISO iki harf (ör. FR)" error={form.country && !countryOk ? "İki harf girin." : null}><Input id="tax-country" maxLength={2} value={form.country} disabled={row !== "new"} onChange={(event) => setForm({ ...form, country: event.target.value.toUpperCase().replace(/[^A-Z]/g, "") })} /></Field>
        <Field label="Ülke adı" htmlFor="tax-name" required><Input id="tax-name" maxLength={60} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Fransa" /></Field>
        <Field label="Vergi adı" htmlFor="tax-label" hint="Ödeme özetinde görünür (KDV, VAT, USt.)"><Input id="tax-label" maxLength={24} value={form.label} onChange={(event) => setForm({ ...form, label: event.target.value })} /></Field>
        <Field label="Oran (%)" htmlFor="tax-rate" required error={form.rate && !rateOk ? "0 ile 50 arasında bir oran girin." : null}><Input id="tax-rate" inputMode="decimal" value={form.rate} onChange={(event) => setForm({ ...form, rate: event.target.value })} /></Field>
      </div>
    </AdminDialog>
  );
}
