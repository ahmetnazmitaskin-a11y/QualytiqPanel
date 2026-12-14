import { CHURN_REASONS, CHURN_REASON_LABELS, EMAIL_PATTERN, ORG_STATUSES, PLAN_KEYS, PLAN_LABELS, can, type AdminPermission } from "@/lib/admin/permissions";
import type { AdminContext } from "./auth";
import { loadHealth } from "./health-data";
import { all, audit, bad, daysAgo, first, int, like, mustFind, normalizeTags, oneOf, paging, recordMrrChange, run, str, where, withoutSecrets, type Input, type Route } from "./http";
import { healthNoteSql, healthSql } from "./integration-health";
import { AdminHttpError, newId, nowIso } from "./runtime";

/*
 * İşletmeler: liste (sağlık skoruyla), ayrıntı (sekmeli panel verisi), oluşturma, güncelleme, işlemler,
 * iç notlar; kullanıcı ayrıntısı ve kullanıcı oturumu kapatma. Her MRR değişimi gelir hareketine yazılır.
 */

export type OrgRow = { id: string; name: string; sector: string; country: string; city: string; owner_email: string; plan: string; billing_cycle: string; status: string; mrr_cents: number; extra_seats: number; branches: number; ai_quota: number; ai_used: number; ai_bonus: number; trial_ends_at: string | null; renews_at: string | null; notes: string; tags: string; account_manager_id: string | null; custom_user_limit: number | null; custom_branch_limit: number | null; churn_reason: string | null; cancelled_at: string | null; created_at: string; updated_at: string };
export type PlanRow = { key: string; name: string; monthly_cents: number; yearly_cents: number; ai_quota: number; businesses: number; users: number; extra_user_cents: number; support_hours: number | null; active: number; updated_at: string };


export async function planRow(ctx: AdminContext, key: string) {
  const plan = await first<PlanRow>(ctx, "SELECT * FROM plans WHERE key = ?", key);
  if (!plan) throw bad("Paket bulunamadı.");
  return plan;
}

export function mrrFor(plan: PlanRow, cycle: string, extraSeats: number, status: string) {
  if (["trial", "cancelled", "deleted", "suspended"].includes(status) || plan.key === "trial") return 0;
  const base = cycle === "yearly" ? Math.round(plan.yearly_cents / 12) : plan.monthly_cents;
  return base + extraSeats * plan.extra_user_cents;
}

/** listOrgs ve CSV dışa aktarımı aynı süzgeci kullanır. */
export function orgFilter(ctx: AdminContext, query: URLSearchParams) {
  const filter = where();
  const search = query.get("query")?.trim();
  if (search) filter.add("(o.name LIKE ? ESCAPE '\\' OR o.owner_email LIKE ? ESCAPE '\\' OR o.city LIKE ? ESCAPE '\\' OR o.id = ?)", like(search), like(search), like(search), search);
  const status = query.get("status");
  if (status && status !== "all" && status !== "live") filter.add("o.status = ?", oneOf(status, ORG_STATUSES, "Durum"));
  else if (status !== "all") filter.add("o.status != 'deleted'");
  const plan = query.get("plan");
  if (plan && plan !== "all") filter.add("o.plan = ?", oneOf(plan, PLAN_KEYS, "Paket"));
  const tag = query.get("tag")?.trim().toLocaleLowerCase("tr-TR");
  if (tag) filter.add("(',' || o.tags || ',') LIKE ? ESCAPE '\\'", like(`,${tag},`));
  const manager = query.get("manager");
  if (manager === "me") filter.add("o.account_manager_id = ?", ctx.admin.id);
  else if (manager === "none") filter.add("o.account_manager_id IS NULL");
  return filter;
}

