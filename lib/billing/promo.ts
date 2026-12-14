import { cycleTotal } from "@/lib/billing/cycles";
import { plans } from "@/lib/demo/operations-demo";
import { REFERRAL_MONTHLY_MAX, WALLET_MAX_BONUS, WALLET_PACKS, walletPackBonus } from "@/lib/billing/wallet";

/*
 * Üst bar kampanya bandı (2026-12-11). Yalnız gerçek tekliflerden beslenir; geri sayım yalnız endsAt verilmişse ve geçmemişse görünür
 * (tarih kullanıcı kararıdır).
 *
 * "Ayda 564,40 $'a kadar" (kullanıcı kararı, 2026-12-11): bir ayda en yüksek toplam kazanç = davet ödülleri üst sınırı (55 $)
 * + en büyük yüklemenin hediye kredisi (1000 $ × %15 = 150 $) + Pro'yu 24 ay alırken 6 ay ücretsizin kazancı (59,90 × 24 − 59,90 × 18 = 359,40 $).
 */
const PRO = plans.find((plan) => plan.id === "pro") ?? { monthly: 59.9, yearly: 599 };
const biggestPack = WALLET_PACKS[WALLET_PACKS.length - 1];
const proBiennialSaving = Math.round((PRO.monthly * 24 - cycleTotal(PRO, "biennial")) * 100) / 100;
export const PROMO_MONTHLY_MAX = Math.round((REFERRAL_MONTHLY_MAX + walletPackBonus(biggestPack) + proBiennialSaving) * 100) / 100;

const usd = (value: number) => value.toLocaleString("tr-TR", { minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 });

export const HEADER_PROMO = {
  invite: { label: `Davet edin, ayda ${usd(PROMO_MONTHLY_MAX)} $'a kadar kazanın`, href: "/dashboard/billing/wallet" },
  offer: { badge: "HEDİYE!", text: `Cüzdan yüklemelerinde %${WALLET_MAX_BONUS}'e varan hediye kredi`, href: "/dashboard/billing/wallet" },
  endsAt: "2026-12-31T23:59:59+03:00" as string | null,
};
