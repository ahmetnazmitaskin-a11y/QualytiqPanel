import "./core/global.js";
import "./core/presets.js";
import "./core/policies.js";
import "./core/engine.js";
import "./core/composer.js";
import { readSecret } from "@/lib/admin/server/runtime";
import { AiError, dailyLimitReached, recordUsage, type AiFeature, type AiIdentity } from "@/lib/ai/server";
import type { OrgAiSettings } from "../server";

/*
 * Qualytiq Yanıt Motoru (qualytiq-yanit-motoru paketi, documents/yanit-motoru/). Çekirdek dosyalar (core/) paketten değiştirilmeden
 * alınmıştır ve globalThis.QPL nesnesine bağlanır; bu dosya ana sistemin kullandığı arayüzdür (paketteki entegrasyon/index.js karşılığı):
 * işletme profilini panel ayarlarından kurar, OpenRouter anahtarını sunucu sırrından okur, her model çağrısını ai_requests'e yazar ve
 * motor sonucunu sadeleştirir. Akış: Analist ∥ Yasal Denetçi → kod kuralları → Brif → Yazar → kod kilitleri (↻ onarım) →
 * Kör Denetçi ∥ Karar Verici → seçim → Son Kontrol (↻) → Karar Denetçisi → bellek.
 */

export type EngineOutcome = "AUTO" | "DRAFT_ONLY" | "HOLD_AND_ALERT" | "REMOVAL_REQUEST" | "BLOCKED";

type Usage = { input: number; cached: number; output: number; reasoning: number };
type CallOptions = { model: string; effort?: string; signal?: AbortSignal } & Record<string, unknown>;
type CallResult = { usage: Usage; effortUsed?: string; modelReturned?: string } & Record<string, unknown>;
type EngineNode = { id: string; status: string; notes: string[]; ms: number; cost: number; calls: { label: string; model: string; effort?: string; usage: Usage; cost: number; ms: number; system?: string; user?: string; parsed?: unknown }[]; output: unknown };
type EngineContext = {
  outcome: EngineOutcome; reply?: string; replyBody?: string; reasons: string[]; nodes: Record<string, EngineNode>; totalCost: number; calls: number; ms: number;
  analysis?: { language?: string; sentiment?: string; confidence?: number; umbrella_label?: string; complaints?: { category: string; neutral_label: string; severity: string }[]; praise?: { topic: string }[] };
  risk?: { codes?: string[]; reviewers?: string[]; ownerHold?: boolean };
  brief?: { reply_language?: string; safe_acknowledgement?: boolean };
  legal?: { violation?: boolean; removable?: boolean; confidence?: number; summary?: string; rules?: { section: string; policy_quote: string; review_evidence: string }[] };
  checker?: unknown; repairLog?: unknown; memory?: EngineMemory; error?: string;
};
export type EngineMemory = Record<string, unknown>;

type Qpl = {
  DEFAULTS: Record<string, unknown> & { business: Record<string, unknown>; composer: Record<string, unknown>; api: Record<string, unknown> };
  PRESET_VERSION: number;
  NODE_IDS: string[];
  POLICIES: Record<string, { reportUrl?: string }>;
  emptyMemory: () => EngineMemory;
  callLLM: (options: CallOptions) => Promise<CallResult>;
  runComposer: (input: Record<string, unknown>) => Promise<EngineContext>;
};
const QPL = (globalThis as unknown as { QPL: Qpl }).QPL;

export const ENGINE_VERSION = `yanit-motoru-${QPL.PRESET_VERSION}`;
export const emptyMemory = () => QPL.emptyMemory();
export const REMOVAL_REPORT_URL = QPL.POLICIES.google?.reportUrl ?? "";

/** Motor düğümlerinin panelde gösterilen adları (core/composer.js › NODE_IDS). */
export const ENGINE_NODE_LABELS: Record<string, string> = {
  analyst: "Analist", legal: "Yasal Denetçi", brief: "Brif (kod)", writer: "Yazar", locks: "Kod kilitleri", auditor: "Kör Denetçi", decider: "Karar Verici",
  select: "Seçim (kod)", repair: "Onarım", review: "Son Kontrol", checker: "Karar Denetçisi", stock: "Hazır yanıt", auto: "Otomatik yayın", draft: "Onay",
  blocked: "Engel", memory: "Bellek",
};
export const ENGINE_NODE_IDS = QPL.NODE_IDS;

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
/** Düz nesneleri derinlemesine birleştirir; diziler ve değerler üzerine yazılır (paketteki merge). */
function merge<T>(base: T, over: unknown): T {
  if (!over || typeof over !== "object" || Array.isArray(over)) return (over === undefined ? base : over) as T;
  const out: Record<string, unknown> = Array.isArray(base) ? ([...(base as unknown[])] as unknown as Record<string, unknown>) : { ...(base as Record<string, unknown>) };
  for (const [key, value] of Object.entries(over)) {
    const current = (base as Record<string, unknown>)?.[key];
    out[key] = value && typeof value === "object" && !Array.isArray(value) && current && typeof current === "object" ? merge(current, value) : value;
  }
  return out as T;
}

