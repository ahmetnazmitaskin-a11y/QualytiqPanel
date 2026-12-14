import {
  ADMIN_ROLES, ADMIN_ROLE_LABELS, DATA_REQUEST_STATUS_LABELS, DATA_REQUEST_TYPE_LABELS, EMAIL_PATTERN, PLAN_KEYS, PLAN_LABELS,
  TICKET_PRIORITY_LABELS, TICKET_STATUS_LABELS, can, passwordProblem, permissionsFor,
  type AdminPermission,
} from "@/lib/admin/permissions";
import { audit, clearedCookie, currentAdmin, hasAdminCookie, invalidateSettingsCache, login, logout, requireAdmin, twoFactorSetupRequired, type AdminContext } from "./auth";
import { adminSetupNeeded, ensureAdminReady } from "./bootstrap";
import { AdminHttpError, appUrl, hashPassword, newId, nowIso, randomToken, sha256Hex } from "./runtime";
import { firstName, sendEmail, sendTemplate } from "@/lib/email/server";
import { refundTransaction } from "@/lib/billing/paddle";
import { requestOrigin } from "@/lib/runtime-context";
import { ORG_ROUTES, orgFilter, type OrgRow, type PlanRow } from "./orgs";
import { GROWTH_ROUTES, mrrSeries } from "./growth";
import { WALLET_ADMIN_ROUTES } from "./wallet-admin";
import { loadHealth } from "./health-data";
import { ENGAGE_ROUTES } from "./engage";
import { SYSTEM_ROUTES } from "./system";
import { SECRET_ROUTES } from "./secrets";
import { AI_ROUTES } from "./ai-costs";
import { DEMO_ROUTES } from "./demo";
import { AI_LAB_ROUTES } from "./ai-lab";
import { REPLY_AUDIT_ROUTES } from "./reply-audit";
import { POLICY_ROUTES } from "./policy";
import { TWO_FACTOR_ROUTES, confirmAdminPassword } from "./two-factor";
import { readJsonObject } from "@/lib/security/request";
import { SITE_ROUTES } from "./site";
import { AiError } from "@/lib/ai/server";
import { providerLabel } from "@/lib/admin/labels";
import { selectColumns } from "./query-limits";
import { healthNoteSql, healthSql } from "./integration-health";
import { syncConnection } from "@/lib/integrations/server";
import { all, bad, daysAgo, first, int, like, mustFind, oneOf, paging, run, str, where, withoutSecrets, type Body, type Input, type Route } from "./http";
import { GUESSABLE_ERROR, isGuessablePassword } from "@/lib/password-policy";

/*
 * /api/admin/* yönlendiricisi. Her rota bir yetki ister; değiştiren her işlem denetim kaydına düşer.
 * SQL sorguları yalnız bağlanmış parametre (?) kullanır; kullanıcı girdisi sorguya eklenmez.
 */

/** Yeni yönetici şifresi: temel kural + uzunluk sınırı + yaygın kök/marka engeli (ortam şifresiyle kurulum bundan etkilenmez). */
function newAdminPasswordProblem(password: string): string | null {
  if (password.length > 200) return "Şifre en fazla 200 karakter olabilir.";
  return passwordProblem(password) ?? (isGuessablePassword(password) ? GUESSABLE_ERROR : null);
}

/* ------------------------------------------------------------- Genel bakış */


/** Kullanıcı güncellemesinin denetim kaydındaki Türkçe karşılığı (ham alan adı/değer yazılmaz). */
const USER_CHANGE_TEXT: Record<string, (value: unknown) => string> = {
  role: (value) => `rol → ${value}`,
  status: (value) => (value === "suspended" ? "askıya alındı" : "etkinleştirildi"),
  sessions: () => "oturumlar kapatıldı",
  name: (value) => `ad → ${value}`,
  email: (value) => `e-posta → ${value}`,
};

type AdminNotification = { id: string; kind: "signup" | "payment" | "ticket" | "data_request" | "incident" | "integration"; title: string; detail: string; at: string; href: string; tone: "info" | "warning" | "danger" };

/** Genel bakış › Bildirimler: son 14 günün dikkat isteyen olayları (yeni kayıt, başarısız ödeme, destek, KVKK, olay, entegrasyon). Kayıtlardan türetilir; ayrı bir bildirim tablosu yok. */
async function adminNotifications(ctx: AdminContext): Promise<AdminNotification[]> {
  const since = daysAgo(14);
  const safe = <T,>(promise: Promise<T[]>) => promise.catch(() => [] as T[]);
  const [orgs, invoices, tickets, requests, incidents, integrations] = await Promise.all([
    safe(all<{ id: string; name: string; plan: string; created_at: string }>(ctx, "SELECT id, name, plan, created_at FROM organizations WHERE created_at >= ? AND status != 'deleted' ORDER BY created_at DESC LIMIT 6", since)),
    safe(all<{ id: string; org_id: string; org_name: string; amount_cents: number; issued_at: string }>(ctx, "SELECT i.id, i.org_id, o.name AS org_name, i.amount_cents, i.issued_at FROM invoices i JOIN organizations o ON o.id = i.org_id WHERE i.status = 'failed' AND i.issued_at >= ? ORDER BY i.issued_at DESC LIMIT 6", since)),
    safe(all<{ id: string; number: number; subject: string; priority: string; created_at: string; org_name: string | null }>(ctx, "SELECT t.id, t.number, t.subject, t.priority, t.created_at, o.name AS org_name FROM support_tickets t LEFT JOIN organizations o ON o.id = t.org_id WHERE t.status IN ('open','pending') AND t.created_at >= ? ORDER BY t.created_at DESC LIMIT 6", since)),
    safe(all<{ id: string; type: string; email: string; created_at: string; due_at: string }>(ctx, "SELECT id, type, email, created_at, due_at FROM data_requests WHERE status IN ('received','in_progress') AND created_at >= ? ORDER BY created_at DESC LIMIT 4", since)),
    safe(all<{ id: string; title: string; impact: string; created_at: string }>(ctx, "SELECT id, title, impact, created_at FROM incidents WHERE status != 'resolved' ORDER BY created_at DESC LIMIT 3")),
    safe(all<{ id: string; org_id: string; org_name: string; provider: string; at: string | null; note: string | null }>(ctx, `SELECT i.id, i.org_id, o.name AS org_name, i.provider, i.last_sync_at AS at, ${healthNoteSql()} AS note FROM integration_connections i JOIN organizations o ON o.id = i.org_id WHERE ${healthSql()} = 'error' AND o.status != 'deleted' LIMIT 4`)),
  ]);
  const items: AdminNotification[] = [
    ...orgs.map((row) => ({ id: `org-${row.id}`, kind: "signup" as const, title: `Yeni işletme: ${row.name}`, detail: `${PLAN_LABELS[row.plan as keyof typeof PLAN_LABELS] ?? row.plan} paketiyle kaydoldu`, at: row.created_at, href: `/admin/organizations/${row.id}`, tone: "info" as const })),
    ...invoices.map((row) => ({ id: `inv-${row.id}`, kind: "payment" as const, title: `Ödeme başarısız: ${row.org_name}`, detail: `${(row.amount_cents / 100).toLocaleString("tr-TR", { minimumFractionDigits: 2 })} USD tahsil edilemedi`, at: row.issued_at, href: `/admin/organizations/${row.org_id}`, tone: "danger" as const })),
    ...tickets.map((row) => ({ id: `tic-${row.id}`, kind: "ticket" as const, title: `Destek talebi #${row.number}: ${row.subject}`, detail: `${row.org_name ?? "İşletme yok"}${["urgent", "high"].includes(row.priority) ? " · yüksek öncelik" : ""}`, at: row.created_at, href: `/admin/tickets/${row.id}`, tone: ["urgent", "high"].includes(row.priority) ? "warning" as const : "info" as const })),
    ...requests.map((row) => ({ id: `dsr-${row.id}`, kind: "data_request" as const, title: `KVKK başvurusu: ${DATA_REQUEST_TYPE_LABELS[row.type] ?? row.type}`, detail: `${row.email} · son tarih ${row.due_at.slice(0, 10)}`, at: row.created_at, href: "/admin/compliance", tone: "warning" as const })),
    ...incidents.map((row) => ({ id: `inc-${row.id}`, kind: "incident" as const, title: `Açık olay: ${row.title}`, detail: row.impact === "major" || row.impact === "critical" ? "Büyük etki" : "İzleniyor", at: row.created_at, href: "/admin/status", tone: "danger" as const })),
    ...integrations.map((row) => ({ id: `int-${row.id}`, kind: "integration" as const, title: `${providerLabel(row.provider)} bağlantısı hatalı: ${row.org_name}`, detail: row.note ?? "Bağlantı hatası", at: row.at ?? since, href: "/admin/integrations", tone: "danger" as const })),
  ];
  return items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 12);
}

