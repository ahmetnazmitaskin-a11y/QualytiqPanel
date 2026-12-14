import { insertReview, writeOrgSettings } from "@/lib/reviews/server";
import { kickQueue } from "@/lib/reviews/pipeline";
import { audit, type AdminContext } from "./auth";
import { all, bad, first, int, oneOf, run, str, type Input, type Route } from "./http";
import { newId, nowIso } from "./runtime";
import { clampInt } from "./query-limits";

/*
 * /admin → Yanıt denetimi. Dış bir yorum veri seti (review_dataset, ör. TRSAv1 — Trendyol kozmetik yorumları) partiler halinde
 * (varsayılan 20) test mağazasına gerçek yorum gibi gönderilir ve müşteri kuyruğundaki motor normal ayarlarla (Auto Reply açık,
 * kapsam "kritik olmayan bütün yorumlar", 15 dk geri alma) işler. Yönetici her yorumun yayın kararını ve yanıtını Doğru / Yanlış
 * olarak, hata türlerini işaretleyerek değerlendirir (review_audits); bu kayıtlar iyileştirme çalışmasının girdisidir.
 */

/** Veri seti → test mağazası. Her veri seti kendi sektörüne uygun mağazaya gider (sektör uyumsuzluğu kararı bozmasın). */
const SOURCES = {
  TRSAv1: { tag: "yanit-denetimi", name: "Nova Kozmetik", sector: "Kozmetik ve kişisel bakım", branch: "Trendyol Mağazası", shuffle: false },
  tum_veri: { tag: "yanit-denetimi-eticaret", name: "Kolay Market", sector: "E-ticaret (genel mağaza)", branch: "Online Mağaza", shuffle: true },
} as const;
type SourceKey = keyof typeof SOURCES;
const sourceOf = (value: unknown): SourceKey => (value === "tum_veri" ? "tum_veri" : "TRSAv1");
const STAR_OF: Record<string, number> = { Positive: 5, Neutral: 3, Negative: 2 };
const starsOf = (label: string) => (label.startsWith("stars:") ? Math.min(5, Math.max(1, Number(label.slice(6)) || 3)) : STAR_OF[label] ?? 3);
const tagMatch = "(',' || tags || ',') LIKE ?";

export const AUDIT_ISSUES = [
  "should_not_publish", "should_publish", "wrong_block", "missed_topic", "unnatural", "template", "grammar", "promise_or_fault", "invented", "too_long", "wrong_tone", "other",
] as const;

/** Test mağazası: yoksa oluşturulur (Pro, öğrenme dönemi tamamlanmış, Auto Reply açık · geniş kapsam). */
async function findOrg(ctx: AdminContext, source: SourceKey) {
  return first<{ id: string; name: string }>(ctx, `SELECT id, name FROM organizations WHERE ${tagMatch} AND status != 'deleted' ORDER BY created_at LIMIT 1`, `%,${SOURCES[source].tag},%`);
}

async function testOrg(ctx: AdminContext, source: SourceKey) {
  const existing = await findOrg(ctx, source);
  if (existing) return existing;
  const config = SOURCES[source];
  const now = nowIso();
  const id = newId("org");
  const name = config.name;
  await run(ctx, `INSERT INTO organizations (id, name, sector, country, city, owner_email, plan, billing_cycle, status, mrr_cents, extra_seats, branches, ai_quota, ai_used, ai_bonus, trial_ends_at, renews_at, notes, tags, account_manager_id, created_at, updated_at)
    VALUES (?, ?, ?, 'Türkiye', 'İstanbul', ?, 'pro', 'monthly', 'active', 0, 0, 1, 10000000, 0, 0, NULL, ?, 'Yanıt denetimi test mağazası: MRR ve faturalara dahil edilmez.', ?, ?, ?, ?)`,
    id, name, config.sector, `denetim+${source.toLowerCase()}@qualytiq.com`, new Date(Date.now() + 365 * 86_400_000).toISOString(), `demo,test,ogrenme-tamam,${config.tag}`, ctx.admin.id, now, now);
  await writeOrgSettings(ctx.d1, id, {
    ai: { mode: "auto" }, policy: { defaultLanguage: "tr", languages: ["tr"], maxAgeDays: 365 },
    tone: { style: "warm", address: "siz", formality: 55, signature: "{marka} ekibi", preferred: [], avoid: [] },
    autoReply: { enabled: true, consentAt: now, categories: ["thanks", "general_satisfaction"], minStars: 4, undoMinutes: 15, scope: "broad" },
  }, { plan: "pro", actor: ctx.admin.email });
  await audit(ctx, "reply_audit.org", "organization", id, "Yanıt denetimi test mağazası oluşturuldu");
  return { id, name };
}

