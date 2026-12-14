import { AdminHttpError, appUrl, nowIso, randomToken, sha256Hex, type D1Like } from "@/lib/admin/server/runtime";
import { firstName, sendEmail } from "@/lib/email/server";
import { requestOrigin } from "@/lib/runtime-context";
import { enforceRateLimit, RATE_RULES } from "@/lib/security/rate-limit";
import { db, resolveClient } from "./server";

/*
 * E-posta doğrulaması (yalnız sunucu). Kayıttan sonra 24 saat geçerli tek kullanımlık bağlantı (/verify-email?t=<kod>)
 * e-postalanır; kod `access_codes` tablosunda `created_by = 'email-verify'` ile yalnız SHA-256 özeti olarak durur ve giriş
 * bağlantısı olarak kullanılamaz (claim bu türü reddeder). Bağlantı açılınca `platform_users.email_verified_at` dolar.
 * E-posta değişince doğrulama sıfırlanır ve yeni adrese bağlantı gider. Davetle katılan ve şifre sıfırlama bağlantısıyla
 * gelen kullanıcı adresini kanıtlamış sayılır.
 */

export const EMAIL_VERIFY_KIND = "email-verify";
const CODE_PATTERN = /^[a-f0-9]{48,96}$/;
const VALID_MS = 24 * 3_600_000;

/** Kullanıcıya doğrulama bağlantısı üretir ve gönderir. Önceki kullanılmamış kodlar silinir. E-posta servisi yoksa sessizce atlanır. */
export async function sendVerificationEmail(d1: D1Like, user: { id: string; orgId: string; name: string; email: string }) {
  const code = randomToken(32);
  const now = nowIso();
  await d1.batch([
    d1.prepare("DELETE FROM access_codes WHERE user_id = ? AND used_at IS NULL AND created_by = ?").bind(user.id, EMAIL_VERIFY_KIND),
    d1.prepare("INSERT INTO access_codes (code_hash, org_id, user_id, created_by, expires_at, used_at, created_at) VALUES (?, ?, ?, ?, ?, NULL, ?)")
      .bind(await sha256Hex(code), user.orgId, user.id, EMAIL_VERIFY_KIND, new Date(Date.now() + VALID_MS).toISOString(), now),
  ]);
  const url = `${await appUrl(requestOrigin())}/verify-email?t=${code}`;
  return sendEmail(d1, {
    to: user.email, orgId: user.orgId, template: "email_verify", subject: "Qualytiq e-posta adresinizi doğrulayın",
    text: `Merhaba ${firstName(user.name)},

Qualytiq hesabınızın e-posta adresini doğrulamak için bağlantıyı açın (24 saat geçerlidir):
${url}

Bu hesabı siz açmadıysanız bu e-postayı yok sayabilirsiniz; adres doğrulanmadan hesapla ilgili e-posta gönderilmez.`,
  });
}

/** Bağlantıdaki kodu doğrular (tek kullanımlık). Oturum gerekmez: bağlantı başka tarayıcıda da açılabilir. */
export async function verifyEmail(body: Record<string, unknown>) {
  const d1 = await db();
  const code = typeof body.token === "string" ? body.token.trim() : "";
  if (!CODE_PATTERN.test(code)) throw new AdminHttpError(400, "Doğrulama bağlantısı geçersiz. E-postadaki bağlantıyı olduğu gibi açın.");
  const hash = await sha256Hex(code);
  const row = await d1.prepare("SELECT user_id, expires_at, used_at FROM access_codes WHERE code_hash = ? AND created_by = ?").bind(hash, EMAIL_VERIFY_KIND).first<{ user_id: string; expires_at: string; used_at: string | null }>();
  if (!row || row.used_at || new Date(row.expires_at).getTime() < Date.now()) throw new AdminHttpError(410, "Bu doğrulama bağlantısının süresi dolmuş veya kullanılmış. Panelden yeni bağlantı isteyin.");
  const user = await d1.prepare("SELECT email, status FROM platform_users WHERE id = ?").bind(row.user_id).first<{ email: string; status: string }>();
  if (!user || user.status === "deleted") throw new AdminHttpError(410, "Bu doğrulama bağlantısı artık geçerli değil.");
  const now = nowIso();
  await d1.batch([
    d1.prepare("UPDATE access_codes SET used_at = ? WHERE code_hash = ?").bind(now, hash),
    d1.prepare("UPDATE platform_users SET email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?").bind(now, row.user_id),
  ]);
  return { ok: true, email: user.email };
}

/** Oturum açık kullanıcıya doğrulama bağlantısını yeniden gönderir (kullanıcı başına saatte 3). */
export async function resendVerification(body: Record<string, unknown>) {
  const d1 = await db();
  const identity = await resolveClient(d1, body.clientId);
  if (!identity) throw new AdminHttpError(401, "Oturum açmanız gerekiyor.");
  const user = await d1.prepare("SELECT name, email, email_verified_at FROM platform_users WHERE id = ?").bind(identity.userId).first<{ name: string; email: string; email_verified_at: string | null }>();
  if (!user) throw new AdminHttpError(401, "Oturum açmanız gerekiyor.");
  if (user.email_verified_at) return { ok: true, alreadyVerified: true };
  await enforceRateLimit(d1, `verify-resend:user:${identity.userId}`, RATE_RULES.verifyResend);
  const result = await sendVerificationEmail(d1, { id: identity.userId, orgId: identity.orgId, name: user.name, email: user.email });
  if (!result.sent) throw new AdminHttpError(503, "Doğrulama e-postası şu an gönderilemiyor. Biraz sonra tekrar deneyin.");
  return { ok: true };
}
