import { can, isAdminRole, type AdminPermission, type AdminRole } from "@/lib/admin/permissions";
import { enforceIpRules } from "./ip-rules";
import { AdminHttpError, getD1, hashPassword, needsRehash, newId, nowIso, randomToken, sha256Hex, verifyPassword, type D1Like } from "./runtime";
import { checkSecondFactor } from "./totp-check";
import { beginAttempt, passAttempt } from "@/lib/customer/attempts";
import { networkKey } from "@/lib/security/ip";

/*
 * Yönetici oturumları. Tarayıcıda yalnız rastgele token (HttpOnly, SameSite=Strict çerez; HTTPS'te __Host- önekli: yalnız Secure,
 * Path=/ ve alan adı belirtilmeden yazılabilir, alt alan adlarından üzerine yazılamaz),
 * veritabanında token'ın SHA-256 özeti tutulur; oturum iptal edilebilir ve süresi dolar.
 * Değiştiren isteklerde Origin eşleşmesi ve özel başlık zorunludur (CSRF).
 */

export const ADMIN_COOKIE = "qualytiq_admin";
const ADMIN_COOKIE_SECURE = `__Host-${ADMIN_COOKIE}`;
const isHttps = (request: Request) => new URL(request.url).protocol === "https:";
const cookieName = (request: Request) => (isHttps(request) ? ADMIN_COOKIE_SECURE : ADMIN_COOKIE);

export type AdminIdentity = { id: string; email: string; name: string; role: AdminRole };
export type AdminContext = { admin: AdminIdentity; sessionId: string; ip: string | null; d1: D1Like; twoFactor: boolean };

export const clientIp = (request: Request) => request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;

function readCookie(request: Request, name: string) {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

/** Tarayıcı oturum çerezi gönderdi mi (geçerli olup olmadığına bakmadan); "oturum sona erdi" bilgisini vermek için. */
export const hasAdminCookie = (request: Request) => Boolean(readCookie(request, cookieName(request)));

export function sessionCookie(request: Request, token: string, maxAgeSeconds: number) {
  const secure = isHttps(request) ? "; Secure" : "";
  return `${cookieName(request)}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSeconds}${secure}`;
}

export function clearedCookie(request: Request) {
  return sessionCookie(request, "", 0);
}

/*
 * Sistem ayarları her yönetim isteğinde birkaç kez okunur (boşta kalma, 2FA zorunluluğu, oturum süresi). Tablo tek sorguyla
 * okunup isolate içinde 15 sn tutulur; ayar kaydedilince invalidateSettingsCache ile hemen boşaltılır. Başka isolate'ler
 * değişikliği en geç 15 sn içinde görür.
 */
const SETTINGS_TTL_MS = 15_000;
let settingsCache: { at: number; values: Promise<Map<string, string>> } | null = null;

export function invalidateSettingsCache() {
  settingsCache = null;
}

export async function setting(d1: D1Like, key: string, fallback: string) {
  if (!settingsCache || Date.now() - settingsCache.at > SETTINGS_TTL_MS) {
    const values = d1.prepare("SELECT key, value FROM system_settings").all<{ key: string; value: string }>().then(({ results }) => new Map(results.map((row) => [row.key, row.value])));
    settingsCache = { at: Date.now(), values };
    values.catch(() => { settingsCache = null; });
  }
  return (await settingsCache.values).get(key) ?? fallback;
}

/** Değiştiren isteklerde Origin aynı site olmalı ve özel başlık bulunmalı. */
export function assertSameOrigin(request: Request) {
  if (request.method === "GET" || request.method === "HEAD") return;
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) throw new AdminHttpError(403, "İstek kaynağı doğrulanamadı.");
  if (request.headers.get("x-qualytiq-admin") !== "1") throw new AdminHttpError(403, "Geçersiz yönetim isteği.");
}

