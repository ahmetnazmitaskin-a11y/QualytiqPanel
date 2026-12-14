import { AdminHttpError, nowIso, randomToken, sha256Hex } from "@/lib/admin/server/runtime";
import { RATE_RULES, enforceRateLimit } from "@/lib/security/rate-limit";
import { PERMISSION, can, type Permission } from "@/lib/team-permissions";
import { requirePermission, resolveClient, roleContext, userBranchScope, type CustomerIdentity } from "@/lib/customer/server";
import {
  assertQuota, generateInsights, saveDraftText, generateReportSummary, latestInsights, listReviews, publishReply, readOrgSettings, rejectDraft, reviewDb, reviewStamp, setReviewStatus, writeOrgSettings,
} from "./server";
import type { WorkspaceSnapshot } from "./types";
import { ACTIVE_STATUSES, cancelScheduled, endCrisis, enqueueReview, kickQueue, recordDecisionEvent } from "./pipeline";
import type { ToolWorkspace } from "@/lib/bots/types";
import { ageLabel, computeWorkspace } from "./analytics";
import { acceptCompetitorTerms, addCompetitor, removeCompetitor, requireCompetitorConsent, searchCompetitors, suggestCompetitors } from "@/lib/competitor-server";
import { deliverReply, publishAction } from "@/lib/integrations/server";

/* Müşteri paneli yorum ve AI uçları (/api/customer/*). Her uç istemci anahtarından işletmeyi çözer; başka işletmenin kaydına erişemez. */

const PLAN_RANK: Record<string, number> = { trial: 0, starter: 1, growth: 2, pro: 3, enterprise: 4 };

async function context(clientId: unknown) {
  const d1 = await reviewDb();
  const identity = await resolveClient(d1, clientId);
  if (!identity) throw new AdminHttpError(401, "Oturum bulunamadı. Sayfayı yenileyin.");
  const org = await d1.prepare("SELECT plan, name FROM organizations WHERE id = ?").bind(identity.orgId).first<{ plan: string; name: string }>();
  return { d1, identity, plan: org?.plan ?? "trial", rank: PLAN_RANK[org?.plan ?? "trial"] ?? 0 };
}

const aiIdentity = (identity: CustomerIdentity) => ({ orgId: identity.orgId, userId: identity.userId, email: identity.email });
const reviewId = (value: string) => {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw new AdminHttpError(404, "Yorum bulunamadı.");
  return id;
};

/** Kullanıcının şube kapsamı (Ekip › Şube atamaları); null = tüm şubeler. */
const branchScope = userBranchScope;

export async function workspaceSnapshot(clientId: unknown): Promise<WorkspaceSnapshot> {
  const { d1, identity } = await context(clientId);
  const scope = await branchScope(d1, identity.userId);
  const [allReviews, connections, insights, settings, crises] = await Promise.all([
    listReviews(d1, identity.orgId),
    d1.prepare("SELECT provider, status, last_sync_at, error, sync_count FROM integration_connections WHERE org_id = ?").bind(identity.orgId).all<{ provider: string; status: string; last_sync_at: string | null; error: string | null; sync_count: number }>(),
    latestInsights(d1, identity.orgId),
    readOrgSettings(d1, identity.orgId),
    d1.prepare("SELECT branch, review_count, started_at FROM location_crisis WHERE org_id = ? AND ended_at IS NULL").bind(identity.orgId).all<{ branch: string; review_count: number; started_at: string }>(),
  ]);
  // Bekleyen iş varsa işleyici tetiklenir (çalışan varsa kilit nedeniyle hiçbir şey yapmaz); panel sorgusu kuyruğu canlı tutar.
  const now = Date.now();
  if (allReviews.some((review) => (ACTIVE_STATUSES as readonly string[]).includes(review.pipelineStatus) || (review.pipelineStatus === "scheduled" && review.publishAt && new Date(review.publishAt).getTime() <= now))) kickQueue(identity.orgId);
  const reviews = scope ? allReviews.filter((review) => scope.has(review.branch)) : allReviews;
  // Şube kapsamlı kullanıcı yalnız kendi şubelerinin krizlerini ve yalnız kapsamındaki şube için üretilmiş içgörüyü görür.
  const visibleInsights = scope && insights?.payload && !scope.has(insights.payload.branch) ? null : insights;
  const visibleCrises = scope ? crises.results.filter((row) => scope.has(row.branch)) : crises.results;
  return {
    reviews,
    connections: connections.results.map((row) => ({ provider: row.provider, status: row.status, lastSyncAt: row.last_sync_at, error: row.error, syncCount: row.sync_count })),
    insights: visibleInsights, settings, fetchedAt: nowIso(), crises: visibleCrises.map((row) => ({ branch: row.branch, reviewCount: row.review_count, startedAt: row.started_at })),
  };
}

