import { AdminHttpError, appUrl, newId, nowIso, randomToken, sha256Hex, type D1Like } from "@/lib/admin/server/runtime";
import { sendTemplate } from "@/lib/email/server";
import { requestOrigin } from "@/lib/runtime-context";
import { RATE_RULES, enforceRateLimit } from "@/lib/security/rate-limit";
import { PERMISSION, can, permissionsFor, sanitizeRolePermissions, type CustomRoleDefinition, type RolePermissions } from "@/lib/team-permissions";
import { reviewDb } from "@/lib/reviews/server";
import { resolveClient, roleContext } from "./server";
import { assertConnectionWithin } from "@/lib/integrations/server";

/*
 * Ekip ve davetler (Envanter §6.8, yalnız sunucu). Kullanıcılar işletmenin platform_users kayıtlarıdır; davet,
 * "invited" durumunda kullanıcı açar ve 7 gün geçerli tek kullanımlık katılım bağlantısı (/access/<kod>) üretir.
 * Bağlantıyı açan tarayıcı o kullanıcı olarak işletmeye bağlanır ve kullanıcı "active" olur. Kod yalnız üretildiği
 * yanıtta görünür; veritabanında özeti tutulur. Davet, rol değişikliği ve kaldırma yalnız Owner/Admin içindir.
 */

const INVITE_DAYS = 7;
const ROLES = ["Admin", "Manager", "Viewer"] as const;
/** Yalnız hazır roller atanabilir (Owner verilemez; özel roller kaldırıldı). */
const validRole = (value: unknown) => typeof value === "string" && ROLES.includes(value.trim() as typeof ROLES[number]) ? value.trim() : null;
const bad = (message: string) => new AdminHttpError(400, message);
/** Yetki yükseltme önlemi: Owner dışında kimse sahip olmadığı bir izni rol tanımına koyamaz veya o izni taşıyan rolü atayamaz. */
const grantsMore = (actorRole: string, permissions: readonly string[], customRoles: readonly CustomRoleDefinition[]) => {
  if (actorRole === "Owner") return false;
  const own = permissionsFor(actorRole, customRoles);
  return permissions.some((permission) => !own.includes(permission));
};
const ESCALATION = "Sahip olmadığınız bir izni veremezsiniz. Bu rolü işletme sahibi (Owner) atayabilir veya düzenleyebilir.";

type UserRow = { id: string; name: string; email: string; role: string; status: string; last_active_at: string | null; created_at: string; branch_scope: string | null; avatar: string | null };
type CodeRow = { user_id: string; expires_at: string; used_at: string | null; created_at: string; created_by: string };

export type TeamMemberDto = { id: string; name: string; email: string; avatar: string | null; role: string; status: "Aktif" | "Askıda" | "Davet bekliyor"; lastActiveAt: string | null; createdAt: string; you: boolean; branches: string[] | null };
export type TeamInvitationDto = { userId: string; email: string; role: string; invitedBy: string; sentAt: string; expiresAt: string; status: "Bekliyor" | "Süresi doldu" };
export type TeamSnapshot = { members: TeamMemberDto[]; invitations: TeamInvitationDto[]; userLimit: number | null; canManage: boolean; customRoles: CustomRoleDefinition[]; rolePermissions: RolePermissions; myRole: string };

/** Saklanan şube kapsamı: geçerli ve boş olmayan liste, aksi hâlde null (tüm şubeler). */
function parseScope(raw: string | null): string[] | null {
  try {
    const list = JSON.parse(raw ?? "null");
    return Array.isArray(list) && list.length ? list.map(String) : null;
  } catch {
    return null;
  }
}

async function context(clientId: unknown) {
  const d1 = await reviewDb();
  const identity = await resolveClient(d1, clientId);
  if (!identity) throw new AdminHttpError(401, "Oturum bulunamadı. Sayfayı yenileyin.");
  const { role, customRoles, rolePermissions } = await roleContext(d1, identity);
  return { d1, identity, role, customRoles, rolePermissions, canManage: can(role, PERMISSION.team, customRoles), canIntegrate: can(role, PERMISSION.integrations, customRoles) };
}

