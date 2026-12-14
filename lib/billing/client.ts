"use client";

import { useEffect, useState } from "react";
import { customerFetch, syncSubscription } from "@/lib/customer/client";
import { refreshBilling } from "@/lib/live-data";
import type { Cycle } from "@/lib/billing/cycles";

/*
 * Paddle ödeme penceresi (tarayıcı). Sunucu açılış verisini üretir (lib/billing/paddle.ts); Paddle.js yalnız gerektiğinde,
 * resmî CDN'den bir kez yüklenir. Ödeme tamamlanınca Paddle webhook'u aboneliği yazar; panel eşitlenir.
 */

export type BillingConfig = { enabled: boolean; preview?: boolean; environment: "sandbox" | "production"; clientToken: string | null; prices: Record<string, Partial<Record<Cycle, boolean>>> };
type PaddleGlobal = {
  Environment: { set(environment: string): void };
  Initialize(options: { token: string; eventCallback?: (event: { name?: string }) => void }): void;
  Checkout: { open(options: Record<string, unknown>): void; close(): void };
};

let configPromise: Promise<BillingConfig> | null = null;
export function loadBillingConfig() {
  configPromise ??= customerFetch<BillingConfig>("billing/config").catch((error) => { configPromise = null; throw error; });
  return configPromise;
}

export function useBillingConfig() {
  const [config, setConfig] = useState<BillingConfig | null>(null);
  useEffect(() => { void loadBillingConfig().then(setConfig).catch(() => setConfig({ enabled: false, environment: "sandbox", clientToken: null, prices: {} })); }, []);
  return config;
}

let paddlePromise: Promise<PaddleGlobal> | null = null;
let completed: (() => void) | null = null;

function loadPaddle(config: BillingConfig) {
  paddlePromise ??= new Promise<PaddleGlobal>((resolve, reject) => {
    const ready = () => {
      const paddle = (window as unknown as { Paddle?: PaddleGlobal }).Paddle;
      if (!paddle || !config.clientToken) { reject(new Error("Ödeme penceresi yüklenemedi.")); return; }
      if (config.environment === "sandbox") paddle.Environment.set("sandbox");
      paddle.Initialize({ token: config.clientToken, eventCallback: (event) => { if (event.name === "checkout.completed") completed?.(); } });
      resolve(paddle);
    };
    if ((window as unknown as { Paddle?: PaddleGlobal }).Paddle) { ready(); return; }
    const script = document.createElement("script");
    script.src = "https://cdn.paddle.com/paddle/v2/paddle.js";
    script.async = true;
    script.onload = ready;
    script.onerror = () => { paddlePromise = null; reject(new Error("Ödeme penceresi yüklenemedi; bağlantınızı kontrol edin.")); };
    document.head.appendChild(script);
  });
  return paddlePromise;
}

/** Ödeme tamamlanınca webhook'un yazdığı abonelik birkaç saniye içinde gelir; panel birkaç kez eşitlenir. */
export function afterPayment() {
  for (const delay of [2000, 6000, 15000]) window.setTimeout(() => { void syncSubscription(); void refreshBilling(); }, delay);
}

/**
 * Paddle ödemesi. `frameTarget` verilirse kart formu sayfadaki o sınıflı kabın içine gömülür (adım adım ödeme penceresi) ve
 * tamamlanınca `onCompleted` çağrılır; verilmezse Paddle'ın kendi üst penceresi açılır ve ödeme sonunda successUrl'e dönülür.
 */
export async function openCheckout(input: { plan: string; cycle: Cycle; coupon?: string }, inline?: { frameTarget: string; onCompleted?: () => void }) {
  const config = await loadBillingConfig();
  const data = await customerFetch<{ preview?: true; items: { priceId: string; quantity: number }[]; customer: Record<string, string>; customData: Record<string, unknown>; discountCode: string | null; successUrl: string }>("billing/checkout", { body: input });
  // Yerel önizleme (Paddle anahtarı yok, yalnız geliştirme sunucusu): kart formu yüklenmez, pencere önizleme adımını gösterir.
  if (data.preview) return { preview: true as const };
  const paddle = await loadPaddle(config);
  completed = () => { afterPayment(); inline?.onCompleted?.(); };
  const theme = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
  paddle.Checkout.open({
    items: data.items, customer: data.customer, customData: data.customData, ...(data.discountCode ? { discountCode: data.discountCode } : {}),
    settings: inline
      ? { displayMode: "inline", frameTarget: inline.frameTarget, frameInitialHeight: 450, frameStyle: "width: 100%; min-width: 312px; background-color: transparent; border: none;", locale: "tr", theme, allowLogout: false }
      : { displayMode: "overlay", locale: "tr", theme, successUrl: data.successUrl, allowLogout: false },
  });
  return { preview: false as const };
}

