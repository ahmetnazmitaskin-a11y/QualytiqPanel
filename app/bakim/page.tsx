import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Clock3, RotateCw, ShieldCheck, Activity, Wrench, LogIn } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { getD1 } from "@/lib/admin/server/runtime";
import { readMaintenance, type MaintenanceInfo, type MaintenanceScope } from "@/lib/maintenance";
import { safeLocalPath } from "@/lib/security/safe-path";
import styles from "./maintenance.module.css";

export const metadata: Metadata = { title: "Bakım çalışması — Qualytiq", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const TZ = "Europe/Istanbul";
const time = (iso: string) => new Intl.DateTimeFormat("tr-TR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
const day = (iso: string) => new Intl.DateTimeFormat("tr-TR", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" }).format(new Date(iso));

/** Sunucu bileşeni her istekte yeniden çizilir; zaman isteğin anıdır. */
const requestTime = () => Date.now();

function inWords(iso: string, now: number) {
  const minutes = Math.round((new Date(iso).getTime() - now) / 60_000);
  if (minutes <= 1) return "birkaç dakika içinde";
  if (minutes < 60) return `yaklaşık ${minutes} dakika sonra`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `yaklaşık ${hours} saat sonra`;
  return `yaklaşık ${Math.round(hours / 24)} gün sonra`;
}

const COPY: Record<MaintenanceScope, { title: string; facts: string[] }> = {
  panel: {
    title: "Qualytiq paneli kısa bir süre bakımda",
    facts: ["Verileriniz güvende; hiçbir yorum ya da yanıt kaybolmaz.", "Platformlardaki yeni yorumlar bakım bitince kendiliğinden eşitlenir."],
  },
  site: {
    title: "Qualytiq sitesi kısa bir süre bakımda",
    facts: ["Müşteri paneli bu sırada çalışmaya devam eder.", "Sorularınız için destek ekibimize e-postayla ulaşabilirsiniz."],
  },
};

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function MaintenancePage({ searchParams }: Props) {
  const params = await searchParams;
  const scope: MaintenanceScope = params.scope === "site" ? "site" : "panel";
  const from = safeLocalPath(params.from, scope === "panel" ? "/dashboard" : "/");
  const preview = params.preview === "1";
  let state: Record<MaintenanceScope, MaintenanceInfo> | null = null;
  try { state = await readMaintenance(await getD1()); } catch { state = null; }
  const info = state?.[scope];
  // Bakım bittiyse (veya hiç açılmadıysa) ziyaretçi kaldığı sayfaya döner; yönetici önizlemesi bu kuralın dışındadır.
  if (!preview && info && !info.on) redirect(from);
  const now = requestTime();
  const copy = COPY[scope];
  const panelOpen = scope === "site" && state ? !state.panel.on : false;
  return (
    <div className={styles.screen}>
      <div className={styles.textSide}>
        <div className={styles.top}>
          <span className={`${styles.brand} brand brand-official`} aria-label="Qualytiq">
            <span className="brand-logo-crop" aria-hidden="true">
              <Image className="brand-logo-light" src="/brand/logo/primary/svg/primary-black.svg" alt="" width={200} height={200} unoptimized />
              <Image className="brand-logo-dark" src="/brand/logo/primary/svg/primary-white.svg" alt="" width={200} height={200} unoptimized />
            </span>
          </span>
          {preview ? <span className={styles.preview} role="status">Önizleme{info?.on ? "" : " · bakım şu an kapalı"}</span> : null}
        </div>
        <main className={styles.main}>
          <span className={styles.eyebrow}><Wrench size={14} aria-hidden="true" />Planlı bakım</span>
          <h1 className={styles.title}>{copy.title}</h1>
          <p className={styles.reason}>{info?.reason ?? "Kısa bir bakım çalışması yapıyoruz."}</p>
          <ul className={styles.facts}>
            {copy.facts.map((fact) => <li key={fact}><ShieldCheck size={16} aria-hidden="true" />{fact}</li>)}
          </ul>
          <div className={styles.actions}>
            <a href={from} className={buttonVariants({ variant: "default" })}><RotateCw size={16} aria-hidden="true" />Yeniden dene</a>
            <Link href="/status" className={buttonVariants({ variant: "outline" })}><Activity size={16} aria-hidden="true" />Durum sayfası</Link>
            {panelOpen ? <a href="/giris" className={buttonVariants({ variant: "ghost" })}><LogIn size={16} aria-hidden="true" />Panele giriş</a> : null}
          </div>
        </main>
        <footer className={styles.footer}>Acil bir durum mu var? <a href="mailto:destek@qualytiq.com">destek@qualytiq.com</a></footer>
      </div>

      <aside className={styles.cardSide} aria-label="Bakım zamanı">
        <div className={styles.card}>
          <span className={styles.live}><i aria-hidden="true" />{info?.on ? "Bakım sürüyor" : "Bakım planlanmadı"}</span>
          <div className={styles.endBlock}>
            <span className={styles.label}><Clock3 size={15} aria-hidden="true" />Tahmini bitiş</span>
            {info?.until ? (
              <>
                <strong className={styles.endTime}>{time(info.until)}</strong>
                <span className={styles.endDay}>{day(info.until)} · {inWords(info.until, now)}</span>
              </>
            ) : (
              <>
                <strong className={styles.endTime}>Kısa süre</strong>
                <span className={styles.endDay}>Bitiş saati henüz kesinleşmedi; durum sayfasından takip edebilirsiniz.</span>
              </>
            )}
          </div>
          <dl className={styles.meta}>
            <div><dt>Kapsam</dt><dd>{scope === "panel" ? "Müşteri paneli" : "Tanıtım sitesi"}</dd></div>
            {info?.since ? <div><dt>Başlangıç</dt><dd>{day(info.since)}, {time(info.since)}</dd></div> : null}
            <div><dt>Saat dilimi</dt><dd>İstanbul (GMT+3)</dd></div>
          </dl>
        </div>
      </aside>
    </div>
  );
}