async function userLimit(d1: D1Like, orgId: string) {
  const org = await d1.prepare("SELECT plan, extra_seats, custom_user_limit FROM organizations WHERE id = ?").bind(orgId).first<{ plan: string; extra_seats: number; custom_user_limit: number | null }>();
  if (!org) return null;
  if (org.custom_user_limit !== null) return org.custom_user_limit;
  const plan = await d1.prepare("SELECT users FROM plans WHERE key = ?").bind(org.plan).first<{ users: number }>();
  return plan ? plan.users + org.extra_seats : null;
}

export async function teamSnapshot(clientId: unknown): Promise<TeamSnapshot> {
  const { d1, identity, canManage, customRoles, rolePermissions, role } = await context(clientId);
  const users = (await d1.prepare("SELECT id, name, email, role, status, last_active_at, created_at, branch_scope, avatar FROM platform_users WHERE org_id = ? AND status != 'deleted' ORDER BY CASE role WHEN 'Owner' THEN 0 WHEN 'Admin' THEN 1 WHEN 'Manager' THEN 2 ELSE 3 END, created_at").bind(identity.orgId).all<UserRow>()).results;
  const codes = (await d1.prepare("SELECT user_id, expires_at, used_at, created_at, created_by FROM access_codes WHERE org_id = ? AND used_at IS NULL ORDER BY created_at DESC").bind(identity.orgId).all<CodeRow>()).results;
  const now = Date.now();
  const invitations: TeamInvitationDto[] = users.filter((user) => user.status === "invited").map((user) => {
    const code = codes.find((item) => item.user_id === user.id);
    return {
      userId: user.id, email: user.email, role: user.role, invitedBy: code?.created_by ?? "—", sentAt: code?.created_at ?? user.created_at,
      expiresAt: code?.expires_at ?? user.created_at, status: code && new Date(code.expires_at).getTime() > now ? "Bekliyor" : "Süresi doldu",
    };
  });
  return {
    members: users.map((user) => ({
      id: user.id, name: user.name, email: user.email, avatar: user.avatar ?? null, role: user.role, lastActiveAt: user.last_active_at, createdAt: user.created_at, you: user.id === identity.userId,
      branches: user.role === "Owner" || !user.branch_scope ? null : (() => { try { const list = JSON.parse(user.branch_scope ?? "null"); return Array.isArray(list) ? list.map(String) : null; } catch { return null; } })(),
      status: user.status === "invited" ? "Davet bekliyor" : user.status === "suspended" ? "Askıda" : "Aktif",
    })),
    invitations, userLimit: await userLimit(d1, identity.orgId), canManage, customRoles: customRoles.filter((item) => !item.builtin), rolePermissions, myRole: role,
  };
}

async function issueCode(d1: D1Like, orgId: string, userId: string, by: string) {
  const code = randomToken(24);
  await d1.batch([
    d1.prepare("DELETE FROM access_codes WHERE user_id = ? AND used_at IS NULL").bind(userId),
    d1.prepare("INSERT INTO access_codes (code_hash, org_id, user_id, created_by, expires_at, used_at, created_at) VALUES (?, ?, ?, ?, ?, NULL, ?)")
      .bind(await sha256Hex(code), orgId, userId, by, new Date(Date.now() + INVITE_DAYS * 86_400_000).toISOString(), nowIso()),
  ]);
  return { path: `/access/${code}`, expiresInDays: INVITE_DAYS };
}

