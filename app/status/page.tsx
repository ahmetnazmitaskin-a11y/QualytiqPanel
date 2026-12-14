import type { Metadata } from "next";
import { localizeMetadata } from "@/lib/site/i18n/metadata";
import Link from "next/link";
import { ArrowRight, CircleCheck, TriangleAlert, Wrench } from "@/app/components/site/icons";
import { Button } from "@/components/ui/button";
import { publicStatus } from "@/lib/customer/platform";
import { reviewDb } from "@/lib/reviews/server";
import { PageHero, SectionHead, Window } from "../components/site/primitives";
import { SiteShell } from "../components/site/site-shell";
import site from "../components/site/site.module.css";
import styles from "../components/site/status.module.css";

const METADATA: Metadata = {
  alternates: { canonical: "/status" },
  title: "Sistem durumu — Qualytiq",
  description: "Qualytiq paneli, yanıt motoru ve platform bağlantılarının güncel durumu ile son 30 günün olayları.",
};

/** Başlık seçili dilde sayfanın adıdır (lib/site/i18n/metadata.ts). */
export function generateMetadata() {
  return localizeMetadata("status", METADATA);
}

export const dynamic = "force-dynamic";

/*
 * Kamuya açık durum sayfası (2026-12-06, baştan): veri değişmedi — /admin › Durum'da açılan olaylar ve bakım modu
 * (lib/customer/platform.ts › publicStatus). Yönetimdeki teknik bileşen adları (Yönetim API'si, D1, OpenAI, Resend, Paddle,
 * "<platform> entegrasyonu") müşterinin anladığı beş gruba eşlenir. Gün çubukları yalnız kayıtlı olaylardan çizilir; ölçülmemiş
 * çalışma süresi yüzdesi gösterilmez. Bileşeni belirtilmemiş olay bütün grupları etkilemiş sayılır.
 */

type Impact = "minor" | "major" | "critical";
type Incident = NonNullable<Awaited<ReturnType<typeof publicStatus>>>["incidents"][number];

const GROUPS = [
  { id: "panel", name: "Qualytiq paneli", detail: "Giriş, kuyruk, analiz ve raporlar", match: ["api", "veritabanı"] },
  { id: "ai", name: "Qualytiq AI yanıt motoru", detail: "Taslak yazımı ve risk denetimi", match: ["qualytiq ai"] },
  { id: "platforms", name: "Platform bağlantıları", detail: "Google, Trustpilot, Tripadvisor, Booking.com, Hotels.com", match: ["entegrasyon"] },
  { id: "email", name: "E-posta bildirimleri", detail: "Uyarılar, davetler ve raporlar", match: ["e-posta"] },
  { id: "payment", name: "Ödeme ve abonelik", detail: "Paket değişikliği ve faturalar", match: ["ödeme"] },
] as const;
const DAYS = 30;
const DAY_MS = 86_400_000;
const IMPACT: Record<string, string> = { minor: "Küçük etki", major: "Önemli etki", critical: "Kritik etki" };
const RANK: Record<string, number> = { minor: 1, major: 2, critical: 3 };
const STATUS: Record<string, string> = { investigating: "İnceleniyor", identified: "Neden bulundu", monitoring: "İzleniyor", resolved: "Çözüldü" };
const when = (iso: string) => new Date(iso).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", dateStyle: "medium", timeStyle: "short" });
const day = (time: number) => new Date(time).toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "long" });

/** Sayfa her istekte sunucuda çizilir (force-dynamic); "son kontrol" bu anı gösterir. */
function renderTime() {
  return Date.now();
}

function affects(incident: Incident, match: readonly string[]) {
  const parts = (incident.components ?? "").toLocaleLowerCase("tr-TR").split(",").map((item) => item.trim()).filter(Boolean);
  return !parts.length || parts.some((part) => match.some((key) => part.includes(key)));
}

/** Son 30 günün her günü için o grubu etkileyen en ağır olay (yoksa null). */
function dayCells(incidents: Incident[], now: number) {
  const start = now - (DAYS - 1) * DAY_MS;
  return Array.from({ length: DAYS }, (_, index) => {
    const from = start + index * DAY_MS - (start % DAY_MS);
    const to = from + DAY_MS;
    const worst = incidents
      .filter((incident) => new Date(incident.created_at).getTime() < to && (incident.resolved_at ? new Date(incident.resolved_at).getTime() : now) >= from)
      .reduce<Impact | null>((current, incident) => (RANK[incident.impact] > (current ? RANK[current] : 0) ? (incident.impact as Impact) : current), null);
    return { from, worst };
  });
}

