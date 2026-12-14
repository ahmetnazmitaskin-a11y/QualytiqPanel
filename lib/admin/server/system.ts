/// <reference types="vite/client" />
import { ipMatches, isValidIpRule } from "@/lib/admin/health";
import { providerLabel } from "@/lib/admin/labels";
import { setting, type AdminContext } from "./auth";
import { invalidateIpRules } from "./ip-rules";
import { all, audit, bad, daysAgo, first, mustFind, oneOf, run, str, type Input, type Route } from "./http";
import { readMaintenance } from "@/lib/maintenance";
import { healthSql } from "./integration-health";
import { newId, nowIso, readSecret } from "./runtime";

/*
 * Sistem durumu (canlı kontroller, olaylar), güvenlik analizi ve yönetici girişine uygulanan IP kuralları.
 */

const migrationFiles = Object.keys(import.meta.glob("/drizzle/*.sql", { query: "?raw", import: "default", eager: true })).map((path) => path.split("/").pop() ?? path).sort();

const TABLES = ["organizations", "platform_users", "invoices", "mrr_events", "support_tickets", "ticket_messages", "integration_connections", "ai_usage_daily", "consent_records", "admin_audit_log", "admin_sessions", "org_notes", "admin_tasks", "campaigns", "coupons", "incidents"] as const;

type ComponentState = "operational" | "degraded" | "down" | "not_configured";
type Live = { state: ComponentState; detail: string };

/** Dış servise kısa, yan etkisiz bir istek: 4 sn içinde yanıt yoksa ulaşılamıyor sayılır. */
async function ping(url: string, init: RequestInit) {
  try {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(4000) });
    const body = await response.json().catch(() => null) as Record<string, unknown> | null;
    return { status: response.status, body };
  } catch (error) {
    return { status: 0, body: null, error: error instanceof Error ? error.message : String(error) };
  }
}

/** OpenRouter: anahtarın geçerliliği ve kalan kredi (yanıt motoru ve Qubi bu anahtarla çalışır). */
async function openRouterLive(key: string | null | undefined, openAi: string | null | undefined, model: string | undefined): Promise<Live> {
  if (!key) return openAi ? { state: "degraded", detail: "OpenRouter anahtarı yok; OpenAI yedek anahtarıyla çalışıyor" } : { state: "down", detail: "OPENROUTER_API_KEY tanımlı değil; AI yanıt ve Qubi çalışmaz" };
  const result = await ping("https://openrouter.ai/api/v1/key", { headers: { authorization: `Bearer ${key}` } });
  if (result.status === 0) return { state: "degraded", detail: "OpenRouter'a ulaşılamadı (zaman aşımı veya ağ hatası)" };
  if (result.status === 401 || result.status === 403) return { state: "down", detail: "OpenRouter anahtarı geçersiz veya iptal edilmiş" };
  if (result.status !== 200) return { state: "degraded", detail: `OpenRouter beklenmeyen yanıt verdi (HTTP ${result.status})` };
  const data = (result.body?.data ?? {}) as { limit_remaining?: number | null; usage?: number };
  if (typeof data.limit_remaining === "number" && data.limit_remaining <= 0) return { state: "down", detail: "Anahtarın harcama sınırı doldu; AI yanıtları üretilemiyor" };
  // Hesap bakiyesi: anahtar geçerli olsa da kredi bittiğinde OpenRouter her istekte 402 döner.
  const credits = await ping("https://openrouter.ai/api/v1/credits", { headers: { authorization: `Bearer ${key}` } });
  const balance = credits.status === 200 ? (credits.body?.data ?? {}) as { total_credits?: number; total_usage?: number } : null;
  const remaining = balance && typeof balance.total_credits === "number" && typeof balance.total_usage === "number" ? balance.total_credits - balance.total_usage : null;
  if (remaining !== null && remaining <= 0) return { state: "down", detail: `OpenRouter kredisi bitti (bakiye ${remaining.toFixed(2)} $); AI yanıtları üretilemiyor` };
  return { state: remaining !== null && remaining < 1 ? "degraded" : "operational", detail: `Anahtar geçerli · model ${model ?? "—"}${remaining !== null ? ` · bakiye ${remaining.toFixed(2)} $` : ""}` };
}