async function overview(ctx: AdminContext) {
  const since30 = daysAgo(30).slice(0, 10);
  const [statusCounts, planMix, users, tickets, urgent, integrationErrors, ai, aiDaily, failed, revenue, signups, trialsEnding, pastDue, dueRequests, recentAudit] = await Promise.all([
    all<{ status: string; count: number }>(ctx, "SELECT status, COUNT(*) AS count FROM organizations GROUP BY status"),
    all<{ plan: string; count: number; mrr: number }>(ctx, "SELECT plan, COUNT(*) AS count, SUM(mrr_cents) AS mrr FROM organizations WHERE status IN ('active','past_due','trial') GROUP BY plan"),
    first<{ count: number }>(ctx, "SELECT COUNT(*) AS count FROM platform_users WHERE status != 'suspended'"),
    first<{ count: number }>(ctx, "SELECT COUNT(*) AS count FROM support_tickets WHERE status IN ('open','pending')"),
    first<{ count: number }>(ctx, "SELECT COUNT(*) AS count FROM support_tickets WHERE status = 'open' AND priority IN ('urgent','high')"),
    first<{ count: number }>(ctx, `SELECT COUNT(*) AS count FROM integration_connections i WHERE ${healthSql()} = 'error'`),
    first<{ requests: number; cost: number; tokens: number }>(ctx, "SELECT COUNT(*) AS requests, SUM(cost_micros) AS cost, SUM(input_tokens + output_tokens) AS tokens FROM ai_requests WHERE day >= ?", since30),
    all<{ day: string; requests: number; cost: number }>(ctx, "SELECT day, COUNT(*) AS requests, SUM(cost_micros) AS cost FROM ai_requests WHERE day >= ? GROUP BY day ORDER BY day", since30),
    first<{ total: number; count: number }>(ctx, "SELECT SUM(amount_cents) AS total, COUNT(*) AS count FROM invoices WHERE status = 'failed'"),
    all<{ month: string; total: number }>(ctx, "SELECT substr(issued_at, 1, 7) AS month, SUM(amount_cents - refunded_cents) AS total FROM invoices WHERE status IN ('paid','refunded') AND issued_at >= ? GROUP BY month ORDER BY month", daysAgo(190)),
    all<{ month: string; count: number }>(ctx, "SELECT substr(created_at, 1, 7) AS month, COUNT(*) AS count FROM organizations WHERE created_at >= ? GROUP BY month ORDER BY month", daysAgo(190)),
    all<Pick<OrgRow, "id" | "name" | "trial_ends_at" | "owner_email">>(ctx, "SELECT id, name, trial_ends_at, owner_email FROM organizations WHERE status = 'trial' AND trial_ends_at <= ? ORDER BY trial_ends_at LIMIT 6", new Date(Date.now() + 4 * 86_400_000).toISOString()),
    all<Pick<OrgRow, "id" | "name" | "mrr_cents" | "plan">>(ctx, "SELECT id, name, mrr_cents, plan FROM organizations WHERE status = 'past_due' ORDER BY mrr_cents DESC LIMIT 6"),
    all<{ id: string; type: string; email: string; due_at: string }>(ctx, "SELECT id, type, email, due_at FROM data_requests WHERE status IN ('received','in_progress') ORDER BY due_at LIMIT 6"),
    all(ctx, "SELECT id, admin_email, action, summary, created_at FROM admin_audit_log ORDER BY created_at DESC LIMIT 8"),
  ]);
  const count = (status: string) => statusCounts.find((row) => row.status === status)?.count ?? 0;
  const mrr = planMix.reduce((sum, row) => sum + (row.mrr ?? 0), 0);
  const [growth, health, tasks, incidents, audits, labRuns, notifications] = await Promise.all([
    mrrSeries(ctx, 12),
    loadHealth(ctx),
    first<{ mine: number; overdue: number; open: number }>(ctx, "SELECT SUM(CASE WHEN assignee_id = ? THEN 1 ELSE 0 END) AS mine, SUM(CASE WHEN due_at < ? THEN 1 ELSE 0 END) AS overdue, COUNT(*) AS open FROM admin_tasks WHERE status = 'open'", ctx.admin.id, nowIso()),
    first<{ count: number }>(ctx, "SELECT COUNT(*) AS count FROM incidents WHERE status != 'resolved'"),
    // AI kalite özeti: yönetici değerlendirmeleri (yanıt denetimi + test laboratuvarı). Test verisidir, müşteri yorumu değildir.
    first<{ correct: number; incorrect: number; last: string | null }>(ctx, "SELECT SUM(CASE WHEN verdict = 'correct' THEN 1 ELSE 0 END) AS correct, SUM(CASE WHEN verdict = 'incorrect' THEN 1 ELSE 0 END) AS incorrect, MAX(updated_at) AS last FROM review_audits"),
    first<{ correct: number; incorrect: number; last: string | null }>(ctx, "SELECT SUM(CASE WHEN verdict = 'correct' THEN 1 ELSE 0 END) AS correct, SUM(CASE WHEN verdict = 'incorrect' THEN 1 ELSE 0 END) AS incorrect, MAX(created_at) AS last FROM ai_evaluations"),
    adminNotifications(ctx),
  ]);
  const thisMonth = growth.series.at(-1);
  const healthValues = Array.from(health.values());
  const riskIds = new Set(healthValues.filter((row) => row.tier === "risk").map((row) => row.orgId));
  const atRisk = riskIds.size ? await all<{ id: string; name: string; mrr_cents: number }>(ctx, `SELECT id, name, mrr_cents FROM organizations WHERE id IN (${Array.from(riskIds).map(() => "?").join(",")}) ORDER BY mrr_cents DESC LIMIT 6`, ...riskIds) : [];
  return {
    kpis: {
      mrrCents: mrr, arrCents: mrr * 12, activeOrgs: count("active"), trialOrgs: count("trial"), pastDueOrgs: count("past_due"), suspendedOrgs: count("suspended"), cancelledOrgs: count("cancelled"),
      totalOrgs: statusCounts.filter((row) => row.status !== "deleted").reduce((sum, row) => sum + row.count, 0),
      users: users?.count ?? 0, openTickets: tickets?.count ?? 0, urgentTickets: urgent?.count ?? 0, integrationErrors: integrationErrors?.count ?? 0,
      aiRequests30d: ai?.requests ?? 0, aiCost30dMicros: ai?.cost ?? 0, aiTokens30d: ai?.tokens ?? 0, failedInvoicesCents: failed?.total ?? 0, failedInvoices: failed?.count ?? 0,
    },
    planMix, aiDaily, revenue, signups, trialsEnding, pastDue, dueRequests, recentAudit, notifications,
    growth: {
      series: growth.series.map((row) => ({ month: row.month, endMrr: row.endMrr, net: row.net })),
      thisMonth: thisMonth ? { new: thisMonth.new, expansion: thisMonth.expansion, contraction: thisMonth.contraction, churn: thisMonth.churn, reactivation: thisMonth.reactivation, net: thisMonth.net, churnRate: thisMonth.churnRate } : null,
      arpa: growth.payingOrgs ? Math.round(growth.currentMrr / growth.payingOrgs) : 0,
      payingOrgs: growth.payingOrgs,
    },
    health: {
      healthy: healthValues.filter((row) => row.tier === "healthy").length,
      watch: healthValues.filter((row) => row.tier === "watch").length,
      risk: riskIds.size,
      atRisk: atRisk.map((org) => ({ ...org, score: health.get(org.id)?.score ?? 0, reason: health.get(org.id)?.factors[0]?.label ?? "" })),
    },
    tasks: { mine: tasks?.mine ?? 0, overdue: tasks?.overdue ?? 0, open: tasks?.open ?? 0 },
    openIncidents: incidents?.count ?? 0,
    aiQuality: {
      audit: { correct: audits?.correct ?? 0, incorrect: audits?.incorrect ?? 0, last: audits?.last ?? null },
      lab: { correct: labRuns?.correct ?? 0, incorrect: labRuns?.incorrect ?? 0, last: labRuns?.last ?? null },
    },
  };
}

/* ------------------------------------------------------------ Kullanıcılar */

/** listUsers ve CSV dışa aktarımı aynı süzgeci kullanır. */
export function userFilter(ctx: AdminContext, query: URLSearchParams) {
  const filter = where();
  const search = query.get("query")?.trim();
  if (search) filter.add("(u.name LIKE ? ESCAPE '\\' OR u.email LIKE ? ESCAPE '\\' OR o.name LIKE ? ESCAPE '\\')", like(search), like(search), like(search));
  const status = query.get("status");
  if (status && status !== "all") filter.add("u.status = ?", oneOf(status, ["active", "invited", "suspended"] as const, "Durum"));
  else filter.add("u.status != 'deleted'");
  const role = query.get("role");
  if (role && role !== "all") filter.add("u.role = ?", oneOf(role, ["Owner", "Admin", "Manager", "Viewer"] as const, "Rol"));
  if (query.get("twoFactor") === "off") filter.add("u.two_factor = 0");
  const org = query.get("org");
  if (org) filter.add("u.org_id = ?", org);
  return filter;
}

async function listUsers(ctx: AdminContext, { query }: Input) {
  const { page, pageSize, offset } = paging(query);
  const filter = userFilter(ctx, query);
  const total = await first<{ count: number }>(ctx, `SELECT COUNT(*) AS count FROM platform_users u JOIN organizations o ON o.id = u.org_id ${filter.sql()}`, ...filter.binds);
  const items = await all(ctx, `SELECT u.*, o.name AS org_name, o.status AS org_status FROM platform_users u JOIN organizations o ON o.id = u.org_id ${filter.sql()} ORDER BY u.last_active_at IS NULL, u.last_active_at DESC LIMIT ? OFFSET ?`, ...filter.binds, pageSize, offset);
  return { items: (items as Record<string, unknown>[]).map(withoutSecrets), total: total?.count ?? 0, page, pageSize };
}

type UserRow = { id: string; org_id: string; name: string; email: string; role: string; status: string; two_factor: number; sessions: number };

async function updateUser(ctx: AdminContext, { params, body }: Input) {
  const user = await mustFind<UserRow>(ctx, "SELECT * FROM platform_users WHERE id = ?", params.id, "Kullanıcı");
  // Silinmiş kullanıcı düzenlenmez: durum değişikliği silmeyi sessizce geri alıyordu.
  if (user.status === "deleted") throw bad("Silinmiş kullanıcı düzenlenemez.");
  const changes: Record<string, unknown> = {};
  if ("role" in body) {
    const role = oneOf(body.role, ["Owner", "Admin", "Manager", "Viewer"] as const, "Rol");
    if (user.role === "Owner" && role !== "Owner") {
      const owners = await first<{ count: number }>(ctx, "SELECT COUNT(*) AS count FROM platform_users WHERE org_id = ? AND role = 'Owner' AND status NOT IN ('suspended', 'deleted')", user.org_id);
      if ((owners?.count ?? 0) <= 1) throw bad("İşletmenin tek Owner'ının rolü değiştirilemez; önce sahipliği devredin.");
    }
    changes.role = role;
  }
  if ("status" in body) changes.status = oneOf(body.status, ["active", "suspended"] as const, "Durum");
  if (changes.status === "suspended") changes.sessions = 0;
  // Yönetici kullanıcının durumunu elle değiştirince işletme kaynaklı askı işareti düşer.
  if ("status" in changes) changes.suspended_by_org = 0;
  // Askıya alınan kullanıcının bütün tarayıcı oturumları (customer_clients) anında kapanır.
  if (changes.status === "suspended") {
    await run(ctx, "DELETE FROM customer_clients WHERE user_id = ?", user.id);
    await run(ctx, "UPDATE user_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL", nowIso(), user.id);
  }
  if ("name" in body) changes.name = str(body, "name", { required: true, max: 80, label: "Ad soyad" });
  if ("email" in body) {
    const email = str(body, "email", { required: true, max: 160, label: "E-posta" })!.toLocaleLowerCase("en-US");
    if (!EMAIL_PATTERN.test(email)) throw bad("E-posta geçersiz.");
    const taken = await first(ctx, "SELECT id FROM platform_users WHERE email = ? AND org_id = ? AND id != ?", email, user.org_id, user.id);
    if (taken) throw bad("Bu e-posta işletmede başka bir kullanıcıda kayıtlı.");
    changes.email = email;
  }
  const keys = Object.keys(changes);
  if (!keys.length) throw bad("Değişiklik yok.");
  await run(ctx, `UPDATE platform_users SET ${keys.map((key) => `${key} = ?`).join(", ")} WHERE id = ?`, ...keys.map((key) => changes[key]), user.id);
  await audit(ctx, "users.update", "user", user.id, `${user.email}: ${keys.filter((key) => key !== "suspended_by_org").map((key) => USER_CHANGE_TEXT[key]?.(changes[key]) ?? key).join(", ")}`, { before: { role: user.role, status: user.status, name: user.name, email: user.email } });
  return { ok: true };
}