type Row = {
  id: number; source_id: number; label: string; batch: number; review_id: number; rating: number; text: string; status: string; pipeline_status: string; pipeline_note: string | null; pipeline_log: string | null;
  decision_outcome: string | null; decision_reasons: string | null; decision_urgent: number | null; draft: string | null; reply: string | null; publish_at: string | null; quality_score: number | null;
  verdict: string | null; issues: string | null; note: string | null; audited_at: string | null;
};

/** Yanıt motorunun Türkçe gerekçeleri: hat günlüğündeki karar kaydından. */
function engineWhy(log: string | null): string[] {
  try { return ((JSON.parse(log ?? "[]") as { step?: string; reasons?: unknown }[]).findLast((entry) => entry.step === "decision")?.reasons as string[] | undefined) ?? []; } catch { return []; }
}

/** Bozuk bir JSON kaydı tüm listeyi 500'e düşürmesin. */
function list(value: string | null): string[] {
  try { const parsed = JSON.parse(value ?? "[]"); return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : []; } catch { return []; }
}

async function overview(ctx: AdminContext, { query }: Input) {
  const source = sourceOf(query.get("source"));
  const orgRow = await findOrg(ctx, source);
  const dataset = await first<{ total: number; sent: number; last: number | null }>(ctx, "SELECT COUNT(*) AS total, SUM(CASE WHEN batch IS NOT NULL THEN 1 ELSE 0 END) AS sent, MAX(batch) AS last FROM review_dataset WHERE source = ?", source);
  const filter = oneOf(query.get("filter") ?? "pending", ["pending", "all", "correct", "incorrect"] as const, "Filtre");
  const outcome = query.get("outcome") ?? "";
  const batch = Number(query.get("batch") ?? 0) || null;
  const page = clampInt(query.get("page"), 1, 1000, 1);
  const where = ["d.batch IS NOT NULL", "d.source = ?"];
  const args: unknown[] = [source];
  if (batch) { where.push("d.batch = ?"); args.push(batch); }
  if (filter === "pending") where.push("a.review_id IS NULL AND r.pipeline_status NOT IN ('queued','requeued','processing','analysis','generation','quality','humanize','publishing')");
  if (filter === "correct" || filter === "incorrect") { where.push("a.verdict = ?"); args.push(filter); }
  if (["AUTO", "DRAFT_ONLY", "BLOCKED", "NO_ACTION"].includes(outcome)) { where.push("r.decision_outcome = ?"); args.push(outcome); }
  const rows = orgRow ? await all<Row>(ctx, `SELECT d.id, d.source_id, d.label, d.batch, d.review_id, r.rating, r.text, r.status, r.pipeline_status, r.pipeline_note, r.pipeline_log, r.decision_outcome, r.decision_reasons, r.decision_urgent,
      r.draft, r.reply, r.publish_at, r.quality_score, a.verdict, a.issues, a.note, a.updated_at AS audited_at
    FROM review_dataset d JOIN reviews r ON r.id = d.review_id LEFT JOIN review_audits a ON a.review_id = d.review_id
    WHERE ${where.join(" AND ")} ORDER BY d.batch DESC, d.id ASC LIMIT 50 OFFSET ?`, ...args, (page - 1) * 50) : [];
  const stats = orgRow ? await first<Record<string, number>>(ctx, `SELECT COUNT(*) AS sent,
      SUM(CASE WHEN r.pipeline_status IN ('queued','requeued','processing','analysis','generation','quality','humanize','publishing') THEN 1 ELSE 0 END) AS queued,
      SUM(CASE WHEN r.decision_outcome = 'AUTO' THEN 1 ELSE 0 END) AS auto, SUM(CASE WHEN r.decision_outcome = 'DRAFT_ONLY' THEN 1 ELSE 0 END) AS draft,
      SUM(CASE WHEN r.decision_outcome IN ('BLOCKED','NO_ACTION') THEN 1 ELSE 0 END) AS blocked,
      SUM(CASE WHEN a.verdict = 'correct' THEN 1 ELSE 0 END) AS correct, SUM(CASE WHEN a.verdict = 'incorrect' THEN 1 ELSE 0 END) AS incorrect
    FROM review_dataset d JOIN reviews r ON r.id = d.review_id LEFT JOIN review_audits a ON a.review_id = d.review_id WHERE d.batch IS NOT NULL AND d.source = ?`, source) : null;
  // Panel açıkken kuyruk ilerlesin (müşteri paneli kapalı olabilir).
  if (orgRow && (stats?.queued ?? 0) > 0) kickQueue(orgRow.id);
  return {
    org: orgRow, dataset: { total: dataset?.total ?? 0, sent: dataset?.sent ?? 0, lastBatch: dataset?.last ?? 0 },
    stats: { sent: stats?.sent ?? 0, queued: stats?.queued ?? 0, auto: stats?.auto ?? 0, draft: stats?.draft ?? 0, blocked: stats?.blocked ?? 0, correct: stats?.correct ?? 0, incorrect: stats?.incorrect ?? 0 },
    items: rows.map((row) => ({
      reviewId: row.review_id, sourceId: row.source_id, label: row.label, batch: row.batch, rating: row.rating, text: row.text,
      pipelineStatus: row.pipeline_status, pipelineNote: row.pipeline_note, outcome: row.decision_outcome, reasons: list(row.decision_reasons), why: engineWhy(row.pipeline_log), urgent: Boolean(row.decision_urgent),
      reply: row.reply ?? row.draft ?? "", published: Boolean(row.reply), publishAt: row.publish_at, quality: row.quality_score,
      audit: row.verdict ? { verdict: row.verdict, issues: list(row.issues), note: row.note ?? "", at: row.audited_at } : null,
    })),
    page, filter, source,
  };
}