export async function handleReviewRoute(method: string, path: string[], clientId: unknown, body: Record<string, unknown>) {
  const route = path.join("/");
  if (method === "GET" && route === "workspace") return workspaceSnapshot(clientId);
  if (method === "GET" && route === "workspace/stamp") {
    const { d1, identity } = await context(clientId);
    // Geri alma süresi dolan otomatik yanıt varsa yayın işleyicisi tetiklenir (zamanlanmış görev yoksa da panel açıkken yayın gecikmez).
    const due = await d1.prepare("SELECT id FROM reviews WHERE org_id = ? AND pipeline_status = 'scheduled' AND publish_at <= ? LIMIT 1").bind(identity.orgId, nowIso()).first<{ id: number }>();
    if (due) kickQueue(identity.orgId);
    return reviewStamp(d1, identity.orgId);
  }

  if (method !== "POST") return null;
  if (route === "claim") return claimAccessCode(clientId, body.code);
  const handled = path[0] === "competitors" || route === "settings" || route === "insights/generate" || route === "reports/summary" || route === "crisis/end" || (path[0] === "reviews" && path.length === 3);
  if (!handled) return null;

  const { d1, identity, rank, plan } = await context(clientId);
  const actor = identity.email || "Panel";
  // Rol izinleri sunucuda (lib/team-permissions.ts): her yazma ucu kendi iznini ister.
  const needed: Permission | null = route === "settings" ? PERMISSION.settings
    : route === "crisis/end" ? PERMISSION.publish
    : route === "insights/generate" ? PERMISSION.aiDraft
    : route === "reports/summary" ? PERMISSION.reports
    : route === "competitors/add" || route === "competitors/remove" || route === "competitors/search" ? PERMISSION.settings
    : path[0] === "reviews" ? ({ draft: PERMISSION.aiDraft, "draft-save": PERMISSION.reply, reject: PERMISSION.reply, status: PERMISSION.reply, "cancel-auto": PERMISSION.publish, publish: PERMISSION.publish, "publish-retry": PERMISSION.publish, "publish-done": PERMISSION.publish } as Record<string, Permission>)[path[2]] ?? PERMISSION.reply
    : null;
  if (needed) await requirePermission(d1, identity, needed);
  if (route === "settings") {
    // Ayarlar kararı yalnız sıkılaştırır; Auto Reply rızası ve paket koşulu sunucuda uygulanır.
    // "Kalite politikası" izni olmayan (ör. yalnız ayar izni verilmiş özel rol) yayın politikasını ve Auto Reply'ı değiştiremez.
    const { role, customRoles } = await roleContext(d1, identity);
    await writeOrgSettings(d1, identity.orgId, body.settings, { plan, actor, keepPolicy: !can(role, PERMISSION.aiPolicy, customRoles) });
    return { ok: true };
  }
  if (route === "crisis/end") {
    const branch = typeof body.branch === "string" ? body.branch.slice(0, 80) : "";
    if (!branch) throw new AdminHttpError(400, "Şube belirtilmedi.");
    const scope = await branchScope(d1, identity.userId);
    if (scope && !scope.has(branch)) throw new AdminHttpError(403, "Bu şube yetki kapsamınızda değil.");
    await endCrisis(d1, identity.orgId, branch, actor);
    return { ok: true };
  }
  if (path[0] === "reviews" && path.length === 3) {
    const id = reviewId(path[1]);
    // Şube kapsamı yazma işlemlerinde de uygulanır: kapsam dışındaki (ya da başka işletmenin) yorumu kimliğiyle değiştirilemez.
    const target = await d1.prepare("SELECT branch FROM reviews WHERE id = ? AND org_id = ?").bind(id, identity.orgId).first<{ branch: string }>();
    if (!target) throw new AdminHttpError(404, "Yorum bulunamadı.");
    const scope = await branchScope(d1, identity.userId);
    if (scope && !scope.has(target.branch)) throw new AdminHttpError(403, "Bu yorumun şubesi yetki kapsamınızda değil.");
    // Kullanıcının taslak isteği yorumu kuyruğa alır (riskli/öneri modu kapısını aşar); sonuç panelde anlık görünür.
    // Elle taslak isteği ücretli AI çağrısı başlatır: hak önceden denetlenir, işletme başına saatlik sınır uygulanır.
    const checkDraftRequest = async () => {
      await assertQuota(d1, identity.orgId);
      await enforceRateLimit(d1, `draft-request:org:${identity.orgId}`, RATE_RULES.draftRequest);
    };
    if (path[2] === "draft") { await checkDraftRequest(); await enqueueReview(d1, identity.orgId, id, { userRequest: true }); return { ok: true, queued: true }; }
    if (path[2] === "draft-save") return saveDraftText(d1, identity.orgId, id, body.text, identity.email || "Panel");
    // Reddet (Envanter §9.1): taslak geçmişe "reddedildi" olarak geçer; istenirse geri bildirimle yeniden kuyruğa alınır.
    if (path[2] === "reject") {
      // "Reddet (yanıtsız bırak)": karar kaydına rejected düşer; yeniden üretilmeyecekse yorum yanıtsız arşive alınır.
      // Yeniden üretme isteniyorsa hak ve sınır, taslak reddedilmeden önce denetlenir.
      if (body.regenerate === true) await checkDraftRequest();
      const result = await rejectDraft(d1, identity.orgId, id, { feedback: body.feedback, by: actor });
      await recordDecisionEvent(d1, identity.orgId, id, "rejected", actor);
      if (body.regenerate === true) await enqueueReview(d1, identity.orgId, id, { userRequest: true });
      else if (body.leaveUnanswered === true) await setReviewStatus(d1, identity.orgId, id, { status: "archived", reason: "Yanıtsız bırakıldı (taslak reddedildi)" });
      return { ...result, queued: body.regenerate === true };
    }
    if (path[2] === "cancel-auto") return cancelScheduled(d1, identity.orgId, id, actor);
    if (path[2] === "publish") {
      const result = await publishReply(d1, identity.orgId, id, { text: body.text, source: body.source, by: actor });
      await recordDecisionEvent(d1, identity.orgId, id, result.source === "ai" ? "approved" : result.source === "ai_edited" ? "edited" : "manual_reply", actor);
      // Yanıt platforma gönderilir: sent (platformda), moderation (platform onayında), manual (elle yayınlanacak) veya failed (neden kayıtlı).
      const delivery = await deliverReply(d1, identity.orgId, id);
      return { ...result, publishState: delivery.state, publishError: "error" in delivery ? delivery.error : null };
    }
    if (path[2] === "publish-retry") return publishAction(identity, id, "retry");
    if (path[2] === "publish-done") return publishAction(identity, id, "manual-done");
    if (path[2] === "status") return setReviewStatus(d1, identity.orgId, id, { status: body.status, reason: body.reason });
  }
  // Rakip İtibar Analizi (Pro+): Google Places araması, rakip ekleme/kaldırma (lib/competitor-server.ts).
  if (path[0] === "competitors") {
    if (rank < PLAN_RANK.growth) throw new AdminHttpError(402, "Rakip analizi Growth ve üzeri paketlerde.");
    // Rakip analizi paketle açılır (Pro+); ayrı bir yayılım bayrağı beklenmez.
    if (route === "competitors/consent") return acceptCompetitorTerms(d1, identity.orgId, identity.email, body.version);
    if (route === "competitors/search" || route === "competitors/suggest" || route === "competitors/add") await requireCompetitorConsent(d1, identity.orgId, identity.email);
    if (route === "competitors/search") {
      // Şehir kısıtı, 24 saat önbellek ve günlük sınır sunucu işlevinde (lib/competitor-server.ts).
      return searchCompetitors(d1, identity.orgId, plan, body.query, body.city, body.requestIsLocal === true);
    }
    if (route === "competitors/suggest") {
      // Öneri 7 gün önbellekte; yenilendiğinde arama hakkını paylaşır (lib/competitor-server.ts).
      return suggestCompetitors(d1, identity.orgId, plan, body.requestIsLocal === true);
    }
    if (route === "competitors/add") {
      await enforceRateLimit(d1, `competitor-add:org:${identity.orgId}`, RATE_RULES.competitorAdd);
      return addCompetitor(d1, identity.orgId, plan, aiIdentity(identity), body.placeId);
    }
    if (route === "competitors/remove") return removeCompetitor(d1, identity.orgId, body.placeId);
    return null;
  }
  if (route === "insights/generate") {
    if (rank < PLAN_RANK.starter) throw new AdminHttpError(402, "AI İçgörüler Starter ve üzeri paketlerde.");
    const period = ["7", "30", "365"].includes(String(body.period)) ? String(body.period) : "30";
    if (period === "365" && rank < PLAN_RANK.pro) throw new AdminHttpError(402, "Yıllık içgörü Pro ve üzeri paketlerde.");
    const branch = typeof body.branch === "string" && body.branch ? body.branch.slice(0, 80) : "all";
    const scope = await branchScope(d1, identity.userId);
    if (scope && !scope.has(branch)) throw new AdminHttpError(403, "İçgörüyü yalnız erişiminiz olan bir şube için üretebilirsiniz; şube seçin.");
    await enforceRateLimit(d1, `ai-insights:org:${identity.orgId}`, RATE_RULES.aiInsights);
    return generateInsights(d1, aiIdentity(identity), identity.orgId, { period, branch, includeSeo: rank >= PLAN_RANK.pro });
  }
  if (route === "reports/summary") {
    if (rank < PLAN_RANK.starter) throw new AdminHttpError(402, "PDF raporlar Starter ve üzeri paketlerde.");
    await enforceRateLimit(d1, `ai-report:org:${identity.orgId}`, RATE_RULES.aiReport);
    const scope = await branchScope(d1, identity.userId);
    return generateReportSummary(d1, aiIdentity(identity), identity.orgId, {
      title: String(body.title ?? "Rapor"), period: String(body.period ?? ""),
      kpis: body.kpis && typeof body.kpis === "object" ? body.kpis as Record<string, unknown> : {}, sections: Array.isArray(body.sections) ? body.sections.map(String) : [],
    }, scope);
  }
  return null;
}