async function userAction(ctx: AdminContext, { params, body }: Input) {
  const user = await mustFind<UserRow>(ctx, "SELECT * FROM platform_users WHERE id = ?", params.id, "Kullanıcı");
  const type = oneOf(body.type, ["reset_2fa", "revoke_sessions", "send_password_reset", "login_link", "resend_invite", "delete"] as const, "İşlem");
  // Silinmiş kullanıcıya giriş bağlantısı, şifre sıfırlama veya davet gönderilmez; yalnız açık kalan oturumlar kapatılabilir.
  if (user.status === "deleted" && type !== "revoke_sessions" && type !== "delete") throw bad("Silinmiş kullanıcıda bu işlem yapılamaz.");
  let summary = "";
  let path: string | undefined;
  if (type === "delete") {
    // Kullanıcı işletmeden kaldırılır (kayıt silindi işaretlenir, denetim için saklanır); tek Owner kaldırılamaz.
    if (user.status === "deleted") throw bad("Kullanıcı zaten silinmiş.");
    if (user.role === "Owner") {
      const owners = await first<{ count: number }>(ctx, "SELECT COUNT(*) AS count FROM platform_users WHERE org_id = ? AND role = 'Owner' AND status NOT IN ('suspended', 'deleted')", user.org_id);
      if ((owners?.count ?? 0) <= 1) throw bad("İşletmenin tek Owner'ı silinemez; önce sahipliği başka kullanıcıya verin.");
    }
    if (!str(body, "reason", { max: 300, label: "Gerekçe" })) throw bad("Silme gerekçesi zorunludur.");
    await run(ctx, "DELETE FROM customer_clients WHERE user_id = ?", user.id);
    await run(ctx, "DELETE FROM access_codes WHERE user_id = ? AND used_at IS NULL", user.id);
    await run(ctx, "UPDATE platform_users SET status = 'deleted', sessions = 0 WHERE id = ?", user.id);
    await audit(ctx, "users.delete", "user", user.id, `${user.email}: kullanıcı silindi — ${String(body.reason).slice(0, 300)}`);
    return { ok: true, message: "Kullanıcı silindi; oturumları kapatıldı." };
  }
  if (type === "reset_2fa") {
    if (!user.two_factor) throw bad("Kullanıcıda iki adımlı doğrulama açık değil.");
    await run(ctx, "UPDATE platform_users SET two_factor = 0, totp_secret = NULL, recovery_codes = NULL WHERE id = ?", user.id);
    await run(ctx, "DELETE FROM login_challenges WHERE user_id = ?", user.id);
    summary = "İki adımlı doğrulama sıfırlandı; kullanıcı şifresiyle girip Hesabım › Güvenlik'ten yeniden kurabilir";
  } else if (type === "revoke_sessions") {
    // Gerçek oturum, tarayıcının kullanıcıya bağıdır (customer_clients); hepsi silinir, kullanıcı yeniden giriş yapar.
    const open = await first<{ count: number }>(ctx, "SELECT COUNT(*) AS count FROM customer_clients WHERE user_id = ?", user.id);
    await run(ctx, "DELETE FROM customer_clients WHERE user_id = ?", user.id);
    await run(ctx, "UPDATE platform_users SET sessions = 0 WHERE id = ?", user.id);
    await run(ctx, "UPDATE user_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL", nowIso(), user.id);
    summary = `${open?.count ?? 0} açık oturum kapatıldı`;
  } else if (type === "send_password_reset" || type === "login_link") {
    // Tek kullanımlık, 24 saat geçerli giriş bağlantısı: kullanıcı bağlantıyla girer ve 1 saat içinde mevcut şifre olmadan yeni
    // şifre belirleyebilir (lib/customer/auth.ts › changePassword). Bağlantı kullanıcıya e-postalanır ve yöneticiye de gösterilir.
    if (user.status === "suspended" || user.status === "deleted") throw bad("Askıdaki veya silinmiş kullanıcıya giriş bağlantısı üretilemez.");
    const code = randomToken(24);
    await run(ctx, "DELETE FROM access_codes WHERE user_id = ? AND used_at IS NULL", user.id);
    await run(ctx, "INSERT INTO access_codes (code_hash, org_id, user_id, created_by, expires_at, used_at, created_at) VALUES (?, ?, ?, ?, ?, NULL, ?)",
      await sha256Hex(code), user.org_id, user.id, ctx.admin.email, new Date(Date.now() + 24 * 3_600_000).toISOString(), nowIso());
    path = type === "send_password_reset" ? `/access/${code}?next=/reset-password` : `/access/${code}`;
    const sent = await sendTemplate(ctx.d1, "password_reset", user.email, { first_name: firstName(user.name), reset_url: `${await appUrl(requestOrigin())}${path}`, expires_minutes: 24 * 60 }, { orgId: user.org_id });
    summary = `Tek kullanımlık giriş / şifre belirleme bağlantısı üretildi (24 saat geçerli)${sent.sent ? " ve kullanıcıya e-postalandı" : "; e-posta gönderilemedi, bağlantıyı kullanıcıya iletin"}`;
  } else {
    if (user.status !== "invited") throw bad("Kullanıcı davet bekleyen durumda değil.");
    // Yeni 7 günlük davet kodu üretilip e-postalanır (eski kod geçersiz olur).
    const code = randomToken(24);
    await run(ctx, "DELETE FROM access_codes WHERE user_id = ? AND used_at IS NULL", user.id);
    await run(ctx, "INSERT INTO access_codes (code_hash, org_id, user_id, created_by, expires_at, used_at, created_at) VALUES (?, ?, ?, ?, ?, NULL, ?)",
      await sha256Hex(code), user.org_id, user.id, ctx.admin.email, new Date(Date.now() + 7 * 86_400_000).toISOString(), nowIso());
    path = `/access/${code}`;
    const org = await first<{ name: string }>(ctx, "SELECT name FROM organizations WHERE id = ?", user.org_id);
    const sent = await sendTemplate(ctx.d1, "invite_user", user.email, { inviter_name: "Qualytiq ekibi", business_name: org?.name ?? "İşletme", role: user.role, invite_url: `${await appUrl(requestOrigin())}${path}` }, { orgId: user.org_id });
    summary = sent.sent ? "Davet yeniden e-postalandı (7 gün geçerli)" : "Yeni davet bağlantısı üretildi; e-posta gönderilemedi, bağlantıyı kullanıcıya iletin";
  }
  await audit(ctx, `users.${type}`, "user", user.id, `${user.email}: ${summary}`);
  return { ok: true, message: summary, path };
}

/* ------------------------------------------------------ Faturalar ve planlar */

/** listInvoices ve CSV dışa aktarımı aynı süzgeci kullanır. */
export function invoiceFilter(ctx: AdminContext, query: URLSearchParams) {
  const filter = where();
  const search = query.get("query")?.trim();
  if (search) filter.add("(i.number LIKE ? ESCAPE '\\' OR o.name LIKE ? ESCAPE '\\')", like(search), like(search));
  const status = query.get("status");
  if (status && status !== "all") filter.add("i.status = ?", oneOf(status, ["paid", "pending", "failed", "refunded", "void"] as const, "Durum"));
  const org = query.get("org");
  if (org) filter.add("i.org_id = ?", org);
  return filter;
}

async function listInvoices(ctx: AdminContext, { query }: Input) {
  const { page, pageSize, offset } = paging(query);
  const filter = invoiceFilter(ctx, query);
  const [total, items, totals] = await Promise.all([
    first<{ count: number }>(ctx, `SELECT COUNT(*) AS count FROM invoices i JOIN organizations o ON o.id = i.org_id ${filter.sql()}`, ...filter.binds),
    all(ctx, `SELECT i.*, o.name AS org_name, o.plan AS org_plan FROM invoices i JOIN organizations o ON o.id = i.org_id ${filter.sql()} ORDER BY i.issued_at DESC LIMIT ? OFFSET ?`, ...filter.binds, pageSize, offset),
    all<{ status: string; total: number; count: number; refunded: number }>(ctx, "SELECT status, SUM(amount_cents) AS total, COUNT(*) AS count, SUM(refunded_cents) AS refunded FROM invoices WHERE issued_at >= ? AND COALESCE(provider_ref, '') NOT LIKE 'wallet:%' GROUP BY status", daysAgo(30)),
  ]);
  return { items, total: total?.count ?? 0, page, pageSize, totals };
}

type InvoiceRow = { id: string; org_id: string; number: string; amount_cents: number; status: string; refunded_cents: number };

async function invoiceAction(ctx: AdminContext, { params, body }: Input) {
  const invoice = await mustFind<InvoiceRow>(ctx, "SELECT * FROM invoices WHERE id = ?", params.id, "Fatura");
  const type = oneOf(body.type, ["mark_paid", "refund", "void", "retry"] as const, "İşlem");
  const now = nowIso();
  let summary = "";
  if (type === "mark_paid") {
    if (!["pending", "failed"].includes(invoice.status)) throw bad("Yalnız bekleyen veya başarısız fatura ödendi yapılabilir.");
    await run(ctx, "UPDATE invoices SET status = 'paid', paid_at = ? WHERE id = ?", now, invoice.id);
    await run(ctx, "UPDATE organizations SET status = 'active', updated_at = ? WHERE id = ? AND status = 'past_due'", now, invoice.org_id);
    summary = "Ödendi olarak işaretlendi";
  } else if (type === "refund") {
    if (!["paid", "refunded"].includes(invoice.status)) throw bad("Yalnız ödenmiş fatura iade edilebilir.");
    const remaining = invoice.amount_cents - invoice.refunded_cents;
    if (remaining <= 0) throw bad("Bu fatura tamamen iade edilmiş.");
    const amount = int(body.amountCents, "İade tutarı (cent)", 1, remaining);
    const reason = str(body, "reason", { required: true, max: 300, label: "İade nedeni" })!;
    // Tutar sağlayıcıya gitmeden önce koşullu olarak ayrılır: eşzamanlı iki istek kalan tutarı iki kez iade edemez.
    const reserved = await ctx.d1.prepare("UPDATE invoices SET refunded_cents = refunded_cents + ?, status = CASE WHEN refunded_cents + ? >= amount_cents THEN 'refunded' ELSE 'paid' END WHERE id = ? AND status IN ('paid', 'refunded') AND refunded_cents + ? <= amount_cents")
      .bind(amount, amount, invoice.id, amount).run() as { meta?: { changes?: number } };
    if (reserved?.meta?.changes === 0) throw bad("Fatura bu arada değişti; iade tutarını yenileyip tekrar deneyin.");
    // Paddle üzerinden tahsil edilen faturada iade sağlayıcıya iletilir (Paddle onayından sonra karta döner).
    const providerRef = (await first<{ provider_ref: string | null }>(ctx, "SELECT provider_ref FROM invoices WHERE id = ?", invoice.id))?.provider_ref;
    if (providerRef) {
      try {
        await refundTransaction(providerRef, amount, reason, amount === invoice.amount_cents);
      } catch (error) {
        await run(ctx, "UPDATE invoices SET refunded_cents = refunded_cents - ?, status = CASE WHEN refunded_cents - ? >= amount_cents THEN 'refunded' ELSE 'paid' END WHERE id = ?", amount, amount, invoice.id);
        throw error;
      }
    }
    summary = `${(amount / 100).toLocaleString("tr-TR", { minimumFractionDigits: 2 })} USD iade ${providerRef ? "Paddle'a iletildi" : "kaydedildi"}: ${reason}`;
  } else if (type === "void") {
    if (!["pending", "failed"].includes(invoice.status)) throw bad("Yalnız bekleyen veya başarısız fatura geçersiz kılınabilir.");
    await run(ctx, "UPDATE invoices SET status = 'void' WHERE id = ?", invoice.id);
    summary = "Geçersiz kılındı";
  } else {
    if (invoice.status !== "failed") throw bad("Yalnız başarısız fatura yeniden denenebilir.");
    await run(ctx, "UPDATE invoices SET status = 'pending' WHERE id = ?", invoice.id);
    summary = "Tahsilat yeniden denemeye alındı";
  }
  await audit(ctx, `billing.${type}`, "invoice", invoice.id, `${invoice.number}: ${summary}`, body);
  return { ok: true, message: summary };
}

