/*
 * Tanıtım sitesinin dil altyapısı (sunucu ve istemci ortak). Kaynak dil Türkçedir ve anahtar Türkçe metnin kendisidir
 * (gettext düzeni): sözlükte karşılığı olmayan metin Türkçe kalır, böylece eksik çeviri sayfayı bozmaz. Seçim
 * `qualytiq-site-locale` çerezinde tutulur; çerez yoksa tarayıcının Accept-Language başlığına bakılır.
 */

/** Menüdeki bütün diller (lib/languages ile aynı set). Sözlüğü olmayan dil seçilebilir; içerik Türkçe kalır. */
export const SITE_LOCALES = ["tr", "en", "de", "fr", "es", "it", "nl", "ja", "ko", "ar", "pt-BR", "ru"] as const;
export type SiteLocale = (typeof SITE_LOCALES)[number];
/** Çevirisi hazır diller (Türkçe kaynak + sözlüğü olanlar). Yeni çeviri eklenince buraya ve server.ts'e eklenir. */
export const TRANSLATED_SITE_LOCALES: readonly SiteLocale[] = ["tr", "en", "de"];
export const isTranslatedSiteLocale = (locale: SiteLocale) => TRANSLATED_SITE_LOCALES.includes(locale);
export const DEFAULT_SITE_LOCALE: SiteLocale = "tr";
export const SITE_LOCALE_COOKIE = "qualytiq-site-locale";
/** Türkçe kaynak metin → çeviri. */
export type Messages = Readonly<Record<string, string>>;
export type TranslateVars = Record<string, string | number>;

export function isSiteLocale(value: unknown): value is SiteLocale {
  return typeof value === "string" && (SITE_LOCALES as readonly string[]).includes(value);
}

/** Çerez başlığı ve Accept-Language'dan dil seçer; tanınmayan her durumda Türkçe. */
export function resolveSiteLocale(cookieHeader: string | null | undefined, acceptLanguage: string | null | undefined): SiteLocale {
  const cookie = cookieHeader?.split(";").map((part) => part.trim().split("=")).find(([name]) => name === SITE_LOCALE_COOKIE)?.[1];
  if (isSiteLocale(cookie)) return cookie;
  // Tam etiket (pt-BR) önce, sonra dil öneki (pt → pt-BR, en-US → en). Büyük/küçük harf duyarsız.
  const match = (tag: string): SiteLocale | undefined => {
    const lower = tag.toLowerCase();
    return SITE_LOCALES.find((locale) => locale.toLowerCase() === lower) ?? SITE_LOCALES.find((locale) => locale.slice(0, 2) === lower.slice(0, 2));
  };
  const preferred = acceptLanguage
    ?.split(",")
    .map((part) => { const [tag, q] = part.trim().split(";q="); return { locale: match(tag.trim()), q: q ? Number(q) : 1 }; })
    .filter((entry) => entry.locale && entry.q > 0)
    .sort((a, b) => b.q - a.q)[0];
  return preferred?.locale ?? DEFAULT_SITE_LOCALE;
}

export function translate(messages: Messages | null, key: string, vars?: TranslateVars) {
  const text = messages?.[key] ?? key;
  return vars ? text.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match)) : text;
}

/** Düz nesne ve dizilerdeki her metin değerini sözlükten çevirir (içerik verisi için); diğer değerler olduğu gibi kalır. */
export function translateDeep<V>(messages: Messages | null, value: V): V {
  if (!messages) return value;
  if (typeof value === "string") return (messages[value] ?? value) as V;
  if (Array.isArray(value)) return value.map((item) => translateDeep(messages, item)) as V;
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, translateDeep(messages, item)])) as V;
  }
  return value;
}
