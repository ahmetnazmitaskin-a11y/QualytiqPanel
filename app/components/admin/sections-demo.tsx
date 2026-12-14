"use client";

import Link from "next/link";
import { ChevronDown, Copy, FlaskConical, Star } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Textarea } from "@/components/ui/textarea";
import { UnifiedSelect } from "@/components/ui/controls";
import { PLAN_LABELS, type PlanKey } from "@/lib/admin/permissions";
import { CellTitle, Chip, DataTable, Grid, KeyValueList, Panel, StatStrip } from "../workspace-kit";
import { AdminConfirm, Field, LoadState, adminFetch, num, useAdmin, useAdminAction, useAdminQuery } from "./admin-kit";
import styles from "./admin.module.css";

/*
 * /admin → Demo ve test. Admin yalnız yorum gönderir: yorum Google İşletme Profili'nden gelmiş gibi kaydedilir ve işletmenin
 * yorum kuyruğuna girer; analiz, yanıt, kontrol, doğallaştırma ve yayın müşteri panelinde sırayla ve canlı yapılır.
 * AI ile örnek yorum üretimi, Pro demo hesabı, tek kullanımlık giriş bağlantısı, yeniden kuyruğa alma ve temizlik buradadır.
 */

type DemoOrg = { id: string; name: string; sector: string; city: string; plan: PlanKey; status: string; tags: string; reviews: number; tests: number; branches: string[] };
type DemoData = { orgs: DemoOrg[]; totals: { reviews: number; unanalyzed: number; failed: number }; platforms: string[] };
type QueueResult = { ids?: number[]; queued?: number | boolean };
/** Demo dışı (gerçek müşteri) hedefte ad yazılarak onaylanan işlemler. */
type PendingAction = { title: string; effect: string; confirmLabel: string; destructive?: boolean; execute: () => Promise<void> };

const tagsOf = (value: string | null | undefined) => (value ?? "").split(",").map((tag) => tag.trim()).filter(Boolean);

