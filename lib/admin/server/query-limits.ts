/*
 * Sorgu dizesinden gelen sayısal sınırlar ve LIKE kalıbı: bağımlılıksız saf yardımcılar (tests/admin-query-limits.test.mjs).
 */

/** Sorgu değerini tam sayıya çevirir; NaN/boş ise varsayılan, ondalık aşağı yuvarlanır, [min, max] aralığına kırpılır. */
export function clampInt(raw: string | null | undefined, min: number, max: number, fallback: number) {
  if (raw === null || raw === undefined || raw.trim() === "") return fallback;
  const number = Math.floor(Number(raw));
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, number));
}

/** D1'in LIKE kalıbı sınırı 50 bayt; aşınca "pattern too complex" ile 500 dönüyordu (49+ karakterlik aramada ölçüldü). */
export const LIKE_MAX_BYTES = 50;
const utf8 = new TextEncoder();

/** İçerir araması için LIKE kalıbı; ters bölü, yüzde ve alt çizgi kaçışlanır (SQL'de ESCAPE '\' ile kullanılır).
    Kalıp 50 baytı geçmeyecek şekilde metnin başı alınır (Türkçe harf 2 bayt, kaçış 1 bayt ekler). */
export function like(value: string) {
  let inner = "";
  let bytes = 2;
  for (const char of value) {
    const piece = /[\\%_]/.test(char) ? `\\${char}` : char;
    const size = utf8.encode(piece).length;
    if (bytes + size > LIKE_MAX_BYTES) break;
    inner += piece;
    bytes += size;
  }
  return `%${inner}%`;
}

/** Düz "SELECT a.x, b.y AS z FROM …" listesinden sütun adları (boş sonuçlu CSV'ye başlık satırı yazmak için). */
export function selectColumns(select: string) {
  const list = select.replace(/^\s*SELECT\s+/i, "").split(/\s+FROM\s+/i)[0] ?? "";
  return list.split(",").map((part) => part.trim()).filter(Boolean).map((part) => part.split(/\s+AS\s+/i)[1] ?? part.split(".").pop()!);
}
