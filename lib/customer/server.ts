import { ensureAdminReady } from "@/lib/admin/server/bootstrap";
import { AdminHttpError, getD1, newId, nowIso, sha256Hex, type D1Like } from "@/lib/admin/server/runtime";
import { recordUsage, type UsageLog } from "@/lib/ai/server";
import { PERMISSION, can, sanitizeCustomRoles, sanitizeRolePermissions, withRoleOverrides, type CustomRoleDefinition, type Permission, type RolePermissions } from "@/lib/team-permissions";
import { platformNotices } from "./platform";
import { parseCycle } from "@/lib/billing/cycles";
import { quotaThresholdCrossed } from "@/lib/notifications/server";

/*
 * Müşteri paneli ↔ platform veritabanı köprüsü (/api/customer/*).
 * Tarayıcı ilk açılışta rastgele bir istemci anahtarı üretir (localStorage); veritabanında yalnız SHA-256
 * özeti tutulur ve işletme/kullanıcı kaydına eşlenir. Böylece /admin gerçek müşteri, paket, AI kullanımı ve
 * destek taleplerini görür; yöneticinin yaptığı paket/hak değişiklikleri müşteri paneline geri yansır.
 * Gerçek kimlik doğrulama bağlandığında istemci anahtarının yerini oturum alır; uçların sözleşmesi değişmez.
 */

export type CustomerIdentity = { orgId: string; userId: string; email: string };

const CLIENT_PATTERN = /^[a-f0-9]{32,64}$/;
const openLimit = (value: number | null): number | null => (value !== null && value >= 999 ? null : value);
const PLAN_KEYS = ["trial", "starter", "growth", "pro", "enterprise"] as const;
const TICKET_CATEGORIES = ["account", "billing", "integration", "ai", "reports", "bug", "other"] as const;
const PRIORITIES = ["low", "normal", "high", "urgent"] as const;

const bad = (message: string) => new AdminHttpError(400, message);
const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

export async function db() {
  await ensureAdminReady();
  return getD1();
}

export async function setting(d1: D1Like, key: string, fallback: string) {
  const row = await d1.prepare("SELECT value FROM system_settings WHERE key = ?").bind(key).first<{ value: string }>();
  return row?.value ?? fallback;
}

export async function resolveClient(d1: D1Like, clientId: unknown): Promise<CustomerIdentity | null> {
  if (typeof clientId !== "string" || !CLIENT_PATTERN.test(clientId)) return null;
  const row = await d1.prepare(`SELECT c.org_id, c.user_id, u.email FROM customer_clients c JOIN platform_users u ON u.id = c.user_id WHERE c.client_hash = ? AND u.status NOT IN ('suspended', 'deleted')`)
    .bind(await sha256Hex(clientId)).first<{ org_id: string; user_id: string; email: string }>();
  return row ? { orgId: row.org_id, userId: row.user_id, email: row.email } : null;
}

/** Kullanıcının rolü, işletmenin özel rolleri (org_settings.customRoles) ve hazır rollerin işletmeye özel izinleri (org_settings.rolePermissions). */
export async function roleContext(d1: D1Like, identity: CustomerIdentity): Promise<{ role: string; customRoles: CustomRoleDefinition[]; rolePermissions: RolePermissions }> {
  const [user, settings] = await Promise.all([
    d1.prepare("SELECT role FROM platform_users WHERE id = ?").bind(identity.userId).first<{ role: string }>(),
    d1.prepare("SELECT settings FROM org_settings WHERE org_id = ?").bind(identity.orgId).first<{ settings: string }>(),
  ]);
  let customRoles: CustomRoleDefinition[] = [];
  let rolePermissions: RolePermissions = {};
  try {
    const parsed = JSON.parse(settings?.settings ?? "{}") as { customRoles?: unknown; rolePermissions?: unknown };
    customRoles = sanitizeCustomRoles(parsed.customRoles);
    rolePermissions = sanitizeRolePermissions(parsed.rolePermissions);
  } catch { customRoles = []; rolePermissions = {}; }
  // Hazır rollerin işletmeye özel izinleri aynı listeyle taşınır: tüm can() denetimleri bunları uygular.
  return { role: user?.role ?? "Viewer", customRoles: withRoleOverrides(customRoles, rolePermissions), rolePermissions };
}

