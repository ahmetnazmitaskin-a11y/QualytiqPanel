import { otpauthUri, randomBase32, recoveryCodes, verifyTotp } from "@/lib/customer/totp";
import { audit, setting, type AdminContext } from "./auth";
import { bad, first, run, str, type Input, type Route } from "./http";
import { AdminHttpError, decryptSecret, encryptSecret, nowIso, sha256Hex, verifyPassword } from "./runtime";
import { checkSecondFactor, parseHashes } from "./totp-check";
import { beginAttempt, passAttempt } from "@/lib/customer/attempts";

/*
 * Yöneticinin kendi iki adımlı doğrulaması (Sistem ayarları › Hesabım). Kurulum: şifre onayı → sır ve QR →
 * uygulamadaki kodla etkinleştirme → 10 kurtarma kodu (bir kez gösterilir). Kapatma şifre ve geçerli kod ister.
 * Başka bir yöneticinin 2FA'sını sıfırlamak admins.write ile yönetici düzenleme ucundan yapılır.
 */

type TwoFactorRow = { password_hash: string; password_salt: string; totp_secret: string | null; totp_enabled_at: string | null; recovery_codes: string | null };

async function row(ctx: AdminContext) {
  const found = await first<TwoFactorRow>(ctx, "SELECT password_hash, password_salt, totp_secret, totp_enabled_at, recovery_codes FROM admin_users WHERE id = ?", ctx.admin.id);
  if (!found) throw new AdminHttpError(404, "Yönetici bulunamadı.");
  return found;
}

/** Oturum içi şifre onayı (2FA işlemleri, şifre değiştirme): ele geçirilmiş oturumla deneme yoluyla bulunamasın diye
    yönetici başına 15 dakikada 8 hatalı denemeyle kilitlenir. */
export async function confirmAdminPassword(ctx: AdminContext, found: { password_hash: string; password_salt: string }, password: unknown, status = 403) {
  const key = `admin-confirm:${ctx.admin.id}`;
  const attempt = await beginAttempt(ctx.d1, key, 8);
  if (attempt === null) throw new AdminHttpError(429, "Çok fazla başarısız deneme. 15 dakika sonra tekrar deneyin.");
  const valid = typeof password === "string" && Boolean(password) && await verifyPassword(password.slice(0, 200), found.password_salt, found.password_hash);
  if (valid) await passAttempt(ctx.d1, attempt);
  if (!valid) throw new AdminHttpError(status, status === 400 ? "Mevcut şifre hatalı." : "Şifre hatalı.");
}
const confirmPassword = (ctx: AdminContext, found: TwoFactorRow, password: unknown) => confirmAdminPassword(ctx, found, password);

/** Oturum içi 2. faktör onayı (kapatma, kurtarma kodu yenileme): yönetici başına 15 dakikada 8 hatalı kodla kilitlenir. */
async function confirmAdminCode(ctx: AdminContext, code: string) {
  const attempt = await beginAttempt(ctx.d1, `admin-2fa:${ctx.admin.id}`, 8);
  if (attempt === null) throw new AdminHttpError(429, "Çok fazla hatalı kod denendi. 15 dakika sonra tekrar deneyin.");
  if (!(await checkSecondFactor(ctx.d1, ctx.admin.id, code)).ok) throw bad("Kod hatalı. Uygulamadaki güncel kodu veya bir kurtarma kodunu girin.");
  await passAttempt(ctx.d1, attempt);
}

const hashCodes = async (codes: string[]) => JSON.stringify(await Promise.all(codes.map((code) => sha256Hex(code))));

async function status(ctx: AdminContext) {
  const found = await row(ctx);
  return { required: (await setting(ctx.d1, "admin_require_2fa", "false")) === "true", enabled: Boolean(found.totp_enabled_at), enabledAt: found.totp_enabled_at, recoveryCodesLeft: found.totp_enabled_at ? parseHashes(found.recovery_codes).length : 0 };
}

