import type { HTMLAttributes } from "react";
import { getLanguage, type LanguageCode } from "@/lib/languages";
import { cn } from "@/lib/utils";
import styles from "./shared-primitives.module.css";

export type { LanguageCode };

export type LanguageFlagProps = Omit<HTMLAttributes<HTMLSpanElement>, "children"> & {
  code: LanguageCode | (string & {});
  showLabel?: boolean;
  label?: string;
  /** Etiket yerel adla mı (English) yoksa Türkçe adla mı (İngilizce) gösterilsin. */
  native?: boolean;
};

/* Bayraklar public/flags altındaki yerel SVG'lerdir (ülke seçici ile aynı set). */
/** Motorun "dil belirlenemedi" değerleri (ISO 639 "und", yer tutucu "xx" ya da boş). */
const UNKNOWN = new Set(["", "xx", "und", "unknown"]);

export function LanguageFlag({ code, showLabel = true, label, native = false, className, ...props }: LanguageFlagProps) {
  if (UNKNOWN.has(code.trim().toLowerCase())) {
    const text = label ?? "Belirlenemedi";
    return <span className={cn(styles.languageFlag, className)} aria-label={showLabel ? undefined : text} {...props}>{showLabel ? <span>{text}</span> : "—"}</span>;
  }
  const details = getLanguage(code);
  const fallback = code.trim().slice(0, 2).toLocaleUpperCase("tr-TR");
  const accessibleLabel = label ?? (details ? (native ? details.nativeLabel : details.label) : fallback);

  return (
    <span className={cn(styles.languageFlag, className)} aria-label={showLabel ? undefined : accessibleLabel} {...props}>
      <span className={cn(styles.languageGlyph, details ? undefined : styles.languageFallback)} aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element -- küçük yerel SVG; görüntü optimizasyonu gerekmez */}
        {details ? <img src={`/flags/${details.flag}.svg`} alt="" width={20} height={14} loading="lazy" decoding="async" /> : fallback}
      </span>
      {showLabel ? <span dir={details && "rtl" in details && details.rtl ? "auto" : undefined}>{accessibleLabel}</span> : null}
    </span>
  );
}
