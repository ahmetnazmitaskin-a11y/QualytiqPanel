import { headers } from "next/headers";
import { DEFAULT_SITE_LOCALE, resolveSiteLocale, type Messages, type SiteLocale } from "./index";

/** İsteğin dilini çerezden (yoksa Accept-Language'dan) okur. */
export async function getRequestSiteLocale(): Promise<SiteLocale> {
  const requestHeaders = await headers();
  return resolveSiteLocale(requestHeaders.get("cookie"), requestHeaders.get("accept-language"));
}

/** Sözlük yükleyicileri: yalnız çevirisi hazır diller. Listede olmayan dil (fr, es, …) Türkçe kaynakla açılır. */
const LOADERS: Partial<Record<SiteLocale, () => Promise<Messages>>> = {
  en: async () => (await import("./en")).EN,
  de: async () => (await import("./de")).DE,
};

/** Yalnız seçilen dilin sözlüğü yüklenir ve istemciye o gider; Türkçe kaynak dil olduğu için sözlüğü yoktur. */
export async function getSiteMessages(locale: SiteLocale): Promise<Messages | null> {
  if (locale === DEFAULT_SITE_LOCALE) return null;
  return (await LOADERS[locale]?.()) ?? null;
}
