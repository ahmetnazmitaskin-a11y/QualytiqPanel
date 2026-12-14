/* Bildirim merkezi tarayıcı demosu.
   Kaynak: Qualytiq MDS v3.9 · 3.7.1 öncelik seviyeleri (Bilgi, Uyarı, Kritik, Acil), 3.7.4 In-App bildirim
   merkezi (okundu/okunmadı, filtreleme, geçmiş, ilgili kayda geçiş) ve 3.7.5 bildirim türleri.
   Kayıtlar lib/live-data.ts tarafından son 7 günün yorum olaylarından (yeni, riskli, taslak hazır, otomatik yayın) üretilir. */

export type NotificationPriority = "info" | "warning" | "critical" | "emergency";
export type NotificationCategory = "reviews" | "ai" | "publishing" | "integration" | "billing" | "team" | "security" | "reports";
export type NotificationChannel = "in-app" | "email" | "push";
export type NotificationGroup = "Bugün" | "Dün" | "Bu hafta";

export type NotificationItem = {
  id: number;
  title: string;
  message: string;
  time: string;
  group: NotificationGroup;
  priority: NotificationPriority;
  category: NotificationCategory;
  /** Bildirimden açılan kayıt; yorum bildirimleri AI Yanıtlar'da ilgili yorumu açar. */
  href: string;
  actionLabel: string;
  reviewId?: number;
  branch?: string;
  source?: string;
  channels: readonly NotificationChannel[];
  initiallyUnread?: boolean;
};

export const notificationPriorityMeta: Record<NotificationPriority, { label: string; description: string; order: number }> = {
  emergency: { label: "Acil", description: "Güvenliği veya operasyonu doğrudan etkiler", order: 0 },
  critical: { label: "Kritik", description: "Kısa sürede müdahale gerekir", order: 1 },
  warning: { label: "Uyarı", description: "Yakın zamanda dikkat edilmeli", order: 2 },
  info: { label: "Bilgi", description: "Acil işlem gerektirmez", order: 3 },
};

export const notificationCategoryMeta: Record<NotificationCategory, { label: string }> = {
  reviews: { label: "Yorumlar" },
  ai: { label: "AI" },
  publishing: { label: "Yayın" },
  integration: { label: "Entegrasyon" },
  billing: { label: "Abonelik" },
  team: { label: "Ekip" },
  security: { label: "Güvenlik" },
  reports: { label: "Raporlar" },
};

export const notificationChannelLabel: Record<NotificationChannel, string> = {
  "in-app": "Uygulama içi",
  email: "E-posta",
  push: "Push",
};

export const notificationItems: readonly NotificationItem[] = [];

/** İlk yüklemede okunmamış sayılan bildirimler. */
export const initialUnreadNotificationIds: number[] = notificationItems.filter((item) => item.initiallyUnread).map((item) => item.id);
