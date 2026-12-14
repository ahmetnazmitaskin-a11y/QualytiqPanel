import { ensureAdminReady } from "@/lib/admin/server/bootstrap";
import { AdminHttpError, getD1, newId, nowIso, type D1Like } from "@/lib/admin/server/runtime";
import { completeJson, effortFor, type AiIdentity } from "@/lib/ai/server";
import type { DraftHistoryEntry, ReviewDto } from "./types";
import { periodWindow } from "./analytics";
import { rememberReply, type EngineMemory } from "./engine";
import { INTENTS, autoReplyAllowedOnPlan } from "./policy";
import type { Competitor, CompetitorInsight, CompetitorState } from "@/lib/competitors";
import { PLATFORM_NAMES, providerOf } from "@/lib/platforms";
import { quotaThresholdCrossed } from "@/lib/notifications/server";

/*
 * Yorum verisi (yalnız sunucu): alım, ayarlar, yayın/durum, AI İçgörüler, rapor özeti ve örnek yorum üretimi.
 * Yorumların AI hattı (analiz → taslak → kontrol → doğallaştırma → yayın) lib/reviews/pipeline.ts'tedir.
 * Bütün AI çıktıları lib/ai/server.ts üzerinden gelir (tek model, görev başına reasoning effort); içerik elle yazılmaz.
 */

const bad = (message: string) => new AdminHttpError(400, message);
const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const json = <T,>(value: string | null | undefined, fallback: T): T => { try { return value ? JSON.parse(value) as T : fallback; } catch { return fallback; } };

export const PLATFORMS = PLATFORM_NAMES;

export async function reviewDb() {
  await ensureAdminReady();
  return getD1();
}

type ReviewRow = {
  id: number; org_id: string; platform: string; branch: string; author: string; rating: number; text: string; language: string; review_at: string; received_at: string;
  status: string; sentiment: string | null; priority: string | null; topic: string | null; topics: string; keywords: string; risk_level: string; risk_category: string | null; risk_reason: string | null;
  confidence: number | null; draft: string | null; draft_confidence: number | null; draft_model: string | null; draft_at: string | null; reply: string | null; reply_source: string | null; replied_at: string | null;
  replied_by: string | null; archive_reason: string | null; is_test: number; ai_error: string | null; analyzed_at: string | null;
  pipeline_status: string; pipeline_note: string | null; pipeline_step_at: string | null; pipeline_attempts: number; pipeline_log: string; queued_at: string | null; quality_score: number | null;
  draft_history: string; user_feedback: string | null;
  decision_outcome: string | null; decision_reasons: string; decision_urgent: number; publish_at: string | null; imported: number;
  external_id: string | null; external_url: string | null; publish_state: string | null; publish_error: string | null;
};

export function toDto(row: ReviewRow): ReviewDto {
  return {
    id: row.id, platform: row.platform, branch: row.branch, author: row.author, rating: row.rating, text: row.text, language: row.language, reviewAt: row.review_at, receivedAt: row.received_at,
    status: row.status as ReviewDto["status"], sentiment: (row.sentiment ?? null) as ReviewDto["sentiment"], priority: (row.priority ?? null) as ReviewDto["priority"], topic: row.topic,
    topics: json<string[]>(row.topics, []), keywords: json<string[]>(row.keywords, []), riskLevel: row.risk_level as ReviewDto["riskLevel"], riskCategory: row.risk_category, riskReason: row.risk_reason,
    confidence: row.confidence, analyzed: Boolean(row.analyzed_at), draft: row.draft, draftConfidence: row.draft_confidence, draftAt: row.draft_at, reply: row.reply, replySource: row.reply_source, repliedAt: row.replied_at,
    repliedBy: row.replied_by, archiveReason: row.archive_reason, isTest: Boolean(row.is_test), aiError: row.ai_error,
    pipelineStatus: row.pipeline_status ?? "idle", pipelineNote: row.pipeline_note, pipelineStepAt: row.pipeline_step_at, pipelineAttempts: row.pipeline_attempts ?? 0,
    pipelineLog: json<ReviewDto["pipelineLog"]>(row.pipeline_log, []), queuedAt: row.queued_at, qualityScore: row.quality_score,
    draftHistory: json<DraftHistoryEntry[]>(row.draft_history, []), userFeedback: row.user_feedback ?? null,
    decisionOutcome: (row.decision_outcome ?? null) as ReviewDto["decisionOutcome"], decisionReasons: json<string[]>(row.decision_reasons, []), decisionUrgent: Boolean(row.decision_urgent),
    publishAt: row.publish_at ?? null, imported: Boolean(row.imported),
    externalUrl: row.external_url ?? null, publishState: (row.publish_state ?? null) as ReviewDto["publishState"], publishError: row.publish_error ?? null,
  };
}

/* ----------------------------------------------------------------- Ayarlar */

