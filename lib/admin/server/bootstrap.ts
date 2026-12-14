/// <reference types="vite/client" />
import { EMAIL_PATTERN, passwordProblem } from "@/lib/admin/permissions";
import { ensureSettings, seedPlatform } from "./seed";
import { seedExtensions } from "./seed-extra";
import { AdminHttpError, getD1, hashPassword, newId, nowIso, readSecret, type D1Like } from "./runtime";

/*
 * İlk istekte bir kez çalışır (izolat başına):
 * 1. drizzle/*.sql migration'larını "IF NOT EXISTS" ile idempotent uygular (yayında platform zaten
 *    uygular; yerelde miniflare D1 için tablolar böylece kendiliğinden kurulur).
 * 2. Planlar tablosu boşsa başlangıç verisini yazar.
 * 3. Hiç yönetici yoksa ADMIN_EMAIL / ADMIN_PASSWORD gizli değerlerinden ilk Owner hesabını oluşturur.
 */

const migrations = import.meta.glob("/drizzle/*.sql", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

function idempotent(statement: string) {
  return statement
    .replace(/^\s*CREATE TABLE `/i, "CREATE TABLE IF NOT EXISTS `")
    .replace(/^\s*CREATE UNIQUE INDEX `/i, "CREATE UNIQUE INDEX IF NOT EXISTS `")
    .replace(/^\s*CREATE INDEX `/i, "CREATE INDEX IF NOT EXISTS `");
}

async function applyMigrations(d1: D1Like) {
  const files = Object.keys(migrations).sort();
  for (const file of files) {
    const statements = migrations[file].split("--> statement-breakpoint").map((part) => part.trim()).filter(Boolean).map(idempotent);
    for (const statement of statements) {
      try {
        await d1.prepare(statement).run();
      } catch (error) {
        // Sonraki migration'lardaki ALTER TABLE gibi adımlar ikinci çalıştırmada "zaten var" hatası verir.
        const message = error instanceof Error ? error.message : String(error);
        if (!/duplicate column|already exists/i.test(message)) throw error;
      }
    }
  }
}

async function ensureOwner(d1: D1Like) {
  const existing = await d1.prepare("SELECT COUNT(*) AS count FROM admin_users").first<{ count: number }>();
  if (existing && existing.count > 0) return;
  const email = (await readSecret("ADMIN_EMAIL"))?.trim().toLocaleLowerCase("en-US");
  const password = await readSecret("ADMIN_PASSWORD");
  if (!email || !password) return;
  if (!EMAIL_PATTERN.test(email) || passwordProblem(password)) throw new AdminHttpError(500, "ADMIN_EMAIL veya ADMIN_PASSWORD geçersiz (şifre en az 12 karakter, harf ve rakam).");
  const { hash, salt } = await hashPassword(password);
  const now = nowIso();
  await d1.prepare("INSERT INTO admin_users (id, email, name, role, password_hash, password_salt, status, created_at) VALUES (?, ?, ?, 'owner', ?, ?, 'active', ?)")
    .bind(newId("adm"), email, "Platform Owner", hash, salt, now).run();
  await d1.prepare("INSERT INTO admin_audit_log (id, admin_id, admin_email, action, target_type, target_id, summary, created_at) VALUES (?, NULL, 'system', 'admins.bootstrap', 'admin', NULL, ?, ?)")
    .bind(newId("aud"), `İlk Owner hesabı ortam değişkeninden oluşturuldu (${email})`, now).run();
}

let ready: Promise<void> | null = null;

export function ensureAdminReady() {
  ready ??= (async () => {
    const d1 = await getD1();
    await applyMigrations(d1);
    const plans = await d1.prepare("SELECT COUNT(*) AS count FROM plans").first<{ count: number }>();
    if (!plans || plans.count === 0) await seedPlatform(d1, "system");
    else await ensureSettings(d1);
    await ensureOwner(d1);
    const templates = await d1.prepare("SELECT COUNT(*) AS count FROM email_templates").first<{ count: number }>();
    if (!templates || templates.count === 0) await seedExtensions(d1);
  })().catch((error) => {
    ready = null; // Bir sonraki istek yeniden denesin.
    throw error;
  });
  return ready;
}

/** Hiç yönetici hesabı yok ve gizli değerler de verilmemişse giriş ekranı kurulum bilgisini gösterir. */
export async function adminSetupNeeded() {
  const d1 = await getD1();
  const row = await d1.prepare("SELECT COUNT(*) AS count FROM admin_users").first<{ count: number }>();
  return !row || row.count === 0;
}
