/*
 * İşletmenin bölge ve biçim tercihleri (Şirket ayarları › Dil ve bölge) — tek kaynak.
 * Raporlar (önizleme ve PDF) tarih, saat ve sayıları bu tercihlerle yazar; fatura para birimi tercihi
 * faturalama taleplerine eklenir.
 */

export type OrgLocale = { dateFormat: "dd.mm.yyyy" | "mm/dd/yyyy" | "yyyy-mm-dd"; timeFormat: "24" | "12"; timeZone: string; numberFormat: "tr" | "en"; currency: BillingCurrency };

/** Paddle Billing'in desteklediği fatura para birimleri (ISO 4217). Tercih faturalama taleplerine eklenir. */
export const BILLING_CURRENCIES = [
  { code: "USD", label: "ABD doları" }, { code: "EUR", label: "Euro" }, { code: "GBP", label: "İngiliz sterlini" }, { code: "TRY", label: "Türk lirası" },
  { code: "JPY", label: "Japon yeni" }, { code: "AUD", label: "Avustralya doları" }, { code: "CAD", label: "Kanada doları" }, { code: "CHF", label: "İsviçre frangı" },
  { code: "HKD", label: "Hong Kong doları" }, { code: "SGD", label: "Singapur doları" }, { code: "SEK", label: "İsveç kronu" }, { code: "NOK", label: "Norveç kronu" },
  { code: "DKK", label: "Danimarka kronu" }, { code: "PLN", label: "Polonya zlotisi" }, { code: "CZK", label: "Çek korunası" }, { code: "HUF", label: "Macar forinti" },
  { code: "UAH", label: "Ukrayna grivnası" }, { code: "RUB", label: "Rus rublesi" }, { code: "ILS", label: "İsrail şekeli" }, { code: "INR", label: "Hindistan rupisi" },
  { code: "CNY", label: "Çin yuanı" }, { code: "KRW", label: "Güney Kore wonu" }, { code: "TWD", label: "Yeni Tayvan doları" }, { code: "THB", label: "Tayland bahtı" },
  { code: "VND", label: "Vietnam dongu" }, { code: "NZD", label: "Yeni Zelanda doları" }, { code: "ZAR", label: "Güney Afrika randı" }, { code: "BRL", label: "Brezilya reali" },
  { code: "MXN", label: "Meksika pesosu" }, { code: "ARS", label: "Arjantin pesosu" }, { code: "COP", label: "Kolombiya pesosu" },
] as const;
export type BillingCurrency = (typeof BILLING_CURRENCIES)[number]["code"];
export const isBillingCurrency = (value: unknown): value is BillingCurrency => BILLING_CURRENCIES.some((item) => item.code === value);
export const billingCurrencyLabel = (code: string) => { const item = BILLING_CURRENCIES.find((entry) => entry.code === code); return item ? `${item.label} (${item.code})` : code; };

export const DEFAULT_ORG_LOCALE: OrgLocale = { dateFormat: "dd.mm.yyyy", timeFormat: "24", timeZone: "Europe/Istanbul", numberFormat: "tr", currency: "USD" };

export function orgLocale(settings: Record<string, unknown> | undefined): OrgLocale {
  const raw = (settings?.localization ?? {}) as Record<string, unknown>;
  return {
    dateFormat: raw.dateFormat === "mm/dd/yyyy" || raw.dateFormat === "yyyy-mm-dd" ? raw.dateFormat : "dd.mm.yyyy",
    timeFormat: raw.timeFormat === "12" ? "12" : "24",
    timeZone: typeof raw.timeZone === "string" && raw.timeZone ? raw.timeZone : DEFAULT_ORG_LOCALE.timeZone,
    numberFormat: raw.numberFormat === "en" ? "en" : "tr",
    currency: isBillingCurrency(raw.currency) ? raw.currency : "USD",
  };
}

/** Takvim günü (saat dilimi uygulanır): "18.10.2026", "10/18/2026", "2026-10-18". */
export function formatOrgDate(value: Date | string, locale: OrgLocale, withTime = false) {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return String(value);
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: locale.timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date).map((part) => [part.type, part.value]));
  const day = locale.dateFormat === "mm/dd/yyyy" ? `${parts.month}/${parts.day}/${parts.year}` : locale.dateFormat === "yyyy-mm-dd" ? `${parts.year}-${parts.month}-${parts.day}` : `${parts.day}.${parts.month}.${parts.year}`;
  if (!withTime) return day;
  const hour = Number(parts.hour);
  const time = locale.timeFormat === "12" ? `${hour % 12 || 12}:${parts.minute} ${hour < 12 ? "AM" : "PM"}` : `${parts.hour}:${parts.minute}`;
  return `${day} ${time}`;
}

export function formatOrgNumber(value: number, locale: OrgLocale, digits = 0) {
  return value.toLocaleString(locale.numberFormat === "en" ? "en-US" : "tr-TR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** Yanıt süresi metni: 2 saate kadar dakika, 48 saate kadar saat, sonrası gün ("1651 dk" yerine "27,5 sa"). */
export function formatMinutes(minutes: number) {
  if (!Number.isFinite(minutes)) return "—";
  if (minutes < 120) return `${Math.round(minutes)} dk`;
  const one = (value: number) => (Math.round(value * 10) / 10).toLocaleString("tr-TR", { maximumFractionDigits: 1 });
  return minutes < 48 * 60 ? `${one(minutes / 60)} sa` : `${one(minutes / 1440)} gün`;
}
