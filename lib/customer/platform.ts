import { sha256Hex, type D1Like } from "@/lib/admin/server/runtime";
import { audienceMatches } from "@/lib/admin/server/engage";
import { readMaintenance } from "@/lib/maintenance";

/*
 * /admin'de yönetilen platform ayarlarının müşteri paneline yansıması (yalnız sunucu):
 * duyurular (kitle: tümü veya paket), açık olaylar (durum bildirimi), bakım modu ve özellik bayrakları.
 * Bayrak: etkin + paket kapsamında + işletmenin sabit kovası (sha256(org:anahtar) % 100) yayılım yüzdesinin altında.
 */

export type PlatformNotices = {
  announcements: { id: string; title: string; body: string; level: "info" | "warning" | "critical" }[];
  incidents: { id: string; title: string; impact: string; status: string; update: string; updatedAt: string }[];
  maintenance: { on: boolean; message: string };
  flags: string[];
};

async function bucket(orgId: string, key: string) {
  return Number.parseInt((await sha256Hex(`${orgId}:${key}`)).slice(0, 8), 16) % 100;
}

export async function evaluateFlags(d1: D1Like, orgId: string, plan: string) {
  const rows = (await d1.prepare("SELECT key, enabled, rollout, plans FROM feature_flags WHERE enabled = 1").all<{ key: string; enabled: number; rollout: number; plans: string }>()).results;
  const active: string[] = [];
  for (const row of rows) {
    const plans = row.plans === "all" ? null : row.plans.split(",").map((item) => item.trim());
    if (plans && !plans.includes(plan)) continue;
    if ((await bucket(orgId, row.key)) < Math.max(0, Math.min(100, row.rollout))) active.push(row.key);
  }
  return active;
}

export async function flagEnabled(d1: D1Like, orgId: string, plan: string, key: string) {
  const row = await d1.prepare("SELECT key FROM feature_flags WHERE key = ?").bind(key).first<{ key: string }>();
  // Tanımlı olmayan bayrak özelliği kapatmaz (bayrak yalnız /admin'den eklenen kontrollü yayılım içindir).
  if (!row) return true;
  return (await evaluateFlags(d1, orgId, plan)).includes(key);
}

export async function maintenanceState(d1: D1Like) {
  // Panel bakımı (lib/maintenance.ts): bitiş zamanı geçtiyse kapalı sayılır.
  const { panel } = await readMaintenance(d1);
  return { on: panel.on, message: panel.reason, until: panel.until };
}

export async function platformNotices(d1: D1Like, orgId: string, plan: string, userId?: string): Promise<PlatformNotices> {
  const now = new Date().toISOString();
  const [announcements, incidents, maintenance, flags, campaigns, org, user] = await Promise.all([
    d1.prepare("SELECT id, title, body, level FROM announcements WHERE active = 1 AND starts_at <= ? AND (ends_at IS NULL OR ends_at > ?) AND (audience = 'all' OR audience = ?) ORDER BY CASE level WHEN 'critical' THEN 0 WHEN 'warning' THEN 1 ELSE 2 END, starts_at DESC LIMIT 3")
      .bind(now, now, plan).all<{ id: string; title: string; body: string; level: "info" | "warning" | "critical" }>(),
    d1.prepare(`SELECT i.id, i.title, i.impact, i.status, u.body AS update_body, u.created_at AS updated_at FROM incidents i
      LEFT JOIN incident_updates u ON u.id = (SELECT id FROM incident_updates WHERE incident_id = i.id ORDER BY created_at DESC LIMIT 1)
      WHERE i.status != 'resolved' ORDER BY i.created_at DESC LIMIT 3`).all<{ id: string; title: string; impact: string; status: string; update_body: string | null; updated_at: string | null }>(),
    maintenanceState(d1),
    evaluateFlags(d1, orgId, plan),
    // Uygulama içi kampanyalar (/admin › Kampanyalar): gönderimden sonra 14 gün, kitlesi eşleşen kullanıcılara duyuru olarak.
    d1.prepare("SELECT id, title, body, audience FROM campaigns WHERE channel = 'in_app' AND status = 'sent' AND updated_at >= ? ORDER BY updated_at DESC LIMIT 5").bind(new Date(Date.now() - 14 * 86_400_000).toISOString())
      .all<{ id: string; title: string; body: string; audience: string }>(),
    d1.prepare("SELECT plan, status, tags FROM organizations WHERE id = ?").bind(orgId).first<{ plan: string; status: string; tags: string }>(),
    userId ? d1.prepare("SELECT role FROM platform_users WHERE id = ?").bind(userId).first<{ role: string }>() : Promise.resolve(null),
  ]);
  const inApp = org ? campaigns.results.filter((item) => audienceMatches(item.audience, org, user?.role ?? "Owner")).map((item) => ({ id: item.id, title: item.title, body: item.body, level: "info" as const })) : [];
  return {
    announcements: [...announcements.results, ...inApp].slice(0, 4),
    incidents: incidents.results.map((row) => ({ id: row.id, title: row.title, impact: row.impact, status: row.status, update: row.update_body ?? "", updatedAt: row.updated_at ?? "" })),
    maintenance, flags,
  };
}

/** Kamuya açık durum sayfası (/status): bileşen durumu ve son 30 günün olayları. */
export async function publicStatus(d1: D1Like) {
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const incidents = (await d1.prepare("SELECT id, title, impact, status, components, created_at, resolved_at FROM incidents WHERE status != 'resolved' OR created_at >= ? ORDER BY created_at DESC LIMIT 20").bind(since)
    .all<{ id: string; title: string; impact: string; status: string; components: string; created_at: string; resolved_at: string | null }>()).results;
  const updates = incidents.length
    ? (await d1.prepare(`SELECT incident_id, status, body, created_at FROM incident_updates WHERE incident_id IN (${incidents.map(() => "?").join(",")}) ORDER BY created_at DESC`).bind(...incidents.map((row) => row.id))
      .all<{ incident_id: string; status: string; body: string; created_at: string }>()).results
    : [];
  return {
    maintenance: await maintenanceState(d1),
    incidents: incidents.map((row) => ({ ...row, updates: updates.filter((update) => update.incident_id === row.id) })),
  };
}
