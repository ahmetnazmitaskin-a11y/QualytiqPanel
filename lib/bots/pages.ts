/** Botların yönlendirebileceği sayfalar — sunucu araçları ve tarayıcı eylemleri ortak kullanır. */
export const NAVIGABLE_PAGES = {
  overview: "/dashboard",
  chat: "/dashboard/chat",
  reviews: "/dashboard/reviews",
  reviews_pending: "/dashboard/reviews/pending",
  reviews_manual: "/dashboard/reviews/manual-review",
  reviews_answered: "/dashboard/reviews/answered",
  reviews_archive: "/dashboard/reviews/archive",
  ai_replies: "/dashboard/ai",
  ai_insights: "/dashboard/ai/insights",
  ai_risk_quality: "/dashboard/ai/risks",
  analytics: "/dashboard/analytics",
  analytics_platforms: "/dashboard/analytics/platforms",
  analytics_branches: "/dashboard/branches/compare",
  analytics_topics: "/dashboard/ai/insights",
  reports: "/dashboard/reports",
  reports_brand: "/dashboard/reports?type=brand",
  reports_branches: "/dashboard/reports?type=branch",
  reports_archive: "/dashboard/reports/archive",
  reports_scheduled: "/dashboard/settings?tab=reports",
  branches: "/dashboard/branches",
  branches_compare: "/dashboard/branches/compare",
  branches_assignments: "/dashboard/team",
  branches_connections: "/dashboard/integration",
  team: "/dashboard/team",
  team_invitations: "/dashboard/team#invitations",
  team_roles: "/dashboard/team/roles",
  team_permissions: "/dashboard/team/permissions",
  integrations: "/dashboard/integration",
  integration_logs: "/dashboard/integration",
  billing: "/dashboard/billing",
  billing_usage: "/dashboard/billing/usage",
  billing_plans: "/dashboard/billing/plans",
  billing_payment_method: "/dashboard/billing/invoices#invoice-list",
  billing_invoices: "/dashboard/billing/invoices",
  billing_payments: "/dashboard/billing/invoices#payments",
  billing_subscription: "/dashboard/billing#subscription",
  billing_enterprise: "/dashboard/billing/enterprise",
  company_settings: "/dashboard/settings",
  settings_legal: "/dashboard/settings?tab=legal",
  settings_tone: "/dashboard/settings?tab=tone",
  settings_responses: "/dashboard/settings?tab=responses",
  settings_ai: "/dashboard/settings?tab=ai",
  settings_knowledge: "/dashboard/settings?tab=knowledge",
  settings_instructions: "/dashboard/settings?tab=instructions",
  settings_localization: "/dashboard/settings?tab=localization",
  settings_notifications: "/dashboard/settings?tab=notifications",
  settings_security: "/dashboard/settings?tab=security",
  settings_data: "/dashboard/settings?tab=data",
  audit: "/dashboard/audit",
  audit_security: "/dashboard/audit/security",
  account: "/account",
  account_workspaces: "/account/workspaces",
  account_security: "/account/security",
  account_activity: "/account/activity",
  account_notifications: "/account/notifications",
  account_language: "/account/language",
  account_appearance: "/account/appearance",
  account_privacy: "/account/privacy",
  help: "/help",
  legal: "/legal",
} as const;

export type NavigablePage = keyof typeof NAVIGABLE_PAGES;

/** Buton etiketi verilmezse kullanılan kısa ad. */
export const PAGE_LABELS: Record<NavigablePage, string> = {
  overview: "Ana sayfa", chat: "Qualytiq AI", reviews: "Yorumlar", reviews_pending: "Yanıt bekleyenler", reviews_manual: "İncelenecekler",
  reviews_answered: "Yanıtlananlar", reviews_archive: "Yorum arşivi", ai_replies: "AI Yanıtlar", ai_insights: "AI İçgörüler",
  ai_risk_quality: "Risk & Kalite", analytics: "Analizler", analytics_platforms: "Platform analizi", analytics_branches: "Şube analizi",
  analytics_topics: "Konu & duygu", reports: "Rapor oluştur", reports_brand: "Marka raporları", reports_branches: "Şube raporları",
  reports_archive: "Rapor arşivi", reports_scheduled: "Otomatik raporlar", branches: "Şubeler", branches_compare: "Şube karşılaştırma",
  branches_assignments: "Kullanıcı atamaları", branches_connections: "Şube bağlantıları", team: "Ekip", team_invitations: "Davetler",
  team_roles: "Roller", team_permissions: "İzinler", integrations: "Entegrasyonlar", integration_logs: "Entegrasyon kayıtları",
  billing: "Abonelik & Faturalandırma", billing_usage: "Kullanım & limitler", billing_plans: "Planlar", billing_payment_method: "Faturalar ve ödeme",
  billing_invoices: "Faturalar", billing_payments: "Ödeme geçmişi", billing_subscription: "Abonelik değişiklikleri", billing_enterprise: "Enterprise",
  company_settings: "Şirket ayarları", settings_legal: "Yasal ve fatura bilgileri", settings_tone: "Marka tonu", settings_responses: "Yanıt tercihleri",
  settings_ai: "AI kuralları", settings_knowledge: "Bilgi bankası", settings_instructions: "Özel talimatlar", settings_localization: "Dil ve bölge",
  settings_notifications: "Ekip bildirimleri", settings_security: "Güvenlik politikası", settings_data: "Veri ve gizlilik", audit: "Denetim kayıtları",
  audit_security: "Güvenlik olayları", account: "Hesabım", account_workspaces: "İşletmelerim", account_security: "Hesap güvenliği",
  account_activity: "Hesap etkinliği", account_notifications: "Kişisel bildirimler", account_language: "Dil ve bölge (kişisel)",
  account_appearance: "Görünüm", account_privacy: "Gizlilik ve veriler", help: "Yardım merkezi", legal: "Yasal metinler",
};

/** Yanıt altındaki yönlendirme butonu. Hedef: sayfa anahtarı veya "help:<makale>". */
export type BotLink = { label: string; href: string };

/** "/dashboard/billing/plans" gibi bir yolu sayfa anahtarına çevirir (rehber eylemleri için). */
export function pageKeyForPath(path: string): NavigablePage | undefined {
  return (Object.keys(NAVIGABLE_PAGES) as NavigablePage[]).find((key) => NAVIGABLE_PAGES[key] === path);
}

export function isNavigablePage(value: unknown): value is NavigablePage {
  return typeof value === "string" && Object.hasOwn(NAVIGABLE_PAGES, value);
}
