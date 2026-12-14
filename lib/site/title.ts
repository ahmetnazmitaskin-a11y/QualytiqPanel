/** Arama sonuçlarında kesilmeyen en uzun başlık (karakter). */
export const TITLE_LIMIT = 60;

/** Adaylardan sınıra sığan ilkini, hiçbiri sığmazsa en kısasını döndürür. */
export function fitTitle(...candidates: string[]): string {
  return candidates.find((title) => title.length <= TITLE_LIMIT) ?? candidates.reduce((a, b) => (b.length < a.length ? b : a));
}