export type OrgAiSettings = {
  tone?: { style?: string; address?: string; formality?: number; signature?: string; preferred?: string[]; avoid?: string[]; solutionText?: string };
  /** Özel roller (ücretli paketler); lib/team-permissions.ts. */
  customRoles?: unknown[];
  toggles?: Record<string, boolean>;
  ai?: { mode?: string };
  instructions?: Record<string, string>;
  knowledge?: { type: string; title: string; detail?: string }[];
  policy?: { approval?: string; autoMinConfidence?: number; autoMinRating?: number; replyInReviewLanguage?: boolean; defaultLanguage?: string; languages?: string[]; maxAgeDays?: number };
  business?: {
    supportEmail?: string; website?: string; description?: string; phone?: string; phoneCountry?: string; address?: string; city?: string; district?: string; services?: string[];
    hours?: { day: string; open: boolean; from: string; to: string }[];
    holidays?: { date: string; label: string; closed: boolean; from?: string; to?: string }[];
  };
  /** Yanıt biçimi ve kuyruk: uzunluk motora, sıra kuyruğa (lib/reviews/pipeline.ts), hedef süre ve düşük puan bildirimlere gider. */
  responses?: { length?: string; order?: string; target?: string; lowScore?: string };
  /** Auto Reply modülü (politika A1–A3): varsayılan kapalı; açık rıza (consentAt) ve kategori/yıldız seçimiyle açılır. */
  autoReply?: { enabled?: boolean; consentAt?: string | null; consentBy?: string; categories?: string[]; minStars?: number; undoMinutes?: number; scope?: "positive" | "broad" };
  /** AI'ın kapalı olduğu kategoriler (B12). */
  aiDisabledCategories?: string[];
  /** Metinsiz 1–3 yıldız: taslak (D17), yanıt verme veya otomatik yayın (Auto Reply açık ve rızalıysa). */
  ratingOnlyLow?: "draft" | "skip" | "auto";
  /** Zorunlu ifadeler (yasaklılar tone.avoid). */
  phrases?: { required?: string[] };
  /** Çıktı filtresinde yakalanacak rakip adları. */
  competitors?: string[];
  /** Rakip İtibar Analizi (lib/competitors.ts): Google Places rakipleri ve haftalık AI önerisi. Yalnız sunucu yazar (lib/competitor-server.ts). */
  competitorProfiles?: Competitor[];
  competitorInsight?: CompetitorInsight | null;
  competitorState?: CompetitorState;
  /** Hazır sabit metinler: hukuki süreç (B05) için önceden onaylanmış metin. */
  fixedTexts?: { legal?: string };
};

export async function readOrgSettings(d1: D1Like, orgId: string): Promise<OrgAiSettings> {
  const row = await d1.prepare("SELECT settings FROM org_settings WHERE org_id = ?").bind(orgId).first<{ settings: string }>();
  return json<OrgAiSettings>(row?.settings, {});
}

/**
 * Ayarlar kararı yalnız sıkılaştırabilir (politika kural 1): Auto Reply yalnız izin verilen kategorilerde, en az 4 yıldızda ve Growth+ pakette
 * açılır; açılırken açık rıza kaydı (consentAt) sunucuda yazılır. AI kapalı kategoriler yalnız bilinen niyetlerden seçilir.
 */
function sanitizeSettings(input: OrgAiSettings, previous: OrgAiSettings, plan: string, actor: string): OrgAiSettings {
  const next: OrgAiSettings = { ...input };
  const auto = input.autoReply ?? {};
  const wantsOn = auto.enabled === true;
  if (wantsOn && !autoReplyAllowedOnPlan(plan)) throw new AdminHttpError(402, "Auto Reply Growth ve üzeri paketlerde açılır.");
  const consentAt = wantsOn ? (auto.consentAt ? previous.autoReply?.consentAt ?? nowIso() : null) : previous.autoReply?.consentAt ?? null;
  if (wantsOn && !consentAt) throw bad("Auto Reply'ı açmak için açık rızanızı onaylayın.");
  next.autoReply = {
    enabled: wantsOn,
    consentAt,
    consentBy: wantsOn && !previous.autoReply?.consentAt ? actor : previous.autoReply?.consentBy ?? (wantsOn ? actor : undefined),
    categories: (auto.categories ?? ["thanks", "general_satisfaction"]).filter((item) => ["thanks", "general_satisfaction", "question"].includes(item)),
    minStars: auto.minStars === 5 ? 5 : 4,
    undoMinutes: Math.max(0, Math.min(60, Math.round(Number(auto.undoMinutes ?? 15)) || 0)),
    // Varsayılan geniş kapsam: kritik olmayan bütün yorumlar (olumsuz dahil) otomatik yanıtlanır.
    scope: auto.scope === "positive" ? "positive" : "broad",
  };
  next.aiDisabledCategories = (input.aiDisabledCategories ?? []).filter((item) => (INTENTS as readonly string[]).includes(item));
  next.ratingOnlyLow = input.ratingOnlyLow === "skip" || input.ratingOnlyLow === "auto" ? input.ratingOnlyLow : "draft";
  next.competitors = (input.competitors ?? []).map((item) => text(item, 60)).filter(Boolean).slice(0, 30);
  // Rakip verisi istemciden yazılamaz: ayar kaydı ne gönderirse göndersin sunucudaki son durum korunur.
  next.competitorProfiles = previous.competitorProfiles ?? [];
  next.competitorInsight = previous.competitorInsight ?? null;
  next.competitorState = previous.competitorState ?? {};
  // Özel roller yalnız ekip ucundan (team/roles) yazılır.
  next.customRoles = previous.customRoles ?? [];
  next.phrases = { required: (input.phrases?.required ?? []).map((item) => text(item, 120)).filter(Boolean).slice(0, 10) };
  next.fixedTexts = { legal: text(input.fixedTexts?.legal, 1500) };
  if (input.policy) next.policy = { ...input.policy, maxAgeDays: Math.max(1, Math.min(3650, Math.round(Number(input.policy.maxAgeDays ?? 365)) || 365)) };
  return next;
}

