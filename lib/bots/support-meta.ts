/**
 * Destek botunun site kabuğunda gereken hafif bilgileri (2026-12-06, performans).
 *
 * Qubi düğmesi her site sayfasında bulunur; botun tam tanımı (sistem istemi, araçlar, ana asistan) ise ~115 KB tutar ve
 * yalnız sohbet açıldığında gerekir. Kimlik, kayıt anahtarı ve önerilen sorular burada durur; `support-assistant.ts` ve
 * `client.ts` bunları buradan alır.
 */
export const SUPPORT_BOT_ID = "qualytiq-support";

/** Yardım merkezi destek sohbeti ayrı saklanır; panel sohbetiyle karışmaz. */
export const SUPPORT_CHAT_STORAGE_KEY = "qualytiq:support-chat:v1";

export const SUPPORT_SUGGESTIONS = [
  "Google İşletme Profili nasıl bağlanır?",
  "Paketler arasındaki fark ne?",
  "Yanıtlar otomatik mi yayımlanıyor?",
  "Aboneliğimi nasıl iptal ederim?",
];
