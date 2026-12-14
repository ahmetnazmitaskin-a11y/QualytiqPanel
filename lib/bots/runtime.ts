/*
 * Sunucu tarafı bot çalıştırıcısı — yalnız route handler'dan çağrılır.
 * OpenAI Responses API + araç döngüsü; kullanım (token) tüm turlar boyunca toplanır.
 * Responses kullanılır çünkü gpt-6-luna Chat Completions'ta araçlarla birlikte reasoning effort kabul etmez.
 */

import type { BotAction, BotChatMessage, BotChatResponse, BotDefinition, BotUsage, BotUserContext } from "./types";

/** gpt-5 ailesi "none" yerine "minimal" kabul eder (testlerde gpt-5-nano); 6.x modelleri "none" ile çalışır. */
const reasoningFor = (model: string, wanted: BotDefinition["reasoningEffort"]) => (/^gpt-5(-|$)/.test(model) && wanted === "none" ? "minimal" : wanted);

const OPENAI_URL = "https://api.openai.com/v1/responses";
const MAX_MESSAGE_CHARS = 2000;
const MAX_TOOL_RESULT_CHARS = 2400;

type OpenAiFunctionCall = { type: "function_call"; id?: string; call_id: string; name: string; arguments: string };
type OpenAiOutputItem =
  | OpenAiFunctionCall
  | { type: "message"; role: "assistant"; content: { type: string; text?: string }[] }
  | { type: string; [key: string]: unknown };
/** Responses girdisi: rol mesajları, önceki turun çıktı öğeleri (akıl yürütme ve araç çağrıları) ve araç sonuçları. */
type OpenAiInputItem =
  | { role: "system" | "developer" | "user" | "assistant"; content: string }
  | OpenAiOutputItem
  | { type: "function_call_output"; call_id: string; output: string };

type OpenAiResponse = {
  model: string;
  output?: OpenAiOutputItem[];
  usage?: {
    input_tokens: number;
    output_tokens: number;
    total_tokens: number;
    input_tokens_details?: { cached_tokens?: number };
    output_tokens_details?: { reasoning_tokens?: number };
  };
  error?: { message: string };
};

const isFunctionCall = (item: OpenAiOutputItem): item is OpenAiFunctionCall => item.type === "function_call";
const outputText = (items: OpenAiOutputItem[]) =>
  items.flatMap((item) => (item.type === "message" && Array.isArray(item.content) ? (item.content as { type: string; text?: string }[]) : []))
    .filter((part) => part.type === "output_text" && typeof part.text === "string").map((part) => part.text).join("").trim();