export async function writeOrgSettings(d1: D1Like, orgId: string, settings: unknown, context: { plan?: string; actor?: string; keepPolicy?: boolean } = {}) {
  const previous = await readOrgSettings(d1, orgId);
  const plan = context.plan ?? (await d1.prepare("SELECT plan FROM organizations WHERE id = ?").bind(orgId).first<{ plan: string }>())?.plan ?? "trial";
  const input = { ...((settings && typeof settings === "object" ? settings : {}) as OrgAiSettings) };
  // Kalite politikası izni yoksa yayın politikası ve Auto Reply önceki hâliyle korunur (istemci ne gönderirse göndersin).
  if (context.keepPolicy) { input.policy = previous.policy; input.autoReply = previous.autoReply; }
  const clean = sanitizeSettings(input, previous, plan, context.actor ?? "Panel");
  // Kuruluş yılı yalnız 4 haneli geçerli yıl olarak saklanır (serbest metin AI bağlamına ve raporlara sızmasın).
  const business = (clean as { business?: Record<string, unknown> }).business;
  if (business && "founded" in business) {
    const year = String(business.founded ?? "").trim();
    if (!/^\d{4}$/.test(year) || Number(year) < 1800 || Number(year) > new Date().getFullYear()) business.founded = "";
  }
  // Logo yalnız küçük resim data URL'si olarak kabul edilir (panel 256 px'e küçültür).
  if (business && "logo" in business) {
    const logo = String(business.logo ?? "");
    if (logo && (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(logo) || logo.length > 180_000)) throw bad("Logo PNG, JPEG veya WebP olmalı ve en fazla ~130 KB olmalı.");
  }
  // Fatura profili (legal) yalnız fatura ucundan yazılır; istemci gövdesindeki değer atılır.
  delete (clean as { legal?: unknown }).legal;
  delete (clean as { rolePermissions?: unknown }).rolePermissions;
  const raw = JSON.stringify(clean);
  if (raw.length > 260_000) throw bad("Ayarlar çok büyük.");
  // Sunucuya ait anahtarlar (rakip verisi, özel roller, fatura profili) yazma anındaki satırdan korunur:
  // okuma ile yazma arasında başka uçtan kaydedilen değer eski hâliyle ezilmez ya da silinmez.
  const current = "(CASE WHEN json_valid(org_settings.settings) THEN org_settings.settings ELSE '{}' END)";
  await d1.prepare(`INSERT INTO org_settings (org_id, settings, updated_at) VALUES (?, ?, ?) ON CONFLICT(org_id) DO UPDATE SET settings = json_set(excluded.settings,
    '$.competitorProfiles', json(COALESCE(${current} -> '$.competitorProfiles', '[]')),
    '$.competitorInsight', json(COALESCE(${current} -> '$.competitorInsight', 'null')),
    '$.competitorState', json(COALESCE(${current} -> '$.competitorState', '{}')),
    '$.customRoles', json(COALESCE(${current} -> '$.customRoles', '[]')),
    '$.rolePermissions', json(COALESCE(${current} -> '$.rolePermissions', '{}')),
    '$.legal', json(${current} -> '$.legal')), updated_at = excluded.updated_at`).bind(orgId, raw, nowIso()).run();
}

/* -------------------------------------------------------------------- Alım */

/** imported: toplu içe aktarım (ilk bağlantı, demo hesabı) — politika gereği Auto Reply bu yorumlarda çalışmaz. */
export type ReviewInput = { platform?: string; branch?: string; author?: string; rating?: number; text?: string; reviewAt?: string; externalId?: string; externalUrl?: string; language?: string; isTest?: boolean; imported?: boolean };