async function listPlans(ctx: AdminContext) {
  const [items, usage] = await Promise.all([
    all<PlanRow>(ctx, "SELECT * FROM plans ORDER BY CASE key WHEN 'trial' THEN 0 WHEN 'starter' THEN 1 WHEN 'growth' THEN 2 WHEN 'pro' THEN 3 ELSE 4 END"),
    all<{ plan: string; count: number; mrr: number }>(ctx, "SELECT plan, COUNT(*) AS count, SUM(mrr_cents) AS mrr FROM organizations WHERE status IN ('active','past_due','trial') GROUP BY plan"),
  ]);
  return { items: items.map((plan) => ({ ...plan, orgCount: usage.find((row) => row.plan === plan.key)?.count ?? 0, mrrCents: usage.find((row) => row.plan === plan.key)?.mrr ?? 0 })) };
}

async function updatePlan(ctx: AdminContext, { params, body }: Input) {
  const plan = await mustFind<PlanRow>(ctx, "SELECT * FROM plans WHERE key = ?", params.key, "Paket");
  const changes: Record<string, unknown> = {};
  if ("monthlyCents" in body) changes.monthly_cents = int(body.monthlyCents, "Aylık fiyat", 0, 10_000_000);
  if ("yearlyCents" in body) changes.yearly_cents = int(body.yearlyCents, "Yıllık fiyat", 0, 100_000_000);
  if ("aiQuota" in body) changes.ai_quota = int(body.aiQuota, "AI yanıt hakkı", 0, 1_000_000);
  if ("businesses" in body) changes.businesses = int(body.businesses, "İşletme sayısı", 1, 10_000);
  if ("users" in body) changes.users = int(body.users, "Kullanıcı sayısı", 1, 10_000);
  if ("extraUserCents" in body) changes.extra_user_cents = int(body.extraUserCents, "Ek kullanıcı ücreti", 0, 1_000_000);
  if ("supportHours" in body) changes.support_hours = body.supportHours === null || body.supportHours === "" ? null : int(body.supportHours, "Destek süresi", 1, 720);
  if ("active" in body) changes.active = body.active ? 1 : 0;
  const keys = Object.keys(changes);
  if (!keys.length) throw bad("Değişiklik yok.");
  await run(ctx, `UPDATE plans SET ${keys.map((key) => `${key} = ?`).join(", ")}, updated_at = ? WHERE key = ?`, ...keys.map((key) => changes[key]), nowIso(), plan.key);
  if ("ai_quota" in changes) await run(ctx, "UPDATE organizations SET ai_quota = ? WHERE plan = ?", changes.ai_quota, plan.key);
  await audit(ctx, "plans.update", "plan", plan.key, `${plan.name} paketi güncellendi (${keys.join(", ")}); fiyat değişiklikleri yalnız yeni dönemlere uygulanır`, { before: Object.fromEntries(keys.map((key) => [key, plan[key as keyof PlanRow]])), after: changes });
  return { ok: true };
}

/* ------------------------------------------------------- AI ve entegrasyonlar */

async function listIntegrations(ctx: AdminContext, { query }: Input) {
  const filter = where();
  const status = query.get("status");
  if (status && status !== "all") filter.add(`${healthSql()} = ?`, oneOf(status, ["connected", "stale", "error", "disabled"] as const, "Durum"));
  const provider = query.get("provider");
  if (provider && provider !== "all") filter.add("i.provider = ?", provider.slice(0, 40));
  filter.add("o.status != 'deleted'");
  // Müşterinin kendi kaldırdığı bağlantı (disconnected) yönetimin işletebileceği bir bağlantı değildir; listede ve özette yer almaz.
  filter.add("i.status != 'disconnected'");
  const [items, summary] = await Promise.all([
    all(ctx, `SELECT i.id, i.org_id, i.provider, i.last_sync_at, i.sync_count, i.account, ${healthSql()} AS status, ${healthNoteSql()} AS error, o.name AS org_name FROM integration_connections i JOIN organizations o ON o.id = i.org_id ${filter.sql()} ORDER BY CASE ${healthSql()} WHEN 'error' THEN 0 WHEN 'stale' THEN 1 WHEN 'connected' THEN 2 ELSE 3 END, i.last_sync_at DESC LIMIT 200`, ...filter.binds),
    all(ctx, `SELECT i.provider, ${healthSql()} AS status, COUNT(*) AS count FROM integration_connections i JOIN organizations o ON o.id = i.org_id WHERE o.status != 'deleted' AND i.status != 'disconnected' GROUP BY i.provider, 2`),
  ]);
  return { items, summary };
}

async function integrationAction(ctx: AdminContext, { params, body }: Input) {
  const row = await mustFind<{ id: string; provider: string; org_id: string; status: string }>(ctx, "SELECT * FROM integration_connections WHERE id = ?", params.id, "Bağlantı");
  const type = oneOf(body.type, ["retry", "disable", "enable"] as const, "İşlem");
  // Durumla uyuşmayan işlem reddedilir: müşterinin kaldırdığı bağlantı (yetki bilgisi silinmiş) yönetimden açılamaz.
  if (row.status === "disconnected") throw bad("Bu bağlantıyı işletme kaldırdı; yeniden bağlamak için işletmenin platformu panelden bağlaması gerekir.");
  if (type === "retry" && row.status === "disabled") throw bad("Kapalı bağlantı yeniden denenemez; önce etkinleştirin.");
  if (type === "enable" && row.status !== "disabled") throw bad("Bağlantı zaten açık.");
  if (type === "disable" && row.status === "disabled") throw bad("Bağlantı zaten kapalı.");
  /* Yeniden dene gerçek okuma yapar (lib/integrations): başarısızsa durum "error" ve platformun hata metni yazılır.
     Önceden yalnız durumu "connected" yapıyordu; kimlik bilgisi olmayan bağlantı da bağlı görünüyordu. */
  if (type === "retry") {
    try {
      const result = await syncConnection(ctx.d1, row.org_id, row.provider);
      await audit(ctx, "integrations.retry", "organization", row.org_id, `${providerLabel(row.provider)}: yeniden okundu (${result.fetched} yorum, ${result.added} yeni)`, { connection: row.id });
      return { ok: true, message: `Okuma başarılı: ${result.fetched} yorum, ${result.added} yeni.` };
    } catch (error) {
      if (!row.status || row.status === "connected") await run(ctx, "UPDATE integration_connections SET status = 'error', error = COALESCE(error, ?) WHERE id = ? AND status = 'connected'", "Kimlik bilgisi kayıtlı değil; işletmenin platformu yeniden bağlaması gerekir.", row.id);
      await audit(ctx, "integrations.retry", "organization", row.org_id, `${providerLabel(row.provider)}: yeniden deneme başarısız`, { connection: row.id });
      throw error instanceof AdminHttpError ? new AdminHttpError(400, `Okuma başarısız: ${error.message}`) : error;
    }
  }
  if (type === "disable") await run(ctx, "UPDATE integration_connections SET status = 'disabled' WHERE id = ?", row.id);
  if (type === "enable") await run(ctx, "UPDATE integration_connections SET status = 'connected', error = NULL WHERE id = ?", row.id);
  const labels = { retry: "Senkronizasyon yeniden başlatıldı", disable: "Bağlantı devre dışı bırakıldı", enable: "Bağlantı etkinleştirildi" };
  await audit(ctx, `integrations.${type}`, "organization", row.org_id, `${providerLabel(row.provider)}: ${labels[type]}`, { connection: row.id });
  return { ok: true, message: labels[type] };
}

/* ------------------------------------------------------------ Destek talepleri */

/** listTickets ve CSV dışa aktarımı aynı süzgeci kullanır. */
export function ticketFilter(ctx: AdminContext, query: URLSearchParams) {
  const filter = where();
  const search = query.get("query")?.trim();
  if (search) filter.add("(t.subject LIKE ? ESCAPE '\\' OR o.name LIKE ? ESCAPE '\\' OR t.requester_email LIKE ? ESCAPE '\\' OR CAST(t.number AS TEXT) = ?)", like(search), like(search), like(search), search.replace("#", ""));
  const status = query.get("status") ?? "active";
  if (status === "active") filter.add("t.status IN ('open','pending')");
  else if (status !== "all") filter.add("t.status = ?", oneOf(status, ["open", "pending", "resolved", "closed"] as const, "Durum"));
  const priority = query.get("priority");
  if (priority && priority !== "all") filter.add("t.priority = ?", oneOf(priority, ["low", "normal", "high", "urgent"] as const, "Öncelik"));
  if (query.get("mine") === "1") filter.add("t.assignee_id = ?", ctx.admin.id);
  return filter;
}

async function listTickets(ctx: AdminContext, { query }: Input) {
  const { page, pageSize, offset } = paging(query);
  const filter = ticketFilter(ctx, query);
  const [total, items, counts] = await Promise.all([
    first<{ count: number }>(ctx, `SELECT COUNT(*) AS count FROM support_tickets t JOIN organizations o ON o.id = t.org_id ${filter.sql()}`, ...filter.binds),
    all(ctx, `SELECT t.*, o.name AS org_name, o.plan AS org_plan, a.name AS assignee_name,
      (SELECT COUNT(*) FROM ticket_messages m WHERE m.ticket_id = t.id) AS message_count
      FROM support_tickets t JOIN organizations o ON o.id = t.org_id LEFT JOIN admin_users a ON a.id = t.assignee_id ${filter.sql()}
      ORDER BY CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END, t.updated_at DESC LIMIT ? OFFSET ?`, ...filter.binds, pageSize, offset),
    all(ctx, "SELECT status, COUNT(*) AS count FROM support_tickets GROUP BY status"),
  ]);
  return { items, total: total?.count ?? 0, page, pageSize, counts };
}

async function getTicket(ctx: AdminContext, { params }: Input) {
  const ticket = await mustFind<Record<string, unknown>>(ctx, `SELECT t.*, o.name AS org_name, o.plan AS org_plan, o.status AS org_status, a.name AS assignee_name
    FROM support_tickets t JOIN organizations o ON o.id = t.org_id LEFT JOIN admin_users a ON a.id = t.assignee_id WHERE t.id = ?`, params.id, "Talep");
  const [messages, admins] = await Promise.all([
    all(ctx, "SELECT * FROM ticket_messages WHERE ticket_id = ? ORDER BY created_at", params.id),
    all(ctx, "SELECT id, name, role FROM admin_users WHERE status = 'active' AND role IN ('owner','admin','support') ORDER BY name"),
  ]);
  return { ticket, messages, admins };
}

