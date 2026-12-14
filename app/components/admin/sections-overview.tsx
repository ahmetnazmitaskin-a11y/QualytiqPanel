"use client";

import Link from "next/link";
import { useState } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { DATA_REQUEST_TYPE_LABELS, PLAN_LABELS, type PlanKey } from "@/lib/admin/permissions";
import { Bell, BrainCircuit, CircleDollarSign, CreditCard, FileLock2, LifeBuoy, Plug, Siren, Store, TriangleAlert } from "lucide-react";
import { Grid, Meter, Panel, StatStrip } from "../workspace-kit";
import { HoverSparkline, HealthBadge, EmptyNote, LoadState, MiniBars, Spotlight, SpotlightRow, kpiTone, monthShort, num, percent, relative, toneDetail, usd, useAdminQuery, type SpotlightItem } from "./admin-kit";
import styles from "./admin.module.css";

type OverviewData = {
  kpis: { mrrCents: number; arrCents: number; activeOrgs: number; trialOrgs: number; pastDueOrgs: number; suspendedOrgs: number; cancelledOrgs: number; totalOrgs: number; users: number; openTickets: number; urgentTickets: number; integrationErrors: number; aiRequests30d: number; aiCost30dMicros: number; aiTokens30d: number; failedInvoicesCents: number; failedInvoices: number };
  planMix: { plan: string; count: number; mrr: number }[];
  aiDaily: { day: string; requests: number; cost: number }[];
  revenue: { month: string; total: number }[];
  signups: { month: string; count: number }[];
  trialsEnding: { id: string; name: string; trial_ends_at: string; owner_email: string }[];
  pastDue: { id: string; name: string; mrr_cents: number; plan: string }[];
  dueRequests: { id: string; type: string; email: string; due_at: string }[];
  recentAudit: { id: string; admin_email: string; action: string; summary: string; created_at: string }[];
  notifications: AdminNotification[];
  growth: { series: { month: string; endMrr: number; net: number }[]; thisMonth: { new: number; expansion: number; contraction: number; churn: number; reactivation: number; net: number; churnRate: number } | null; arpa: number; payingOrgs: number };
  health: { healthy: number; watch: number; risk: number; atRisk: { id: string; name: string; mrr_cents: number; score: number; reason: string }[] };
  tasks: { mine: number; overdue: number; open: number };
  openIncidents: number;
  aiQuality: { audit: Verdicts; lab: Verdicts };
};
type Verdicts = { correct: number; incorrect: number; last: string | null };

const signed = (cents: number) => `${cents > 0 ? "+" : cents < 0 ? "−" : ""}${usd(Math.abs(cents))}`;

/** Sunucu "deneme bitişi ≤ 4 gün" listesini en fazla 6 kayıtla döndürür; liste doluysa gerçek sayı daha fazla olabilir. */
const TRIAL_LIST_LIMIT = 6;

