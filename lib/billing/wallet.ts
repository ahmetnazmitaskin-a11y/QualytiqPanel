/*
 * Cüzdan ve davet kampanyası v2 (2026-12-11, kullanıcı kararları). İstemci ve sunucu aynı tanımı kullanır.
 * - Yükleme yalnız sabit tutarlardır; kullanıcı yazan tutarı öder, üstüne hediye kredi gelir (%5/%6/%8/%10/%12/%15).
 *   Paddle fiyat kimliği: PADDLE_PRICE_WALLET_<20|50|100|200|500|1000> (tutarın kendisi, tek seferlik).
 * - Bakiye iki parçadır: ödenmiş bakiye (yüklemeler) ve hediye kredi (yükleme bonusu, davet ödülleri). Harcamada önce hediye kredi
 *   düşülür. Hediye kredi nakde çevrilmez ve 12 ay sonra sona erer.
 * - Davet: davet bağlantısıyla kayıt olan işletme ilk entegrasyonunu yapıp yorumları aktarıldığında iki tarafa 1 $; davet edilen paket
 *   satın aldığında davet edene 10 $. Davet ödülleri 14 gün bekler (cayma süresi), sonra kullanılabilir olur. Davet eden ayda en çok
 *   5 kayıt ve 5 satın alma ödülü alır. Davet edilen ilk paket ödemesinde %10 indirim alır.
 */
export const WALLET_PACKS = [
  { id: "20", amount: 20, bonus: 5 },
  { id: "50", amount: 50, bonus: 6 },
  { id: "100", amount: 100, bonus: 8 },
  { id: "200", amount: 200, bonus: 10 },
  { id: "500", amount: 500, bonus: 12 },
  { id: "1000", amount: 1000, bonus: 15 },
] as const;
export type WalletPackId = (typeof WALLET_PACKS)[number]["id"];
export const WALLET_MAX_BONUS = 15;
export const REFERRAL_SIGNUP_REWARD = 1;
export const REFERRAL_PURCHASE_REWARD = 10;
export const REFERRAL_MONTHLY_CAP = 5;
export const REFERRAL_INVITEE_DISCOUNT = 10;
/** Davet edenin bir ayda kazanabileceği en yüksek tutar: 5 kayıt × 1 $ + 5 satın alma × 10 $ = 55 $. */
export const REFERRAL_MONTHLY_MAX = REFERRAL_MONTHLY_CAP * (REFERRAL_SIGNUP_REWARD + REFERRAL_PURCHASE_REWARD);
export const GIFT_HOLD_DAYS = 14;
export const GIFT_EXPIRY_MONTHS = 12;

/** Paketin hediye kredisi (USD, 2 basamak). */
export const walletPackBonus = (pack: { amount: number; bonus: number }) => Math.round(pack.amount * pack.bonus) / 100;

export const formatUsd = (value: number) => `${value.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 })} $`;

export type WalletKind = "topup" | "bonus" | "referral_signup" | "referral_purchase" | "spend" | "expire" | "revoke" | "coupon" | "adjust";
export type WalletStatus = "active" | "pending" | "revoked" | "expired";
export type WalletTransaction = { id: string; kind: WalletKind; source: "paid" | "gift" | "mixed"; status: WalletStatus; amount: number; note: string; createdAt: string; availableAt: string | null; expiresAt: string | null; flag: string | null };
export type ReferralStage = "joined" | "integrated" | "purchased";
export type ReferralInvite = { id: string; name: string; joinedAt: string; stage: ReferralStage; signup: WalletStatus | "capped" | "none"; purchase: WalletStatus | "none" };
export type WalletSnapshot = {
  balance: number;
  paid: number;
  gift: number;
  pending: number;
  transactions: WalletTransaction[];
  referral: { code: string; link: string; canInvite: boolean; monthlyUsed: number; monthlyCap: number; earned: number; invites: ReferralInvite[] };
  plan: { walletPlan: boolean; hasCardSubscription: boolean; renewMethod: "card" | "wallet" };
  preview?: boolean;
};

/** Bekleyen hediye için kalan gün (en az 1). */
export const daysUntil = (iso: string | null, now = Date.now()) => (iso ? Math.max(1, Math.ceil((new Date(iso).getTime() - now) / 86_400_000)) : 0);
