/*
 * Ödeme ekranlarındaki vergi satırı (2026-12-11, kullanıcı kararı). Oran fatura ülkesine göre seçilir; oranlar D1'de
 * `tax_rates` tablosundadır ve /admin › Vergiler'den düzenlenir. Türkiye, Almanya ve ABD varsayılan olarak tanımlıdır.
 * Tutar tahminidir: kart ödemelerinde kesin vergiyi satıcı kaydı (Paddle) hesaplar ve faturaya yazar.
 */

export type TaxRate = { country: string; name: string; label: string; rate: number; active: boolean };

/** Tablo okunamazsa kullanılan varsayılanlar (migrasyon 0032 ile aynı). ABD'de satış vergisi eyalete göre değişir; varsayılan 0. */
export const DEFAULT_TAX_RATES: TaxRate[] = [
  { country: "TR", name: "Türkiye", label: "KDV", rate: 20, active: true },
  { country: "DE", name: "Almanya", label: "USt.", rate: 19, active: true },
  { country: "US", name: "ABD", label: "Sales tax", rate: 0, active: true },
];

export type TaxLine = { country: string; label: string; rate: number; subtotal: number; tax: number; total: number; known: boolean };

const round = (value: number) => Math.round(value * 100) / 100;

/** Tutara ülke vergisini ekler. Tanımsız ülkede vergi 0 ve `known: false` döner (ekranda "ödeme adımında hesaplanır" yazılır). */
export function applyTax(amount: number, country: string | undefined, rates: readonly TaxRate[]): TaxLine {
  const code = (country ?? "").toUpperCase();
  const match = rates.find((item) => item.active && item.country === code);
  const rate = match?.rate ?? 0;
  const tax = round(amount * rate / 100);
  return { country: code, label: match?.label ?? "Vergi", rate, subtotal: round(amount), tax, total: round(amount + tax), known: Boolean(match) };
}

/** Ekrandaki vergi satırının etiketi: "KDV %20". */
export const taxLabel = (line: TaxLine) => (line.known ? `${line.label} %${line.rate.toLocaleString("tr-TR")}` : "Vergi");
