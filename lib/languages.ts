/* Desteklenen diller — tek kaynak.
   Kaynak: Qualytiq MDS v3.9 · 3.4.4 Language Detection §3 ve 2.8 İletişim Standartları §9
   (Türkçe, İngilizce, Almanca, Fransızca, İspanyolca, İtalyanca, Hollandaca, Japonca, Korece,
   Arapça, Brezilya Portekizcesi) ile 5.28 Dil Bazında Çok Dillilik Planı §3 (Rusça).
   Arayüz metinleri henüz çevrilmemiştir; seçim tercih olarak saklanır. Ürün, modül ve
   paket adları hiçbir dilde çevrilmez (MDS 5.28 §5). */

export const SUPPORTED_LANGUAGES = [
  { code: "tr", label: "Türkçe", nativeLabel: "Türkçe", flag: "TR", source: true },
  { code: "en", label: "İngilizce", nativeLabel: "English", flag: "GB" },
  { code: "de", label: "Almanca", nativeLabel: "Deutsch", flag: "DE" },
  { code: "fr", label: "Fransızca", nativeLabel: "Français", flag: "FR" },
  { code: "es", label: "İspanyolca", nativeLabel: "Español", flag: "ES" },
  { code: "it", label: "İtalyanca", nativeLabel: "Italiano", flag: "IT" },
  { code: "nl", label: "Hollandaca", nativeLabel: "Nederlands", flag: "NL" },
  { code: "ja", label: "Japonca", nativeLabel: "日本語", flag: "JP" },
  { code: "ko", label: "Korece", nativeLabel: "한국어", flag: "KR" },
  { code: "ar", label: "Arapça", nativeLabel: "العربية", flag: "SA", rtl: true },
  { code: "pt-BR", label: "Brezilya Portekizcesi", nativeLabel: "Português (Brasil)", flag: "BR" },
  { code: "ru", label: "Rusça", nativeLabel: "Русский", flag: "RU" },
] as const;

export type LanguageCode = (typeof SUPPORTED_LANGUAGES)[number]["code"];
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

export const LANGUAGE_CODES = SUPPORTED_LANGUAGES.map((language) => language.code) as readonly LanguageCode[];

export function isLanguageCode(value: unknown): value is LanguageCode {
  return typeof value === "string" && (LANGUAGE_CODES as readonly string[]).includes(value);
}

export function getLanguage(code: string) {
  const normalized = code.trim().toLocaleLowerCase("en-US");
  return SUPPORTED_LANGUAGES.find((language) => language.code.toLocaleLowerCase("en-US") === normalized);
}

/** Seçim listeleri için: yerel ad başta, Türkçe ad yardımcı bilgi olarak. */
export function languageOptionLabel(language: SupportedLanguage) {
  return language.code === "tr" ? language.nativeLabel : `${language.nativeLabel} · ${language.label}`;
}

/** Yalnız dil adı (ülke yazmaz; bayrak ülkeyi zaten gösterir): "İngilizce", "Portekizce". */
export function languageName(language: SupportedLanguage) {
  return language.code === "pt-BR" ? "Portekizce" : language.label;
}
