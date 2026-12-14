"use client";

/*
 * Bot altyapısının tarayıcı tarafı: bağlam üretimi, sunucu çağrısı, istemci eylemleri
 * ve sohbet geçmişinin saklanması. Sunucu kodu (runtime.ts) buradan içe aktarılmaz.
 */

import { addAccountActivity, readAccountState, writeAccountState } from "@/lib/account-store";
import { getClientId } from "@/lib/customer/client";
import { readOnboardingState } from "@/lib/onboarding-store";
import { applyQualytiqTheme } from "@/lib/theme";
import { NAVIGABLE_PAGES, PAGE_LABELS, pageKeyForPath, type BotLink } from "./pages";
import { resolveLinks } from "./tools";
import type { BotAction, BotChatMessage, BotChatResponse, BotUsage, BotUserContext } from "./types";


export function buildBotContext(page: string): BotUserContext {
  const account = readAccountState();
  const onboarding = readOnboardingState();
  const business = onboarding?.business;
  return {
    page,
    profile: { name: account.profile.name, title: account.profile.title, email: account.profile.email, phone: account.profile.phone, bio: account.profile.bio },
    preferences: {
      language: account.preferences.language, theme: account.preferences.theme, weeklyReport: account.preferences.weeklyReport,
      riskAlerts: account.preferences.riskAlerts, twoFactor: account.preferences.twoFactor,
    },
    business: business ? {
      name: business.name, sector: business.sector, website: business.website, phone: business.phone, email: business.email,
      city: business.city, country: business.country, branches: business.branches, employees: business.employees,
      description: business.description, role: "Owner (işletme sahibi)",
    } : onboarding?.invite ? { name: "Davetle katıldığı işletme", sector: "—", role: "Davetteki rol" } : { name: "Henüz işletme bilgisi yok", sector: "—", city: "İstanbul", branches: "4", role: "Owner (işletme sahibi)" },
    onboarding: onboarding ? { position: onboarding.profile.position, workType: onboarding.profile.workType, heardFrom: onboarding.profile.heardFrom, goals: onboarding.profile.goals } : null,
  };
}

export async function sendBotMessage(botId: string, messages: BotChatMessage[], context: BotUserContext, signal?: AbortSignal): Promise<BotChatResponse> {
  const response = await fetch("/api/assistant", {
    method: "POST",
    headers: { "content-type": "application/json", "x-qualytiq-client": getClientId() },
    body: JSON.stringify({ botId, messages, context }),
    signal,
  });
  try {
    return (await response.json()) as BotChatResponse;
  } catch {
    return { ok: false, code: "upstream", error: "" };
  }
}

/**
 * Sunucu hatasını kullanıcıya gösterilecek düz metne çevirir; teknik ayrıntı (anahtar adı, dosya yolu, HTTP kodu)
 * gösterilmez. `retryable` yalnız geçici hatalarda doğrudur: kullanım sınırı ve yapılandırma eksikliği tekrar denemeyle düzelmez.
 */
export function describeBotError(code: Extract<BotChatResponse, { ok: false }>["code"]): { message: string; retryable: boolean } {
  switch (code) {
    case "not_configured":
      return { message: "Qubi şu an kullanılamıyor. Sorun sürerse destek ekibine yazın.", retryable: false };
    case "limit":
      return { message: "Qubi bugünkü kullanım sınırına ulaştı. Yarın yeniden kullanabilirsiniz.", retryable: false };
    case "forbidden":
      return { message: "Bu sohbet yalnız Qualytiq panelinden kullanılabilir. Sayfayı yenileyip yeniden açın.", retryable: false };
    case "bad_request":
      return { message: "Mesajınız işlenemedi. Daha kısa yazıp yeniden gönderin.", retryable: false };
    default:
      return { message: "Qubi şu an yanıt veremedi. Biraz sonra tekrar deneyin.", retryable: true };
  }
}

export type ActionHandlers = { navigate: (url: string) => void };

/**
 * Hesap verisini değiştiren eylemler (tema, profil, kişisel tercihler) Qubi tarafından kendiliğinden uygulanmaz:
 * yanıtın altında "Onayla / Vazgeç" olarak gösterilir ve yalnız kullanıcı onaylayınca çalışır. Sayfa açma ve buton
 * önerme veri değiştirmez; onay istemez.
 */
export const CONFIRM_TOOLS = new Set(["set_theme", "update_profile", "update_preferences"]);
export const needsConfirmation = (action: BotAction) => CONFIRM_TOOLS.has(action.tool);