async function updateTicket(ctx: AdminContext, { params, body }: Input) {
  const ticket = await mustFind<{ id: string; number: number; status: string; priority: string; assignee_id: string | null }>(ctx, "SELECT * FROM support_tickets WHERE id = ?", params.id, "Talep");
  const changes: Record<string, unknown> = {};
  if ("status" in body) changes.status = oneOf(body.status, ["open", "pending", "resolved", "closed"] as const, "Durum");
  if ("priority" in body) changes.priority = oneOf(body.priority, ["low", "normal", "high", "urgent"] as const, "Öncelik");
  if ("assigneeId" in body) {
    if (body.assigneeId === null || body.assigneeId === "") changes.assignee_id = null;
    else {
      const admin = await first(ctx, "SELECT id FROM admin_users WHERE id = ? AND status = 'active'", String(body.assigneeId));
      if (!admin) throw bad("Atanacak yönetici bulunamadı.");
      changes.assignee_id = String(body.assigneeId);
    }
  }
  const keys = Object.keys(changes);
  if (!keys.length) throw bad("Değişiklik yok.");
  await run(ctx, `UPDATE support_tickets SET ${keys.map((key) => `${key} = ?`).join(", ")}, updated_at = ? WHERE id = ?`, ...keys.map((key) => changes[key]), nowIso(), ticket.id);
  await audit(ctx, "tickets.update", "ticket", ticket.id, `#${ticket.number}: ${keys.map((key) => (key === "status" ? `durum → ${TICKET_STATUS_LABELS[String(changes.status)]}` : key === "priority" ? `öncelik → ${TICKET_PRIORITY_LABELS[String(changes.priority)]}` : changes.assignee_id ? "atandı" : "atama kaldırıldı")).join(", ")}`);
  return { ok: true };
}

async function replyTicket(ctx: AdminContext, { params, body }: Input) {
  const ticket = await mustFind<{ id: string; number: number; status: string; subject: string; requester_email: string; org_id: string }>(ctx, "SELECT * FROM support_tickets WHERE id = ?", params.id, "Talep");
  const text = str(body, "body", { required: true, max: 5000, label: "Mesaj" })!;
  const internal = body.internal === true;
  const now = nowIso();
  await run(ctx, "INSERT INTO ticket_messages (id, ticket_id, author, author_type, body, created_at) VALUES (?, ?, ?, ?, ?, ?)", newId("msg"), ticket.id, ctx.admin.name, internal ? "note" : "admin", text, now);
  const nextStatus = internal ? ticket.status : ticket.status === "open" ? "pending" : ticket.status;
  await run(ctx, "UPDATE support_tickets SET status = ?, updated_at = ?, assignee_id = COALESCE(assignee_id, ?) WHERE id = ?", nextStatus, now, ctx.admin.id, ticket.id);
  // Müşteriye yanıt e-postayla da iletilir (iç not hariç); konuşma Hesabım › Destek taleplerim'de sürer.
  if (!internal) {
    await sendEmail(ctx.d1, {
      to: ticket.requester_email, orgId: ticket.org_id, template: "ticket_reply", subject: `Re: #${ticket.number} ${ticket.subject}`,
      text: `${text}\n\n— ${ctx.admin.name}, Qualytiq Destek\n\nYanıtlamak için: ${await appUrl(requestOrigin())}/account/support`,
    });
  }
  await audit(ctx, internal ? "tickets.note" : "tickets.reply", "ticket", ticket.id, `#${ticket.number}: ${internal ? "iç not eklendi" : "müşteriye yanıt yazıldı"}`);
  return { ok: true };
}

/* ------------------------------------------------ Duyurular, bayraklar, ayarlar */

const ANNOUNCEMENT_AUDIENCES = ["all", ...PLAN_KEYS] as const;

async function saveAnnouncement(ctx: AdminContext, { params, body }: Input) {
  const title = str(body, "title", { required: true, max: 120, label: "Başlık" })!;
  const text = str(body, "body", { required: true, max: 600, label: "Metin" })!;
  const level = oneOf(body.level ?? "info", ["info", "warning", "critical"] as const, "Seviye");
  const audience = oneOf(body.audience ?? "all", ANNOUNCEMENT_AUDIENCES, "Hedef kitle");
  const startsAt = str(body, "startsAt", { max: 40 }) ?? nowIso();
  const endsAt = str(body, "endsAt", { max: 40 }) ?? null;
  if (Number.isNaN(new Date(startsAt).getTime()) || (endsAt && Number.isNaN(new Date(endsAt).getTime()))) throw bad("Tarih geçersiz.");
  if (endsAt && new Date(endsAt) <= new Date(startsAt)) throw bad("Bitiş, başlangıçtan sonra olmalı.");
  const active = body.active === false ? 0 : 1;
  if (params.id) {
    await mustFind(ctx, "SELECT id FROM announcements WHERE id = ?", params.id, "Duyuru");
    await run(ctx, "UPDATE announcements SET title = ?, body = ?, level = ?, audience = ?, active = ?, starts_at = ?, ends_at = ? WHERE id = ?", title, text, level, audience, active, startsAt, endsAt, params.id);
    await audit(ctx, "announcements.update", "announcement", params.id, `Duyuru güncellendi: ${title}`);
    return { id: params.id };
  }
  const id = newId("ann");
  await run(ctx, "INSERT INTO announcements (id, title, body, level, audience, active, starts_at, ends_at, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", id, title, text, level, audience, active, startsAt, endsAt, ctx.admin.email, nowIso());
  await audit(ctx, "announcements.create", "announcement", id, `Duyuru oluşturuldu: ${title}`);
  return { id };
}

async function deleteAnnouncement(ctx: AdminContext, { params }: Input) {
  const row = await mustFind<{ id: string; title: string }>(ctx, "SELECT id, title FROM announcements WHERE id = ?", params.id, "Duyuru");
  await run(ctx, "DELETE FROM announcements WHERE id = ?", row.id);
  await audit(ctx, "announcements.delete", "announcement", row.id, `Duyuru silindi: ${row.title}`);
  return { ok: true };
}

async function updateFlag(ctx: AdminContext, { params, body }: Input) {
  const flag = await mustFind<{ key: string; enabled: number; rollout: number; plans: string }>(ctx, "SELECT * FROM feature_flags WHERE key = ?", params.key, "Bayrak");
  const changes: Record<string, unknown> = {};
  if ("enabled" in body) changes.enabled = body.enabled ? 1 : 0;
  if ("rollout" in body) changes.rollout = int(body.rollout, "Yayılım yüzdesi", 0, 100);
  if ("plans" in body) {
    const plans = Array.isArray(body.plans) ? body.plans : [];
    const valid = plans.filter((plan): plan is string => typeof plan === "string" && (PLAN_KEYS as readonly string[]).includes(plan));
    changes.plans = valid.length === 0 || valid.length === PLAN_KEYS.length ? "all" : valid.join(",");
  }
  if ("description" in body) changes.description = str(body, "description", { required: true, max: 200, label: "Açıklama" });
  const keys = Object.keys(changes);
  if (!keys.length) throw bad("Değişiklik yok.");
  await run(ctx, `UPDATE feature_flags SET ${keys.map((key) => `${key} = ?`).join(", ")}, updated_at = ?, updated_by = ? WHERE key = ?`, ...keys.map((key) => changes[key]), nowIso(), ctx.admin.email, flag.key);
  await audit(ctx, "flags.update", "flag", flag.key, `${flag.key}: ${keys.map((key) => (key === "enabled" ? (changes.enabled ? "açıldı" : "kapatıldı") : key === "rollout" ? `yayılım → %${changes.rollout}` : key === "plans" ? `paketler → ${changes.plans === "all" ? "tümü" : String(changes.plans).split(",").map((plan) => PLAN_LABELS[plan as keyof typeof PLAN_LABELS] ?? plan).join(", ")}` : "açıklama güncellendi")).join(", ")}`, { before: flag });
  return { ok: true };
}

async function createFlag(ctx: AdminContext, { body }: Input) {
  const key = str(body, "key", { required: true, max: 60, label: "Anahtar" })!;
  if (!/^[a-z][a-z0-9_]{2,59}$/.test(key)) throw bad("Anahtar küçük harf, rakam ve alt çizgiden oluşmalı (ör. new_report_builder).");
  if (await first(ctx, "SELECT key FROM feature_flags WHERE key = ?", key)) throw bad("Bu anahtar zaten var.");
  const description = str(body, "description", { required: true, max: 200, label: "Açıklama" })!;
  await run(ctx, "INSERT INTO feature_flags (key, description, enabled, rollout, plans, updated_at, updated_by) VALUES (?, ?, 0, 0, 'all', ?, ?)", key, description, nowIso(), ctx.admin.email);
  await audit(ctx, "flags.create", "flag", key, `Özellik bayrağı oluşturuldu: ${key}`);
  return { key };
}

function price(value: unknown, label: string) {
  const number = typeof value === "number" ? value : Number(String(value ?? "").replace(",", "."));
  if (!Number.isFinite(number) || number < 0 || number > 1000) throw bad(`${label} 0–1000 USD arasında olmalı.`);
  return String(number);
}

