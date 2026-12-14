"use client";

import { ArrowLeft, Cookie, FastForward, MousePointerClick, Pause, Play, PlayCircle, Trash2, Video } from "lucide-react";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { CellTitle, Chip, DataTable, Grid, Meter, Panel, Switch, type ChipTone } from "../workspace-kit";
import { HoverSparkline, AdminConfirm, BarLive, BarTip, EmptyNote, LoadState, dayLabel, useBarHover, Spotlight, SpotlightRow, adminFetch, num, percent, relative, useAdmin, useAdminAction, useAdminQuery } from "./admin-kit";
import styles from "./admin.module.css";

/*
 * /admin › Site › Çerez onayları ve Oturum kayıtları. Sunucu: lib/admin/server/site.ts (site/consent, site/sessions).
 * Oynatıcı, kayıttaki sayfayı aynı kökenden bir çerçevede (?__replay=1) açar, kayıttaki pencere boyutuna ölçekler ve imleci,
 * tıklamaları ve kaydırmayı üstüne çizer. Sayfanın içeriği bugünkü hâlidir; kayıtta sayfa içeriği tutulmaz.
 */

type Range = "7" | "30" | "90";
const RANGE_OPTIONS: { value: Range; label: string }[] = [{ value: "7", label: "7 gün" }, { value: "30", label: "30 gün" }, { value: "90", label: "90 gün" }];
const LOCALE_LABELS: Record<string, string> = { tr: "Türkçe", en: "İngilizce", de: "Almanca", fr: "Fransızca", es: "İspanyolca", it: "İtalyanca", nl: "Felemenkçe", ja: "Japonca", ko: "Korece", ar: "Arapça", pt: "Portekizce", ru: "Rusça" };
const DEVICE_LABELS: Record<string, string> = { desktop: "Masaüstü", mobile: "Mobil", tablet: "Tablet" };
const shortDay = dayLabel;
const rate = (part: number, whole: number) => (whole ? part / whole : 0);

function RangeControl({ value, onChange }: { value: Range; onChange: (value: Range) => void }) {
  return <SegmentedControl ariaLabel="Dönem" value={value} onValueChange={onChange} options={RANGE_OPTIONS} />;
}

