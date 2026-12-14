import { appUrl, type D1Like } from "@/lib/admin/server/runtime";
import { firstName, sendEmail, sendTemplate } from "@/lib/email/server";
import { NOTIFICATION_EVENTS, NOTIFICATION_ROLES, NOTIFICATION_ROLE_GROUPS, inQuietHours, type NotificationEventId, type NotificationSettings } from "@/lib/notification-rules";
import { dispatchOutbound } from "@/lib/integrations/outbound";
import { requestOrigin } from "@/lib/runtime-context";

/*
 * E-posta bildirimleri (yalnız sunucu). Ekip kuralı (Şirket ayarları › Ekip bildirimleri: olay × E-posta sütunu ve rol grupları)
 * kimin alacağını belirler; kişisel tercih (Hesabım › Bildirimler: kategori × E-posta, sessiz saatler) yalnız daraltır.
 * Kritik olaylar (risky, integration) sessiz saatlerde de gönderilir. Şube kapsamı olan kullanıcı yalnız kendi şubesinin yorumlarını alır.
 */

/** Olay → kişisel bildirim kategorisi (lib/account-store.ts › AccountNotificationCategory). */
const CATEGORY: Record<NotificationEventId, string> = {
  newReview: "reviews", lowScore: "reviews", risky: "reviews", overdue: "reviews", aiReady: "ai", published: "publishing", limit: "billing", integration: "integration",
};
const CRITICAL = new Set<NotificationEventId>(["risky", "integration"]);

const cell = (rows: boolean[][] | undefined, row: number, col: number, fallback: boolean) => (Array.isArray(rows?.[row]) && typeof rows[row][col] === "boolean" ? rows[row][col] : fallback);

/** Ekip kuralı: olay e-postayla gönderilir mi ve hangi roller alır. */
export function teamEmailRoles(settings: NotificationSettings | undefined, event: NotificationEventId) {
  const index = NOTIFICATION_EVENTS.findIndex((item) => item.id === event);
  const definition = NOTIFICATION_EVENTS[index];
  if (!definition || !cell(settings?.channels, index, 1, definition.defaults[1])) return [];
  return NOTIFICATION_ROLES.filter((_, roleIndex) => cell(settings?.roleGroups, definition.group, roleIndex, NOTIFICATION_ROLE_GROUPS[definition.group].defaults[roleIndex]));
}

function localNow(timeZone: string | undefined) {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone: timeZone || "Europe/Istanbul", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
    const value = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
    const date = new Date();
    date.setHours(value("hour"), value("minute"), 0, 0);
    return date;
  } catch {
    return new Date();
  }
}

type Recipient = { email: string; name: string; role: string; branch_scope: string | null; preferences: string };

/** Olayın e-posta alıcıları (ekip kuralı ∩ kişisel tercih ∩ şube kapsamı ∩ sessiz saat). */
export async function emailRecipients(d1: D1Like, orgId: string, event: NotificationEventId, branch?: string) {
  const settingsRow = await d1.prepare("SELECT settings FROM org_settings WHERE org_id = ?").bind(orgId).first<{ settings: string }>();
  let notifications: NotificationSettings | undefined;
  try { notifications = (JSON.parse(settingsRow?.settings ?? "{}") as { notifications?: NotificationSettings }).notifications; } catch { notifications = undefined; }
  const roles = teamEmailRoles(notifications, event);
  if (!roles.length) return [];
  const users = (await d1.prepare("SELECT email, name, role, branch_scope, preferences FROM platform_users WHERE org_id = ? AND status = 'active'").bind(orgId).all<Recipient>()).results;
  return users.filter((user) => {
    // Özel roller bildirimlerde Manager satırını izler (lib/notification-rules.ts ile aynı kural).
    const role = (NOTIFICATION_ROLES as readonly string[]).includes(user.role) ? user.role : "Manager";
    if (!(roles as readonly string[]).includes(role)) return false;
    if (branch && user.branch_scope && user.role !== "Owner") {
      try { const scope = JSON.parse(user.branch_scope); if (Array.isArray(scope) && scope.length && !scope.includes(branch)) return false; } catch { /* kapsam okunamazsa tüm şubeler */ }
    }
    let prefs: { notifications?: { channels?: Record<string, boolean[]>; quietHours?: { enabled?: boolean; from?: string; to?: string } }; preferences?: { timeZone?: string } } = {};
    try { prefs = JSON.parse(user.preferences || "{}"); } catch { prefs = {}; }
    const personal = prefs.notifications?.channels?.[CATEGORY[event]];
    if (Array.isArray(personal) && personal[1] === false) return false;
    const quiet = prefs.notifications?.quietHours;
    if (!CRITICAL.has(event) && quiet && inQuietHours(quiet.enabled, quiet.from, quiet.to, localNow(prefs.preferences?.timeZone))) return false;
    return true;
  });
}

