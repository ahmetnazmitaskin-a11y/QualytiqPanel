import { AdminHttpError, newId, nowIso, signPayload, type D1Like } from "@/lib/admin/server/runtime";
import { AiError, dailyLimitReached, numberSetting, type AiEffort, type AiFeature, type AiIdentity, type AiTrace } from "@/lib/ai/server";
import { requestOrigin, runInBackground } from "@/lib/runtime-context";
import { ENGINE_NODE_LABELS, ENGINE_VERSION, businessProfile, isProviderAccountError, respondToReview, type EngineMemory } from "./engine";
import {
  DEFAULT_THRESHOLDS, INTENTS, PIPELINE_VERSION, POLICY_VERSION, PROMPT_VERSION, REASON_INFO, THRESHOLD_KEYS, preCheck, reviewFingerprint, scheduledStillValid, sectorOf,
  type BusinessInput, type Decision, type Intent, type ReviewInput, type Thresholds,
} from "./policy";
import { consumeQuota, readOrgSettings, reviewDb, withHistory, type OrgAiSettings } from "./server";
import { notifyReview } from "@/lib/notifications/server";

/** Platforma yayın (lib/integrations/server.ts) döngüsel içe aktarım olmasın diye istek anında yüklenir. */
const deliver = async (d1: D1Like, orgId: string, reviewId: number) => (await import("@/lib/integrations/server")).deliverReply(d1, orgId, reviewId);

/*
 * Yorum AI hattı (Özellik Envanteri §8.2). Her işletmenin yorumları kendi kuyruğunda, eskiden yeniye sırayla işlenir:
 *   1. Ön kontrol (model yok): teknik engeller (zaten yanıtlanmış, bağlantı, abonelik, kota, yaş) → NO_ACTION; kriz modu → BLOCKED.
 *   2. Yanıt motoru (lib/reviews/engine, qualytiq-yanit-motoru paketi): analiz, yasal denetim, yazım, kod kilitleri, denetçiler ve karar.
 *      Sonuç: AUTO · DRAFT_ONLY · HOLD_AND_ALERT (onaya + acil bildirim) · REMOVAL_REQUEST (yanıt yok, kaldırma önerisi) · BLOCKED.
 *      İşletme başına motor belleği org_settings.reply_memory'de tutulur (yeni yanıt öncekilere benzemesin).
 *   3. Yayın: AUTO geri alma süresi (varsayılan 15 dk) sonunda, yorum yeniden doğrulanarak ve son çıktı filtresinden geçerek yayımlanır.
 * Her karar değiştirilemez karar kaydına (ai_decisions) gerekçe kodlarıyla yazılır; sonraki insan eylemleri ai_decision_events'e eklenir.
 */

export const PIPELINE_STEPS = ["processing", "analysis", "quality", "generation", "publishing"] as const;
export type PipelineStep = (typeof PIPELINE_STEPS)[number];
export const ACTIVE_STATUSES = ["queued", "requeued", ...PIPELINE_STEPS] as const;

export const STEP_LABELS: Record<string, string> = {
  idle: "Hatta girmedi", queued: "Sıra bekliyor", requeued: "Sıra bekliyor", processing: "Ön kontrol", analysis: "Yanıt motoru: analiz ve yazım", generation: "Yanıt motoru",
  quality: "Yanıt motoru: denetim ve karar", humanize: "Yanıt motoru", publishing: "Kaydediliyor", scheduled: "Kaydedilecek", done: "Tamamlandı",
  manual: "Manuel inceleme bekliyor", blocked: "Yanıt üretilmez", skipped: "İşlem yok", failed: "Başarısız",
};

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

export type PipelineReview = { author: string; rating: number; text: string; platform: string; branch: string };

export type PipelineContext = {
  review: PipelineReview;
  org: { name: string; sector: string };
  settings: OrgAiSettings;
  identity: AiIdentity | null;
  feature?: AiFeature;
  onDelta?: (text: string) => void;
  /** İşletmenin son yanıtları: yeni yanıt bunlara benzememeli (aynı ifadelerin tekrarını önler). */
  recentReplies?: string[];
  /** İşletmenin reddettiği taslak için verdiği talimat. */
  userFeedback?: string | null;
};

/* ------------------------------------------------------------- Eşikler */

/** Kuyruk sırası Şirket ayarları › Yanıt tercihlerinden: varsayılan önce kritik, sonra en eski. */
async function queueOrder(d1: D1Like, orgId: string) {
  const settings = await readOrgSettings(d1, orgId);
  const critical = settings.toggles?.criticalFirst !== false || settings.responses?.order === "critical";
  const base = settings.responses?.order === "newest" ? "review_at DESC" : settings.responses?.order === "rating" ? "rating ASC, review_at ASC" : "review_at ASC";
  return `${critical ? "CASE WHEN priority = 'Kritik' OR risk_level IN ('high', 'critical') THEN 0 ELSE 1 END, " : ""}${base}, id ASC`;
}

export async function loadThresholds(): Promise<Thresholds> {
  const entries = await Promise.all((Object.keys(DEFAULT_THRESHOLDS) as (keyof Thresholds)[]).map(async (key) => [key, await numberSetting(THRESHOLD_KEYS[key], DEFAULT_THRESHOLDS[key])] as const));
  return Object.fromEntries(entries) as Thresholds;
}

/* ------------------------------------------------------- Sınıflandırma */