/** Paddle: anahtarla yan etkisiz okuma (olay türleri). */
async function paddleLive(key: string | null | undefined, env: string | null | undefined): Promise<Live> {
  if (!key) return { state: "not_configured", detail: "PADDLE_API_KEY tanımlı değil; ödeme talep olarak iletilir" };
  const base = env === "production" ? "https://api.paddle.com" : "https://sandbox-api.paddle.com";
  const result = await ping(`${base}/event-types`, { headers: { authorization: `Bearer ${key}` } });
  const where = env === "production" ? "canlı" : "deneme (sandbox)";
  if (result.status === 200) return { state: "operational", detail: `Anahtar geçerli · ${where} ortamı` };
  if (result.status === 0) return { state: "degraded", detail: "Paddle'a ulaşılamadı (zaman aşımı veya ağ hatası)" };
  return { state: "down", detail: `Paddle anahtarı reddedildi (HTTP ${result.status}) · ${where} ortamı` };
}

/** E-posta: son 24 saatteki gerçek gönderim sonuçları (gönderim anahtarı okuma uçlarına izin vermez). */
function emailLive(key: string | null | undefined, log: { sent: number; failed: number; last_error: string | null } | null): Live {
  if (!key) return { state: "not_configured", detail: "RESEND_API_KEY tanımlı değil; e-postalar gönderilmez (atlandı olarak kaydedilir)" };
  const sent = log?.sent ?? 0, failed = log?.failed ?? 0;
  if (!sent && !failed) return { state: "operational", detail: "Anahtar tanımlı · son 24 saatte gönderim yok" };
  if (failed && !sent) return { state: "down", detail: `Son 24 saatte ${failed} gönderim başarısız, başarılı yok${log?.last_error ? ` · ${log.last_error.slice(0, 120)}` : ""}` };
  return { state: failed / (sent + failed) > 0.2 ? "degraded" : "operational", detail: `Son 24 saat: ${sent} gönderildi · ${failed} başarısız` };
}