export async function insertReview(d1: D1Like, orgId: string, input: ReviewInput) {
  const rating = Math.round(Number(input.rating));
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) throw bad("Puan 1–5 arasında olmalı.");
  const platform = (PLATFORMS as readonly string[]).includes(String(input.platform)) ? String(input.platform) : "Google";
  const author = text(input.author, 80) || "Google kullanıcısı";
  const body = text(input.text, 4000);
  const reviewAt = input.reviewAt && !Number.isNaN(new Date(input.reviewAt).getTime()) ? new Date(input.reviewAt).toISOString() : nowIso();
  const branch = text(input.branch, 80) || "Merkez";
  const externalId = text(input.externalId, 200) || null;
  // Platform kimliği olan yorum koşullu eklenir: eşzamanlı iki eşitleme aynı yorumu iki kez kaydedip iki taslak / iki yanıt üretemez.
  const result = await d1.prepare(`INSERT INTO reviews (org_id, platform, external_id, external_url, branch, author, rating, text, language, review_at, received_at, status, is_test, imported)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ? WHERE ? IS NULL OR NOT EXISTS (SELECT 1 FROM reviews WHERE org_id = ? AND platform = ? AND external_id = ?) RETURNING id`)
    .bind(orgId, platform, externalId, input.externalUrl?.startsWith("https://") ? text(input.externalUrl, 500) : null, branch, author, rating, body, text(input.language, 8) || "tr", reviewAt, nowIso(), input.isTest ? 1 : 0, input.imported ? 1 : 0, externalId, orgId, platform, externalId).first<{ id: number }>();
  /** 0: aynı platform yorumu başka bir eşitlemede az önce kaydedildi. */
  if (!result && externalId) return 0;
  if (!result) throw new AdminHttpError(500, "Yorum kaydedilemedi.");
  // Google bağlantısı yoksa ilk yorumla birlikte bağlı sayılır (test/demo akışı); senkron sayacı artar. Kaldırılmış/hatalı bağlantının durumu korunur (T03).
  // Platform aktarımı (lib/integrations) bağlantının senkron sayacını kendisi tutar; burada yalnız test/demo yorumları için kayıt açılır.
  if (input.externalId) return result.id;
  const provider = providerOf(platform);
  const connection = await d1.prepare("SELECT id FROM integration_connections WHERE org_id = ? AND provider = ?").bind(orgId, provider).first<{ id: string }>();
  if (connection) await d1.prepare("UPDATE integration_connections SET last_sync_at = ?, sync_count = sync_count + 1 WHERE id = ?").bind(nowIso(), connection.id).run();
  else await d1.prepare("INSERT INTO integration_connections (id, org_id, provider, status, last_sync_at, error, sync_count) VALUES (?, ?, ?, 'connected', ?, NULL, 1)").bind(newId("int"), orgId, provider, nowIso()).run();
  return result.id;
}

/* ---------------------------------------------------------------- AI hakkı */

/** Paket AI yanıt hakkından düşer; hak dolduysa veya deneme bittiyse 402 döner. */
export async function consumeQuota(d1: D1Like, orgId: string, count = 1) {
  const org = await assertQuota(d1, orgId, count);
  // Koşullu artış: eşzamanlı iki işlem aynı son hakkı birlikte harcayamaz.
  const result = await d1.prepare("UPDATE organizations SET ai_used = ai_used + ?, updated_at = ? WHERE id = ? AND ai_used + ? <= ai_quota + ai_bonus").bind(count, nowIso(), orgId, count).run() as { meta?: { changes?: number } };
  if (result?.meta?.changes === 0) throw new AdminHttpError(402, "AI yanıt hakkınız doldu.");
  await quotaThresholdCrossed(d1, orgId, org.ai_used, org.ai_used + count, org.ai_quota + org.ai_bonus);
}

/** Kota düşmeden önce hak kontrolü (402). Elle taslak isteği AI çağrısından önce bunu ister: hakkı bitmiş işletme ücretli çağrı tetikleyemez. */
export async function assertQuota(d1: D1Like, orgId: string, count = 1) {
  const org = await d1.prepare("SELECT status, trial_ends_at, ai_quota, ai_bonus, ai_used FROM organizations WHERE id = ?").bind(orgId).first<{ status: string; trial_ends_at: string | null; ai_quota: number; ai_bonus: number; ai_used: number }>();
  if (!org) throw new AdminHttpError(404, "İşletme bulunamadı.");
  if (org.status === "trial" && org.trial_ends_at && new Date(org.trial_ends_at).getTime() < Date.now()) throw new AdminHttpError(402, "Deneme süreniz doldu. Devam etmek için bir paket seçin.");
  if (org.status === "suspended" || org.status === "cancelled" || org.status === "deleted") throw new AdminHttpError(402, "Aboneliğiniz etkin değil.");
  if (org.ai_used + count > org.ai_quota + org.ai_bonus) throw new AdminHttpError(402, `AI yanıt hakkınız doldu (${org.ai_used}/${org.ai_quota + org.ai_bonus}).`);
  return org;
}

/* ---------------------------------------------------------- Yayın ve durum */

const HISTORY_LIMIT = 15;
/** Taslak geçmişine kayıt ekler (en yeni sonda, en fazla 15 kayıt). */
export function withHistory(raw: string | null | undefined, entry: Omit<DraftHistoryEntry, "at">) {
  const list = json<DraftHistoryEntry[]>(raw, []);
  const last = list.at(-1);
  if (last && last.source === entry.source && last.text === entry.text) return JSON.stringify(list);
  return JSON.stringify([...list, { at: nowIso(), ...entry }].slice(-HISTORY_LIMIT));
}

