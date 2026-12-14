/*
 * Site içi dönüş yolu (?next=, ?from=): yalnız aynı kökene çözülen göreli yol kabul edilir. "//evil.com" ve tarayıcıların "//"
 * gibi okuduğu "/\evil.com" (ters bölü) açık yönlendirme olur; adres sahte bir kökenle çözülüp kökeni değişmediyse yol döner.
 */
const BASE = "https://qualytiq.invalid";

export function safeLocalPath(value: unknown, fallback: string): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || [...value].some((char) => char === "\\" || char.charCodeAt(0) < 32)) return fallback;
  try {
    const url = new URL(value, BASE);
    return url.origin === BASE ? `${url.pathname}${url.search}${url.hash}` : fallback;
  } catch {
    return fallback;
  }
}