const TONES: Record<string, string> = { warm: "samimi", formal: "resmî", friendly: "arkadaşça", professional: "profesyonel", minimal: "kısa ve öz", dynamic: "enerjik", corporate: "kurumsal" };

/** İşletme profilindeki doğrulanmış bilgiler (çalışma saatleri, özel günler, hizmetler, iletişim) motorun bilgi kayıtlarına eklenir;
    AI yalnız gerektiğinde (ör. "kaçta açılıyorsunuz?") bunlara dayanır. */
function businessFacts(settings: OrgAiSettings): string[] {
  const business = settings.business ?? {};
  const facts: string[] = [];
  const hours = (business.hours ?? []).filter((item) => item && typeof item.day === "string");
  if (hours.length) facts.push(`Çalışma saatleri: ${hours.map((item) => item.open ? `${item.day} ${item.from}–${item.to}` : `${item.day} kapalı`).join(", ")}`.slice(0, 400));
  for (const holiday of (business.holidays ?? []).slice(0, 12)) {
    if (!holiday?.date || !holiday.label?.trim()) continue;
    facts.push(`Özel gün: ${holiday.label.trim()} (${holiday.date}) — ${holiday.closed ? "kapalı" : `kısa çalışma ${holiday.from ?? "10:00"}–${holiday.to ?? "16:00"}`}`);
  }
  if (business.services?.length) facts.push(`Sunulan hizmetler: ${business.services.slice(0, 20).join(", ")}`);
  const address = [business.address, business.district, business.city].filter((item) => typeof item === "string" && item.trim()).join(", ");
  if (address) facts.push(`Adres: ${address}`.slice(0, 300));
  if (business.phone?.trim()) facts.push(`Telefon: ${business.phone.trim()}`);
  return facts;
}

/** Panel ayarlarından motorun işletme profili. Paket varsayılanlarındaki örnek işletmenin bilgileri (bilgi bankası, örnekler) taşınmaz. */
export function businessProfile(org: { name: string; sector: string; city?: string | null }, branch: string, settings: OrgAiSettings) {
  const tone = settings.tone ?? {};
  const toggles = { emoji: false, signature: true, ...(settings.toggles ?? {}) };
  const signature = toggles.signature ? (tone.signature ?? "{marka} {şube} ekibi").replace("{marka}", org.name).replace("{şube}", branch).replace(/\s+/g, " ").trim() : "";
  const instructions = Object.values(settings.instructions ?? {}).filter((value) => typeof value === "string" && value.trim()).map((value) => value.trim().slice(0, 400));
  // Marka tonu › Yanıt davranışları ve Yanıt biçimi: her biri açık ya da kapalı olarak motora talimat olur.
  const flags = toggles as Record<string, boolean | undefined>;
  const behaviour = (key: string, on: string, off: string, fallback = true) => instructions.push((flags[key] ?? fallback) ? on : off);
  behaviour("thank", "Yorum için teşekkür et.", "Teşekkür kalıbı kullanma; doğrudan konuya gir.");
  behaviour("useName", "Yorumcunun adı biliniyorsa adıyla hitap et.", "Yorumcunun adını kullanma.");
  behaviour("revisit", "Uygun olduğunda müşteriyi tekrar ziyarete davet et.", "Tekrar ziyaret daveti ekleme.");
  behaviour("channel", "Olumsuz yorumlarda müşteriyi işletmenin iletişim kanalına yönlendir.", "Yanıta iletişim kanalı veya iletişim bilgisi yazma.");
  const length = settings.responses?.length;
  if (length === "short") instructions.push("Yanıt kısa olsun: en fazla 2 cümle.");
  else if (length === "medium") instructions.push("Yanıt orta uzunlukta olsun: 3–4 cümle.");
  else if (length === "long") instructions.push("Yanıt ayrıntılı olsun: 5–6 cümle; yorumdaki her konuya değin.");
  // Marka tonu › Çözüm odaklı yaklaşım açıkken işletmenin tanımladığı çözüm olumsuz yorumlarda önerilir.
  if ((toggles as Record<string, boolean>).solution !== false && tone.solutionText?.trim()) instructions.push(`Olumsuz yorumlarda önerilecek çözüm: ${tone.solutionText.trim().slice(0, 300)}`);
  const defaults = QPL.DEFAULTS.business as { bannedPhrases: string[]; languages: string[] };
  return {
    name: org.name, sector: org.sector || "işletme", city: org.city || "",
    channel: settings.business?.supportEmail || settings.business?.website || "özel mesaj",
    signature,
    tone: TONES[tone.style ?? "warm"] ?? "samimi",
    address: tone.address === "sen" ? "sen" : "siz",
    useEmoji: Boolean(toggles.emoji),
    languages: settings.policy?.languages?.length ? settings.policy.languages : defaults.languages,
    replyInReviewLanguage: settings.policy?.replyInReviewLanguage ?? true,
    bannedPhrases: [...defaults.bannedPhrases, ...(tone.avoid ?? [])],
    requiredPhrases: settings.phrases?.required ?? [],
    customInstructions: instructions.join("\n"),
    autoReplyEnabled: Boolean(settings.autoReply?.enabled && settings.autoReply?.consentAt),
    kb: [...(settings.knowledge ?? []).slice(0, 20).map((item) => [item.title, item.detail].filter(Boolean).join(": ").slice(0, 400)), ...businessFacts(settings)].map((text, index) => ({ id: `kb_${index + 1}`, text })),
    examples: [],
  };
}

