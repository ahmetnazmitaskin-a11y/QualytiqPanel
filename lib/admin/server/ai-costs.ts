import { aiFeatureLabel } from "@/lib/admin/labels";
import { audit, type AdminContext } from "./auth";
import { all, bad, daysAgo, first, run, type Input, type Route } from "./http";
import { AdminHttpError, nowIso, readSecret } from "./runtime";

/*
 * AI kullanımı ve maliyet (/admin/ai).
 * 1. Kendi kaydımız (ai_requests): OpenAI'a giden her istek — Qualytiq AI, yardım merkezi destek botu ve AI yanıt
 *    üretimi — işletme, kullanıcı, model ve token ayrıntısıyla; maliyet Ayarlar'daki fiyatla tahmin edilir.
 * 2. OpenAI'ın gerçek faturası: Costs API (`GET /v1/organization/costs`), yalnız yönetici anahtarıyla
 *    (OPENAI_ADMIN_KEY) okunur ve openai_costs_daily'ye günlük yazılır. OpenAI kişi bazında kırılım vermez;
 *    kişi başı gerçek maliyet, dönemin gerçek toplamı kişilerin tahmini paylarına oranlanarak bulunur.
 */

const COSTS_URL = "https://api.openai.com/v1/organization/costs";
const STALE_MS = 6 * 60 * 60 * 1000;

type CostBucket = { start_time: number; results: { amount?: { value?: number | string; currency?: string }; line_item?: string | null }[] };

/** OpenAI Costs API'den son `days` günü çeker ve günlük tabloya yazar. */
async function syncOpenAiCosts(ctx: AdminContext, days: number) {
  const key = await readSecret("OPENAI_ADMIN_KEY");
  if (!key) throw new AdminHttpError(503, "OPENAI_ADMIN_KEY tanımlı değil. OpenAI → Settings → Admin keys'den bir yönetici anahtarı oluşturup .env.local veya `wrangler secret put OPENAI_ADMIN_KEY` ile ekleyin.");
  const start = Math.floor(Date.now() / 1000) - days * 86_400;
  const buckets: CostBucket[] = [];
  let page: string | undefined;
  for (let guard = 0; guard < 10; guard += 1) {
    const url = new URL(COSTS_URL);
    url.searchParams.set("start_time", String(start));
    url.searchParams.set("bucket_width", "1d");
    url.searchParams.set("limit", "180");
    url.searchParams.append("group_by", "line_item");
    if (page) url.searchParams.set("page", page);
    const response = await fetch(url, { headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, signal: AbortSignal.timeout(12_000) });
    const data = (await response.json().catch(() => ({}))) as { data?: CostBucket[]; has_more?: boolean; next_page?: string | null; error?: { message?: string } };
    if (!response.ok) throw new AdminHttpError(502, `OpenAI Costs API yanıt vermedi: ${data.error?.message ?? `HTTP ${response.status}`}`);
    buckets.push(...(data.data ?? []));
    if (!data.has_more || !data.next_page) break;
    page = data.next_page;
  }
  const now = nowIso();
  for (const bucket of buckets) {
    const day = new Date(bucket.start_time * 1000).toISOString().slice(0, 10);
    const items = bucket.results.map((result) => ({ item: result.line_item ?? "Diğer", usd: Number(result.amount?.value ?? 0) })).filter((row) => Number.isFinite(row.usd));
    const total = items.reduce((sum, row) => sum + row.usd, 0);
    await run(ctx, "INSERT INTO openai_costs_daily (day, amount_micros, line_items, fetched_at) VALUES (?, ?, ?, ?) ON CONFLICT(day) DO UPDATE SET amount_micros = excluded.amount_micros, line_items = excluded.line_items, fetched_at = excluded.fetched_at",
      day, Math.round(total * 1_000_000), JSON.stringify(items.map((row) => ({ item: row.item, micros: Math.round(row.usd * 1_000_000) }))), now);
  }
  return buckets.length;
}

async function maybeRefresh(ctx: AdminContext, days: number) {
  if (!(await readSecret("OPENAI_ADMIN_KEY"))) return { configured: false, error: null as string | null };
  const last = await first<{ fetched: string | null }>(ctx, "SELECT MAX(fetched_at) AS fetched FROM openai_costs_daily");
  if (last?.fetched && Date.now() - new Date(last.fetched).getTime() < STALE_MS) return { configured: true, error: null };
  try {
    await syncOpenAiCosts(ctx, Math.max(days, 30));
    return { configured: true, error: null };
  } catch (error) {
    return { configured: true, error: error instanceof Error ? error.message : "OpenAI maliyetleri alınamadı." };
  }
}


