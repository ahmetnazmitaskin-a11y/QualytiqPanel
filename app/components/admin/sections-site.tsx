"use client";

import Link from "next/link";
import { ExternalLink, Globe, Target } from "lucide-react";
import { useMemo, useState, type CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Textarea } from "@/components/ui/textarea";
import { SITE_PAGE_GROUP_LABELS, type SitePageGroup } from "@/lib/site/pages";
import type { SiteBannerTone, SiteSettingKey, SiteSettings } from "@/lib/site/settings";
import { SiteBannerPreview } from "../site/site-banner";
import { SiteConsent, SiteSessions } from "./sections-site-insights";
import { CellTitle, Chip, DataTable, Grid, Meter, Panel, SettingRow, StatStrip, Switch, type ChipTone } from "../workspace-kit";
import { HoverSparkline, AdminTabs, BarLive, BarTip, Field, EmptyNote, LoadState, dayLabel, useBarHover, useUnsavedWarning, Spotlight, SpotlightRow, adminFetch, microsUsd, num, percent, relative, useAdmin, useAdminAction, useAdminQuery } from "./admin-kit";
import styles from "./admin.module.css";

/*
 * /admin › Site yönetimi: tanıtım sitesinin trafiği (çerezsiz sayım), sayfaları, yardım merkezi geri bildirimi ve sitenin
 * davranışını değiştiren ayarlar (duyuru, Qubi, iletişim formu, sayım; kayıt ve canlı deneme Sistem › Ayarlar'da). Sunucu: lib/admin/server/site.ts.
 */

export type SiteSectionKey = "site" | "site-pages" | "site-help" | "site-consent" | "site-sessions" | "site-settings";

export default function SiteSection({ section }: { section: SiteSectionKey }) {
  if (section === "site-pages") return <SitePages />;
  if (section === "site-help") return <SiteHelp />;
  if (section === "site-consent") return <SiteConsent />;
  if (section === "site-sessions") return <SiteSessions />;
  if (section === "site-settings") return <SiteSettingsPanel />;
  return <SiteOverview />;
}

type Range = "7" | "30" | "90";
const RANGE_OPTIONS: { value: Range; label: string }[] = [{ value: "7", label: "7 gün" }, { value: "30", label: "30 gün" }, { value: "90", label: "90 gün" }];

const LOCALE_LABELS: Record<string, string> = { tr: "Türkçe", en: "İngilizce", de: "Almanca", fr: "Fransızca", es: "İspanyolca", it: "İtalyanca", nl: "Felemenkçe", ja: "Japonca", ko: "Korece", ar: "Arapça", pt: "Portekizce", ru: "Rusça" };
const DEVICE_LABELS: Record<string, string> = { desktop: "Masaüstü", mobile: "Mobil", tablet: "Tablet" };
const sourceLabel = (source: string) => (!source ? "Doğrudan veya bilinmiyor" : source.startsWith("utm:") ? `Kampanya: ${source.slice(4)}` : source);

/** Önceki döneme göre değişim rozeti (önceki dönem boşsa rozet yok). */
function delta(current: number, previous: number) {
  if (!previous) return undefined;
  const change = (current - previous) / previous;
  return { label: `${change >= 0 ? "+" : "−"}%${Math.abs(change * 100).toLocaleString("tr-TR", { maximumFractionDigits: 0 })}`, good: change >= 0 };
}

function RangeControl({ value, onChange }: { value: Range; onChange: (value: Range) => void }) {
  return <SegmentedControl ariaLabel="Dönem" value={value} onValueChange={onChange} options={RANGE_OPTIONS} />;
}

function OpenSite({ path = "/", label = "Siteyi aç" }: { path?: string; label?: string }) {
  return <Button asChild variant="outline" size="sm"><a href={path} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden="true" />{label}</a></Button>;
}

/* ---------------------------------------------------------------------- Özet */