const reviewUrl = async (reviewId: number) => `${await appUrl(requestOrigin())}/dashboard/reviews?review=${reviewId}`;

/** Yorum olayı e-postası (yeni/düşük puan/riskli/taslak hazır/otomatik yayın). Hata akışı durdurmaz. */
export async function notifyReview(d1: D1Like, orgId: string, reviewId: number, event: NotificationEventId) {
  try {
    const review = await d1.prepare("SELECT platform, branch, author, rating, text, risk_category FROM reviews WHERE id = ? AND org_id = ?").bind(reviewId, orgId)
      .first<{ platform: string; branch: string; author: string; rating: number; text: string; risk_category: string | null }>();
    if (!review) return;
    // Slack/Zapier e-posta kuralından bağımsızdır: bağlıysa olay her durumda iletilir.
    await dispatchOutbound(d1, orgId, event, { review: { id: reviewId, platform: review.platform, branch: review.branch, author: review.author, rating: review.rating, text: review.text } });
    const recipients = await emailRecipients(d1, orgId, event, review.branch);
    if (!recipients.length) return;
    const url = await reviewUrl(reviewId);
    const excerpt = review.text.length > 280 ? `${review.text.slice(0, 277)}…` : review.text || "(metinsiz değerlendirme)";
    if (event === "risky") {
      await sendTemplate(d1, "critical_review", recipients.map((user) => user.email), { branch_name: review.branch, platform: review.platform, rating: review.rating, review_excerpt: excerpt, review_url: url }, { orgId });
      return;
    }
    const subject = {
      newReview: `Yeni ${review.rating}★ yorum · ${review.branch}`, lowScore: `Düşük puanlı yorum: ${review.rating}★ · ${review.branch}`, aiReady: `AI yanıt taslağı onayınızı bekliyor · ${review.branch}`,
      published: `Yanıt otomatik yayımlandı · ${review.branch}`, overdue: `Yanıt süresi hedefi aşıldı · ${review.branch}`,
    }[event as "newReview"] ?? `Yorum bildirimi · ${review.branch}`;
    for (const user of recipients) {
      await sendEmail(d1, {
        to: user.email, orgId, template: `notify:${event}`, subject,
        text: `Merhaba ${firstName(user.name)},\n\n${review.platform} · ${review.branch} · ${review.author} (${review.rating}★):\n\n“${excerpt}”\n\nYorumu aç: ${url}\n\nBu bildirimi Hesabım › Bildirimler'den kapatabilirsiniz.`,
      });
    }
  } catch (error) {
    console.error("[notify]", error);
  }
}

/** İşletme düzeyi olay e-postası (AI hakkı eşiği, entegrasyon hatası). */
export async function notifyOrg(d1: D1Like, orgId: string, event: "limit" | "integration", subject: string, body: string) {
  try {
    await dispatchOutbound(d1, orgId, event, { subject, body });
    const recipients = await emailRecipients(d1, orgId, event);
    for (const user of recipients) {
      await sendEmail(d1, { to: user.email, orgId, template: `notify:${event}`, subject, text: `Merhaba ${firstName(user.name)},\n\n${body}\n\nBu bildirimi Hesabım › Bildirimler'den kapatabilirsiniz.` });
    }
  } catch (error) {
    console.error("[notify]", error);
  }
}

/** AI hakkı %80 eşiğini bu tüketimle geçtiyse bir kez e-posta gönderir. */
export async function quotaThresholdCrossed(d1: D1Like, orgId: string, before: number, after: number, total: number) {
  if (!total || before / total >= 0.8 || after / total < 0.8) return;
  await notifyOrg(d1, orgId, "limit", "AI yanıt hakkınızın %80'i kullanıldı",
    `Bu dönem ${total} AI yanıt hakkınızın ${after} tanesi kullanıldı. Hak dolunca yeni taslak üretilmez; paketinizi Abonelik sayfasından yükseltebilirsiniz: ${await appUrl(requestOrigin())}/dashboard/billing`);
}