/** Bilgi kayıtları kimlikle verilir; modelin döndürdüğü kimlik yalnız gerçekten varsa "doğrulanmış" sayılır. */
export const knowledgeIndex = (settings: OrgAiSettings) => (settings.knowledge ?? []).slice(0, 20).map((item, index) => ({ id: `kb${index + 1}`, title: text(item.title, 120), detail: text(item.detail, 300), type: item.type }));

/** Günlük AI istek sınırı (429): yorumun hatası değildir; karar verilmez, yorum sınır yenilenince yeniden işlenir. */
const isDailyLimit = (error: unknown) => error instanceof AiError && error.status === 429;

/* ------------------------------------------------------------------ Üretim */

/* ---------------------------------------------------------- 1. Motor */

/* ------------------------------------------------- 2. Yayın kararı (yüksek model) */

/* ------------------------------------------------- 3. Düzeltme (yalnız kural filtresi isabetinde) */

/* -------------------------------------------------------- İşletme bağlamı */

type OrgRow = { name: string; sector: string; plan: string; status: string; trial_ends_at: string | null; ai_quota: number; ai_bonus: number; ai_used: number; tags: string };

/** Kriz modu (B09): şubede pencere içinde eşik kadar düşük puanlı yorum → kriz başlar, otomasyon durur, sahibi bitirene kadar sürer. */
export async function crisisFor(d1: D1Like, orgId: string, branch: string, t: Thresholds) {
  if (!t.crisisEnabled) return { active: false, started: false };
  const active = await d1.prepare("SELECT id FROM location_crisis WHERE org_id = ? AND branch = ? AND ended_at IS NULL LIMIT 1").bind(orgId, branch).first<{ id: string }>();
  if (active) return { active: true, started: false };
  const since = new Date(Date.now() - t.crisisWindowMinutes * 60_000).toISOString();
  const count = (await d1.prepare("SELECT COUNT(*) AS count FROM reviews WHERE org_id = ? AND branch = ? AND rating <= 2 AND received_at >= ? AND imported = 0").bind(orgId, branch, since).first<{ count: number }>())?.count ?? 0;
  if (count < t.crisisCount) return { active: false, started: false };
  await d1.prepare("INSERT INTO location_crisis (id, org_id, branch, review_count, started_at, ended_at, ended_by) VALUES (?, ?, ?, ?, ?, NULL, NULL)").bind(newId("crs"), orgId, branch, count, nowIso()).run();
  // Kriz başladığında şubede yayın bekleyen otomatik yanıtlar durdurulur.
  await d1.prepare("UPDATE reviews SET pipeline_status = 'blocked', pipeline_note = ?, publish_at = NULL, status = CASE WHEN status IN ('pending','draft') THEN 'manual-review' ELSE status END WHERE org_id = ? AND branch = ? AND pipeline_status = 'scheduled'")
    .bind(REASON_INFO.B09_COORDINATED_ATTACK.label, orgId, branch).run();
  return { active: true, started: true };
}

export async function businessInput(d1: D1Like, orgId: string, platform: string, branch: string, settings: OrgAiSettings, crisisMode: boolean): Promise<BusinessInput> {
  const org = await d1.prepare("SELECT name, sector, plan, status, trial_ends_at, ai_quota, ai_bonus, ai_used, tags FROM organizations WHERE id = ?").bind(orgId).first<OrgRow>();
  const provider = platform.toLowerCase().split(/\s+/)[0];
  const connection = await d1.prepare("SELECT status FROM integration_connections WHERE org_id = ? AND provider = ?").bind(orgId, provider).first<{ status: string }>();
  const approved = await d1.prepare("SELECT COUNT(*) AS count FROM reviews WHERE org_id = ? AND reply_source IN ('ai', 'ai_edited') AND COALESCE(replied_by, '') != 'Otomatik yayın'").bind(orgId).first<{ count: number }>();
  const since30 = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const recent = await d1.prepare("SELECT SUM(CASE WHEN reply_source = 'ai_edited' THEN 1 ELSE 0 END) AS edited, COUNT(*) AS total FROM reviews WHERE org_id = ? AND reply_source IN ('ai', 'ai_edited') AND COALESCE(replied_by, '') != 'Otomatik yayın' AND replied_at >= ?").bind(orgId, since30).first<{ edited: number | null; total: number }>();
  const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
  const autoHour = await d1.prepare("SELECT COUNT(*) AS count FROM reviews WHERE org_id = ? AND branch = ? AND is_test = 0 AND ((replied_by = 'Otomatik yayın' AND replied_at >= ?) OR pipeline_status = 'scheduled')").bind(orgId, branch, hourAgo).first<{ count: number }>();
  const expired = org?.status === "trial" && org.trial_ends_at !== null && new Date(org.trial_ends_at).getTime() < Date.now();
  const auto = settings.autoReply ?? {};
  const policy = settings.policy ?? {};
  return {
    sector: sectorOf(org?.sector ?? ""), plan: org?.plan ?? "trial",
    connectionOk: !connection || !["error", "disconnected"].includes(connection.status),
    subscriptionActive: Boolean(org) && !expired && !["suspended", "cancelled", "deleted"].includes(org?.status ?? ""),
    quotaLeft: org ? org.ai_quota + org.ai_bonus - org.ai_used : 0,
    maxAgeDays: Math.max(1, Number(policy.maxAgeDays) || 365), crisisMode,
    aiMode: settings.ai?.mode === "manual" || settings.ai?.mode === "suggest" ? settings.ai.mode : "auto",
    autoReply: {
      enabled: auto.enabled === true, consent: Boolean(auto.consentAt),
      categories: (auto.categories ?? ["thanks", "general_satisfaction"]).filter((item): item is Intent => ["thanks", "general_satisfaction", "question"].includes(item)),
      minStars: auto.minStars === 5 ? 5 : 4,
      scope: auto.scope === "positive" ? "positive" : "broad",
    },
    disabledCategories: (settings.aiDisabledCategories ?? []).filter((item): item is Intent => (INTENTS as readonly string[]).includes(item)),
    ratingOnlyLow: settings.ratingOnlyLow === "skip" || settings.ratingOnlyLow === "auto" ? settings.ratingOnlyLow : "draft",
    languages: Array.isArray(policy.languages) && policy.languages.length ? policy.languages.map((item) => String(item).toLowerCase().slice(0, 8)) : [policy.defaultLanguage || "tr"],
    // Yönetici "ogrenme-tamam" etiketiyle işaretlediyse (ör. test mağazası) öğrenme dönemi tamamlanmış sayılır.
    approvedAiReplies: (org?.tags ?? "").split(",").map((tag) => tag.trim()).includes("ogrenme-tamam") ? Math.max(approved?.count ?? 0, 1000) : approved?.count ?? 0, editRate30d: recent?.total ? (recent.edited ?? 0) / recent.total : 0, autoRepliesLastHour: autoHour?.count ?? 0,
  };
}

