import { tickCampaigns } from "@/lib/admin/server/engage";
import { tickCompetitors } from "@/lib/competitor-server";
import { tickIntegrations } from "@/lib/integrations/server";
import { tickAllQueues } from "@/lib/reviews/pipeline";
import { tickReportSchedules } from "@/lib/reviews/reports";
import { reviewDb } from "@/lib/reviews/server";
import { cleanupDemoRuns } from "@/lib/demo-engine/server";
import { pruneRateLimits } from "@/lib/security/rate-limit";
import { applyPendingPlanChanges, renewWalletPlans } from "@/lib/billing/paddle";
import { settleWallet } from "@/lib/billing/wallet-server";

/*
 * Zamanlanmış işler — tek giriş. Cloudflare Cron Trigger (worker/index.ts › scheduled, vite.config.ts › triggers) her dakika çağırır;
 * barındırma ortamı cron desteklemiyorsa dış zamanlayıcı (ör. cron-job.org) `/api/cron` ucunu CRON_SECRET ile çağırır.
 * Her iş kendi hatasını yutar: biri başarısız olursa diğerleri yine çalışır.
 */

export async function runScheduledTasks() {
  const d1 = await reviewDb();
  const tasks: [string, () => Promise<unknown>][] = [
    ["queues", tickAllQueues],
    ["reports", tickReportSchedules],
    ["competitors", () => tickCompetitors(d1)],
    ["integrations", tickIntegrations],
    ["campaigns", () => tickCampaigns(d1)],
    ["demo-cleanup", () => cleanupDemoRuns(d1)],
    ["rate-limit-cleanup", () => pruneRateLimits(d1)],
    // Dönem sonunda uygulanacak paket düşürmeleri yenilemeden hemen önce Paddle'a işlenir.
    ["billing-pending-changes", () => applyPendingPlanChanges(d1)],
    // Cüzdan: bekleyen davet ödüllerini kesinleştir, süresi dolan hediye krediyi kapat, cüzdanla ödenen paketleri yenile.
    ["wallet-settle", () => settleWallet(d1)],
    ["wallet-renewals", () => renewWalletPlans(d1)],
    // Güvenlik kayıtlarının bayatları (müşteri oturumları ve tek kullanımlık kodlar dahil): giriş denemeleri 90 gün (güvenlik grafiği en çok 30 gün geriye bakar), süresi dolmuş
    // ya da kapatılmış yönetici oturumları 90 gün sonra, süresi geçmiş iki adımlı giriş adımları hemen silinir.
    ["security-cleanup", async () => {
      const now = new Date();
      const cutoff = new Date(now.getTime() - 90 * 86_400_000).toISOString();
      const yearAgo = new Date(now.getTime() - 365 * 86_400_000).toISOString();
      await d1.batch([
        d1.prepare("DELETE FROM admin_login_attempts WHERE created_at < ?").bind(cutoff),
        d1.prepare("DELETE FROM admin_sessions WHERE expires_at < ? OR (revoked_at IS NOT NULL AND revoked_at < ?)").bind(cutoff, cutoff),
        d1.prepare("DELETE FROM login_challenges WHERE expires_at < ?").bind(now.toISOString()),
        // Mutlak ömrü (90 gün) dolmuş müşteri oturumları istek gelmese de silinir; süresi 90 günden önce dolmuş tek kullanımlık kodlar da.
        d1.prepare("DELETE FROM customer_clients WHERE created_at < ?").bind(cutoff),
        d1.prepare("DELETE FROM access_codes WHERE expires_at < ?").bind(cutoff),
        // Kullanıcı oturum listesi: kapatılmış ya da 90 gündür görülmemiş kayıtlar (IP/cihaz) silinir.
        d1.prepare("DELETE FROM user_sessions WHERE (revoked_at IS NOT NULL AND revoked_at < ?) OR last_seen_at < ?").bind(cutoff, cutoff),
        // Giriş geçmişi (IP/cihaz) ve e-posta gönderim kaydı bir yıl saklanır (KVKK: amaçla sınırlı saklama).
        d1.prepare("DELETE FROM user_logins WHERE created_at < ?").bind(yearAgo),
        d1.prepare("DELETE FROM email_log WHERE created_at < ?").bind(yearAgo),
      ]);
    }],
    // Site ziyaret kayıtları 400 günden sonra silinir (yıllık karşılaştırma için 13 ay yeter).
    ["site-visits-cleanup", async () => { await d1.prepare("DELETE FROM site_pageviews WHERE day < ?").bind(new Date(Date.now() - 400 * 86_400_000).toISOString().slice(0, 10)).run(); }],
    // Çerez kararları 400 gün (onayın kanıtı), oturum kayıtları ve ekran olayları 30 gün saklanır.
    ["site-consent-cleanup", async () => { await d1.prepare("DELETE FROM site_consents WHERE day < ?").bind(new Date(Date.now() - 400 * 86_400_000).toISOString().slice(0, 10)).run(); }],
    ["site-sessions-cleanup", async () => {
      const cutoff = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
      await d1.prepare("DELETE FROM site_session_chunks WHERE session_id IN (SELECT id FROM site_sessions WHERE day < ?)").bind(cutoff).run();
      await d1.prepare("DELETE FROM site_sessions WHERE day < ?").bind(cutoff).run();
    }],
  ];
  const results: Record<string, string> = {};
  await Promise.all(tasks.map(async ([name, task]) => {
    try { await task(); results[name] = "ok"; } catch (error) { results[name] = error instanceof Error ? error.message.slice(0, 160) : "hata"; console.error(`[scheduled] ${name}`, error); }
  }));
  return results;
}