async function status(ctx: AdminContext) {
  const started = Date.now();
  await first(ctx, "SELECT 1 AS ok");
  const dbLatency = Date.now() - started;
  const [openRouter, openAi, email, payment, paddleEnv, emailLog, integrations, incidents, counts, settings, maintenance] = await Promise.all([
    readSecret("OPENROUTER_API_KEY"),
    readSecret("OPENAI_API_KEY"),
    readSecret("RESEND_API_KEY"),
    readSecret("PADDLE_API_KEY"),
    readSecret("PADDLE_ENV"),
    first<{ sent: number; failed: number; last_error: string | null }>(ctx, "SELECT SUM(CASE WHEN status = 'sent' THEN 1 ELSE 0 END) AS sent, SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed, (SELECT error FROM email_log WHERE status = 'failed' ORDER BY created_at DESC LIMIT 1) AS last_error FROM email_log WHERE created_at >= ?", daysAgo(1)),
    all<{ provider: string; total: number; errors: number; stale: number; last_sync: string | null }>(ctx, `SELECT i.provider, COUNT(*) AS total, SUM(CASE WHEN ${healthSql()} = 'error' THEN 1 ELSE 0 END) AS errors, SUM(CASE WHEN ${healthSql()} = 'stale' THEN 1 ELSE 0 END) AS stale, MAX(i.last_sync_at) AS last_sync FROM integration_connections i WHERE i.status IN ('connected', 'error') GROUP BY i.provider ORDER BY i.provider`),
    all(ctx, "SELECT * FROM incidents ORDER BY resolved_at IS NOT NULL, created_at DESC LIMIT 30"),
    Promise.all(TABLES.map(async (table) => ({ table, rows: (await first<{ count: number }>(ctx, `SELECT COUNT(*) AS count FROM ${table}`))?.count ?? 0 }))),
    all<{ key: string; value: string }>(ctx, "SELECT key, value FROM system_settings WHERE key IN ('ai_model','signup_open')"),
    readMaintenance(ctx.d1),
  ]);
  const updates = await all(ctx, "SELECT * FROM incident_updates WHERE incident_id IN (SELECT id FROM incidents ORDER BY created_at DESC LIMIT 30) ORDER BY created_at DESC");
  const setting = (key: string) => settings.find((row) => row.key === key)?.value;
  // Durumlar canlı: OpenRouter ve Paddle'a yan etkisiz istek atılır, e-posta son 24 saatin gönderim sonucuna, platformlar bağlantı sağlığına bakar.
  const [ai, pay] = await Promise.all([openRouterLive(openRouter, openAi, setting("ai_model")), paddleLive(payment, paddleEnv)]);
  const components = [
    { key: "api", name: "Yönetim API'si", state: "operational", detail: "Bu yanıtı üreten sunucu çalışıyor" },
    { key: "database", name: "Veritabanı (Cloudflare D1)", state: dbLatency > 500 ? "degraded" : "operational", detail: `Sorgu gecikmesi ${dbLatency} ms` },
    { key: "ai", name: "Yapay zekâ (OpenRouter)", ...ai },
    { key: "email", name: "E-posta servisi (Resend)", ...emailLive(email, emailLog) },
    { key: "payment", name: "Ödeme sağlayıcısı (Paddle)", ...pay },
    ...integrations.map((row) => {
      const broken = row.errors + row.stale;
      const state: ComponentState = broken >= row.total ? (row.errors ? "down" : "degraded") : broken / Math.max(1, row.total) > 0.3 ? "degraded" : "operational";
      const parts = [`${row.total} bağlantı`, `${row.total - broken} sağlıklı`, row.errors ? `${row.errors} hatalı` : null, row.stale ? `${row.stale} okuma yok` : null].filter(Boolean);
      return { key: `int-${row.provider}`, name: `${providerLabel(row.provider)} entegrasyonu`, state, detail: parts.join(" · ") };
    }),
  ];
  const openIncidents = (incidents as { status: string }[]).filter((incident) => incident.status !== "resolved").length;
  return {
    components, incidents, updates, openIncidents, maintenance: maintenance.site.on || maintenance.panel.on, maintenanceScopes: { site: maintenance.site.on, panel: maintenance.panel.on }, signupOpen: setting("signup_open") !== "false",
    database: { latencyMs: dbLatency, tables: counts, migrations: migrationFiles },
    runtime: { checkedAt: nowIso(), node: typeof process !== "undefined" ? process.version ?? null : null },
  };
}

const INCIDENT_STATUSES = ["investigating", "identified", "monitoring", "resolved"] as const;
const INCIDENT_STATUS_TEXT: Record<string, string> = { investigating: "inceleniyor", identified: "neden bulundu", monitoring: "izleniyor", resolved: "çözüldü" };
const IMPACT_TEXT: Record<string, string> = { minor: "küçük", major: "büyük", critical: "kritik" };

async function createIncident(ctx: AdminContext, { body }: Input) {
  const title = str(body, "title", { required: true, max: 160, label: "Başlık" })!;
  const impact = oneOf(body.impact ?? "minor", ["minor", "major", "critical"] as const, "Etki");
  const components = Array.isArray(body.components) ? body.components.filter((item): item is string => typeof item === "string").slice(0, 10).join(",") : "";
  const message = str(body, "body", { required: true, max: 2000, label: "İlk güncelleme" })!;
  const id = newId("inc");
  const now = nowIso();
  await run(ctx, "INSERT INTO incidents (id, title, impact, status, components, created_by, created_at) VALUES (?, ?, ?, 'investigating', ?, ?, ?)", id, title, impact, components, ctx.admin.email, now);
  await run(ctx, "INSERT INTO incident_updates (id, incident_id, status, body, author, created_at) VALUES (?, ?, 'investigating', ?, ?, ?)", newId("iup"), id, message, ctx.admin.name, now);
  await audit(ctx, "status.incident_create", "incident", id, `Olay açıldı: ${title} (${IMPACT_TEXT[impact]} etki)`);
  return { id };
}