/** Owner dışı kullanıcının şube kapsamı (Ekip › Erişim); kapsam yoksa null = tüm şubeler. */
export async function userBranchScope(d1: D1Like, userId: string | null): Promise<Set<string> | null> {
  if (!userId) return null;
  const row = await d1.prepare("SELECT role, branch_scope FROM platform_users WHERE id = ?").bind(userId).first<{ role: string; branch_scope: string | null }>();
  if (!row?.branch_scope || row.role === "Owner") return null;
  try {
    const list = JSON.parse(row.branch_scope);
    return Array.isArray(list) && list.length ? new Set(list.map(String)) : null;
  } catch {
    return null;
  }
}

/** Rol izni yoksa 403 (hazır roller matristen, özel roller işletme ayarlarından; Owner her zaman yetkili). */
export async function requirePermission(d1: D1Like, identity: CustomerIdentity, permission: Permission) {
  const { role, customRoles } = await roleContext(d1, identity);
  if (!can(role, permission, customRoles)) throw new AdminHttpError(403, `Bu işlem için yetkiniz yok (${permission.split(" · ")[1]}). Rolünüz: ${role}.`);
}

async function requireClient(d1: D1Like, clientId: unknown) {
  const identity = await resolveClient(d1, clientId);
  if (!identity) throw new AdminHttpError(401, "Oturum bulunamadı. Sayfayı yenileyin.");
  return identity;
}

type OrgRow = {
  id: string; name: string; plan: string; status: string; trial_ends_at: string | null; renews_at: string | null; ai_quota: number; ai_used: number; ai_bonus: number;
  extra_seats: number; extra_branches: number | null; custom_user_limit: number | null; custom_branch_limit: number | null; branches: number;
  billing_cycle: string; auto_renew: number; payment_method: string | null; scheduled_change: string | null; paddle_subscription_id: string | null; pending_plan: string | null; pending_cycle: string | null;
};

export async function subscription(d1: D1Like, orgId: string, userId?: string) {
  const org = await d1.prepare("SELECT * FROM organizations WHERE id = ?").bind(orgId).first<OrgRow>();
  if (!org) throw new AdminHttpError(404, "İşletme bulunamadı.");
  const plan = await d1.prepare("SELECT users, businesses, branches FROM plans WHERE key = ?").bind(org.plan).first<{ users: number; businesses: number; branches: number | null }>();
  const user = userId ? await d1.prepare("SELECT name, email, role, password_hash, avatar, two_factor, email_verified_at FROM platform_users WHERE id = ?").bind(userId).first<{ name: string; email: string; role: string; password_hash: string | null; avatar: string | null; two_factor: number; email_verified_at: string | null }>() : null;
  const trialExpired = org.status === "trial" && Boolean(org.trial_ends_at) && new Date(org.trial_ends_at as string).getTime() < Date.now();
  const planKey = (PLAN_KEYS as readonly string[]).includes(org.plan) ? org.plan : "trial";
  return {
    orgId: org.id,
    orgName: org.name === "Adsız işletme" ? "" : org.name,
    plan: planKey,
    status: trialExpired ? "trial_expired" : org.status,
    trialEndsAt: org.trial_ends_at,
    renewsAt: org.renews_at,
    aiQuota: org.ai_quota + org.ai_bonus,
    aiUsed: org.ai_used,
    // 999 ve üstü (Enterprise varsayılanı) müşteriye sınırsız (null) gösterilir.
    userLimit: openLimit(org.custom_user_limit ?? (plan ? plan.users + org.extra_seats : null)),
    businessLimit: openLimit(org.custom_branch_limit ?? plan?.businesses ?? null),
    // Şube sınırı: paket şubesi (en fazla 5) + satın alınan ek şube (lib/billing/addons.ts).
    branchLimit: openLimit(plan ? (plan.branches ?? 1) + (org.extra_branches ?? 0) : null),
    extraSeats: org.extra_seats,
    extraBranches: org.extra_branches ?? 0,
    autoRenew: Boolean(org.auto_renew),
    billingCycle: parseCycle(org.billing_cycle),
    paymentMethod: ((): { brand: string; last4: string; expires: string } | null => { try { return org.payment_method ? JSON.parse(org.payment_method) : null; } catch { return null; } })(),
    scheduledChange: ((): { action: string; effectiveAt: string } | null => { try { return org.scheduled_change ? JSON.parse(org.scheduled_change) : null; } catch { return null; } })(),
    // Dönem sonunda uygulanacak düşürme (lib/billing/paddle.ts › changePlan).
    pendingChange: org.pending_plan && (PLAN_KEYS as readonly string[]).includes(org.pending_plan) ? { plan: org.pending_plan, cycle: parseCycle(org.pending_cycle), effectiveAt: org.renews_at } : null,
    hasProviderSubscription: Boolean(org.paddle_subscription_id),
    syncedAt: nowIso(),
    user: user ? { name: user.name, email: user.email, role: user.role, hasPassword: Boolean(user.password_hash), avatar: user.avatar ?? null, twoFactor: Boolean(user.two_factor), emailVerified: Boolean(user.email_verified_at) } : null,
    // /admin'den yönetilen duyuru, olay, bakım modu ve özellik bayrakları (lib/customer/platform.ts).
    platform: await platformNotices(d1, org.id, planKey, userId),
  };
}

