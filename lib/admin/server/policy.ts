import { OUTCOME_LABELS, POLICY_VERSION, REASON_INFO, type Outcome } from "@/lib/reviews/policy";
import type { AdminContext } from "./auth";
import { all, first, type Input, type Route } from "./http";
import { clampInt } from "./query-limits";

/*
 * /admin → Karar politikası. AI Yanıt Karar Politikası'nın "İzlenecek metrikler" bölümü: sonuç dağılımı (4 kod), gerekçe kodu
 * sıklığı, AUTO yayınlarında geri alma süresinde iptal oranı (hedef < %1), DRAFT_ONLY'de düzenlemeden onay oranı ve BLOCKED
 * kararlarında kullanıcının yine de yanıt yazma oranı. Veri değiştirilemez karar kaydından (ai_decisions + ai_decision_events) okunur.
 */

/** Bozuk bir gerekçe kaydı tüm metrik sayfasını 500'e düşürmesin. */
const codes = (raw: string | null): string[] => { try { const parsed = JSON.parse(raw || "[]"); return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : []; } catch { return []; } };

const OUTCOMES: Outcome[] = ["AUTO", "DRAFT_ONLY", "BLOCKED", "NO_ACTION"];

async function metrics(ctx: AdminContext, { query }: Input) {
  const days = clampInt(query.get("days"), 1, 365, 30);
  const orgId = query.get("orgId") || null;
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const scope = orgId ? "AND d.org_id = ?" : "";
  const args = orgId ? [since, orgId] : [since];
  const decisions = await all<{ id: string; org_id: string; outcome: string; reason_codes: string; urgent: number; model_path: string; policy_version: string; created_at: string; org_name: string | null; review_id: number }>(ctx,
    `SELECT d.id, d.org_id, d.outcome, d.reason_codes, d.urgent, d.model_path, d.policy_version, d.created_at, d.review_id, o.name AS org_name FROM ai_decisions d LEFT JOIN organizations o ON o.id = d.org_id WHERE d.created_at >= ? ${scope} ORDER BY d.created_at DESC LIMIT 5000`, ...args);
  const events = await all<{ decision_id: string; action: string }>(ctx, `SELECT e.decision_id, e.action FROM ai_decision_events e JOIN ai_decisions d ON d.id = e.decision_id WHERE d.created_at >= ? ${scope}`, ...args);
  const byDecision = new Map<string, Set<string>>();
  for (const event of events) { const set = byDecision.get(event.decision_id) ?? new Set<string>(); set.add(event.action); byDecision.set(event.decision_id, set); }
  const distribution = OUTCOMES.map((outcome) => ({ outcome, label: OUTCOME_LABELS[outcome], count: decisions.filter((item) => item.outcome === outcome).length }));
  const reasonCounts = new Map<string, number>();
  for (const item of decisions) for (const code of codes(item.reason_codes)) reasonCounts.set(code, (reasonCounts.get(code) ?? 0) + 1);
  const reasons = [...reasonCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([code, count]) => ({ code, label: REASON_INFO[code]?.label ?? code, count }));
  const auto = decisions.filter((item) => item.outcome === "AUTO");
  const autoResolved = auto.filter((item) => byDecision.get(item.id)?.has("published") || byDecision.get(item.id)?.has("cancelled_in_window"));
  const cancelled = auto.filter((item) => byDecision.get(item.id)?.has("cancelled_in_window")).length;
  const drafts = decisions.filter((item) => item.outcome === "DRAFT_ONLY");
  const draftActed = drafts.filter((item) => ["approved", "edited", "rejected"].some((action) => byDecision.get(item.id)?.has(action)));
  const approvedUnchanged = drafts.filter((item) => byDecision.get(item.id)?.has("approved")).length;
  const blocked = decisions.filter((item) => item.outcome === "BLOCKED");
  const blockedReplied = blocked.filter((item) => byDecision.get(item.id)?.has("manual_reply")).length;
  const rate = (part: number, total: number) => (total ? Math.round((part / total) * 1000) / 10 : null);
  const urgent = await first<{ count: number }>(ctx, `SELECT COUNT(*) AS count FROM ai_decisions d WHERE d.urgent = 1 AND d.created_at >= ? ${scope}`, ...args);
  const crises = await all<{ org_id: string; branch: string; review_count: number; started_at: string; ended_at: string | null; org_name: string | null }>(ctx,
    `SELECT c.org_id, c.branch, c.review_count, c.started_at, c.ended_at, o.name AS org_name FROM location_crisis c LEFT JOIN organizations o ON o.id = c.org_id WHERE c.started_at >= ? ${orgId ? "AND c.org_id = ?" : ""} ORDER BY c.started_at DESC LIMIT 20`, ...args);
  return {
    policyVersion: POLICY_VERSION, days, total: decisions.length, distribution, reasons, urgent: urgent?.count ?? 0,
    rates: {
      autoCancel: { value: rate(cancelled, autoResolved.length), part: cancelled, total: autoResolved.length, target: "< %1" },
      draftApprovedUnchanged: { value: rate(approvedUnchanged, draftActed.length), part: approvedUnchanged, total: draftActed.length },
      blockedButReplied: { value: rate(blockedReplied, blocked.length), part: blockedReplied, total: blocked.length },
    },
    paths: ["nano", "advanced", "none"].map((path) => ({ path, count: decisions.filter((item) => item.model_path === path).length })),
    recent: decisions.slice(0, 60).map((item) => ({ id: item.id, orgName: item.org_name ?? item.org_id, reviewId: item.review_id, outcome: item.outcome, reasons: codes(item.reason_codes), urgent: Boolean(item.urgent), model: item.model_path, policyVersion: item.policy_version, createdAt: item.created_at, events: [...(byDecision.get(item.id) ?? [])] })),
    crises: crises.map((item) => ({ orgName: item.org_name ?? item.org_id, branch: item.branch, reviewCount: item.review_count, startedAt: item.started_at, endedAt: item.ended_at })),
  };
}

export const POLICY_ROUTES: Route[] = [
  { method: "GET", path: "policy/metrics", permission: "ai.read", handler: metrics },
];