export type EngineResult = {
  outcome: EngineOutcome; reply: string | null; replyBody: string | null; reasons: string[]; riskCodes: string[]; reviewers: string[]; ownerAction: boolean; safeAcknowledgement: boolean;
  legal: { violation: boolean; removable: boolean; confidence?: number; summary?: string; rules: { section: string; policy_quote: string; review_evidence: string }[] } | null;
  language: string | null; sentiment: string | null; confidence: number | null; topic: string | null; topics: string[];
  checker: unknown; repaired: boolean; cost: number; calls: number; ms: number; memory: EngineMemory; error: string | null;
  nodes: Record<string, { status: string; notes: string[]; cost: number; ms: number; calls: { label: string; model: string; effort?: string; inputTokens: number; cachedTokens: number; outputTokens: number; reasoningTokens: number; cost: number; ms: number; system?: string; user?: string; output?: unknown }[]; output: unknown }>;
  presetVersion: number;
};

function normalize(ctx: EngineContext, previous: EngineMemory, withPrompts: boolean): EngineResult {
  const analysis = ctx.analysis ?? {};
  const topics = [...new Set([...(analysis.complaints ?? []).map((item) => item.neutral_label), ...(analysis.praise ?? []).map((item) => item.topic)].filter(Boolean))].slice(0, 3);
  return {
    outcome: ctx.outcome, reply: ctx.reply || null, replyBody: ctx.replyBody || null, reasons: ctx.reasons ?? [],
    riskCodes: ctx.risk?.codes ?? [], reviewers: ctx.risk?.reviewers ?? [], ownerAction: Boolean(ctx.risk?.ownerHold), safeAcknowledgement: Boolean(ctx.brief?.safe_acknowledgement),
    legal: ctx.legal ? { violation: Boolean(ctx.legal.violation), removable: Boolean(ctx.legal.removable), confidence: ctx.legal.confidence, summary: ctx.legal.summary, rules: ctx.legal.rules ?? [] } : null,
    language: ctx.brief?.reply_language || analysis.language || null, sentiment: analysis.sentiment ?? null,
    confidence: typeof analysis.confidence === "number" ? Math.round(analysis.confidence * (analysis.confidence <= 1 ? 100 : 1)) : null,
    topic: analysis.umbrella_label || topics[0] || null, topics,
    checker: ctx.checker ?? null, repaired: Boolean(ctx.repairLog), cost: ctx.totalCost || 0, calls: ctx.calls || 0, ms: ctx.ms || 0,
    memory: ctx.memory || previous, error: ctx.error || null,
    nodes: Object.fromEntries(Object.entries(ctx.nodes ?? {}).map(([id, node]) => [id, {
      status: node.status, notes: node.notes ?? [], cost: node.cost ?? 0, ms: node.ms ?? 0, output: withPrompts ? node.output : undefined,
      calls: (node.calls ?? []).map((call) => ({ label: call.label, model: call.model, effort: call.effort, inputTokens: call.usage?.input ?? 0, cachedTokens: call.usage?.cached ?? 0, outputTokens: call.usage?.output ?? 0,
        reasoningTokens: call.usage?.reasoning ?? 0, cost: call.cost ?? 0, ms: call.ms ?? 0, ...(withPrompts ? { system: call.system, user: call.user, output: call.parsed } : {}) })),
    }])),
    presetVersion: QPL.PRESET_VERSION,
  };
}