export default function Overview() {
  const { data, loading, error, reload } = useAdminQuery<OverviewData>("overview");
  const [now] = useState(() => Date.now());
  const k = data?.kpis;
  const maxMix = Math.max(1, ...(data?.planMix ?? []).map((row) => row.mrr ?? 0));
  const trialsExpired = (data?.trialsEnding ?? []).filter((org) => new Date(org.trial_ends_at).getTime() < now);
  const trialsSoon = (data?.trialsEnding ?? []).filter((org) => new Date(org.trial_ends_at).getTime() >= now);
  const trialsCapped = (data?.trialsEnding.length ?? 0) >= TRIAL_LIST_LIMIT;
  const trialDetail = () => {
    const parts: string[] = [];
    if (trialsExpired.length) parts.push(`${trialsExpired.length}${trialsCapped && !trialsSoon.length ? "+" : ""} tanesinin süresi doldu`);
    if (trialsSoon.length) parts.push(`${trialsSoon.length}${trialsCapped ? "+" : ""} tanesi 4 gün içinde bitiyor`);
    return parts.length ? parts.join(" · ") : "4 gün içinde biten deneme yok";
  };

  return (
    <div className={styles.page}>
      <PageHeader title="Genel bakış" description="Qualytiq platformunun gelir, müşteri, destek ve AI durumunu tek ekranda izleyin." />
      <LoadState loading={loading} error={error} onRetry={reload} empty={!data}>
        {data && k ? (() => {
          // Tonlar veriden: 0 nötr; eşik aşılınca uyarı (amber) veya risk (rose). Durum metinle de yazılır.
          const trialTone = trialsExpired.length ? "rose" : trialsSoon.length ? "amber" : "slate";
          const ticketTone = k.urgentTickets ? "rose" : kpiTone(k.openTickets, { warn: 1 });
          const integrationTone = kpiTone(k.integrationErrors, { risk: 1 });
          // "Bugün" kartı: sayısı sıfır olmayanlar uyarı (dolu ikon), sıfırlar onay işaretiyle tek satır kalır.
          const attention: SpotlightItem[] = [
            { key: "urgent", label: "Acil / yüksek öncelikli talep", value: k.urgentTickets, href: "/admin/tickets", alert: k.urgentTickets > 0 },
            { key: "pastdue", label: "Ödemesi geciken işletme", value: k.pastDueOrgs, href: "/admin/invoices", alert: k.pastDueOrgs > 0 },
            { key: "trials", label: "Biten veya bitmek üzere deneme", value: `${data.trialsEnding.length}${trialsCapped ? "+" : ""}`, href: "/admin/organizations", alert: data.trialsEnding.length > 0 },
            { key: "kvkk", label: "Süresi yaklaşan KVKK başvurusu", value: data.dueRequests.length, href: "/admin/compliance", alert: data.dueRequests.length > 0 },
            { key: "integrations", label: "Hatalı entegrasyon", value: k.integrationErrors, href: "/admin/integrations", alert: integrationTone !== "slate" },
            { key: "incidents", label: "Açık sistem olayı", value: data.openIncidents, href: "/admin/status", alert: data.openIncidents > 0 },
            { key: "tasks", label: "Gecikmiş görev", value: data.tasks.overdue, href: "/admin/tasks", alert: data.tasks.overdue > 0 },
          ].sort((a, b) => Number(b.alert) - Number(a.alert));
          const quality = (() => {
            const correct = data.aiQuality.audit.correct + data.aiQuality.lab.correct;
            const total = correct + data.aiQuality.audit.incorrect + data.aiQuality.lab.incorrect;
            const last = [data.aiQuality.audit.last, data.aiQuality.lab.last].filter(Boolean).sort().at(-1) ?? null;
            return { correct, total, last };
          })();
          return (
          <div className={styles.page}>
            <SpotlightRow>
              <Spotlight index={0} tone="midnight" eyebrow="Gelir" watermark={<CircleDollarSign />}
                metric={{ value: k.mrrCents / 100, decimals: 2, suffix: " USD", caption: `Aylık yinelenen gelir · ARR ${usd(k.arrCents, 0)}` }}
                action={{ href: "/admin/revenue", label: "Gelir analitiği" }}>
                {data.growth.series.some((row) => row.endMrr) ? <HoverSparkline points={data.growth.series.map((row) => row.endMrr / 100)} labels={data.growth.series.map((row) => monthShort(row.month))} format={(value) => `${value.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} USD`} label="Son 12 ayın ay sonu MRR eğrisi" className={styles.spotlightSpark} /> : null}
                <p>{data.growth.payingOrgs} ödeyen işletme · ARPA {usd(data.growth.arpa)}{data.growth.thisMonth ? ` · bu ay net ${signed(data.growth.thisMonth.net)}` : ""}</p>
              </Spotlight>
              <Spotlight index={1} tone="ai" eyebrow="Bugün" watermark={<Siren />}
                title={attention.filter((item) => item.alert).length ? `${attention.filter((item) => item.alert).length} konu aksiyon bekliyor` : "Acil bekleyen iş yok"}
                items={attention} />
              <Spotlight index={2} tone="violet" eyebrow={quality.total ? "Yönetici değerlendirmesi" : "AI kalite"} watermark={<BrainCircuit />}
                ring={quality.total ? { value: (quality.correct / quality.total) * 100, label: "doğru karar", sub: `${num(quality.correct)}/${num(quality.total)} değerlendirme` } : undefined}
                title={quality.total ? undefined : "Henüz değerlendirme yok"}
                action={{ href: "/admin/reply-audit", label: "Yanıt denetimi" }}>
                <p>{quality.total ? `Yanıt denetimi ve test laboratuvarında Doğru/Yanlış işaretlenen motor kararları${quality.last ? ` · son ${relative(quality.last)}` : ""}. Test verisidir, gerçek müşteri yorumu değildir.` : "Yanıt denetiminde motor kararlarını Doğru/Yanlış işaretleyin; doğruluk burada izlenir."}</p>
              </Spotlight>
            </SpotlightRow>
            <StatStrip label="Müşteriler ve operasyon" items={[
              { label: "Aktif işletme", value: k.activeOrgs, tone: "slate", detail: `${k.totalOrgs} toplam · ${k.cancelledOrgs} iptal` },
              { label: "Denemedeki işletme", value: k.trialOrgs, tone: trialTone, detail: toneDetail(trialTone, trialDetail()) },
              { label: "Açık destek talebi", value: k.openTickets, tone: ticketTone, detail: toneDetail(ticketTone, `${k.urgentTickets} acil/yüksek öncelikli`) },
              { label: "AI maliyeti (30 gün)", value: k.aiCost30dMicros / 1_000_000, decimals: 2, suffix: " USD", tone: "slate", detail: `${num(k.aiRequests30d)} istek${k.mrrCents ? ` · gelire oranı %${((k.aiCost30dMicros / 10_000) / k.mrrCents * 100).toLocaleString("tr-TR", { maximumFractionDigits: 1 })}` : ""}` },
            ]} />

            {/* Uzun MRR kartının yanında kısa iki kart üst üste: satırda boşluk kalmaz. */}
            <Grid columns="2">
              <Panel title="MRR trendi ve bu ayın hareketi" description={`Son 12 ay ay sonu değerleri · ${data.growth.payingOrgs} ödeyen işletme${data.growth.thisMonth ? ` · kayıp oranı ${percent(data.growth.thisMonth.churnRate)}` : ""}`} action={<Link className={styles.linkButton} href="/admin/revenue">Gelir analitiği</Link>}>
                <MiniBars values={data.growth.series.map((row) => row.endMrr / 100)} labels={data.growth.series.map((row) => monthShort(row.month))} ariaLabel="Son 12 ayın ay sonu MRR değerleri" format={(value) => `${value.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} USD`} />
                {data.growth.thisMonth ? (
                  <ul className={styles.factorList} style={{ marginTop: 14 }}>
                    {([["Yeni müşteriler", data.growth.thisMonth.new], ["Büyüme (paket, koltuk)", data.growth.thisMonth.expansion], ["Geri dönen müşteriler", data.growth.thisMonth.reactivation], ["Küçülme ve indirimler", data.growth.thisMonth.contraction], ["Kayıp (iptal, askı)", data.growth.thisMonth.churn]] as const).map(([label, value]) => <li key={label}><span>{label}</span><b className={value > 0 ? styles.positive : value < 0 ? styles.danger : styles.muted}>{signed(value)}</b></li>)}
                    <li className={styles.factorTotal}><span className={styles.strong}>Bu ay net değişim</span><b className={data.growth.thisMonth.net < 0 ? styles.danger : styles.strong}>{signed(data.growth.thisMonth.net)}</b></li>
                  </ul>
                ) : <EmptyNote>Bu ay hareket yok.</EmptyNote>}
              </Panel>
              <div className={styles.stackCol}>
                <NotificationsPanel items={data.notifications} />
                <Panel title="Pakete göre dağılım" description="Aktif, deneme ve gecikmiş işletmeler">
                  <ul className={styles.mixList}>
                    {data.planMix.map((row) => (
                      <li key={row.plan}><span>{PLAN_LABELS[row.plan as PlanKey] ?? row.plan} · {row.count}</span><Meter value={((row.mrr ?? 0) / maxMix) * 100} tone="violet" label={`${PLAN_LABELS[row.plan as PlanKey] ?? row.plan} gelir payı`} /><b>{usd(row.mrr ?? 0)}</b></li>
                    ))}
                  </ul>
                </Panel>
              </div>
            </Grid>

            <Grid columns="2">
              <Panel title="Riskli müşteriler" description={`${data.health.healthy} sağlıklı · ${data.health.watch} izlenmeli · ${data.health.risk} riskli`} action={<Link className={styles.linkButton} href="/admin/health">Müşteri sağlığı</Link>}>
                <ul className={styles.attentionList}>
                  {data.health.atRisk.length ? data.health.atRisk.map((org) => <li key={org.id}><span style={{ display: "grid", gap: 2 }}><Link href={`/admin/organizations/${org.id}`}>{org.name}</Link><small className={styles.muted}>{org.reason} · {usd(org.mrr_cents)}/ay</small></span><HealthBadge score={org.score} tier="risk" /></li>) : <li><span className={styles.muted}>Riskli işletme yok.</span></li>}
                </ul>
              </Panel>
              <Panel title="Dikkat bekleyenler" description={trialsCapped ? `Kısa sürede aksiyon gerektiren kayıtlar · denemelerden ilk ${TRIAL_LIST_LIMIT} kayıt gösteriliyor` : "Kısa sürede aksiyon gerektiren kayıtlar"} action={trialsCapped ? <Link className={styles.linkButton} href="/admin/organizations">Tüm işletmeler</Link> : undefined}>
                <ul className={styles.attentionList}>
                  {data.pastDue.map((org) => <li key={org.id}><Link href={`/admin/organizations/${org.id}`}>{org.name}</Link><span className={styles.danger}>Ödeme gecikti · {usd(org.mrr_cents)}/ay</span></li>)}
                  {trialsExpired.map((org) => <li key={org.id}><Link href={`/admin/organizations/${org.id}`}>{org.name}</Link><span className={styles.danger}>Deneme süresi doldu · {relative(org.trial_ends_at)}</span></li>)}
                  {trialsSoon.map((org) => <li key={org.id}><Link href={`/admin/organizations/${org.id}`}>{org.name}</Link><span className={styles.warn}>Deneme {relative(org.trial_ends_at)} bitiyor</span></li>)}
                  {data.dueRequests.map((request) => <li key={request.id}><Link href="/admin/compliance">{DATA_REQUEST_TYPE_LABELS[request.type] ?? request.type} başvurusu · {request.email}</Link><span className={styles.muted}>Son tarih {relative(request.due_at)}</span></li>)}
                  {!data.pastDue.length && !data.trialsEnding.length && !data.dueRequests.length ? <li><span className={styles.muted}>Bekleyen kritik kayıt yok.</span></li> : null}
                </ul>
              </Panel>
            </Grid>

            <Grid columns="2">
              <Panel title="Tahsil edilen gelir" description="Son 6 ay · iadeler düşülmüş; yıllık ödemeler tahsil edildiği aya yazılır">
                <MiniBars values={data.revenue.map((row) => row.total / 100)} labels={data.revenue.map((row) => monthShort(row.month))} ariaLabel="Aylık tahsil edilen gelir" format={(value) => `${value.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} USD`} />
              </Panel>
              <Panel title="AI istekleri" description="Son 30 gün · günlük toplam · site botu ve canlı deneme dahil">
                <MiniBars values={data.aiDaily.map((row) => row.requests)} labels={data.aiDaily.map((row, index, list) => (index === 0 || index === list.length - 1 ? row.day : ""))} ariaLabel="Günlük AI istek sayısı" format={(value) => `${num(value)} istek`} />
              </Panel>
            </Grid>

            <Panel title="Son yönetici işlemleri" description="Tamamı denetim kaydında" action={<Link className={styles.linkButton} href="/admin/audit">Denetim kaydı</Link>}>
              <ul className={styles.attentionList}>
                {data.recentAudit.map((row) => <li key={row.id}><span className={styles.strong}>{row.summary}</span><span className={styles.muted}>{row.admin_email} · {relative(row.created_at)}</span></li>)}
              </ul>
            </Panel>

          </div>
          );
        })() : null}
      </LoadState>
    </div>
  );
}