/** 0:42, 3:05, 1:02:10 */
function clock(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600), minutes = Math.floor((total % 3600) / 60), seconds = total % 60;
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}` : `${minutes}:${String(seconds).padStart(2, "0")}`;
}
const duration = (ms: number) => (ms < 60_000 ? `${Math.round(ms / 1000)} sn` : `${Math.floor(ms / 60_000)} dk ${Math.round((ms % 60_000) / 1000)} sn`);

/* ============================================================== Çerez onayları */

type Decision = "all" | "none" | "custom";
type ConsentTotals = { shown: number; decided: number; accepted: number; rejected: number; custom: number; analytics: number; replay: number };
type ConsentData = {
  days: number;
  totals: ConsentTotals;
  previous: ConsentTotals;
  series: { day: string; shown: number; all: number; none: number; custom: number }[];
  locales: { locale: string; decided: number; accepted: number; rejected: number }[];
  devices: { device: string; shown: number; decided: number; accepted: number; rejected: number }[];
  paths: { path: string; title: string; decided: number; accepted: number }[];
  recent: { decision: Decision; analytics: boolean; replay: boolean; locale: string; device: string; path: string; title: string; createdAt: string }[];
  changed: number;
  decisionSeconds: number | null;
  versions: { version: string; n: number }[];
};

const DECISION_META: Record<Decision, { label: string; tone: ChipTone }> = {
  all: { label: "Tümünü kabul", tone: "success" },
  custom: { label: "Özel seçim", tone: "brand" },
  none: { label: "Reddetti", tone: "neutral" },
};

export function SiteConsent() {
  const [range, setRange] = useState<Range>("30");
  const { data, loading, error, reload } = useAdminQuery<ConsentData>(`site/consent?days=${range}`);
  const t = data?.totals;
  const acceptRate = t ? rate(t.accepted, t.decided) : 0;
  const prevAccept = data ? rate(data.previous.accepted, data.previous.decided) : 0;
  const shift = data && data.previous.decided ? Math.round((acceptRate - prevAccept) * 100) : null;
  return (
    <div className={styles.page}>
      <PageHeader title="Çerez onayları" description="Çerez bandının gösterimleri ve ziyaretçi kararları. Tarayıcı kimliği rastgeledir; kişiyle eşleşmez." actions={<><Link href="/admin/site" className={buttonVariants({ variant: "outline", size: "sm" })}><ArrowLeft size={16} aria-hidden="true" />Site özeti</Link><RangeControl value={range} onChange={setRange} /></>} />
      <LoadState loading={loading} error={error} onRetry={reload} empty={!data}>
        {data && t ? (
          <div className={styles.page}>
            <SpotlightRow columns={2}>
              <Spotlight index={0} tone="teal" eyebrow={`Kararlar · son ${data.days} gün`} watermark={<Cookie />}
                ring={{ value: acceptRate * 100, label: "tümünü kabul etti", sub: t.decided ? `${num(t.decided)} karar${shift !== null ? ` · önceki döneme göre ${shift >= 0 ? "+" : "−"}${Math.abs(shift)} puan` : ""}` : "Henüz karar yok" }}
                items={[
                  { key: "custom", label: "Özel seçim yaptı", value: `${num(t.custom)} · ${percent(rate(t.custom, t.decided), 0)}` },
                  { key: "none", label: "Reddetti", value: `${num(t.rejected)} · ${percent(rate(t.rejected, t.decided), 0)}`, alert: rate(t.rejected, t.decided) > 0.5 },
                  { key: "changed", label: "Kararını değiştiren tarayıcı", value: num(data.changed) },
                ]} />
              <Spotlight index={1} tone="midnight" eyebrow="Bant ve izinler" watermark={<MousePointerClick />}
                metric={{ value: t.shown, caption: t.shown ? `tarayıcıda bant gösterildi · yanıt oranı ${percent(Math.min(1, rate(t.decided, t.shown)), 0)}` : "tarayıcıda bant gösterildi" }}
                items={[
                  { key: "speed", label: "Ortalama karar süresi", value: data.decisionSeconds === null ? "—" : `${data.decisionSeconds.toLocaleString("tr-TR")} sn` },
                  { key: "analytics", label: "Analiz izni", value: `${percent(rate(t.analytics, t.decided), 0)} · ${num(t.analytics)}` },
                  { key: "replay", label: "Oturum kaydı izni", value: `${percent(rate(t.replay, t.decided), 0)} · ${num(t.replay)}`, href: "/admin/site-sessions" },
                ]} />
            </SpotlightRow>

            <Grid columns="wide">
              <Panel title="Günlük kararlar" description={t.decided ? "Yeşil: tümünü kabul · menekşe: özel seçim · gri: ret" : `Son ${data.days} gün · henüz karar yok`}>
                <DecisionBars series={data.series} />
              </Panel>
              <Panel title="Karar dağılımı" description="Seçili dönem">
                {t.decided ? (
                  <ul className={styles.mixList}>
                    {(["all", "custom", "none"] as const).map((key) => {
                      const value = key === "all" ? t.accepted : key === "custom" ? t.custom : t.rejected;
                      return <li key={key}><span>{DECISION_META[key].label}</span><Meter value={rate(value, t.decided) * 100} tone={key === "all" ? "success" : key === "custom" ? "violet" : "warning"} label={`${DECISION_META[key].label} payı`} /><b>{percent(rate(value, t.decided), 0)}</b></li>;
                    })}
                  </ul>
                ) : <EmptyNote>Bant gösterildiğinde ve ilk karar verildiğinde dolar.</EmptyNote>}
              </Panel>
            </Grid>

            {/* Uzun son kararlar listesinin yanında kısa üç kart üst üste: sütunlar aynı boya yakın biter. */}
            <Grid columns="aside">
              <Panel title="Son kararlar" description="En yeni 25 karar">
                <DataTable label="Son çerez kararları" empty="Henüz karar yok."
                  columns={[{ key: "decision", label: "Karar" }, { key: "choice", label: "İzinler", hideOnMobile: true }, { key: "page", label: "Sayfa" }, { key: "when", label: "Zaman", align: "end" }]}
                  rows={data.recent.map((row, index) => ({ id: `${row.createdAt}-${index}`, cells: {
                    decision: <Chip tone={DECISION_META[row.decision]?.tone ?? "neutral"} dot>{DECISION_META[row.decision]?.label ?? row.decision}</Chip>,
                    choice: [row.analytics ? "Analiz" : null, row.replay ? "Oturum kaydı" : null].filter(Boolean).join(" · ") || "Yalnız zorunlu",
                    page: <CellTitle title={row.title} meta={`${DEVICE_LABELS[row.device] ?? row.device} · ${LOCALE_LABELS[row.locale] ?? row.locale}`} />,
                    when: relative(row.createdAt),
                  } }))} />
              </Panel>
              <div className={styles.stackCol}>
                <Panel title="Kararın verildiği sayfa" description={data.versions.length > 1 ? `Bant sürümleri: ${data.versions.map((row) => `${row.version} (${num(row.n)})`).join(", ")}` : "Seçili dönem"}>
                  {data.paths.length ? (
                    <ul className={styles.mixList}>
                      {data.paths.map((row) => <li key={row.path}><span>{row.title}</span><Meter value={rate(row.decided, data.paths[0].decided) * 100} tone="teal" label={`${row.title} karar payı`} /><b>{num(row.decided)}</b></li>)}
                    </ul>
                  ) : <EmptyNote>Bu dönemde karar yok.</EmptyNote>}
                </Panel>
                <Panel title="Cihaza göre" description="Gösterim, karar ve kabul oranı">
                  <DataTable label="Cihaza göre çerez kararları" empty="Bu dönemde veri yok."
                    columns={[{ key: "device", label: "Cihaz" }, { key: "shown", label: "Gösterim", align: "end" }, { key: "decided", label: "Karar", align: "end" }, { key: "rate", label: "Kabul", align: "end" }]}
                    rows={data.devices.map((row) => ({ id: row.device, cells: { device: DEVICE_LABELS[row.device] ?? row.device, shown: num(row.shown), decided: num(row.decided), rate: row.decided ? percent(rate(row.accepted, row.decided), 0) : "—" } }))} />
                </Panel>
                <Panel title="Dile göre" description="Kararlar ve kabul oranı">
                  <DataTable label="Dile göre çerez kararları" empty="Bu dönemde karar yok."
                    columns={[{ key: "locale", label: "Site dili" }, { key: "decided", label: "Karar", align: "end" }, { key: "rate", label: "Kabul", align: "end" }, { key: "reject", label: "Ret", align: "end" }]}
                    rows={data.locales.map((row) => ({ id: row.locale, cells: { locale: LOCALE_LABELS[row.locale] ?? row.locale.toUpperCase(), decided: num(row.decided), rate: percent(rate(row.accepted, row.decided), 0), reject: percent(rate(row.rejected, row.decided), 0) } }))} />
                </Panel>
              </div>
            </Grid>
          </div>
        ) : null}
      </LoadState>
    </div>
  );
}

/** Günlük kararlar: her gün tek sütun, kabul / özel / ret üst üste. */
function DecisionBars({ series }: { series: ConsentData["series"] }) {
  const max = Math.max(1, ...series.map((row) => row.all + row.custom + row.none));
  const hover = useBarHover(series.length);
  const describe = (row: ConsentData["series"][number]) => `${num(row.all)} kabul · ${num(row.custom)} özel · ${num(row.none)} ret · ${num(row.shown)} gösterim`;
  return (
    <div className={styles.miniBarsWrap}>
      <div className={styles.stackBars} style={{ height: 160 }} role="group" aria-roledescription="grafik" aria-label={`Günlük çerez kararları, toplam ${num(series.reduce((sum, row) => sum + row.all + row.custom + row.none, 0))} · değerler için ok tuşlarını kullanın`} {...hover.container}>
        {series.map((row, index) => {
          const total = row.all + row.custom + row.none;
          return (
            <span key={row.day} className={styles.stackSlot} style={{ "--bar-i": Math.min(index, 30) } as CSSProperties} {...hover.slot(index)}>
              <span className={styles.stackBar} style={{ height: `${(total / max) * 100}%` }}>
                {total ? <><i data-kind="none" style={{ flexGrow: row.none }} /><i data-kind="custom" style={{ flexGrow: row.custom }} /><i data-kind="all" style={{ flexGrow: row.all }} /></> : null}
              </span>
              {hover.active === index ? <BarTip index={index} count={series.length} label={shortDay(row.day)} value={`${num(total)} karar`} extra={<small>{describe(row)}</small>} /> : null}
            </span>
          );
        })}
        <BarLive text={hover.active !== null ? `${shortDay(series[hover.active].day)}: ${describe(series[hover.active])}` : ""} />
      </div>
      <div className={styles.barsLegend}>{series.map((row, index) => <span key={row.day}>{index === 0 || index === series.length - 1 ? shortDay(row.day) : ""}</span>)}</div>
    </div>
  );
}

/* ============================================================= Oturum kayıtları */

type SessionFilter = "all" | "replay" | "rage" | "bounce";
const FILTER_OPTIONS: { value: SessionFilter; label: string }[] = [{ value: "all", label: "Tümü" }, { value: "replay", label: "Ekran kaydı" }, { value: "rage", label: "Öfke tıklaması" }, { value: "bounce", label: "Hemen çıkma" }];

type SessionItem = {
  id: string; startedAt: string; lastAt: string; durationMs: number; pages: number; clicks: number; rageClicks: number; maxScroll: number; replay: boolean;
  device: string; locale: string; viewport: { w: number; h: number }; entryPath: string; entryTitle: string; exitPath: string; exitTitle: string; source: string;
};
type SessionsData = {
  days: number; filter: SessionFilter;
  stats: { sessions: number; avgDurationMs: number; avgPages: number; avgScroll: number; avgClicks: number; rage: number; bounce: number; replay: number; bytes: number };
  series: { day: string; sessions: number; replay: number }[];
  entries: { path: string; title: string; n: number; bounce: number }[];
  exits: { path: string; title: string; n: number }[];
  devices: { device: string; n: number }[];
  items: SessionItem[];
};

export function SiteSessions() {
  const [selected, setSelected] = useState<string | null>(null);
  // Adres çubuğundaki ?oturum=… bağlantısı doğrudan oynatıcıyı açar (paylaşılabilir bağlantı).
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("oturum");
    if (id) { const frame = window.requestAnimationFrame(() => setSelected(id)); return () => window.cancelAnimationFrame(frame); }
  }, []);
  const open = useCallback((id: string | null) => {
    setSelected(id);
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("oturum", id); else url.searchParams.delete("oturum");
    window.history.replaceState(window.history.state, "", url);
    window.scrollTo({ top: 0 });
  }, []);
  return selected ? <SessionPlayer id={selected} onBack={() => open(null)} /> : <SessionList onOpen={open} />;
}

function SessionList({ onOpen }: { onOpen: (id: string) => void }) {
  const [range, setRange] = useState<Range>("7");
  const [filter, setFilter] = useState<SessionFilter>("all");
  const { data, loading, error, reload } = useAdminQuery<SessionsData>(`site/sessions?days=${range}&filter=${filter}`);
  const s = data?.stats;
  return (
    <div className={styles.page}>
      <PageHeader title="Oturum kayıtları" description="Onay veren ziyaretçilerin site oturumları. Yazılan metin ve form değerleri kaydedilmez; kayıtlar 30 gün saklanır." actions={<RangeControl value={range} onChange={setRange} />} />
      <LoadState loading={loading} error={error} onRetry={reload} empty={!data}>
        {data && s ? (
          <div className={styles.page}>
            <SpotlightRow columns={2}>
              <Spotlight index={0} tone="violet" eyebrow={`Oturumlar · son ${data.days} gün`} watermark={<Video />}
                metric={{ value: s.sessions, caption: s.sessions ? `oturum · ortalama ${duration(s.avgDurationMs)} · ${s.avgPages.toLocaleString("tr-TR")} sayfa · ${num(s.replay)} ekran kaydı` : "oturum · onay veren ziyaretçi bekleniyor" }}>
                {data.series.some((row) => row.sessions) ? <HoverSparkline points={data.series.map((row) => row.sessions)} labels={data.series.map((row) => shortDay(row.day))} format={(value) => `${num(value)} oturum`} label="Günlük oturum eğrisi" className={styles.spotlightSpark} /> : null}
              </Spotlight>
              <Spotlight index={1} tone="rose" eyebrow="Sürtünme" watermark={<MousePointerClick />}
                ring={{ value: rate(s.bounce, s.sessions) * 100, label: "hemen çıktı", sub: "tek sayfada 10 saniyeden kısa" }}
                items={[
                  { key: "rage", label: "Öfke tıklamalı oturum", value: `${num(s.rage)} · ${percent(rate(s.rage, s.sessions), 0)}`, alert: s.rage > 0 },
                  { key: "scroll", label: "Ortalama kaydırma derinliği", value: `%${s.avgScroll}` },
                  { key: "clicks", label: "Oturum başına tıklama", value: s.avgClicks.toLocaleString("tr-TR") },
                ]} />
            </SpotlightRow>

            <Grid columns="2">
              <Panel title="Giriş sayfaları" description="Oturumun başladığı sayfa ve hemen çıkma oranı">
                {data.entries.length ? (
                  <ul className={styles.mixList}>
                    {data.entries.map((row) => <li key={row.path}><span>{row.title}</span><Meter value={rate(row.n, data.entries[0].n) * 100} tone="violet" label={`${row.title} oturum payı`} /><b title={`Hemen çıkma ${percent(rate(row.bounce, row.n), 0)}`}>{num(row.n)} · %{Math.round(rate(row.bounce, row.n) * 100)}</b></li>)}
                  </ul>
                ) : <EmptyNote>Bu dönemde oturum yok.</EmptyNote>}
              </Panel>
              <Panel title="Çıkış sayfaları" description="Ziyaretçinin ayrıldığı son sayfa">
                {data.exits.length ? (
                  <ul className={styles.mixList}>
                    {data.exits.map((row) => <li key={row.path}><span>{row.title}</span><Meter value={rate(row.n, data.exits[0].n) * 100} tone="rose" label={`${row.title} çıkış payı`} /><b>{num(row.n)}</b></li>)}
                  </ul>
                ) : <EmptyNote>Bu dönemde oturum yok.</EmptyNote>}
              </Panel>
            </Grid>

            <Panel title="Oturumlar" description="En yeni 100 oturum · ekran kaydı olanı açıp izleyin" action={<SegmentedControl ariaLabel="Oturum süzgeci" value={filter} onValueChange={setFilter} options={FILTER_OPTIONS} />}>
              <DataTable label="Oturum kayıtları" onRowClick={(id) => { const item = data.items.find((row) => row.id === id); if (item?.replay) onOpen(id); }}
                empty={filter === "all" ? "Henüz oturum yok. Çerez bandında Analiz ya da Oturum kaydı izni veren ilk ziyaretçiyle burası dolar." : "Bu süzgece uyan oturum yok."}
                columns={[{ key: "start", label: "Oturum" }, { key: "duration", label: "Süre", align: "end" }, { key: "pages", label: "Sayfa", align: "end", hideOnMobile: true }, { key: "clicks", label: "Tıklama", align: "end", hideOnMobile: true }, { key: "scroll", label: "Kaydırma", align: "end", hideOnMobile: true }, { key: "device", label: "Cihaz", hideOnMobile: true }, { key: "replay", label: "Kayıt", align: "end" }]}
                rows={data.items.map((row) => ({ id: row.id, cells: {
                  start: <CellTitle title={row.entryTitle} meta={`${relative(row.startedAt)}${row.exitPath !== row.entryPath ? ` · çıkış: ${row.exitTitle}` : ""}`} />,
                  duration: duration(row.durationMs),
                  pages: num(row.pages),
                  clicks: row.rageClicks ? <span className={styles.rageCell}>{num(row.clicks)} <Chip tone="danger">{num(row.rageClicks)} öfke</Chip></span> : num(row.clicks),
                  scroll: `%${row.maxScroll}`,
                  device: `${DEVICE_LABELS[row.device] ?? row.device}${row.viewport.w ? ` · ${row.viewport.w}×${row.viewport.h}` : ""}`,
                  replay: row.replay ? <span className={styles.watchCell}><PlayCircle size={16} aria-hidden="true" />İzle</span> : <span className={styles.muted}>Yalnız özet</span>,
                } }))} />
            </Panel>
          </div>
        ) : null}
      </LoadState>
    </div>
  );
}

/* ------------------------------------------------------------------ Oynatıcı */

type Ev = [number, string, ...(string | number)[]];
type Detail = Omit<SessionItem, "lastAt" | "entryTitle" | "exitTitle"> & { events: Ev[] };

const SPEEDS = [{ value: "1", label: "1×" }, { value: "2", label: "2×" }, { value: "4", label: "4×" }] as const;
type Speed = (typeof SPEEDS)[number]["value"];
const IDLE_GAP = 2500;
const RIPPLE_MS = 700;

/** t'ye kadar (dahil) son öğenin sırası; yoksa -1. Diziler zamana göre sıralıdır. */
function lastAt<T extends { t: number }>(list: T[], time: number) {
  let low = 0, high = list.length - 1, found = -1;
  while (low <= high) { const mid = (low + high) >> 1; if (list[mid].t <= time) { found = mid; low = mid + 1; } else high = mid - 1; }
  return found;
}

/** Olayları türlerine göre ayırır: oynatıcı her karede yalnız ikili arama yapar. */
function index(events: Ev[], fallback: { w: number; h: number; path: string }) {
  const pages: { t: number; path: string }[] = [];
  const views: { t: number; w: number; h: number }[] = [];
  const scrolls: { t: number; y: number }[] = [];
  const points: { t: number; x: number; y: number }[] = [];
  const clicks: { t: number; x: number; y: number; rage: boolean }[] = [];
  const marks: { t: number; kind: "page" | "click" | "rage" | "focus" | "hidden" | "visible"; text: string }[] = [];
  for (const event of events) {
    const [t, type] = event;
    if (type === "p") { pages.push({ t, path: String(event[2]) }); views.push({ t, w: Number(event[3]) || fallback.w, h: Number(event[4]) || fallback.h }); scrolls.push({ t, y: 0 }); marks.push({ t, kind: "page", text: String(event[2]) }); }
    else if (type === "r") views.push({ t, w: Number(event[2]), h: Number(event[3]) });
    else if (type === "s") scrolls.push({ t, y: Number(event[2]) });
    else if (type === "m") points.push({ t, x: Number(event[2]), y: Number(event[3]) });
    else if (type === "c") { points.push({ t, x: Number(event[2]), y: Number(event[3]) }); clicks.push({ t, x: Number(event[2]), y: Number(event[3]), rage: false }); marks.push({ t, kind: "click", text: String(event[4] || "Etiketsiz alan") }); }
    else if (type === "x") { clicks.push({ t, x: Number(event[2]), y: Number(event[3]), rage: true }); marks.push({ t, kind: "rage", text: "Öfke tıklaması" }); }
    else if (type === "f") marks.push({ t, kind: "focus", text: String(event[2] || "Form alanı") });
    else if (type === "v") marks.push({ t, kind: event[2] ? "visible" : "hidden", text: event[2] ? "Sekmeye döndü" : "Sekmeden ayrıldı" });
  }
  if (!pages.length) pages.push({ t: 0, path: fallback.path });
  if (!views.length) views.push({ t: 0, w: fallback.w, h: fallback.h });
  return { pages, views, scrolls, points, clicks, marks, end: events.length ? events[events.length - 1][0] : 0 };
}

const MARK_LABEL: Record<string, string> = { page: "Sayfa", click: "Tıklama", rage: "Öfke", focus: "Alan", hidden: "Sekme", visible: "Sekme" };

function SessionPlayer({ id, onBack }: { id: string; onBack: () => void }) {
  const { can } = useAdmin();
  const { busy, run } = useAdminAction();
  const [confirm, setConfirm] = useState(false);
  const { data, loading, error, reload } = useAdminQuery<Detail>(`site/sessions/${encodeURIComponent(id)}`);
  const remove = async () => {
    const result = await run(() => adminFetch(`site/sessions/${encodeURIComponent(id)}`, { method: "DELETE" }), "Oturum kaydı silindi.");
    if (result) { setConfirm(false); onBack(); }
  };
  return (
    <div className={styles.page}>
      <PageHeader title="Oturum kaydı" description={data ? `${relative(data.startedAt)} · ${duration(data.durationMs)} · ${num(data.pages)} sayfa · ${DEVICE_LABELS[data.device] ?? data.device} ${data.viewport.w}×${data.viewport.h}` : "Yükleniyor"}
        actions={<>
          <Button type="button" variant="outline" size="sm" onClick={onBack}><ArrowLeft size={16} aria-hidden="true" />Oturumlar</Button>
          {can("site.write") ? <Button type="button" variant="outline" size="sm" onClick={() => setConfirm(true)} disabled={!data}><Trash2 size={16} aria-hidden="true" />Sil</Button> : null}
        </>} />
      <LoadState loading={loading} error={error} onRetry={reload} empty={!data}>
        {data ? (data.events.length ? <Player key={data.id} detail={data} /> : <Panel title="Ekran kaydı yok"><p className={styles.muted}>Bu oturumda yalnız özet var (ziyaretçi yalnız Analiz izni verdi ya da kayıt sınırı doldu).</p></Panel>) : null}
      </LoadState>
      <AdminConfirm open={confirm} title="Oturum kaydı silinsin mi?" description="Kayıt ve bütün ekran olayları kalıcı olarak silinir; geri alınamaz." confirmLabel="Kaydı sil" tone="destructive" busy={busy} onClose={() => setConfirm(false)} onConfirm={() => void remove()} />
    </div>
  );
}

function Player({ detail }: { detail: Detail }) {
  const reducedMotion = useReducedMotion();
  const data = useMemo(() => index(detail.events, { w: detail.viewport.w || 1280, h: detail.viewport.h || 800, path: detail.entryPath }), [detail]);
  const total = Math.max(data.end, 1);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<Speed>("1");
  const [skipIdle, setSkipIdle] = useState(true);
  const [width, setWidth] = useState(0);
  const [loadedPath, setLoadedPath] = useState<string | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const timeRef = useRef(0);

  // Oynatma döngüsü: zaman gerçek süreyle (hızla çarpılarak) ilerler; uzun hareketsizlikler atlanabilir.
  useEffect(() => {
    if (!playing) return;
    let frame = 0, last = performance.now();
    const marks = detail.events.map((event) => event[0]);
    const tick = (now: number) => {
      let next = timeRef.current + (now - last) * Number(speed);
      last = now;
      if (skipIdle) {
        const upcoming = marks.find((t) => t > timeRef.current);
        if (upcoming !== undefined && upcoming - next > IDLE_GAP) next = upcoming - 400;
      }
      if (next >= total) { timeRef.current = total; setTime(total); setPlaying(false); return; }
      timeRef.current = next;
      setTime(next);
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [playing, speed, skipIdle, total, detail.events]);

  const seek = useCallback((value: number) => { const next = Math.max(0, Math.min(total, value)); timeRef.current = next; setTime(next); }, [total]);
  const toggle = () => { if (!playing && timeRef.current >= total) seek(0); setPlaying(!playing); };

  useEffect(() => {
    const element = stageRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const page = data.pages[Math.max(0, lastAt(data.pages, time))];
  const view = data.views[Math.max(0, lastAt(data.views, time))];
  const scrollIndex = lastAt(data.scrolls, time);
  const scroll = scrollIndex >= 0 && data.scrolls[scrollIndex].t >= page.t ? data.scrolls[scrollIndex].y : 0;
  const pointIndex = lastAt(data.points, time);
  let cursor: { x: number; y: number } | null = null;
  if (pointIndex >= 0) {
    const from = data.points[pointIndex], to = data.points[pointIndex + 1];
    // İki örnek arası yumuşatılır (100 ms örneklemenin kesik görünmemesi için); uzun aralıkta imleç yerinde durur.
    const k = to && to.t - from.t < 400 && !reducedMotion ? (time - from.t) / (to.t - from.t) : 0;
    cursor = { x: from.x + (to ? (to.x - from.x) * k : 0), y: from.y + (to ? (to.y - from.y) * k : 0) };
  }
  const ripples = data.clicks.filter((click) => click.t <= time && time - click.t < RIPPLE_MS);
  const scale = width ? Math.min(1, width / view.w) : 0;
  const src = `${page.path}${page.path.includes("?") ? "&" : "?"}__replay=1`;

  // Çerçevenin kaydırması: sayfa yüklendikten sonra kayıttaki konuma (anında) taşınır.
  useEffect(() => {
    if (loadedPath !== page.path) return;
    try { frameRef.current?.contentWindow?.scrollTo({ top: scroll, behavior: "instant" as ScrollBehavior }); } catch { /* farklı köken: atla */ }
  }, [scroll, loadedPath, page.path]);

  const activeMark = lastAt(data.marks, time);

  return (
    <div className={styles.playerLayout}>
      <Panel className={styles.playerPanel} bodyClassName={styles.playerBody} title={<span className={styles.playerTitle}><span>{page.path}</span><Chip tone="neutral">{view.w}×{view.h}</Chip></span>}>
        <div ref={stageRef} className={styles.playerStage} style={{ height: scale ? view.h * scale : 360 }}>
          {scale ? (
            <div className={styles.playerViewport} style={{ width: view.w, height: view.h, transform: `scale(${scale})` }}>
              <iframe ref={frameRef} key={page.path} className={styles.playerFrame} src={src} title={`Oturum kaydı: ${page.path}`} tabIndex={-1} aria-hidden="true"
                sandbox="allow-same-origin allow-scripts" onLoad={() => setLoadedPath(page.path)} />
              {loadedPath !== page.path ? <div className={styles.playerLoading}>Sayfa yükleniyor…</div> : null}
              <div className={styles.playerOverlay} aria-hidden="true">
                {ripples.map((click) => <span key={`${click.t}-${click.x}`} className={styles.playerRipple} data-rage={click.rage || undefined} style={{ left: click.x, top: click.y, "--ripple": (time - click.t) / RIPPLE_MS } as CSSProperties} />)}
                {cursor ? (
                  <svg className={styles.playerCursor} style={{ transform: `translate(${cursor.x}px, ${cursor.y}px)` }} width="22" height="22" viewBox="0 0 24 24">
                    <path d="M4 2.5 19.5 11l-6.6 1.7L9.4 19.4z" fill="#16172b" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
                  </svg>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>

        <div className={styles.playerControls}>
          <Button type="button" size="icon" onClick={toggle} aria-label={playing ? "Duraklat" : "Oynat"}>{playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}</Button>
          <span className={styles.playerClock}>{clock(time)} / {clock(total)}</span>
          <div className={styles.playerTrack}>
            <div className={styles.playerTicks} aria-hidden="true">
              {data.marks.filter((mark) => mark.kind === "page" || mark.kind === "rage" || mark.kind === "click").map((mark, i) => <i key={`${mark.t}-${i}`} data-kind={mark.kind} style={{ left: `${(mark.t / total) * 100}%` }} />)}
            </div>
            <input type="range" className={styles.playerRange} min={0} max={total} step={100} value={Math.round(time)} aria-label="Kayıt konumu" aria-valuetext={`${clock(time)} / ${clock(total)}`}
              style={{ "--progress": `${(time / total) * 100}%` } as CSSProperties} onChange={(event) => seek(Number(event.target.value))} />
          </div>
          <SegmentedControl ariaLabel="Oynatma hızı" value={speed} onValueChange={setSpeed} options={[...SPEEDS]} />
          <span className={styles.playerSkip}><Switch checked={skipIdle} onCheckedChange={setSkipIdle} label="Hareketsizliği atla" /><FastForward size={14} aria-hidden="true" />Boşlukları atla</span>
        </div>
      </Panel>

      <Panel title="Olaylar" description={`${num(data.marks.length)} olay · tıklayınca o ana gider`} className={styles.playerEventsPanel}>
        <MarkList marks={data.marks} active={activeMark} onSeek={(t) => { seek(Math.max(0, t - 600)); }} />
      </Panel>
    </div>
  );
}

const MarkList = memo(function MarkList({ marks, active, onSeek }: { marks: ReturnType<typeof index>["marks"]; active: number; onSeek: (t: number) => void }) {
  const listRef = useRef<HTMLOListElement>(null);
  const reducedMotion = useReducedMotion();
  useEffect(() => {
    const item = listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    const list = listRef.current;
    // Azaltılmış harekette liste kaymadan yerine atlar.
    if (item && list) list.scrollTo({ top: item.offsetTop - list.clientHeight / 2, behavior: reducedMotion ? "auto" : "smooth" });
  }, [active, reducedMotion]);
  if (!marks.length) return <p className={styles.muted}>Bu kayıtta tıklama ya da sayfa geçişi yok; yalnız imleç ve kaydırma var.</p>;
  return (
    <ol ref={listRef} className={styles.playerEvents}>
      {marks.map((mark, i) => (
        <li key={`${mark.t}-${i}`} data-index={i} data-active={i === active || undefined} data-kind={mark.kind}>
          <button type="button" onClick={() => onSeek(mark.t)}>
            <span className={styles.playerEventTime}>{clock(mark.t)}</span>
            <span className={styles.playerEventKind}>{MARK_LABEL[mark.kind]}</span>
            <span className={styles.playerEventText}>{mark.text}</span>
          </button>
        </li>
      ))}
    </ol>
  );
});