type Overview = {
  days: number;
  totals: { views: number; visitors: number; prevViews: number; prevVisitors: number };
  live: { visitors: number; views: number };
  series: { day: string; views: number; visitors: number }[];
  pages: { path: string; title: string; views: number; visitors: number }[];
  sources: { source: string; views: number }[];
  locales: { locale: string; views: number }[];
  devices: { device: string; views: number }[];
  conversions: { signupVisitors: number; signups: number; leads: number; openLeads: number };
  help: { yes: number; no: number; qubiQuestions: number; qubiCostMicros: number };
  status: { banner: string | null; qubi: boolean; contact: boolean; signup: boolean; demo: boolean; analytics: boolean; replay: boolean };
};

type Audience = "sources" | "locales" | "devices";
const AUDIENCE_OPTIONS: { value: Audience; label: string }[] = [{ value: "sources", label: "Kaynak" }, { value: "locales", label: "Dil" }, { value: "devices", label: "Cihaz" }];

function SiteOverview() {
  const [range, setRange] = useState<Range>("30");
  const [audience, setAudience] = useState<Audience>("sources");
  const { data, loading, error, reload } = useAdminQuery<Overview>(`site/overview?days=${range}`);
  const t = data?.totals;
  const votes = data ? data.help.yes + data.help.no : 0;
  const peak = data?.series.reduce((best, row) => (row.views > best.views ? row : best), data.series[0]);
  const audienceRows = !data ? [] : audience === "sources"
    ? data.sources.map((row) => ({ key: row.source || "direct", label: sourceLabel(row.source), value: row.views }))
    : audience === "locales"
      ? data.locales.map((row) => ({ key: row.locale, label: LOCALE_LABELS[row.locale] ?? row.locale.toUpperCase(), value: row.views }))
      : data.devices.map((row) => ({ key: row.device, label: DEVICE_LABELS[row.device] ?? row.device, value: row.views }));
  return (
    <div className={styles.page}>
      <PageHeader title="Site özeti" description="Trafik, dönüşüm ve destek. Sayım çerezsizdir; kişisel veri tutulmaz." actions={<RangeControl value={range} onChange={setRange} />} />
      <LoadState loading={loading} error={error} onRetry={reload} empty={!data}>
        {data && t ? (
          <div className={styles.page}>
            <SiteStatus status={data.status} />
            <SpotlightRow columns={2}>
              <Spotlight index={0} tone="ocean" eyebrow={`Ziyaret · son ${data.days} gün`} watermark={<Globe />}
                metric={{ value: t.visitors, caption: `ziyaretçi${delta(t.visitors, t.prevVisitors) ? ` · önceki döneme göre ${delta(t.visitors, t.prevVisitors)!.label}` : ""} · ${num(t.views)} görüntüleme` }}>
                {data.series.some((row) => row.views) ? <HoverSparkline points={data.series.map((row) => row.views)} labels={data.series.map((row) => shortDay(row.day))} format={(value) => `${num(value)} görüntüleme`} label="Günlük sayfa görüntüleme eğrisi" className={styles.spotlightSpark} /> : null}
                <p>{data.live.visitors ? `Şu an sitede ${num(data.live.visitors)} ziyaretçi (son 30 dakika).` : "Son 30 dakikada ziyaret yok."} Sayım çerezsizdir.</p>
              </Spotlight>
              <Spotlight index={1} tone="midnight" eyebrow="Dönüşüm ve destek" watermark={<Target />}
                metric={{ value: data.conversions.signups, caption: data.conversions.signupVisitors ? `yeni işletme · kayıt sayfasına gelenlerin ${percent(data.conversions.signups / data.conversions.signupVisitors)}'i` : "yeni işletme · kayıt sayfası ziyareti yok" }}
                items={[
                  { key: "leads", label: "Yanıt bekleyen site talebi", value: `${num(data.conversions.openLeads)} / ${num(data.conversions.leads)}`, href: "/admin/leads", alert: data.conversions.openLeads > 0 },
                  { key: "help", label: "Rehberleri faydalı bulma", value: votes ? `${percent(data.help.yes / votes, 0)} · ${num(votes)} oy` : "Henüz oy yok", href: "/admin/site-help" },
                  { key: "qubi", label: "Qubi’ye sorulan soru", value: `${num(data.help.qubiQuestions)} · ${microsUsd(data.help.qubiCostMicros)}` },
                ]} />
            </SpotlightRow>
            <Grid columns="2">
              <Panel title="Günlük trafik" description={peak?.views ? `En yoğun gün ${shortDay(peak.day)} · ${num(peak.views)} görüntüleme` : `Son ${data.days} gün · henüz görüntüleme yok`}>
                <MiniTraffic series={data.series} />
              </Panel>
              <Panel title="En çok görüntülenen sayfalar" description="Seçili dönem" action={<Link className={styles.linkButton} href="/admin/site-pages">Tüm sayfalar</Link>}>
                {data.pages.length ? (
                  <ul className={styles.mixList}>
                    {data.pages.map((page) => <li key={page.path}><span>{page.title}</span><Meter value={(page.views / Math.max(1, data.pages[0].views)) * 100} tone="violet" label={`${page.title} görüntüleme payı`} /><b>{num(page.views)}</b></li>)}
                  </ul>
                ) : <EmptyNote>Bu dönemde ziyaret yok. Sayım açık ve site yayındaysa ilk ziyaretle burası dolar.</EmptyNote>}
              </Panel>
            </Grid>

            <Panel title="Ziyaretçi dağılımı" description={audience === "sources" ? "Yönlendiren site veya utm_source" : audience === "locales" ? "Ziyaretçinin seçtiği site dili" : "Tarayıcı türünden"} action={<SegmentedControl ariaLabel="Dağılım türü" value={audience} onValueChange={setAudience} options={AUDIENCE_OPTIONS} />}>
                <Shares rows={audienceRows} empty="Bu dönemde veri yok." />
              </Panel>
          </div>
        ) : null}
      </LoadState>
    </div>
  );
}

