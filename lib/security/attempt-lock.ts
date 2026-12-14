/*
 * Başarısız deneme kilidinin SQL çekirdeği (bağımlılıksız; testte node:sqlite ile çalışır).
 * Deneme doğrulamadan ÖNCE başarısız olarak ayrılır (tek koşullu sorgu) ve yalnız doğruysa başarılıya çevrilir:
 * aynı anda gönderilen denemeler sayaç güncellenmeden geçemez. Kayıtlar admin_login_attempts tablosundadır.
 */

type Statement = { bind(...values: unknown[]): { run(): Promise<unknown> } };
export type LockDb = { prepare(sql: string): Statement };

export const ATTEMPT_WINDOW_MS = 15 * 60_000;

/** Deneme hakkı ayırır; pencere içinde `limit` başarısız deneme varsa null, yoksa deneme kaydının kimliğini döndürür. */
export async function reserveAttempt(d1: LockDb, key: string, limit: number, now = Date.now()): Promise<number | null> {
  const since = new Date(now - ATTEMPT_WINDOW_MS).toISOString();
  const result = await d1.prepare("INSERT INTO admin_login_attempts (key, success, created_at) SELECT ?, 0, ? WHERE (SELECT COUNT(*) FROM admin_login_attempts WHERE key = ? AND success = 0 AND created_at > ?) < ?")
    .bind(key, new Date(now).toISOString(), key, since, limit).run() as { meta?: { changes?: number; last_row_id?: number } };
  if (result?.meta?.changes === 0) return null;
  return result?.meta?.last_row_id ?? 0;
}

/** Doğrulanan denemeyi başarılı sayar (kilit sayacından düşer). */
export async function markAttemptPassed(d1: LockDb, id: number) {
  if (id) await d1.prepare("UPDATE admin_login_attempts SET success = 1 WHERE id = ?").bind(id).run();
}