/** Admin'in ürettiği tek kullanımlık kodla bu tarayıcıyı (istemci anahtarını) kodun işletmesine bağlar. */
async function claimAccessCode(clientId: unknown, code: unknown) {
  if (typeof clientId !== "string" || !/^[a-f0-9]{32,64}$/.test(clientId)) throw new AdminHttpError(400, "İstemci anahtarı geçersiz.");
  if (typeof code !== "string" || !/^[A-Za-z0-9_-]{16,80}$/.test(code)) throw new AdminHttpError(400, "Giriş bağlantısı geçersiz.");
  const d1 = await reviewDb();
  // E-posta doğrulama kodları giriş bağlantısı değildir (lib/customer/verification.ts).
  const row = await d1.prepare("SELECT * FROM access_codes WHERE code_hash = ? AND COALESCE(created_by, '') != 'email-verify'").bind(await sha256Hex(code)).first<{ code_hash: string; org_id: string; user_id: string; expires_at: string; used_at: string | null; created_by: string }>();
  // Askıdaki ya da silinmiş işletmenin bekleyen davet bağlantısı da oturum açmaz (askıya alma yalnız etkin kullanıcıları kapatır).
  const target = row ? await d1.prepare("SELECT u.status, o.status AS org_status FROM platform_users u JOIN organizations o ON o.id = u.org_id WHERE u.id = ?").bind(row.user_id).first<{ status: string; org_status: string }>() : null;
  if (!row || row.used_at || new Date(row.expires_at).getTime() < Date.now() || !target || target.status === "deleted" || target.status === "suspended" || target.org_status === "suspended" || target.org_status === "deleted") throw new AdminHttpError(410, "Bu giriş bağlantısının süresi dolmuş veya kullanılmış. Yöneticiden yeni bağlantı isteyin.");
  const hash = await sha256Hex(clientId);
  const now = nowIso();
  // Kod atomik olarak sahiplenilir: aynı bağlantı eşzamanlı iki kez açılırsa yalnız biri oturum alır.
  const claimed = await d1.prepare("UPDATE access_codes SET used_at = ? WHERE code_hash = ? AND used_at IS NULL").bind(now, row.code_hash).run() as { meta?: { changes?: number } };
  if (claimed?.meta?.changes === 0) throw new AdminHttpError(410, "Bu giriş bağlantısının süresi dolmuş veya kullanılmış. Yöneticiden yeni bağlantı isteyin.");
  const user = await d1.prepare("SELECT name, email, two_factor, totp_secret FROM platform_users WHERE id = ?").bind(row.user_id).first<{ name: string; email: string; two_factor: number; totp_secret: string | null }>();
  const profileUpdates = [
    // Ekip davetini kabul eden kullanıcı aktifleşir (Envanter §6.8).
    d1.prepare("UPDATE platform_users SET status = CASE WHEN status = 'invited' THEN 'active' ELSE status END, last_active_at = ? WHERE id = ?").bind(now, row.user_id),
    // Şifre sıfırlama bağlantısı kayıtlı adrese gittiği için adres kanıtlanmış sayılır.
    d1.prepare("UPDATE platform_users SET email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ? AND ? = 'password-reset'").bind(now, row.user_id, row.created_by),
  ];
  // İki adımlı doğrulama açıksa bağlantı (ör. şifre sıfırlama) oturumu tek başına açmaz: e-postası ele geçirilen hesapta da kod istenir.
  if (user?.two_factor && user.totp_secret) {
    const challenge = randomToken(24);
    await d1.batch([
      ...profileUpdates,
      d1.prepare("INSERT INTO login_challenges (token_hash, user_id, org_id, attempts, expires_at, created_at, auth_method) VALUES (?, ?, ?, 0, ?, ?, 'access')")
        .bind(await sha256Hex(challenge), row.user_id, row.org_id, new Date(Date.now() + 5 * 60_000).toISOString(), now),
    ]);
    return { twoFactor: true as const, challenge };
  }
  await d1.batch([
    d1.prepare("DELETE FROM customer_clients WHERE client_hash = ?").bind(hash),
    d1.prepare("INSERT INTO customer_clients (client_hash, org_id, user_id, created_at, last_seen_at, auth_method) VALUES (?, ?, ?, ?, ?, 'access')").bind(hash, row.org_id, row.user_id, now, now),
    ...profileUpdates,
  ]);
  const org = await d1.prepare("SELECT name FROM organizations WHERE id = ?").bind(row.org_id).first<{ name: string }>();
  return { ok: true, orgName: org?.name ?? "", user: user ? { name: user.name, email: user.email } : null };
}