const shortDay = dayLabel;

/** Sitenin şu anki davranışı tek satırda: açık olanlar yeşil, kapalılar gri; sayım kapalıysa uyarı. Düzenleme Site ayarları'nda. */
function SiteStatus({ status }: { status: Overview["status"] }) {
  const items: { key: string; label: string; tone: ChipTone }[] = [
    { key: "analytics", label: status.analytics ? "Ziyaret sayımı açık" : "Ziyaret sayımı kapalı: yeni veri gelmez", tone: status.analytics ? "success" : "warning" },
    { key: "replay", label: status.replay ? "Oturum kaydı açık (onaylı ziyaretçiler)" : "Oturum kaydı kapalı", tone: status.replay ? "success" : "neutral" },
    { key: "banner", label: status.banner ? `Duyuru yayında: “${status.banner.length > 48 ? `${status.banner.slice(0, 47)}…` : status.banner}”` : "Duyuru yok", tone: status.banner ? "brand" : "neutral" },
    { key: "qubi", label: status.qubi ? "Qubi açık" : "Qubi kapalı", tone: status.qubi ? "success" : "neutral" },
    { key: "contact", label: status.contact ? "İletişim formu açık" : "İletişim formu kapalı", tone: status.contact ? "success" : "neutral" },
    { key: "signup", label: status.signup ? "Kayıt açık" : "Kayıt kapalı", tone: status.signup ? "success" : "warning" },
    { key: "demo", label: status.demo ? "Canlı deneme açık" : "Canlı deneme kapalı", tone: status.demo ? "success" : "neutral" },
  ];
  return (
    <ul className={styles.statusList} aria-label="Site durumu">
      {items.map((item) => <li key={item.key}><Chip tone={item.tone} dot>{item.label}</Chip></li>)}
      <li><Link className={styles.linkButton} href="/admin/site-settings">Düzenle</Link></li>
    </ul>
  );
}

function Shares({ rows, empty }: { rows: { key: string; label: string; value: number }[]; empty: string }) {
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  if (!rows.length) return <p className={styles.muted}>{empty}</p>;
  return (
    <ul className={styles.mixList}>
      {rows.map((row) => <li key={row.key}><span>{row.label}</span><Meter value={(row.value / Math.max(1, total)) * 100} tone="violet" label={`${row.label} payı`} /><b>{percent(row.value / Math.max(1, total), 0)}</b></li>)}
    </ul>
  );
}

