import { PLAN_KEYS, PLAN_LABELS } from "@/lib/admin/permissions";
import { generateInsights, generateSampleReviews, insertReview, writeOrgSettings, PLATFORMS } from "@/lib/reviews/server";
import { enqueueReview, kickQueue, reviewEdited } from "@/lib/reviews/pipeline";
import { audit, type AdminContext } from "./auth";
import { all, bad, first, int, oneOf, run, str, type Input, type Route } from "./http";
import { newId, nowIso, randomToken, sha256Hex } from "./runtime";

/*
 * /admin → Demo: sistemi uçtan uca denemek için test işlemleri.
 * - Test yorumu: Google İşletme Profili'nden gelmiş gibi kaydedilir ve işletmenin yorum kuyruğuna girer. Admin yanıt üretmez;
 *   analiz, taslak, kontrol, doğallaştırma ve yayın müşterinin kuyruğunda (lib/reviews/pipeline.ts) sırayla, canlı yapılır.
 * - AI ile yorum üretimi: gerçekçi örnek yorumları model üretir (effort none; içerik elle yazılmaz).
 * - Demo hesabı: Pro paketli bir işletme; yorumları, analizleri, taslakları ve içgörüleri API üretir.
 * - Giriş bağlantısı: tek kullanımlık, 24 saat geçerli; bağlantıyı açan tarayıcı o işletmenin panelini görür.
 * AI maliyeti hedef işletmeye yazılır (kullanıcı: yönetici e-postası).
 */

type OrgLite = { id: string; name: string; sector: string; city: string; plan: string; status: string; tags: string };

async function org(ctx: AdminContext, id: unknown) {
  const row = await first<OrgLite>(ctx, "SELECT id, name, sector, city, plan, status, tags FROM organizations WHERE id = ?", String(id ?? ""));
  if (!row) throw bad("İşletme bulunamadı.");
  return row;
}

const identity = (ctx: AdminContext, orgId: string) => ({ orgId, userId: `adm:${ctx.admin.id}`, email: `${ctx.admin.email} (yönetici testi)` });

async function overview(ctx: AdminContext) {
  const [orgs, counts] = await Promise.all([
    all<OrgLite & { reviews: number; tests: number }>(ctx, `SELECT o.id, o.name, o.sector, o.city, o.plan, o.status, o.tags,
      (SELECT COUNT(*) FROM reviews r WHERE r.org_id = o.id) AS reviews, (SELECT COUNT(*) FROM reviews r WHERE r.org_id = o.id AND r.is_test = 1) AS tests
      FROM organizations o WHERE o.status != 'deleted' ORDER BY (o.tags LIKE '%demo%') DESC, o.updated_at DESC LIMIT 200`),
    first<{ reviews: number; pending: number; failed: number }>(ctx, "SELECT COUNT(*) AS reviews, SUM(CASE WHEN analyzed_at IS NULL THEN 1 ELSE 0 END) AS pending, SUM(CASE WHEN ai_error IS NOT NULL THEN 1 ELSE 0 END) AS failed FROM reviews"),
  ]);
  const branches = await all<{ org_id: string; branch: string }>(ctx, "SELECT DISTINCT org_id, branch FROM reviews");
  return {
    orgs: orgs.map((row) => ({ ...row, branches: branches.filter((item) => item.org_id === row.id).map((item) => item.branch) })),
    totals: { reviews: counts?.reviews ?? 0, unanalyzed: counts?.pending ?? 0, failed: counts?.failed ?? 0 },
    platforms: PLATFORMS,
  };
}

async function sendReview(ctx: AdminContext, { body }: Input) {
  const target = await org(ctx, body.orgId);
  const id = await insertReview(ctx.d1, target.id, {
    platform: oneOf(body.platform ?? "Google", PLATFORMS, "Platform"), branch: str(body, "branch", { max: 80 }) ?? "Merkez",
    author: str(body, "author", { required: true, max: 80, label: "Yazar" }), rating: int(body.rating, "Puan", 1, 5), text: str(body, "text", { max: 4000, label: "Yorum" }) ?? "",
    reviewAt: typeof body.reviewAt === "string" ? body.reviewAt : undefined, isTest: true,
  });
  await enqueueReview(ctx.d1, target.id, id);
  await audit(ctx, "demo.review", "organization", target.id, `${target.name}: test yorumu gönderildi (#${id}, ${body.rating}★)`);
  return { ok: true, id, queued: true };
}