const SETTING_RULES: Record<string, (value: unknown) => string> = {
  maintenance_mode: (value) => (value === true || value === "true" ? "true" : "false"),
  site_maintenance_mode: (value) => (value === true || value === "true" ? "true" : "false"),
  site_maintenance_message: (value) => { if (typeof value !== "string" || value.trim().length > 300) throw bad("Bakım nedeni en fazla 300 karakter."); return value.trim(); },
  // Bitiş: boş (belirsiz) veya gelecekte, en çok 30 gün sonra; geçince bakım kendiliğinden biter (lib/maintenance.ts).
  ...Object.fromEntries(["maintenance_until", "site_maintenance_until"].map((key) => [key, (value: unknown) => {
    if (value === null || value === "") return "";
    const at = typeof value === "string" ? new Date(value) : null;
    if (!at || Number.isNaN(at.getTime())) throw bad("Bitiş zamanı geçersiz.");
    if (at.getTime() <= Date.now()) throw bad("Bitiş zamanı gelecekte olmalı.");
    if (at.getTime() > Date.now() + 30 * 86_400_000) throw bad("Bitiş en çok 30 gün sonrası olabilir.");
    return at.toISOString();
  }])),
  signup_open: (value) => (value === true || value === "true" ? "true" : "false"),
  demo_enabled: (value) => (value === true || value === "true" ? "true" : "false"),
  demo_daily_limit: (value) => String(int(value, "Canlı deneme günlük sınırı", 0, 5000)),
  maintenance_message: (value) => { if (typeof value !== "string" || value.trim().length > 300) throw bad("Bakım mesajı en fazla 300 karakter."); return value.trim(); },
  trial_days: (value) => String(int(value, "Deneme süresi", 1, 60)),
  trial_ai_quota: (value) => String(int(value, "Deneme AI hakkı", 0, 1000)),
  ai_model: () => { throw bad("Model sabittir: gpt-6-luna."); },
  ai_daily_request_limit: (value) => String(int(value, "Günlük AI istek sınırı", 0, 1_000_000)),
  ai_service_tier: (value) => (value === "default" ? "default" : "flex"),
  // Karar politikası eşikleri: oranlar 0–1, sayılar tam sayı (lib/reviews/policy.ts).
  ...Object.fromEntries(["policy_conf_block", "policy_conf_auto", "policy_lang_block", "policy_lang_auto", "policy_quality_auto", "policy_spam_block", "policy_spam_draft", "policy_edit_rate_max"].map((key) => [key, (value: unknown) => {
    const number = Number(String(value).replace(",", "."));
    if (!Number.isFinite(number) || number < 0 || number > 1) throw bad("Oran 0 ile 1 arasında olmalı (ör. 0.85).");
    return number.toFixed(2);
  }])),
  policy_learning_min: (value) => String(int(value, "Öğrenme dönemi", 0, 500)),
  policy_auto_per_hour: (value) => String(int(value, "Saatlik otomatik yanıt", 0, 200)),
  policy_fast_max_chars: (value) => String(int(value, "Hızlı yol karakter sınırı", 20, 1000)),
  policy_long_chars: (value) => String(int(value, "Uzun yorum sınırı", 100, 5000)),
  policy_crisis_enabled: (value) => String(int(value, "Kriz modu", 0, 1)),
  policy_crisis_count: (value) => String(int(value, "Kriz eşiği", 3, 500)),
  policy_crisis_window_min: (value) => String(int(value, "Kriz penceresi", 10, 1440)),
  ...Object.fromEntries(["analysis", "reply", "reply_fast", "reply_complex", "quality", "humanize", "insights", "report", "sample", "assistant"].map((task) => [`ai_effort_${task}`, (value: unknown) => { if (value !== "none" && value !== "low" && value !== "medium" && value !== "high") throw bad("Effort none, low, medium veya high olmalı."); return value; }])),
  ai_price_input_per_mtok: (value) => price(value, "Girdi fiyatı"),
  ai_price_cached_per_mtok: (value) => price(value, "Önbellekli girdi fiyatı"),
  ai_price_output_per_mtok: (value) => price(value, "Çıktı fiyatı"),
  support_email: (value) => { if (typeof value !== "string" || !EMAIL_PATTERN.test(value.trim())) throw bad("Destek e-postası geçersiz."); return value.trim(); },
  admin_session_hours: (value) => String(int(value, "Oturum süresi", 1, 72)),
  login_max_attempts: (value) => String(int(value, "Deneme sınırı", 3, 20)),
  admin_require_2fa: (value) => (value === true || value === "true" ? "true" : "false"),
  admin_idle_minutes: (value) => { const minutes = int(value, "Boşta kalma süresi", 0, 1440); if (minutes > 0 && minutes < 10) throw bad("Boşta kalma süresi 0 (kapalı) ya da 10–1440 dakika olmalı."); return String(minutes); },
};

async function updateSettings(ctx: AdminContext, { body }: Input) {
  const entries = Object.entries(body).filter(([key]) => key in SETTING_RULES);
  if (!entries.length) throw bad("Değişiklik yok.");
  /* Zorunlu 2FA yalnız Owner'ın kararıdır; açan kişinin kendi 2FA'sı açık olmalı ki kendini kilitlemesin. */
  if (body.admin_require_2fa !== undefined) {
    if (ctx.admin.role !== "owner") throw new AdminHttpError(403, "Zorunlu iki adımlı doğrulamayı yalnız Owner değiştirebilir.");
    if (SETTING_RULES.admin_require_2fa(body.admin_require_2fa) === "true" && !ctx.twoFactor) throw bad("Zorunlu kılmadan önce kendi hesabınızda iki adımlı doğrulamayı açın.");
  }
  const now = nowIso();
  const applied: Record<string, string> = {};
  for (const [key, value] of entries) {
    const next = SETTING_RULES[key](value);
    applied[key] = next;
    await run(ctx, "INSERT INTO system_settings (key, value, updated_at, updated_by) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by", key, next, now, ctx.admin.email);
  }
  invalidateSettingsCache();
  await audit(ctx, "settings.update", "system", null, `Sistem ayarları güncellendi: ${Object.keys(applied).join(", ")}`, applied);
  return { ok: true };
}

/* ------------------------------------------------------------- Yöneticiler */

type AdminRow = { id: string; email: string; name: string; role: string; status: string };

async function listAdmins(ctx: AdminContext) {
  const [items, sessions] = await Promise.all([
    all(ctx, "SELECT id, email, name, role, status, last_login_at, created_at, totp_enabled_at IS NOT NULL AS two_factor FROM admin_users ORDER BY CASE role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'finance' THEN 2 WHEN 'support' THEN 3 ELSE 4 END, name"),
    all(ctx, `SELECT s.id, s.admin_id, s.ip, s.user_agent, s.created_at, s.last_seen_at, s.expires_at, a.email FROM admin_sessions s JOIN admin_users a ON a.id = s.admin_id
      WHERE s.revoked_at IS NULL AND s.expires_at > ? ORDER BY s.last_seen_at DESC LIMIT 50`, nowIso()),
  ]);
  return { items, sessions: sessions.map((session) => ({ ...(session as Record<string, unknown>), current: (session as { id: string }).id === ctx.sessionId })) };
}

async function activeOwners(ctx: AdminContext) {
  return (await first<{ count: number }>(ctx, "SELECT COUNT(*) AS count FROM admin_users WHERE role = 'owner' AND status = 'active'"))?.count ?? 0;
}

async function createAdmin(ctx: AdminContext, { body }: Input) {
  const email = str(body, "email", { required: true, max: 160, label: "E-posta" })!.toLocaleLowerCase("en-US");
  if (!EMAIL_PATTERN.test(email)) throw bad("E-posta geçersiz.");
  if (await first(ctx, "SELECT id FROM admin_users WHERE email = ?", email)) throw bad("Bu e-postayla bir yönetici zaten var.");
  const name = str(body, "name", { required: true, max: 80, label: "Ad" })!;
  const role = oneOf(body.role, ADMIN_ROLES, "Rol");
  const password = typeof body.password === "string" ? body.password : "";
  const problem = newAdminPasswordProblem(password);
  if (problem) throw bad(problem);
  const { hash, salt } = await hashPassword(password);
  const id = newId("adm");
  await run(ctx, "INSERT INTO admin_users (id, email, name, role, password_hash, password_salt, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'active', ?)", id, email, name, role, hash, salt, nowIso());
  await audit(ctx, "admins.create", "admin", id, `Yönetici eklendi: ${email} (${ADMIN_ROLE_LABELS[role]})`);
  return { id };
}

async function updateAdmin(ctx: AdminContext, { params, body }: Input) {
  const target = await mustFind<AdminRow>(ctx, "SELECT id, email, name, role, status FROM admin_users WHERE id = ?", params.id, "Yönetici");
  const changes: Record<string, unknown> = {};
  if ("name" in body) changes.name = str(body, "name", { required: true, max: 80, label: "Ad" });
  if ("role" in body) changes.role = oneOf(body.role, ADMIN_ROLES, "Rol");
  if ("status" in body) changes.status = oneOf(body.status, ["active", "disabled"] as const, "Durum");
  if (target.id === ctx.admin.id && (("role" in changes && changes.role !== target.role) || changes.status === "disabled")) throw bad("Kendi rolünüzü veya durumunuzu değiştiremezsiniz.");
  const losesOwner = target.role === "owner" && target.status === "active" && ((changes.role && changes.role !== "owner") || changes.status === "disabled");
  if (losesOwner && (await activeOwners(ctx)) <= 1) throw bad("Son aktif Owner kaldırılamaz.");
  const keys = Object.keys(changes);
  if (!keys.length) throw bad("Değişiklik yok.");
  await run(ctx, `UPDATE admin_users SET ${keys.map((key) => `${key} = ?`).join(", ")} WHERE id = ?`, ...keys.map((key) => changes[key]), target.id);
  if (changes.status === "disabled" || (changes.role && changes.role !== target.role)) await run(ctx, "UPDATE admin_sessions SET revoked_at = ? WHERE admin_id = ? AND revoked_at IS NULL", nowIso(), target.id);
  await audit(ctx, "admins.update", "admin", target.id, `${target.email}: ${keys.map((key) => (key === "role" ? `rol → ${ADMIN_ROLE_LABELS[changes.role as keyof typeof ADMIN_ROLE_LABELS]}` : key === "status" ? (changes.status === "disabled" ? "devre dışı bırakıldı" : "etkinleştirildi") : `ad → ${changes.name}`)).join(", ")}`);
  return { ok: true };
}

/** Telefonunu kaybeden yöneticinin 2FA'sı sıfırlanır (admins.write); açık oturumları kapanır, girişte yeniden kurar. */
async function resetAdminTwoFactor(ctx: AdminContext, { params }: Input) {
  const target = await mustFind<AdminRow>(ctx, "SELECT id, email, name, role, status FROM admin_users WHERE id = ?", params.id, "Yönetici");
  if (target.id === ctx.admin.id) throw bad("Kendi doğrulamanızı Hesabım bölümünden yönetin.");
  await run(ctx, "UPDATE admin_users SET totp_secret = NULL, totp_enabled_at = NULL, recovery_codes = NULL WHERE id = ?", target.id);
  await run(ctx, "UPDATE admin_sessions SET revoked_at = ? WHERE admin_id = ? AND revoked_at IS NULL", nowIso(), target.id);
  await audit(ctx, "admins.reset_2fa", "admin", target.id, `${target.email}: iki adımlı doğrulama sıfırlandı`);
  return { ok: true };
}

async function resetAdminPassword(ctx: AdminContext, { params, body }: Input) {
  const target = await mustFind<AdminRow>(ctx, "SELECT id, email, name, role, status FROM admin_users WHERE id = ?", params.id, "Yönetici");
  const password = typeof body.password === "string" ? body.password : "";
  const problem = newAdminPasswordProblem(password);
  if (problem) throw bad(problem);
  const { hash, salt } = await hashPassword(password);
  await run(ctx, "UPDATE admin_users SET password_hash = ?, password_salt = ? WHERE id = ?", hash, salt, target.id);
  await run(ctx, "UPDATE admin_sessions SET revoked_at = ? WHERE admin_id = ? AND revoked_at IS NULL", nowIso(), target.id);
  await audit(ctx, "admins.reset_password", "admin", target.id, `${target.email}: şifre sıfırlandı, oturumları kapatıldı`);
  return { ok: true };
}

async function deleteAdmin(ctx: AdminContext, { params }: Input) {
  const target = await mustFind<AdminRow>(ctx, "SELECT id, email, name, role, status FROM admin_users WHERE id = ?", params.id, "Yönetici");
  if (target.id === ctx.admin.id) throw bad("Kendi hesabınızı silemezsiniz.");
  if (target.role === "owner" && target.status === "active" && (await activeOwners(ctx)) <= 1) throw bad("Son aktif Owner silinemez.");
  await run(ctx, "UPDATE admin_sessions SET revoked_at = ? WHERE admin_id = ? AND revoked_at IS NULL", nowIso(), target.id);
  await run(ctx, "DELETE FROM admin_users WHERE id = ?", target.id);
  await audit(ctx, "admins.delete", "admin", target.id, `Yönetici silindi: ${target.email}`);
  return { ok: true };
}