export type RespondInput = {
  business: ReturnType<typeof businessProfile>;
  review: string;
  stars: number;
  memory?: EngineMemory | null;
  identity: AiIdentity | null;
  feature?: AiFeature;
  signal?: AbortSignal;
  /** Adım adım ilerleme: düğüm durumları (panel ve laboratuvar). */
  onProgress?: (nodes: Record<string, { status: string; notes: string[] }>) => void;
  /** Laboratuvar: istemler ve ham çıktılar sonuçta kalsın. */
  withPrompts?: boolean;
};

/** Tek yorumu motordan geçirir. Ağ, kota ve sağlayıcı hataları istisna olarak fırlar; günlük sınır AiError(429) verir. */
export async function respondToReview(input: RespondInput): Promise<EngineResult> {
  const apiKey = await readSecret("OPENROUTER_API_KEY");
  if (!apiKey) throw new AiError(503, "Yanıt motoru için OpenRouter anahtarı tanımlı değil (OPENROUTER_API_KEY).");
  const settings = clone(QPL.DEFAULTS);
  settings.business = merge(settings.business, input.business);
  // Paket önerisi: bellek yalnız yayına giden yanıtla güncellenir; taslaklar sonraki yanıtların çeşitliliğini bozmasın.
  settings.composer = { ...settings.composer, recordDrafts: false };
  settings.api = { ...settings.api, maxRetries: 15 };
  const memory = input.memory && typeof input.memory === "object" ? input.memory : QPL.emptyMemory();
  const feature = input.feature ?? "reply";
  // Her model çağrısı günlük sınırdan geçer ve ai_requests'e yazılır (maliyet ve kullanım ekranları).
  const transport = async (options: CallOptions) => {
    if (await dailyLimitReached()) throw new AiError(429, "Günlük AI istek sınırına ulaşıldı. Lütfen daha sonra tekrar deneyin.");
    const started = Date.now();
    try {
      const result = await QPL.callLLM(options);
      await recordUsage({ identity: input.identity, feature, model: options.model, serviceTier: "default", rounds: 1, flexFallbacks: 0, inputTokens: result.usage.input, cachedTokens: result.usage.cached,
        outputTokens: result.usage.output, reasoningTokens: result.usage.reasoning, latencyMs: Date.now() - started, status: "ok" });
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : "bilinmeyen hata";
      await recordUsage({ identity: input.identity, feature, model: options.model, serviceTier: "default", rounds: 1, flexFallbacks: 0, inputTokens: 0, cachedTokens: 0, outputTokens: 0, reasoningTokens: 0,
        latencyMs: Date.now() - started, status: "error", errorCode: message.slice(0, 60) });
      throw error;
    }
  };
  let last = 0;
  const onEvent = input.onProgress ? (ctx: EngineContext) => {
    const now = Date.now();
    if (now - last < 400) return;
    last = now;
    input.onProgress?.(Object.fromEntries(Object.entries(ctx.nodes ?? {}).map(([id, node]) => [id, { status: node.status, notes: node.notes ?? [] }])));
  } : undefined;
  const ctx = await QPL.runComposer({ review: input.review || "", stars: input.stars || null, settings, memory, apiKey, profile: "luna", signal: input.signal, onEvent, transport });
  if (ctx.error) throw new Error(ctx.error);
  return normalize(ctx, memory, Boolean(input.withPrompts));
}

/** Yayınlanan yanıtı işletmenin belleğine ekler (sonraki yanıtlar birbirine benzemesin). */
export function rememberReply(memory: EngineMemory | null | undefined, replyBody: string) {
  const remember = (QPL as unknown as { remember: (memory: EngineMemory, body: string, genome: unknown) => EngineMemory }).remember;
  return remember(memory && typeof memory === "object" ? memory : QPL.emptyMemory(), replyBody, null);
}

/** Sağlayıcı hesabı kaynaklı hata (kredi bitti, anahtar geçersiz): yorumun hatası değildir, yorum kuyruğa döner. */
export const isProviderAccountError = (error: unknown) => {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /(?:OpenRouter|OpenAI) (?:401|402|403)|credit|insufficient|quota|OPENROUTER_API_KEY/i.test(message);
};