async function generateReviews(ctx: AdminContext, { body }: Input) {
  const target = await org(ctx, body.orgId);
  const count = int(body.count ?? 5, "Yorum sayısı", 1, 12);
  const branches = Array.isArray(body.branches) && body.branches.length ? body.branches.slice(0, 8).map((item) => String(item).slice(0, 60)).filter(Boolean) : ["Merkez"];
  const samples = await generateSampleReviews(identity(ctx, target.id), {
    business: target.name, sector: target.sector, city: target.city, branches, count, maxDaysAgo: int(body.maxDaysAgo ?? 60, "Gün aralığı", 0, 170), tone: str(body, "tone", { max: 120 }),
  });
  const ids: number[] = [];
  for (const sample of samples) ids.push(await insertReview(ctx.d1, target.id, { platform: "Google", branch: sample.branch, author: sample.author, rating: sample.rating, text: sample.text, reviewAt: sample.reviewAt, isTest: body.test !== false, imported: body.imported === true }));
  for (const id of ids) await ctx.d1.prepare("UPDATE reviews SET pipeline_status = 'queued', queued_at = ?, pipeline_step_at = ? WHERE id = ?").bind(nowIso(), nowIso(), id).run();
  kickQueue(target.id);
  await audit(ctx, "demo.generate", "organization", target.id, `${target.name}: AI ile ${ids.length} örnek yorum üretildi ve kuyruğa alındı`);
  return { ok: true, ids, queued: ids.length };
}

async function createDemoAccount(ctx: AdminContext, { body }: Input) {
  const name = str(body, "name", { required: true, max: 120, label: "İşletme adı" })!;
  const plan = oneOf(body.plan ?? "pro", PLAN_KEYS, "Paket");
  const planRow = await first<{ ai_quota: number; monthly_cents: number }>(ctx, "SELECT ai_quota, monthly_cents FROM plans WHERE key = ?", plan);
  const ownerEmail = (str(body, "ownerEmail", { max: 160 }) ?? `demo+${randomToken(4)}@qualytiq.com`).toLocaleLowerCase("en-US");
  const now = nowIso();
  const orgId = newId("org");
  const userId = newId("usr");
  await ctx.d1.batch([
    ctx.d1.prepare(`INSERT INTO organizations (id, name, sector, country, city, owner_email, plan, billing_cycle, status, mrr_cents, extra_seats, branches, ai_quota, ai_used, ai_bonus, trial_ends_at, renews_at, notes, tags, account_manager_id, created_at, updated_at)
      VALUES (?, ?, ?, 'Türkiye', ?, ?, ?, 'monthly', 'active', 0, 0, ?, ?, 0, 0, NULL, ?, 'Demo hesabı: MRR ve faturalara dahil edilmez.', 'demo', ?, ?, ?)`)
      .bind(orgId, name, str(body, "sector", { max: 60 }) ?? "Restoran ve kafe", str(body, "city", { max: 60 }) ?? "İstanbul", ownerEmail, plan,
        Array.isArray(body.branches) ? body.branches.length : 1, planRow?.ai_quota ?? 2000, new Date(Date.now() + 30 * 86_400_000).toISOString(), ctx.admin.id, now, now),
    ctx.d1.prepare("INSERT INTO platform_users (id, org_id, name, email, role, status, two_factor, sessions, last_active_at, created_at) VALUES (?, ?, ?, ?, 'Owner', 'active', 0, 0, NULL, ?)")
      .bind(userId, orgId, str(body, "ownerName", { max: 80 }) ?? "Demo Kullanıcı", ownerEmail, now),
  ]);
  await writeOrgSettings(ctx.d1, orgId, {
    ai: { mode: "auto" }, policy: { approval: "always", autoMinConfidence: 85, autoMinRating: 4, replyInReviewLanguage: true, defaultLanguage: "tr" },
    tone: { style: "warm", address: "siz", formality: 55, signature: "{marka} {şube} ekibi", preferred: [], avoid: [] },
    business: { supportEmail: ownerEmail },
  });
  await audit(ctx, "demo.account", "organization", orgId, `Demo hesabı oluşturuldu: ${name} (${PLAN_LABELS[plan]})`);
  return { ok: true, orgId, userId };
}

async function accessLink(ctx: AdminContext, { body }: Input) {
  const target = await org(ctx, body.orgId);
  // Belirli kullanıcı (ör. şifre sıfırlama talebi) için e-postayla; verilmezse işletmenin Owner'ı.
  const email = typeof body.email === "string" ? body.email.trim().toLocaleLowerCase("en-US") : "";
  const owner = email
    ? await first<{ id: string; email: string }>(ctx, "SELECT id, email FROM platform_users WHERE org_id = ? AND email = ? AND status NOT IN ('deleted', 'suspended') LIMIT 1", target.id, email)
    : await first<{ id: string; email: string }>(ctx, "SELECT id, email FROM platform_users WHERE org_id = ? AND role = 'Owner' ORDER BY created_at LIMIT 1", target.id);
  if (!owner) throw bad(email ? "Bu e-postayla işletmede etkin kullanıcı yok." : "İşletmenin Owner kullanıcısı yok.");
  const code = randomToken(24);
  await run(ctx, "INSERT INTO access_codes (code_hash, org_id, user_id, created_by, expires_at, used_at, created_at) VALUES (?, ?, ?, ?, ?, NULL, ?)",
    await sha256Hex(code), target.id, owner.id, ctx.admin.email, new Date(Date.now() + 24 * 3_600_000).toISOString(), nowIso());
  await audit(ctx, "demo.access", "organization", target.id, `${target.name} için tek kullanımlık giriş bağlantısı üretildi (${owner.email})`);
  return { ok: true, path: `/access/${code}`, expiresInHours: 24 };
}