/** Qualytiq AI araçları için istek başına işletme verisi (yalnız sunucuda; başka işletmenin verisi karışmaz). */
export async function toolWorkspaceFor(clientId: unknown): Promise<ToolWorkspace | undefined> {
  try {
    const d1 = await reviewDb();
    const identity = await resolveClient(d1, clientId);
    if (!identity) return undefined;
    const [allReviews, connections, allInsights, org, scope] = await Promise.all([
      listReviews(d1, identity.orgId),
      d1.prepare("SELECT provider, status, last_sync_at, error, sync_count FROM integration_connections WHERE org_id = ?").bind(identity.orgId).all<{ provider: string; status: string; last_sync_at: string | null; error: string | null; sync_count: number }>(),
      latestInsights(d1, identity.orgId),
      d1.prepare("SELECT ai_quota, ai_bonus, ai_used FROM organizations WHERE id = ?").bind(identity.orgId).first<{ ai_quota: number; ai_bonus: number; ai_used: number }>(),
      branchScope(d1, identity.userId),
    ]);
    // AI sohbeti panelle aynı şube kapsamını görür: kapsam dışı şubenin yorumu, riski veya içgörüsü araçlara verilmez.
    const reviews = scope ? allReviews.filter((review) => scope.has(review.branch)) : allReviews;
    const insights = scope && allInsights?.payload && !scope.has(allInsights.payload.branch) ? null : allInsights;
    const computed = computeWorkspace(reviews, connections.results.map((row) => ({ provider: row.provider, status: row.status, lastSyncAt: row.last_sync_at, error: row.error, syncCount: row.sync_count })));
    return {
      reviews: reviews.map((review) => ({ id: review.id, name: review.author, branch: review.branch, platform: review.platform, rating: review.rating, age: ageLabel(review.reviewAt), status: review.status, priority: review.priority ?? "Normal", sentiment: review.sentiment ?? "Nötr", text: review.text, reviewAt: review.reviewAt, topic: review.topic })),
      platformStats: computed.platformStats, branchStats: computed.branchStats,
      insights: insights?.payload?.insights ?? [], suggestions: insights?.payload?.suggestions ?? [],
      risks: computed.risks.map(({ severity, category, excerpt, branch, reviewId, status }) => ({ severity, category, excerpt, branch, reviewId, status })),
      usage: org ? [{ label: "AI yanıt hakkı", used: org.ai_used, limit: org.ai_quota + org.ai_bonus }] : [],
    };
  } catch {
    return undefined;
  }
}
