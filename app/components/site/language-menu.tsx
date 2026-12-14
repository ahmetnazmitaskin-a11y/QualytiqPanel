"use client";

import { lazy, Suspense, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { SUPPORTED_LANGUAGES } from "@/lib/languages";
import { DEFAULT_SITE_LOCALE, SITE_LOCALE_COOKIE, isSiteLocale, type SiteLocale } from "@/lib/site/i18n";
import { useSiteLocale, useT } from "./i18n";
import { ChevronDown, Languages } from "./icons";
import styles from "./site.module.css";

/*
 * Dil menüsü girişi (2026-12-06, performans): açılır menü (Radix DropdownMenu + konumlandırma, ~75 KB) ilk ekranda
 * yüklenmez. Tetikleyiciyle aynı görünen düğme çizilir; imleç yaklaşınca ya da odaklanınca parça önceden indirilir, ilk
 * tıklamada (ya da Enter/Boşluk/Aşağı ok) menü açık olarak yerine geçer. Davranış ve görünüm öncekiyle aynıdır.
 */

const loadPopover = () => import("./language-menu-popover");
const LanguageMenuPopover = lazy(loadPopover);
let requested = false;
const prefetch = () => { if (!requested) { requested = true; void loadPopover(); } };
const subscribeNever = () => () => {};

/** Çerezdeki dil (çeviri sağlayıcısı olmayan sayfalarda menünün doğru dili göstermesi için). */
export function readCookieLocale(): SiteLocale | null {
  const value = document.cookie.split(";").map((part) => part.trim().split("=")).find(([name]) => name === SITE_LOCALE_COOKIE)?.[1];
  return isSiteLocale(value) ? value : null;
}

type TriggerProps = { code: string; label: string; busy?: boolean } & React.ComponentPropsWithoutRef<"button">;

/** Dil menüsü tetikleyicisi (hafif girişte ve açılır menüde aynı düğme). */
export function LanguageTriggerButton({ code, label, busy, ...rest }: TriggerProps) {
  return (
    <Button type="button" variant="ghost" className={styles.langTrigger} aria-label={label} aria-busy={busy || undefined} {...rest}>
      <Languages size={17} aria-hidden="true" />
      <span>{code.slice(0, 2).toUpperCase()}</span>
      <ChevronDown size={13} weight="bold" aria-hidden="true" />
    </Button>
  );
}

export function LanguageMenu() {
  const t = useT();
  const site = useSiteLocale();
  const cookieLocale = useSyncExternalStore(subscribeNever, readCookieLocale, () => null);
  const [armed, setArmed] = useState(false);
  const locale: SiteLocale = site.active ? site.locale : cookieLocale ?? DEFAULT_SITE_LOCALE;
  const current = SUPPORTED_LANGUAGES.find((language) => language.code === locale) ?? SUPPORTED_LANGUAGES[0];
  const trigger = (
    <LanguageTriggerButton
      code={current.code}
      label={t("Arayüz dili: {language}", { language: current.nativeLabel })}
      aria-haspopup="menu"
      aria-expanded={false}
      onPointerEnter={prefetch}
      onFocus={prefetch}
      onClick={() => setArmed(true)}
      onKeyDown={(event) => { if (event.key === "ArrowDown") { event.preventDefault(); setArmed(true); } }}
    />
  );
  if (!armed) return trigger;
  return <Suspense fallback={trigger}><LanguageMenuPopover defaultOpen /></Suspense>;
}
