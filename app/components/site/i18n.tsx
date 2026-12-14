"use client";

import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { getLanguage } from "@/lib/languages";
import { DEFAULT_SITE_LOCALE, translate, translateDeep, type Messages, type SiteLocale, type TranslateVars } from "@/lib/site/i18n";

/*
 * Site çeviri bağlamı: sunucu seçilen dilin sözlüğünü verir, bileşenler `useT()` ile okur. Sağlayıcı yalnız çevrilmiş
 * sayfalardadır (şimdilik ana sayfa); dışında `t` metni olduğu gibi döndürür, yani diğer sayfalar Türkçe kalır.
 */

export type Translate = ((key: string, vars?: TranslateVars) => string) & { deep: <V>(value: V) => V; locale: SiteLocale };

const SiteI18nContext = createContext<{ locale: SiteLocale; messages: Messages | null; active: boolean }>({ locale: DEFAULT_SITE_LOCALE, messages: null, active: false });

export function SiteI18nProvider({ locale, messages, children }: { locale: SiteLocale; messages: Messages | null; children: ReactNode }) {
  const value = useMemo(() => ({ locale, messages, active: true }), [locale, messages]);
  // lang içeriğin gerçek dilidir: sözlüğü olmayan dil seçildiğinde metin Türkçe kalır, lang da "tr" olur (ekran okuyucu yanlış dille okumasın).
  const contentLang = messages ? locale : DEFAULT_SITE_LOCALE;
  const info = getLanguage(locale);
  const rtl = Boolean(messages) && Boolean(info && "rtl" in info && info.rtl);
  useEffect(() => {
    document.documentElement.lang = contentLang;
    return () => { document.documentElement.lang = DEFAULT_SITE_LOCALE; };
  }, [contentLang]);
  // lang sunucuda da doğru gelsin (ekran okuyucu, heceleme, :lang() kuralları); sarmalayıcı yerleşimi etkilemez.
  return <SiteI18nContext.Provider value={value}><div lang={contentLang} dir={rtl ? "rtl" : undefined} style={{ display: "contents" }}>{children}</div></SiteI18nContext.Provider>;
}

export function useT(): Translate {
  const { locale, messages } = useContext(SiteI18nContext);
  return useMemo(() => {
    const base = (key: string, vars?: TranslateVars) => translate(messages, key, vars);
    return Object.assign(base, { deep: <V,>(value: V) => translateDeep(messages, value), locale }) as Translate;
  }, [locale, messages]);
}

/** Bu sayfa çevrilmiş mi (sağlayıcı var mı) ve etkin dil; dil menüsü için. */
export function useSiteLocale() {
  const { locale, active } = useContext(SiteI18nContext);
  return { locale, active };
}
