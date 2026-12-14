"use client";

import { useLiveData } from "@/lib/live-data";

/*
 * Yanıt dili profili — işletme ayarlarından (sunucu, settings.policy) okunur; Şirket ayarları › Dil ve bölge yazar.
 * Yayın kararı burada verilmez: hangi yanıtın taslak kalacağı, engelleneceği veya otomatik yayımlanacağı yalnız sunucudaki
 * karar politikasıyla (lib/reviews/policy.ts) belirlenir; Auto Reply ayarları Şirket ayarları › AI kuralları'ndadır.
 */

export type ReplyPolicy = {
  /** Yorumun dilinde yanıtla; kapalıysa her zaman varsayılan dilde yanıtlanır. */
  replyInReviewLanguage: boolean;
  /** Varsayılan yanıt dili (dili belirlenemeyen yorumlar). */
  defaultLanguage: string;
  /** İşletmenin dil profili: listede olmayan (desteklenen) dildeki yorumlar onaya düşer (D16). */
  languages: string[];
  /** Bu süreden eski yorumlar otomatik işlenmez (T06); gün. */
  maxAgeDays: number;
};

export const DEFAULT_REPLY_POLICY: ReplyPolicy = { replyInReviewLanguage: true, defaultLanguage: "tr", languages: ["tr"], maxAgeDays: 365 };

export function readReplyPolicy(settings: Record<string, unknown>): ReplyPolicy {
  const stored = (settings.policy && typeof settings.policy === "object" ? settings.policy : {}) as Partial<ReplyPolicy>;
  const merged = { ...DEFAULT_REPLY_POLICY, ...stored };
  return { ...merged, languages: Array.isArray(merged.languages) && merged.languages.length ? merged.languages : [merged.defaultLanguage] };
}

export function useReplyPolicy() {
  return readReplyPolicy(useLiveData().settings);
}