export default function DemoSection() {
  const { can } = useAdmin();
  const { data, loading, error, reload } = useAdminQuery<DemoData>("demo");
  const { run, busy } = useAdminAction();
  const writable = can("orgs.write");
  const [orgId, setOrgId] = useState("");
  // Varsayılan hedef yalnız demo etiketli işletmedir; demo yoksa seçim boş kalır (gerçek müşteri kendiliğinden seçilmez).
  const isDemo = (org: DemoOrg) => tagsOf(org.tags).includes("demo");
  const selected = data?.orgs.find((org) => org.id === orgId) ?? (orgId ? undefined : data?.orgs.find(isDemo));
  const [link, setLink] = useState("");
  const [pending, setPending] = useState<PendingAction | null>(null);

  // Test yorumu
  const [author, setAuthor] = useState("");
  const [rating, setRating] = useState("2");
  const [platform, setPlatform] = useState("Google");
  const [branch, setBranch] = useState("Merkez");
  const [text, setText] = useState("");
  // AI ile üretim
  const [count, setCount] = useState("5");
  const [tone, setTone] = useState("");
  const [branchList, setBranchList] = useState("Merkez");
  // Demo hesabı
  const [demoName, setDemoName] = useState("");
  const [demoSector, setDemoSector] = useState("Restoran ve kafe");
  const [demoCity, setDemoCity] = useState("İstanbul");
  const [demoBranches, setDemoBranches] = useState("Kadıköy, Beşiktaş, Nişantaşı");
  const [progress, setProgress] = useState("");

  const target = selected?.id ?? "";
  const demoOrgs = (data?.orgs ?? []).filter(isDemo);
  const customerOrgs = (data?.orgs ?? []).filter((org) => !isDemo(org));
  const branches = (value: string) => value.split(",").map((item) => item.trim()).filter(Boolean).slice(0, 8);

  const sendReview = async () => {
    const result = await run(() => adminFetch<QueueResult & { id: number }>("demo/reviews", { method: "POST", body: { orgId: target, platform, branch, author, rating: Number(rating), text } }), (value) => `Test yorumu #${value.id} gönderildi; işletmenin yorum kuyruğuna alındı.`);
    if (result) { setText(""); reload(); }
  };
  const generate = async () => {
    const result = await run(() => adminFetch<QueueResult & { ids: number[] }>("demo/generate", { method: "POST", body: { orgId: target, count: Number(count), branches: branches(branchList), tone } }), (value) => `${value.ids.length} örnek yorum gönderildi ve kuyruğa alındı.`);
    if (result) reload();
  };
  const simple = async (path: string, message: string, body: Record<string, unknown> = {}) => { if (await run(() => adminFetch(path, { method: "POST", body: { orgId: target, ...body } }), message)) reload(); };
  const accessLink = async () => {
    const result = await run(() => adminFetch<{ path: string }>("demo/access", { method: "POST", body: { orgId: target } }), "Giriş bağlantısı üretildi (24 saat, tek kullanımlık).");
    if (result) setLink(`${window.location.origin}${result.path}`);
  };
  /** Demo hedefte doğrudan çalışır; gerçek müşteride işletme adı yazılarak onaylanır. */
  const guarded = (action: Omit<PendingAction, "execute">, execute: () => Promise<void>) => {
    if (selected && isDemo(selected)) { void execute(); return; }
    setPending({ ...action, execute });
  };

  /** Pro demo hesabı: işletme açılır, yorumlar AI ile üretilir (12'lik partiler), analiz ve taslaklar API'den gelir, ardından içgörü üretilir. */
  const createDemo = async () => {
    const list = branches(demoBranches);
    const created = await run(() => adminFetch<{ orgId: string }>("demo/account", { method: "POST", body: { name: demoName, sector: demoSector, city: demoCity, branches: list, plan: "pro" } }), "Demo hesabı oluşturuldu.");
    if (!created) return;
    setOrgId(created.orgId);
    let total = 0;
    for (let batch = 1; batch <= 3; batch += 1) {
      setProgress(`Yorumlar üretiliyor ve kuyruğa alınıyor… (${batch}/3)`);
      const result = await run(() => adminFetch<QueueResult & { ids: number[] }>("demo/generate", { method: "POST", body: { orgId: created.orgId, count: 12, branches: list, maxDaysAgo: batch === 1 ? 20 : batch === 2 ? 75 : 170, test: false, imported: true } }));
      if (!result) break;
      total += result.ids.length;
    }
    setProgress(`Demo hazır: ${total} yorum kuyrukta; yanıtlar müşteri panelinde sırayla üretilir. Kuyruk bitince “İçgörü üret”, paneli açmak için “Giriş bağlantısı üret”.`);
    reload();
  };

  return (
    <div className={styles.page}>
      <PageHeader title="Demo ve test" description="Sistemi uçtan uca deneyin: test yorumu gönderin, AI ile örnek yorum üretin, Pro demo hesabı açın. Her AI işlemi gerçek API'den geçer ve AI kullanımına yazılır." />
      <LoadState loading={loading} error={error} onRetry={reload} empty={!data}>
        {data ? (
          <div className={styles.page}>
            <StatStrip label="Yorum hattı" items={[
              { label: "Toplam yorum", value: data.totals.reviews, tone: "violet" },
              { label: "Analiz bekleyen", value: data.totals.unanalyzed, tone: "amber", detail: "Yeniden işle ile tamamlanır" },
              { label: "AI hatası", value: data.totals.failed, tone: "coral" },
              { label: "İşletme", value: data.orgs.length, tone: "teal" },
            ]} />
            <Panel title="Hedef işletme" description="Test işlemleri seçili işletmede çalışır. Varsayılan hedef demo işletmedir; gerçek müşteride her işlem işletme adıyla onaylanır.">
              <div className={styles.formGrid}>
                <Field label="İşletme" hint={!demoOrgs.length ? "Demo işletme yok; aşağıdan Pro demo hesabı açabilir veya bir müşteri seçebilirsiniz." : undefined}>
                  <UnifiedSelect value={target} onValueChange={(value) => { setOrgId(value); setLink(""); }} ariaLabel="Hedef işletme" placeholder="Hedef işletme seçin"
                    options={[...demoOrgs.map((org) => ({ value: org.id, label: `Demo · ${org.name}` })), ...customerOrgs.map((org) => ({ value: org.id, label: `Müşteri · ${org.name}` }))]} />
                </Field>
                {selected ? <KeyValueList items={[{ label: "Tür", value: isDemo(selected) ? <Chip tone="info">Demo işletme</Chip> : <Chip tone="warning" dot>Gerçek müşteri</Chip> }, { label: "Paket", value: PLAN_LABELS[selected.plan] ?? selected.plan }, { label: "Yorum", value: `${num(selected.reviews)} (${num(selected.tests)} test)` }, { label: "Şubeler", value: selected.branches.join(", ") || "—" }]} /> : null}
              </div>
              {selected && !isDemo(selected) ? <p className={styles.warn} role="note">Bu işletme gerçek bir müşteridir. Test yorumu, AI hakkı sıfırlama, test yorumlarını silme ve giriş bağlantısı işletme adının yazılmasıyla onaylanır.</p> : null}
              {selected && writable ? (
                <div className={styles.actionsRow}>
                  <Button variant="outline" onClick={() => guarded({ title: "Giriş bağlantısı üretilsin mi?", effect: "Bağlantıyı açan tarayıcı bu müşterinin panelini görür (24 saat, tek kullanımlık).", confirmLabel: "Bağlantıyı üret" }, accessLink)} disabled={busy}>Giriş bağlantısı üret</Button>
                  <Button variant="outline" onClick={() => void simple("demo/insights", "AI içgörüleri üretildi.")} disabled={busy || selected.reviews < 3}>İçgörü üret</Button>
                  {/* Seyrek bakım işlemleri tek menüde (işletme ayrıntısındaki "Diğer işlemler" ile aynı kalıp). */}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild><Button variant="outline" disabled={busy}>Diğer işlemler<ChevronDown size={16} aria-hidden="true" /></Button></DropdownMenuTrigger>
                    <DropdownMenuContent className="ql-dropdown-content" align="start" sideOffset={6} style={{ minWidth: 220 }}>
                      <DropdownMenuItem onSelect={() => void simple("demo/reprocess", "Hatalı veya hatta girmemiş yorumlar kuyruğa alındı.")}>Kuyruğa yeniden al</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => guarded({ title: "AI hakkı sıfırlansın mı?", effect: "Müşterinin bu dönemki AI yanıt sayacı sıfırlanır; kota kullanımı raporları değişir.", confirmLabel: "Sayacı sıfırla" }, () => simple("demo/quota", "AI yanıt sayacı sıfırlandı."))}>AI hakkını sıfırla</DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem variant="destructive" disabled={!selected.tests} onSelect={() => guarded({ title: "Test yorumları silinsin mi?", effect: `Müşterinin panelinden ${num(selected.tests)} test yorumu ve bunlara bağlı taslaklar silinir.`, confirmLabel: "Test yorumlarını sil", destructive: true }, () => simple("demo/clear", "Test yorumları silindi."))}>Test yorumlarını sil{selected.tests ? ` (${num(selected.tests)})` : ""}</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <Link className={styles.linkButton} href={`/admin/organizations/${selected.id}`}>İşletmeyi aç</Link>
                </div>
              ) : null}
              {link ? (
                <div className={styles.actionsRow}>
                  <code className={styles.mono} style={{ wordBreak: "break-all" }}>{link}</code>
                  <Button variant="ghost" size="icon" aria-label="Bağlantıyı kopyala" onClick={() => void navigator.clipboard?.writeText(link)}><Copy size={16} /></Button>
                  <span className={styles.muted}>Bağlantıyı açan tarayıcı bu işletmenin panelini görür.</span>
                </div>
              ) : null}
            </Panel>
            {writable ? (
              <Grid columns="2">
                <Panel title="Test yorumu gönder" description="Google İşletme Profili'nden gelmiş gibi işletmeye düşer. Yanıtı admin üretmez; işletmenin kuyruğu sırayla işler ve panelde adımlar canlı görünür.">
                  <div className={styles.formGrid}>
                    <Field label="Yazar" htmlFor="demo-author"><Input id="demo-author" value={author} maxLength={80} onChange={(event) => setAuthor(event.target.value)} placeholder="Ör. Elif K." /></Field>
                    <Field label="Puan"><UnifiedSelect value={rating} onValueChange={setRating} ariaLabel="Puan" options={["5", "4", "3", "2", "1"].map((value) => ({ value, label: `${value} yıldız` }))} icon={<Star size={15} />} /></Field>
                    <Field label="Platform"><UnifiedSelect value={platform} onValueChange={setPlatform} ariaLabel="Platform" options={data.platforms.map((value) => ({ value, label: value === "Google" ? "Google İşletme Profili" : value }))} /></Field>
                    <Field label="Şube" htmlFor="demo-branch"><Input id="demo-branch" value={branch} maxLength={80} onChange={(event) => setBranch(event.target.value)} /></Field>
                    <Field label="Yorum" htmlFor="demo-text" wide><Textarea id="demo-text" rows={4} maxLength={4000} value={text} onChange={(event) => setText(event.target.value)} placeholder="Müşterinin yazdığı yorum metni" /></Field>
                  </div>
                  <div className={styles.actionsRow}><Button onClick={() => guarded({ title: "Test yorumu gerçek müşteriye gönderilsin mi?", effect: "Yorum müşterinin yorum kuyruğuna girer; analiz ve yanıt müşteri panelinde üretilir ve AI hakkından düşer.", confirmLabel: "Test yorumunu gönder" }, sendReview)} disabled={busy || !target || !author.trim()}><FlaskConical size={16} aria-hidden="true" />Test yorumunu gönder</Button></div>
                </Panel>
                <Panel title="AI ile örnek yorum üret" description="Gerçekçi yorum metinleri üretilir (effort none) ve işletmenin kuyruğuna gönderilir (test olarak işaretlenir).">
                  <div className={styles.formGrid}>
                    <Field label="Adet"><UnifiedSelect value={count} onValueChange={setCount} ariaLabel="Yorum sayısı" options={["1", "3", "5", "8", "12"].map((value) => ({ value, label: `${value} yorum` }))} /></Field>
                    <Field label="Şubeler" htmlFor="demo-branches" hint="Virgülle ayırın"><Input id="demo-branches" value={branchList} onChange={(event) => setBranchList(event.target.value)} /></Field>
                    <Field label="Ağırlık (isteğe bağlı)" htmlFor="demo-tone" wide hint="Ör. çoğunlukla servis hızı şikâyeti"><Input id="demo-tone" value={tone} maxLength={120} onChange={(event) => setTone(event.target.value)} /></Field>
                  </div>
                  <div className={styles.actionsRow}><Button onClick={() => guarded({ title: "Örnek yorumlar gerçek müşteriye gönderilsin mi?", effect: `${count} test yorumu müşterinin kuyruğuna girer; yanıtlar müşteri panelinde üretilir ve AI hakkından düşer.`, confirmLabel: "Üret ve gönder" }, generate)} disabled={busy || !target}>Üret ve işle</Button></div>
                </Panel>
              </Grid>
            ) : <p className={styles.muted}>Test işlemleri için Admin veya Owner rolü gerekir.</p>}
            {writable ? (
              <Panel title="Pro demo hesabı" description="Yeni bir Pro işletme açılır ve ~36 yorum gönderilir; analiz ve yanıtlar işletmenin kuyruğunda sırayla üretilir; içgörüler kuyruk bitince üretilir.">
                <div className={styles.formGrid}>
                  <Field label="İşletme adı" htmlFor="demo-name"><Input id="demo-name" value={demoName} maxLength={120} onChange={(event) => setDemoName(event.target.value)} placeholder="Ör. Lavanta Bistro" /></Field>
                  <Field label="Sektör" htmlFor="demo-sector"><Input id="demo-sector" value={demoSector} maxLength={60} onChange={(event) => setDemoSector(event.target.value)} /></Field>
                  <Field label="Şehir" htmlFor="demo-city"><Input id="demo-city" value={demoCity} maxLength={60} onChange={(event) => setDemoCity(event.target.value)} /></Field>
                  <Field label="Şubeler" htmlFor="demo-account-branches" hint="Virgülle ayırın"><Input id="demo-account-branches" value={demoBranches} onChange={(event) => setDemoBranches(event.target.value)} /></Field>
                </div>
                <div className={styles.actionsRow}>
                  <Button onClick={() => void createDemo()} disabled={busy || demoName.trim().length < 2}>Demo hesabını oluştur</Button>
                  {progress ? <span className={styles.muted} role="status">{progress}</span> : null}
                </div>
              </Panel>
            ) : null}
            <Panel title="İşletmeler" description={`${demoOrgs.length} demo işletme üstte · ${customerOrgs.length} gerçek müşteri altta`}>
              <DataTable label="Demo hedef işletmeleri" onRowClick={(id) => { setOrgId(id); setLink(""); }} activeRow={target}
                columns={[{ key: "name", label: "İşletme", width: "minmax(180px, 1.5fr)" }, { key: "kind", label: "Tür", width: "130px" }, { key: "plan", label: "Paket", width: "110px", hideOnMobile: true }, { key: "reviews", label: "Yorum", width: "90px", align: "end" }, { key: "tests", label: "Test", width: "80px", align: "end" }]}
                rows={[...demoOrgs, ...customerOrgs].map((org) => ({ id: org.id, cells: { name: <CellTitle title={org.name} meta={`${org.sector} · ${org.city}`} />, kind: isDemo(org) ? <Chip tone="info">Demo</Chip> : <Chip tone="neutral">Gerçek müşteri</Chip>, plan: PLAN_LABELS[org.plan] ?? org.plan, reviews: <span className={styles.numeric}>{num(org.reviews)}</span>, tests: <span className={styles.numeric}>{num(org.tests)}</span> } }))} />
            </Panel>
          </div>
        ) : null}
      </LoadState>
      <AdminConfirm open={Boolean(pending)} onClose={() => setPending(null)} title={pending?.title ?? ""} description={selected ? `${selected.name} gerçek bir müşteridir. ${pending?.effect ?? ""}` : pending?.effect}
        confirmLabel={pending?.confirmLabel ?? "Onayla"} tone={pending?.destructive ? "destructive" : "default"} typeToConfirm={selected?.name ?? ""} busy={busy}
        onConfirm={() => { const action = pending; setPending(null); if (action) void action.execute(); }} />
    </div>
  );
}