async function updateIncident(ctx: AdminContext, { params, body }: Input) {
  const incident = await mustFind<{ id: string; title: string; status: string }>(ctx, "SELECT id, title, status FROM incidents WHERE id = ?", params.id, "Olay");
  if (incident.status === "resolved") throw bad("Çözülmüş olay güncellenemez.");
  const next = oneOf(body.status, INCIDENT_STATUSES, "Durum");
  const message = str(body, "body", { required: true, max: 2000, label: "Güncelleme" })!;
  const now = nowIso();
  await run(ctx, "INSERT INTO incident_updates (id, incident_id, status, body, author, created_at) VALUES (?, ?, ?, ?, ?, ?)", newId("iup"), incident.id, next, message, ctx.admin.name, now);
  await run(ctx, "UPDATE incidents SET status = ?, resolved_at = ? WHERE id = ?", next, next === "resolved" ? now : null, incident.id);
  await audit(ctx, "status.incident_update", "incident", incident.id, `${incident.title}: ${INCIDENT_STATUS_TEXT[next]}`);
  return { ok: true };
}

/* ----------------------------------------------------------------- Güvenlik */

async function security(ctx: AdminContext) {
  const since = daysAgo(7);
  const [daily, topKeys, rules, sessions, adminsStale, customer2fa, recentFailures, adminsNo2fa, adminTotal, require2fa, idleMinutes] = await Promise.all([
    all<{ day: string; failed: number; ok: number }>(ctx, "SELECT substr(created_at, 1, 10) AS day, SUM(CASE WHEN success = 0 THEN 1 ELSE 0 END) AS failed, SUM(success) AS ok FROM admin_login_attempts WHERE created_at >= ? AND key LIKE 'email:%' GROUP BY day ORDER BY day", since),
    all<{ key: string; failed: number; last: string }>(ctx, "SELECT key, COUNT(*) AS failed, MAX(created_at) AS last FROM admin_login_attempts WHERE success = 0 AND created_at >= ? AND (key LIKE 'email:%' OR key LIKE 'ip:%') GROUP BY key ORDER BY failed DESC LIMIT 12", since),
    all(ctx, "SELECT * FROM ip_rules ORDER BY kind, created_at DESC"),
    first<{ count: number }>(ctx, "SELECT COUNT(*) AS count FROM admin_sessions WHERE revoked_at IS NULL AND expires_at > ?", nowIso()),
    all(ctx, "SELECT id, name, email, role, last_login_at FROM admin_users WHERE status = 'active' AND (last_login_at IS NULL OR last_login_at < ?) ORDER BY last_login_at", daysAgo(30)),
    first<{ total: number; enabled: number; owners: number; owners_enabled: number }>(ctx, "SELECT COUNT(*) AS total, SUM(two_factor) AS enabled, SUM(CASE WHEN role = 'Owner' THEN 1 ELSE 0 END) AS owners, SUM(CASE WHEN role = 'Owner' THEN two_factor ELSE 0 END) AS owners_enabled FROM platform_users WHERE status = 'active'"),
    all(ctx, "SELECT admin_email, summary, ip, created_at FROM admin_audit_log WHERE action = 'auth.login_failed' ORDER BY created_at DESC LIMIT 15"),
    // Yönetici 2FA benimsemesi ve oturum güvenliği ayarları (Sistem › Ayarlar › Yönetici güvenliği).
    all<{ id: string; name: string; email: string; role: string }>(ctx, "SELECT id, name, email, role FROM admin_users WHERE status = 'active' AND totp_enabled_at IS NULL ORDER BY CASE role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, name"),
    first<{ count: number }>(ctx, "SELECT COUNT(*) AS count FROM admin_users WHERE status = 'active'"),
    setting(ctx.d1, "admin_require_2fa", "false"),
    setting(ctx.d1, "admin_idle_minutes", "0"),
  ]);
  const admin2fa = { total: adminTotal?.count ?? 0, enabled: (adminTotal?.count ?? 0) - adminsNo2fa.length, required: require2fa === "true", idleMinutes: Number(idleMinutes) || 0, missing: adminsNo2fa };
  return { daily, topKeys, rules, activeSessions: sessions?.count ?? 0, adminsStale, customer2fa, recentFailures, admin2fa, yourIp: ctx.ip };
}