async function revokeSession(ctx: AdminContext, { params }: Input) {
  const session = await mustFind<{ id: string; admin_id: string }>(ctx, "SELECT id, admin_id FROM admin_sessions WHERE id = ?", params.id, "Oturum");
  if (session.admin_id !== ctx.admin.id && !can(ctx.admin.role, "admins.write")) throw new AdminHttpError(403, "Başka yöneticinin oturumunu kapatma yetkiniz yok.");
  await run(ctx, "UPDATE admin_sessions SET revoked_at = ? WHERE id = ?", nowIso(), session.id);
  await audit(ctx, "admins.revoke_session", "admin", session.admin_id, "Yönetici oturumu kapatıldı");
  return { ok: true, self: session.id === ctx.sessionId };
}

async function changeOwnPassword(ctx: AdminContext, { body }: Input) {
  const row = await first<{ password_hash: string; password_salt: string }>(ctx, "SELECT password_hash, password_salt FROM admin_users WHERE id = ?", ctx.admin.id);
  const current = typeof body.current === "string" ? body.current : "";
  if (!row) throw bad("Mevcut şifre hatalı.");
  await confirmAdminPassword(ctx, row, current, 400);
  const next = typeof body.next === "string" ? body.next : "";
  const problem = newAdminPasswordProblem(next);
  if (problem) throw bad(problem);
  const { hash, salt } = await hashPassword(next);
  await run(ctx, "UPDATE admin_users SET password_hash = ?, password_salt = ? WHERE id = ?", hash, salt, ctx.admin.id);
  await run(ctx, "UPDATE admin_sessions SET revoked_at = ? WHERE admin_id = ? AND id != ? AND revoked_at IS NULL", nowIso(), ctx.admin.id, ctx.sessionId);
  await audit(ctx, "auth.change_password", "admin", ctx.admin.id, "Kendi şifresini değiştirdi; diğer oturumlar kapatıldı");
  return { ok: true };
}

/* --------------------------------------------------- Denetim ve uyumluluk */

/** listAudit ve CSV dışa aktarımı aynı süzgeci kullanır. */
export function auditFilter(ctx: AdminContext, query: URLSearchParams) {
  const filter = where();
  const search = query.get("query")?.trim();
  if (search) filter.add("(summary LIKE ? ESCAPE '\\' OR admin_email LIKE ? ESCAPE '\\' OR target_id = ?)", like(search), like(search), search);
  const area = query.get("area");
  // Alan öneki (ör. reply_audit) LIKE'ta joker sayılmasın diye alt çizgi kaçışlanır.
  if (area && area !== "all") filter.add("action LIKE ? ESCAPE '\\'", `${area.replace(/[^a-z_]/g, "").replace(/_/g, "\\_")}.%`);
  const targetType = query.get("targetType");
  const targetId = query.get("targetId");
  if (targetType && targetId) filter.add("target_type = ? AND target_id = ?", targetType.slice(0, 40), targetId.slice(0, 80));
  return filter;
}

async function listAudit(ctx: AdminContext, { query }: Input) {
  const { page, pageSize, offset } = paging(query, 40);
  const filter = auditFilter(ctx, query);
  const [total, items] = await Promise.all([
    first<{ count: number }>(ctx, `SELECT COUNT(*) AS count FROM admin_audit_log ${filter.sql()}`, ...filter.binds),
    all(ctx, `SELECT * FROM admin_audit_log ${filter.sql()} ORDER BY created_at DESC LIMIT ? OFFSET ?`, ...filter.binds, pageSize, offset),
  ]);
  return { items, total: total?.count ?? 0, page, pageSize };
}

async function compliance(ctx: AdminContext, { query }: Input) {
  const { page, pageSize, offset } = paging(query, 20);
  const type = query.get("type");
  // Kişi başına tek satır: her tür için en son kayıt; tür süzgeci o türde kaydı olan kişileri getirir, satırda tüm türler görünür.
  const typeFilter = type && type !== "all" ? oneOf(type, ["terms", "marketing", "transfer", "ai_notice"] as const, "Rıza türü") : null;
  const people = `WITH latest AS (SELECT c.*, ROW_NUMBER() OVER (PARTITION BY c.org_id, c.email, c.type ORDER BY c.created_at DESC) AS rn FROM consent_records c),
    people AS (SELECT org_id, email, MAX(created_at) AS last_at, COUNT(*) AS type_count,
      json_group_array(json_object('type', type, 'granted', granted, 'version', version, 'at', created_at)) AS types
      FROM latest WHERE rn = 1 GROUP BY org_id, email ${typeFilter ? "HAVING SUM(type = ?) > 0" : ""})`;
  const peopleBinds = typeFilter ? [typeFilter] : [];
  const [summary, total, rawRecords, requests] = await Promise.all([
    all(ctx, "SELECT type, granted, COUNT(*) AS count FROM consent_records GROUP BY type, granted"),
    first<{ count: number }>(ctx, `${people} SELECT COUNT(*) AS count FROM people`, ...peopleBinds),
    all<{ org_id: string; email: string; last_at: string; types: string; org_name: string }>(ctx, `${people} SELECT p.org_id, p.email, p.last_at, p.types, o.name AS org_name FROM people p JOIN organizations o ON o.id = p.org_id ORDER BY p.last_at DESC LIMIT ? OFFSET ?`, ...peopleBinds, pageSize, offset),
    all(ctx, "SELECT d.*, o.name AS org_name FROM data_requests d JOIN organizations o ON o.id = d.org_id ORDER BY CASE d.status WHEN 'received' THEN 0 WHEN 'in_progress' THEN 1 ELSE 2 END, d.due_at"),
  ]);
  const order = ["terms", "ai_notice", "transfer", "marketing"];
  const records = rawRecords.map((row) => {
    let types: { type: string; granted: number; version: string; at: string }[] = [];
    try { types = JSON.parse(row.types); } catch { types = []; }
    types.sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
    return { id: `${row.org_id}:${row.email}`, org_id: row.org_id, org_name: row.org_name, email: row.email, last_at: row.last_at, types };
  });
  return { summary, records: { items: records, total: total?.count ?? 0, page, pageSize }, requests };
}

/** KVKK silme başvurusu tamamlanınca kişisel veri gerçekten silinir: kimlik bilgileri anonimleşir,
    oturum/giriş/IP kayıtları silinir. Rıza kayıtları ve başvurunun kendisi yasal kanıt olarak kalır.
    İşletmenin tek Owner'ı, işletme kapatılmadan silinemez (işletme sahipsiz kalmasın). */
async function eraseRequester(ctx: AdminContext, orgId: string, email: string) {
  // İşletmeden önceden çıkarılmış (status = deleted) ama kimliği duran kullanıcı da anonimleşir.
  const user = await first<{ id: string; role: string; status: string }>(ctx, "SELECT id, role, status FROM platform_users WHERE org_id = ? AND email = ?", orgId, email);
  if (!user) return;
  if (user.role === "Owner" && user.status !== "deleted") {
    const org = await first<{ status: string }>(ctx, "SELECT status FROM organizations WHERE id = ?", orgId);
    const owners = await first<{ count: number }>(ctx, "SELECT COUNT(*) AS count FROM platform_users WHERE org_id = ? AND role = 'Owner' AND status NOT IN ('suspended', 'deleted')", orgId);
    if (org?.status !== "deleted" && (owners?.count ?? 0) <= 1) throw bad("Başvuran işletmenin tek Owner'ı; önce işletmeyi kapatın veya sahipliği devrettirin.");
  }
  for (const table of ["customer_clients", "access_codes", "login_challenges", "user_logins", "user_sessions"]) {
    await run(ctx, `DELETE FROM ${table} WHERE user_id = ?`, user.id);
  }
  await run(ctx, `UPDATE platform_users SET status = 'deleted', sessions = 0, name = 'Silinmiş kullanıcı', email = ?, phone = NULL, title = NULL, avatar = NULL,
    password_hash = NULL, password_salt = NULL, totp_secret = NULL, recovery_codes = NULL, two_factor = 0, preferences = '{}' WHERE id = ?`, `silinmis-${user.id}@deleted.invalid`, user.id);
  await run(ctx, "UPDATE organizations SET owner_email = ? WHERE id = ? AND owner_email = ?", `silinmis-${user.id}@deleted.invalid`, orgId, email);
  // Maliyet kayıtları (AI kullanım raporu) kalır; yalnız e-posta kopyası boşaltılır.
  await run(ctx, "UPDATE ai_requests SET user_email = '' WHERE user_id = ?", user.id);
  await run(ctx, "DELETE FROM email_log WHERE to_email = ?", email);
  // Deneme sayaçlarının anahtarları e-posta ve kullanıcı kimliği taşır.
  await run(ctx, "DELETE FROM admin_login_attempts WHERE key IN (?, ?, ?, ?, ?, ?)", `customer:${email}`, `reset:${email}`, `2fa:${user.id}`, `password-change:${user.id}`, `password-confirm:${user.id}`, `email-change:${user.id}`);
}

async function updateDataRequest(ctx: AdminContext, { params, body }: Input) {
  const row = await mustFind<{ id: string; org_id: string; type: string; email: string; status: string }>(ctx, "SELECT * FROM data_requests WHERE id = ?", params.id, "Başvuru");
  const status = oneOf(body.status, ["received", "in_progress", "completed", "rejected"] as const, "Durum");
  const note = str(body, "note", { max: 500 }) ?? "";
  if (status === "rejected" && !note) throw bad("Ret için gerekçe yazın.");
  if (row.type === "delete" && status === "completed" && row.status !== "completed") {
    // Geri alınamaz anonimleştirme: KVKK yetkisinin yanında kullanıcı düzenleme yetkisi de gerekir (Destek rolü tek başına silemez).
    if (!can(ctx.admin.role, "users.write")) throw new AdminHttpError(403, "Silme başvurusunu tamamlamak için kullanıcı düzenleme yetkisi gerekir (Owner veya Admin).");
    await eraseRequester(ctx, row.org_id, row.email);
  }
  await run(ctx, "UPDATE data_requests SET status = ?, note = ?, resolved_at = ? WHERE id = ?", status, note, ["completed", "rejected"].includes(status) ? nowIso() : null, row.id);
  await audit(ctx, "compliance.data_request", "data_request", row.id, `${row.email} ${DATA_REQUEST_TYPE_LABELS[row.type] ?? row.type} başvurusu → ${DATA_REQUEST_STATUS_LABELS[status] ?? status}`, { note });
  return { ok: true };
}

/* ------------------------------------------------------------ Dışa aktarım */