async function listOrgs(ctx: AdminContext, { query }: Input) {
  const { page, pageSize, offset } = paging(query);
  const filter = orgFilter(ctx, query);
  const sortMap: Record<string, string> = { recent: "o.created_at DESC", mrr: "o.mrr_cents DESC", name: "o.name COLLATE NOCASE ASC", usage: "(CAST(o.ai_used AS REAL) / MAX(1, o.ai_quota + o.ai_bonus)) DESC", renewal: "o.renews_at IS NULL, o.renews_at ASC" };
  const order = sortMap[query.get("sort") ?? "recent"] ?? sortMap.recent;
  const [total, items, health, tags] = await Promise.all([
    first<{ count: number }>(ctx, `SELECT COUNT(*) AS count FROM organizations o ${filter.sql()}`, ...filter.binds),
    all<OrgRow & { user_count: number; integration_errors: number; manager_name: string | null }>(ctx, `SELECT o.*, (SELECT COUNT(*) FROM platform_users u WHERE u.org_id = o.id) AS user_count,
      (SELECT COUNT(*) FROM integration_connections i WHERE i.org_id = o.id AND ${healthSql()} = 'error') AS integration_errors,
      a.name AS manager_name
      FROM organizations o LEFT JOIN admin_users a ON a.id = o.account_manager_id ${filter.sql()} ORDER BY ${order} LIMIT ? OFFSET ?`, ...filter.binds, pageSize, offset),
    loadHealth(ctx),
    all<{ tags: string }>(ctx, "SELECT tags FROM organizations WHERE tags != '' AND status != 'deleted'"),
  ]);
  const tagCounts = new Map<string, number>();
  for (const row of tags) for (const item of row.tags.split(",").filter(Boolean)) tagCounts.set(item, (tagCounts.get(item) ?? 0) + 1);
  return {
    items: items.map((org) => ({ ...org, health: health.get(org.id) ?? null })),
    total: total?.count ?? 0, page, pageSize,
    tags: Array.from(tagCounts, ([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
  };
}

async function getOrg(ctx: AdminContext, { params }: Input) {
  const org = await mustFind<OrgRow>(ctx, "SELECT * FROM organizations WHERE id = ?", params.id, "İşletme");
  const since30 = daysAgo(30).slice(0, 10);
  const [users, invoices, integrations, tickets, consents, usage, usageDaily, history, plan, notes, branches, tasks, redemptions, mrrEvents, admins, coupons, health] = await Promise.all([
    // Kimlik sırları (şifre özeti, 2FA sırrı, kurtarma kodları) yönetim yanıtına hiç girmez.
    all<Record<string, unknown>>(ctx, "SELECT * FROM platform_users WHERE org_id = ? ORDER BY CASE role WHEN 'Owner' THEN 0 WHEN 'Admin' THEN 1 WHEN 'Manager' THEN 2 ELSE 3 END, name", org.id)
      .then((rows) => rows.map(withoutSecrets)),
    all(ctx, "SELECT * FROM invoices WHERE org_id = ? ORDER BY issued_at DESC LIMIT 24", org.id),
    all(ctx, `SELECT i.id, i.org_id, i.provider, i.last_sync_at, i.sync_count, i.account, ${healthSql()} AS status, ${healthNoteSql()} AS error FROM integration_connections i WHERE i.org_id = ? ORDER BY i.provider`, org.id),
    all(ctx, "SELECT id, number, subject, priority, status, created_at FROM support_tickets WHERE org_id = ? ORDER BY created_at DESC LIMIT 20", org.id),
    all<{ type: string; granted: number; count: number }>(ctx, "SELECT type, granted, COUNT(*) AS count FROM consent_records WHERE org_id = ? GROUP BY type, granted", org.id),
    first<{ requests: number; cost: number; tokens: number }>(ctx, "SELECT SUM(requests) AS requests, SUM(cost_micros) AS cost, SUM(input_tokens + output_tokens) AS tokens FROM ai_usage_daily WHERE org_id = ? AND day >= ?", org.id, since30),
    all<{ day: string; requests: number; cost: number }>(ctx, "SELECT day, requests, cost_micros AS cost FROM ai_usage_daily WHERE org_id = ? AND day >= ? ORDER BY day", org.id, since30),
    all(ctx, "SELECT id, admin_email, action, summary, created_at FROM admin_audit_log WHERE target_type = 'organization' AND target_id = ? ORDER BY created_at DESC LIMIT 40", org.id),
    first<PlanRow>(ctx, "SELECT * FROM plans WHERE key = ?", org.plan),
    all(ctx, "SELECT * FROM org_notes WHERE org_id = ? ORDER BY pinned DESC, created_at DESC LIMIT 50", org.id),
    // Şubeler müşteri panelindeki gibi gerçek yorumlardan türetilir (arşiv hariç).
    all(ctx, `SELECT branch AS id, branch AS name, '' AS city, CAST(ROUND(AVG(rating) * 100) AS INTEGER) AS rating_x100, SUM(CASE WHEN review_at >= ? THEN 1 ELSE 0 END) AS reviews_30d,
      CAST(ROUND(100.0 * SUM(CASE WHEN status = 'answered' THEN 1 ELSE 0 END) / COUNT(*)) AS INTEGER) AS response_rate, COUNT(DISTINCT platform) AS platforms, 'active' AS status
      FROM reviews WHERE org_id = ? AND status != 'archived' GROUP BY branch ORDER BY branch`, since30, org.id),
    all(ctx, "SELECT t.*, a.name AS assignee_name FROM admin_tasks t LEFT JOIN admin_users a ON a.id = t.assignee_id WHERE t.org_id = ? ORDER BY t.status, t.due_at IS NULL, t.due_at", org.id),
    all(ctx, "SELECT r.*, c.description, c.kind, c.value FROM coupon_redemptions r JOIN coupons c ON c.code = r.code WHERE r.org_id = ? ORDER BY r.created_at DESC", org.id),
    all(ctx, "SELECT * FROM mrr_events WHERE org_id = ? ORDER BY created_at DESC LIMIT 30", org.id),
    all(ctx, "SELECT id, name, role FROM admin_users WHERE status = 'active' ORDER BY name"),
    all(ctx, "SELECT code, description, kind, value FROM coupons WHERE active = 1 AND (expires_at IS NULL OR expires_at > ?) AND (max_redemptions IS NULL OR redemptions < max_redemptions) AND (plans = 'all' OR (',' || plans || ',') LIKE ?) ORDER BY code", nowIso(), `%,${org.plan},%`),
    loadHealth(ctx, org.id),
  ]);
  return {
    org, plan, users, invoices, integrations, tickets, consents,
    usage: { requests: usage?.requests ?? 0, costMicros: usage?.cost ?? 0, tokens: usage?.tokens ?? 0 }, usageDaily,
    history, notes, branches, tasks, redemptions, mrrEvents, admins, coupons, health: health.get(org.id) ?? null,
    lifetimeValueCents: (await first<{ total: number }>(ctx, "SELECT SUM(amount_cents - refunded_cents) AS total FROM invoices WHERE org_id = ? AND status IN ('paid','refunded')", org.id))?.total ?? 0,
  };
}

async function createOrg(ctx: AdminContext, { body }: Input) {
  const name = str(body, "name", { required: true, max: 120, label: "İşletme adı" })!;
  const ownerEmail = str(body, "ownerEmail", { required: true, max: 160, label: "Sahip e-postası" })!.toLocaleLowerCase("en-US");
  if (!EMAIL_PATTERN.test(ownerEmail)) throw bad("Sahip e-postası geçersiz.");
  const planKey = oneOf(body.plan ?? "trial", PLAN_KEYS, "Paket");
  const plan = await planRow(ctx, planKey);
  const trialDays = Number((await first<{ value: string }>(ctx, "SELECT value FROM system_settings WHERE key = 'trial_days'"))?.value ?? 14);
  const trialQuota = Number((await first<{ value: string }>(ctx, "SELECT value FROM system_settings WHERE key = 'trial_ai_quota'"))?.value ?? plan.ai_quota);
  const status = planKey === "trial" ? "trial" : "active";
  const now = nowIso();
  const id = newId("org");
  const mrr = mrrFor(plan, "monthly", 0, status);
  await run(ctx, `INSERT INTO organizations (id, name, sector, country, city, owner_email, plan, billing_cycle, status, mrr_cents, extra_seats, branches, ai_quota, ai_used, ai_bonus, trial_ends_at, renews_at, notes, tags, account_manager_id, created_at, updated_at)
    VALUES (?, ?, ?, 'Türkiye', ?, ?, ?, 'monthly', ?, ?, 0, 1, ?, 0, 0, ?, ?, '', ?, ?, ?, ?)`,
    id, name, str(body, "sector", { max: 60 }) ?? "Diğer", str(body, "city", { max: 60 }) ?? "—", ownerEmail, planKey, status, mrr, status === "trial" ? trialQuota : plan.ai_quota,
    status === "trial" ? new Date(Date.now() + trialDays * 86_400_000).toISOString() : null, status === "trial" ? null : new Date(Date.now() + 30 * 86_400_000).toISOString(),
    normalizeTags(body.tags), ctx.admin.id, now, now);
  await run(ctx, "INSERT INTO platform_users (id, org_id, name, email, role, status, two_factor, sessions, created_at) VALUES (?, ?, ?, ?, 'Owner', 'invited', 0, 0, ?)", newId("usr"), id, ownerEmail.split("@")[0], ownerEmail, now);
  await recordMrrChange(ctx, id, 0, mrr, "Yönetici tarafından oluşturuldu");
  await audit(ctx, "orgs.create", "organization", id, `${name} işletmesi oluşturuldu (${PLAN_LABELS[planKey]})`, { ownerEmail });
  return { id };
}

async function updateOrg(ctx: AdminContext, { params, body }: Input) {
  const org = await mustFind<OrgRow>(ctx, "SELECT * FROM organizations WHERE id = ?", params.id, "İşletme");
  const changes: Record<string, unknown> = {};
  const writeFields = ["name", "sector", "city", "plan", "billingCycle", "extraSeats", "ownerEmail", "customUserLimit", "customBranchLimit", "branches"].filter((key) => key in body);
  if (writeFields.length && !can(ctx.admin.role, "orgs.write")) throw new AdminHttpError(403, "İşletme bilgilerini değiştirme yetkiniz yok.");
  if ("name" in body) changes.name = str(body, "name", { required: true, max: 120, label: "İşletme adı" });
  if ("sector" in body) changes.sector = str(body, "sector", { required: true, max: 60, label: "Sektör" });
  if ("city" in body) changes.city = str(body, "city", { required: true, max: 60, label: "Şehir" });
  if ("ownerEmail" in body) {
    const email = str(body, "ownerEmail", { required: true, max: 160, label: "Sahip e-postası" })!.toLocaleLowerCase("en-US");
    if (!EMAIL_PATTERN.test(email)) throw bad("Sahip e-postası geçersiz.");
    changes.owner_email = email;
  }
  if ("notes" in body) changes.notes = str(body, "notes", { max: 2000, label: "Not" }) ?? "";
  if ("tags" in body) changes.tags = normalizeTags(body.tags);
  if ("accountManagerId" in body) {
    if (body.accountManagerId === null || body.accountManagerId === "") changes.account_manager_id = null;
    else {
      if (!(await first(ctx, "SELECT id FROM admin_users WHERE id = ? AND status = 'active'", String(body.accountManagerId)))) throw bad("Hesap yöneticisi bulunamadı.");
      changes.account_manager_id = String(body.accountManagerId);
    }
  }
  if ("customUserLimit" in body) changes.custom_user_limit = body.customUserLimit === null || body.customUserLimit === "" ? null : int(body.customUserLimit, "Özel kullanıcı sınırı", 1, 10_000);
  if ("customBranchLimit" in body) changes.custom_branch_limit = body.customBranchLimit === null || body.customBranchLimit === "" ? null : int(body.customBranchLimit, "Özel şube sınırı", 1, 10_000);
  if ("branches" in body) changes.branches = int(body.branches, "Şube sayısı", 0, 10_000);
  const planKey = "plan" in body ? oneOf(body.plan, PLAN_KEYS, "Paket") : org.plan;
  const cycle = "billingCycle" in body ? oneOf(body.billingCycle, ["monthly", "yearly"] as const, "Ödeme dönemi") : org.billing_cycle;
  const extraSeats = "extraSeats" in body ? int(body.extraSeats, "Ek kullanıcı", 0, 500) : org.extra_seats;
  let nextMrr = org.mrr_cents;
  if ("plan" in body || "billingCycle" in body || "extraSeats" in body) {
    const plan = await planRow(ctx, planKey);
    let status = org.status;
    if (planKey !== "trial" && status === "trial") status = "active";
    if (planKey === "trial" && status === "active") status = "trial";
    nextMrr = mrrFor(plan, cycle, extraSeats, status);
    Object.assign(changes, { plan: planKey, billing_cycle: cycle, extra_seats: extraSeats, ai_quota: plan.ai_quota, status, mrr_cents: nextMrr });
    if (status === "trial" && !org.trial_ends_at) changes.trial_ends_at = new Date(Date.now() + 14 * 86_400_000).toISOString();
    if (status !== "trial" && !org.renews_at) changes.renews_at = new Date(Date.now() + 30 * 86_400_000).toISOString();
  }
  const keys = Object.keys(changes);
  if (!keys.length) throw bad("Değişiklik yok.");
  await run(ctx, `UPDATE organizations SET ${keys.map((key) => `${key} = ?`).join(", ")}, updated_at = ? WHERE id = ?`, ...keys.map((key) => changes[key]), nowIso(), org.id);
  const planChanged = changes.plan && changes.plan !== org.plan;
  await recordMrrChange(ctx, org.id, org.mrr_cents, nextMrr, planChanged ? `Paket ${PLAN_LABELS[org.plan as keyof typeof PLAN_LABELS]} → ${PLAN_LABELS[planKey as keyof typeof PLAN_LABELS]}` : "Ödeme dönemi / ek kullanıcı değişikliği");
  const before = Object.fromEntries(keys.map((key) => [key, org[key as keyof OrgRow]]));
  const summary = planChanged ? `Paket ${PLAN_LABELS[org.plan as keyof typeof PLAN_LABELS]} → ${PLAN_LABELS[planKey as keyof typeof PLAN_LABELS]}` : keys.length === 1 && keys[0] === "tags" ? `Etiketler: ${changes.tags || "yok"}` : keys.length === 1 && keys[0] === "account_manager_id" ? "Hesap yöneticisi değişti" : `Bilgiler güncellendi (${keys.map((key) => ORG_FIELD_LABELS[key] ?? key).join(", ")})`;
  await audit(ctx, "orgs.update", "organization", org.id, `${org.name}: ${summary}`, { before, after: changes });
  return { ok: true };
}

/** Denetim kaydında işletme alanlarının Türkçe adları. */
const ORG_FIELD_LABELS: Record<string, string> = {
  name: "ad", city: "şehir", sector: "sektör", notes: "not", tags: "etiketler", branches: "şube sayısı", owner_email: "sahip e-postası",
  account_manager_id: "hesap yöneticisi", custom_branch_limit: "özel şube sınırı", custom_user_limit: "özel kullanıcı sınırı",
  plan: "paket", billing_cycle: "ödeme dönemi", extra_seats: "ek kullanıcı", ai_quota: "AI kotası", status: "durum", mrr_cents: "MRR", trial_ends_at: "deneme bitişi", renews_at: "yenileme",
};

type ActionType = "suspend" | "activate" | "extend_trial" | "add_ai_credits" | "reset_ai_usage" | "cancel" | "delete" | "restore" | "apply_coupon";

async function orgAction(ctx: AdminContext, { params, body }: Input) {
  const org = await mustFind<OrgRow>(ctx, "SELECT * FROM organizations WHERE id = ?", params.id, "İşletme");
  const type = oneOf(body.type, ["suspend", "activate", "extend_trial", "add_ai_credits", "reset_ai_usage", "cancel", "delete", "restore", "apply_coupon"] as const, "İşlem");
  const need: Record<ActionType, AdminPermission> = { suspend: "orgs.write", activate: "orgs.write", extend_trial: "orgs.support", add_ai_credits: "orgs.support", reset_ai_usage: "orgs.write", cancel: "orgs.write", delete: "orgs.delete", restore: "orgs.delete", apply_coupon: "billing.write" };
  if (!can(ctx.admin.role, need[type])) throw new AdminHttpError(403, "Bu işlem için yetkiniz yok.");
  const now = nowIso();
  const plan = await planRow(ctx, org.plan);
  let summary = "";
  switch (type) {
    case "suspend": {
      if (org.status === "suspended") throw bad("İşletme zaten askıda.");
      if (org.status === "deleted") throw bad("Silinmiş işletme askıya alınamaz; önce silmeyi geri alın.");
      const reason = str(body, "reason", { required: true, max: 300, label: "Askıya alma nedeni" })!;
      await run(ctx, "UPDATE organizations SET status = 'suspended', mrr_cents = 0, updated_at = ? WHERE id = ?", now, org.id);
      await run(ctx, "UPDATE platform_users SET status = 'suspended', sessions = 0, suspended_by_org = 1 WHERE org_id = ? AND status = 'active'", org.id);
      // Askıdaki işletmenin bütün tarayıcı oturumları kapanır.
      await run(ctx, "DELETE FROM customer_clients WHERE org_id = ?", org.id);
      await run(ctx, "UPDATE user_sessions SET revoked_at = ? WHERE revoked_at IS NULL AND user_id IN (SELECT id FROM platform_users WHERE org_id = ?)", now, org.id);
      await recordMrrChange(ctx, org.id, org.mrr_cents, 0, `Askı: ${reason}`);
      summary = `Askıya alındı: ${reason}`;
      break;
    }
    case "activate": {
      if (!["suspended", "past_due", "cancelled"].includes(org.status)) throw bad("Bu durumdaki işletme etkinleştirilemez.");
      const status = org.plan === "trial" ? "trial" : "active";
      const mrr = mrrFor(plan, org.billing_cycle, org.extra_seats, status);
      await run(ctx, "UPDATE organizations SET status = ?, mrr_cents = ?, renews_at = COALESCE(renews_at, ?), churn_reason = NULL, cancelled_at = NULL, updated_at = ? WHERE id = ?", status, mrr, new Date(Date.now() + 30 * 86_400_000).toISOString(), now, org.id);
      await run(ctx, "UPDATE platform_users SET status = 'active', suspended_by_org = 0 WHERE org_id = ? AND status = 'suspended' AND suspended_by_org = 1", org.id);
      // Tek tek askıya alınmış kullanıcılar (suspended_by_org = 0) askıda kalır.
      if (org.mrr_cents === 0 && mrr > 0) await recordMrrChange(ctx, org.id, 0, mrr, "Yeniden etkinleştirildi", "reactivation");
      summary = "Yeniden etkinleştirildi";
      break;
    }
    case "extend_trial": {
      if (org.status !== "trial") throw bad("Yalnız deneme sürümündeki işletmenin süresi uzatılabilir.");
      const days = int(body.days, "Gün", 1, 30);
      const base = Math.max(Date.now(), org.trial_ends_at ? new Date(org.trial_ends_at).getTime() : Date.now());
      const next = new Date(base + days * 86_400_000).toISOString();
      await run(ctx, "UPDATE organizations SET trial_ends_at = ?, updated_at = ? WHERE id = ?", next, now, org.id);
      summary = `Deneme süresi ${days} gün uzatıldı (bitiş ${next.slice(0, 10)})`;
      break;
    }
    case "add_ai_credits": {
      if (org.status === "deleted") throw bad("Silinmiş işletmeye AI hakkı eklenemez.");
      const amount = int(body.amount, "AI yanıt hakkı", 1, 10000);
      const reason = str(body, "reason", { max: 200 });
      await run(ctx, "UPDATE organizations SET ai_bonus = ai_bonus + ?, updated_at = ? WHERE id = ?", amount, now, org.id);
      summary = `${amount} ek AI yanıt hakkı tanımlandı${reason ? ` (${reason})` : ""}`;
      break;
    }
    case "reset_ai_usage":
      await run(ctx, "UPDATE organizations SET ai_used = 0, updated_at = ? WHERE id = ?", now, org.id);
      summary = `AI kullanım sayacı sıfırlandı (önceki ${org.ai_used})`;
      break;
    case "cancel": {
      if (["cancelled", "deleted"].includes(org.status)) throw bad("İşletme zaten iptal edilmiş.");
      const reason = oneOf(body.churnReason ?? "other", CHURN_REASONS, "Kayıp nedeni");
      const detail = str(body, "reason", { max: 300 });
      await run(ctx, "UPDATE organizations SET status = 'cancelled', mrr_cents = 0, renews_at = NULL, churn_reason = ?, cancelled_at = ?, updated_at = ? WHERE id = ?", reason, now, now, org.id);
      await recordMrrChange(ctx, org.id, org.mrr_cents, 0, `İptal: ${CHURN_REASON_LABELS[reason]}${detail ? ` — ${detail}` : ""}`, org.mrr_cents > 0 ? "churn" : undefined);
      summary = `Abonelik iptal edildi (${CHURN_REASON_LABELS[reason]})${detail ? `: ${detail}` : ""}`;
      break;
    }
    case "delete": {
      if (str(body, "confirm", { required: true, max: 120, label: "Onay" }) !== org.name) throw bad("Onay için işletme adını birebir yazın.");
      await run(ctx, "UPDATE organizations SET status = 'deleted', mrr_cents = 0, renews_at = NULL, cancelled_at = COALESCE(cancelled_at, ?), updated_at = ? WHERE id = ?", now, now, org.id);
      await run(ctx, "UPDATE platform_users SET status = 'suspended', sessions = 0, suspended_by_org = CASE WHEN status = 'active' THEN 1 ELSE suspended_by_org END WHERE org_id = ? AND status != 'deleted'", org.id);
      await run(ctx, "DELETE FROM customer_clients WHERE org_id = ?", org.id);
      // Askıya almadaki gibi tarayıcı oturumları da kapanır (silinen işletmenin açık oturumu kalmaz).
      await run(ctx, "UPDATE user_sessions SET revoked_at = ? WHERE revoked_at IS NULL AND user_id IN (SELECT id FROM platform_users WHERE org_id = ?)", now, org.id);
      await run(ctx, "UPDATE integration_connections SET status = 'disabled' WHERE org_id = ?", org.id);
      await recordMrrChange(ctx, org.id, org.mrr_cents, 0, "Silindi");
      summary = "Silindi (yumuşak silme; veriler saklama süresi boyunca geri alınabilir)";
      break;
    }
    case "restore":
      if (org.status !== "deleted") throw bad("Yalnız silinmiş işletme geri alınabilir.");
      await run(ctx, "UPDATE organizations SET status = 'cancelled', updated_at = ? WHERE id = ?", now, org.id);
      summary = "Silme geri alındı (iptal durumunda)";
      break;
    case "apply_coupon": {
      const code = str(body, "code", { required: true, max: 40, label: "Kupon kodu" })!.toUpperCase();
      const coupon = await first<{ code: string; kind: string; value: number; active: number; expires_at: string | null; max_redemptions: number | null; redemptions: number; plans: string; description: string }>(ctx, "SELECT * FROM coupons WHERE code = ?", code);
      if (!coupon || !coupon.active) throw bad("Kupon bulunamadı veya pasif.");
      if (coupon.expires_at && new Date(coupon.expires_at) <= new Date()) throw bad("Kuponun süresi dolmuş.");
      if (coupon.max_redemptions !== null && coupon.redemptions >= coupon.max_redemptions) throw bad("Kupon kullanım sınırına ulaştı.");
      if (coupon.plans !== "all" && !coupon.plans.split(",").includes(org.plan)) throw bad("Kupon bu paket için geçerli değil.");
      if (await first(ctx, "SELECT id FROM coupon_redemptions WHERE code = ? AND org_id = ?", code, org.id)) throw bad("Bu kupon bu işletmeye zaten uygulanmış.");
      if (org.mrr_cents <= 0) throw bad("Ücretli aboneliği olmayan işletmeye kupon uygulanamaz.");
      const discount = coupon.kind === "percent" ? Math.round(org.mrr_cents * coupon.value / 100) : Math.min(org.mrr_cents, coupon.value);
      const nextMrr = Math.max(0, org.mrr_cents - discount);
      /* Eşzamanlı iki istek aynı kuponu iki kez uygulayamaz ve kullanım sınırını aşamaz: önce koşullu kayıt, sonra koşullu sayaç. */
      const redemptionId = newId("red");
      const claimed = await ctx.d1.prepare("INSERT INTO coupon_redemptions (id, code, org_id, discount_cents, created_by, created_at) SELECT ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM coupon_redemptions WHERE code = ? AND org_id = ?)")
        .bind(redemptionId, code, org.id, discount, ctx.admin.email, now, code, org.id).run() as { meta?: { changes?: number } };
      if (claimed?.meta?.changes === 0) throw bad("Bu kupon bu işletmeye zaten uygulanmış.");
      const counted = await ctx.d1.prepare("UPDATE coupons SET redemptions = redemptions + 1 WHERE code = ? AND (max_redemptions IS NULL OR redemptions < max_redemptions)").bind(code).run() as { meta?: { changes?: number } };
      if (counted?.meta?.changes === 0) {
        await run(ctx, "DELETE FROM coupon_redemptions WHERE id = ?", redemptionId);
        throw bad("Kupon kullanım sınırına ulaştı.");
      }
      await run(ctx, "UPDATE organizations SET mrr_cents = ?, updated_at = ? WHERE id = ?", nextMrr, now, org.id);
      await recordMrrChange(ctx, org.id, org.mrr_cents, nextMrr, `Kupon ${code}`);
      summary = `${code} kuponu uygulandı (aylık ${(discount / 100).toLocaleString("tr-TR", { minimumFractionDigits: 2 })} USD indirim)`;
      break;
    }
  }
  await audit(ctx, `orgs.${type}`, "organization", org.id, `${org.name}: ${summary}`, body);
  return { ok: true, message: summary };
}

/* --------------------------------------------------------------- Notlar */

async function addNote(ctx: AdminContext, { params, body }: Input) {
  const org = await mustFind<{ id: string; name: string }>(ctx, "SELECT id, name FROM organizations WHERE id = ?", params.id, "İşletme");
  const text = str(body, "body", { required: true, max: 2000, label: "Not" })!;
  const id = newId("note");
  await run(ctx, "INSERT INTO org_notes (id, org_id, author, author_id, body, pinned, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)", id, org.id, ctx.admin.name, ctx.admin.id, text, body.pinned ? 1 : 0, nowIso());
  await audit(ctx, "orgs.note", "organization", org.id, `${org.name}: iç not eklendi`);
  return { id };
}

async function updateNote(ctx: AdminContext, { params, body }: Input) {
  const note = await mustFind<{ id: string; org_id: string; author_id: string | null }>(ctx, "SELECT id, org_id, author_id FROM org_notes WHERE id = ?", params.id, "Not");
  if ("pinned" in body) await run(ctx, "UPDATE org_notes SET pinned = ? WHERE id = ?", body.pinned ? 1 : 0, note.id);
  return { ok: true };
}

async function deleteNote(ctx: AdminContext, { params }: Input) {
  const note = await mustFind<{ id: string; org_id: string; author_id: string | null }>(ctx, "SELECT id, org_id, author_id FROM org_notes WHERE id = ?", params.id, "Not");
  if (note.author_id !== ctx.admin.id && !can(ctx.admin.role, "orgs.write")) throw new AdminHttpError(403, "Yalnız kendi notunuzu silebilirsiniz.");
  await run(ctx, "DELETE FROM org_notes WHERE id = ?", note.id);
  await audit(ctx, "orgs.note_delete", "organization", note.org_id, "İç not silindi");
  return { ok: true };
}

/* ---------------------------------------------------------- Kullanıcı ayrıntısı */

async function getUser(ctx: AdminContext, { params }: Input) {
  const user = await mustFind<Record<string, unknown> & { email: string; org_id: string }>(ctx, "SELECT u.*, o.name AS org_name, o.status AS org_status, o.plan AS org_plan FROM platform_users u JOIN organizations o ON o.id = u.org_id WHERE u.id = ?", params.id, "Kullanıcı");
  const [sessions, logins, consents, memberships, history] = await Promise.all([
    all(ctx, "SELECT client_hash AS id, auth_method, created_at, last_seen_at, NULL AS revoked_at FROM customer_clients WHERE user_id = ? ORDER BY last_seen_at DESC LIMIT 20", params.id),
    all(ctx, "SELECT * FROM user_logins WHERE user_id = ? ORDER BY created_at DESC LIMIT 30", params.id),
    all(ctx, "SELECT type, granted, version, created_at FROM consent_records WHERE email = ? ORDER BY created_at DESC", user.email),
    all(ctx, "SELECT u.id, u.role, u.status, o.id AS org_id, o.name AS org_name FROM platform_users u JOIN organizations o ON o.id = u.org_id WHERE u.email = ? AND u.id != ?", user.email, params.id),
    all(ctx, "SELECT id, admin_email, summary, created_at FROM admin_audit_log WHERE target_type = 'user' AND target_id = ? ORDER BY created_at DESC LIMIT 20", params.id),
  ]);
  const [ai, tickets] = await Promise.all([
    first(ctx, "SELECT COUNT(*) AS requests, SUM(cost_micros) AS cost, SUM(input_tokens + output_tokens) AS tokens, SUM(CASE WHEN feature = 'support' THEN 1 ELSE 0 END) AS support, MAX(created_at) AS last_at FROM ai_requests WHERE user_id = ? AND day >= ?", params.id, new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10)),
    all(ctx, "SELECT id, number, subject, status, priority, updated_at FROM support_tickets WHERE requester_email = ? AND org_id = ? ORDER BY updated_at DESC LIMIT 10", user.email, user.org_id),
  ]);
  return { user: withoutSecrets(user), sessions, logins, consents, memberships, history, ai, tickets };
}

async function revokeUserSession(ctx: AdminContext, { params }: Input) {
  // Müşteri oturumu tarayıcı bağıdır (customer_clients); bulunursa silinir ve kullanıcı o tarayıcıda yeniden giriş yapar.
  const client = await first<{ user_id: string; auth_method: string }>(ctx, "SELECT user_id, auth_method FROM customer_clients WHERE client_hash = ?", params.id);
  if (client) {
    await run(ctx, "DELETE FROM customer_clients WHERE client_hash = ?", params.id);
    await audit(ctx, "users.revoke_session", "user", client.user_id, "Kullanıcının bir tarayıcı oturumu kapatıldı");
    return { ok: true, message: "Oturum kapatıldı." };
  }
  const session = await mustFind<{ id: string; user_id: string; device: string; revoked_at: string | null }>(ctx, "SELECT id, user_id, device, revoked_at FROM user_sessions WHERE id = ?", params.id, "Oturum");
  if (session.revoked_at) throw bad("Oturum zaten kapalı.");
  await run(ctx, "UPDATE user_sessions SET revoked_at = ? WHERE id = ?", nowIso(), session.id);
  await run(ctx, "UPDATE platform_users SET sessions = MAX(0, sessions - 1) WHERE id = ?", session.user_id);
  await audit(ctx, "users.revoke_session", "user", session.user_id, `Kullanıcı oturumu kapatıldı (${session.device})`);
  return { ok: true, message: "Oturum kapatıldı." };
}

export const ORG_ROUTES: Route[] = [
  { method: "GET", path: "orgs", permission: "orgs.read", handler: listOrgs },
  { method: "POST", path: "orgs", permission: "orgs.write", handler: createOrg },
  { method: "GET", path: "orgs/:id", permission: "orgs.read", handler: getOrg },
  { method: "PATCH", path: "orgs/:id", permission: "orgs.support", handler: updateOrg },
  { method: "POST", path: "orgs/:id/actions", permission: "orgs.support", handler: orgAction },
  { method: "POST", path: "orgs/:id/notes", permission: "orgs.support", handler: addNote },
  { method: "PATCH", path: "org-notes/:id", permission: "orgs.support", handler: updateNote },
  { method: "DELETE", path: "org-notes/:id", permission: "orgs.support", handler: deleteNote },
  { method: "GET", path: "users/:id", permission: "users.read", handler: getUser },
  { method: "POST", path: "user-sessions/:id/revoke", permission: "users.support", handler: revokeUserSession },
];
