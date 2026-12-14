/*
 * Ekip bildirim kuralları — tek kaynak. Şirket ayarları › Ekip bildirimleri bu olay ve rol gruplarını düzenler,
 * bildirim merkezi (lib/live-data.ts) aynı kurallarla bildirimleri üretir ve süzer. Yalnız gerçekten üretilen
 * olaylar listelenir. E-posta sütunu sunucuda lib/notifications/server.ts ile gönderilir; push servisi bağlanana kadar kapalıdır.
 */

export const NOTIFICATION_CHANNELS = ["Uygulama içi", "E-posta", "Push"] as const;
/** Gönderimi henüz bağlı olmayan kanallar (push). */
export const UNAVAILABLE_CHANNELS = new Set([2]);

export type NotificationEventId = "newReview" | "lowScore" | "risky" | "aiReady" | "published" | "overdue" | "limit" | "integration";

export const NOTIFICATION_EVENTS: { id: NotificationEventId; label: string; priority: "Bilgi" | "Uyarı" | "Kritik"; group: number; defaults: [boolean, boolean, boolean] }[] = [
  { id: "newReview", label: "Yeni yorum", priority: "Bilgi", group: 1, defaults: [true, false, false] },
  { id: "lowScore", label: "Düşük puanlı yorum", priority: "Uyarı", group: 0, defaults: [true, true, false] },
  { id: "risky", label: "Riskli veya kritik yorum", priority: "Kritik", group: 0, defaults: [true, true, false] },
  { id: "aiReady", label: "AI taslağı hazır", priority: "Bilgi", group: 1, defaults: [true, false, false] },
  { id: "published", label: "Yanıt otomatik yayımlandı", priority: "Bilgi", group: 1, defaults: [true, false, false] },
  { id: "overdue", label: "Yanıt süresi hedefi aşıldı", priority: "Uyarı", group: 1, defaults: [true, false, false] },
  { id: "limit", label: "AI hakkı uyarı eşiği", priority: "Uyarı", group: 2, defaults: [true, true, false] },
  { id: "integration", label: "Entegrasyon hatası", priority: "Kritik", group: 2, defaults: [true, true, false] },
];

export const NOTIFICATION_ROLES = ["Owner", "Admin", "Manager", "Viewer"] as const;
export const NOTIFICATION_ROLE_GROUPS: { label: string; defaults: [boolean, boolean, boolean, boolean] }[] = [
  { label: "Kritik yorum ve risk", defaults: [true, true, true, false] },
  { label: "Operasyon (yeni yorum, AI, yanıt süresi)", defaults: [true, true, true, false] },
  { label: "Abonelik ve entegrasyon", defaults: [true, true, false, false] },
];

/** Kayıt anahtarları: channels (olay × kanal, NOTIFICATION_EVENTS sırası), roleGroups (grup × rol). */
export type NotificationSettings = { channels?: boolean[][]; roleGroups?: boolean[][]; quietFrom?: string; quietTo?: string };

const cell = (rows: boolean[][] | undefined, row: number, col: number, fallback: boolean) => (Array.isArray(rows?.[row]) && typeof rows[row][col] === "boolean" ? rows[row][col] : fallback);

/** Olay uygulama içinde gösterilir mi: olay × kanal matrisi ve kullanıcının rol grubu birlikte (özel roller hazır rol gibi değil, Manager satırını izler). */
export function notificationAllowed(settings: NotificationSettings | undefined, event: NotificationEventId, role: string) {
  const index = NOTIFICATION_EVENTS.findIndex((item) => item.id === event);
  if (index < 0) return true;
  const definition = NOTIFICATION_EVENTS[index];
  if (!cell(settings?.channels, index, 0, definition.defaults[0])) return false;
  const roleIndex = Math.max(0, (NOTIFICATION_ROLES as readonly string[]).indexOf(role) >= 0 ? (NOTIFICATION_ROLES as readonly string[]).indexOf(role) : 2);
  return cell(settings?.roleGroups, definition.group, roleIndex, NOTIFICATION_ROLE_GROUPS[definition.group].defaults[roleIndex]);
}

/** Sessiz saat aralığında mı (gece yarısını aşan aralık desteklenir). */
export function inQuietHours(enabled: boolean | undefined, from = "22:00", to = "08:00", now = new Date()) {
  if (!enabled) return false;
  const minutes = now.getHours() * 60 + now.getMinutes();
  const [fh, fm] = from.split(":").map(Number);
  const [th, tm] = to.split(":").map(Number);
  const start = fh * 60 + (fm || 0);
  const end = th * 60 + (tm || 0);
  return start <= end ? minutes >= start && minutes < end : minutes >= start || minutes < end;
}
