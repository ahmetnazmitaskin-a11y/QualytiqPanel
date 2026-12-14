import { healthScore, type HealthResult } from "@/lib/admin/health";
import type { AdminContext } from "./auth";
import { all } from "./http";
import { healthSql } from "./integration-health";

/*
 * Sağlık skoru için sinyalleri birkaç gruplanmış sorguyla toplar (işletme başına ayrı sorgu yok).
 */

export type OrgHealth = HealthResult & { orgId: string };

type Row = { id: string; status: string; ai_used: number; ai_quota: number; ai_bonus: number; trial_ends_at: string | null };

export async function loadHealth(ctx: AdminContext, orgId?: string): Promise<Map<string, OrgHealth>> {
  const scope = orgId ? "AND o.id = ?" : "";
  const binds = orgId ? [orgId] : [];
  const [orgs, activity, invoices, tickets, integrations] = await Promise.all([
    all<Row>(ctx, `SELECT o.id, o.status, o.ai_used, o.ai_quota, o.ai_bonus, o.trial_ends_at FROM organizations o WHERE o.status NOT IN ('deleted','cancelled') ${scope}`, ...binds),
    all<{ org_id: string; last: string | null; users: number; tfa: number }>(ctx, `SELECT u.org_id, MAX(u.last_active_at) AS last, COUNT(*) AS users, SUM(u.two_factor) AS tfa FROM platform_users u JOIN organizations o ON o.id = u.org_id WHERE u.status != 'suspended' ${scope} GROUP BY u.org_id`, ...binds),
    all<{ org_id: string; failed: number }>(ctx, `SELECT i.org_id, COUNT(*) AS failed FROM invoices i JOIN organizations o ON o.id = i.org_id WHERE i.status = 'failed' ${scope} GROUP BY i.org_id`, ...binds),
    all<{ org_id: string; open: number; urgent: number }>(ctx, `SELECT t.org_id, COUNT(*) AS open, SUM(CASE WHEN t.priority IN ('urgent','high') THEN 1 ELSE 0 END) AS urgent FROM support_tickets t JOIN organizations o ON o.id = t.org_id WHERE t.status IN ('open','pending') ${scope} GROUP BY t.org_id`, ...binds),
    all<{ org_id: string; total: number; errors: number }>(ctx, `SELECT c.org_id, SUM(CASE WHEN c.status IN ('connected', 'error') THEN 1 ELSE 0 END) AS total, SUM(CASE WHEN ${healthSql("c")} = 'error' THEN 1 ELSE 0 END) AS errors FROM integration_connections c JOIN organizations o ON o.id = c.org_id WHERE 1 = 1 ${scope} GROUP BY c.org_id`, ...binds),
  ]);
  const byOrg = <T extends { org_id: string }>(rows: T[]) => new Map(rows.map((row) => [row.org_id, row]));
  const activityMap = byOrg(activity);
  const invoiceMap = byOrg(invoices);
  const ticketMap = byOrg(tickets);
  const integrationMap = byOrg(integrations);
  const now = Date.now();
  const result = new Map<string, OrgHealth>();
  for (const org of orgs) {
    const act = activityMap.get(org.id);
    const last = act?.last ? Math.floor((now - new Date(act.last).getTime()) / 86_400_000) : null;
    const health = healthScore({
      status: org.status,
      aiUsed: org.ai_used,
      aiQuota: org.ai_quota + org.ai_bonus,
      lastActiveDays: last,
      failedInvoices: invoiceMap.get(org.id)?.failed ?? 0,
      openTickets: ticketMap.get(org.id)?.open ?? 0,
      urgentTickets: ticketMap.get(org.id)?.urgent ?? 0,
      integrationErrors: integrationMap.get(org.id)?.errors ?? 0,
      integrations: integrationMap.get(org.id)?.total ?? 0,
      users: act?.users ?? 0,
      usersWithTwoFactor: act?.tfa ?? 0,
      trialDaysLeft: org.status === "trial" && org.trial_ends_at ? Math.ceil((new Date(org.trial_ends_at).getTime() - now) / 86_400_000) : null,
    });
    result.set(org.id, { ...health, orgId: org.id });
  }
  return result;
}