/* ------------------------------------------------------------------ Eşitleme */

export async function syncCustomer(body: Record<string, unknown>) {
  const d1 = await db();
  const clientId = body.clientId;
  if (typeof clientId !== "string" || !CLIENT_PATTERN.test(clientId)) throw bad("İstemci anahtarı geçersiz.");
  const profile = (body.profile && typeof body.profile === "object" ? body.profile : {}) as Record<string, unknown>;
  const business = (body.business && typeof body.business === "object" ? body.business : {}) as Record<string, unknown>;
  const name = text(profile.name, 80);
  const orgName = text(business.name, 120);
  const now = nowIso();
  const existing = await resolveClient(d1, clientId);
  // Panel yalnız giriş yapmış (veya giriş bağlantısıyla bağlanmış) tarayıcıya açılır; işletme yalnız kayıtla oluşur (lib/customer/auth.ts).
  if (!existing) throw new AdminHttpError(401, "Oturum açmanız gerekiyor.");


  const statements = [
    // Yalnız bu tarayıcının oturumu: 30 günlük boşta kalma süresi oturum başına işler (lib/security/session.ts).
    d1.prepare("UPDATE customer_clients SET last_seen_at = ? WHERE client_hash = ?").bind(now, await sha256Hex(clientId)),
    // E-posta giriş kimliğidir; yalnız kayıt/giriş akışında belirlenir. İki adımlı doğrulama yalnız Hesabım › Güvenlik ucundan değişir.
    d1.prepare("UPDATE platform_users SET name = COALESCE(NULLIF(?, ''), name), last_active_at = ? WHERE id = ?")
      .bind(name, now, existing.userId),
  ];
  // İşletme kartı (ad, sektör, konum) yalnız Şirket ayarları izniyle; sahip e-postası yalnız Owner'dan doldurulur.
  // Eşitleme her açılışta tarayıcıdaki onboarding verisini gönderir; izinsiz ekip üyesi işletme adını değiştiremez.
  const { role, customRoles } = await roleContext(d1, existing);
  const canEditOrg = can(role, PERMISSION.settings, customRoles);
  // Sahip e-postası tarayıcının gönderdiği değerden değil, oturumdaki hesabın adresinden gelir.
  const ownerEmail = role === "Owner" ? existing.email : "";
  if (orgName && canEditOrg) {
    statements.push(d1.prepare(`UPDATE organizations SET name = ?, sector = COALESCE(NULLIF(?, ''), sector), city = COALESCE(NULLIF(?, ''), city), country = COALESCE(NULLIF(?, ''), country),
      owner_email = CASE WHEN owner_email = '' THEN ? ELSE owner_email END, updated_at = ? WHERE id = ?`)
      .bind(orgName, text(business.sector, 60), text(business.city, 60), text(business.country, 60), ownerEmail, now, existing.orgId));
  } else if (ownerEmail) {
    statements.push(d1.prepare("UPDATE organizations SET owner_email = ? WHERE id = ? AND owner_email = ''").bind(ownerEmail, existing.orgId));
  }
  await d1.batch(statements);
  return subscription(d1, existing.orgId, existing.userId);
}