async function insights(ctx: AdminContext, { body }: Input) {
  const target = await org(ctx, body.orgId);
  const result = await generateInsights(ctx.d1, identity(ctx, target.id), target.id, { period: "30", branch: "all", includeSeo: ["pro", "enterprise"].includes(target.plan) });
  await audit(ctx, "demo.insights", "organization", target.id, `${target.name}: AI içgörüleri üretildi`);
  return { ok: true, id: result.id, model: result.model };
}

/** Yorumu platformda düzenlenmiş gibi değiştirir (test): her düzenleme yeni iştir; yayın bekliyorsa iptal edilip yeniden işlenir. */
async function editReview(ctx: AdminContext, { body }: Input) {
  const target = await org(ctx, body.orgId);
  const id = int(body.reviewId, "Yorum", 1, Number.MAX_SAFE_INTEGER);
  const existing = await first<{ id: number }>(ctx, "SELECT id FROM reviews WHERE id = ? AND org_id = ?", id, target.id);
  if (!existing) throw bad("Yorum bulunamadı.");
  await reviewEdited(ctx.d1, target.id, id, { text: str(body, "text", { max: 4000 }) ?? "", rating: int(body.rating, "Puan", 1, 5) });
  await audit(ctx, "demo.edit_review", "organization", target.id, `${target.name}: #${id} yorumu düzenlendi (test)`);
  return { ok: true };
}

async function reprocess(ctx: AdminContext, { body }: Input) {
  const target = await org(ctx, body.orgId);
  const ids = (await all<{ id: number }>(ctx, "SELECT id FROM reviews WHERE org_id = ? AND (pipeline_status IN ('failed', 'idle') OR ai_error IS NOT NULL) AND status NOT IN ('answered', 'archived') ORDER BY review_at LIMIT 100", target.id)).map((row) => row.id);
  for (const id of ids) await run(ctx, "UPDATE reviews SET pipeline_status = 'queued', queued_at = ?, pipeline_step_at = ?, ai_error = NULL WHERE id = ?", nowIso(), nowIso(), id);
  if (ids.length) kickQueue(target.id);
  return { ok: true, queued: ids.length };
}

async function clearTests(ctx: AdminContext, { body }: Input) {
  const target = await org(ctx, body.orgId);
  const scope = body.scope === "all" ? "all" : "test";
  const count = await first<{ count: number }>(ctx, `SELECT COUNT(*) AS count FROM reviews WHERE org_id = ? ${scope === "test" ? "AND is_test = 1" : ""}`, target.id);
  await run(ctx, `DELETE FROM reviews WHERE org_id = ? ${scope === "test" ? "AND is_test = 1" : ""}`, target.id);
  if (scope === "all") await run(ctx, "DELETE FROM ai_insights WHERE org_id = ?", target.id);
  await audit(ctx, "demo.clear", "organization", target.id, `${target.name}: ${count?.count ?? 0} ${scope === "test" ? "test " : ""}yorum silindi`);
  return { ok: true, deleted: count?.count ?? 0 };
}

async function resetQuota(ctx: AdminContext, { body }: Input) {
  const target = await org(ctx, body.orgId);
  await run(ctx, "UPDATE organizations SET ai_used = 0, updated_at = ? WHERE id = ?", nowIso(), target.id);
  await audit(ctx, "demo.quota", "organization", target.id, `${target.name}: AI yanıt sayacı sıfırlandı`);
  return { ok: true };
}

export const DEMO_ROUTES: Route[] = [
  { method: "GET", path: "demo", permission: "orgs.read", handler: overview },
  { method: "POST", path: "demo/reviews", permission: "orgs.write", handler: sendReview },
  { method: "POST", path: "demo/generate", permission: "orgs.write", handler: generateReviews },
  { method: "POST", path: "demo/account", permission: "orgs.write", handler: createDemoAccount },
  { method: "POST", path: "demo/access", permission: "orgs.write", handler: accessLink },
  { method: "POST", path: "demo/insights", permission: "orgs.write", handler: insights },
  { method: "POST", path: "demo/reprocess", permission: "orgs.write", handler: reprocess },
  { method: "POST", path: "demo/reviews/edit", permission: "orgs.write", handler: editReview },
  { method: "POST", path: "demo/clear", permission: "orgs.write", handler: clearTests },
  { method: "POST", path: "demo/quota", permission: "orgs.write", handler: resetQuota },
];