/* ------------------------------------------------------------- Kuyruk işleyici */

type QueueRow = {
  id: number; org_id: string; author: string; rating: number; text: string; platform: string; branch: string; status: string; review_at: string;
  pipeline_status: string; draft: string | null; reply: string | null; draft_history: string; user_feedback: string | null; imported: number;
};

export type LogEntry = { step: string; label: string; startedAt: string; endedAt: string; effort?: AiEffort; inputTokens?: number; outputTokens?: number; reasoningTokens?: number; costMicros?: number; note?: string; feedback?: string; reasons?: string[] };

const TICK_BUDGET_MS = 25_000;
// Yanıt motoru bir yorumda 40–60 sn (onarımda 1–2 dk) çalışır; kilit bir yorumun işlenmesinden uzun sürmeli.
const LOCK_MS = 300_000;

async function acquireLock(d1: D1Like, orgId: string) {
  const now = nowIso();
  const row = await d1.prepare("UPDATE organizations SET queue_lock_until = ? WHERE id = ? AND (queue_lock_until IS NULL OR queue_lock_until < ?) RETURNING id")
    .bind(new Date(Date.now() + LOCK_MS).toISOString(), orgId, now).first<{ id: string }>();
  return Boolean(row);
}
const refreshLock = (d1: D1Like, orgId: string) => d1.prepare("UPDATE organizations SET queue_lock_until = ? WHERE id = ?").bind(new Date(Date.now() + LOCK_MS).toISOString(), orgId).run();
const releaseLock = (d1: D1Like, orgId: string) => d1.prepare("UPDATE organizations SET queue_lock_until = NULL WHERE id = ?").bind(orgId).run();

/** Yorumu kuyruğa alır (yeni gelen yorum veya kullanıcının "taslak iste" isteği) ve işleyiciyi tetikler. Her kuyruğa alma yeni bir iştir. */
export async function enqueueReview(d1: D1Like, orgId: string, reviewId: number, options: { userRequest?: boolean } = {}) {
  await d1.prepare("UPDATE reviews SET pipeline_status = ?, pipeline_note = NULL, pipeline_attempts = 0, pipeline_step_at = ?, queued_at = ?, ai_error = NULL WHERE id = ? AND org_id = ? AND pipeline_status != 'scheduled'")
    .bind(options.userRequest ? "requeued" : "queued", nowIso(), nowIso(), reviewId, orgId).run();
  kickQueue(orgId);
}

/** İşleyiciyi arka planda başlatır; başka bir işleyici çalışıyorsa (kilit) hiçbir şey yapmaz. */
export function kickQueue(orgId: string) {
  runInBackground(() => tickQueue(orgId));
}

/** Bekleyen işi veya yayın zamanı gelmiş otomatik yanıtı olan bütün işletmeleri ilerletir (zamanlanmış tetikleme). */
export async function tickAllQueues() {
  const d1 = await reviewDb();
  const orgs = (await d1.prepare(`SELECT DISTINCT org_id FROM reviews WHERE pipeline_status IN (${ACTIVE_STATUSES.map(() => "?").join(",")}) OR (pipeline_status = 'scheduled' AND publish_at <= ?) LIMIT 50`).bind(...ACTIVE_STATUSES, nowIso()).all<{ org_id: string }>()).results;
  for (const org of orgs) await tickQueue(org.org_id);
}