type AdminNotification = { id: string; kind: "signup" | "payment" | "ticket" | "data_request" | "incident" | "integration"; title: string; detail: string; at: string; href: string; tone: "info" | "warning" | "danger" };
const NOTIFICATION_ICONS = { signup: Store, payment: CreditCard, ticket: LifeBuoy, data_request: FileLock2, incident: TriangleAlert, integration: Plug } as const;

/** Son 14 günün dikkat isteyen olayları; her satır ilgili kayda gider. Renk yalnız önemi taşır, metin de aynı bilgiyi verir. */
function NotificationsPanel({ items }: { items: AdminNotification[] }) {
  const urgent = items.filter((item) => item.tone === "danger").length;
  return (
    <Panel title="Bildirimler" description={items.length ? `Son 14 gün · ${items.length} olay${urgent ? ` · ${urgent} acil` : ""}${items.length > 6 ? " · en yeni 6 gösteriliyor" : ""}` : "Son 14 gün"}>
      {items.length ? (
        <ul className={styles.notificationList}>
          {items.slice(0, 6).map((item) => {
            const Icon = NOTIFICATION_ICONS[item.kind] ?? Bell;
            return (
              <li key={item.id}>
                <Link href={item.href} className={styles.notificationItem} data-tone={item.tone}>
                  <span className={styles.notificationIcon} aria-hidden="true"><Icon size={16} /></span>
                  <span className={styles.notificationText}><b>{item.title}</b><small>{item.detail}</small></span>
                  <time dateTime={item.at} className={styles.muted}>{relative(item.at)}</time>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : <EmptyNote>Son 14 günde yeni kayıt, başarısız ödeme, destek talebi veya hata yok.</EmptyNote>}
    </Panel>
  );
}
