import { ensureAdminReady } from "@/lib/admin/server/bootstrap";
import { getD1, newId, nowIso, readSecret, type D1Like } from "@/lib/admin/server/runtime";

/*
 * Qualytiq AI çekirdeği (yalnız sunucu). Sitedeki bütün AI işleri tek model kullanır: gpt-6-luna, flex katmanında
 * (standardın yarı fiyatı; kapasite yoksa istek bir kez standart katmanda tekrarlanır). Görevler yalnız reasoning effort ile ayrışır:
 *   yorum yanıtlama hattı → none / low / medium (tavan medium)
 *     hızlı yol (olumlu-basit veya metinsiz yüksek puan) → none, en fazla low
 *     standart yanıt, sınıflandırma, kalite kontrolü → low; doğallaştırma → none
 *     karmaşık yanıt (≤3★, risk, uzun veya çok konulu) → medium
 *   asistan ve destek botu → low
 *   AI İçgörüler ve rapor yönetici özeti (analiz) → high
 * Effort değerleri /admin → Ayarlar'dan değişir, ancak yukarıdaki tavanlar aşılamaz.
 * Her istek ai_requests'e kişi/işletme, model, effort ve token ayrıntısıyla yazılır (/admin → AI kullanımı).
 */

export type AiEffort = "none" | "low" | "medium" | "high";
export type AiTask = "analysis" | "reply" | "replyFast" | "replyComplex" | "quality" | "humanize" | "insights" | "report" | "sample" | "assistant";
export type AiFeature = "assistant" | "support" | "reply" | "analysis" | "quality" | "humanize" | "insights" | "report" | "demo" | "lab";
export type AiIdentity = { orgId: string | null; userId: string | null; email: string };

const OPENAI_URL = "https://api.openai.com/v1/chat/completions";
const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
export const DEFAULT_MODEL = "gpt-6-luna";
const REASONING_ALLOWANCE: Record<AiEffort, number> = { none: 0, low: 3_000, medium: 8_000, high: 16_000 };

export const DEFAULT_EFFORTS: Record<AiTask, AiEffort> = {
  analysis: "low", reply: "high", replyFast: "low", replyComplex: "high", quality: "high", humanize: "none", insights: "high", report: "high", sample: "none", assistant: "low",
};
/** Görev başına izin verilen en yüksek effort: yorum hattı medium'u, hızlı yol low'u, asistan low'u geçemez. */
const EFFORT_CAP: Record<AiTask, AiEffort> = {
  analysis: "medium", reply: "high", replyFast: "low", replyComplex: "high", quality: "high", humanize: "medium", insights: "high", report: "high", sample: "low", assistant: "low",
};
const EFFORT_ORDER: AiEffort[] = ["none", "low", "medium", "high"];
const capped = (task: AiTask, value: AiEffort) => (EFFORT_ORDER.indexOf(value) > EFFORT_ORDER.indexOf(EFFORT_CAP[task]) ? EFFORT_CAP[task] : value);
const EFFORT_KEYS: Record<AiTask, string> = {
  analysis: "ai_effort_analysis", reply: "ai_effort_reply", replyFast: "ai_effort_reply_fast", replyComplex: "ai_effort_reply_complex", quality: "ai_effort_quality",
  humanize: "ai_effort_humanize", insights: "ai_effort_insights", report: "ai_effort_report", sample: "ai_effort_sample", assistant: "ai_effort_assistant",
};

/** Varsayılan fiyatlar (USD / 1M token, standart katman). Admin ayarı modelin fiyatını geçersiz kılar. */
export const MODEL_PRICES: Record<string, { input: number; cached: number; output: number }> = {
  "gpt-6-luna": { input: 0.1, cached: 0.01, output: 0.5 },
  "gpt-5-nano": { input: 0.05, cached: 0.005, output: 0.4 },
  "gpt-5-mini": { input: 0.25, cached: 0.025, output: 2 },
};

export class AiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function db() {
  await ensureAdminReady();
  return getD1();
}

async function settings(d1: D1Like, keys: string[]) {
  const rows = (await d1.prepare(`SELECT key, value FROM system_settings WHERE key IN (${keys.map(() => "?").join(",")})`).bind(...keys).all<{ key: string; value: string }>()).results;
  return Object.fromEntries(rows.map((row) => [row.key, row.value])) as Record<string, string>;
}

