import type { Cycle } from "@/lib/billing/cycles";

/*
 * Ek satın alımlar (2026-12-10, kullanıcı kararı). İstemci ve sunucu aynı tanımı kullanır.
 * - Ek kullanıcı ve ek şube aboneliğe adetli kalem olarak eklenir; dönem fiyatı paketle aynı kurala uyar
 *   (yıllık = 10 ay, 2 yıllık = 18 ay). Paddle fiyat kimlikleri: PADDLE_PRICE_<SEAT|BRANCH>_<MONTHLY|YEARLY|BIENNIAL>.
 * - Ek AI yanıt paketi tek seferlik ücrettir (kayıtlı karttan); haklar kullanılana kadar geçerlidir, dönem yenilenince silinmez.
 *   Paket hakkından bilinçli olarak pahalıdır (yükseltme daha ekonomik kalır). Fiyat kimliği: PADDLE_PRICE_AI_<100|500>.
 */

export type AddonKind = "seat" | "branch";
export const ADDON_MONTHLY: Record<AddonKind, number> = { seat: 4.9, branch: 9.9 };
export const ADDON_LABEL: Record<AddonKind, string> = { seat: "Ek kullanıcı", branch: "Ek şube" };
export const ADDON_MAX = 50;

export const AI_PACKS = [
  { id: "100", replies: 100, price: 14.9 },
  { id: "500", replies: 500, price: 49.9 },
] as const;
export type AiPackId = (typeof AI_PACKS)[number]["id"];

/** Ek kalemin seçili dönemdeki birim fiyatı (USD). */
export function addonCycleUnit(kind: AddonKind, cycle: Cycle) {
  const monthly = ADDON_MONTHLY[kind];
  return Math.round(monthly * (cycle === "yearly" ? 10 : cycle === "biennial" ? 18 : 1) * 100) / 100;
}