/* ------------------------------------------------------------------ AI hakkı */

/** Paket AI yanıt hakkından düşer; hak dolduysa veya deneme bittiyse reddeder. */
export async function consumeAiReplies(body: Record<string, unknown>) {
  const d1 = await db();
  const identity = await requireClient(d1, body.clientId);
  await requirePermission(d1, identity, "AI Merkezi · AI taslağı üretme");
  const count = Math.max(1, Math.min(50, Number(body.count) || 1));
  const current = await subscription(d1, identity.orgId);
  if (current.status === "trial_expired") throw new AdminHttpError(402, "Deneme süreniz doldu. Devam etmek için bir paket seçin.");
  if (current.status === "suspended" || current.status === "cancelled") throw new AdminHttpError(402, "Aboneliğiniz etkin değil.");
  if (current.aiUsed + count > current.aiQuota) throw new AdminHttpError(402, `AI yanıt hakkınız doldu (${current.aiUsed}/${current.aiQuota}).`);
  const result = await d1.prepare("UPDATE organizations SET ai_used = ai_used + ?, updated_at = ? WHERE id = ? AND ai_used + ? <= ai_quota + ai_bonus").bind(count, nowIso(), identity.orgId, count).run() as { meta?: { changes?: number } };
  if (result?.meta?.changes === 0) throw new AdminHttpError(402, "AI yanıt hakkınız doldu.");
  await quotaThresholdCrossed(d1, identity.orgId, current.aiUsed, current.aiUsed + count, current.aiQuota);
  return subscription(d1, identity.orgId);
}

/* ------------------------------------------------------------ AI istek kaydı */

export type AiRequestLog = Omit<UsageLog, "identity"> & { clientId?: unknown };

/** Asistan ve destek botu istekleri: istemci anahtarından kişi/işletme çözülür, kayıt lib/ai/server.ts ile yazılır. */
export async function logAiRequest(log: AiRequestLog) {
  let identity: CustomerIdentity | null = null;
  try { identity = await resolveClient(await db(), log.clientId); } catch { identity = null; }
  const { clientId: _clientId, ...rest } = log;
  void _clientId;
  await recordUsage({ ...rest, identity: identity ?? { orgId: null, userId: null, email: "" } });
}

/** İstemci anahtarını kimliğe çevirir (yoksa null); AI uçları maliyet kaydı için kullanır. */
export async function identityFor(clientId: unknown) {
  try { return await resolveClient(await db(), clientId); } catch { return null; }
}

/* ---------------------------------------------------------- Destek talepleri */

type TicketRow = { id: string; number: number; subject: string; category: string; priority: string; status: string; created_at: string; updated_at: string };

export async function listCustomerTickets(clientId: unknown) {
  const d1 = await db();
  const identity = await requireClient(d1, clientId);
  const tickets = (await d1.prepare("SELECT id, number, subject, category, priority, status, created_at, updated_at FROM support_tickets WHERE org_id = ? ORDER BY updated_at DESC LIMIT 100").bind(identity.orgId).all<TicketRow>()).results;
  const messages = tickets.length
    ? (await d1.prepare(`SELECT id, ticket_id, author, author_type, body, created_at FROM ticket_messages WHERE author_type != 'note' AND ticket_id IN (${tickets.map(() => "?").join(",")}) ORDER BY created_at`).bind(...tickets.map((ticket) => ticket.id)).all<{ id: string; ticket_id: string; author: string; author_type: string; body: string; created_at: string }>()).results
    : [];
  return {
    tickets: tickets.map((ticket) => ({
      ...ticket,
      messages: messages.filter((message) => message.ticket_id === ticket.id).map((message) => ({ id: message.id, author: message.author, author_type: message.author_type, body: message.body, created_at: message.created_at })),
    })),
  };
}