export async function publishReply(d1: D1Like, orgId: string, reviewId: number, body: { text?: unknown; source?: unknown; by?: string }) {
  const review = await d1.prepare("SELECT * FROM reviews WHERE id = ? AND org_id = ?").bind(reviewId, orgId).first<ReviewRow>();
  if (!review) throw new AdminHttpError(404, "Yorum bulunamadı.");
  const reply = text(body.text, 3000);
  if (reply.length < 2) throw bad("Yanıt boş olamaz.");
  // D06: taslaktaki "[işletme dolduracak]" alanı doldurulmadan yayın yapılmaz.
  if (/\[işletme dolduracak\]/i.test(reply)) throw bad("Taslaktaki “[işletme dolduracak]” alanını doldurmadan yayınlayamazsınız.");
  // Kaynak: taslak AI çıktısıysa "ai", kullanıcı düzenlediyse (kaydedilmiş düzenleme dahil) "ai_edited", AI taslağı hiç yoksa "manual".
  const history = json<DraftHistoryEntry[]>(review.draft_history, []);
  const hadAi = Boolean(review.draft_model) || history.some((entry) => entry.source === "ai");
  const lastDraft = history.findLast((entry) => entry.source === "ai" || entry.source === "edit");
  const source = body.source === "manual" || !review.draft || !hadAi ? "manual"
    : reply === review.draft.trim() && lastDraft?.source !== "edit" ? "ai" : "ai_edited";
  const by = text(body.by, 80) || "Panel";
  const nextHistory = withHistory(review.draft_history, { source: "published", text: reply, by, note: source === "ai" ? "AI taslağı değiştirilmeden" : source === "ai_edited" ? "AI taslağı düzenlenerek" : "Manuel yanıt" });
  await d1.prepare("UPDATE reviews SET reply = ?, reply_source = ?, replied_at = ?, replied_by = ?, status = 'answered', draft_history = ?, pipeline_status = CASE WHEN pipeline_status IN ('manual','failed') THEN 'done' ELSE pipeline_status END, pipeline_note = CASE WHEN pipeline_status IN ('manual','failed') THEN 'Elle yayımlandı' ELSE pipeline_note END WHERE id = ?")
    .bind(reply, source, nowIso(), by, nextHistory, reviewId).run();
  // Onaylanan AI yanıtı motorun belleğine eklenir (otomatik yayınlar motorda eklenir); imza ayrı tutulur.
  if (source !== "manual") {
    const stored = await d1.prepare("SELECT reply_memory FROM org_settings WHERE org_id = ?").bind(orgId).first<{ reply_memory: string | null }>();
    const memory = json<EngineMemory | null>(stored?.reply_memory, null);
    await d1.prepare("UPDATE org_settings SET reply_memory = ? WHERE org_id = ?").bind(JSON.stringify(rememberReply(memory, reply.replace(/\s+—\s+[^—]+$/u, ""))), orgId).run();
  }
  return { ok: true, source };
}

/** Kullanıcının düzenlediği taslağı yayınlamadan saklar (AI çağrısı yapılmaz). */
export async function saveDraftText(d1: D1Like, orgId: string, reviewId: number, value: unknown, by = "Panel") {
  const draft = text(value, 3000);
  if (!draft) throw bad("Taslak boş olamaz.");
  const review = await d1.prepare("SELECT id, status, draft, draft_history FROM reviews WHERE id = ? AND org_id = ?").bind(reviewId, orgId).first<{ id: number; status: string; draft: string | null; draft_history: string }>();
  if (!review) throw new AdminHttpError(404, "Yorum bulunamadı.");
  if (review.draft?.trim() === draft) return { ok: true };
  await d1.prepare("UPDATE reviews SET draft = ?, draft_at = ?, draft_history = ?, status = CASE WHEN status = 'pending' THEN 'draft' ELSE status END WHERE id = ?")
    .bind(draft, nowIso(), withHistory(review.draft_history, { source: "edit", text: draft, by }), reviewId).run();
  return { ok: true };
}

/** Kullanıcı AI taslağını reddeder (Envanter §9.1); isteğe bağlı geri bildirim bir sonraki üretime talimat olarak saklanır. */
export async function rejectDraft(d1: D1Like, orgId: string, reviewId: number, body: { feedback?: unknown; by?: string }) {
  const review = await d1.prepare("SELECT id, status, draft, draft_history FROM reviews WHERE id = ? AND org_id = ?").bind(reviewId, orgId).first<{ id: number; status: string; draft: string | null; draft_history: string }>();
  if (!review) throw new AdminHttpError(404, "Yorum bulunamadı.");
  if (!review.draft) throw bad("Reddedilecek taslak yok.");
  if (review.status === "answered" || review.status === "archived") throw bad("Yanıtlanmış veya arşivlenmiş yorumun taslağı reddedilemez.");
  const feedback = text(body.feedback, 400);
  const history = withHistory(review.draft_history, { source: "rejected", text: review.draft, by: text(body.by, 80) || "Panel", note: feedback || undefined });
  await d1.prepare("UPDATE reviews SET draft = NULL, draft_confidence = NULL, quality_score = NULL, draft_history = ?, user_feedback = ?, pipeline_status = 'done', pipeline_note = ?, status = CASE WHEN status = 'draft' THEN 'pending' ELSE status END WHERE id = ?")
    .bind(history, feedback || null, feedback ? "Taslak reddedildi · geri bildirim bir sonraki üretimde kullanılacak" : "Taslak reddedildi", reviewId).run();
  return { ok: true, feedback: Boolean(feedback) };
}