export default async function StatusRoute() {
  let data: Awaited<ReturnType<typeof publicStatus>> | null = null;
  try { data = await publicStatus(await reviewDb()); } catch { data = null; }
  const now = renderTime();
  const incidents = data?.incidents ?? [];
  const open = incidents.filter((incident) => incident.status !== "resolved");
  const maintenance = Boolean(data?.maintenance.on);
  const state = !data ? "unknown" : maintenance ? "maintenance" : open.length ? "incident" : "ok";
  const headline = { unknown: "Durum bilgisi şu an alınamıyor", maintenance: "Bakım çalışması sürüyor", incident: `${open.length} açık olay izleniyor`, ok: "Bütün sistemler çalışıyor" }[state];
  const sub = state === "maintenance" ? data?.maintenance.message : state === "unknown" ? "Birkaç dakika sonra yeniden deneyin." : null;
  const Icon = state === "ok" ? CircleCheck : state === "maintenance" ? Wrench : TriangleAlert;

  return (
    <SiteShell>
      <PageHero tone="status" state={state} visual={<span className={styles.orb} aria-hidden="true"><i /><i /><Icon size={30} weight="bold" /></span>} eyebrow="Sistem durumu" title={headline} lead={sub || undefined}>
        <p className={styles.checked}>Son kontrol: {when(new Date(now).toISOString())} · sayfa her açılışta yenilenir</p>
      </PageHero>

      <Window>
        <section className={site.section} aria-labelledby="components-title">
          <div className={site.container}>
            <SectionHead id="components-title" title="Bileşenler" lead="Renkli gün, o gün kayıtlı bir olay olduğunu gösterir." />
            <ul className={styles.components}>
              {GROUPS.map((group) => {
                const related = incidents.filter((incident) => affects(incident, group.match));
                const live = open.filter((incident) => affects(incident, group.match));
                const worst = live.reduce<string | null>((current, incident) => (RANK[incident.impact] > (current ? RANK[current] : 0) ? incident.impact : current), null);
                const cells = dayCells(related, now);
                const badDays = cells.filter((cell) => cell.worst).length;
                const chip = !data ? { tone: "muted", label: "Bilinmiyor" } : maintenance ? { tone: "amber", label: "Bakımda" } : worst ? { tone: worst === "minor" ? "amber" : "rose", label: IMPACT[worst] } : { tone: "ok", label: "Çalışıyor" };
                return (
                  <li key={group.id} className={styles.component}>
                    <div className={styles.componentHead}>
                      <span><strong>{group.name}</strong><small>{group.detail}</small></span>
                      <span className={styles.chip} data-tone={chip.tone}><i aria-hidden="true" />{chip.label}</span>
                    </div>
                    <div className={styles.days} data-unknown={!data || undefined} role="img" aria-label={!data ? "Son 30 gün: veri alınamadı" : `Son 30 gün: ${badDays ? `${badDays} günde olay kaydı var` : "olay kaydı yok"}`}>
                      {cells.map((cell) => <span key={cell.from} data-impact={cell.worst ?? undefined} title={`${day(cell.from)} · ${!data ? "Veri yok" : cell.worst ? IMPACT[cell.worst] : "Olay yok"}`} />)}
                    </div>
                    <div className={styles.daysScale} aria-hidden="true"><span>30 gün önce</span><span>Bugün</span></div>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        <section className={site.section} aria-labelledby="history-title">
          <div className={site.container}>
            <SectionHead id="history-title" title="Olay geçmişi" lead="Son 30 gün ve hâlâ açık olaylar." />
            {incidents.length ? (
              <ol className={styles.timeline}>
                {incidents.map((incident) => (
                  <li key={incident.id} className={styles.event} data-open={incident.status !== "resolved" || undefined} data-impact={incident.impact}>
                    <div className={styles.eventHead}>
                      <strong>{incident.title}</strong>
                      <span className={styles.chip} data-tone={incident.status === "resolved" ? "ok" : incident.impact === "minor" ? "amber" : "rose"}><i aria-hidden="true" />{STATUS[incident.status] ?? incident.status}</span>
                    </div>
                    <p className={styles.meta}>{IMPACT[incident.impact] ?? incident.impact} · {when(incident.created_at)}{incident.resolved_at ? ` – ${when(incident.resolved_at)}` : ""}</p>
                    {incident.updates.length ? (
                      <ul className={styles.updates}>
                        {incident.updates.map((update) => <li key={update.created_at}><span className={styles.meta}>{when(update.created_at)} · {STATUS[update.status] ?? update.status}</span><p>{update.body}</p></li>)}
                      </ul>
                    ) : null}
                  </li>
                ))}
              </ol>
            ) : (
              // Veri alınamadıysa "olay yok" demeyiz: bilinmeyen durum gri ve açıkça yazılır.
              <div className={styles.calm} data-unknown={!data || undefined}>
                {data ? <CircleCheck size={22} weight="bold" aria-hidden="true" /> : <Icon size={22} weight="bold" aria-hidden="true" />}
                {data
                  ? <span><strong>Son 30 günde olay kaydı yok.</strong><small>Bir olay açıldığında burada adım adım güncellenir.</small></span>
                  : <span><strong>Olay geçmişi şu an alınamıyor.</strong><small>Birkaç dakika sonra yeniden deneyin.</small></span>}
              </div>
            )}
          </div>
        </section>

        <section className={site.section} aria-labelledby="help-title">
          <div className={site.container}>
            <div className={styles.helpCard}>
              <span><strong id="help-title">Burada görünmeyen bir sorun mu var?</strong><small>Bize yazın; inceleyip bu sayfada paylaşırız.</small></span>
              <div className={styles.helpActions}>
                <Button asChild><a href="/iletisim?konu=diger">Sorun bildirin<ArrowRight size={16} aria-hidden="true" /></a></Button>
                <Button asChild variant="outline"><Link href="/help">Yardım merkezi</Link></Button>
              </div>
            </div>
          </div>
        </section>
      </Window>
    </SiteShell>
  );
}
