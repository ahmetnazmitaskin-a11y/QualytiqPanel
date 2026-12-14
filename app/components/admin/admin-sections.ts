/* /admin bölüm anahtarları: istemci menüsü ve sunucu rotası (bilinmeyen adres → 404) aynı listeyi kullanır. */
export const ADMIN_SECTION_KEYS = ["overview", "organizations", "health", "users", "revenue", "invoices", "coupons", "referrals", "wallets", "wallet-coupons", "tax-rates", "tasks", "ai", "integrations", "tickets", "announcements", "campaigns", "templates", "leads", "flags", "compliance", "security", "audit", "status", "settings", "admins", "demo", "ai-lab", "policy", "reply-audit", "site", "site-pages", "site-help", "site-consent", "site-sessions", "site-settings"] as const;
export type AdminSectionKey = (typeof ADMIN_SECTION_KEYS)[number];

export const isAdminSection = (value: string | undefined): value is AdminSectionKey => ADMIN_SECTION_KEYS.includes(value as AdminSectionKey);