/**
 * Değişiklik damgası: yorum sayısı, durumlar, hat adımları, taslak ve yanıt zamanlarından türetilir. Panel bunu sık okur,
 * yalnız damga değişince tam veriyi çeker (yeni yorum, adım ilerlemesi ve yayın sayfa yenilemeden görünür).
 */
export async function reviewStamp(d1: D1Like, orgId: string) {
  const row = await d1.prepare(`SELECT COUNT(*) AS n, MAX(received_at) AS r, MAX(pipeline_step_at) AS p, MAX(draft_at) AS d, MAX(replied_at) AS a,
    SUM(id * (CASE status WHEN 'pending' THEN 1 WHEN 'draft' THEN 2 WHEN 'manual-review' THEN 3 WHEN 'answered' THEN 5 ELSE 7 END)) AS s,
    SUM(LENGTH(COALESCE(draft, ''))) AS l, MAX(published_at) AS b, SUM(LENGTH(COALESCE(publish_state, ''))) AS q FROM reviews WHERE org_id = ?`).bind(orgId).first<Record<string, string | number | null>>();
  return { stamp: row ? Object.values(row).map((value) => value ?? "").join("|") : "" };
}

export async function setReviewStatus(d1: D1Like, orgId: string, reviewId: number, body: { status?: unknown; reason?: unknown }) {
  const status = ["pending", "manual-review", "archived"].includes(String(body.status)) ? String(body.status) : null;
  if (!status) throw bad("Durum geçersiz.");
  const review = await d1.prepare("SELECT id, draft, reply FROM reviews WHERE id = ? AND org_id = ?").bind(reviewId, orgId).first<{ id: number; draft: string | null; reply: string | null }>();
  if (!review) throw new AdminHttpError(404, "Yorum bulunamadı.");
  // Arşivden çıkan yorum önceki aşamasına döner (yanıtlı → yanıtlandı, taslaklı → taslak).
  const next = status === "pending" ? (review.reply ? "answered" : review.draft ? "draft" : "pending") : status;
  await d1.prepare("UPDATE reviews SET status = ?, archive_reason = ? WHERE id = ?").bind(next, status === "archived" ? text(body.reason, 120) || "Elle arşivlendi" : null, reviewId).run();
  return { ok: true, status: next };
}

export async function listReviews(d1: D1Like, orgId: string) {
  const rows = (await d1.prepare("SELECT * FROM reviews WHERE org_id = ? ORDER BY review_at DESC LIMIT 1500").bind(orgId).all<ReviewRow>()).results;
  return rows.map(toDto);
}

/* -------------------------------------------------------------- İçgörüler */

const INSIGHT_SCHEMA = {
  type: "object", additionalProperties: false, required: ["headline", "summary", "insights", "suggestions", "actions", "seo_keywords"],
  properties: {
    headline: { type: "string", description: "Tek cümlelik yönetici başlığı" },
    summary: { type: "string", description: "2–3 cümlelik özet" },
    insights: {
      type: "array", items: {
        type: "object", additionalProperties: false, required: ["title", "category", "why", "suggestion", "impact", "confidence", "evidence_ids"],
        properties: {
          title: { type: "string" }, category: { type: "string", enum: ["Operasyon", "Ürün", "Hizmet"] }, why: { type: "string" }, suggestion: { type: "string" },
          impact: { type: "integer", minimum: 0, maximum: 100 }, confidence: { type: "integer", minimum: 0, maximum: 100 }, evidence_ids: { type: "array", items: { type: "integer" } },
        },
      },
    },
    suggestions: {
      type: "array", items: {
        type: "object", additionalProperties: false, required: ["title", "detail", "owner", "scope", "impact", "effort", "sources"],
        properties: { title: { type: "string" }, detail: { type: "string" }, owner: { type: "string" }, scope: { type: "string" }, impact: { type: "string", enum: ["Yüksek", "Orta", "Düşük"] }, effort: { type: "string" }, sources: { type: "integer" } },
      },
    },
    actions: { type: "array", items: { type: "object", additionalProperties: false, required: ["title", "detail"], properties: { title: { type: "string" }, detail: { type: "string" } } } },
    seo_keywords: { type: "array", items: { type: "object", additionalProperties: false, required: ["keyword", "intent", "mentions"], properties: { keyword: { type: "string" }, intent: { type: "string" }, mentions: { type: "integer" } } } },
  },
};

export type InsightPayload = {
  headline: string; summary: string; period: string; branch: string; reviewCount: number;
  insights: { id: string; title: string; category: "Operasyon" | "Ürün" | "Hizmet"; why: string; suggestion: string; impact: number; confidence: number; evidence: { reviewId: number; name: string; quote: string; branch: string }[] }[];
  suggestions: { id: string; title: string; detail: string; owner: string; scope: string; impact: "Yüksek" | "Orta" | "Düşük"; effort: string; sources: number }[];
  actions: { title: string; detail: string }[];
  seoKeywords: { keyword: string; intent: string; mentions: number }[];
};