async function aiUsage(ctx: AdminContext, { query }: Input) {
  const days = [7, 30, 90].includes(Number(query.get("days"))) ? Number(query.get("days")) : 30;
  const since = daysAgo(days).slice(0, 10);
  const openai = await maybeRefresh(ctx, days);
  const [daily, totals, byFeature, byModel, topOrgs, topUsers, recent, actualDaily, lastFetch, model, limit, prices, quota, today] = await Promise.all([
    all<{ day: string; requests: number; cost: number; assistant: number; support: number; reply: number; errors: number }>(ctx, `SELECT day, COUNT(*) AS requests, SUM(cost_micros) AS cost,
      SUM(CASE WHEN feature = 'assistant' THEN cost_micros ELSE 0 END) AS assistant, SUM(CASE WHEN feature = 'support' THEN cost_micros ELSE 0 END) AS support,
      SUM(CASE WHEN feature = 'reply' THEN cost_micros ELSE 0 END) AS reply, SUM(CASE WHEN status != 'ok' THEN 1 ELSE 0 END) AS errors
      FROM ai_requests WHERE day >= ? GROUP BY day ORDER BY day`, since),
    first<{ requests: number; input_tokens: number; cached_tokens: number; output_tokens: number; reasoning_tokens: number; cost: number; errors: number; latency: number; flex: number; users: number; orgs: number }>(ctx,
      `SELECT COUNT(*) AS requests, SUM(input_tokens) AS input_tokens, SUM(cached_tokens) AS cached_tokens, SUM(output_tokens) AS output_tokens, SUM(reasoning_tokens) AS reasoning_tokens,
      SUM(cost_micros) AS cost, SUM(CASE WHEN status != 'ok' THEN 1 ELSE 0 END) AS errors, AVG(latency_ms) AS latency, SUM(CASE WHEN service_tier = 'flex' THEN 1 ELSE 0 END) AS flex,
      COUNT(DISTINCT user_id) AS users, COUNT(DISTINCT org_id) AS orgs FROM ai_requests WHERE day >= ?`, since),
    all<{ feature: string; requests: number; cost: number; tokens: number }>(ctx, "SELECT feature, COUNT(*) AS requests, SUM(cost_micros) AS cost, SUM(input_tokens + output_tokens) AS tokens FROM ai_requests WHERE day >= ? GROUP BY feature ORDER BY cost DESC", since),
    all<{ model: string; service_tier: string; requests: number; cost: number }>(ctx, "SELECT model, service_tier, COUNT(*) AS requests, SUM(cost_micros) AS cost FROM ai_requests WHERE day >= ? GROUP BY model, service_tier ORDER BY cost DESC", since),
    all<{ org_id: string; name: string; plan: string; mrr_cents: number; requests: number; cost: number; users: number }>(ctx, `SELECT r.org_id, o.name, o.plan, o.mrr_cents, COUNT(*) AS requests, SUM(r.cost_micros) AS cost, COUNT(DISTINCT r.user_id) AS users
      FROM ai_requests r JOIN organizations o ON o.id = r.org_id WHERE r.day >= ? GROUP BY r.org_id ORDER BY cost DESC LIMIT 25`, since),
    all<{ user_key: string; name: string | null; email: string; org_id: string | null; org_name: string | null; requests: number; assistant: number; support: number; reply: number; tokens: number; cost: number; last_at: string }>(ctx,
      `SELECT COALESCE(r.user_id, 'anon') AS user_key, u.name, MAX(r.user_email) AS email, r.org_id, o.name AS org_name, COUNT(*) AS requests,
      SUM(CASE WHEN r.feature = 'assistant' THEN 1 ELSE 0 END) AS assistant, SUM(CASE WHEN r.feature = 'support' THEN 1 ELSE 0 END) AS support, SUM(CASE WHEN r.feature = 'reply' THEN 1 ELSE 0 END) AS reply,
      SUM(r.input_tokens + r.output_tokens) AS tokens, SUM(r.cost_micros) AS cost, MAX(r.created_at) AS last_at
      FROM ai_requests r LEFT JOIN platform_users u ON u.id = r.user_id LEFT JOIN organizations o ON o.id = r.org_id
      WHERE r.day >= ? GROUP BY COALESCE(r.user_id, 'anon') ORDER BY cost DESC LIMIT 100`, since),
    all(ctx, `SELECT r.id, r.created_at, r.feature, r.model, r.service_tier, r.input_tokens, r.cached_tokens, r.output_tokens, r.cost_micros, r.latency_ms, r.status, r.error_code, r.user_email, o.name AS org_name
      FROM ai_requests r LEFT JOIN organizations o ON o.id = r.org_id ORDER BY r.created_at DESC LIMIT 40`),
    all<{ day: string; amount_micros: number; line_items: string }>(ctx, "SELECT day, amount_micros, line_items FROM openai_costs_daily WHERE day >= ? ORDER BY day", since),
    first<{ fetched: string | null }>(ctx, "SELECT MAX(fetched_at) AS fetched FROM openai_costs_daily"),
    first<{ value: string }>(ctx, "SELECT value FROM system_settings WHERE key = 'ai_model'"),
    first<{ value: string }>(ctx, "SELECT value FROM system_settings WHERE key = 'ai_daily_request_limit'"),
    all<{ key: string; value: string }>(ctx, "SELECT key, value FROM system_settings WHERE key LIKE 'ai_price_%'"),
    all(ctx, "SELECT id, name, plan, ai_used, ai_quota, ai_bonus FROM organizations WHERE status IN ('active','trial','past_due') AND ai_used >= (ai_quota + ai_bonus) * 0.8 ORDER BY CAST(ai_used AS REAL) / MAX(1, ai_quota + ai_bonus) DESC LIMIT 10"),
    first<{ count: number }>(ctx, "SELECT COUNT(*) AS count FROM ai_requests WHERE day = ?", nowIso().slice(0, 10)),
  ]);
  const estimated = totals?.cost ?? 0;
  const actual = actualDaily.reduce((sum, row) => sum + row.amount_micros, 0);
  // Gerçek/tahmini oranı: kişi başı gerçek payı bulmak için kullanılır (yalnız iki taraf da varsa).
  const ratio = actualDaily.length && estimated > 0 ? actual / estimated : null;
  const lineItems = new Map<string, number>();
  for (const row of actualDaily) {
    try { for (const item of JSON.parse(row.line_items) as { item: string; micros: number }[]) lineItems.set(item.item, (lineItems.get(item.item) ?? 0) + item.micros); } catch { /* bozuk kayıt */ }
  }
  return {
    days, model: model?.value ?? "gpt-6-luna", dailyLimit: Number(limit?.value ?? 0), todayRequests: today?.count ?? 0,
    prices: Object.fromEntries(prices.map((row) => [row.key, Number(row.value)])),
    totals, daily, ratio,
    byFeature: byFeature.map((row) => ({ ...row, label: aiFeatureLabel(row.feature) })),
    byModel, topOrgs, recent, nearQuota: quota,
    topUsers: topUsers.map((row) => ({ ...row, actual: ratio === null ? null : Math.round(row.cost * ratio) })),
    openai: { ...openai, actual, lastFetchedAt: lastFetch?.fetched ?? null, daily: actualDaily.map(({ day, amount_micros }) => ({ day, amount: amount_micros })), lineItems: Array.from(lineItems, ([item, micros]) => ({ item, micros })).sort((a, b) => b.micros - a.micros) },
  };
}