function MiniTraffic({ series }: { series: Overview["series"] }) {
  const max = Math.max(1, ...series.map((row) => row.views));
  const label = shortDay;
  const hover = useBarHover(series.length);
  return (
    <div className={styles.miniBarsWrap}>
      <div className={styles.miniBars} style={{ height: 160 }} role="group" aria-roledescription="grafik" aria-label={`Günlük sayfa görüntüleme, toplam ${num(series.reduce((sum, row) => sum + row.views, 0))} · değerler için ok tuşlarını kullanın`} {...hover.container}>
        {series.map((row, index) => (
          <span key={row.day} className={styles.miniBarSlot} style={{ "--bar-i": Math.min(index, 30) } as CSSProperties} {...hover.slot(index)}>
            <span className={styles.miniBarHalf}><i style={{ height: `${(row.views / max) * 100}%` }} /></span>
            {hover.active === index ? <BarTip index={index} count={series.length} label={label(row.day)} value={`${num(row.views)} görüntüleme`} extra={<small>{num(row.visitors)} ziyaretçi</small>} /> : null}
          </span>
        ))}
        <BarLive text={hover.active !== null ? `${label(series[hover.active].day)}: ${num(series[hover.active].views)} görüntüleme, ${num(series[hover.active].visitors)} ziyaretçi` : ""} />
      </div>
      <div className={styles.barsLegend}>{series.map((row, index) => <span key={row.day}>{index === 0 || index === series.length - 1 ? label(row.day) : ""}</span>)}</div>
    </div>
  );
}

/* ------------------------------------------------------------------- Sayfalar */

type PageRow = { path: string; title: string; group: SitePageGroup; indexed: boolean; views: number; visitors: number; lastViewAt: string | null };

function SitePages() {
  const [range, setRange] = useState<Range>("30");
  const [group, setGroup] = useState<SitePageGroup | "all">("all");
  const [query, setQuery] = useState("");
  const { data, loading, error, reload } = useAdminQuery<{ days: number; items: PageRow[] }>(`site/pages?days=${range}`);
  const counts = useMemo(() => {
    const result: Record<string, number> = {};
    for (const item of data?.items ?? []) result[item.group] = (result[item.group] ?? 0) + 1;
    return result;
  }, [data]);
  const rows = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("tr-TR");
    return (data?.items ?? [])
      .filter((item) => (group === "all" || item.group === group) && (!q || item.title.toLocaleLowerCase("tr-TR").includes(q) || item.path.includes(q)))
      .sort((a, b) => b.views - a.views || a.path.localeCompare(b.path));
  }, [data, group, query]);
  const unseen = rows.filter((row) => !row.views).length;
  return (
    <div className={styles.page}>
      <PageHeader title="Sayfalar" description="Sitedeki tüm herkese açık sayfalar (site haritasıyla aynı liste) ve ziyaretleri." actions={<RangeControl value={range} onChange={setRange} />} />
      <SearchField value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Sayfa adı veya adres" label="Sayfalarda ara" />
      <AdminTabs label="Sayfa grubu" value={group} onChange={setGroup} tabs={[
        { value: "all", label: "Tümü", count: data?.items.length },
        ...(Object.keys(SITE_PAGE_GROUP_LABELS) as SitePageGroup[]).map((key) => ({ value: key, label: SITE_PAGE_GROUP_LABELS[key], count: counts[key] })),
      ]} />
      <LoadState loading={loading} error={error} onRetry={reload} empty={!data}>
        {data ? (
          <Panel title={`${rows.length} sayfa`} description={unseen ? `${unseen} sayfa bu dönemde hiç görüntülenmedi` : "Hepsi bu dönemde en az bir kez görüntülendi"}>
            {rows.length ? (
              <DataTable label="Site sayfaları" columns={[
                { key: "page", label: "Sayfa", width: "minmax(240px, 2fr)" },
                { key: "group", label: "Grup", width: "minmax(130px, 1fr)", hideOnMobile: true },
                { key: "views", label: "Görüntüleme", width: "120px", align: "end" },
                { key: "visitors", label: "Ziyaretçi", width: "110px", align: "end", hideOnMobile: true },
                { key: "last", label: "Son ziyaret", width: "130px", align: "end", hideOnMobile: true },
                { key: "open", label: <span className="sr-only">Aç</span>, width: "56px", align: "end" },
              ]} rows={rows.map((row) => ({ id: row.path, cells: {
                page: <CellTitle title={row.title} meta={<span className="mono">{row.path}</span>} />,
                group: <span className={styles.muted}>{SITE_PAGE_GROUP_LABELS[row.group]}{row.indexed ? "" : " · dizin dışı"}</span>,
                views: <b className={row.views ? styles.strong : styles.muted}>{num(row.views)}</b>,
                visitors: <span className={styles.muted}>{num(row.visitors)}</span>,
                last: <span className={styles.muted}>{row.lastViewAt ? relative(row.lastViewAt) : "—"}</span>,
                open: <a className={styles.linkButton} href={row.path} target="_blank" rel="noopener noreferrer" aria-label={`${row.title} sayfasını yeni sekmede aç`}><ExternalLink size={16} aria-hidden="true" /></a>,
              } }))} />
            ) : <EmptyNote>Aramaya uyan sayfa yok.</EmptyNote>}
          </Panel>
        ) : null}
      </LoadState>
    </div>
  );
}