/** suggest_links eylemlerini yanıt altındaki butonlara çevirir; diğer eylemler ayrı uygulanır. */
export function splitBotActions(actions: BotAction[]) {
  const links: BotLink[] = [];
  const rest: BotAction[] = [];
  for (const action of actions) {
    if (action.tool === "suggest_links") links.push(...resolveLinks(action.args));
    else if (!rest.some((item) => item.tool === action.tool && JSON.stringify(item.args) === JSON.stringify(action.args))) rest.push(action);
  }
  const unique = links.filter((link, index) => links.findIndex((item) => item.href === link.href) === index).slice(0, 3);
  return { links: unique, actions: rest };
}

/** Yol için kullanıcıya gösterilecek düz Türkçe sayfa adı (ham yol veya kimlik gösterilmez). */
function pageLabel(path: string) {
  const key = pageKeyForPath(path);
  return key ? PAGE_LABELS[key] : "İlgili sayfa";
}

export type BotActionOutcome = {
  /** Kısa sonuç satırı. */
  result: string;
  /** Hesap verisini değiştiren eylemlerde önceki hali geri yükler ve yeni sonuç satırını döner. */
  undo?: () => string;
};

/** Hesap kaydını eylemden önceki haline döndürür; geri alma etkinlik kaydına işlenir. */
function restoreAccount(snapshot: ReturnType<typeof readAccountState>, label: string) {
  return () => {
    writeAccountState(addAccountActivity(snapshot, `${label} değişikliği geri alındı`, "Qualytiq AI"));
    return `${label} değişikliği geri alındı`;
  };
}

/** Eylemi uygular; kullanıcıya gösterilecek kısa sonucu ve hesap verisini değiştirdiyse geri alma işlevini döner. */
export function executeBotAction(action: BotAction, handlers: ActionHandlers): BotActionOutcome {
  const { args } = action;
  switch (action.tool) {
    case "navigate": {
      const base = NAVIGABLE_PAGES[String(args.page) as keyof typeof NAVIGABLE_PAGES] ?? "/dashboard";
      const query = typeof args.query === "string" && args.query.trim() ? `?query=${encodeURIComponent(args.query.trim())}` : "";
      handlers.navigate(base + query);
      return { result: `${pageLabel(base)} açıldı` };
    }
    case "open_review_reply":
      handlers.navigate(`/dashboard/ai?review=${Number(args.reviewId)}`);
      return { result: "Yorum AI Yanıtlar'da açıldı" };
    case "set_theme": {
      const previous = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
      const next = args.theme === "dark" ? "dark" : "light";
      void applyQualytiqTheme(next);
      return {
        result: next === "dark" ? "Koyu tema açıldı" : "Açık tema açıldı",
        undo: previous === next ? undefined : () => { void applyQualytiqTheme(previous); return "Tema değişikliği geri alındı"; },
      };
    }
    case "update_profile": {
      const account = readAccountState();
      const fields: Record<string, string> = { name: "ad soyad", title: "unvan", phone: "telefon", bio: "kısa tanıtım" };
      const patch = Object.fromEntries(Object.keys(fields).filter((key) => typeof args[key] === "string" && String(args[key]).trim()).map((key) => [key, String(args[key]).trim().slice(0, 200)]));
      const changed = Object.keys(patch).map((key) => fields[key]);
      if (!changed.length) return { result: "Profilde değişiklik yapılmadı" };
      writeAccountState(addAccountActivity({ ...account, profile: { ...account.profile, ...patch } }, "Profil Qualytiq AI ile güncellendi", changed.join(", ")));
      return { result: `Profil güncellendi: ${changed.join(", ")}`, undo: restoreAccount(account, "Profil") };
    }
    case "update_preferences": {
      const account = readAccountState();
      const preferences = { ...account.preferences };
      const notifications = { ...account.notifications, quietHours: { ...account.notifications.quietHours } };
      const changed: string[] = [];
      if (typeof args.language === "string") { preferences.language = args.language as typeof preferences.language; changed.push("dil"); }
      if (typeof args.timeZone === "string") { preferences.timeZone = args.timeZone; changed.push("saat dilimi"); }
      if (typeof args.dateFormat === "string") { preferences.dateFormat = args.dateFormat as typeof preferences.dateFormat; changed.push("tarih biçimi"); }
      if (args.timeFormat === "24" || args.timeFormat === "12") { preferences.timeFormat = args.timeFormat; changed.push("saat biçimi"); }
      if (args.digest === "off" || args.digest === "daily" || args.digest === "weekly") { notifications.digest = args.digest; preferences.weeklyReport = args.digest === "weekly"; changed.push("özet e-postası"); }
      if (typeof args.quietHours === "boolean") { notifications.quietHours.enabled = args.quietHours; changed.push("sessiz saatler"); }
      if (typeof args.riskAlerts === "boolean") {
        preferences.riskAlerts = args.riskAlerts;
        const reviews = [...notifications.channels.reviews] as [boolean, boolean, boolean];
        reviews[1] = args.riskAlerts;
        notifications.channels = { ...notifications.channels, reviews };
        changed.push("risk e-postaları");
      }
      if (!changed.length) return { result: "Tercihlerde değişiklik yapılmadı" };
      writeAccountState(addAccountActivity({ ...account, preferences, notifications }, "Tercihler Qualytiq AI ile güncellendi", changed.join(", ")));
      return { result: `Tercihler güncellendi: ${changed.join(", ")}`, undo: restoreAccount(account, "Tercih") };
    }
    case "suggest_links":
      return { result: "" };
    default:
      return { result: "Desteklenmeyen eylem atlandı" };
  }
}

