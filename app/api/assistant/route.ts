import { getBot } from "@/lib/bots/registry";
import { runBot } from "@/lib/bots/runtime";
import type { BotChatRequest, BotChatResponse, BotUserContext } from "@/lib/bots/types";
import { logAiRequest } from "@/lib/customer/server";
import { toolWorkspaceFor } from "@/lib/reviews/customer-api";
import { dailyLimitReached, effortFor, resolveModel } from "@/lib/ai/server";
import { AdminHttpError } from "@/lib/admin/server/runtime";
import { reviewDb } from "@/lib/reviews/server";
import { assertSameOriginWrite, clientIpHash, readTextLimited } from "@/lib/security/request";
import { enforceRateLimit, RATE_RULES } from "@/lib/security/rate-limit";
import { verifySession } from "@/lib/security/session";

/*
 * Qualytiq AI sohbet uç noktası. OpenAI anahtarı yalnız burada, sunucuda okunur:
 * yerelde `.env.local`, Cloudflare'de `wrangler secret put OPENAI_API_KEY`.
 */

const MAX_BODY_BYTES = 48_000;

async function readSecret(name: string): Promise<string | undefined> {
  try {
    const { env } = await import("cloudflare:workers");
    const value = (env as Record<string, unknown>)[name];
    if (typeof value === "string" && value) return value;
  } catch {
    // Cloudflare çalışma zamanı dışında (ör. node testleri) process.env'e düşülür.
  }
  return typeof process !== "undefined" ? process.env[name] : undefined;
}