const isEffort = (value: unknown): value is AiEffort => value === "none" || value === "low" || value === "medium" || value === "high";

/** Model her zaman gpt-6-luna; yalnız servis katmanı (flex / standart) ayardan okunur. */
export async function resolveModel() {
  let values: Record<string, string> = {};
  try { values = await settings(await db(), ["ai_service_tier"]); } catch { /* D1 yoksa varsayılanlar */ }
  const model = DEFAULT_MODEL;
  const serviceTier: "flex" | "default" = values.ai_service_tier === "flex" ? "flex" : "default";
  return { model, serviceTier };
}

/** Görevin reasoning effort değeri (admin ayarı, yoksa varsayılan). */
export async function effortFor(task: AiTask): Promise<AiEffort> {
  try {
    const value = (await settings(await db(), [EFFORT_KEYS[task]]))[EFFORT_KEYS[task]];
    return capped(task, isEffort(value) ? value : DEFAULT_EFFORTS[task]);
  } catch {
    return DEFAULT_EFFORTS[task];
  }
}

/** Sayısal sistem ayarı (yoksa varsayılan). */
export async function numberSetting(key: string, fallback: number) {
  try {
    const value = Number((await settings(await db(), [key]))[key]);
    return Number.isFinite(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

/** gpt-5 ailesi "none" yerine "minimal" kabul eder; 6.x modelleri "none" ile en hızlı ve ucuz çalışır. */
export function reasoningFor(model: string, wanted: AiEffort) {
  if (/^gpt-5(-|$)/.test(model) && wanted === "none") return "minimal";
  return wanted;
}

/** Tahmini maliyet (mikro USD). Flex turları yarı fiyattır. */
export async function estimateCostMicros(d1: D1Like | null, usage: { model: string; inputTokens: number; cachedTokens: number; outputTokens: number; serviceTier: string; rounds?: number; flexFallbacks?: number }) {
  let price = MODEL_PRICES[usage.model] ?? MODEL_PRICES[DEFAULT_MODEL];
  if (d1) {
    try {
      const values = await settings(d1, ["ai_model", "ai_price_input_per_mtok", "ai_price_cached_per_mtok", "ai_price_output_per_mtok"]);
      const custom = { input: Number(values.ai_price_input_per_mtok), cached: Number(values.ai_price_cached_per_mtok), output: Number(values.ai_price_output_per_mtok) };
      if (usage.model === (values.ai_model || DEFAULT_MODEL) && [custom.input, custom.cached, custom.output].every((item) => Number.isFinite(item) && item >= 0)) price = custom;
    } catch { /* varsayılan fiyat */ }
  }
  const base = Math.max(0, usage.inputTokens - usage.cachedTokens) * price.input + usage.cachedTokens * price.cached + usage.outputTokens * price.output;
  const rounds = Math.max(1, usage.rounds ?? 1);
  const factor = usage.serviceTier === "flex" ? 1 - 0.5 * (Math.max(0, rounds - (usage.flexFallbacks ?? 0)) / rounds) : 1;
  return Math.round(base * factor);
}

export async function dailyLimitReached() {
  try {
    const d1 = await db();
    const values = await settings(d1, ["ai_daily_request_limit"]);
    const limit = Number(values.ai_daily_request_limit ?? 0);
    if (!limit) return false;
    const row = await d1.prepare("SELECT COUNT(*) AS count FROM ai_requests WHERE day = ?").bind(nowIso().slice(0, 10)).first<{ count: number }>();
    return (row?.count ?? 0) >= limit;
  } catch {
    return false;
  }
}

export type UsageLog = {
  identity: AiIdentity | null;
  feature: AiFeature;
  model: string;
  serviceTier: string;
  rounds: number;
  flexFallbacks: number;
  inputTokens: number;
  cachedTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  latencyMs: number;
  status: "ok" | "error";
  errorCode?: string;
};

/** OpenAI'a giden her isteği kaydeder ve maliyeti döner; veritabanı yoksa sessizce atlanır. */
export async function recordUsage(log: UsageLog) {
  try {
    const d1 = await db();
    const cost = await estimateCostMicros(d1, log);
    const now = nowIso();
    const day = now.slice(0, 10);
    const identity = log.identity;
    await d1.prepare(`INSERT INTO ai_requests (id, created_at, day, org_id, user_id, user_email, feature, model, service_tier, rounds, input_tokens, cached_tokens, output_tokens, reasoning_tokens, cost_micros, latency_ms, status, error_code)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(newId("air"), now, day, identity?.orgId ?? null, identity?.userId ?? null, identity?.email ?? "", log.feature, log.model.slice(0, 60), log.serviceTier, log.rounds,
        log.inputTokens, log.cachedTokens, log.outputTokens, log.reasoningTokens, cost, log.latencyMs, log.status, log.errorCode ?? null).run();
    if (identity?.orgId) {
      const row = await d1.prepare("SELECT id FROM ai_usage_daily WHERE day = ? AND org_id = ?").bind(day, identity.orgId).first<{ id: number }>();
      if (row) await d1.prepare("UPDATE ai_usage_daily SET requests = requests + 1, input_tokens = input_tokens + ?, output_tokens = output_tokens + ?, cost_micros = cost_micros + ? WHERE id = ?").bind(log.inputTokens, log.outputTokens, cost, row.id).run();
      else await d1.prepare("INSERT INTO ai_usage_daily (day, org_id, requests, input_tokens, output_tokens, cost_micros) VALUES (?, ?, 1, ?, ?, ?)").bind(day, identity.orgId, log.inputTokens, log.outputTokens, cost).run();
    }
    return cost;
  } catch {
    return 0;
  }
}

type ChatUsage = { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number }; completion_tokens_details?: { reasoning_tokens?: number } };

/** Bir AI çağrısının tam izi: test laboratuvarı ve pipeline günlüğü bunu gösterir. */
export type AiTrace = {
  model: string;
  serviceTier: string;
  effort: AiEffort;
  system: string;
  user: string;
  raw: string;
  inputTokens: number;
  cachedTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  latencyMs: number;
  firstTokenMs: number | null;
  costMicros: number;
  flexFallback: boolean;
};

export type JsonRequest = {
  feature: AiFeature;
  effort: AiEffort;
  identity: AiIdentity | null;
  system: string;
  user: string;
  schemaName: string;
  schema: Record<string, unknown>;
  maxTokens?: number;
  /** Verilirse yanıt akış olarak alınır ve her parça bu fonksiyona iletilir (token token izleme). */
  onDelta?: (text: string) => void;
};

/** SSE akışını okur; metni ve kullanım bilgisini toplar. */
async function readStream(response: Response, onDelta: (text: string) => void, onFirst: () => void) {
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  let usage: ChatUsage | undefined;
  let finish: string | undefined;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const data = trimmed.slice(5).trim();
      if (data === "[DONE]") continue;
      try {
        const chunk = JSON.parse(data) as { choices?: { delta?: { content?: string | null }; finish_reason?: string | null }[]; usage?: ChatUsage };
        const delta = chunk.choices?.[0]?.delta?.content;
        if (delta) { if (!text) onFirst(); text += delta; onDelta(delta); }
        if (chunk.choices?.[0]?.finish_reason) finish = chunk.choices[0].finish_reason ?? undefined;
        if (chunk.usage) usage = chunk.usage;
      } catch { /* yarım satır: sonraki parçada tamamlanır */ }
    }
  }
  return { text, usage, finish };
}

/**
 * Yapılandırılmış JSON üretimi (Chat Completions + json_schema, strict). Şema `additionalProperties: false`
 * ve tüm alanları `required` olarak vermelidir. Sonuçla birlikte çağrının izi döner.
 */
export async function completeJson<T>(options: JsonRequest): Promise<{ data: T; model: string; trace: AiTrace }> {
  // Yanıt motoru ve Qubi gibi OpenRouter tercih edilir (tek anahtar yeter); yoksa doğrudan OpenAI.
  const openRouterKey = await readSecret("OPENROUTER_API_KEY");
  const apiKey = openRouterKey || await readSecret("OPENAI_API_KEY");
  if (!apiKey) throw new AiError(503, "Yapay zekâ API anahtarı tanımlı değil (OPENROUTER_API_KEY veya OPENAI_API_KEY).");
  if (await dailyLimitReached()) throw new AiError(429, "Günlük AI istek sınırına ulaşıldı. Lütfen daha sonra tekrar deneyin.");
  const resolved = await resolveModel();
  const model = openRouterKey && !resolved.model.includes("/") ? `openai/${resolved.model}` : resolved.model;
  // OpenRouter flex katmanı sunmaz; her zaman standart katman.
  const serviceTier: "flex" | "default" = openRouterKey ? "default" : resolved.serviceTier;
  const stream = Boolean(options.onDelta);
  const started = Date.now();
  let firstTokenMs: number | null = null;
  let flexFallbacks = 0;
  const body = (tier: "flex" | "default") => JSON.stringify({
    model,
    messages: [{ role: "system", content: options.system }, { role: "user", content: options.user }],
    response_format: { type: "json_schema", json_schema: { name: options.schemaName, schema: options.schema, strict: true } },
    ...(openRouterKey ? { reasoning: { effort: reasoningFor(model, options.effort) ?? "low" } } : { reasoning_effort: reasoningFor(model, options.effort) }),
    // Düşünme token'ları çıktı sınırına dahildir; effort arttıkça görünür çıktının kesilmemesi için pay eklenir.
    max_completion_tokens: (options.maxTokens ?? 1200) + REASONING_ALLOWANCE[options.effort],
    ...(stream ? { stream: true, stream_options: { include_usage: true } } : {}),
    ...(tier === "flex" ? { service_tier: "flex" } : {}),
  });
  const send = (tier: "flex" | "default") => fetch(openRouterKey ? OPENROUTER_URL : OPENAI_URL, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` }, body: body(tier), signal: AbortSignal.timeout(150_000) });
  const finish = async (usage: ChatUsage | undefined, status: "ok" | "error", raw: string, errorCode?: string): Promise<AiTrace> => {
    const latencyMs = Date.now() - started;
    const log = {
      identity: options.identity, feature: options.feature, model, serviceTier, rounds: 1, flexFallbacks,
      inputTokens: usage?.prompt_tokens ?? 0, cachedTokens: usage?.prompt_tokens_details?.cached_tokens ?? 0, outputTokens: usage?.completion_tokens ?? 0,
      reasoningTokens: usage?.completion_tokens_details?.reasoning_tokens ?? 0, latencyMs, status, errorCode,
    } satisfies UsageLog;
    const costMicros = await recordUsage(log);
    return { model, serviceTier, effort: options.effort, system: options.system, user: options.user, raw, inputTokens: log.inputTokens, cachedTokens: log.cachedTokens, outputTokens: log.outputTokens, reasoningTokens: log.reasoningTokens, latencyMs, firstTokenMs, costMicros, flexFallback: flexFallbacks > 0 };
  };

  let response: Response;
  try {
    response = await send(serviceTier);
    if (serviceTier === "flex" && (response.status === 429 || response.status === 503)) {
      flexFallbacks = 1;
      response = await send("default");
    }
  } catch {
    await finish(undefined, "error", "", "network");
    throw new AiError(502, "Yapay zekâ servisine ulaşılamadı.");
  }
  if (!response.ok) {
    const payload = (await response.json().catch(() => ({}))) as { error?: { message?: string }; usage?: ChatUsage };
    await finish(payload.usage, "error", "", `http_${response.status}`);
    throw new AiError(502, response.status === 401 ? "Yapay zekâ API anahtarı geçersiz." : `Yapay zekâ servisi yanıt vermedi: ${payload.error?.message ?? `HTTP ${response.status}`}`);
  }

  let content = "";
  let usage: ChatUsage | undefined;
  let finishReason: string | undefined;
  if (stream && response.body) {
    const result = await readStream(response, options.onDelta!, () => { firstTokenMs = Date.now() - started; });
    content = result.text;
    usage = result.usage;
    finishReason = result.finish;
  } else {
    const payload = (await response.json().catch(() => ({}))) as { choices?: { message?: { content?: string | null }; finish_reason?: string }[]; usage?: ChatUsage };
    content = payload.choices?.[0]?.message?.content ?? "";
    usage = payload.usage;
    finishReason = payload.choices?.[0]?.finish_reason;
  }
  try {
    const data = JSON.parse(content) as T;
    return { data, model, trace: await finish(usage, "ok", content) };
  } catch {
    await finish(usage, "error", content, finishReason === "length" ? "length" : "parse");
    throw new AiError(502, finishReason === "length" ? "Yapay zekâ yanıtı token sınırında kesildi." : "Yapay zekâ yanıtı okunamadı. Tekrar deneyin.");
  }
}