/* ------------------------------------------------------------- Yardım merkezi */

type HelpRow = { slug: string; title: string; topic: string; views: number; yes: number; no: number; lastVoteAt: string | null };

function SiteHelp() {
  const { data, loading, error, reload } = useAdminQuery<{ items: HelpRow[]; totals: { yes: number; no: number; views: number; articles: number; withoutVotes: number } }>("site/help");
  const t = data?.totals;
  const votes = t ? t.yes + t.no : 0;
  return (
    <div className={styles.page}>
      <PageHeader title="Yardım merkezi" description="Son 90 gün. En çok “hayır” alan rehber üstte; önce onları iyileştirin." actions={<OpenSite path="/help" label="Yardım merkezini aç" />} />
      <LoadState loading={loading} error={error} onRetry={reload} empty={!data}>
        {data && t ? (
          <div className={styles.page}>
            <StatStrip label="Yardım merkezi" items={[
              { label: "Rehber", value: t.articles, tone: "slate", detail: `${num(t.views)} görüntüleme · 90 gün` },
              { label: "Faydalı bulma oranı", value: votes ? Math.round((t.yes / votes) * 100) : 0, prefix: votes ? "%" : "", tone: votes && t.yes / votes < 0.7 ? "amber" : "slate", detail: votes ? `${num(votes)} oy` : "Henüz oy yok" },
              { label: "“Hayır” oyu", value: t.no, tone: t.no ? "amber" : "slate", detail: `${num(t.withoutVotes)} rehber henüz oy almadı` },
            ]} />
            <Panel title="Rehber geri bildirimi" description="Oylar ağ başına günde birdir; aynı gün fikir değişirse oy güncellenir.">
              <DataTable label="Rehber geri bildirimi" empty="Henüz rehber yazısı yok." columns={[
                { key: "article", label: "Rehber", width: "minmax(260px, 2fr)" },
                { key: "views", label: "Görüntüleme", width: "120px", align: "end", hideOnMobile: true },
                { key: "yes", label: "Evet", width: "80px", align: "end" },
                { key: "no", label: "Hayır", width: "80px", align: "end" },
                { key: "rate", label: "Oran", width: "minmax(120px, 1fr)", hideOnMobile: true },
                { key: "open", label: <span className="sr-only">Aç</span>, width: "56px", align: "end" },
              ]} rows={data.items.map((row) => {
                const total = row.yes + row.no;
                return { id: row.slug, cells: {
                  article: <CellTitle title={row.title} meta={`${row.topic}${row.lastVoteAt ? ` · son oy ${relative(row.lastVoteAt)}` : ""}`} />,
                  views: <span className={styles.muted}>{num(row.views)}</span>,
                  yes: <b className={styles.strong}>{num(row.yes)}</b>,
                  no: <b className={row.no ? styles.warn : styles.muted}>{num(row.no)}</b>,
                  rate: total ? <Meter value={(row.yes / total) * 100} tone={row.yes / total < 0.6 ? "warning" : "success"} label={`${row.title} faydalı oranı ${percent(row.yes / total, 0)}`} /> : <span className={styles.muted}>Oy yok</span>,
                  open: <a className={styles.linkButton} href={`/help/${row.slug}`} target="_blank" rel="noopener noreferrer" aria-label={`${row.title} rehberini yeni sekmede aç`}><ExternalLink size={16} aria-hidden="true" /></a>,
                } };
              })} />
            </Panel>
          </div>
        ) : null}
      </LoadState>
    </div>
  );
}

