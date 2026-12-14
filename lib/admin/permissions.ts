/*
 * Platform yönetimi rolleri ve yetkileri. Sunucu her istekte bu tabloya göre karar verir;
 * arayüz yalnız görünürlük için aynı tabloyu okur (yetki kontrolü istemcide yapılmaz).
 * Bu dosya çalışma zamanı bağımlılığı içermez; testler doğrudan içe aktarır.
 */

export const ADMIN_ROLES = ["owner", "admin", "finance", "support", "viewer"] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

export const ADMIN_ROLE_LABELS: Record<AdminRole, string> = {
  owner: "Owner",
  admin: "Admin",
  finance: "Finans",
  support: "Destek",
  viewer: "Salt okunur",
};

export const ADMIN_PERMISSIONS = [
  "overview.read",
  "orgs.read", "orgs.write", "orgs.support", "orgs.delete",
  "users.read", "users.write", "users.support",
  "billing.read", "billing.write",
  "plans.read", "plans.write",
  "ai.read", "ai.write",
  "integrations.read", "integrations.write",
  "tickets.read", "tickets.write",
  "announcements.read", "announcements.write",
  "flags.read", "flags.write",
  "settings.read", "settings.write",
  "compliance.read", "compliance.write",
  "audit.read",
  "admins.read", "admins.write",
  "tasks.read", "tasks.write",
  "comms.read", "comms.write",
  "status.read", "status.write",
  "security.read", "security.write",
  "site.read", "site.write",
] as const;
export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];

const READ_ALL = ADMIN_PERMISSIONS.filter((permission) => permission.endsWith(".read"));

const ROLE_PERMISSIONS: Record<AdminRole, readonly AdminPermission[]> = {
  owner: ADMIN_PERMISSIONS,
  admin: ADMIN_PERMISSIONS.filter((permission) => permission !== "admins.write"),
  finance: [...READ_ALL.filter((permission) => permission !== "admins.read" && permission !== "security.read"), "billing.write", "plans.write", "tasks.write"],
  support: ["overview.read", "orgs.read", "orgs.support", "users.read", "users.support", "billing.read", "plans.read", "ai.read", "ai.write", "integrations.read", "integrations.write", "tickets.read", "tickets.write", "announcements.read", "flags.read", "compliance.read", "compliance.write", "audit.read", "tasks.read", "tasks.write", "comms.read", "status.read", "status.write", "site.read"],
  viewer: READ_ALL.filter((permission) => permission !== "admins.read" && permission !== "security.read"),
};

export function isAdminRole(value: unknown): value is AdminRole {
  return typeof value === "string" && (ADMIN_ROLES as readonly string[]).includes(value);
}

export function can(role: AdminRole, permission: AdminPermission) {
  return ROLE_PERMISSIONS[role].includes(permission);
}

/** Bir izne sahip rollerin okunur listesi ("Owner, Admin veya Destek"); salt okunur notlarda izin kodu yerine kullanılır. */
export function rolesWith(permission: AdminPermission) {
  const labels = ADMIN_ROLES.filter((role) => can(role, permission)).map((role) => ADMIN_ROLE_LABELS[role]);
  return labels.length > 1 ? `${labels.slice(0, -1).join(", ")} veya ${labels.at(-1)}` : labels[0] ?? "";
}

export function permissionsFor(role: AdminRole): AdminPermission[] {
  return [...ROLE_PERMISSIONS[role]];
}

/* ------------------------------------------------------------ Etiketler */

export const PLAN_KEYS = ["trial", "starter", "growth", "pro", "enterprise"] as const;
export type PlanKey = (typeof PLAN_KEYS)[number];
export const PLAN_LABELS: Record<PlanKey, string> = { trial: "Free Trial", starter: "Starter", growth: "Growth", pro: "Pro", enterprise: "Enterprise" };

export const ORG_STATUSES = ["trial", "active", "past_due", "suspended", "cancelled", "deleted"] as const;
export type OrgStatus = (typeof ORG_STATUSES)[number];
export const ORG_STATUS_LABELS: Record<OrgStatus, string> = { trial: "Deneme", active: "Aktif", past_due: "Ödeme gecikti", suspended: "Askıda", cancelled: "İptal edildi", deleted: "Silindi" };

export const INVOICE_STATUS_LABELS: Record<string, string> = { paid: "Ödendi", pending: "Bekliyor", failed: "Başarısız", refunded: "İade edildi", void: "Geçersiz" };
export const TICKET_STATUS_LABELS: Record<string, string> = { open: "Açık", pending: "Müşteri bekleniyor", resolved: "Çözüldü", closed: "Kapandı" };
export const TICKET_CATEGORY_LABELS: Record<string, string> = { account: "Hesap ve giriş", billing: "Abonelik ve ödeme", integration: "Platform bağlantıları", ai: "AI yanıtları", reports: "Raporlar", bug: "Hata bildirimi", other: "Diğer" };
export const TICKET_PRIORITY_LABELS: Record<string, string> = { low: "Düşük", normal: "Normal", high: "Yüksek", urgent: "Acil" };
export const USER_STATUS_LABELS: Record<string, string> = { active: "Aktif", invited: "Davet edildi", suspended: "Askıda", deleted: "Silindi" };
export const DATA_REQUEST_TYPE_LABELS: Record<string, string> = { access: "Erişim", export: "Veri kopyası", delete: "Silme", correct: "Düzeltme" };
export const DATA_REQUEST_STATUS_LABELS: Record<string, string> = { received: "Alındı", in_progress: "İşleniyor", completed: "Tamamlandı", rejected: "Reddedildi" };
export const CONSENT_TYPE_LABELS: Record<string, string> = { terms: "Kullanım koşulları", marketing: "Pazarlama", transfer: "Yurt dışı aktarım", ai_notice: "AI şeffaflık" };

/* ---------------------------------------------------------- Doğrulayıcılar */

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Yönetici şifre kuralı: en az 12 karakter, harf ve rakam içerir. */
export function passwordProblem(password: string): string | null {
  if (password.length < 12) return "Şifre en az 12 karakter olmalı.";
  if (!/[a-zA-ZçğıöşüÇĞİÖŞÜ]/.test(password) || !/\d/.test(password)) return "Şifre harf ve rakam içermeli.";
  return null;
}

/** "39,90" veya "39.90" gibi USD girişini cent'e çevirir; geçersizse null. */
export function parseUsdToCents(value: string): number | null {
  const normalized = value.trim().replace(/\s/g, "").replace(",", ".");
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(normalized)) return null;
  return Math.round(Number(normalized) * 100);
}

export function formatUsd(cents: number) {
  return `${(cents / 100).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`;
}

/** Abonelik iptalinde seçilen kayıp nedeni; gelir analitiğinde gruplanır. */
export const CHURN_REASONS = ["price", "missing_feature", "low_usage", "competitor", "business_closed", "support", "other"] as const;
export const CHURN_REASON_LABELS: Record<(typeof CHURN_REASONS)[number], string> = { price: "Fiyat", missing_feature: "Eksik özellik", low_usage: "Düşük kullanım", competitor: "Rakibe geçiş", business_closed: "İşletme kapandı", support: "Destek memnuniyetsizliği", other: "Diğer" };
