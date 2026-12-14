import type { Metadata } from "next";
import { translate } from "./index";
import { localizedPageTitle, OG_LOCALES, type SitePageKey } from "./page-titles";
import { getRequestSiteLocale, getSiteMessages } from "./server";

/**
 * Sayfa üst verisini isteğin diline göre uyarlar (yalnız sunucu). Türkçede üst veri olduğu gibi döner. Diğer dillerde başlık
 * sayfanın o dildeki adıdır (page-titles.ts); sözlüğü olan dilde (en, de) uzun başlık ve açıklamanın çevirisi varsa o
 * kullanılır. Open Graph ve Twitter başlıkları ile Open Graph yerel ayarı da aynı dile geçer; kapak görseli değişmez.
 */
export async function localizeMetadata(key: SitePageKey, metadata: Metadata): Promise<Metadata> {
  const locale = await getRequestSiteLocale();
  const fallback = localizedPageTitle(key, locale);
  if (!fallback) return metadata;
  const messages = await getSiteMessages(locale);
  const sourceTitle = typeof metadata.title === "string" ? metadata.title : null;
  const title = sourceTitle && messages?.[sourceTitle] ? translate(messages, sourceTitle) : fallback;
  const description = typeof metadata.description === "string" && messages?.[metadata.description] ? translate(messages, metadata.description) : metadata.description;
  return {
    ...metadata,
    title,
    description,
    openGraph: metadata.openGraph ? { ...metadata.openGraph, title, description: description ?? undefined, locale: OG_LOCALES[locale] } : metadata.openGraph,
    twitter: metadata.twitter ? { ...metadata.twitter, title, description: description ?? undefined } : metadata.twitter,
  };
}
