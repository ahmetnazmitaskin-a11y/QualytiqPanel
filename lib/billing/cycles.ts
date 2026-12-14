/*
 * Ödeme süreleri (sunucu ve tarayıcı ortak): 1 ay, 12 ay, 24 ay. Her süre Paddle'da ayrı bir yinelenen fiyattır:
 * PADDLE_PRICE_<PAKET>_<MONTHLY|YEARLY|BIENNIAL>. 12 ay 10 aylık ücrettir (2 ay ücretsiz); 24 ay 18 aylık
 * ücrettir (6 ay ücretsiz). Süre sonunda aynı süreyle yenilenir.
 */

export const CYCLES = ["monthly", "yearly", "biennial"] as const;
export type Cycle = (typeof CYCLES)[number];

export const CYCLE_MONTHS: Record<Cycle, number> = { monthly: 1, yearly: 12, biennial: 24 };
export const CYCLE_LABEL: Record<Cycle, string> = { monthly: "Aylık", yearly: "Yıllık", biennial: "2 yıllık" };
/** Ücretsiz ay sayısı (rozet ve notlarda). */
export const CYCLE_FREE_MONTHS: Record<Cycle, number> = { monthly: 0, yearly: 2, biennial: 6 };

export function parseCycle(value: unknown, fallback: Cycle = "monthly"): Cycle {
  return (CYCLES as readonly string[]).includes(String(value)) ? (value as Cycle) : fallback;
}

/** Sürenin toplam tutarı (USD). `yearly` paket listesindeki yıllık fiyattır. */
export function cycleTotal(plan: { monthly: number; yearly: number }, cycle: Cycle) {
  if (cycle === "yearly") return plan.yearly;
  if (cycle === "biennial") return Math.round(plan.monthly * 18 * 100) / 100;
  return plan.monthly;
}
