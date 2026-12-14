/*
 * Analiz dönemlerinin tek adı: seçici, bant etiketi ve AI İçgörüler kapsamı aynı ifadeyi kullanır
 * ("Aylık" / "Son 30 gün" gibi iki ayrı dil kurulmaz). Aralıklar lib/reviews/analytics.ts › periodWindow ile hesaplanır.
 */
export const PERIOD_LABELS = { "1": "Son 24 saat", "7": "Son 7 gün", "30": "Son 30 gün", "365": "Son 12 ay" } as const;
export type PeriodValue = keyof typeof PERIOD_LABELS;

const STORAGE_KEY = "qualytiq:analytics-period";

/** Analizlerde seçilen dönem bu oturumda hatırlanır (sayfadan çıkıp dönünce sıfırlanmaz). */
export function readStoredPeriod(): PeriodValue | null {
  try {
    const value = window.sessionStorage.getItem(STORAGE_KEY);
    return value && value in PERIOD_LABELS ? value as PeriodValue : null;
  } catch {
    return null;
  }
}

export function storePeriod(value: PeriodValue) {
  try { window.sessionStorage.setItem(STORAGE_KEY, value); } catch { /* yalnız bu sayfa görünümü */ }
}

/** Dönemin takvim aralığı, ör. "21 Eyl – 20 Eki"; son 24 saat için bugünün tarihi. */
export function periodRangeLabel(from: number, to: number) {
  const format = (time: number) => new Date(time).toLocaleDateString("tr-TR", { day: "numeric", month: "short" });
  const end = to - 1;
  return format(from) === format(end) ? format(end) : `${format(from)} – ${format(end)}`;
}
