"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CreditCard, Info, Megaphone, Wrench, X } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useSubscription } from "@/lib/customer/client";
import styles from "./platform-notices.module.css";

/*
 * /admin'den yönetilen platform bildirimleri (lib/customer/platform.ts): bakım modu, açık olaylar ve duyurular.
 * Panel sayfalarının üstünde ince şerit olarak görünür; duyurular kapatılabilir (bu tarayıcıda hatırlanır),
 * bakım ve olay bildirimleri durum sürdükçe kalır. Renk durumu tek başına anlatmaz: her satırda ikon ve metin vardır.
 */

const DISMISSED_KEY = "qualytiq:dismissed-announcements:v1";
const STATUS_LABEL: Record<string, string> = { investigating: "İnceleniyor", identified: "Neden bulundu", monitoring: "İzleniyor" };

function readDismissed(): string[] {
  try { return JSON.parse(window.localStorage.getItem(DISMISSED_KEY) ?? "[]") as string[]; } catch { return []; }
}

/**
 * Abonelik uyarısı: deneme bitmek üzere / bitti / AI hakkı doldu ya da ödeme alınamadı. Her durumda tek tıkla ödeme ekranına gidilir
 * (Paket seç › fatura bilgileri › Paddle). Durum metinle anlatılır; renk tek başına anlam taşımaz.
 */
function BillingNotice({ subscription }: { subscription: ReturnType<typeof useSubscription> }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => { const frame = window.requestAnimationFrame(() => setNow(Date.now())); return () => window.cancelAnimationFrame(frame); }, []);
  if (now === null || !subscription.orgId) return null;
  if (subscription.status === "past_due") {
    return (
      <div className={`${styles.notice} ${styles.danger}`} role="alert">
        <CreditCard size={16} aria-hidden="true" />
        <span><strong>Son ödemeniz alınamadı</strong>Kartınızı güncelleyin; ödeme yeni kartla yeniden denenir ve hizmet kesintisiz sürer.</span>
        <Button asChild size="sm"><Link href="/dashboard/billing/invoices#invoice-list">Ödemeyi tamamla</Link></Button>
      </div>
    );
  }
  if (subscription.plan !== "trial") return null;
  const end = subscription.trialEndsAt ? new Date(subscription.trialEndsAt).getTime() : NaN;
  const daysLeft = Number.isNaN(end) ? null : Math.ceil((end - now) / 86_400_000);
  const expired = subscription.status === "trial_expired" || (daysLeft !== null && daysLeft <= 0);
  const quotaOut = subscription.aiQuota > 0 && subscription.aiUsed >= subscription.aiQuota;
  if (!expired && !quotaOut && (daysLeft === null || daysLeft > 3)) return null;
  const title = expired ? "Deneme süreniz doldu" : quotaOut ? "Deneme AI yanıt hakkınız doldu" : `Denemenizin bitmesine ${daysLeft} gün kaldı`;
  const body = expired || quotaOut ? "AI yanıtları durdu; verileriniz ve ayarlarınız korunuyor. Paket seçtiğiniz an kaldığınız yerden devam edersiniz." : "Kesinti yaşamamak için şimdi paket seçin; ödeme tamamlanınca haklar hemen açılır.";
  return (
    <div className={`${styles.notice} ${expired || quotaOut ? styles.warning : styles.info}`} role="status">
      <CreditCard size={16} aria-hidden="true" />
      <span><strong>{title}</strong>{body}</span>
      <Button asChild size="sm"><Link href="/dashboard/billing#subscription">Paket seç</Link></Button>
    </div>
  );
}

export function PlatformNotices() {
  const subscription = useSubscription();
  const platform = subscription.platform;
  const [dismissed, setDismissed] = useState<string[]>([]);
  useEffect(() => { const frame = window.requestAnimationFrame(() => setDismissed(readDismissed())); return () => window.cancelAnimationFrame(frame); }, []);
  if (!platform) return <div className={styles.stack} aria-label="Hesap bildirimleri"><BillingNotice subscription={subscription} /></div>;
  const announcements = platform.announcements.filter((item) => !dismissed.includes(item.id));
  const dismiss = (id: string) => {
    const next = [...dismissed, id].slice(-50);
    setDismissed(next);
    try { window.localStorage.setItem(DISMISSED_KEY, JSON.stringify(next)); } catch { /* yalnız bu oturum */ }
  };
  return (
    <div className={styles.stack} aria-label="Platform bildirimleri">
      <BillingNotice subscription={subscription} />
      {platform.maintenance.on ? (
        <p className={`${styles.notice} ${styles.warning}`} role="status"><Wrench size={16} aria-hidden="true" /><span><strong>Bakım çalışması</strong>{platform.maintenance.message} Bu sürede değişiklikler kaydedilmez; verileriniz görüntülenebilir.</span></p>
      ) : null}
      {platform.incidents.map((incident) => (
        <p key={incident.id} className={`${styles.notice} ${incident.impact === "minor" ? styles.info : styles.warning}`} role="status">
          <AlertTriangle size={16} aria-hidden="true" />
          <span><strong>{incident.title} · {STATUS_LABEL[incident.status] ?? incident.status}</strong>{incident.update} <a href="/status">Durum sayfası</a></span>
        </p>
      ))}
      {announcements.map((item) => (
        <div key={item.id} className={`${styles.notice} ${item.level === "critical" ? styles.danger : item.level === "warning" ? styles.warning : styles.info}`} role="note">
          {item.level === "info" ? <Megaphone size={16} aria-hidden="true" /> : <Info size={16} aria-hidden="true" />}
          <span><strong>{item.title}</strong>{item.body}</span>
          <Button type="button" variant="ghost" size="icon" className={styles.close} aria-label={`${item.title} duyurusunu kapat`} onClick={() => dismiss(item.id)}><X size={16} aria-hidden="true" /></Button>
        </div>
      ))}
    </div>
  );
}