async function createIpRule(ctx: AdminContext, { body }: Input) {
  const kind = oneOf(body.kind, ["allow", "block"] as const, "Kural türü");
  const rule = str(body, "rule", { required: true, max: 45, label: "IP veya CIDR" })!;
  if (!isValidIpRule(rule)) throw bad("Geçerli bir IPv4, IPv4 CIDR (ör. 85.105.12.0/24) veya IPv6 adresi yazın.");
  if (ctx.ip) {
    if (kind === "block" && ipMatches(ctx.ip, rule)) throw bad("Kendi IP adresinizi engelleyemezsiniz.");
    if (kind === "allow") {
      const allow = (await all<{ rule: string }>(ctx, "SELECT rule FROM ip_rules WHERE kind = 'allow'")).map((row) => row.rule);
      if (![...allow, rule].some((item) => ipMatches(ctx.ip!, item))) throw bad(`Bu kuralla kendi IP adresiniz (${ctx.ip}) izin listesinin dışında kalır; önce kendi adresinizi ekleyin.`);
    }
  }
  if (await first(ctx, "SELECT id FROM ip_rules WHERE kind = ? AND rule = ?", kind, rule)) throw bad("Bu kural zaten listede.");
  const id = newId("ipr");
  await run(ctx, "INSERT INTO ip_rules (id, kind, rule, note, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)", id, kind, rule, str(body, "note", { max: 120 }) ?? "", ctx.admin.email, nowIso());
  invalidateIpRules();
  await audit(ctx, "security.ip_rule_create", "ip_rule", id, `IP kuralı eklendi: ${kind === "allow" ? "izin" : "engel"} ${rule}`);
  return { id };
}

async function deleteIpRule(ctx: AdminContext, { params }: Input) {
  const row = await mustFind<{ id: string; kind: string; rule: string }>(ctx, "SELECT id, kind, rule FROM ip_rules WHERE id = ?", params.id, "Kural");
  if (row.kind === "allow" && ctx.ip) {
    const rest = (await all<{ rule: string }>(ctx, "SELECT rule FROM ip_rules WHERE kind = 'allow' AND id != ?", row.id)).map((item) => item.rule);
    if (rest.length && !rest.some((item) => ipMatches(ctx.ip!, item))) throw bad("Bu kural silinirse kendi IP adresiniz izin listesinin dışında kalır.");
  }
  await run(ctx, "DELETE FROM ip_rules WHERE id = ?", row.id);
  invalidateIpRules();
  await audit(ctx, "security.ip_rule_delete", "ip_rule", row.id, `IP kuralı silindi: ${row.kind} ${row.rule}`);
  return { ok: true };
}

async function revokeAllAdminSessions(ctx: AdminContext) {
  await run(ctx, "UPDATE admin_sessions SET revoked_at = ? WHERE revoked_at IS NULL AND id != ?", nowIso(), ctx.sessionId);
  await audit(ctx, "security.revoke_all", "system", null, "Diğer tüm yönetici oturumları kapatıldı");
  return { ok: true, message: "Sizin dışınızdaki tüm yönetici oturumları kapatıldı." };
}

export const SYSTEM_ROUTES: Route[] = [
  { method: "GET", path: "status", permission: "status.read", handler: status },
  { method: "POST", path: "incidents", permission: "status.write", handler: createIncident },
  { method: "POST", path: "incidents/:id/updates", permission: "status.write", handler: updateIncident },
  { method: "GET", path: "security", permission: "security.read", handler: security },
  { method: "POST", path: "ip-rules", permission: "security.write", handler: createIpRule },
  { method: "DELETE", path: "ip-rules/:id", permission: "security.write", handler: deleteIpRule },
  { method: "POST", path: "security/revoke-sessions", permission: "security.write", handler: revokeAllAdminSessions },
];