function parseArgs(raw: string): Record<string, unknown> {
  try {
    const value = JSON.parse(raw || "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

const LEAK = /suggest_links|\bslug\b|\bhelp:[a-z0-9-]+|\b(?:settings|billing|reviews|account|reports|branches|team|audit|analytics|integration)_[a-z_]+\b|\btarget:|\blabel:/i;

/** Araç adı veya sayfa anahtarı içeren satırları ve cümleleri kaldırır. */
export function cleanLeaks(reply: string) {
  return reply
    .split("\n")
    .filter((line) => !/^\s*(?:[-*]\s*)?(?:suggest_links|target:|label:|help:)/i.test(line))
    .map((line) => (LEAK.test(line) ? line.split(/(?<=[.!?…])\s+/).filter((sentence) => !LEAK.test(sentence)).join(" ") : line))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function runBot(options: {
  bot: BotDefinition;
  apiKey: string;
  model?: string;
  serviceTier?: "flex" | "default";
  /** Responses uyumlu uç nokta (varsayılan OpenAI; OpenRouter da aynı biçimi kabul eder). */
  endpoint?: string;
  messages: BotChatMessage[];
  context: BotUserContext;
  signal?: AbortSignal;
}): Promise<BotChatResponse> {
  const { bot, apiKey, context } = options;
  const model = options.model || bot.model;
  const started = Date.now();
  const history = options.messages
    .filter((message) => (message.role === "user" || message.role === "assistant") && typeof message.content === "string" && message.content.trim())
    .slice(-bot.maxHistory)
    // Geçmiş istemciden gelir: asistan mesajları kısaltılır ve yetki kaynağı sayılmaz (istemde de belirtilir).
    .map((message) => ({ role: message.role, content: message.content.slice(0, message.role === "assistant" ? 600 : MAX_MESSAGE_CHARS) }) as OpenAiInputItem);

  const instructions = bot.systemPrompt(context);
  const input: OpenAiInputItem[] = [...history];
  const lastUser = [...options.messages].reverse().find((message) => message.role === "user" && typeof message.content === "string" && message.content.trim());
  const lastUserText = lastUser ? lastUser.content.slice(0, MAX_MESSAGE_CHARS) : "";
  // Kritik niyet son üç kullanıcı mesajından okunur: sahte onay turundan sonra "evet" yazmak araçları açmaz.
  const intentText = options.messages.filter((message) => message.role === "user" && typeof message.content === "string").slice(-3).map((message) => message.content.slice(0, MAX_MESSAGE_CHARS)).join("\n");
  const activeTools = bot.toolsFor ? bot.toolsFor(intentText) : bot.tools;
  const tools = activeTools.map((tool) => ({ type: "function" as const, name: tool.name, description: tool.description, parameters: tool.parameters, strict: false }));
  const forceFirstTool = Boolean(lastUser && bot.requiresTool?.(lastUserText));
  let readUntrusted = false;
  const actions: BotAction[] = [];
  const autoLinks: string[] = [...(bot.linksFor?.(lastUserText) ?? [])];
  const finish = (reply: string): BotChatResponse => {
    usage.latencyMs = Date.now() - started;
    // Model araç adını, sayfa anahtarını veya bağlantı listesini metne yazarsa o satır/cümle gösterilmez.
    const cleaned = cleanLeaks(reply) || reply;
    const hasLinks = actions.some((action) => action.tool === "suggest_links");
    const linkTool = bot.tools.find((tool) => tool.name === "suggest_links");
    if (!hasLinks && linkTool && autoLinks.length) {
      const targets = Array.from(new Set(autoLinks)).slice(0, 3);
      actions.push({ tool: "suggest_links", args: { links: targets.map((target) => ({ target })) }, summary: "Otomatik yönlendirme" });
    }
    return { ok: true, reply: bot.postProcess ? bot.postProcess(cleaned) || cleaned : cleaned, actions, usage };
  };
  const usage: BotUsage = { model, serviceTier: options.serviceTier ?? bot.serviceTier ?? "default", flexFallbacks: 0, inputTokens: 0, cachedTokens: 0, outputTokens: 0, reasoningTokens: 0, totalTokens: 0, rounds: 0, toolCalls: [], latencyMs: 0 };

  for (let round = 0; round <= bot.maxToolRounds; round += 1) {
    const allowTools = round < bot.maxToolRounds;
    const request = (serviceTier: "flex" | "default") => fetch(options.endpoint ?? OPENAI_URL, {
      method: "POST",
      signal: options.signal,
      headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        instructions,
        input,
        store: false,
        include: ["reasoning.encrypted_content"],
        ...(allowTools && tools.length ? { tools, tool_choice: round === 0 && forceFirstTool ? "required" : "auto" } : {}),
        reasoning: { effort: reasoningFor(model, bot.reasoningEffort) },
        text: { verbosity: bot.verbosity },
        // Düşünme token'ları çıktı sınırına dahildir; görünür yanıtın kesilmemesi için pay eklenir.
        max_output_tokens: bot.maxOutputTokens + (bot.reasoningEffort === "none" || bot.reasoningEffort === "minimal" ? 0 : 3_000),
        ...(serviceTier === "flex" ? { service_tier: "flex" } : {}),
      }),
    });
    const tier = options.serviceTier ?? bot.serviceTier ?? "default";
    let response = await request(tier);
    // Flex kapasitesi geçici olarak yoksa (429/503) aynı isteği standart katmanla bir kez tekrarla.
    if (tier === "flex" && (response.status === 429 || response.status === 503)) {
      usage.flexFallbacks += 1;
      response = await request("default");
    }

    const data = (await response.json().catch(() => ({}))) as OpenAiResponse;
    if (!response.ok) {
      const detail = data.error?.message ?? `HTTP ${response.status}`;
      // Ham sağlayıcı hatası (kuruluş, kota ayrıntısı) kullanıcıya değil sunucu günlüğüne yazılır.
      console.warn(`[bot:${bot.id}] upstream ${response.status}: ${detail}`);
      usage.latencyMs = Date.now() - started;
      return { ok: false, code: "upstream", usage, error: response.status === 401 ? "Yapay zekâ API anahtarı geçersiz veya iptal edilmiş." : "Yapay zekâ servisi şu an yanıt vermedi; lütfen biraz sonra tekrar deneyin." };
    }

    usage.rounds += 1;
    usage.model = data.model || model;
    usage.inputTokens += data.usage?.input_tokens ?? 0;
    usage.cachedTokens += data.usage?.input_tokens_details?.cached_tokens ?? 0;
    usage.outputTokens += data.usage?.output_tokens ?? 0;
    usage.reasoningTokens += data.usage?.output_tokens_details?.reasoning_tokens ?? 0;
    usage.totalTokens += data.usage?.total_tokens ?? 0;

    const output = data.output ?? [];
    const toolCalls = output.filter(isFunctionCall);
    if (!toolCalls.length) {
      return finish(outputText(output) || (actions.length ? "Tamam, istediğiniz işlemi hazırladım." : "Şu an yanıt üretemedim, lütfen tekrar deneyin."));
    }

    // Akıl yürütme ve araç çağrısı öğeleri sonraki tura aynen verilir (store: false → şifreli akıl yürütme içeriğiyle).
    input.push(...output);
    for (const call of toolCalls) {
      const tool = activeTools.find((candidate) => candidate.name === call.name);
      const args = parseArgs(call.arguments);
      usage.toolCalls.push(call.name);
      let result: unknown;
      if (!tool) {
        result = { error: "Bilinmeyen araç." };
      } else if (tool.kind === "server") {
        try {
          result = tool.run(args, { ...context, lastMessage: lastUserText });
          // Herkese açık yorum metni okunan turda ayar değiştiren araçlar çalışmaz (yorum içeriği talimat olamaz).
          if (tool.name === "get_reviews" || tool.name === "get_ai_insights") readUntrusted = true;
          if (tool.links) autoLinks.push(...tool.links(args, result));
        } catch { result = { error: "Araç çalıştırılamadı." }; }
      } else {
        const problem = readUntrusted && ["update_profile", "update_preferences", "set_theme"].includes(tool.name) ? "Bu turda ayar değiştirilemez; kullanıcıdan ayrıca onay isteyin." : tool.validate(args);
        if (problem) {
          result = { error: problem };
        } else {
          const proposed = { tool: tool.name, args, summary: tool.summarize(args) };
          const guarded = bot.guardAction ? bot.guardAction(proposed, lastUserText) : proposed;
          const summary = guarded.summary;
          actions.push(guarded);
          result = { ok: true, note: summary };
        }
      }
      input.push({ type: "function_call_output", call_id: call.call_id, output: JSON.stringify(result).slice(0, bot.maxToolResultChars ?? MAX_TOOL_RESULT_CHARS) });
    }
    const reminder = typeof bot.afterToolsReminder === "function" ? bot.afterToolsReminder(intentText) : bot.afterToolsReminder;
    if (reminder) input.push({ role: "developer", content: reminder });
  }

  return finish("İsteğinizi tamamlayamadım; lütfen daha kısa bir soruyla tekrar deneyin.");
}
