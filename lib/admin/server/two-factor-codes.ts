/*
 * Yönetici kurtarma kodlarının saf yardımcıları (içe aktarım yok; node:test ile doğrudan sınanır).
 * Kodlar "abcd-efgh" biçiminde üretilir (lib/customer/totp recoveryCodes) ve yalnız SHA-256 özetiyle saklanır.
 */

/** Kurtarma kodu "abcd-efgh" biçimine getirilir (boşluk, büyük harf ve tire farkı tolere edilir). */
export const normalizeRecovery = (code: string) => code.toLowerCase().replace(/[^a-z2-7]/g, "").replace(/^(.{4})(.{4})$/, "$1-$2");

/** Saklanan özet listesini okur; bozuk veya beklenmeyen değerde boş liste döner. */
export function parseHashes(raw: string | null | undefined): string[] {
  try {
    const value = JSON.parse(raw ?? "[]");
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}