/* ---------------------------------------------------------------- Site ayarları */

type SettingsData = { values: SiteSettings; meta: Record<string, { updatedAt: string; updatedBy: string | null }> };
const TONE_OPTIONS: { value: SiteBannerTone; label: string }[] = [{ value: "info", label: "Bilgi" }, { value: "promo", label: "Kampanya" }, { value: "warning", label: "Uyarı" }];

const FEATURES: { key: SiteSettingKey; title: string; on: string; off: string }[] = [
  { key: "site_qubi_enabled", title: "Qubi yardım asistanı", on: "Sitenin alt köşesinde görünür.", off: "Sitede gösterilmez; ana sayfadaki örnek sohbet kalır." },
  { key: "site_contact_enabled", title: "İletişim formu", on: "Talepler Site talepleri'ne düşer.", off: "Form yerine destek e-postası gösterilir." },
  { key: "site_analytics_enabled", title: "Ziyaret sayımı", on: "Çerezsiz sayım bu paneli besler.", off: "Yeni ziyaret kaydedilmez; eski veriler kalır." },
  { key: "site_replay_enabled", title: "Oturum ölçümü ve kaydı", on: "İzin veren ziyaretçilerin oturumları Oturum kayıtları'na düşer.", off: "Yeni oturum kaydedilmez; çerez bandında Oturum kaydı seçeneği gizlenir." },
];

function SiteSettingsPanel() {
  const { can } = useAdmin();
  const writable = can("site.write");
  const { data, loading, error, reload } = useAdminQuery<SettingsData>("site/settings");
  return (
    <div className={styles.page}>
      <PageHeader title="Site ayarları" description="Değişiklik sitede en geç 30 saniyede görünür ve denetim kaydına yazılır." />
      <LoadState loading={loading} error={error} onRetry={reload} empty={!data}>
        {data ? <SettingsForm key={JSON.stringify(data.values)} data={data} writable={writable} onSaved={reload} /> : null}
      </LoadState>
    </div>
  );
}