export async function generateInsights(d1: D1Like, identity: AiIdentity, orgId: string, options: { period: string; branch: string; includeSeo: boolean }) {
  const days = options.period === "7" ? 7 : options.period === "365" ? 365 : 30;
  // Panelle aynı dönem penceresi (lib/reviews/analytics.ts › periodWindow): sayılar Analizler ile eşleşir.
  const since = new Date(periodWindow(days, Date.now()).from).toISOString();
  const all = (await d1.prepare("SELECT * FROM reviews WHERE org_id = ? AND review_at >= ? AND status != 'archived' ORDER BY review_at DESC LIMIT 400").bind(orgId, since).all<ReviewRow>()).results
    .filter((row) => options.branch === "all" || row.branch === options.branch);
  if (all.length < 3) throw bad("İçgörü üretmek için seçili dönemde en az 3 yorum gerekir.");
  const org = await d1.prepare("SELECT name, sector FROM organizations WHERE id = ?").bind(orgId).first<{ name: string; sector: string }>();
  const average = all.reduce((sum, row) => sum + row.rating, 0) / all.length;
  const sample = [...all.filter((row) => row.rating <= 3).slice(0, 35), ...all.filter((row) => row.rating > 3).slice(0, 25)];
  const { data, model } = await completeJson<{ headline: string; summary: string; insights: { title: string; category: "Operasyon" | "Ürün" | "Hizmet"; why: string; suggestion: string; impact: number; confidence: number; evidence_ids: number[] }[]; suggestions: InsightPayload["suggestions"]; actions: InsightPayload["actions"]; seo_keywords: InsightPayload["seoKeywords"] }>({
    feature: "insights", effort: await effortFor("insights"), identity, schemaName: "review_insights", schema: INSIGHT_SCHEMA, maxTokens: 9000,
    system: `Sen ${org?.name ?? "işletme"} (${org?.sector ?? ""}) için itibar analisti olarak çalışan Qualytiq AI'sın. Türkçe yaz.
Yalnız verilen yorumlara dayan; sayı veya olay uydurma. 3–5 içgörü, 3–5 öneri, 3 öncelikli aksiyon üret.
Her içgörüde: neden (kanıta dayalı), öneri (somut, uygulanabilir), etki (0–100), güven (0–100) ve 2–3 kanıt yorum id'si.
Öneri sahibi bir rol olsun (ör. "Şube müdürü", "Mutfak şefi", "Pazarlama"). Kapsam şube adı veya "Tüm şubeler".
${options.includeSeo ? "seo_keywords: yorumlarda geçen ve arama görünürlüğüne katkı sağlayacak en fazla 6 anahtar kelime." : "seo_keywords: boş dizi döndür."}`,
    user: JSON.stringify({
      period_days: days, branch: options.branch, review_count: all.length, average_rating: Number(average.toFixed(2)),
      reviews: sample.map((row) => ({ id: row.id, rating: row.rating, branch: row.branch, platform: row.platform, topic: row.topic, sentiment: row.sentiment, text: row.text.slice(0, 280) })),
    }),
  });
  const byId = new Map(all.map((row) => [row.id, row]));
  const payload: InsightPayload = {
    headline: text(data.headline, 220), summary: text(data.summary, 900), period: options.period, branch: options.branch, reviewCount: all.length,
    insights: data.insights.slice(0, 6).map((item, index) => ({
      id: `ins-${index + 1}`, title: text(item.title, 140), category: item.category, why: text(item.why, 600), suggestion: text(item.suggestion, 600),
      impact: Math.max(0, Math.min(100, item.impact)), confidence: Math.max(0, Math.min(100, item.confidence)),
      evidence: item.evidence_ids.map((id) => byId.get(id)).filter((row): row is ReviewRow => Boolean(row)).slice(0, 3).map((row) => ({ reviewId: row.id, name: row.author, quote: row.text.slice(0, 220), branch: row.branch })),
    })),
    suggestions: data.suggestions.slice(0, 6).map((item, index) => ({ ...item, id: `sug-${index + 1}`, title: text(item.title, 140), detail: text(item.detail, 400) })),
    actions: data.actions.slice(0, 4).map((item) => ({ title: text(item.title, 140), detail: text(item.detail, 300) })),
    seoKeywords: options.includeSeo ? data.seo_keywords.slice(0, 6) : [],
  };
  const id = newId("ins");
  await d1.prepare("INSERT INTO ai_insights (id, org_id, period, payload, model, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(id, orgId, `${options.period}:${options.branch}`, JSON.stringify(payload), model, nowIso()).run();
  return { id, model, createdAt: nowIso(), payload };
}

export async function latestInsights(d1: D1Like, orgId: string) {
  const row = await d1.prepare("SELECT id, payload, model, created_at FROM ai_insights WHERE org_id = ? ORDER BY created_at DESC LIMIT 1").bind(orgId).first<{ id: string; payload: string; model: string; created_at: string }>();
  return row ? { id: row.id, model: row.model, createdAt: row.created_at, payload: json<InsightPayload | null>(row.payload, null) } : null;
}

/* ------------------------------------------------------------ Rapor özeti */

const REPORT_SCHEMA = {
  type: "object", additionalProperties: false, required: ["summary", "highlights", "recommendations"],
  properties: { summary: { type: "string" }, highlights: { type: "array", items: { type: "string" } }, recommendations: { type: "array", items: { type: "string" } } },
};

export async function generateReportSummary(d1: D1Like, identity: AiIdentity, orgId: string, input: { title: string; period: string; kpis: Record<string, unknown>; sections: string[] }, branches: ReadonlySet<string> | null = null) {
  const org = await d1.prepare("SELECT name, sector FROM organizations WHERE id = ?").bind(orgId).first<{ name: string; sector: string }>();
  // Şube kapsamlı kullanıcının özeti yalnız kapsamındaki şubelerin yorumlarına dayanır.
  const recent = (await d1.prepare(`SELECT rating, branch, topic, sentiment, text FROM reviews WHERE org_id = ? AND status != 'archived' ORDER BY review_at DESC LIMIT ${branches ? 400 : 40}`).bind(orgId).all<{ rating: number; branch: string; topic: string | null; sentiment: string | null; text: string }>()).results
    .filter((row) => !branches || branches.has(row.branch)).slice(0, 40);
  if (!recent.length) throw bad("Rapor özeti için henüz yorum yok.");
  const { data, model } = await completeJson<{ summary: string; highlights: string[]; recommendations: string[] }>({
    feature: "report", effort: await effortFor("report"), identity, schemaName: "report_summary", schema: REPORT_SCHEMA, maxTokens: 6000,
    system: `Sen ${org?.name ?? "işletme"} için yönetici raporu yazan Qualytiq AI'sın. Türkçe, kurumsal ve net yaz. Yalnız verilen KPI ve yorumlara dayan; sayı uydurma.
summary: 3–4 cümle. highlights: dönemin 3 öne çıkan gelişmesi. recommendations: öncelik sırasıyla 3 aksiyon.`,
    user: JSON.stringify({ report: input.title.slice(0, 120), period: input.period.slice(0, 60), kpis: input.kpis, sections: input.sections.slice(0, 20), recent_reviews: recent.map((row) => ({ ...row, text: row.text.slice(0, 200) })) }),
  });
  return { model, summary: text(data.summary, 1500), highlights: data.highlights.slice(0, 4).map((item) => text(item, 300)), recommendations: data.recommendations.slice(0, 4).map((item) => text(item, 300)) };
}

/* ------------------------------------------------------- Demo yorum üretimi */

const DEMO_SCHEMA = {
  type: "object", additionalProperties: false, required: ["reviews"],
  properties: {
    reviews: {
      type: "array", items: {
        type: "object", additionalProperties: false, required: ["author", "rating", "text", "branch", "days_ago"],
        properties: { author: { type: "string" }, rating: { type: "integer", minimum: 1, maximum: 5 }, text: { type: "string" }, branch: { type: "string" }, days_ago: { type: "integer", minimum: 0, maximum: 170 } },
      },
    },
  },
};

/** Test ve demo için gerçekçi müşteri yorumları üretir (effort none). Yorumlar Google İşletme Profili'nden gelmiş gibi kaydedilir. */
export async function generateSampleReviews(identity: AiIdentity, input: { business: string; sector: string; city: string; branches: string[]; count: number; maxDaysAgo: number; tone?: string }) {
  const { data } = await completeJson<{ reviews: { author: string; rating: number; text: string; branch: string; days_ago: number }[] }>({
    feature: "demo", effort: await effortFor("sample"), identity, schemaName: "sample_reviews", schema: DEMO_SCHEMA, maxTokens: 600 + input.count * 220,
    system: `Gerçekçi Google İşletme Profili müşteri yorumları üret. Türkçe yaz (yaklaşık her 8 yorumdan biri İngilizce olabilir).
Puan dağılımı gerçekçi olsun: çoğunluk 4–5 yıldız, bir kısmı 3, yaklaşık %20'si 1–2 yıldız. ${input.tone ? `Ağırlık: ${input.tone}.` : ""}
Konular çeşitlensin (hizmet hızı, lezzet/ürün, personel, fiyat, temizlik, rezervasyon, paket servis vb.). Az sayıda yorum ciddi şikâyet (ör. sağlık iddiası, iade talebi) içersin.
Yazar adları Türk ad + soyadının baş harfi biçiminde ("Elif K."). Uzunluk 1–5 cümle. days_ago 0–${input.maxDaysAgo} arasında dağılsın.
branch yalnız verilen şube adlarından biri olsun.`,
    user: JSON.stringify({ business: input.business, sector: input.sector, city: input.city, branches: input.branches, count: input.count }),
  });
  return data.reviews.slice(0, input.count).map((review) => ({
    ...review, branch: input.branches.includes(review.branch) ? review.branch : input.branches[0], reviewAt: new Date(Date.now() - review.days_ago * 86_400_000 - Math.floor(Math.random() * 36_000_000)).toISOString(),
  }));
}
