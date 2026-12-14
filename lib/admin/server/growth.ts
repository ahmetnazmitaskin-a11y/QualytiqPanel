import { CHURN_REASON_LABELS, PLAN_KEYS } from "@/lib/admin/permissions";
import { syncCouponToPaddle } from "@/lib/billing/paddle";
import { listReferralGrants, revokeReferralGrant } from "@/lib/billing/wallet-server";
import type { AdminContext } from "./auth";
import { loadHealth } from "./health-data";
import { all, audit, bad, first, int, isoDate, mustFind, oneOf, run, str, type Input, type Route } from "./http";
import { nowIso } from "./runtime";

/*
 * Büyüme: gelir analitiği (MRR hareketleri, churn, ARPA, LTV, NRR, kohort), müşteri sağlığı ve kuponlar.
 */

const monthKey = (date: Date) => `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;

export function lastMonths(count: number) {
  const now = new Date();
  return Array.from({ length: count }, (_, index) => monthKey(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (count - 1 - index), 1))));
}

const monthEnd = (month: string) => { const [year, mon] = month.split("-").map(Number); return new Date(Date.UTC(year, mon, 1)).toISOString(); };

type EventRow = { month: string; type: string; total: number; count: number };

/** Aylara göre MRR hareketleri ve ay sonu MRR serisi (bugünkü MRR'dan geriye doğru hesaplanır). */
export async function mrrSeries(ctx: AdminContext, months = 12) {
  const keys = lastMonths(months);
  const [events, current, paying] = await Promise.all([
    all<EventRow>(ctx, "SELECT substr(created_at, 1, 7) AS month, type, SUM(amount_cents) AS total, COUNT(*) AS count FROM mrr_events WHERE created_at >= ? GROUP BY month, type", `${keys[0]}-01T00:00:00.000Z`),
    first<{ total: number }>(ctx, "SELECT SUM(mrr_cents) AS total FROM organizations WHERE status IN ('active','past_due')"),
    first<{ count: number }>(ctx, "SELECT COUNT(*) AS count FROM organizations WHERE status IN ('active','past_due') AND mrr_cents > 0"),
  ]);
  const currentMrr = current?.total ?? 0;
  const pick = (month: string, type: string) => events.find((row) => row.month === month && row.type === type);
  const series = keys.map((month) => {
    const byType = (type: string) => pick(month, type)?.total ?? 0;
    return { month, new: byType("new"), expansion: byType("expansion"), contraction: byType("contraction"), churn: byType("churn"), reactivation: byType("reactivation"), churnedCount: pick(month, "churn")?.count ?? 0, newCount: pick(month, "new")?.count ?? 0 };
  });
  // Ay sonu MRR: bugünkü MRR'dan, o aydan sonraki tüm hareketler çıkarılır.
  const after = await Promise.all(keys.map((month) => first<{ total: number }>(ctx, "SELECT SUM(amount_cents) AS total FROM mrr_events WHERE created_at >= ?", monthEnd(month))));
  const withMrr = series.map((row, index) => {
    const endMrr = currentMrr - (after[index]?.total ?? 0);
    const net = row.new + row.expansion + row.contraction + row.churn + row.reactivation;
    const startMrr = endMrr - net;
    return { ...row, net, startMrr, endMrr, churnRate: startMrr > 0 ? Math.abs(row.churn) / startMrr : 0 };
  });
  return { series: withMrr, currentMrr, payingOrgs: paying?.count ?? 0 };
}

async function revenueAnalytics(ctx: AdminContext) {
  const { series, currentMrr, payingOrgs } = await mrrSeries(ctx, 12);
  const [orgs, reasons, topMoves, conversion] = await Promise.all([
    all<{ id: string; created_at: string; cancelled_at: string | null; first_paid: string | null }>(ctx, "SELECT o.id, o.created_at, o.cancelled_at, (SELECT MIN(created_at) FROM mrr_events e WHERE e.org_id = o.id AND e.type = 'new') AS first_paid FROM organizations o"),
    all<{ reason: string | null; count: number; lost: number }>(ctx, "SELECT o.churn_reason AS reason, COUNT(*) AS count, COALESCE(SUM((SELECT -e.amount_cents FROM mrr_events e WHERE e.org_id = o.id AND e.type = 'churn' ORDER BY e.created_at DESC LIMIT 1)), 0) AS lost FROM organizations o WHERE o.status IN ('cancelled','deleted') GROUP BY o.churn_reason ORDER BY count DESC"),
    all(ctx, "SELECT e.*, o.name AS org_name, o.plan FROM mrr_events e JOIN organizations o ON o.id = e.org_id WHERE e.created_at >= ? ORDER BY ABS(e.amount_cents) DESC LIMIT 12", new Date(Date.now() - 90 * 86_400_000).toISOString()),
    first<{ created: number; converted: number }>(ctx, "SELECT COUNT(*) AS created, SUM(CASE WHEN EXISTS (SELECT 1 FROM mrr_events e WHERE e.org_id = o.id AND e.type = 'new') THEN 1 ELSE 0 END) AS converted FROM organizations o WHERE o.created_at >= ?", new Date(Date.now() - 180 * 86_400_000).toISOString()),
  ]);
  const recent = series.slice(-3);
  const avgChurn = recent.reduce((sum, row) => sum + row.churnRate, 0) / Math.max(1, recent.length);
  const arpa = payingOrgs ? Math.round(currentMrr / payingOrgs) : 0;
  const startOfYear = series[0].startMrr;
  const retained = startOfYear + series.reduce((sum, row) => sum + row.expansion + row.contraction + row.churn, 0);
  const cohortKeys = lastMonths(8);
  const cohorts = cohortKeys.map((month) => {
    const members = orgs.filter((org) => org.first_paid && org.first_paid.slice(0, 7) === month);
    const offsets = cohortKeys.slice(cohortKeys.indexOf(month)).map((offsetMonth) => {
      const end = monthEnd(offsetMonth);
      return members.length ? members.filter((org) => !org.cancelled_at || org.cancelled_at >= end).length / members.length : null;
    });
    return { month, size: members.length, retention: offsets };
  });
  return {
    series, currentMrr, payingOrgs, arpa,
    avgChurnRate: avgChurn,
    ltvCents: avgChurn > 0 ? Math.round(arpa / avgChurn) : null,
    nrr: startOfYear > 0 ? retained / startOfYear : null,
    trialConversion: conversion?.created ? (conversion.converted ?? 0) / conversion.created : null,
    reasons: reasons.map((row) => ({ ...row, label: row.reason ? CHURN_REASON_LABELS[row.reason as keyof typeof CHURN_REASON_LABELS] ?? row.reason : "Belirtilmedi" })),
    topMoves, cohorts,
  };
}

async function healthList(ctx: AdminContext, { query }: Input) {
  const tier = query.get("tier");
  const [health, orgs] = await Promise.all([
    loadHealth(ctx),
    all<{ id: string; name: string; plan: string; status: string; mrr_cents: number; manager_name: string | null; renews_at: string | null; trial_ends_at: string | null }>(ctx, "SELECT o.id, o.name, o.plan, o.status, o.mrr_cents, o.renews_at, o.trial_ends_at, a.name AS manager_name FROM organizations o LEFT JOIN admin_users a ON a.id = o.account_manager_id WHERE o.status NOT IN ('deleted','cancelled')"),
  ]);
  const items = orgs.map((org) => ({ ...org, health: health.get(org.id)! })).filter((row) => row.health && (!tier || tier === "all" || row.health.tier === tier)).sort((a, b) => a.health.score - b.health.score);
  const all3 = Array.from(health.values());
  const distribution = { healthy: all3.filter((row) => row.tier === "healthy").length, watch: all3.filter((row) => row.tier === "watch").length, risk: all3.filter((row) => row.tier === "risk").length };
  const mrrAtRisk = orgs.filter((org) => health.get(org.id)?.tier === "risk").reduce((sum, org) => sum + org.mrr_cents, 0);
  const factorCounts = new Map<string, number>();
  for (const row of all3) for (const factor of row.factors) if (factor.impact < 0) { const key = /^\d+ gündür giriş yok$/.test(factor.label) ? "Bir haftadan uzun süredir giriş yok" : factor.label.replace(/^\d+\s*/, ""); factorCounts.set(key, (factorCounts.get(key) ?? 0) + 1); }
  return { items, distribution, mrrAtRisk, averageScore: all3.length ? Math.round(all3.reduce((sum, row) => sum + row.score, 0) / all3.length) : 0, topFactors: Array.from(factorCounts, ([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count).slice(0, 6) };
}

/* ------------------------------------------------------------------ Kuponlar */

async function listCoupons(ctx: AdminContext) {
  const [items, recent] = await Promise.all([
    all(ctx, "SELECT c.*, COALESCE((SELECT SUM(discount_cents) FROM coupon_redemptions r WHERE r.code = c.code), 0) AS discount_total FROM coupons c ORDER BY c.active DESC, c.created_at DESC"),
    all(ctx, "SELECT r.*, o.name AS org_name FROM coupon_redemptions r JOIN organizations o ON o.id = r.org_id ORDER BY r.created_at DESC LIMIT 20"),
  ]);
  return { items, recent };
}

/** Kupon Paddle indirimine eşitlenir; hata kuponu geri almaz, yanıtta uyarı döner. */
async function pushCoupon(ctx: AdminContext, code: string) {
  try {
    const id = await syncCouponToPaddle(ctx.d1, code);
    return { provider: id ? "synced" : "not_configured" };
  } catch (error) {
    return { provider: "failed", warning: error instanceof Error ? error.message : "Paddle eşitlemesi başarısız" };
  }
}

async function createCoupon(ctx: AdminContext, { body }: Input) {
  const code = str(body, "code", { required: true, max: 24, label: "Kod" })!.toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9_-]{2,23}$/.test(code)) throw bad("Kod 3–24 karakter; büyük harf, rakam, - ve _ içerebilir.");
  if (await first(ctx, "SELECT code FROM coupons WHERE code = ?", code)) throw bad("Bu kod zaten var.");
  const kind = oneOf(body.kind, ["percent", "amount"] as const, "İndirim türü");
  const value = kind === "percent" ? int(body.value, "Yüzde", 1, 100) : int(body.value, "Tutar (cent)", 1, 1_000_000);
  const duration = oneOf(body.duration ?? "once", ["once", "repeating", "forever"] as const, "Süre");
  const durationMonths = duration === "repeating" ? int(body.durationMonths, "Ay sayısı", 1, 36) : null;
  const maxRedemptions = body.maxRedemptions === null || body.maxRedemptions === undefined || body.maxRedemptions === "" ? null : int(body.maxRedemptions, "Kullanım sınırı", 1, 100_000);
  const plans = Array.isArray(body.plans) ? body.plans.filter((plan): plan is string => typeof plan === "string" && (PLAN_KEYS as readonly string[]).includes(plan)) : [];
  const expiresAt = isoDate(body.expiresAt, "Son kullanma");
  if (expiresAt && new Date(expiresAt) <= new Date()) throw bad("Son kullanma tarihi gelecekte olmalı.");
  await run(ctx, "INSERT INTO coupons (code, description, kind, value, duration, duration_months, max_redemptions, redemptions, plans, expires_at, active, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 1, ?, ?)",
    code, str(body, "description", { required: true, max: 160, label: "Açıklama" }), kind, value, duration, durationMonths, maxRedemptions, plans.length && plans.length < PLAN_KEYS.length ? plans.join(",") : "all", expiresAt, ctx.admin.email, nowIso());
  await audit(ctx, "billing.coupon_create", "coupon", code, `Kupon oluşturuldu: ${code} (${kind === "percent" ? `%${value}` : `${(value / 100).toFixed(2)} USD`})`);
  return { code, ...(await pushCoupon(ctx, code)) };
}

/** Kupon güncellemesinin denetim kaydındaki Türkçe karşılığı (ham sütun adı yazılmaz). */
const COUPON_CHANGE_TEXT: Record<string, (value: unknown) => string> = {
  active: (value) => (value ? "etkinleştirildi" : "durduruldu"),
  description: () => "açıklama güncellendi",
  expires_at: (value) => (value ? `son kullanma → ${String(value).slice(0, 10)}` : "son kullanma kaldırıldı"),
  max_redemptions: (value) => (value === null ? "kullanım sınırı kaldırıldı" : `kullanım sınırı → ${value}`),
};

async function updateCoupon(ctx: AdminContext, { params, body }: Input) {
  const coupon = await mustFind<{ code: string; active: number }>(ctx, "SELECT code, active FROM coupons WHERE code = ?", params.code.toUpperCase(), "Kupon");
  const changes: Record<string, unknown> = {};
  if ("active" in body) changes.active = body.active ? 1 : 0;
  if ("description" in body) changes.description = str(body, "description", { required: true, max: 160, label: "Açıklama" });
  if ("expiresAt" in body) changes.expires_at = isoDate(body.expiresAt, "Son kullanma");
  if ("maxRedemptions" in body) changes.max_redemptions = body.maxRedemptions === null || body.maxRedemptions === "" ? null : int(body.maxRedemptions, "Kullanım sınırı", 1, 100_000);
  const keys = Object.keys(changes);
  if (!keys.length) throw bad("Değişiklik yok.");
  await run(ctx, `UPDATE coupons SET ${keys.map((key) => `${key} = ?`).join(", ")} WHERE code = ?`, ...keys.map((key) => changes[key]), coupon.code);
  await audit(ctx, "billing.coupon_update", "coupon", coupon.code, `${coupon.code}: ${keys.map((key) => COUPON_CHANGE_TEXT[key]?.(changes[key]) ?? key).join(", ")}`);
  return { ok: true, ...(await pushCoupon(ctx, coupon.code)) };
}

/** Davet ödülleri (2026-12-11): işaretli (aylık sınır, aynı işletme, iade) ve bekleyen ödüller; geri alma denetim kaydına yazılır. */
async function listReferrals(ctx: AdminContext, { query }: Input) {
  return { items: await listReferralGrants(ctx.d1, query.get("filter") ?? "all") };
}
async function revokeReferral(ctx: AdminContext, { params }: Input) {
  const result = await revokeReferralGrant(ctx.d1, params.id);
  await audit(ctx, "billing.referral_revoke", "wallet_transaction", params.id, "Davet ödülü geri alındı");
  return result;
}

export const GROWTH_ROUTES: Route[] = [
  { method: "GET", path: "referrals", permission: "billing.read", handler: listReferrals },
  { method: "POST", path: "referrals/:id/revoke", permission: "billing.write", handler: revokeReferral },
  { method: "GET", path: "revenue", permission: "billing.read", handler: revenueAnalytics },
  { method: "GET", path: "health", permission: "orgs.read", handler: healthList },
  { method: "GET", path: "coupons", permission: "billing.read", handler: listCoupons },
  { method: "POST", path: "coupons", permission: "billing.write", handler: createCoupon },
  { method: "PATCH", path: "coupons/:code", permission: "billing.write", handler: updateCoupon },
];