/** Gömülü ödeme formunu kapatır (pencere kapanırken). Paddle hiç yüklenmediyse bir şey yapmaz. */
export function closeCheckout() {
  const paddle = (window as unknown as { Paddle?: PaddleGlobal }).Paddle;
  try { paddle?.Checkout.close(); } catch { /* açık ödeme yok */ }
}

/** Kayıtlı kartı değiştirme: Paddle'ın ödeme yöntemi işlemiyle pencere açılır. */
export async function updatePaymentMethod() {
  const config = await loadBillingConfig();
  const { transactionId } = await customerFetch<{ transactionId: string }>("billing/payment-method", { body: {} });
  const paddle = await loadPaddle(config);
  completed = afterPayment;
  paddle.Checkout.open({ transactionId, settings: { displayMode: "overlay", locale: "tr" } });
}

async function after<T>(promise: Promise<T>) {
  const result = await promise;
  await syncSubscription();
  void refreshBilling();
  return result;
}

export const changeSubscriptionPlan = (plan: string, cycle: Cycle) => after(customerFetch<{ ok: true; applied: "now" | "next_period" | "none"; effectiveAt?: string | null }>("billing/change", { body: { plan, cycle } }));
/** Ek kullanıcı / ek şube adedi (mutlak) ve ek AI yanıt paketi (lib/billing/paddle.ts › setAddon, buyAiPack). */
export const setAddonQuantity = (kind: "seat" | "branch", quantity: number, wallet = false) => after(customerFetch<{ ok: true; quantity: number; preview?: true; wallet?: true }>("billing/addon", { body: { kind, quantity, wallet } }));
export const buyAiPack = (pack: string, wallet = false) => after(customerFetch<{ ok: true; replies: number; preview?: true; pending?: true; wallet?: true }>("billing/ai-pack", { body: { pack, wallet } }));
/** Cüzdan (lib/billing/wallet.ts): özet ve sabit tutarlı yükleme. */
export const loadWallet = () => customerFetch<import("@/lib/billing/wallet").WalletSnapshot>("billing/wallet");
export const topUpWallet = (pack: string) => after(customerFetch<{ ok: true; amount: number; bonus: number; preview?: true; pending?: true }>("billing/wallet/topup", { body: { pack } }));
export const payPlanWithWallet = (plan: string, cycle: Cycle) => after(customerFetch<{ ok: true; plan: string; cycle: Cycle; renewsAt: string }>("billing/wallet/plan", { body: { plan, cycle } }));
export const cancelPlanChange = () => after(customerFetch<{ ok: true }>("billing/change/cancel", { body: {} }));
export const cancelSubscription = (reason: string | null) => after(customerFetch<{ ok: true }>("billing/cancel", { body: { reason } }));
export const redeemWalletCoupon = (code: string) => after(customerFetch<{ ok: true; code: string; amount: number; wallet: import("@/lib/billing/wallet").WalletSnapshot }>("billing/wallet/coupon", { body: { code } }));
/** Vergi oranları bir kez yüklenir ve oturum boyunca paylaşılır (ödeme ekranları aynı listeyi kullanır). */
let taxRatesPromise: Promise<import("@/lib/billing/tax").TaxRate[]> | null = null;
export const loadTaxRates = () => (taxRatesPromise ??= customerFetch<{ rates: import("@/lib/billing/tax").TaxRate[] }>("billing/tax-rates").then((result) => result.rates, (error) => { taxRatesPromise = null; throw error; }));
export const setRenewMethod = (method: "card" | "wallet") => after(customerFetch<{ ok: true; method: "card" | "wallet" }>("billing/renew-method", { body: { method } }));
export const setAutoRenew = (on: boolean) => after(customerFetch<{ ok: true }>("billing/auto-renew", { body: { on } }));
export const checkCoupon = (code: string, plan: string) => customerFetch<{ code: string; kind: "percent" | "amount"; value: number; duration: string }>("billing/coupon", { body: { code, plan } });
export const invoicePdfUrl = async (invoice: string) => (await customerFetch<{ url: string }>("billing/invoice", { body: { invoice } })).url;

/* Fatura bilgileri (lib/billing/profile.ts): ödeme penceresinden önce bir kez doldurulur, Paddle müşterisine aktarılır. */
export type { BillingProfile, BillingKind } from "@/lib/billing/profile";
export type BillingProfileState = { profile: import("@/lib/billing/profile").BillingProfile; problems: Partial<Record<keyof import("@/lib/billing/profile").BillingProfile, string>> };
export const loadBillingProfile = () => customerFetch<BillingProfileState>("billing/profile");
export const saveBillingProfile = (profile: import("@/lib/billing/profile").BillingProfile) => customerFetch<BillingProfileState>("billing/profile", { body: profile });
