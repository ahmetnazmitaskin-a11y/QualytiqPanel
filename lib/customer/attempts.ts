import type { D1Like } from "@/lib/admin/server/runtime";
import { markAttemptPassed, reserveAttempt } from "@/lib/security/attempt-lock";
import { setting } from "./server";

/*
 * Başarısız deneme kilidi (yalnız sunucu): giriş, 2FA kodu ve oturum içindeki şifre onayları aynı sayaçtan
 * (admin_login_attempts, 15 dk pencere) beslenir. Varsayılan sınır /admin › Ayarlar › Giriş denemesi sınırı (login_max_attempts).
 * SQL çekirdeği ve eşzamanlılık güvencesi lib/security/attempt-lock.ts içindedir.
 */

async function attemptLimit(d1: D1Like) {
  return Math.max(3, Math.min(50, Number(await setting(d1, "login_max_attempts", "8")) || 8));
}

/** Deneme hakkı ayırır; kilitliyse null, değilse deneme kaydının kimliğini döndürür. */
export async function beginAttempt(d1: D1Like, key: string, limit?: number): Promise<number | null> {
  return reserveAttempt(d1, key, limit ?? await attemptLimit(d1));
}

/** Doğrulanan denemeyi başarılı sayar. */
export const passAttempt = (d1: D1Like, id: number) => markAttemptPassed(d1, id);