async function setup(ctx: AdminContext, { body }: Input) {
  const found = await row(ctx);
  if (found.totp_enabled_at) throw bad("İki adımlı doğrulama zaten açık.");
  await confirmPassword(ctx, found, body.password);
  const secret = randomBase32(32);
  await run(ctx, "UPDATE admin_users SET totp_secret = ?, totp_enabled_at = NULL, recovery_codes = NULL WHERE id = ?", await encryptSecret(secret), ctx.admin.id);
  return { secret, uri: otpauthUri(secret, `${ctx.admin.email} (Yönetim)`) };
}

async function enable(ctx: AdminContext, { body }: Input) {
  const found = await row(ctx);
  if (found.totp_enabled_at) throw bad("İki adımlı doğrulama zaten açık.");
  const secret = await decryptSecret<string>(found.totp_secret);
  if (!secret) throw bad("Önce kurulumu başlatın.");
  const code = str(body, "code", { required: true, max: 10, label: "Kod" })!;
  if (!(await verifyTotp(secret, code))) throw bad("Kod doğrulanamadı. Uygulamadaki güncel 6 haneli kodu girin; telefonunuzun saati otomatik olmalı.");
  const codes = recoveryCodes();
  await run(ctx, "UPDATE admin_users SET totp_enabled_at = ?, recovery_codes = ? WHERE id = ?", nowIso(), await hashCodes(codes), ctx.admin.id);
  await audit(ctx, "auth.2fa_enable", "admin", ctx.admin.id, "İki adımlı doğrulamayı açtı");
  return { ok: true, recoveryCodes: codes };
}

async function disable(ctx: AdminContext, { body }: Input) {
  const found = await row(ctx);
  if (!found.totp_enabled_at) throw bad("İki adımlı doğrulama zaten kapalı.");
  if ((await setting(ctx.d1, "admin_require_2fa", "false")) === "true") throw bad("İki adımlı doğrulama tüm yöneticiler için zorunlu; kapatılamaz. Kurtarma kodlarını yenileyebilirsiniz.");
  await confirmPassword(ctx, found, body.password);
  const code = str(body, "code", { required: true, max: 20, label: "Kod" })!;
  await confirmAdminCode(ctx, code);
  await run(ctx, "UPDATE admin_users SET totp_secret = NULL, totp_enabled_at = NULL, recovery_codes = NULL WHERE id = ?", ctx.admin.id);
  await audit(ctx, "auth.2fa_disable", "admin", ctx.admin.id, "İki adımlı doğrulamayı kapattı");
  return { ok: true };
}

async function regenerate(ctx: AdminContext, { body }: Input) {
  const found = await row(ctx);
  if (!found.totp_enabled_at) throw bad("İki adımlı doğrulama kapalı.");
  await confirmPassword(ctx, found, body.password);
  // Şifre tek başına yetmez: yeni kurtarma kodu 2FA'yı aşmanın anahtarıdır (ele geçirilmiş oturum + şifre ile üretilmesin).
  const code = str(body, "code", { required: true, max: 20, label: "Kod" })!;
  await confirmAdminCode(ctx, code);
  const codes = recoveryCodes();
  await run(ctx, "UPDATE admin_users SET recovery_codes = ? WHERE id = ?", await hashCodes(codes), ctx.admin.id);
  await audit(ctx, "auth.2fa_recovery", "admin", ctx.admin.id, "Kurtarma kodlarını yeniledi");
  return { ok: true, recoveryCodes: codes };
}

export const TWO_FACTOR_ROUTES: Route[] = [
  { method: "GET", path: "auth/2fa", permission: null, handler: status },
  { method: "POST", path: "auth/2fa/setup", permission: null, handler: setup },
  { method: "POST", path: "auth/2fa/enable", permission: null, handler: enable },
  { method: "POST", path: "auth/2fa/disable", permission: null, handler: disable },
  { method: "POST", path: "auth/2fa/recovery", permission: null, handler: regenerate },
];