/** Davet e-postası (/admin › E-posta şablonları › Ekip daveti). Bağlantı panelde de gösterilir; e-posta gitmezse elle paylaşılır. */
async function emailInvite(d1: D1Like, identity: { orgId: string; userId: string; email: string }, to: string, role: string, path: string) {
  const [org, inviter] = await Promise.all([
    d1.prepare("SELECT name FROM organizations WHERE id = ?").bind(identity.orgId).first<{ name: string }>(),
    d1.prepare("SELECT name FROM platform_users WHERE id = ?").bind(identity.userId).first<{ name: string }>(),
  ]);
  const result = await sendTemplate(d1, "invite_user", to, { inviter_name: inviter?.name || identity.email, business_name: org?.name ?? "İşletme", role, invite_url: `${await appUrl(requestOrigin())}${path}` }, { orgId: identity.orgId });
  return result.sent;
}

export async function teamAction(clientId: unknown, path: string[], body: Record<string, unknown>) {
  const { d1, identity, canManage, customRoles, role: actorRole } = await context(clientId);
  if (!canManage) throw new AdminHttpError(403, "Ekip yönetimi izniniz yok.");

  /* Hazır rollerin (Admin/Manager/Viewer) işletmeye özel izinleri: yalnız Owner değiştirir; boş gövde varsayılana döndürür. */
  if (path[1] === "role-permissions") {
    if (actorRole !== "Owner") throw new AdminHttpError(403, "Rol izinlerini yalnız işletme sahibi (Owner) değiştirebilir.");
    const org = await d1.prepare("SELECT plan FROM organizations WHERE id = ?").bind(identity.orgId).first<{ plan: string }>();
    // Ekip sayfasıyla aynı paket: Growth ve üzeri (lib/plan-access.ts › team.permissions).
    if (!org || org.plan === "trial" || org.plan === "starter") throw new AdminHttpError(402, "Rol izinlerini düzenlemek için Growth veya üzeri bir pakete geçin.");
    const permissions = sanitizeRolePermissions(body.permissions);
    const value = JSON.stringify(permissions);
    await d1.prepare(`INSERT INTO org_settings (org_id, settings, updated_at) VALUES (?, json_set('{}', '$.rolePermissions', json(?)), ?)
      ON CONFLICT(org_id) DO UPDATE SET settings = json_set(CASE WHEN json_valid(org_settings.settings) THEN org_settings.settings ELSE '{}' END, '$.rolePermissions', json(?)), updated_at = excluded.updated_at`)
      .bind(identity.orgId, value, nowIso(), value).run();
    return { ok: true, permissions };
  }

  const by = identity.email || "Panel";
  // Şube kapsamlı düzenleyici yalnız kendi şubeleri içinde kalan kullanıcıları yönetir ve kimseye kendinden geniş şube veremez.
  const actorRow = await d1.prepare("SELECT branch_scope FROM platform_users WHERE id = ?").bind(identity.userId ?? "").first<{ branch_scope: string | null }>();
  const actorScope = actorRole === "Owner" ? null : parseScope(actorRow?.branch_scope ?? null);
  const within = (scope: string[] | null) => !actorScope || (scope !== null && scope.every((name) => actorScope.includes(name)));
  const SCOPE_ESCALATION = "Yalnız kendi şubeleriniz kapsamındaki kullanıcıları yönetebilirsiniz.";

  if (path[1] === "invite") {
    const email = typeof body.email === "string" ? body.email.trim().toLocaleLowerCase("tr-TR").slice(0, 160) : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad("Geçerli bir e-posta adresi girin.");
    const role = validRole(body.role);
    if (!role) throw bad("Rol geçersiz.");
    if (grantsMore(actorRole, permissionsFor(role, customRoles), customRoles)) throw new AdminHttpError(403, ESCALATION);
    const existing = await d1.prepare("SELECT id, status FROM platform_users WHERE org_id = ? AND email = ? AND status != 'deleted'").bind(identity.orgId, email).first<{ id: string; status: string }>();
    if (existing && existing.status !== "invited") throw bad("Bu e-posta zaten ekipte.");
    if (existing) throw bad("Bu adrese bekleyen bir davet var; Davetler'den yeniden gönderin.");
    const limit = await userLimit(d1, identity.orgId);
    const count = await d1.prepare("SELECT COUNT(*) AS count FROM platform_users WHERE org_id = ? AND status != 'deleted'").bind(identity.orgId).first<{ count: number }>();
    if (limit !== null && (count?.count ?? 0) >= limit) throw new AdminHttpError(402, `Paketiniz en fazla ${limit} kullanıcı içerir (bekleyen davetler dahil). Ek kullanıcı için Abonelik'i kullanın.`);
    await enforceRateLimit(d1, `invite:org:${identity.orgId}`, RATE_RULES.invite);
    const id = newId("usr");
    const name = typeof body.name === "string" && body.name.trim() ? body.name.trim().slice(0, 80) : email.split("@")[0];
    // Kapsamlı düzenleyicinin davet ettiği kullanıcı onun şubeleriyle başlar.
    // Koşullu ekleme: eşzamanlı davetler kullanıcı sınırını aşamaz ve aynı adrese ikinci kayıt açamaz.
    const inserted = await d1.prepare(`INSERT INTO platform_users (id, org_id, name, email, role, status, two_factor, sessions, last_active_at, created_at, branch_scope)
      SELECT ?, ?, ?, ?, ?, 'invited', 0, 0, NULL, ?, ?
      WHERE (? IS NULL OR (SELECT COUNT(*) FROM platform_users WHERE org_id = ? AND status != 'deleted') < ?)
        AND NOT EXISTS (SELECT 1 FROM platform_users WHERE org_id = ? AND email = ? AND status != 'deleted')`)
      .bind(id, identity.orgId, name, email, role, nowIso(), actorScope ? JSON.stringify(actorScope) : null, limit, identity.orgId, limit, identity.orgId, email).run() as { meta?: { changes?: number } };
    if (inserted?.meta?.changes === 0) throw new AdminHttpError(409, "Davet oluşturulamadı: kullanıcı sınırı doldu veya bu adrese davet zaten var.");
    const issued = await issueCode(d1, identity.orgId, id, by);
    return { ok: true, userId: id, ...issued, emailed: await emailInvite(d1, identity, email, role, issued.path) };
  }

  const userId = path[1];
  if (typeof userId !== "string" || !/^[a-z]+_[a-z0-9]{6,40}$/i.test(userId)) throw new AdminHttpError(404, "Kullanıcı bulunamadı.");
  const user = await d1.prepare("SELECT id, role, status, branch_scope FROM platform_users WHERE id = ? AND org_id = ? AND status != 'deleted'").bind(userId, identity.orgId).first<{ id: string; role: string; status: string; branch_scope: string | null }>();
  if (!user) throw new AdminHttpError(404, "Kullanıcı bulunamadı.");
  if (user.role === "Owner") throw bad("İşletme sahibinin (Owner) rolü ve erişimi buradan değiştirilemez.");
  if (user.id === identity.userId) throw bad("Kendi rolünüzü veya erişiminizi değiştiremezsiniz.");
  // Kendinden yetkili kullanıcıyı askıya alma, kaldırma, kapsamını veya rolünü değiştirme yok.
  if (grantsMore(actorRole, permissionsFor(user.role, customRoles), customRoles)) throw new AdminHttpError(403, "Sizden daha geniş yetkili bir kullanıcıyı değiştiremezsiniz.");
  if (!within(parseScope(user.branch_scope))) throw new AdminHttpError(403, SCOPE_ESCALATION);

  switch (path[2]) {
    case "resend":
      if (user.status !== "invited") throw bad("Bu kullanıcının bekleyen daveti yok.");
      await enforceRateLimit(d1, `invite:org:${identity.orgId}`, RATE_RULES.invite);
      {
        const issued = await issueCode(d1, identity.orgId, user.id, by);
        const invited = await d1.prepare("SELECT email FROM platform_users WHERE id = ?").bind(user.id).first<{ email: string }>();
        return { ok: true, ...issued, emailed: invited ? await emailInvite(d1, identity, invited.email, user.role, issued.path) : false };
      }
    case "scope": {
      // Şube kapsamı: "all" veya şube adları; boş liste kabul edilmez (kullanıcı hiçbir şubeyi göremez olurdu).
      const branches = body.branches === "all" ? null : Array.isArray(body.branches) ? [...new Set(body.branches.map((item) => String(item).trim().slice(0, 80)).filter(Boolean))].slice(0, 100) : undefined;
      if (branches === undefined || (branches && !branches.length)) throw bad("En az bir şube seçin veya tüm şubeleri verin.");
      if (!within(branches)) throw new AdminHttpError(403, "Yalnız kendi şubelerinizi atayabilirsiniz.");
      await d1.prepare("UPDATE platform_users SET branch_scope = ? WHERE id = ?").bind(branches ? JSON.stringify(branches) : null, user.id).run();
      return { ok: true };
    }
    case "role": {
      const role = validRole(body.role);
      if (!role) throw bad("Rol geçersiz.");
      // Hem verilen rol hem kullanıcının mevcut rolü düzenleyenin izinlerini aşamaz (üstündeki kullanıcıyı düşüremez).
      if (grantsMore(actorRole, permissionsFor(role, customRoles), customRoles) || grantsMore(actorRole, permissionsFor(user.role, customRoles), customRoles)) throw new AdminHttpError(403, ESCALATION);
      await d1.prepare("UPDATE platform_users SET role = ? WHERE id = ?").bind(role, user.id).run();
      return { ok: true };
    }
    case "suspend":
    case "activate":
      if (user.status === "invited") throw bad("Davet bekleyen kullanıcı askıya alınamaz; daveti iptal edin.");
      await d1.batch([
        d1.prepare("UPDATE platform_users SET status = ? WHERE id = ?").bind(path[2] === "suspend" ? "suspended" : "active", user.id),
        ...(path[2] === "suspend" ? [d1.prepare("DELETE FROM customer_clients WHERE user_id = ?").bind(user.id), d1.prepare("DELETE FROM login_challenges WHERE user_id = ?").bind(user.id)] : []),
      ]);
      return { ok: true };
    case "remove":
      // Davet iptali veya kullanıcıyı kaldırma: bağlı tarayıcılar ve kullanılmamış kodlar silinir; geçmiş kayıtlar korunur.
      await d1.batch([
        d1.prepare("UPDATE platform_users SET status = 'deleted' WHERE id = ?").bind(user.id),
        d1.prepare("DELETE FROM customer_clients WHERE user_id = ?").bind(user.id),
        d1.prepare("DELETE FROM access_codes WHERE user_id = ? AND used_at IS NULL").bind(user.id),
        d1.prepare("DELETE FROM login_challenges WHERE user_id = ?").bind(user.id),
      ]);
      return { ok: true };
    default:
      throw new AdminHttpError(404, "Uç nokta bulunamadı.");
  }
}

/** Entegrasyon bağlantısını kaldırır (Owner/Admin): kayıt "disconnected" olur, yeni yorum alımı durur; geçmiş yorumlar korunur. */
export async function disconnectIntegration(clientId: unknown, provider: string) {
  const { d1, identity, canIntegrate } = await context(clientId);
  if (!canIntegrate) throw new AdminHttpError(403, "Bağlantıları yönetme izniniz yok.");
  if (!/^[a-z0-9-]{2,40}$/.test(provider)) throw new AdminHttpError(404, "Bağlantı bulunamadı.");
  await assertConnectionWithin(d1, identity, provider);
  const row = await d1.prepare("UPDATE integration_connections SET status = 'disconnected', error = NULL, config = NULL, account = NULL WHERE org_id = ? AND provider = ? RETURNING provider").bind(identity.orgId, provider).first<{ provider: string }>();
  if (!row) throw new AdminHttpError(404, "Bu platform için kayıtlı bağlantı yok.");
  return { ok: true };
}
