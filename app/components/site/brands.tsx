/* eslint-disable @next/next/no-img-element -- küçük vektör logolar; görsel optimizasyonu gerekmez. */
import { BrandLogo, brandForName } from "@/components/ui/brand-logo";

/*
 * Tanıtım sitesine özel marka işaretleri. Ödeme ve iş ortağı logoları markaların orijinal çizimleridir (Wikimedia Commons); küçük Hotels.com işareti simple-icons (CC0); Booking.com
 * işareti markanın mavi kare "B." biçiminin sadeleştirilmiş çizimidir. Diğer platformlar paneldeki BrandLogo'dan gelir.
 * Logolar yalnız bağlantı ve ödeme yöntemlerini tanıtmak için kullanılır; markalar sahiplerine aittir. Dekoratiftir.
 */

const PAYMENTS = {
  visa: { label: "Visa", src: "/brand/payments/visa.svg" },
  mastercard: { label: "Mastercard", src: "/brand/payments/mastercard.svg" },
  amex: { label: "American Express", src: "/brand/payments/amex.svg" },
  paypal: { label: "PayPal", src: "/brand/payments/paypal.svg" },
  applepay: { label: "Apple Pay", src: "/brand/payments/applepay.svg" },
  googlepay: { label: "Google Pay", src: "/brand/payments/googlepay.svg" }
} as const;

export type PaymentKey = keyof typeof PAYMENTS;
export const PAYMENT_METHODS = Object.entries(PAYMENTS).map(([key, value]) => ({ key: key as PaymentKey, label: value.label }));

/** Ödeme yönteminin orijinal, çok renkli logosu (public/brand/payments; Wikimedia Commons kaynaklı resmî çizimler). */
export function PaymentLogo({ method }: { method: PaymentKey }) {
  return <img src={PAYMENTS[method].src} alt="" loading="lazy" decoding="async" draggable={false} />;
}

/** İş ortağı bandı için platformların orijinal tam logoları (public/brand/platforms). */
const PARTNER_LOGOS: Record<string, string> = {
  google: "/brand/platforms/google.svg",
  trustpilot: "/brand/platforms/trustpilot.svg",
  tripadvisor: "/brand/platforms/tripadvisor.svg",
  booking: "/brand/platforms/booking.svg",
  hotels: "/brand/platforms/hotels.svg"
};

export function PartnerLogo({ provider, name }: { provider: string; name: string }) {
  const src = PARTNER_LOGOS[provider];
  return src ? <img src={src} alt="" loading="lazy" decoding="async" draggable={false} /> : <PlatformLogo name={name} size={22} />;
}

const HOTELS = "M19.064 0H4.936a4.937 4.937 0 0 0-4.93 4.93V19.06A4.94 4.94 0 0 0 4.935 24h14.128a4.926 4.926 0 0 0 4.93-4.941V4.93A4.93 4.93 0 0 0 19.065 0zM8.55 10.63v2.329a.32.32 0 0 1-.337.337H5.884a.32.32 0 0 1-.337-.337V10.63c0-.2.137-.337.337-.337h2.34c.2 0 .336.137.336.337h-.01zm5.162 7.491a.32.32 0 0 1-.337.337h-2.328a.32.32 0 0 1-.337-.337v-2.328c0-.2.136-.337.337-.337h2.328c.19 0 .337.136.337.337v2.328zm0-5.162a.32.32 0 0 1-.337.337h-2.328a.32.32 0 0 1-.337-.337V10.63c0-.2.136-.337.337-.337h2.328c.2 0 .337.137.337.337v2.329zm5.974 4.372a.654.654 0 0 1-.22.516l-2.308 2.297c-.18.168-.432.052-.432-.2V7.28H4.062c-.253 0-.369-.264-.2-.432L6.169 4.55c.137-.147.274-.232.506-.232h11.473c.854 0 1.538.685 1.538 1.539V17.33z";

/** Platform işareti: Google, Trustpilot, Tripadvisor, Trendyol, Amazon (BrandLogo) + Booking.com ve Hotels.com. */
export function PlatformLogo({ name, size = 18 }: { name: string; size?: number }) {
  const value = name.toLocaleLowerCase("tr-TR");
  if (value.includes("booking")) {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
        <rect width="24" height="24" rx="5" fill="#003580" />
        <text x="4.6" y="17.6" fill="#fff" fontFamily="Arial, Helvetica, sans-serif" fontSize="15" fontWeight="700">B</text>
        <circle cx="17.6" cy="16.4" r="1.9" fill="#009fe3" />
      </svg>
    );
  }
  if (value.includes("hotels")) return <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false"><path fill="#D32F2F" d={HOTELS} /></svg>;
  const brand = brandForName(name);
  return brand ? <BrandLogo brand={brand} size={size} /> : <b aria-hidden="true">{name.slice(0, 1)}</b>;
}