async function aiUser(ctx: AdminContext, { params, query }: Input) {
  const days = [7, 30, 90].includes(Number(query.get("days"))) ? Number(query.get("days")) : 30;
  const since = daysAgo(days).slice(0, 10);
  const anon = params.key === "anon";
  const condition = anon ? "r.user_id IS NULL" : "r.user_id = ?";
  const binds = anon ? [since] : [params.key, since];
  const [user, daily, features, recent] = await Promise.all([
    anon ? Promise.resolve(null) : first(ctx, "SELECT u.id, u.name, u.email, u.role, u.status, u.org_id, o.name AS org_name, o.plan FROM platform_users u LEFT JOIN organizations o ON o.id = u.org_id WHERE u.id = ?", params.key),
    all<{ day: string; requests: number; cost: number }>(ctx, `SELECT r.day, COUNT(*) AS requests, SUM(r.cost_micros) AS cost FROM ai_requests r WHERE ${condition} AND r.day >= ? GROUP BY r.day ORDER BY r.day`, ...binds),
    all(ctx, `SELECT r.feature, COUNT(*) AS requests, SUM(r.input_tokens) AS input_tokens, SUM(r.output_tokens) AS output_tokens, SUM(r.cost_micros) AS cost FROM ai_requests r WHERE ${condition} AND r.day >= ? GROUP BY r.feature`, ...binds),
    all(ctx, `SELECT r.id, r.created_at, r.feature, r.model, r.service_tier, r.input_tokens, r.output_tokens, r.cost_micros, r.latency_ms, r.status FROM ai_requests r WHERE ${condition} AND r.day >= ? ORDER BY r.created_at DESC LIMIT 50`, ...binds),
  ]);
  if (!anon && !user) throw new AdminHttpError(404, "Kullanıcı bulunamadı.");
  return { user, anon, days, daily, features: (features as { feature: string }[]).map((row) => ({ ...row, label: aiFeatureLabel(row.feature) })), recent };
}

async function refreshCosts(ctx: AdminContext, { body }: Input) {
  const days = Number(body.days ?? 90);
  if (![7, 30, 90].includes(days)) throw bad("Dönem geçersiz.");
  const count = await syncOpenAiCosts(ctx, days);
  await audit(ctx, "ai.costs.sync", "system", null, `OpenAI maliyetleri güncellendi (${count} gün)`);
  return { ok: true, message: `OpenAI'dan ${count} günlük maliyet alındı.` };
}

export const AI_ROUTES: Route[] = [
  { method: "GET", path: "ai-usage", permission: "ai.read", handler: aiUsage },
  { method: "GET", path: "ai-usage/users/:key", permission: "ai.read", handler: aiUser },
  { method: "POST", path: "ai-usage/refresh", permission: "ai.write", handler: refreshCosts },
];