/** Bir işletmenin kuyruğunu, süre bütçesi dolana kadar en eski yorumdan başlayarak işler; önce zamanı gelen yayınları yapar. */
export async function tickQueue(orgId: string) {
  const d1 = await reviewDb();
  if (!(await acquireLock(d1, orgId))) return;
  const started = Date.now();
  let remaining = false;
  let paused = false;
  try {
    await publishDue(d1, orgId);
    while (Date.now() - started < TICK_BUDGET_MS) {
      // Günlük AI sınırı doluysa kuyruk bekler (yorumlar "engellendi" damgası almaz).
      if (await dailyLimitReached()) { paused = true; break; }
      const row = await d1.prepare(`SELECT * FROM reviews WHERE org_id = ? AND pipeline_status IN (${ACTIVE_STATUSES.map(() => "?").join(",")}) ORDER BY ${await queueOrder(d1, orgId)} LIMIT 1`)
        .bind(orgId, ...ACTIVE_STATUSES).first<QueueRow>();
      if (!row) break;
      // Sağlayıcı hesabı hazır değilse (kredi, anahtar) yorum kuyruğa döner ve kuyruk bu turda durur.
      if ((await processReview(d1, row)) === "paused") { paused = true; break; }
      await refreshLock(d1, orgId);
    }
    const left = await d1.prepare(`SELECT COUNT(*) AS count FROM reviews WHERE org_id = ? AND pipeline_status IN (${ACTIVE_STATUSES.map(() => "?").join(",")})`).bind(orgId, ...ACTIVE_STATUSES).first<{ count: number }>();
    remaining = !paused && (left?.count ?? 0) > 0;
  } finally {
    await releaseLock(d1, orgId);
  }
  // Süre bütçesi doldu ama iş kaldıysa: yeni bir istekle devam et (her istek kendi waitUntil süresini alır). Panel kapalıyken de kuyruk ilerler.
  const origin = requestOrigin();
  // İmzalı (60 sn) belirteç: zincir ucu dışarıdan tetiklenemez.
  if (remaining && origin) runInBackground(async () => fetch(`${origin}/api/customer/queue/kick`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ orgId, token: await signPayload({ kind: "queue-kick", orgId }, 60_000) }) }));
}