function SettingsForm({ data, writable, onSaved }: { data: SettingsData; writable: boolean; onSaved: () => void }) {
  const [values, setValues] = useState<SiteSettings>(data.values);
  const { busy, run } = useAdminAction();
  const changed = (Object.keys(values) as SiteSettingKey[]).filter((key) => values[key] !== data.values[key]);
  const set = (key: SiteSettingKey, value: string) => setValues((current) => ({ ...current, [key]: value }));
  // En son değişiklik tek yerde (kaydet çubuğunda) gösterilir; satır başına tekrar edilmez.
  const last = Object.values(data.meta).filter((item) => item.updatedBy && item.updatedBy !== "system").sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  const dirty = changed.length > 0;
  useUnsavedWarning(dirty);
  const bannerOn = values.site_banner_enabled === "true";
  const problem = bannerOn && !values.site_banner_text.trim() ? "Duyuruyu açmak için metin yazın." : values.site_banner_link.trim() && !values.site_banner_link_label.trim() ? "Bağlantı için bağlantı metni yazın." : "";
  const save = async () => {
    const body = Object.fromEntries(changed.map((key) => [key, values[key]]));
    if (await run(() => adminFetch("site/settings", { method: "PATCH", body }), "Site ayarları kaydedildi.")) onSaved();
  };
  return (
    <div className={styles.page}>
      <Panel title="Duyuru" description="Sitenin altında ince kart olarak görünür; ziyaretçi kapatabilir, metin değişince yeniden çıkar.">
        <div className={styles.form}>
          <SettingRow title="Duyuruyu göster" description={bannerOn ? "Açık" : "Kapalı"} control={<Switch checked={bannerOn} onCheckedChange={(next) => set("site_banner_enabled", next ? "true" : "false")} label="Duyuruyu göster" disabled={!writable} />} />
          <Field label="Duyuru metni" htmlFor="site-banner-text" hint={`${values.site_banner_text.length}/160`}>
            <Textarea id="site-banner-text" rows={2} maxLength={160} value={values.site_banner_text} onChange={(event) => set("site_banner_text", event.target.value)} disabled={!writable} placeholder="Ör. Yeni: Trustpilot yanıtları artık tek kuyrukta." />
          </Field>
          <Grid columns="2">
            <Field label="Bağlantı (isteğe bağlı)" htmlFor="site-banner-link" hint="/fiyatlandirma gibi site içi yol veya https:// adresi">
              <Input id="site-banner-link" maxLength={300} value={values.site_banner_link} onChange={(event) => set("site_banner_link", event.target.value)} disabled={!writable} placeholder="/fiyatlandirma" />
            </Field>
            <Field label="Bağlantı metni" htmlFor="site-banner-label">
              <Input id="site-banner-label" maxLength={40} value={values.site_banner_link_label} onChange={(event) => set("site_banner_link_label", event.target.value)} disabled={!writable} placeholder="Ayrıntılar" />
            </Field>
          </Grid>
          <Field label="Ton">
            <SegmentedControl ariaLabel="Duyuru tonu" value={values.site_banner_tone as SiteBannerTone} onValueChange={(next) => set("site_banner_tone", next)} options={TONE_OPTIONS} disabled={!writable} />
          </Field>
          {values.site_banner_text.trim() ? (
            <Field label={bannerOn ? "Önizleme" : "Önizleme · duyuru kapalı, sitede görünmez"}>
              <SiteBannerPreview banner={{ text: values.site_banner_text.trim(), link: values.site_banner_link.trim(), linkLabel: values.site_banner_link_label.trim(), tone: values.site_banner_tone as SiteBannerTone }} />
            </Field>
          ) : null}
        </div>
      </Panel>

      <Panel title="Site özellikleri" description={<>Yeni kayıtlar ve canlı deneme <Link className={styles.linkButton} href="/admin/settings">Sistem › Ayarlar</Link>’dadır.</>}>
        {FEATURES.map((feature) => {
          const on = values[feature.key] !== "false";
          return <SettingRow key={feature.key} title={feature.title} description={on ? feature.on : feature.off} control={<Switch checked={on} onCheckedChange={(next) => set(feature.key, next ? "true" : "false")} label={feature.title} disabled={!writable} />} />;
        })}
      </Panel>

      {writable ? (
        <div className={styles.spread}>
          <span className={problem ? styles.danger : styles.muted}>{problem || (dirty ? `${changed.length} kaydedilmemiş değişiklik` : last ? `Son değişiklik ${relative(last.updatedAt)} · ${last.updatedBy}` : "Değişiklik yok")}</span>
          <span className={styles.actionsRow}>
            <Button variant="outline" onClick={() => setValues(data.values)} disabled={!changed.length || busy}>Vazgeç</Button>
            <Button onClick={() => void save()} disabled={busy || !changed.length || Boolean(problem)}>Kaydet</Button>
          </span>
        </div>
      ) : <p className={styles.muted}>Site ayarlarını değiştirmek için Admin veya Owner rolü gerekir.</p>}
    </div>
  );
}