/** Sonuç boşsa da başlık satırı yazılır (Excel boş dosya yerine sütunları gösterir). */
function csv(rows: Record<string, unknown>[], fallbackColumns: string[] = []) {
  const columns = rows.length ? Object.keys(rows[0]) : fallbackColumns;
  if (!columns.length) return "";
  const cell = (value: unknown) => {
    const text = value === null || value === undefined ? "" : String(value);
    /* CSV formül enjeksiyonu (OWASP): =, +, -, @, sekme ve satır başıyla başlayan metin kaçışlanır.
       Sayılar kaçışlanmaz; aksi halde negatif tutar ("-1500", ör. MRR kaybı) Excel'de metne dönüşüyordu. */
    const numeric = typeof value === "number" || /^-?\d+(\.\d+)?$/.test(text);
    const safe = !numeric && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return /[",\r\n;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  /* Türkçe bölge ayarlı Excel liste ayracı olarak noktalı virgül bekler; virgülle dosya tek sütunda açılıyordu. */
  return [columns.join(";"), ...rows.map((row) => columns.map((column) => cell(row[column])).join(";"))].join("\r\n");
}

type ExportFilter = (ctx: AdminContext, query: URLSearchParams) => ReturnType<typeof where>;
/** Dışa aktarım ekrandaki süzgeç ve aramayı yansıtır: liste uçlarıyla aynı süzgeç işlevi kullanılır. */
const EXPORTS: Record<string, { permission: AdminPermission; select: string; order: string; filter?: ExportFilter }> = {
  organizations: { permission: "orgs.read", select: "SELECT o.id, o.name, o.sector, o.city, o.owner_email, o.plan, o.billing_cycle, o.status, o.mrr_cents, o.extra_seats, o.branches, o.ai_quota, o.ai_used, o.ai_bonus, o.trial_ends_at, o.renews_at, o.created_at FROM organizations o", order: "o.created_at DESC", filter: orgFilter },
  users: { permission: "users.read", select: "SELECT u.id, u.name, u.email, u.role, u.status, u.two_factor, u.last_active_at, o.name AS organization FROM platform_users u JOIN organizations o ON o.id = u.org_id", order: "o.name, u.name", filter: userFilter },
  invoices: { permission: "billing.read", select: "SELECT i.number, o.name AS organization, i.period, i.amount_cents, i.refunded_cents, i.status, i.issued_at, i.paid_at FROM invoices i JOIN organizations o ON o.id = i.org_id", order: "i.issued_at DESC", filter: invoiceFilter },
  revenue: { permission: "billing.read", select: "SELECT e.created_at, o.name AS organization, e.type, e.amount_cents, e.mrr_after_cents, e.note FROM mrr_events e JOIN organizations o ON o.id = e.org_id", order: "e.created_at DESC" },
  tickets: { permission: "tickets.read", select: "SELECT t.number, o.name AS organization, t.requester_email, t.subject, t.category, t.priority, t.status, t.created_at, t.updated_at FROM support_tickets t JOIN organizations o ON o.id = t.org_id", order: "t.created_at DESC", filter: ticketFilter },
  audit: { permission: "audit.read", select: "SELECT created_at, admin_email, action, target_type, target_id, summary, ip FROM admin_audit_log", order: "created_at DESC", filter: auditFilter },
};

/* ------------------------------------------------------------------ Rotalar */

const ROUTES: Route[] = [
  ...ORG_ROUTES,
  ...GROWTH_ROUTES,
  ...WALLET_ADMIN_ROUTES,
  ...ENGAGE_ROUTES,
  ...SYSTEM_ROUTES,
  ...SECRET_ROUTES,
  ...AI_ROUTES,
  ...DEMO_ROUTES,
  ...AI_LAB_ROUTES,
  ...REPLY_AUDIT_ROUTES,
  ...POLICY_ROUTES,
  ...TWO_FACTOR_ROUTES,
  ...SITE_ROUTES,
  { method: "GET", path: "overview", permission: "overview.read", handler: overview },
  { method: "GET", path: "users", permission: "users.read", handler: listUsers },
  { method: "PATCH", path: "users/:id", permission: "users.write", handler: updateUser },
  { method: "POST", path: "users/:id/actions", permission: "users.support", handler: userAction },
  { method: "GET", path: "invoices", permission: "billing.read", handler: listInvoices },
  { method: "POST", path: "invoices/:id/actions", permission: "billing.write", handler: invoiceAction },
  { method: "GET", path: "plans", permission: "plans.read", handler: listPlans },
  { method: "PATCH", path: "plans/:key", permission: "plans.write", handler: updatePlan },
  { method: "GET", path: "integrations", permission: "integrations.read", handler: listIntegrations },
  { method: "POST", path: "integrations/:id/actions", permission: "integrations.write", handler: integrationAction },
  { method: "GET", path: "tickets", permission: "tickets.read", handler: listTickets },
  { method: "GET", path: "tickets/:id", permission: "tickets.read", handler: getTicket },
  { method: "PATCH", path: "tickets/:id", permission: "tickets.write", handler: updateTicket },
  { method: "POST", path: "tickets/:id/messages", permission: "tickets.write", handler: replyTicket },
  { method: "GET", path: "announcements", permission: "announcements.read", handler: async (ctx) => ({ items: await all(ctx, "SELECT * FROM announcements ORDER BY active DESC, starts_at DESC") }) },
  { method: "POST", path: "announcements", permission: "announcements.write", handler: saveAnnouncement },
  { method: "PATCH", path: "announcements/:id", permission: "announcements.write", handler: saveAnnouncement },
  { method: "DELETE", path: "announcements/:id", permission: "announcements.write", handler: deleteAnnouncement },
  { method: "GET", path: "flags", permission: "flags.read", handler: async (ctx) => ({ items: await all(ctx, "SELECT * FROM feature_flags ORDER BY key") }) },
  { method: "POST", path: "flags", permission: "flags.write", handler: createFlag },
  { method: "PATCH", path: "flags/:key", permission: "flags.write", handler: updateFlag },
  { method: "GET", path: "settings", permission: "settings.read", handler: async (ctx) => ({ items: await all(ctx, "SELECT * FROM system_settings ORDER BY key") }) },
  { method: "PATCH", path: "settings", permission: "settings.write", handler: updateSettings },
  { method: "GET", path: "admins", permission: "admins.read", handler: listAdmins },
  { method: "POST", path: "admins", permission: "admins.write", handler: createAdmin },
  { method: "PATCH", path: "admins/:id", permission: "admins.write", handler: updateAdmin },
  { method: "DELETE", path: "admins/:id", permission: "admins.write", handler: deleteAdmin },
  { method: "POST", path: "admins/:id/password", permission: "admins.write", handler: resetAdminPassword },
  { method: "POST", path: "admins/:id/reset-2fa", permission: "admins.write", handler: resetAdminTwoFactor },
  { method: "POST", path: "sessions/:id/revoke", permission: null, handler: revokeSession },
  { method: "POST", path: "auth/password", permission: null, handler: changeOwnPassword },
  { method: "GET", path: "audit", permission: "audit.read", handler: listAudit },
  { method: "GET", path: "compliance", permission: "compliance.read", handler: compliance },
  { method: "PATCH", path: "data-requests/:id", permission: "compliance.write", handler: updateDataRequest },
];

function match(route: Route, method: string, segments: string[]) {
  if (route.method !== method) return null;
  const parts = route.path.split("/");
  if (parts.length !== segments.length) return null;
  const params: Record<string, string> = {};
  for (let index = 0; index < parts.length; index += 1) {
    if (parts[index].startsWith(":")) params[parts[index].slice(1)] = decodeURIComponent(segments[index]).slice(0, 120);
    else if (parts[index] !== segments[index]) return null;
  }
  return params;
}

const noStore = { "cache-control": "no-store", "x-content-type-options": "nosniff" };
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => Response.json(body, { status, headers: { ...noStore, ...headers } });

async function readBody(request: Request): Promise<Body> {
  if (request.method === "GET" || request.method === "DELETE") return {};
  // Ortak okuyucu: Content-Length ile büyük gövde okunmadan reddedilir.
  return await readJsonObject(request, 64_000) as Body;
}

export async function handleAdminRequest(request: Request, segments: string[]): Promise<Response> {
  try {
    const { assertSameOrigin } = await import("./auth");
    assertSameOrigin(request);
    await ensureAdminReady();
    const method = request.method.toUpperCase();
    const path = segments.join("/");
    const body = await readBody(request);

    if (path === "auth/session" && method === "GET") {
      const ctx = await currentAdmin(request);
      if (!ctx) return json({ authenticated: false, setupNeeded: await adminSetupNeeded(), expired: hasAdminCookie(request) }, 401);
      return json({ authenticated: true, admin: ctx.admin, permissions: permissionsFor(ctx.admin.role), twoFactorSetupRequired: await twoFactorSetupRequired(ctx) });
    }
    if (path === "auth/login" && method === "POST") {
      const email = typeof body.email === "string" ? body.email : "";
      const password = typeof body.password === "string" ? body.password.slice(0, 200) : "";
      if (!email || !password) throw bad("E-posta ve şifre gerekli.");
      const code = typeof body.code === "string" ? body.code.slice(0, 20) : "";
      const result = await login(request, email, password, code);
      // Şifre doğru, iki adımlı doğrulama açık ve kod henüz verilmedi: oturum açılmaz, istemci kod adımını gösterir.
      if ("twoFactorRequired" in result) return json({ twoFactorRequired: true });
      return json({ admin: result.admin, permissions: permissionsFor(result.admin.role), recoveryCodesLeft: result.recoveryLeft, twoFactorSetupRequired: result.setupRequired }, 200, { "set-cookie": result.cookie });
    }
    if (path === "auth/logout" && method === "POST") {
      const ctx = await currentAdmin(request);
      if (ctx) await logout(ctx);
      return json({ ok: true }, 200, { "set-cookie": clearedCookie(request) });
    }
    if (segments[0] === "export" && segments.length === 2 && method === "GET") {
      const spec = EXPORTS[segments[1]];
      if (!spec) throw new AdminHttpError(404, "Dışa aktarım bulunamadı.");
      const ctx = await requireAdmin(request, spec.permission);
      const filter = spec.filter?.(ctx, new URL(request.url).searchParams);
      const rows = await all<Record<string, unknown>>(ctx, `${spec.select} ${filter?.sql() ?? ""} ORDER BY ${spec.order} LIMIT 10000`, ...(filter?.binds ?? []));
      await audit(ctx, "export.csv", "system", segments[1], `${segments[1]} CSV olarak dışa aktarıldı (${rows.length} satır)`);
      return new Response("\uFEFF" + csv(rows, selectColumns(spec.select)), { headers: { ...noStore, "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="qualytiq-${segments[1]}-${new Date().toISOString().slice(0, 10)}.csv"` } });
    }

    for (const route of ROUTES) {
      const params = match(route, method, segments);
      if (!params) continue;
      const ctx = await requireAdmin(request, route.permission ?? undefined, route.path);
      const url = new URL(request.url);
      const result = await route.handler(ctx, { params, body, query: url.searchParams, request });
      // Akışlı uçlar (AI test laboratuvarı) yanıtı kendisi üretir.
      return result instanceof Response ? result : json(result);
    }
    return json({ error: "Uç nokta bulunamadı." }, 404);
  } catch (error) {
    if (error instanceof AdminHttpError || error instanceof AiError) return json({ error: error.message }, error.status);
    console.error("[admin]", error);
    return json({ error: "Sunucu hatası. Ayrıntı sunucu günlüğünde." }, 500);
  }
}