const json = (body: BotChatResponse, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

// Bağlam sistem talimatına girer: satır sonu, açılı ayraç ve ters tırnak atılır (sahte "SYSTEM:" satırı enjekte edilemez).
const text = (value: unknown, max = 160) => (typeof value === "string" ? value.replace(/[\r\n\u2028\u2029<>`]+/g, " ").slice(0, max) : "");

function sanitizeContext(raw: unknown): BotUserContext {
  const source = (raw && typeof raw === "object" ? raw : {}) as Record<string, Record<string, unknown> | string | null>;
  const profile = (source.profile ?? {}) as Record<string, unknown>;
  const preferences = (source.preferences ?? {}) as Record<string, unknown>;
  const business = source.business && typeof source.business === "object" ? source.business as Record<string, unknown> : null;
  const onboarding = source.onboarding && typeof source.onboarding === "object" ? source.onboarding as Record<string, unknown> : null;
  return {
    page: /^\/[\w\-/?=&.]{0,79}$/.test(String(source.page ?? "")) ? String(source.page) : "/dashboard/chat",
    profile: { name: text(profile.name, 80), title: text(profile.title, 80), email: text(profile.email, 120), phone: text(profile.phone, 40), bio: text(profile.bio, 240) },
    preferences: {
      language: text(preferences.language, 8) || "tr",
      theme: text(preferences.theme, 8) || "light",
      weeklyReport: preferences.weeklyReport === true,
      riskAlerts: preferences.riskAlerts === true,
      twoFactor: preferences.twoFactor === true,
    },
    business: business ? {
      name: text(business.name, 100), sector: text(business.sector, 80), website: text(business.website, 120), phone: text(business.phone, 40),
      email: text(business.email, 120), city: text(business.city, 60), country: text(business.country, 60), branches: text(business.branches, 20),
      employees: text(business.employees, 20), description: text(business.description, 300), role: text(business.role, 60),
    } : null,
    onboarding: onboarding ? {
      position: text(onboarding.position, 80), workType: text(onboarding.workType, 60), heardFrom: text(onboarding.heardFrom, 80),
      goals: Array.isArray(onboarding.goals) ? onboarding.goals.slice(0, 8).map((goal) => text(goal, 60)) : [],
    } : null,
  };
}

/** Destek sohbeti hesap verisi görmez: yalnız ad (hitap için), sayfa ve dil kalır. */
function supportContext(raw: unknown): BotUserContext {
  const full = sanitizeContext(raw);
  return {
    page: full.page,
    profile: { name: full.profile.name.split(" ")[0] ?? "", title: "", email: "", phone: "" },
    preferences: { language: full.preferences.language, theme: full.preferences.theme, weeklyReport: false, riskAlerts: false, twoFactor: false },
    business: null,
    onboarding: null,
  };
}

export async function POST(request: Request) {
  // Kapı (lib/security/*): yalnız kendi sitemizden; IP başına saatlik sınır (maliyet kötüye kullanımına karşı; oturumsuz 40, oturumlu 200); işletme verisi
  // ancak istemci anahtarı oturum çereziyle doğrulanınca araçlara verilir.
  try { assertSameOriginWrite(request); } catch {
    return json({ ok: false, code: "forbidden", error: "Bu uç nokta yalnız Qualytiq panelinden kullanılabilir." }, 403);
  }
  let clientId: string | null = null;
  try {
    const d1 = await reviewDb();
    const header = request.headers.get("x-qualytiq-client");
    if (header && (await verifySession(d1, request, header)) === "ok") clientId = header;
    // Oturumlu panel kullanıcısının sınırı daha geniştir (aynı ofis IP'sini paylaşan ekipler).
    await enforceRateLimit(d1, `assistant:ip:${await clientIpHash(request)}${clientId ? ":session" : ""}`, clientId ? RATE_RULES.assistantSession : RATE_RULES.assistant);
  } catch (error) {
    if (error instanceof AdminHttpError && error.status === 429) return json({ ok: false, code: "limit", error: error.message }, 429);
    // Veritabanı yoksa (yerel Node sunucusu) destek botu oturumsuz çalışmaya devam eder.
  }

  const raw = await readTextLimited(request, MAX_BODY_BYTES);
  if (raw === null) return json({ ok: false, code: "bad_request", error: "Mesaj çok uzun." }, 413);

  let body: Partial<BotChatRequest>;
  try { body = JSON.parse(raw); } catch { return json({ ok: false, code: "bad_request", error: "Geçersiz istek." }, 400); }
  if (!Array.isArray(body.messages) || !body.messages.length) return json({ ok: false, code: "bad_request", error: "Mesaj bulunamadı." }, 400);

  // Şimdilik OpenRouter (Responses uyumlu uç nokta) tercih edilir; anahtarı yoksa doğrudan OpenAI.
  const openRouterKey = await readSecret("OPENROUTER_API_KEY");
  const apiKey = openRouterKey || await readSecret("OPENAI_API_KEY");
  if (!apiKey) return json({ ok: false, code: "not_configured", error: "Yapay zekâ API anahtarı tanımlı değil (.env.local → OPENROUTER_API_KEY)." }, 503);

  if (await dailyLimitReached()) return json({ ok: false, code: "limit", error: "Qualytiq AI bugün yoğun; günlük istek sınırına ulaşıldı. Lütfen daha sonra tekrar deneyin." }, 429);

  const bot = getBot(body.botId);
  if (!bot) return json({ ok: false, code: "bad_request", error: "Geçersiz asistan." }, 400);
  // Sohbet botları (asistan ve destek) tek modeli (gpt-6-luna) flex katmanında low effort ile kullanır.
  const resolved = await resolveModel();
  const model = openRouterKey && !resolved.model.includes("/") ? `openai/${resolved.model}` : resolved.model;
  const serviceTier = openRouterKey ? "default" as const : resolved.serviceTier;
  const endpoint = openRouterKey ? "https://openrouter.ai/api/v1/responses" : undefined;
  const reasoningEffort = await effortFor("assistant");
  try {
    const context = bot.contextScope === "support" ? supportContext(body.context) : sanitizeContext(body.context);
    // Panel asistanı işletmenin kendi verisini okur (destek botu hesap verisi görmez).
    if (bot.contextScope !== "support") context.workspace = clientId ? await toolWorkspaceFor(clientId) : undefined;
    const result = await runBot({ bot: { ...bot, reasoningEffort }, apiKey, model, serviceTier, endpoint, messages: body.messages, context, signal: request.signal });
    // Destek botu dahil OpenAI'a giden her istek maliyetiyle kaydedilir (/admin → AI kullanımı).
    if (result.usage) {
      const { usage } = result;
      await logAiRequest({
        clientId: clientId ?? undefined, feature: bot.contextScope === "support" ? "support" : "assistant",
        model: usage.model, serviceTier: usage.serviceTier, rounds: usage.rounds, flexFallbacks: usage.flexFallbacks, inputTokens: usage.inputTokens, cachedTokens: usage.cachedTokens,
        outputTokens: usage.outputTokens, reasoningTokens: usage.reasoningTokens, latencyMs: usage.latencyMs, status: result.ok ? "ok" : "error", errorCode: result.ok ? undefined : result.code,
      });
    }
    return json(result, result.ok ? 200 : 502);
  } catch {
    return json({ ok: false, code: "upstream", error: "Yapay zekâ servisine ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin." }, 502);
  }
}
