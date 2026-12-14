import type { D1Like } from "./runtime";

/*
 * İlk kurulumda (plans tablosu boşken) yalnız ürün yapılandırmasını yazar: paketler (MDS v3.9), özellik
 * bayrakları ve sistem ayarları. Müşteri, fatura veya talep verisi üretmez; panel gerçek kayıtlarla dolar.
 */

type Row = Record<string, string | number | null>;

const PLAN_ROWS = [
  { key: "trial", name: "Free Trial", monthly_cents: 0, yearly_cents: 0, ai_quota: 10, businesses: 1, branches: 1, users: 1, extra_user_cents: 0, support_hours: null },
  { key: "starter", name: "Starter", monthly_cents: 1990, yearly_cents: 19900, ai_quota: 300, businesses: 1, branches: 1, users: 1, extra_user_cents: 490, support_hours: 48 },
  { key: "growth", name: "Growth", monthly_cents: 3990, yearly_cents: 39900, ai_quota: 750, businesses: 2, branches: 3, users: 3, extra_user_cents: 490, support_hours: 24 },
  { key: "pro", name: "Pro", monthly_cents: 5990, yearly_cents: 59900, ai_quota: 2000, businesses: 10, branches: 5, users: 10, extra_user_cents: 490, support_hours: 12 },
  { key: "enterprise", name: "Enterprise", monthly_cents: 0, yearly_cents: 0, ai_quota: 20000, businesses: 999, branches: 999, users: 999, extra_user_cents: 0, support_hours: 4 },
] as const;

const FLAGS = [
  ["live_support_chat", "Yardım merkezinde Qualytiq AI canlı destek sohbeti", 1, 100, "all"],
  ["ai_insights_v2", "AI İçgörüler yeni kart görünümü", 1, 100, "all"],
  ["competitor_benchmark", "AI Competitor Benchmark (rakip karşılaştırması)", 1, 100, "pro,enterprise"],
  ["excel_export", "Excel dışa aktarım (planlanan)", 0, 0, "enterprise"],
  ["google_play_integration", "Google Play Store entegrasyonu (Faz 1.5)", 0, 10, "all"],
  ["whatsapp_integration", "WhatsApp Business entegrasyonu (Faz 2)", 0, 0, "all"],
  ["sso_login", "Kurumsal tek oturum açma — SSO (planlanan)", 0, 0, "enterprise"],
  ["scheduled_reports", "Otomatik raporlar düzenleyicisi", 1, 50, "growth,pro,enterprise"],
] as const;

export const SETTINGS: [string, string][] = [
  ["maintenance_mode", "false"],
  ["maintenance_message", "Planlı bakım çalışması nedeniyle panel kısa bir süre erişilemeyecek."],
  ["maintenance_until", ""],
  ["site_maintenance_mode", "false"],
  ["site_maintenance_message", "Siteyi daha iyi hâle getirmek için kısa bir bakım çalışması yapıyoruz."],
  ["site_maintenance_until", ""],
  ["signup_open", "true"],
  // Sitedeki canlı deneme (lib/demo-engine/server.ts): aç/kapa ve platform geneli günlük tavan.
  ["demo_enabled", "true"],
  ["demo_daily_limit", "300"],
  ["trial_days", "14"],
  ["trial_ai_quota", "10"],
  ["ai_model", "gpt-6-luna"],
  ["ai_daily_request_limit", "0"],
  // gpt-6-luna standart fiyatı (USD / 1M token); flex katmanı yarı fiyattır. OpenAI fiyat değiştirirse Ayarlar'dan güncellenir.
  ["ai_price_input_per_mtok", "0.10"],
  ["ai_price_cached_per_mtok", "0.01"],
  ["ai_price_output_per_mtok", "0.50"],
  ["ai_service_tier", "default"],
  // Tek model, görev başına reasoning effort (none < low < medium < high).
  ["ai_effort_analysis", "low"],
  ["ai_effort_reply", "high"],
  ["ai_effort_reply_fast", "low"],
  ["ai_effort_reply_complex", "high"],
  ["ai_effort_quality", "high"],
  ["ai_effort_humanize", "none"],
  ["ai_effort_insights", "high"],
  ["ai_effort_report", "high"],
  ["ai_effort_sample", "none"],
  ["ai_effort_assistant", "low"],
  // AI Yanıt Karar Politikası eşikleri (lib/reviews/policy.ts › DEFAULT_THRESHOLDS); Faz 0 verisiyle kalibre edilir.
  ["policy_conf_block", "0.60"],
  ["policy_conf_auto", "0.85"],
  ["policy_lang_block", "0.60"],
  ["policy_lang_auto", "0.90"],
  ["policy_quality_auto", "0.80"],
  ["policy_spam_block", "0.80"],
  ["policy_spam_draft", "0.50"],
  ["policy_learning_min", "20"],
  ["policy_edit_rate_max", "0.20"],
  ["policy_auto_per_hour", "10"],
  ["policy_fast_max_chars", "200"],
  ["policy_long_chars", "600"],
  ["policy_crisis_enabled", "0"],
  ["policy_crisis_count", "10"],
  ["policy_crisis_window_min", "120"],
  // Tanıtım sitesi (lib/site/settings.ts, /admin › Site › Site ayarları).
  ["site_banner_enabled", "false"],
  ["site_banner_text", ""],
  ["site_banner_link", ""],
  ["site_banner_link_label", ""],
  ["site_banner_tone", "info"],
  ["site_qubi_enabled", "true"],
  ["site_contact_enabled", "true"],
  ["site_analytics_enabled", "true"],
  ["site_replay_enabled", "true"],
  ["support_email", "destek@qualytiq.com"],
  ["admin_session_hours", "12"],
  ["login_max_attempts", "5"],
  ["admin_require_2fa", "false"],
  ["admin_idle_minutes", "0"],
];

export async function seedPlatform(d1: D1Like, createdBy: string) {
  const nowIso = new Date().toISOString();
  const rows: [table: string, row: Row][] = [];
  const add = (table: string, row: Row) => rows.push([table, row]);

  for (const plan of PLAN_ROWS) add("plans", { ...plan, active: 1, updated_at: nowIso });
  for (const [key, description, enabled, rollout, plans] of FLAGS) add("feature_flags", { key, description, enabled, rollout, plans, updated_at: nowIso, updated_by: createdBy });
  for (const [key, value] of SETTINGS) add("system_settings", { key, value, updated_at: nowIso, updated_by: createdBy });
  add("admin_audit_log", { id: "aud_setup", admin_id: null, admin_email: createdBy, action: "system.setup", target_type: "system", target_id: null, summary: "Platform yönetimi kuruldu (paketler, bayraklar, sistem ayarları)", detail: null, ip: null, created_at: nowIso });

  const statements = rows.map(([table, row]) => {
    const columns = Object.keys(row);
    return d1.prepare(`INSERT OR IGNORE INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`).bind(...columns.map((column) => row[column]));
  });
  for (let offset = 0; offset < statements.length; offset += 90) await d1.batch(statements.slice(offset, offset + 90));
  return rows.length;
}

/** Sonradan eklenen sistem ayarlarını mevcut kurulumlara da yazar (var olan değerlere dokunmaz). */
export async function ensureSettings(d1: D1Like) {
  const nowIso = new Date().toISOString();
  await d1.batch(SETTINGS.map(([key, value]) => d1.prepare("INSERT OR IGNORE INTO system_settings (key, value, updated_at, updated_by) VALUES (?, ?, ?, 'system')").bind(key, value, nowIso)));
}