/** Sıradaki partiyi (varsayılan 100 yorum) veri setindeki sırayla test mağazasına gönderir ve kuyruğa alır. */
async function sendBatch(ctx: AdminContext, { body }: Input) {
  const size = int(body.size ?? 20, "Parti büyüklüğü", 1, 200);
  const source = sourceOf(body.source);
  const target = await testOrg(ctx, source);
  // Çift tıklama / tekrar istek koruması: son parti 10 sn içinde gönderildiyse yenisi reddedilir.
  const last = await first<{ at: string | null }>(ctx, "SELECT MAX(sent_at) AS at FROM review_dataset WHERE source = ?", source);
  if (last?.at && Date.now() - Date.parse(last.at) < 10_000) throw bad("Az önce bir parti gönderildi; birkaç saniye sonra tekrar deneyin.");
  // Karıştırılmış veri setinde sıra (id × asal) mod n ile dağıtılır: aynı ürünün yorumları arka arkaya gelmez, sıra yine tekrarlanabilir.
  const order = SOURCES[source].shuffle ? "(id * 7919) % 30911, id" : "id";
  const rows = await all<{ id: number; source_id: number; label: string; text: string }>(ctx, `SELECT id, source_id, label, text FROM review_dataset WHERE batch IS NULL AND source = ? ORDER BY ${order} LIMIT ?`, source, size);
  if (!rows.length) throw bad("Veri setinde gönderilecek yorum kalmadı.");
  const batch = ((await first<{ last: number | null }>(ctx, "SELECT MAX(batch) AS last FROM review_dataset WHERE source = ?", source))?.last ?? 0) + 1;
  for (const [index, row] of rows.entries()) {
    // Veri setindeki sırayla, aynı saniyede gelmesinler diye birer saniye arayla (kuyruk eskiden yeniye işler).
    const reviewAt = new Date(Date.now() - (rows.length - index) * 1000).toISOString();
    const reviewId = await insertReview(ctx.d1, target.id, { platform: "Trendyol", branch: SOURCES[source].branch, author: `Trendyol müşterisi #${row.source_id}`, rating: starsOf(row.label), text: row.text, reviewAt, isTest: true });
    await run(ctx, "UPDATE review_dataset SET batch = ?, review_id = ?, sent_at = ? WHERE id = ?", batch, reviewId, nowIso(), row.id);
    await ctx.d1.prepare("UPDATE reviews SET pipeline_status = 'queued', pipeline_note = NULL, pipeline_attempts = 0, pipeline_step_at = ?, queued_at = ?, ai_error = NULL WHERE id = ?").bind(nowIso(), nowIso(), reviewId).run();
  }
  kickQueue(target.id);
  await audit(ctx, "reply_audit.batch", "organization", target.id, `Yanıt denetimi: ${rows.length} yorum gönderildi (parti ${batch})`);
  return { ok: true, batch, count: rows.length, source };
}