export async function audit(ctx: Pick<AdminContext, "admin" | "ip" | "d1"> | { admin: null; ip: string | null; d1: D1Like; email: string }, action: string, targetType: string, targetId: string | null, summary: string, detail?: unknown) {
  const adminId = ctx.admin ? ctx.admin.id : null;
  const email = ctx.admin ? ctx.admin.email : "email" in ctx ? ctx.email : "system";
  await ctx.d1.prepare("INSERT INTO admin_audit_log (id, admin_id, admin_email, action, target_type, target_id, summary, detail, ip, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(newId("aud"), adminId, email, action, targetType, targetId, summary.slice(0, 400), detail === undefined ? null : JSON.stringify(detail).slice(0, 4000), ctx.ip, nowIso()).run();
}

export async function login(request: Request, emailInput: string, password: string, code = "") {
  const d1 = await getD1();
  const ip = clientIp(request);
  const email = emailInput.trim().toLocaleLowerCase("en-US").slice(0, 160);
  const maxAttempts = Number(await setting(d1, "login_max_attempts", "5")) || 5;
  await enforceIpRules(d1, ip);
  const keys = [`email:${email}`, ...(ip ? [`ip:${networkKey(ip)}`] : [])];
  // Her anahtar için deneme doğrulamadan önce ayrılır (eşzamanlı tahminler kilidi aşamaz); doğruysa başarılıya çevrilir.
  const attempts: number[] = [];
  for (const key of keys) {
    const attempt = await beginAttempt(d1, key, maxAttempts);
    if (attempt === null) throw new AdminHttpError(429, "Çok fazla başarısız deneme. 15 dakika sonra tekrar deneyin.");
    attempts.push(attempt);
  }
  const passAll = () => Promise.all(attempts.map((id) => passAttempt(d1, id)));

  const admin = await d1.prepare("SELECT id, email, name, role, password_hash, password_salt, status, totp_enabled_at FROM admin_users WHERE email = ?").bind(email).first<{ id: string; email: string; name: string; role: string; password_hash: string; password_salt: string; status: string; totp_enabled_at: string | null }>();
  // Hesap yoksa da aynı sürede yanıt vermek için sahte doğrulama yapılır.
  const valid = admin ? await verifyPassword(password, admin.password_salt, admin.password_hash) : (await hashPassword(password), false);
  const passwordOk = Boolean(admin && valid && admin.status === "active" && isAdminRole(admin.role));
  /* İki adımlı doğrulama: şifre doğruysa ve kod verilmediyse oturum açılmadan kod istenir (deneme sayılmaz);
     hatalı kod başarısız deneme sayılır, 15 dakikalık kilit kod tahminini de sınırlar. */
  if (passwordOk && admin?.totp_enabled_at && !code.trim()) { await passAll(); return { twoFactorRequired: true as const }; }
  const second = passwordOk && admin?.totp_enabled_at ? await checkSecondFactor(d1, admin.id, code) : null;
  const ok = passwordOk && (second ? second.ok : true);
  if (ok) await passAll();
  const now = nowIso();

  if (!ok || !admin) {
    await audit({ admin: null, ip, d1, email: email || "bilinmiyor" }, "auth.login_failed", "admin", admin?.id ?? null, `Başarısız yönetici girişi: ${email || "boş e-posta"}`);
    // "Devre dışı" yalnız şifre doğruysa söylenir; aksi hâlde hesabın varlığı sızmaz.
    if (passwordOk && second && !second.ok) throw new AdminHttpError(401, "Doğrulama kodu hatalı. Uygulamadaki güncel kodu veya bir kurtarma kodunu girin.");
    throw new AdminHttpError(401, admin?.status === "disabled" && valid ? "Bu yönetici hesabı devre dışı." : "E-posta veya şifre hatalı.");
  }

  const hours = Math.min(72, Math.max(1, Number(await setting(d1, "admin_session_hours", "12")) || 12));
  const token = randomToken(32);
  const sessionId = newId("ses");
  await d1.prepare("INSERT INTO admin_sessions (id, token_hash, admin_id, ip, user_agent, created_at, last_seen_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(sessionId, await sha256Hex(token), admin.id, ip, (request.headers.get("user-agent") ?? "").slice(0, 240), now, now, new Date(Date.now() + hours * 3_600_000).toISOString()).run();
  await d1.prepare("UPDATE admin_users SET last_login_at = ? WHERE id = ?").bind(now, admin.id).run();
  // Eski biçimdeki şifre özeti, şifre doğrulanmışken güncel biçime (PBKDF2-SHA512) çevrilir.
  if (needsRehash(admin.password_hash)) {
    const upgraded = await hashPassword(password);
    await d1.prepare("UPDATE admin_users SET password_hash = ?, password_salt = ? WHERE id = ?").bind(upgraded.hash, upgraded.salt, admin.id).run();
  }
  const identity: AdminIdentity = { id: admin.id, email: admin.email, name: admin.name, role: admin.role as AdminRole };
  await audit({ admin: identity, ip, d1 }, "auth.login", "admin", admin.id, "Yönetici girişi");
  return { cookie: sessionCookie(request, token, hours * 3600), admin: identity, recoveryLeft: second?.recoveryLeft, setupRequired: await twoFactorSetupRequired({ d1, twoFactor: Boolean(admin.totp_enabled_at) }) };
}

/** "0" veya geçersiz → kapalı; aksi hâlde 10–1440 dakikaya sıkıştırılır. */
export function idleLimit(raw: string) {
  const minutes = Math.floor(Number(raw));
  return Number.isFinite(minutes) && minutes > 0 ? Math.min(1440, Math.max(10, minutes)) : 0;
}

/** Geçerli oturumu çözer; yoksa null. */
export async function currentAdmin(request: Request): Promise<AdminContext | null> {
  const token = readCookie(request, cookieName(request));
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const d1 = await getD1();
  const now = nowIso();
  const row = await d1.prepare(`SELECT s.id AS session_id, s.last_seen_at, a.id, a.email, a.name, a.role, a.status, a.totp_enabled_at
    FROM admin_sessions s JOIN admin_users a ON a.id = s.admin_id
    WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ?`).bind(await sha256Hex(token), now).first<{ session_id: string; last_seen_at: string; id: string; email: string; name: string; role: string; status: string; totp_enabled_at: string | null }>();
  if (!row || row.status !== "active" || !isAdminRole(row.role)) return null;
  /* Boşta kalma sınırı (admin_idle_minutes, 0 = kapalı): son etkinlikten bu yana süre aşıldıysa oturum iptal edilir.
     last_seen_at en çok 5 dakikada bir yazıldığı için sınır en az 10 dakikadır ve ±5 dk hassasiyetlidir. */
  const idleMinutes = idleLimit(await setting(d1, "admin_idle_minutes", "0"));
  if (idleMinutes && Date.now() - new Date(row.last_seen_at).getTime() > idleMinutes * 60_000) {
    await d1.prepare("UPDATE admin_sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL").bind(now, row.session_id).run();
    return null;
  }
  if (Date.now() - new Date(row.last_seen_at).getTime() > 5 * 60_000) await d1.prepare("UPDATE admin_sessions SET last_seen_at = ? WHERE id = ?").bind(now, row.session_id).run();
  return { admin: { id: row.id, email: row.email, name: row.name, role: row.role }, sessionId: row.session_id, ip: clientIp(request), d1, twoFactor: Boolean(row.totp_enabled_at) };
}

/** Owner "tüm yöneticilere 2FA zorunlu" dediyse ve bu yöneticide kapalıysa oturum yalnız kurulum için kullanılabilir. */
export async function twoFactorSetupRequired(ctx: Pick<AdminContext, "d1" | "twoFactor">) {
  return !ctx.twoFactor && (await setting(ctx.d1, "admin_require_2fa", "false")) === "true";
}

/** Kurulum beklerken açık kalan uçlar: 2FA kurulumu ve kendi şifresi. */
export const SETUP_PENDING_PATHS = new Set(["auth/2fa", "auth/2fa/setup", "auth/2fa/enable", "auth/password"]);

export async function requireAdmin(request: Request, permission?: AdminPermission, path?: string) {
  const ctx = await currentAdmin(request);
  if (!ctx) throw new AdminHttpError(401, "Oturum bulunamadı veya süresi doldu.");
  await enforceIpRules(ctx.d1, ctx.ip);
  if (!(path && SETUP_PENDING_PATHS.has(path)) && await twoFactorSetupRequired(ctx)) throw new AdminHttpError(403, "İki adımlı doğrulama zorunlu. Devam etmek için önce kendi hesabınızda açın.");
  if (permission && !can(ctx.admin.role, permission)) throw new AdminHttpError(403, "Bu işlem için yetkiniz yok.");
  return ctx;
}

export async function logout(ctx: AdminContext) {
  await ctx.d1.prepare("UPDATE admin_sessions SET revoked_at = ? WHERE id = ?").bind(nowIso(), ctx.sessionId).run();
  await audit(ctx, "auth.logout", "admin", ctx.admin.id, "Yönetici çıkışı");
}
