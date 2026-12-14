"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, useTransition } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { LanguageFlag } from "@/components/ui/language-flag";
import { SUPPORTED_LANGUAGES } from "@/lib/languages";
import { DEFAULT_SITE_LOCALE, SITE_LOCALE_COOKIE, isSiteLocale, isTranslatedSiteLocale, type SiteLocale } from "@/lib/site/i18n";
import { useSiteLocale, useT } from "./i18n";
import { LanguageTriggerButton, readCookieLocale } from "./language-menu";
import styles from "./site.module.css";

const subscribeNever = () => () => {};

/*
 * Dil menüsünün açılır kısmı (ayrı parça, language-menu.tsx ilk etkileşimde yükler). Arayüz dili seçici: ortak DropdownMenu, mega menüyle aynı yüzey dilinde. Bütün diller listelenir; çevirisi hazır olmayan
 * dil seçilebilir ama içerik Türkçe kalır ve menünün altında kısa not çıkar. Seçim çereze yazılır, sayfa sunucudan yeniden
 * çizilir. Çeviri sağlayıcısı olmayan sayfada (şimdilik ana sayfa dışı) seçili dil çerezden okunur.
 */
export default function LanguageMenuPopover({ defaultOpen = false }: { defaultOpen?: boolean }) {
  const t = useT();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const site = useSiteLocale();
  // Çerez dış kaynaktır: sunucuda null, istemcide okunur (hidrasyon uyumsuzluğu olmadan).
  const cookieLocale = useSyncExternalStore(subscribeNever, readCookieLocale, () => null);
  const [picked, setPicked] = useState<SiteLocale | null>(null);
  const locale: SiteLocale = site.active ? site.locale : picked ?? cookieLocale ?? DEFAULT_SITE_LOCALE;
  const current = SUPPORTED_LANGUAGES.find((language) => language.code === locale) ?? SUPPORTED_LANGUAGES[0];
  const choose = (code: string) => {
    if (!isSiteLocale(code) || code === locale) return;
    document.cookie = `${SITE_LOCALE_COOKIE}=${code}; path=/; max-age=31536000; samesite=lax`;
    setPicked(code);
    startTransition(() => router.refresh());
  };
  const note = !isTranslatedSiteLocale(locale)
    ? t("{language} çevirisi hazırlanıyor; şimdilik Türkçe.", { language: current.nativeLabel })
    : !site.active && locale !== DEFAULT_SITE_LOCALE ? t("Bu sayfa şimdilik yalnız Türkçe.") : null;
  return (
    <DropdownMenu modal={false} defaultOpen={defaultOpen}>
      <DropdownMenuTrigger asChild>
        <LanguageTriggerButton code={current.code} label={t("Arayüz dili: {language}", { language: current.nativeLabel })} busy={pending} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={20} className={styles.langMenu}>
        <DropdownMenuLabel className={styles.langLabel}>{t("Dil")}</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={locale} onValueChange={choose} className={styles.langReady}>
          {SUPPORTED_LANGUAGES.map((language) => (
            <DropdownMenuRadioItem key={language.code} value={language.code} className={styles.langItem}>
              <LanguageFlag code={language.code} native />
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        {note ? <p className={styles.langNote}>{note}</p> : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