async function evaluate(ctx: AdminContext, { body }: Input) {
  const reviewId = int(body.reviewId, "Yorum", 1, Number.MAX_SAFE_INTEGER);
  const verdict = oneOf(body.verdict, ["correct", "incorrect"] as const, "Değerlendirme");
  const issues = Array.isArray(body.issues) ? body.issues.filter((item): item is string => typeof item === "string" && (AUDIT_ISSUES as readonly string[]).includes(item)) : [];
  const note = str(body, "note", { max: 2000, label: "Not" }) ?? "";
  if (verdict === "incorrect" && !issues.length && note.length < 3) throw bad("Yanlış değerlendirmesinde en az bir hata türü seçin veya not yazın.");
  const review = await first<{ org_id: string; decision_outcome: string | null; decision_reasons: string | null; reply: string | null; draft: string | null }>(ctx,
    "SELECT r.org_id, r.decision_outcome, r.decision_reasons, r.reply, r.draft FROM reviews r JOIN review_dataset d ON d.review_id = r.id WHERE r.id = ?", reviewId);
  if (!review) throw bad("Yorum bulunamadı.");
  const now = nowIso();
  await run(ctx, `INSERT INTO review_audits (review_id, org_id, verdict, issues, note, outcome, reasons, reply, admin_email, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(review_id) DO UPDATE SET verdict = excluded.verdict, issues = excluded.issues, note = excluded.note, outcome = excluded.outcome, reasons = excluded.reasons, reply = excluded.reply, admin_email = excluded.admin_email, updated_at = excluded.updated_at`,
    reviewId, review.org_id, verdict, JSON.stringify(verdict === "correct" ? [] : issues), note, review.decision_outcome, review.decision_reasons ?? "[]", review.reply ?? review.draft ?? "", ctx.admin.email, now, now);
  return { ok: true };
}

export const REPLY_AUDIT_ROUTES: Route[] = [
  { method: "GET", path: "reply-audit", permission: "ai.read", handler: overview },
  { method: "POST", path: "reply-audit/batch", permission: "orgs.write", handler: sendBatch },
  { method: "POST", path: "reply-audit/evaluate", permission: "ai.write", handler: evaluate },
];
