/*
 * Çerez onayı ve oturum kaydının ortak sözleşmesi (tarayıcı + sunucu). Onay `qualytiq.consent` anahtarıyla tarayıcıda durur;
 * sürüm değişince (ör. yeni bir kategori) bant yeniden sorulur. Oturum olayları kısa diziler hâlinde gönderilir:
 *
 *   [t, "p", yol, genişlik, yükseklik]   sayfa açıldı (t: oturum başından beri ms)
 *   [t, "m", x, y]                       imleç (pencere koordinatı, ~100 ms örnekleme)
 *   [t, "c", x, y, etiket]               tıklama; etiket öğenin kısa adı (ör. "Ücretsiz başlayın"), yazılan metin değil
 *   [t, "x", x, y]                       öfke tıklaması (aynı noktaya 1 sn içinde 3+ tıklama)
 *   [t, "s", kaydırma, belge yüksekliği] sayfa kaydırıldı
 *   [t, "r", genişlik, yükseklik]        pencere boyutu değişti
 *   [t, "v", 0 | 1]                      sekme gizlendi / göründü
 *   [t, "f", etiket]                     bir form alanına odaklanıldı (değer kaydedilmez)
 */

export const CONSENT_KEY = "qualytiq.consent";
export const CONSENT_VERSION = "2026-12-07";
export const CONSENT_DECISIONS = ["shown", "all", "none", "custom"] as const;
export type ConsentDecision = (typeof CONSENT_DECISIONS)[number];

export type ConsentState = { v: string; id: string; analytics: boolean; replay: boolean; at: string };

export const SESSION_EVENT_TYPES = ["p", "m", "c", "x", "s", "r", "v", "f"] as const;
export type SessionEventType = (typeof SESSION_EVENT_TYPES)[number];
export type SessionEvent = [number, SessionEventType, ...(string | number)[]];

export const SESSION_LIMITS = {
  /** Tek istek gövdesi (bayt). */
  body: 64 * 1024,
  /** Tek istekteki olay sayısı. */
  events: 1500,
  /** Bir oturumun en uzun süresi (ms); sonrası yeni oturumdur. */
  duration: 4 * 60 * 60 * 1000,
  /** Oturum başına parça ve toplam bayt sınırı. */
  chunks: 600,
  bytes: 3 * 1024 * 1024,
  /** Ziyaretçi başına günlük oturum sınırı. */
  dailySessions: 40,
  /** Hareketsiz kalınan süre (ms); sonrası yeni oturumdur. */
  idle: 30 * 60 * 1000,
} as const;

export const SESSION_ID = /^[a-z0-9-]{16,40}$/;