/* ---------- Sohbet geçmişi ---------- */

export const ASSISTANT_STORAGE_KEY = "qualytiq:assistant:v1";

export type StoredAssistantMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  usage?: BotUsage;
  /**
   * `undoable`: bu oturumda geri alınabilir; `undone`: geri alındı. `pending`: kullanıcının onayını bekliyor
   * (hesabı değiştiren eylemler onaysız uygulanmaz); `declined`: kullanıcı vazgeçti veya onay süresi doldu.
   */
  actions?: { summary: string; result: string; undoable?: boolean; undone?: boolean; pending?: boolean; declined?: boolean }[];
  links?: BotLink[];
  error?: boolean;
  /** Geçici hatada (ağ, servis) "Tekrar dene" gösterilir; kullanım sınırı ve yapılandırma hatalarında gösterilmez. */
  retryable?: boolean;
};

export type StoredConversation = { id: string; title: string; updatedAt: string; messages: StoredAssistantMessage[] };

export { SUPPORT_CHAT_STORAGE_KEY } from "./support-meta";

export function readConversations(key = ASSISTANT_STORAGE_KEY): StoredConversation[] {
  try {
    const raw = window.localStorage.getItem(key);
    const value = raw ? JSON.parse(raw) : null;
    return Array.isArray(value?.conversations) ? value.conversations : [];
  } catch {
    return [];
  }
}

export function writeConversations(conversations: StoredConversation[], key = ASSISTANT_STORAGE_KEY) {
  try {
    window.localStorage.setItem(key, JSON.stringify({ version: 1, conversations: conversations.slice(0, 30) }));
  } catch {
    // Depolama kapalıysa sohbet yalnız bu oturumda kalır.
  }
}

/* ---------- Sohbet arşivi ----------
 * Kullanıcı yeni sohbet açtığında (veya ana sayfadan yeni soru sorduğunda) önceki sohbet görünümden
 * kalkar ama silinmez: saklama süresi dolana kadar denetim ve destek için arşivde tutulur.
 * Demo'da arşiv tarayıcıda saklanır; üretimde bu kayıt sunucu tarafındaki sohbet günlüğüdür.
 */

export const ASSISTANT_ARCHIVE_KEY = "qualytiq:assistant-archive:v1";
const ARCHIVE_LIMIT = 200;

export type ArchivedConversation = StoredConversation & { archivedAt: string; source: string };

export function archiveConversation(conversation: StoredConversation | null, source = ASSISTANT_STORAGE_KEY) {
  if (!conversation?.messages.length) return;
  try {
    const raw = window.localStorage.getItem(ASSISTANT_ARCHIVE_KEY);
    const current: ArchivedConversation[] = Array.isArray(JSON.parse(raw ?? "null")?.conversations) ? JSON.parse(raw as string).conversations : [];
    const entry: ArchivedConversation = { ...conversation, archivedAt: new Date().toISOString(), source };
    window.localStorage.setItem(ASSISTANT_ARCHIVE_KEY, JSON.stringify({ version: 1, conversations: [entry, ...current.filter((item) => item.id !== conversation.id)].slice(0, ARCHIVE_LIMIT) }));
  } catch {
    // Depolama kapalıysa arşivlenemez; görünümden kaldırma yine yapılır.
  }
}

/* ---------- Sohbet izinleri ----------
 * Qualytiq AI mesajları yurt dışındaki yapay zekâ sağlayıcısına iletilir. İlk sohbetten önce kullanıcı
 * AI Kullanım ve Şeffaflık Bildirimi'ni onaylar ve yurt dışına aktarım için açık rıza verir.
 * Rıza Hesabım > Gizlilik ve veriler'den geri alınırsa sohbet yeniden izin ister.
 */

export function hasAiChatConsent() {
  try {
    const { consents } = readAccountState();
    return Boolean(consents.transfer && consents.aiNotice);
  } catch {
    return false;
  }
}

export function grantAiChatConsent() {
  const account = readAccountState();
  const now = new Date().toISOString();
  writeAccountState(addAccountActivity({ ...account, consents: { ...account.consents, transfer: true, aiNotice: now, updatedAt: now } }, "Qualytiq AI izinleri verildi", "AI şeffaflık bildirimi · yurt dışına aktarım rızası"));
}