/** Karar kaydı (append-only) + yorumun son karar alanları. */
async function recordDecision(d1: D1Like, row: QueueRow, decision: Decision, scores: Record<string, unknown>, attempts: number, jobId: string, hash: string) {
  const id = newId("dec");
  await d1.batch([
    d1.prepare("INSERT INTO ai_decisions (id, org_id, review_id, job_id, review_hash, outcome, reason_codes, urgent, scores, model_path, pipeline_version, prompt_version, policy_version, attempts, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(id, row.org_id, row.id, jobId, hash, decision.outcome, JSON.stringify(decision.reasons), decision.urgent ? 1 : 0, JSON.stringify(scores), decision.model, PIPELINE_VERSION, PROMPT_VERSION, POLICY_VERSION, attempts, nowIso()),
    d1.prepare("UPDATE reviews SET decision_outcome = ?, decision_reasons = ?, decision_urgent = ?, decision_id = ?, review_hash = ?, pipeline_attempts = ? WHERE id = ?").bind(decision.outcome, JSON.stringify(decision.reasons), decision.urgent ? 1 : 0, id, hash, attempts, row.id),
  ]);
  return id;
}

/** Karar sonrası insan/sistem olayı (append-only). */
export async function recordDecisionEvent(d1: D1Like, orgId: string, reviewId: number, action: string, actor: string) {
  const review = await d1.prepare("SELECT decision_id FROM reviews WHERE id = ? AND org_id = ?").bind(reviewId, orgId).first<{ decision_id: string | null }>();
  if (!review?.decision_id) return;
  await d1.prepare("INSERT INTO ai_decision_events (decision_id, org_id, review_id, action, actor, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(review.decision_id, orgId, reviewId, action, actor, nowIso()).run();
}

const labelOf = (codes: string[]) => codes.map((code) => REASON_INFO[code]?.label ?? code).join(" · ");

async function processReview(d1: D1Like, row: QueueRow): Promise<"paused" | void> {
  const orgId = row.org_id;
  const userRequest = row.pipeline_status === "requeued";
  const jobId = newId("job");
  const hash = reviewFingerprint(row.text, row.rating);
  const log: LogEntry[] = [];
  const setStep = async (step: string, note: string | null = null) => {
    await d1.prepare("UPDATE reviews SET pipeline_status = ?, pipeline_note = ?, pipeline_step_at = ?, pipeline_log = ? WHERE id = ?").bind(step, note, nowIso(), JSON.stringify(log), row.id).run();
  };
  const record = (step: string, startedAt: string, trace?: AiTrace | null, extra: Partial<LogEntry> = {}) => log.push({
    step, label: STEP_LABELS[step] ?? step, startedAt, endedAt: nowIso(), ...(trace ? { effort: trace.effort, inputTokens: trace.inputTokens, outputTokens: trace.outputTokens, reasoningTokens: trace.reasoningTokens, costMicros: trace.costMicros } : {}), ...extra,
  });
  const org = await d1.prepare("SELECT name, sector FROM organizations WHERE id = ?").bind(orgId).first<{ name: string; sector: string }>();
  const settings = await readOrgSettings(d1, orgId);
  const t = await loadThresholds();
  // Son 8 yanıt (yayınlanan veya taslak): yeni yanıt bunlara benzememeli.
  const recentReplies = (await d1.prepare("SELECT COALESCE(reply, draft) AS text FROM reviews WHERE org_id = ? AND id != ? AND COALESCE(reply, draft) IS NOT NULL ORDER BY COALESCE(replied_at, draft_at) DESC LIMIT 12").bind(orgId, row.id).all<{ text: string }>()).results.map((item) => item.text).filter(Boolean);
  const context: PipelineContext = { review: { author: row.author, rating: row.rating, text: row.text, platform: row.platform, branch: row.branch }, org: org ?? { name: "İşletme", sector: "" }, settings, identity: { orgId, userId: null, email: "Yorum hattı" }, recentReplies, userFeedback: row.user_feedback };
  const scores: Record<string, unknown> = {};
  let attempts = 0;

  /** Kararı uygular: yorum durumu, hat notu, karar kaydı. */
  const finalize = async (decision: Decision, draft: { text: string; confidence: number; quality: number | null } | null, detail: string[] = []) => {
    await recordDecision(d1, row, decision, scores, attempts, jobId, hash);
    const shown = decision.outcome === "DRAFT_ONLY" ? decision.reasons : decision.reasons.filter((code) => !/^A\d/.test(code));
    const reasonText = detail.length ? detail.join(" · ").slice(0, 400) : labelOf(shown);
    if (decision.outcome === "NO_ACTION") {
      log.push({ step: "done", label: "Sonuç", startedAt: nowIso(), endedAt: nowIso(), note: `İşlem yok · ${reasonText}` });
      return setStep("skipped", reasonText);
    }
    if (decision.outcome === "BLOCKED") {
      // Taslak yok: başarısız taslak da gösterilmez (kural 4). Yorum insan incelemesine düşer.
      await d1.prepare("UPDATE reviews SET draft = NULL, draft_confidence = NULL, quality_score = ?, status = CASE WHEN status IN ('pending','draft') THEN 'manual-review' ELSE status END WHERE id = ?").bind(draft?.quality ?? null, row.id).run();
      log.push({ step: "done", label: "Sonuç", startedAt: nowIso(), endedAt: nowIso(), note: `Yanıt üretilmez · ${reasonText}` });
      return setStep("blocked", reasonText);
    }
    if (!draft) throw new Error("Taslak eksik.");
    const history = withHistory(row.draft_history, { source: "ai", text: draft.text, by: "Yorum hattı", note: `${decision.outcome === "AUTO" ? "Otomatik yayına uygun" : "Onay gerekli"} · güven %${draft.confidence}${draft.quality !== null ? ` · kalite %${draft.quality}` : ""}${row.user_feedback ? " · geri bildirimle" : ""}` });
    await d1.prepare("UPDATE reviews SET draft = ?, draft_confidence = ?, quality_score = ?, draft_at = ?, user_feedback = NULL, draft_history = ?, status = CASE WHEN status IN ('pending','manual-review') THEN 'draft' ELSE status END WHERE id = ?")
      .bind(draft.text, draft.confidence, draft.quality, nowIso(), history, row.id).run();
    if (decision.outcome === "DRAFT_ONLY") {
      // Riskli yorum ayrıca "risky" e-postası alır; burada yalnız sıradan onay bekleyen taslaklar bildirilir.
      if (!decision.urgent) runInBackground(() => notifyReview(d1, orgId, row.id, "aiReady"));
      return setStep("done", `Taslak hazır · onay gerekli: ${reasonText}`);
    }
    // AUTO: geri alma süresi (0–60 dk) sonunda yayın; süre 0 ise yorum yeniden doğrulanıp hemen yayımlanır.
    const undo = Math.max(0, Math.min(60, Number(settings.autoReply?.undoMinutes ?? 15)));
    const publishAt = new Date(Date.now() + undo * 60_000).toISOString();
    await d1.prepare("UPDATE reviews SET publish_at = ? WHERE id = ?").bind(publishAt, row.id).run();
    record("publishing", nowIso(), null, { note: undo ? `${undo} dk geri alma süresi; ${new Date(publishAt).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" })}'de yayımlanacak` : "Geri alma süresi 0 dk; hemen yayımlanıyor" });
    await setStep("scheduled", undo ? `Otomatik yayın · ${undo} dk içinde iptal edebilirsiniz` : "Otomatik yayın");
    if (!undo) await publishDue(d1, orgId, row.id);
  };

  try {
    /* 1. Ön kontrol (model yok) */
    let at = nowIso();
    await setStep("processing");
    const crisis = await crisisFor(d1, orgId, row.branch, t);
    const business = await businessInput(d1, orgId, row.platform, row.branch, settings, crisis.active);
    const reviewInput: ReviewInput = {
      text: row.text, stars: row.rating, branch: row.branch, alreadyReplied: row.status === "answered" || Boolean(row.reply), deleted: false, archived: row.status === "archived",
      ageDays: Math.max(0, (Date.now() - new Date(row.review_at).getTime()) / 86_400_000), imported: Boolean(row.imported), userRequest,
    };
    const pre = preCheck(reviewInput, business);
    record("processing", at, null, { note: pre ? `${pre.outcome} · ${labelOf(pre.reasons)}` : `Ön kontrol geçti · sektör: ${business.sector} · diller: ${business.languages.join(", ")}${crisis.started ? " · KRİZ MODU BAŞLADI" : ""}` });
    if (pre) return await finalize(pre, null);
    // Metinsiz 1–3 yıldız (D17): "Yanıt verme" seçiliyse model çağrılmaz; kullanıcı elle taslak isteyebilir.
    const ratingOnlyLow = !row.text.trim() && row.rating <= 3;
    if (ratingOnlyLow && business.ratingOnlyLow === "skip" && !userRequest) return await finalize({ outcome: "NO_ACTION", reasons: ["D17_RATING_ONLY_LOW"], urgent: false, model: "none" }, null);

    /* 2. Yanıt motoru (lib/reviews/engine): analiz, yazım, denetim ve karar tek akışta */
    at = nowIso();
    await setStep("analysis", "Yanıt motoru çalışıyor");
    const city = (await d1.prepare("SELECT city FROM organizations WHERE id = ?").bind(orgId).first<{ city: string | null }>())?.city ?? "";
    const profile = businessProfile({ ...context.org, city }, row.branch, settings);
    const stored = await d1.prepare("SELECT reply_memory FROM org_settings WHERE org_id = ?").bind(orgId).first<{ reply_memory: string | null }>();
    let memory: EngineMemory | null = null;
    try { memory = stored?.reply_memory ? JSON.parse(stored.reply_memory) as EngineMemory : null; } catch { memory = null; }
    let lastNote = "";
    const result = await respondToReview({
      business: profile, review: row.text, stars: row.rating, memory, identity: context.identity, feature: "reply",
      // Panel canlı gösterir: çalışan motor adımı hat notuna yazılır.
      onProgress: (nodes) => {
        const running = Object.entries(nodes).filter(([, node]) => node.status === "running").map(([id]) => ENGINE_NODE_LABELS[id] ?? id).join(" ∥ ");
        const note = running ? `Yanıt motoru · ${running}` : "Yanıt motoru çalışıyor";
        if (note !== lastNote) { lastNote = note; void setStep(/Son Kontrol|Karar Denetçisi|Kör Denetçi|Karar Verici/.test(running) ? "quality" : "analysis", note); }
      },
    });
    if (result.memory !== memory) await d1.prepare("UPDATE org_settings SET reply_memory = ? WHERE org_id = ?").bind(JSON.stringify(result.memory), orgId).run();

    // Motor adımları hat günlüğüne (panel ve karar kaydı): her düğüm, model çağrıları ve notlarıyla.
    for (const [id, node] of Object.entries(result.nodes)) {
      if (node.status === "pending" || node.status === "skipped") continue;
      const tokens = node.calls.reduce((sum, call) => ({ input: sum.input + call.inputTokens, output: sum.output + call.outputTokens, reasoning: sum.reasoning + call.reasoningTokens }), { input: 0, output: 0, reasoning: 0 });
      log.push({ step: `engine:${id}`, label: ENGINE_NODE_LABELS[id] ?? id, startedAt: at, endedAt: nowIso(), note: node.notes.join(" · ") || (node.calls.length ? `${node.calls.length} model çağrısı` : "Tamamlandı"),
        ...(node.calls.length ? { effort: node.calls[0].effort as LogEntry["effort"], inputTokens: tokens.input, outputTokens: tokens.output, reasoningTokens: tokens.reasoning, costMicros: Math.round(node.cost * 1_000_000) } : {}) });
    }
    const sentiment = result.sentiment === "positive" ? "Olumlu" : result.sentiment === "negative" ? "Olumsuz" : "Nötr";
    const risky = result.outcome === "BLOCKED" || result.outcome === "HOLD_AND_ALERT" || result.outcome === "REMOVAL_REQUEST";
    await d1.prepare(`UPDATE reviews SET language = ?, sentiment = ?, priority = ?, topic = ?, topics = ?, keywords = ?, risk_level = ?, risk_category = ?, risk_reason = ?, confidence = ?, analysis_model = ?, analyzed_at = ? WHERE id = ?`)
      .bind(result.language || "tr", sentiment, risky ? "Kritik" : sentiment === "Olumsuz" ? "Yüksek" : "Normal", result.topic || (row.rating >= 4 ? "Genel memnuniyet" : "Genel"), JSON.stringify(result.topics), "[]",
        risky ? (result.outcome === "HOLD_AND_ALERT" ? "high" : "critical") : "none", risky ? (result.riskCodes.map((code) => REASON_INFO[`R_${code}`]?.label ?? code).join(", ") || REASON_INFO[ENGINE_CODE[result.outcome]]?.label || null) : null,
        risky ? result.reasons[0]?.slice(0, 160) ?? null : null, result.confidence ?? 0, ENGINE_VERSION, nowIso(), row.id).run();
    // Riskli/kritik yorum: ekip kuralına göre e-posta (kritik olay, sessiz saatlerde de gider).
    if (risky && !row.imported) runInBackground(() => notifyReview(d1, orgId, row.id, "risky"));
    Object.assign(scores, { engine: ENGINE_VERSION, outcome: result.outcome, riskCodes: result.riskCodes, reviewers: result.reviewers, legal: result.legal, checker: result.checker, repaired: result.repaired, calls: result.calls, costUsd: result.cost, ms: result.ms, language: result.language });
    attempts = result.repaired ? 2 : 1;
    record("analysis", at, null, { note: `${result.outcome} · ${result.calls} model çağrısı · ${(result.ms / 1000).toFixed(1)} sn · ${result.reasons.slice(0, 2).join(" · ") || "gerekçe yok"}` });

    /* 3. Karar: motorun sonucu sistemin dört sonucuna çevrilir */
    const reasons = [...(ENGINE_CODE[result.outcome] ? [ENGINE_CODE[result.outcome]] : []), ...result.riskCodes.map((code) => `R_${code}`)];
    const outcome: Decision["outcome"] = result.outcome === "AUTO" ? "AUTO" : result.outcome === "DRAFT_ONLY" || result.outcome === "HOLD_AND_ALERT" ? "DRAFT_ONLY" : "BLOCKED";
    const decision: Decision = { outcome, reasons, urgent: result.outcome === "HOLD_AND_ALERT" || result.riskCodes.some((code) => URGENT_RISKS.includes(code)), model: "advanced" };
    // Metinsiz düşük puan + "Otomatik yayın": risksiz taslak, Auto Reply açık, rızalı ve öğrenme dönemi bitmişse onaysız yayına alınır.
    if (ratingOnlyLow && business.ratingOnlyLow === "auto" && outcome === "DRAFT_ONLY" && !decision.urgent && !result.riskCodes.length && result.outcome === "DRAFT_ONLY"
      && business.autoReply.enabled && business.autoReply.consent && business.approvedAiReplies >= 20 && !business.crisisMode && business.autoRepliesLastHour < 10) {
      decision.outcome = "AUTO";
      decision.reasons = ["D17_RATING_ONLY_LOW"];
    }
    // Motorun Türkçe gerekçeleri (neden onaya/engele gitti) panelde kodların yanında gösterilir.
    log.push({ step: "decision", label: "Karar", startedAt: nowIso(), endedAt: nowIso(), note: `${result.outcome}${result.reasons.length ? ` · ${result.reasons.join(" · ")}` : ""}`, reasons: result.reasons.slice(0, 8) });
    if (outcome === "BLOCKED" || !result.reply) return await finalize(outcome === "BLOCKED" ? decision : { ...decision, outcome: "BLOCKED", reasons: [...reasons, "B11_GENERATION_FAILED"] }, null, result.reasons);

    /* Kota yalnız taslak üretilen yorumlarda düşer. */
    try { await consumeQuota(d1, orgId, 1); } catch (error) {
      if (error instanceof AdminHttpError && error.status === 402) return await finalize({ outcome: "NO_ACTION", reasons: ["T04_QUOTA_EXHAUSTED"], urgent: false, model: "none" }, null);
      throw error;
    }
    return await finalize(decision, { text: result.reply, confidence: result.confidence ?? 0, quality: null }, result.reasons);
  } catch (error) {
    if (isDailyLimit(error) || isProviderAccountError(error)) {
      // Sınır doldu veya sağlayıcı hesabı (kredi, anahtar) hazır değil: karar verilmez, yorum kuyruğa döner; kuyruk sınır yenilenene kadar bekler (tickQueue).
      await d1.prepare("UPDATE reviews SET pipeline_status = 'queued', pipeline_note = ?, pipeline_step_at = ? WHERE id = ?").bind(isDailyLimit(error) ? "Günlük AI sınırı doldu; sınır yenilenince işlenecek" : "Yanıt motoru hesabı hazır değil (kredi/anahtar); hazır olunca işlenecek", nowIso(), row.id).run();
      return "paused";
    }
    // Hata: bir üst güvenlik seviyesi. Taslak gösterilmez; yorum insan incelemesine düşer.
    const message = error instanceof Error ? error.message : "Bilinmeyen hata";
    await d1.prepare("UPDATE reviews SET ai_error = ? WHERE id = ?").bind(message.slice(0, 200), row.id).run();
    log.push({ step: "failed", label: STEP_LABELS.failed, startedAt: nowIso(), endedAt: nowIso(), note: message });
    try { await finalize({ outcome: "BLOCKED", reasons: ["B11_GENERATION_FAILED"], urgent: false, model: "none" }, null); } catch { await setStep("failed", message); }
  }
}

/** Motor sonucu → gerekçe kodu (REASON_INFO). AUTO'nun kodu yoktur. */
const ENGINE_CODE: Record<string, string> = { DRAFT_ONLY: "E10_ENGINE_DRAFT", HOLD_AND_ALERT: "E11_HOLD_ALERT", REMOVAL_REQUEST: "E12_REMOVAL_REQUEST", BLOCKED: "E13_ENGINE_BLOCKED" };
/** Acil bildirim gerektiren motor risk kodları. */
const URGENT_RISKS = ["HEALTH", "FOOD_SAFETY", "INJURY", "LEGAL", "THREAT", "DISCRIMINATION"];

/* ------------------------------------------------------------ Zamanlanmış yayın */

type ScheduledRow = { id: number; text: string; rating: number; status: string; reply: string | null; draft: string | null; branch: string; review_hash: string | null; draft_history: string };

/** Geri alma süresi dolan otomatik yanıtlar: yorum yeniden doğrulanır (değişmedi, yanıtlanmadı, kriz yok) ve yayımlanır; değiştiyse yeni iş olarak yeniden işlenir. */
export async function publishDue(d1: D1Like, orgId: string, onlyId?: number) {
  const rows = (await (onlyId
    ? d1.prepare("SELECT id, text, rating, status, reply, draft, branch, review_hash, draft_history FROM reviews WHERE id = ? AND org_id = ? AND pipeline_status = 'scheduled'").bind(onlyId, orgId)
    : d1.prepare("SELECT id, text, rating, status, reply, draft, branch, review_hash, draft_history FROM reviews WHERE org_id = ? AND pipeline_status = 'scheduled' AND publish_at <= ? ORDER BY publish_at LIMIT 20").bind(orgId, nowIso())).all<ScheduledRow>()).results;
  const crisisEnabled = (await loadThresholds()).crisisEnabled;
  for (const row of rows) {
    const crisis = crisisEnabled ? await d1.prepare("SELECT id FROM location_crisis WHERE org_id = ? AND branch = ? AND ended_at IS NULL LIMIT 1").bind(orgId, row.branch).first<{ id: string }>() : null;
    const check = scheduledStillValid(row.review_hash ?? "", { text: row.text, stars: row.rating, alreadyReplied: row.status === "answered" || Boolean(row.reply), deleted: false, crisisMode: Boolean(crisis) });
    if (!check.ok || !row.draft) {
      await recordDecisionEvent(d1, orgId, row.id, "invalidated", `Sistem · ${check.code || "taslak yok"}`);
      if (check.code === "T01_ALREADY_REPLIED") {
        await d1.prepare("UPDATE reviews SET pipeline_status = 'done', pipeline_note = ?, publish_at = NULL WHERE id = ?").bind(REASON_INFO.T01_ALREADY_REPLIED.label, row.id).run();
      } else {
        // Düzenlenen yorum yeni iştir: eski karar geçersiz, yeniden işlenir (en az DRAFT_ONLY).
        await d1.prepare("UPDATE reviews SET pipeline_status = 'queued', pipeline_note = ?, publish_at = NULL, queued_at = ?, pipeline_step_at = ? WHERE id = ?").bind(REASON_INFO[check.code]?.label ?? "Yeniden işleniyor", nowIso(), nowIso(), row.id).run();
      }
      continue;
    }
    // Döngü ile "şimdi yayınla" aynı anda çalışırsa yalnız biri yayınlar: güncelleme hâlâ zamanlanmış kayıtta geçerlidir.
    const claimed = await d1.prepare("UPDATE reviews SET reply = draft, reply_source = 'ai', replied_at = ?, replied_by = 'Otomatik yayın', status = 'answered', publish_at = NULL, pipeline_status = 'done', pipeline_note = 'Otomatik yayımlandı', draft_history = ? WHERE id = ? AND pipeline_status = 'scheduled'")
      .bind(nowIso(), withHistory(row.draft_history, { source: "published", text: row.draft, by: "Otomatik yayın", note: "Geri alma süresi doldu; yorum yeniden doğrulandı" }), row.id).run() as { meta?: { changes?: number } };
    if (claimed?.meta?.changes === 0) continue;
    await recordDecisionEvent(d1, orgId, row.id, "published", "ai");
    // Yanıt platforma gönderilir (destekliyorsa); ardından ekip kuralına göre "otomatik yayımlandı" e-postası.
    await deliver(d1, orgId, row.id);
    runInBackground(() => notifyReview(d1, orgId, row.id, "published"));
  }
  return rows.length;
}

/** Kullanıcı geri alma süresi dolmadan otomatik yayını iptal eder; taslak onayına kalır (cancelled_in_window). */
export async function cancelScheduled(d1: D1Like, orgId: string, reviewId: number, actor: string) {
  const row = await d1.prepare("UPDATE reviews SET pipeline_status = 'done', publish_at = NULL, pipeline_note = 'Otomatik yayın iptal edildi; taslak onayınızı bekliyor', status = CASE WHEN status = 'answered' THEN status ELSE 'draft' END WHERE id = ? AND org_id = ? AND pipeline_status = 'scheduled' RETURNING id")
    .bind(reviewId, orgId).first<{ id: number }>();
  if (!row) throw new AdminHttpError(409, "Bu yorumda iptal edilecek bekleyen otomatik yayın yok (süre dolmuş olabilir).");
  await recordDecisionEvent(d1, orgId, reviewId, "cancelled_in_window", actor);
  return { ok: true };
}

/** Kriz modunu bitirir (Owner/Admin). */
export async function endCrisis(d1: D1Like, orgId: string, branch: string, actor: string) {
  await d1.prepare("UPDATE location_crisis SET ended_at = ?, ended_by = ? WHERE org_id = ? AND branch = ? AND ended_at IS NULL").bind(nowIso(), actor, orgId, branch).run();
  return { ok: true };
}

/** Yorum platformda düzenlendi: her düzenleme yeni bir iştir; yayın bekliyorsa doğrulama hemen yapılır (iptal + yeniden işleme). */
export async function reviewEdited(d1: D1Like, orgId: string, reviewId: number, input: { text: string; rating: number }) {
  await d1.prepare("UPDATE reviews SET text = ?, rating = ? WHERE id = ? AND org_id = ?").bind(input.text, input.rating, reviewId, orgId).run();
  const row = await d1.prepare("SELECT pipeline_status, status FROM reviews WHERE id = ? AND org_id = ?").bind(reviewId, orgId).first<{ pipeline_status: string; status: string }>();
  if (row?.pipeline_status === "scheduled") { await d1.prepare("UPDATE reviews SET publish_at = ? WHERE id = ? AND org_id = ?").bind(nowIso(), reviewId, orgId).run(); kickQueue(orgId); return { ok: true }; }
  if (row && row.status !== "answered" && row.status !== "archived") await enqueueReview(d1, orgId, reviewId);
  return { ok: true };
}