export async function createCustomerTicket(body: Record<string, unknown>) {
  const d1 = await db();
  const identity = await requireClient(d1, body.clientId);
  const subject = text(body.subject, 140);
  const message = text(body.body, 5000);
  if (subject.length < 4) throw bad("Konu en az 4 karakter olmalı.");
  if (message.length < 10) throw bad("Açıklama en az 10 karakter olmalı.");
  const category = (TICKET_CATEGORIES as readonly string[]).includes(String(body.category)) ? String(body.category) : "other";
  const priority = (PRIORITIES as readonly string[]).includes(String(body.priority)) ? String(body.priority) : "normal";
  const user = await d1.prepare("SELECT name, email FROM platform_users WHERE id = ?").bind(identity.userId).first<{ name: string; email: string }>();
  const given = text(body.email, 160).toLocaleLowerCase("en-US");
  const email = user?.email || (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(given) ? given : "");
  if (!email) throw bad("Yanıt alabilmeniz için bir e-posta adresi yazın.");
  // Talepte verilen adres yalnız bu talebin yanıtı içindir; doğrulanmadığı için kullanıcı kaydına yazılmaz
  // (e-postaya bağlı kişisel veri dışa aktarımı başkasının adresiyle doldurulamasın).
  const id = newId("tkt");
  const now = nowIso();
  // Talep numarası ekleme sorgusunun içinde hesaplanır: eşzamanlı iki talep aynı numarayı alamaz.
  await d1.batch([
    d1.prepare("INSERT INTO support_tickets (id, number, org_id, requester_email, subject, category, priority, status, assignee_id, created_at, updated_at) SELECT ?, COALESCE(MAX(number), 1000) + 1, ?, ?, ?, ?, ?, 'open', NULL, ?, ? FROM support_tickets")
      .bind(id, identity.orgId, email, subject, category, priority, now, now),
    d1.prepare("INSERT INTO ticket_messages (id, ticket_id, author, author_type, body, created_at) VALUES (?, ?, ?, 'customer', ?, ?)").bind(newId("msg"), id, user?.name || email, message, now),
  ]);
  return { id };
}

async function ownTicket(d1: D1Like, identity: CustomerIdentity, ticketId: string) {
  const ticket = await d1.prepare("SELECT id, status FROM support_tickets WHERE id = ? AND org_id = ?").bind(ticketId.slice(0, 60), identity.orgId).first<{ id: string; status: string }>();
  if (!ticket) throw new AdminHttpError(404, "Talep bulunamadı.");
  return ticket;
}

export async function replyCustomerTicket(ticketId: string, body: Record<string, unknown>) {
  const d1 = await db();
  const identity = await requireClient(d1, body.clientId);
  const ticket = await ownTicket(d1, identity, ticketId);
  const message = text(body.body, 5000);
  if (message.length < 2) throw bad("Mesaj boş olamaz.");
  const user = await d1.prepare("SELECT name, email FROM platform_users WHERE id = ?").bind(identity.userId).first<{ name: string; email: string }>();
  const now = nowIso();
  await d1.batch([
    d1.prepare("INSERT INTO ticket_messages (id, ticket_id, author, author_type, body, created_at) VALUES (?, ?, ?, 'customer', ?, ?)").bind(newId("msg"), ticket.id, user?.name || user?.email || "Müşteri", message, now),
    d1.prepare("UPDATE support_tickets SET status = 'open', updated_at = ? WHERE id = ?").bind(now, ticket.id),
  ]);
  return { ok: true };
}

export async function setCustomerTicketStatus(ticketId: string, body: Record<string, unknown>) {
  const d1 = await db();
  const identity = await requireClient(d1, body.clientId);
  const ticket = await ownTicket(d1, identity, ticketId);
  const status = body.status === "open" ? "open" : "resolved";
  await d1.prepare("UPDATE support_tickets SET status = ?, updated_at = ? WHERE id = ?").bind(status, nowIso(), ticket.id).run();
  return { ok: true };
}
