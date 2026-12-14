import { matchTotpStep } from "@/lib/customer/totp";
import { decryptSecret, sha256Hex, type D1Like } from "./runtime";
import { normalizeRecovery, parseHashes } from "./two-factor-codes";

export { normalizeRecovery, parseHashes };

/*
 * Yönetici iki adımlı doğrulamasının ikinci adımı (girişte ve 2FA kapatırken): doğrulayıcı uygulamasındaki
 * 6 haneli kod ya da tek kullanımlık kurtarma kodu. Kullanılan kurtarma kodu listeden düşer.
 */

export async function checkSecondFactor(d1: D1Like, adminId: string, input: string): Promise<{ ok: boolean; recoveryLeft?: number }> {
  const row = await d1.prepare("SELECT totp_secret, recovery_codes FROM admin_users WHERE id = ?").bind(adminId).first<{ totp_secret: string | null; recovery_codes: string | null }>();
  const code = input.trim().toLowerCase().slice(0, 20);
  const secret = await decryptSecret<string>(row?.totp_secret);
  const step = secret ? await matchTotpStep(secret, code) : null;
  if (step !== null) {
    // Aynı kod (aynı ya da daha eski adım) ikinci kez kabul edilmez; güncelleme atomiktir.
    const used = await d1.prepare("UPDATE admin_users SET totp_last_step = ? WHERE id = ? AND (totp_last_step IS NULL OR totp_last_step < ?)").bind(step, adminId, step).run() as { meta?: { changes?: number } };
    return { ok: used?.meta?.changes !== 0 };
  }
  const normalized = normalizeRecovery(code);
  if (normalized.length !== 9) return { ok: false };
  const hashes = parseHashes(row?.recovery_codes);
  const hash = await sha256Hex(normalized);
  if (!hashes.includes(hash)) return { ok: false };
  const remaining = hashes.filter((item) => item !== hash);
  // Liste okunduğu hâliyle duruyorsa düşülür: aynı kod eşzamanlı iki istekte iki kez kabul edilmez.
  const used = await d1.prepare("UPDATE admin_users SET recovery_codes = ? WHERE id = ? AND recovery_codes = ?").bind(JSON.stringify(remaining), adminId, row?.recovery_codes ?? "").run() as { meta?: { changes?: number } };
  if (used?.meta?.changes === 0) return { ok: false };
  return { ok: true, recoveryLeft: remaining.length };
}
