import type { D1Like } from "@/lib/admin/server/runtime";

/*
 * Bakım modu (/admin › Ayarlar › Erişim): site ve müşteri paneli ayrı ayrı bakıma alınır.
 * Bakımdaki taraf middleware.ts ile /bakim ekranına yönlenir; yönetim paneli ve API etkilenmez.
 * Bitiş zamanı geçtiğinde bakım kendiliğinden biter (ayar kapatılmasa da).
 */

export type MaintenanceScope = "site" | "panel";
export type MaintenanceInfo = { on: boolean; reason: string; until: string | null; since: string | null };

export const MAINTENANCE_KEYS = {
  site: { mode: "site_maintenance_mode", message: "site_maintenance_message", until: "site_maintenance_until" },
  panel: { mode: "maintenance_mode", message: "maintenance_message", until: "maintenance_until" },
} as const;

const DEFAULT_REASON: Record<MaintenanceScope, string> = {
  site: "Siteyi daha iyi hâle getirmek için kısa bir bakım çalışması yapıyoruz.",
  panel: "Planlı bakım çalışması nedeniyle panel kısa bir süre erişilemeyecek.",
};

const ALL_KEYS = Object.values(MAINTENANCE_KEYS).flatMap((keys) => Object.values(keys));

export async function readMaintenance(d1: D1Like, now = Date.now()): Promise<Record<MaintenanceScope, MaintenanceInfo>> {
  const rows = (await d1.prepare(`SELECT key, value, updated_at FROM system_settings WHERE key IN (${ALL_KEYS.map(() => "?").join(", ")})`).bind(...ALL_KEYS).all<{ key: string; value: string; updated_at: string }>()).results;
  const row = (key: string) => rows.find((item) => item.key === key);
  const info = (scope: MaintenanceScope): MaintenanceInfo => {
    const keys = MAINTENANCE_KEYS[scope];
    const until = row(keys.until)?.value || null;
    const expired = until ? new Date(until).getTime() <= now : false;
    const switched = row(keys.mode);
    return { on: switched?.value === "true" && !expired, reason: row(keys.message)?.value?.trim() || DEFAULT_REASON[scope], until, since: switched?.value === "true" ? switched.updated_at : null };
  };
  return { site: info("site"), panel: info("panel") };
}

/** Yolun hangi tarafa ait olduğu; null: bakımdan etkilenmez (yönetim, API, durum sayfası, statik dosyalar). */
export function maintenanceScopeFor(pathname: string): MaintenanceScope | null {
  if (/^\/(admin|api|bakim|status|_vinext|_next|assets|brand|og|fonts|site|flags|wallpaper)(\/|$)/.test(pathname)) return null;
  if (/\.[a-z0-9]{2,5}$/i.test(pathname)) return null;
  // Giriş, kayıt ve şifre akışları panele aittir: site bakımdayken müşteriler panele girmeye devam eder.
  if (/^\/(dashboard|account|access|giris|signup|forgot-password|reset-password|verify-email)(\/|$)/.test(pathname)) return "panel";
  return "site";
}
