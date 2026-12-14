/*
 * Qualytiq bot altyapısı — ortak tipler.
 * Yeni bir bot eklemek için lib/bots/README.md dosyasına bakın.
 */

export type JsonSchema = {
  type: "object";
  properties: Record<string, unknown>;
  required?: string[];
  additionalProperties?: boolean;
};

/** Botun gördüğü, tarayıcıdan gelen sıkıştırılmış kullanıcı bağlamı. */
export type BotUserContext = {
  page: string;
  profile: { name: string; title: string; email: string; phone: string; bio?: string };
  preferences: { language: string; theme: string; weeklyReport: boolean; riskAlerts: boolean; twoFactor: boolean };
  business: {
    name: string;
    sector: string;
    website?: string;
    phone?: string;
    email?: string;
    city?: string;
    country?: string;
    branches?: string;
    employees?: string;
    description?: string;
    role?: string;
  } | null;
  onboarding?: { position?: string; workType?: string; heardFrom?: string; goals?: string[] } | null;
  /** Sunucunun eklediği son kullanıcı mesajı (araçlar kullanıcının kendi ifadesiyle de arayabilsin). */
  lastMessage?: string;
  /** Sunucunun istek başına yüklediği işletme verisi (yalnız araçlar okur; istemciden gelmez, modele gönderilmez). */
  workspace?: ToolWorkspace;
};

export type ToolWorkspace = {
  reviews: { id: number; name: string; branch: string; platform: string; rating: number; age: string; status: string; priority: string; sentiment: string; text: string; reviewAt?: string; topic?: string | null }[];
  platformStats: { name: string; score: number; delta: number; volume: number; response: number; topic: string }[];
  branchStats: { name: string; region: string; score: number; delta: number; volume: number; responseMinutes: number; satisfaction: number; risk: number; issue: string; manager: string }[];
  insights: { title: string; why: string; suggestion: string; impact: number; confidence: number }[];
  risks: { severity: string; category: string; excerpt: string; branch: string; reviewId: number; status: string }[];
  suggestions: { title: string; detail: string; impact: string }[];
  usage: { label: string; used: number; limit: number | null; extra?: number; note?: string }[];
};

/** Sunucuda çalışan, veri okuyan araç. Sonucu modele geri verilir. */
export type ServerTool = {
  kind: "server";
  name: string;
  description: string;
  parameters: JsonSchema;
  run: (args: Record<string, unknown>, context: BotUserContext) => unknown;
  /** Sonuca göre yanıt altına otomatik eklenecek buton hedefleri (sayfa anahtarı veya help:<slug>). */
  links?: (args: Record<string, unknown>, result: unknown) => string[];
};

/**
 * Tarayıcıda çalışan eylem aracı (sayfaya git, tema değiştir, profil güncelle…).
 * Sunucu yalnız eylemi doğrular ve istemciye iletir; modele kısa bir onay döner.
 */
export type ClientTool = {
  kind: "client";
  name: string;
  description: string;
  parameters: JsonSchema;
  /** Argümanları doğrular; geçersizse hata metni döner. */
  validate: (args: Record<string, unknown>) => string | null;
  /** Modele dönecek kısa özet (token tasarrufu için tek satır). */
  summarize: (args: Record<string, unknown>) => string;
};

export type BotTool = ServerTool | ClientTool;

export type BotDefinition = {
  id: string;
  name: string;
  description: string;
  /** Ortam değişkeniyle ezilebilir varsayılan model. */
  model: string;
  /** Modele giden geçmiş mesaj sayısı üst sınırı (token tasarrufu). */
  maxHistory: number;
  /** Tek yanıttaki çıktı (akıl yürütme dahil) token üst sınırı. */
  maxOutputTokens: number;
  /** Araç çağrısı döngüsü üst sınırı. */
  maxToolRounds: number;
  /** gpt-6-luna Chat Completions'da araç çağrısını yalnız "none" ile destekler. */
  reasoningEffort: "none" | "minimal" | "low" | "medium" | "high";
  /**
   * OpenAI işlem katmanı. "flex" Standard'ın yarı fiyatıdır ve anlık yanıt verir (Batch API 24 saate kadar
   * geciktirdiği için canlı sohbette kullanılamaz). Flex kapasitesi yoksa runtime bir kez standart katmanla dener.
   */
  serviceTier?: "flex" | "default";
  verbosity: "low" | "medium" | "high";
  systemPrompt: (context: BotUserContext) => string;
  /**
   * İsteğe bağlı niyet yönlendirici: son kullanıcı mesajı veri/eylem istiyorsa true döner ve
   * ilk turda araç çağrısı zorunlu olur. Düşük akıl yürütme seviyesinde token tasarrufu sağlar.
   */
  requiresTool?: (message: string) => boolean;
  /** Araç sonuçlarından sonra modele eklenen kısa üslup hatırlatması (küçük modeller son talimatı daha iyi izler). */
  afterToolsReminder?: string | ((lastUserMessage: string) => string);
  /** İstemci eylemini uygulamadan önce denetler; ör. açık talep yoksa sayfa geçişini butona çevirir. */
  guardAction?: (action: BotAction, lastUserMessage: string) => BotAction;
  /** Mesaja göre modele sunulacak araçlar (niyet dışı araçlar hiç gösterilmez). */
  toolsFor?: (lastUserMessage: string) => BotTool[];
  /** Mesaja göre her zaman öne eklenen buton hedefleri. */
  linksFor?: (lastUserMessage: string) => string[];
  /** Son yanıta uygulanan deterministik temizlik (ör. istenmeyen kapanış teklifleri). */
  postProcess?: (reply: string) => string;
  tools: BotTool[];
  suggestions: string[];
  /** Henüz yorum yokken (platform bağlanmamış) gösterilen kurulum soruları; yoksa suggestions kullanılır. */
  setupSuggestions?: string[];
  /** support: sunucu kullanıcı bağlamını (profil, işletme, tercih) botta hiç göstermez. */
  contextScope?: "full" | "support";
  /** Araç sonucunun modele giden en fazla karakteri (varsayılan 2.400). */
  maxToolResultChars?: number;
};

export type BotAction = { tool: string; args: Record<string, unknown>; summary: string };

export type BotUsage = {
  model: string;
  serviceTier: "flex" | "default";
  flexFallbacks: number;
  inputTokens: number;
  cachedTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  totalTokens: number;
  rounds: number;
  toolCalls: string[];
  latencyMs: number;
};

export type BotChatMessage = { role: "user" | "assistant"; content: string };

export type BotChatRequest = { botId: string; messages: BotChatMessage[]; context: BotUserContext; clientId?: string };

export type BotChatResponse =
  | { ok: true; reply: string; actions: BotAction[]; usage: BotUsage }
  | { ok: false; error: string; code: "not_configured" | "bad_request" | "upstream" | "forbidden" | "limit"; usage?: BotUsage };
