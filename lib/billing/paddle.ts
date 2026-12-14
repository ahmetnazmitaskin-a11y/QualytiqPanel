import { AdminHttpError, appUrl, newId, nowIso, readSecret, timingSafeEqual, type D1Like } from "@/lib/admin/server/runtime";
import { requirePermission, resolveClient } from "@/lib/customer/server";
import { firstName, sendTemplate } from "@/lib/email/server";
import { requestOrigin, runInBackground } from "@/lib/runtime-context";
import { readOrgSettings, reviewDb } from "@/lib/reviews/server";
import { profileFromBody, profileFromSettings, profileProblems, writeProfile, type BillingProfile } from "@/lib/billing/profile";
import { PERMISSION } from "@/lib/team-permissions";
import { CYCLES, CYCLE_LABEL, CYCLE_MONTHS, parseCycle, type Cycle } from "@/lib/billing/cycles";
import { readTextLimited } from "@/lib/security/request";
import { ADDON_LABEL, ADDON_MAX, AI_PACKS, addonCycleUnit, type AddonKind } from "@/lib/billing/addons";
import { REFERRAL_MONTHLY_CAP, WALLET_PACKS, walletPackBonus, type ReferralInvite, type WalletSnapshot, type WalletTransaction } from "@/lib/billing/wallet";
import { addEntry, grantGift, recordInvoice, redeemWalletCoupon, referralPurchaseReward, settleWallet, spendWallet } from "@/lib/billing/wallet-server";
import { loadTaxRates } from "@/lib/billing/tax-server";
import { cycleTotal } from "@/lib/billing/cycles";

const PLAN_LABELS: Record<string, string> = { starter: "Starter", growth: "Growth", pro: "Pro" };

/*
 * Abonelik ödemeleri — Paddle Billing (merchant of record: vergi/KDV ve fatura Paddle'dadır). Yalnız sunucu.
 * Gizli değerler: PADDLE_API_KEY, PADDLE_WEBHOOK_SECRET, PADDLE_CLIENT_TOKEN (tarayıcıya verilen istemci belirteci),
 * PADDLE_ENV (sandbox | production), fiyat kimlikleri PADDLE_PRICE_<STARTER|GROWTH|PRO>_<MONTHLY|YEARLY|BIENNIAL>
 * (24 ay isteğe bağlıdır; tanımlı değilse pencerede o süre pasif görünür). Ek kalemler (lib/billing/addons.ts):
 * PADDLE_PRICE_<SEAT|BRANCH>_<MONTHLY|YEARLY|BIENNIAL> aboneliğe adetli kalem, PADDLE_PRICE_AI_<100|500> tek seferlik ücret.
 * Akış: panel Paddle.js ödeme penceresini açar (customData: işletme, paket, dönem, kupon) → Paddle webhook'u (/api/paddle/webhook)
 * aboneliği, faturayı ve ödeme yöntemini işletme kaydına yazar. Paket değişikliği, iptal, otomatik yenileme ve kart güncelleme API ile yapılır.
 */

const PAID_PLANS = ["starter", "growth", "pro"] as const;
type PaidPlan = (typeof PAID_PLANS)[number];
const bad = (message: string) => new AdminHttpError(400, message);

async function apiBase() {
  return (await readSecret("PADDLE_ENV")) === "production" ? "https://api.paddle.com" : "https://sandbox-api.paddle.com";
}

/** Paddle hata kodu (ör. customer_already_exists) çağırana iletilir. */
class PaddleError extends AdminHttpError {
  code: string;
  detail: string;
  constructor(status: number, message: string, code: string, detail: string) {
    super(status, message);
    this.code = code;
    this.detail = detail;
  }
}

async function paddle<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const key = await readSecret("PADDLE_API_KEY");
  if (!key) throw new AdminHttpError(503, "Ödeme sağlayıcısı henüz yapılandırılmadı.");
  const response = await fetch(`${await apiBase()}${path}`, {
    method: init.method ?? "GET",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    // Yanıt vermeyen sağlayıcı isteği Worker süresi boyunca asılı tutmasın.
    signal: AbortSignal.timeout(25_000),
  });
  const data = await response.json().catch(() => ({})) as { data?: T; error?: { detail?: string; code?: string } };
  if (!response.ok) throw new PaddleError(response.status >= 500 ? 502 : 400, `Ödeme sağlayıcısı: ${data.error?.detail ?? data.error?.code ?? response.statusText}`, data.error?.code ?? "", data.error?.detail ?? "");
  return data.data as T;
}

async function priceId(plan: string, cycle: Cycle) {
  return readSecret(`PADDLE_PRICE_${plan.toUpperCase()}_${cycle.toUpperCase()}`);
}

async function addonPriceId(kind: AddonKind, cycle: Cycle) {
  return readSecret(`PADDLE_PRICE_${kind.toUpperCase()}_${cycle.toUpperCase()}`);
}
async function addonOfPrice(id: string): Promise<AddonKind | null> {
  for (const kind of ["seat", "branch"] as const) for (const cycle of CYCLES) if ((await addonPriceId(kind, cycle)) === id) return kind;
  return null;
}
async function aiPackOfPrice(id: string) {
  for (const pack of AI_PACKS) if ((await readSecret(`PADDLE_PRICE_AI_${pack.id}`)) === id) return pack;
  return null;
}

async function walletPackOfPrice(id: string) {
  for (const pack of WALLET_PACKS) if ((await readSecret(`PADDLE_PRICE_WALLET_${pack.id}`)) === id) return pack;
  return null;
}

/** Abonelik kalemleri: paket + adedi 0'dan büyükse ek kullanıcı ve ek şube (aynı dönem fiyatıyla; Paddle tek dönem ister). */
async function subscriptionItems(planPrice: string, cycle: Cycle, seats: number, branches: number) {
  const items = [{ price_id: planPrice, quantity: 1 }];
  for (const [kind, quantity] of [["seat", seats], ["branch", branches]] as const) {
    if (!quantity || quantity <= 0) continue;
    const price = await addonPriceId(kind, cycle);
    if (!price) throw new AdminHttpError(503, `${ADDON_LABEL[kind]} için ${CYCLE_LABEL[cycle].toLocaleLowerCase("tr-TR")} fiyat ödeme sağlayıcısında tanımlı değil.`);
    items.push({ price_id: price, quantity });
  }
  return items;
}

/** Fiyat kimliğinden paket/dönem (webhook'ta customData yoksa). */
async function planOfPrice(id: string): Promise<{ plan: PaidPlan; cycle: Cycle } | null> {
  for (const plan of PAID_PLANS) for (const cycle of CYCLES) if ((await priceId(plan, cycle)) === id) return { plan, cycle };
  return null;
}

type BillingOrg = { id: string; name: string; plan: string; status: string; billing_cycle: string; extra_seats: number; extra_branches: number; paddle_customer_id: string | null; paddle_subscription_id: string | null; paddle_address_id: string | null; paddle_business_id: string | null; renews_at: string | null; wallet_plan: number; auto_renew: number | null; renew_method: string };

async function billingContext(clientId: unknown) {
  const d1 = await reviewDb();
  const identity = await resolveClient(d1, clientId);
  if (!identity) throw new AdminHttpError(401, "Oturum bulunamadı. Sayfayı yenileyin.");
  await requirePermission(d1, identity, PERMISSION.billing);
  const org = await d1.prepare("SELECT id, name, plan, status, billing_cycle, extra_seats, COALESCE(extra_branches, 0) AS extra_branches, paddle_customer_id, paddle_subscription_id, paddle_address_id, paddle_business_id, renews_at, COALESCE(wallet_plan, 0) AS wallet_plan, auto_renew, COALESCE(renew_method, 'card') AS renew_method FROM organizations WHERE id = ?").bind(identity.orgId)
    .first<BillingOrg>();
  if (!org) throw new AdminHttpError(404, "İşletme bulunamadı.");
  return { d1, identity, org };
}

/**
 * Yerel önizleme: yalnız geliştirme sunucusunda (Vite DEV) ve Paddle anahtarları yokken satın alma akışı uçtan uca gezilebilsin diye
 * ödeme açık sayılır; son adımda gerçek kart formu yerine önizleme gösterilir, abonelik değişmez. Üretim derlemesinde DEV false'tur.
 */
async function previewMode() {
  if (!import.meta.env?.DEV) return false;
  return !((await readSecret("PADDLE_CLIENT_TOKEN")) && (await readSecret("PADDLE_API_KEY")));
}

/** Panelin ödeme penceresi için genel yapılandırma (istemci belirteci gizli değildir; Paddle tarayıcıda kullanılmasını ister). */
export async function billingConfig(clientId: unknown) {
  const d1 = await reviewDb();
  if (!(await resolveClient(d1, clientId))) throw new AdminHttpError(401, "Oturum bulunamadı.");
  if (await previewMode()) return { enabled: true, preview: true, environment: "sandbox" as const, clientToken: null, prices: Object.fromEntries(PAID_PLANS.map((plan) => [plan, Object.fromEntries(CYCLES.map((cycle) => [cycle, true]))])) };
  const token = await readSecret("PADDLE_CLIENT_TOKEN");
  const prices: Record<string, Record<Cycle, boolean>> = {};
  for (const plan of PAID_PLANS) prices[plan] = Object.fromEntries(await Promise.all(CYCLES.map(async (cycle) => [cycle, Boolean(await priceId(plan, cycle))] as const))) as Record<Cycle, boolean>;
  return { enabled: Boolean(token && (await readSecret("PADDLE_API_KEY"))), environment: (await readSecret("PADDLE_ENV")) === "production" ? "production" : "sandbox", clientToken: token ?? null, prices };
}

type CouponRow = { code: string; kind: string; value: number; duration: string; max_redemptions: number | null; redemptions: number; plans: string; expires_at: string | null; active: number; provider_ref: string | null };

async function validCoupon(d1: D1Like, code: string, plan: string) {
  const coupon = await d1.prepare("SELECT * FROM coupons WHERE code = ?").bind(code.toUpperCase().slice(0, 24)).first<CouponRow>();
  if (!coupon || !coupon.active) throw bad("Kupon kodu geçersiz.");
  if (coupon.expires_at && new Date(coupon.expires_at).getTime() < Date.now()) throw bad("Kuponun süresi dolmuş.");
  if (coupon.max_redemptions !== null && coupon.redemptions >= coupon.max_redemptions) throw bad("Kuponun kullanım sınırı dolmuş.");
  if (coupon.plans !== "all" && !coupon.plans.split(",").includes(plan)) throw bad("Bu kupon seçilen pakette geçerli değil.");
  if (!coupon.provider_ref) throw bad("Bu kupon ödeme sağlayıcısında tanımlı değil; Qualytiq ekibine bildirin.");
  return coupon;
}

/** Kupon önizlemesi (panelde ödeme penceresi açılmadan). */
export async function checkCoupon(clientId: unknown, body: Record<string, unknown>) {
  const { d1 } = await billingContext(clientId);
  const plan = String(body.plan ?? "");
  const coupon = await validCoupon(d1, String(body.code ?? ""), plan);
  return { code: coupon.code, kind: coupon.kind, value: coupon.value, duration: coupon.duration };
}

/** Yeni abonelik: Paddle.js ödeme penceresinin açılış verisi. Mevcut abonelik varsa paket değişikliği kullanılır. */
export async function checkoutData(clientId: unknown, body: Record<string, unknown>) {
  const { d1, identity, org } = await billingContext(clientId);
  const plan = String(body.plan) as PaidPlan;
  const cycle = parseCycle(body.cycle);
  if (!(PAID_PLANS as readonly string[]).includes(plan)) throw bad("Paket geçersiz (Enterprise için satış ekibiyle görüşün).");
  if (org.paddle_subscription_id && org.status !== "cancelled") throw new AdminHttpError(409, "Etkin aboneliğiniz var; paketi Plan değiştir'den güncelleyin.");
  if (await previewMode()) {
    const draft = await loadProfile(d1, org, identity.email);
    if (Object.keys(profileProblems(draft)).length) throw new AdminHttpError(409, "Ödemeden önce fatura bilgilerinizi tamamlayın.");
    return { preview: true as const };
  }
  const price = await priceId(plan, cycle);
  if (!price) throw new AdminHttpError(503, `${PLAN_LABELS[plan] ?? plan} paketinin ${CYCLE_LABEL[cycle].toLocaleLowerCase("tr-TR")} fiyatı ödeme sağlayıcısında tanımlı değil.`);
  const coupon = typeof body.coupon === "string" && body.coupon.trim() ? await validCoupon(d1, body.coupon.trim(), plan) : null;
  const profile = await loadProfile(d1, org, identity.email);
  if (Object.keys(profileProblems(profile)).length) throw new AdminHttpError(409, "Ödemeden önce fatura bilgilerinizi tamamlayın.");
  return {
    items: [{ priceId: price, quantity: 1 }],
    customer: await syncPaddleCustomer(d1, org, identity.email, profile),
    customData: { orgId: org.id, plan, cycle, coupon: coupon?.code ?? null },
    discountCode: coupon?.code ?? (await inviteeDiscount(d1, org.id)),
    successUrl: `${await appUrl(requestOrigin())}/dashboard/billing?checkout=success`,
  };
}

/** Davetle gelen işletmenin ilk paket ödemesi: Paddle'da tanımlı davet indirimi kodu (PADDLE_DISCOUNT_REFERRAL) uygulanır. */
async function inviteeDiscount(d1: D1Like, orgId: string) {
  const org = await d1.prepare("SELECT referred_by FROM organizations WHERE id = ?").bind(orgId).first<{ referred_by: string | null }>();
  if (!org?.referred_by) return null;
  if (await d1.prepare("SELECT 1 AS ok FROM invoices WHERE org_id = ? AND status = 'paid' AND amount_cents > 0 LIMIT 1").bind(orgId).first()) return null;
  return (await readSecret("PADDLE_DISCOUNT_REFERRAL")) ?? null;
}

/* ------------------------------------------------------------ Fatura bilgileri */

async function loadProfile(d1: D1Like, org: BillingOrg, email: string) {
  const owner = await ownerOf(d1, org.id);
  const place = await d1.prepare("SELECT city, country FROM organizations WHERE id = ?").bind(org.id).first<{ city: string | null; country: string | null }>();
  return profileFromSettings(await readOrgSettings(d1, org.id) as Record<string, unknown>, { orgName: org.name, ownerName: owner?.name ?? "", ownerEmail: owner?.email ?? email, orgCity: place?.city ?? "", orgCountry: place?.country ?? "" });
}

/** Panelin fatura bilgileri formu: kayıtlı profil ve eksik alanlar. */
export async function billingProfile(clientId: unknown) {
  const { d1, identity, org } = await billingContext(clientId);
  const profile = await loadProfile(d1, org, identity.email);
  return { profile, problems: profileProblems(profile) };
}

/** Fatura bilgilerini kaydeder (Şirket ayarları › Şirket kimliği ile aynı alanlar); Paddle müşterisi varsa orada da güncellenir. */
export async function saveBillingProfile(clientId: unknown, body: Record<string, unknown>) {
  const { d1, identity, org } = await billingContext(clientId);
  const profile = profileFromBody(body);
  const problems = profileProblems(profile);
  if (Object.keys(problems).length) throw new AdminHttpError(400, Object.values(problems)[0] ?? "Fatura bilgileri eksik.");
  const settings = await readOrgSettings(d1, org.id) as Record<string, unknown>;
  // Fatura profili yalnız "legal" anahtarını değiştirir (lib/billing/profile.ts › writeProfile); yalnız o yerinde yazılır, aynı anda kaydedilen diğer ayarlar ezilmez.
  const legal = JSON.stringify((writeProfile(settings, profile) as { legal?: unknown }).legal ?? {});
  await d1.prepare(`INSERT INTO org_settings (org_id, settings, updated_at) VALUES (?, json_set('{}', '$.legal', json(?)), ?)
    ON CONFLICT(org_id) DO UPDATE SET settings = json_set(CASE WHEN json_valid(org_settings.settings) THEN org_settings.settings ELSE '{}' END, '$.legal', json(?)), updated_at = excluded.updated_at`)
    .bind(org.id, legal, nowIso(), legal).run();
  // Kayıtlı Paddle müşterisinin adresi/işletmesi hemen güncellenir (sonraki yenileme faturası yeni bilgiyle kesilir).
  if (org.paddle_customer_id && (await readSecret("PADDLE_API_KEY"))) await syncPaddleCustomer(d1, org, identity.email, profile).catch(() => null);
  return { profile, problems: {} };
}

/**
 * Paddle müşterisi, fatura adresi ve (kurumsal profilde) işletme kaydı oluşturulur ya da güncellenir; ödeme penceresi bunlarla
 * önceden dolu açılır. Paddle tarafında bir adım başarısız olursa pencere yine açılır (eksik bilgiyi Paddle kendisi sorar).
 */
async function syncPaddleCustomer(d1: D1Like, org: BillingOrg, email: string, profile: BillingProfile) {
  let customerId = org.paddle_customer_id;
  if (!customerId) {
    try {
      customerId = (await paddle<{ id: string }>("/customers", { method: "POST", body: { email: profile.email || email, name: profile.name } })).id;
    } catch (error) {
      // Aynı e-postayla Paddle'da müşteri varsa onun kimliği kullanılır.
      const existing = error instanceof PaddleError && error.code === "customer_already_exists" ? /ctm_[a-z0-9]+/i.exec(error.detail)?.[0] : null;
      if (!existing) return { email: profile.email || email };
      customerId = existing;
    }
    await d1.prepare("UPDATE organizations SET paddle_customer_id = ?, updated_at = ? WHERE id = ?").bind(customerId, nowIso(), org.id).run();
  }
  const customer: { id: string; address?: { id: string }; business?: { id: string } } = { id: customerId };
  const address = { country_code: profile.country, city: profile.city, first_line: profile.address, ...(profile.postalCode ? { postal_code: profile.postalCode } : {}) };
  try {
    const id = org.paddle_address_id
      ? (await paddle<{ id: string }>(`/customers/${customerId}/addresses/${org.paddle_address_id}`, { method: "PATCH", body: { ...address, status: "active" } })).id
      : (await paddle<{ id: string }>(`/customers/${customerId}/addresses`, { method: "POST", body: { ...address, description: "Qualytiq fatura adresi" } })).id;
    customer.address = { id };
    if (id !== org.paddle_address_id) await d1.prepare("UPDATE organizations SET paddle_address_id = ? WHERE id = ?").bind(id, org.id).run();
  } catch { /* adres Paddle penceresinde sorulur */ }
  if (profile.kind === "business") {
    const business = { name: profile.name, ...(profile.taxNumber ? { tax_identifier: profile.taxNumber } : {}) };
    try {
      const id = org.paddle_business_id
        ? (await paddle<{ id: string }>(`/customers/${customerId}/businesses/${org.paddle_business_id}`, { method: "PATCH", body: { ...business, status: "active" } })).id
        : (await paddle<{ id: string }>(`/customers/${customerId}/businesses`, { method: "POST", body: business })).id;
      customer.business = { id };
      if (id !== org.paddle_business_id) await d1.prepare("UPDATE organizations SET paddle_business_id = ? WHERE id = ?").bind(id, org.id).run();
    } catch { /* işletme bilgisi Paddle penceresinde sorulur */ }
  }
  return customer;
}

async function requireSubscription(org: { paddle_subscription_id: string | null }) {
  if (!org.paddle_subscription_id) throw bad("Ödeme sağlayıcısında etkin abonelik yok. Önce bir paket seçin.");
  return org.paddle_subscription_id;
}

/** Paket/dönem değişikliği: yükseltme hemen ve oransal, düşürme sonraki dönemden itibaren uygulanır. */
/**
 * Paket / süre değişikliği — kullanıcının ve bizim yararımız dengelenir:
 * - Yükseltme (daha üst paket veya daha uzun süre) hemen uygulanır; kalan günlerin farkı Paddle tarafından oransal tahsil edilir.
 *   AI yanıt hakkı yeni paketin hakkına çıkar, bu dönem kullanılanlar düşülür (sıfırlanmaz; fark kadar ek hak açılır).
 * - Düşürme (daha alt paket veya daha kısa süre) ödenmiş dönemin sonuna kadar beklemeye alınır: kullanıcı ödediği hakları dönem
 *   bitene kadar kullanır, iade/kredi doğmaz. Değişiklik yenilemeden hemen önce zamanlanmış görevle Paddle'a işlenir
 *   (applyPendingPlanChanges) ve yeni dönem alt paket fiyatıyla faturalanır. Bekleyen düşürme dönem sonuna kadar geri alınabilir.
 */
export async function changePlan(clientId: unknown, body: Record<string, unknown>) {
  const { d1, org } = await billingContext(clientId);
  const id = await requireSubscription(org);
  const plan = String(body.plan) as PaidPlan;
  const cycle = parseCycle(body.cycle, parseCycle(org.billing_cycle));
  if (!(PAID_PLANS as readonly string[]).includes(plan)) throw bad("Paket geçersiz.");
  const currentCycle = parseCycle(org.billing_cycle);
  const clearPending = () => d1.prepare("UPDATE organizations SET pending_plan = NULL, pending_cycle = NULL, updated_at = ? WHERE id = ?").bind(nowIso(), org.id).run();
  if (plan === org.plan && cycle === currentCycle) {
    await clearPending();
    return { ok: true, applied: "none" as const };
  }
  const price = await priceId(plan, cycle);
  if (!price) throw new AdminHttpError(503, "Seçilen fiyat ödeme sağlayıcısında tanımlı değil.");
  const rank = (key: string) => ["trial", ...PAID_PLANS, "enterprise"].indexOf(key);
  // Paket yükseliyorsa ya da aynı pakette süre uzuyorsa yükseltmedir; diğer her şey dönem sonunda uygulanır.
  const upgrade = rank(plan) > rank(org.plan) || (plan === org.plan && CYCLE_MONTHS[cycle] > CYCLE_MONTHS[currentCycle]);
  if (!upgrade) {
    await d1.prepare("UPDATE organizations SET pending_plan = ?, pending_cycle = ?, updated_at = ? WHERE id = ?").bind(plan, cycle, nowIso(), org.id).run();
    const row = await d1.prepare("SELECT renews_at FROM organizations WHERE id = ?").bind(org.id).first<{ renews_at: string | null }>();
    return { ok: true, applied: "next_period" as const, effectiveAt: row?.renews_at ?? null };
  }
  await paddle(`/subscriptions/${id}`, { method: "PATCH", body: { items: await subscriptionItems(price, cycle, org.extra_seats, org.extra_branches), proration_billing_mode: "prorated_immediately", custom_data: { orgId: org.id, plan, cycle } } });
  await clearPending();
  return { ok: true, applied: "now" as const };
}

/** Bekleyen düşürmeyi geri al: abonelik mevcut paketle yenilenmeye devam eder. */
export async function cancelPlanChange(clientId: unknown) {
  const { d1, org } = await billingContext(clientId);
  await d1.prepare("UPDATE organizations SET pending_plan = NULL, pending_cycle = NULL, updated_at = ? WHERE id = ?").bind(nowIso(), org.id).run();
  return { ok: true };
}

/**
 * Zamanlanmış görev: yenilemesine 30 dakikadan az kalan aboneliklerde bekleyen düşürmeyi Paddle'a işler. "do_not_bill" ile kalan dakikalar
 * için ücret ya da kredi oluşmaz; sıradaki yenileme alt paket fiyatıyla faturalanır. İptali planlanmış (otomatik yenilemesi kapalı)
 * abonelikte düşürme anlamsızdır, silinir.
 */
export async function applyPendingPlanChanges(d1: D1Like) {
  const soon = new Date(Date.now() + 30 * 60_000).toISOString();
  const rows = await d1.prepare("SELECT id, pending_plan, pending_cycle, paddle_subscription_id, auto_renew, extra_seats, COALESCE(extra_branches, 0) AS extra_branches FROM organizations WHERE pending_plan IS NOT NULL AND paddle_subscription_id IS NOT NULL AND renews_at IS NOT NULL AND renews_at <= ? LIMIT 20")
    .bind(soon).all<{ id: string; pending_plan: string; pending_cycle: string | null; paddle_subscription_id: string; auto_renew: number; extra_seats: number; extra_branches: number }>();
  for (const row of rows.results ?? []) {
    const clear = () => d1.prepare("UPDATE organizations SET pending_plan = NULL, pending_cycle = NULL, updated_at = ? WHERE id = ?").bind(nowIso(), row.id).run();
    if (!row.auto_renew) { await clear(); continue; }
    const cycle = parseCycle(row.pending_cycle);
    const price = await priceId(row.pending_plan, cycle);
    if (!price) continue;
    try {
      await paddle(`/subscriptions/${row.paddle_subscription_id}`, { method: "PATCH", body: { items: await subscriptionItems(price, cycle, row.extra_seats, row.extra_branches), proration_billing_mode: "do_not_bill", custom_data: { orgId: row.id, plan: row.pending_plan, cycle } } });
      await clear();
    } catch (error) {
      console.error("[billing] bekleyen paket değişikliği uygulanamadı", row.id, error instanceof Error ? error.message : error);
    }
  }
}

/**
 * Ek kullanıcı / ek şube adedini ayarlar (mutlak adet). Artış hemen ve oransal tahsil edilir; ödeme alınamazsa değişiklik
 * uygulanmaz (prevent_change). Azaltma sonraki faturada oransal alacak olarak düşer. Ek kullanıcı, mevcut ekip ve bekleyen
 * davetlerin altına indirilemez. Yerel önizlemede (anahtar yok, DEV) yalnız veritabanı güncellenir.
 */
export async function setAddon(clientId: unknown, body: Record<string, unknown>) {
  const { d1, org } = await billingContext(clientId);
  const kind: AddonKind | null = body.kind === "seat" || body.kind === "branch" ? body.kind : null;
  if (!kind) throw bad("Ek kalem geçersiz.");
  const quantity = Number(body.quantity);
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > ADDON_MAX) throw bad(`Adet 0–${ADDON_MAX} arasında olmalı.`);
  if (!(PAID_PLANS as readonly string[]).includes(org.plan)) throw bad("Ek satın alma ücretli paketlerde yapılır; önce bir paket seçin.");
  const current = kind === "seat" ? org.extra_seats : org.extra_branches;
  if (quantity === current) return { ok: true, quantity };
  if (kind === "seat" && quantity < current) {
    const plan = await d1.prepare("SELECT users FROM plans WHERE key = ?").bind(org.plan).first<{ users: number }>();
    const used = await d1.prepare("SELECT COUNT(*) AS count FROM platform_users WHERE org_id = ? AND status != 'deleted'").bind(org.id).first<{ count: number }>();
    if ((used?.count ?? 0) > (plan?.users ?? 0) + quantity) throw bad("Ekipte bu kadar kullanıcı var; önce kullanıcı ya da bekleyen davet kaldırın.");
  }
  const column = kind === "seat" ? "extra_seats" : "extra_branches";
  const save = () => d1.prepare(`UPDATE organizations SET ${column} = ?, updated_at = ? WHERE id = ?`).bind(quantity, nowIso(), org.id).run();
  // Cüzdanla ödenen pakette ek kalem cüzdandan, dönemin kalan günleri için oransal alınır; yenilemede pakete eklenir.
  if (org.wallet_plan && !org.paddle_subscription_id) {
    if (quantity > current) {
      const cycle = parseCycle(org.billing_cycle);
      const periodDays = CYCLE_MONTHS[cycle] * 30;
      const daysLeft = org.renews_at ? Math.max(1, Math.min(periodDays, Math.ceil((new Date(org.renews_at).getTime() - Date.now()) / 86_400_000))) : periodDays;
      const cents = Math.round(addonCycleUnit(kind, cycle) * (quantity - current) * (daysLeft / periodDays) * 100);
      await spendWallet(d1, org.id, cents, `${ADDON_LABEL[kind]} · ${quantity - current} adet (${daysLeft} gün)`);
    }
    await save();
    return { ok: true, quantity, wallet: true as const };
  }
  if (body.wallet === true) throw bad("Kart aboneliğinizdeki ek kalemler kayıtlı kartla ödenir. Cüzdanı AI yanıt paketlerinde kullanabilirsiniz.");
  if (await previewMode()) { await save(); return { ok: true, quantity, preview: true as const }; }
  const id = await requireSubscription(org);
  const cycle = parseCycle(org.billing_cycle);
  const planPrice = await priceId(org.plan, cycle);
  if (!planPrice) throw new AdminHttpError(503, "Paket fiyatı ödeme sağlayıcısında tanımlı değil.");
  const items = await subscriptionItems(planPrice, cycle, kind === "seat" ? quantity : org.extra_seats, kind === "branch" ? quantity : org.extra_branches);
  await paddle(`/subscriptions/${id}`, { method: "PATCH", body: { items, proration_billing_mode: quantity > current ? "prorated_immediately" : "prorated_next_billing_period", on_payment_failure: "prevent_change" } });
  await save();
  return { ok: true, quantity };
}

/**
 * Ek AI yanıt paketi: kayıtlı karttan tek seferlik ücret. Haklar ödeme tamamlanınca webhook'ta (transaction.completed) eklenir;
 * dönem yenilense de silinmez. Yerel önizlemede haklar doğrudan eklenir.
 */
export async function buyAiPack(clientId: unknown, body: Record<string, unknown>) {
  const { d1, org } = await billingContext(clientId);
  const pack = AI_PACKS.find((item) => item.id === String(body.pack ?? ""));
  if (!pack) throw bad("Paket geçersiz.");
  if (!(PAID_PLANS as readonly string[]).includes(org.plan)) throw bad("Ek AI yanıt paketi ücretli paketlerde satılır; önce bir paket seçin.");
  // Cüzdandan ödeme: bakiye yetiyorsa tek koşullu güncellemeyle düşülür ve haklar hemen eklenir (ödeme sağlayıcısı gerekmez).
  if (body.wallet === true) {
    await spendWallet(d1, org.id, Math.round(pack.price * 100), `Ek AI yanıt paketi · ${pack.replies} yanıt`);
    await d1.prepare("UPDATE organizations SET ai_bonus = ai_bonus + ?, updated_at = ? WHERE id = ?").bind(pack.replies, nowIso(), org.id).run();
    return { ok: true, replies: pack.replies, wallet: true as const };
  }
  if (await previewMode()) {
    await d1.prepare("UPDATE organizations SET ai_bonus = ai_bonus + ?, updated_at = ? WHERE id = ?").bind(pack.replies, nowIso(), org.id).run();
    return { ok: true, replies: pack.replies, preview: true as const };
  }
  const id = await requireSubscription(org);
  const price = await readSecret(`PADDLE_PRICE_AI_${pack.id}`);
  if (!price) throw new AdminHttpError(503, "Ek AI yanıt paketi ödeme sağlayıcısında tanımlı değil.");
  await paddle(`/subscriptions/${id}/charge`, { method: "POST", body: { effective_from: "immediately", items: [{ price_id: price, quantity: 1 }], on_payment_failure: "prevent_change" } });
  return { ok: true, replies: pack.replies, pending: true as const };
}

/** İşletmenin davet kodu: ilk istekte üretilir (8 karakter, karışması kolay harfler yok). */
async function referralCodeOf(d1: D1Like, orgId: string) {
  const row = await d1.prepare("SELECT referral_code FROM organizations WHERE id = ?").bind(orgId).first<{ referral_code: string | null }>();
  if (row?.referral_code) return row.referral_code;
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const bytes = crypto.getRandomValues(new Uint8Array(8));
    const code = Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
    try {
      const done = await d1.prepare("UPDATE organizations SET referral_code = ? WHERE id = ? AND referral_code IS NULL").bind(code, orgId).run() as { meta?: { changes?: number } };
      if ((done?.meta?.changes ?? 0) > 0) return code;
      const again = await d1.prepare("SELECT referral_code FROM organizations WHERE id = ?").bind(orgId).first<{ referral_code: string | null }>();
      if (again?.referral_code) return again.referral_code;
    } catch { /* benzersizlik çakışması: yeni kodla tekrar dene */ }
  }
  throw new AdminHttpError(500, "Davet kodu oluşturulamadı. Tekrar deneyin.");
}

/** Davet edilen işletmenin adı maskelenir (ilk iki harf + ***). */
const maskName = (name: string) => name.split(/\s+/).filter(Boolean).map((part) => `${part.slice(0, 2)}${part.length > 2 ? "***" : ""}`).join(" ") || "İşletme";

/** Cüzdan özeti: bakiye (ödenmiş + hediye), bekleyen hediyeler, hareketler ve davetler. Okumadan önce bekleyenler kesinleşir. */
export async function walletSnapshot(clientId: unknown): Promise<WalletSnapshot> {
  const { d1, org } = await billingContext(clientId);
  await settleWallet(d1, org.id);
  const code = await referralCodeOf(d1, org.id);
  const balances = await d1.prepare("SELECT wallet_cents, gift_cents FROM organizations WHERE id = ?").bind(org.id).first<{ wallet_cents: number; gift_cents: number }>();
  const rows = (await d1.prepare("SELECT id, kind, source, status, amount_cents, note, created_at, available_at, expires_at, flag FROM wallet_transactions WHERE org_id = ? ORDER BY created_at DESC LIMIT 60").bind(org.id)
    .all<{ id: string; kind: WalletTransaction["kind"]; source: WalletTransaction["source"]; status: WalletTransaction["status"]; amount_cents: number; note: string; created_at: string; available_at: string | null; expires_at: string | null; flag: string | null }>()).results ?? [];
  const pending = (await d1.prepare("SELECT COALESCE(SUM(amount_cents), 0) AS total FROM wallet_transactions WHERE org_id = ? AND status = 'pending'").bind(org.id).first<{ total: number }>())?.total ?? 0;
  const earned = (await d1.prepare("SELECT COALESCE(SUM(amount_cents), 0) AS total FROM wallet_transactions WHERE org_id = ? AND kind IN ('referral_signup', 'referral_purchase') AND ref_org_id IS NOT NULL AND status IN ('active', 'expired')").bind(org.id).first<{ total: number }>())?.total ?? 0;
  const monthStart = new Date(); monthStart.setUTCDate(1); monthStart.setUTCHours(0, 0, 0, 0);
  const monthlyUsed = (await d1.prepare("SELECT COUNT(*) AS total FROM wallet_transactions WHERE org_id = ? AND kind = 'referral_signup' AND status IN ('pending', 'active', 'expired') AND created_at >= ? AND note LIKE 'Davet kayıt%'").bind(org.id, monthStart.toISOString()).first<{ total: number }>())?.total ?? 0;
  const invited = (await d1.prepare("SELECT id, name, created_at, referral_signup_rewarded_at, referral_rewarded_at FROM organizations WHERE referred_by = ? ORDER BY created_at DESC LIMIT 50").bind(org.id)
    .all<{ id: string; name: string; created_at: string; referral_signup_rewarded_at: string | null; referral_rewarded_at: string | null }>()).results ?? [];
  const grants = (await d1.prepare("SELECT ref_org_id, kind, status, flag FROM wallet_transactions WHERE org_id = ? AND kind IN ('referral_signup', 'referral_purchase') AND ref_org_id IS NOT NULL").bind(org.id)
    .all<{ ref_org_id: string; kind: string; status: WalletTransaction["status"]; flag: string | null }>()).results ?? [];
  const invites: ReferralInvite[] = invited.map((item) => {
    const signup = grants.find((grant) => grant.ref_org_id === item.id && grant.kind === "referral_signup");
    const purchase = grants.find((grant) => grant.ref_org_id === item.id && grant.kind === "referral_purchase");
    return {
      id: item.id, name: maskName(item.name), joinedAt: item.created_at,
      stage: item.referral_rewarded_at ? "purchased" : item.referral_signup_rewarded_at ? "integrated" : "joined",
      signup: signup ? (signup.flag === "monthly_cap" ? "capped" : signup.status) : "none",
      purchase: purchase ? purchase.status : "none",
    };
  });
  const wallet = balances?.wallet_cents ?? 0;
  const gift = balances?.gift_cents ?? 0;
  return {
    balance: (wallet + gift) / 100, paid: wallet / 100, gift: gift / 100, pending: pending / 100,
    transactions: rows.map((row) => ({ id: row.id, kind: row.kind, source: row.source, status: row.status, amount: row.amount_cents / 100, note: row.note, createdAt: row.created_at, availableAt: row.available_at, expiresAt: row.expires_at, flag: row.flag })),
    referral: { code, link: `${await appUrl(requestOrigin())}/signup?ref=${code}`, canInvite: true, monthlyUsed, monthlyCap: REFERRAL_MONTHLY_CAP, earned: earned / 100, invites },
    plan: { walletPlan: Boolean(org.wallet_plan), hasCardSubscription: Boolean(org.paddle_subscription_id && org.status !== "cancelled"), renewMethod: org.wallet_plan ? "wallet" as const : org.renew_method === "wallet" ? "wallet" as const : "card" as const },
    ...(await previewMode() ? { preview: true } : {}),
  };
}

/** Cüzdana yükleme: yalnız sabit paketler; kullanıcı tutarı öder, bonus hediye kredi olarak eklenir. Bakiye ödeme tamamlanınca eklenir. */
export async function topUpWallet(clientId: unknown, body: Record<string, unknown>) {
  const { d1, org } = await billingContext(clientId);
  const pack = WALLET_PACKS.find((item) => item.id === String(body.pack ?? ""));
  if (!pack) throw bad("Yükleme tutarı geçersiz. 20, 50, 100, 200, 500 veya 1000 $ seçin.");
  if (await previewMode()) {
    await creditTopUp(d1, org.id, pack, 1, `preview:${newId("tx")}`, true);
    return { ok: true, amount: pack.amount, bonus: walletPackBonus(pack), preview: true as const };
  }
  if (!org.paddle_subscription_id) throw bad("Cüzdana yükleme şimdilik kayıtlı karttan yapılır; önce kartla bir paket satın alın.");
  const price = await readSecret(`PADDLE_PRICE_WALLET_${pack.id}`);
  if (!price) throw new AdminHttpError(503, "Cüzdan yüklemesi ödeme sağlayıcısında henüz tanımlı değil.");
  await paddle(`/subscriptions/${org.paddle_subscription_id}/charge`, { method: "POST", body: { effective_from: "immediately", items: [{ price_id: price, quantity: 1 }], on_payment_failure: "prevent_change" } });
  return { ok: true, amount: pack.amount, bonus: walletPackBonus(pack), pending: true as const };
}

/** Yükleme tamamlandı: tutar ödenmiş bakiyeye, bonus hediye krediye (12 ay). İşlem kimliğiyle bir kez. */
async function creditTopUp(d1: D1Like, orgId: string, pack: (typeof WALLET_PACKS)[number], quantity: number, providerRef: string, preview = false) {
  if (await d1.prepare("SELECT id FROM wallet_transactions WHERE provider_ref = ? AND kind = 'topup'").bind(providerRef).first()) return;
  const cents = pack.amount * 100 * quantity;
  await d1.prepare("UPDATE organizations SET wallet_cents = wallet_cents + ?, updated_at = ? WHERE id = ?").bind(cents, nowIso(), orgId).run();
  await addEntry(d1, { orgId, kind: "topup", amountCents: cents, paidCents: cents, source: "paid", note: `Cüzdan yüklemesi${preview ? " (önizleme)" : ""}`, providerRef });
  await grantGift(d1, orgId, "bonus", Math.round(walletPackBonus(pack) * 100) * quantity, `Yükleme bonusu · %${pack.bonus}`, providerRef);
  // Önizlemede Paddle faturası olmadığı için fatura burada kesilir; canlıda Paddle faturası webhook'ta eklenir.
  if (preview) await recordInvoice(d1, orgId, cents, `Cüzdan yüklemesi · ${pack.amount} $ (+%${pack.bonus} hediye)`, providerRef);
}

/** Paketi cüzdanla öde (kart aboneliği yokken): dönem tutarı cüzdandan düşülür, paket hemen açılır, dönem sonunda cüzdandan yenilenir. */
export async function payPlanWithWallet(clientId: unknown, body: Record<string, unknown>) {
  const { d1, org } = await billingContext(clientId);
  const plan = String(body.plan) as PaidPlan;
  const cycle = parseCycle(body.cycle);
  if (!(PAID_PLANS as readonly string[]).includes(plan)) throw bad("Paket geçersiz.");
  if (org.paddle_subscription_id && org.status !== "cancelled") throw new AdminHttpError(409, "Kart aboneliğiniz var; paket değişikliği kayıtlı kartla yapılır.");
  const row = await d1.prepare("SELECT ai_quota, monthly_cents, yearly_cents FROM plans WHERE key = ?").bind(plan).first<{ ai_quota: number; monthly_cents: number; yearly_cents: number }>();
  if (!row) throw bad("Paket bulunamadı.");
  const total = Math.round(cycleTotal({ monthly: row.monthly_cents / 100, yearly: row.yearly_cents / 100 }, cycle) * 100);
  const spent = await spendWallet(d1, org.id, total, `${PLAN_LABELS[plan] ?? plan} paketi · ${CYCLE_LABEL[cycle]}`);
  const renewsAt = new Date(Date.now() + CYCLE_MONTHS[cycle] * 30 * 86_400_000).toISOString();
  const mrr = cycle === "monthly" ? row.monthly_cents : Math.round(total / CYCLE_MONTHS[cycle]);
  await d1.prepare(`UPDATE organizations SET plan = ?, billing_cycle = ?, status = 'active', wallet_plan = 1, renews_at = ?, trial_ends_at = NULL, ai_quota = ?, ai_used = 0, mrr_cents = ?, auto_renew = 1, pending_plan = NULL, pending_cycle = NULL, updated_at = ? WHERE id = ?`)
    .bind(plan, cycle, renewsAt, row.ai_quota, mrr, nowIso(), org.id).run();
  if (spent.paid > 0 && spent.entryId) await referralPurchaseReward(d1, org.id, `wallet:${spent.entryId}`);
  return { ok: true, plan, cycle, renewsAt };
}

/** Cüzdanla ödenen paketlerin yenilemesi (zamanlanmış iş): bakiye yetmezse ödeme gecikir, 7 gün sonra paket kapanır. */
export async function renewWalletPlans(d1: D1Like) {
  const now = nowIso();
  const due = (await d1.prepare("SELECT id, plan, billing_cycle, status, auto_renew, renews_at, extra_seats, COALESCE(extra_branches, 0) AS extra_branches FROM organizations WHERE wallet_plan = 1 AND renews_at <= ? AND status IN ('active', 'past_due') LIMIT 50").bind(now)
    .all<{ id: string; plan: string; billing_cycle: string; status: string; auto_renew: number | null; renews_at: string; extra_seats: number; extra_branches: number }>()).results ?? [];
  for (const org of due) {
    const cycle = parseCycle(org.billing_cycle);
    const row = await d1.prepare("SELECT monthly_cents, yearly_cents FROM plans WHERE key = ?").bind(org.plan).first<{ monthly_cents: number; yearly_cents: number }>();
    const overdue = Date.now() - new Date(org.renews_at).getTime() > 7 * 86_400_000;
    if (!row || org.auto_renew === 0 || overdue) {
      await d1.prepare("UPDATE organizations SET status = 'cancelled', wallet_plan = 0, mrr_cents = 0, cancelled_at = COALESCE(cancelled_at, ?), updated_at = ? WHERE id = ?").bind(now, now, org.id).run();
      continue;
    }
    const extras = Math.round((org.extra_seats * addonCycleUnit("seat", cycle) + org.extra_branches * addonCycleUnit("branch", cycle)) * 100);
    const total = Math.round(cycleTotal({ monthly: row.monthly_cents / 100, yearly: row.yearly_cents / 100 }, cycle) * 100) + extras;
    try {
      await spendWallet(d1, org.id, total, `${PLAN_LABELS[org.plan] ?? org.plan} paketi yenileme · ${CYCLE_LABEL[cycle]}`);
      await d1.prepare("UPDATE organizations SET status = 'active', renews_at = ?, ai_used = 0, updated_at = ? WHERE id = ?").bind(new Date(new Date(org.renews_at).getTime() + CYCLE_MONTHS[cycle] * 30 * 86_400_000).toISOString(), now, org.id).run();
    } catch {
      if (org.status !== "past_due") await d1.prepare("UPDATE organizations SET status = 'past_due', updated_at = ? WHERE id = ?").bind(now, org.id).run();
    }
  }
}

/** İptal: dönem sonunda (haklar dönem bitene kadar sürer); neden /admin › Gelir analitiğine yazılır. */
export async function cancelSubscription(clientId: unknown, body: Record<string, unknown>) {
  const { d1, org } = await billingContext(clientId);
  const id = await requireSubscription(org);
  await paddle(`/subscriptions/${id}/cancel`, { method: "POST", body: { effective_from: "next_billing_period" } });
  const reason = typeof body.reason === "string" ? body.reason.slice(0, 120) : null;
  await d1.prepare("UPDATE organizations SET auto_renew = 0, churn_reason = COALESCE(?, churn_reason), updated_at = ? WHERE id = ?").bind(reason, nowIso(), org.id).run();
  return { ok: true };
}

/** Otomatik yenileme: kapatmak dönem sonu iptali planlar, açmak planlı iptali kaldırır.
 * Ödeme sağlayıcısında aboneliği olmayan (elle açılmış) ücretli hesapta tercih yalnız kaydedilir; faturalama ekibi dönem sonunda uygular. */
export async function setAutoRenew(clientId: unknown, body: Record<string, unknown>) {
  const { d1, org } = await billingContext(clientId);
  const on = body.on === true;
  if (org.plan === "trial") throw bad("Deneme sürecinde otomatik yenileme yoktur.");
  const id = org.paddle_subscription_id;
  if (!id) {
    await d1.prepare("UPDATE organizations SET auto_renew = ?, updated_at = ? WHERE id = ?").bind(on ? 1 : 0, nowIso(), org.id).run();
    return { ok: true };
  }
  if (on) await paddle(`/subscriptions/${id}`, { method: "PATCH", body: { scheduled_change: null } });
  else await paddle(`/subscriptions/${id}/cancel`, { method: "POST", body: { effective_from: "next_billing_period" } });
  await d1.prepare("UPDATE organizations SET auto_renew = ?, scheduled_change = CASE WHEN ? = 1 THEN NULL ELSE scheduled_change END, updated_at = ? WHERE id = ?").bind(on ? 1 : 0, on ? 1 : 0, nowIso(), org.id).run();
  return { ok: true };
}

/**
 * Yenileme ödeme yöntemi (2026-12-11, kullanıcı kararı): varsayılan kart. Cüzdan seçilirse kart aboneliği dönem sonunda Paddle'da
 * kapanır ve paket aynı gün cüzdandan yenilenir (applySubscription cüzdan paketine çevirir). Dönem bitmeden karta dönülürse planlı
 * kapanış kaldırılır. Cüzdanla ödenen pakette kart seçimi yeni kartlı satın almayla olur.
 */
export async function setRenewMethod(clientId: unknown, body: Record<string, unknown>) {
  const { d1, org } = await billingContext(clientId);
  const method = body.method === "wallet" ? "wallet" : body.method === "card" ? "card" : null;
  if (!method) throw bad("Ödeme yöntemi geçersiz.");
  if (org.plan === "trial") throw bad("Deneme sürecinde yenileme yoktur.");
  const card = Boolean(org.paddle_subscription_id && org.status !== "cancelled");
  if (!card && method === "card") throw bad("Karttan yenileme için paketi bir kez kartla satın alın; kart kaydedilir.");
  if (card && !(await previewMode())) {
    if (method === "wallet") await paddle(`/subscriptions/${org.paddle_subscription_id}/cancel`, { method: "POST", body: { effective_from: "next_billing_period" } });
    else await paddle(`/subscriptions/${org.paddle_subscription_id}`, { method: "PATCH", body: { scheduled_change: null } });
  }
  await d1.prepare("UPDATE organizations SET renew_method = ?, auto_renew = 1, updated_at = ? WHERE id = ?").bind(method, nowIso(), org.id).run();
  return { ok: true, method };
}

/**
 * Kartla yenileme başarısız (Paddle yinelenen işlem): bakiye yetiyorsa tutar cüzdandan alınır, Paddle aboneliği hemen kapatılır
 * (kart yeniden denenip iki kez tahsil edilmesin) ve paket cüzdan paketi olarak sürer. Bakiye yetmezse hiçbir şey çekilmez;
 * Paddle'ın kart yeniden denemesi ve ek süre akışı sürer.
 */
async function walletFallback(d1: D1Like, orgId: string, tx: Transaction) {
  const amount = Number(tx.details?.totals?.grand_total ?? 0);
  const org = await d1.prepare("SELECT plan, billing_cycle, paddle_subscription_id, COALESCE(wallet_cents, 0) + COALESCE(gift_cents, 0) AS balance FROM organizations WHERE id = ?").bind(orgId)
    .first<{ plan: string; billing_cycle: string; paddle_subscription_id: string | null; balance: number }>();
  if (!org || amount <= 0 || org.balance < amount || !tx.subscription_id || org.paddle_subscription_id !== tx.subscription_id) return false;
  const cycle = parseCycle(org.billing_cycle);
  try {
    await spendWallet(d1, orgId, amount, `${PLAN_LABELS[org.plan] ?? org.plan} paketi yenileme · ${CYCLE_LABEL[cycle]} (kart başarısız, cüzdandan)`, tx.id);
  } catch {
    return false;
  }
  const renewsAt = tx.billing_period?.ends_at ?? new Date(Date.now() + CYCLE_MONTHS[cycle] * 30 * 86_400_000).toISOString();
  await d1.prepare("UPDATE organizations SET wallet_plan = 1, status = 'active', renews_at = ?, ai_used = 0, auto_renew = 1, renew_method = 'wallet', updated_at = ? WHERE id = ?").bind(renewsAt, nowIso(), orgId).run();
  await d1.prepare("UPDATE invoices SET status = 'void' WHERE provider_ref = ?").bind(tx.id).run();
  try {
    await paddle(`/subscriptions/${tx.subscription_id}/cancel`, { method: "POST", body: { effective_from: "immediately" } });
  } catch (failure) {
    console.error("[paddle] cüzdan yedeği sonrası abonelik kapatılamadı", tx.subscription_id, failure);
  }
  return true;
}

/** Kart güncelleme: Paddle'ın ödeme yöntemi işlemi; panel bu işlemle ödeme penceresini açar. */
export async function paymentMethodTransaction(clientId: unknown) {
  const { org } = await billingContext(clientId);
  const id = await requireSubscription(org);
  const transaction = await paddle<{ id: string }>(`/subscriptions/${id}/update-payment-method-transaction`);
  return { transactionId: transaction.id };
}

/** Fatura PDF'i (Paddle'ın imzalı, kısa ömürlü bağlantısı). */
export async function invoicePdf(clientId: unknown, body: Record<string, unknown>) {
  const { d1, org } = await billingContext(clientId);
  const row = await d1.prepare("SELECT provider_ref FROM invoices WHERE org_id = ? AND (id = ? OR number = ?)").bind(org.id, String(body.invoice ?? ""), String(body.invoice ?? "")).first<{ provider_ref: string | null }>();
  if (!row?.provider_ref) throw new AdminHttpError(404, "Bu fatura ödeme sağlayıcısında değil (yönetici tarafından kesilmiş olabilir).");
  const data = await paddle<{ url: string }>(`/transactions/${row.provider_ref}/invoice`);
  return { url: data.url };
}

/** /admin iadesi: işlemin ilk kalemi tam veya kısmi iade edilir (Paddle düzeltme kaydı; onay sonrası karta döner). */
export async function refundTransaction(transactionId: string, amountCents: number, reason: string, full: boolean) {
  const transaction = await paddle<{ details?: { line_items?: { id: string }[] } }>(`/transactions/${transactionId}`);
  const item = transaction.details?.line_items?.[0];
  if (!item) throw new AdminHttpError(400, "Paddle işleminde iade edilecek kalem bulunamadı.");
  await paddle("/adjustments", {
    method: "POST",
    body: { action: "refund", transaction_id: transactionId, reason: reason.slice(0, 200), items: [{ item_id: item.id, type: full ? "full" : "partial", ...(full ? {} : { amount: String(amountCents) }) }] },
  });
}

/* ------------------------------------------------------------------- Webhook */

async function verifySignature(header: string | null, raw: string) {
  const secret = await readSecret("PADDLE_WEBHOOK_SECRET");
  if (!secret || !header) return false;
  const parts = Object.fromEntries(header.split(";").map((part) => part.split("=") as [string, string]));
  if (!parts.ts || !parts.h1 || Math.abs(Date.now() / 1000 - Number(parts.ts)) > 300) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${parts.ts}:${raw}`))), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return timingSafeEqual(digest, parts.h1);
}

type Subscription = {
  id: string; status: string; customer_id: string; custom_data?: { orgId?: string; plan?: string; cycle?: string } | null;
  items?: { price?: { id?: string }; quantity?: number }[]; billing_cycle?: { interval?: string; frequency?: number };
  current_billing_period?: { starts_at?: string; ends_at?: string } | null; scheduled_change?: { action?: string; effective_at?: string } | null; canceled_at?: string | null;
};
type Transaction = {
  id: string; status: string; origin?: string; subscription_id?: string | null; customer_id?: string | null; invoice_number?: string | null; billed_at?: string | null; custom_data?: { orgId?: string; coupon?: string | null } | null;
  items?: { price?: { id?: string }; quantity?: number }[];
  details?: { totals?: { grand_total?: string; discount?: string } }; billing_period?: { starts_at?: string; ends_at?: string } | null;
  payments?: { method_details?: { card?: { type?: string; last4?: string; expiry_month?: number; expiry_year?: number } } }[];
};

const STATUS: Record<string, string> = { active: "active", trialing: "active", past_due: "past_due", paused: "suspended", canceled: "cancelled" };
const period = (from?: string, to?: string) => (from && to ? `${new Date(from).toLocaleDateString("tr-TR")} – ${new Date(to).toLocaleDateString("tr-TR")}` : "");

async function orgFor(d1: D1Like, customData: { orgId?: string } | null | undefined, subscriptionId?: string | null, customerId?: string | null) {
  // 1) Abonelik kimliği bağlı işletme.
  if (subscriptionId) {
    const bySubscription = await d1.prepare("SELECT id FROM organizations WHERE paddle_subscription_id = ? LIMIT 1").bind(subscriptionId).first<{ id: string }>();
    if (bySubscription) return bySubscription.id;
  }
  // 2) custom_data tarayıcıdaki ödeme penceresinde değiştirilebilir: yalnız Paddle müşterisi boş ya da aynı olan ve başka etkin
  // aboneliği bulunmayan işletme için kabul edilir (başkasının abonelik bağı ezilemez). Aynı e-postalı iki işletme aynı Paddle
  // müşterisini paylaşabildiği için müşteri eşleşmesinden önce gelir.
  if (customData?.orgId) {
    const org = await d1.prepare("SELECT id, paddle_customer_id, paddle_subscription_id, status FROM organizations WHERE id = ?").bind(customData.orgId).first<{ id: string; paddle_customer_id: string | null; paddle_subscription_id: string | null; status: string }>();
    const customerOk = !org?.paddle_customer_id || !customerId || org.paddle_customer_id === customerId;
    const subscriptionOk = !org?.paddle_subscription_id || org.paddle_subscription_id === subscriptionId || org.status === "cancelled";
    if (org && customerOk && subscriptionOk) return org.id;
    console.warn("[paddle] custom_data işletmesi eşleşmedi", customData.orgId, subscriptionId ?? customerId ?? "");
  }
  // 3) Paddle müşterisi bağlı işletme.
  if (customerId) {
    const byCustomer = await d1.prepare("SELECT id FROM organizations WHERE paddle_customer_id = ? LIMIT 1").bind(customerId).first<{ id: string }>();
    if (byCustomer) return byCustomer.id;
  }
  return null;
}

async function ownerOf(d1: D1Like, orgId: string) {
  return d1.prepare("SELECT u.email, u.name FROM platform_users u WHERE u.org_id = ? AND u.role = 'Owner' AND u.status = 'active' LIMIT 1").bind(orgId).first<{ email: string; name: string }>();
}

async function applySubscription(d1: D1Like, sub: Subscription) {
  const orgId = await orgFor(d1, sub.custom_data, sub.id, sub.customer_id);
  if (!orgId) return null;
  // Kalemler: paket fiyatı + ek kullanıcı / ek şube adetleri (sıra önemsizdir).
  let mapped: { plan: PaidPlan; cycle: Cycle } | null = null;
  const extras: Record<AddonKind, number> = { seat: 0, branch: 0 };
  let unknownPrice: string | null = null;
  for (const item of sub.items ?? []) {
    const id = item.price?.id;
    if (!id) continue;
    const asPlan = await planOfPrice(id);
    if (asPlan) { mapped = asPlan; continue; }
    const kind = await addonOfPrice(id);
    if (kind) extras[kind] = item.quantity ?? 0;
    else unknownPrice = id;
  }
  // Paket yalnız ödenen fiyattan belirlenir. custom_data tarayıcıdaki ödeme penceresinde değiştirilebilir; tanınmayan (ör. daha ucuz
  // başka bir) fiyatla gelen abonelik paketi değiştirmez.
  const plan = mapped?.plan ?? null;
  if (unknownPrice) console.warn("[paddle] tanınmayan fiyat", unknownPrice, "abonelik", sub.id);
  const months = sub.billing_cycle?.interval === "year" ? 12 * (sub.billing_cycle.frequency ?? 1) : sub.billing_cycle?.interval === "month" ? sub.billing_cycle.frequency ?? 1 : 0;
  const cycle: Cycle = mapped?.cycle ?? (months === 24 ? "biennial" : months === 12 ? "yearly" : "monthly");
  const org = await d1.prepare("SELECT plan, mrr_cents, renews_at, COALESCE(wallet_plan, 0) AS wallet_plan, COALESCE(renew_method, 'card') AS renew_method, paddle_subscription_id FROM organizations WHERE id = ?").bind(orgId)
    .first<{ plan: string; mrr_cents: number; renews_at: string | null; wallet_plan: number; renew_method: string; paddle_subscription_id: string | null }>();
  // Cüzdana geçiş: kullanıcı cüzdanla yenilemeyi seçtiyse ya da kart başarısız olup tutar cüzdandan alındıysa Paddle aboneliğinin
  // kapanması paketi kapatmaz; paket cüzdan paketi olarak sürer ve dönem sonunda cüzdandan yenilenir (renewWalletPlans).
  const toWallet = org && org.paddle_subscription_id === sub.id && (org.wallet_plan ? ["past_due", "paused", "canceled"].includes(sub.status) : sub.status === "canceled" && org.renew_method === "wallet");
  if (org && toWallet) {
    // Kart başarısızlığından sonra gelen past_due olayı cüzdana geçmiş paketi geri çevirmez.
    if (sub.status !== "canceled") return orgId;
    const until = org.wallet_plan ? org.renews_at : sub.current_billing_period?.ends_at ?? sub.canceled_at ?? nowIso();
    await d1.prepare("UPDATE organizations SET wallet_plan = 1, status = 'active', paddle_subscription_id = NULL, renews_at = ?, auto_renew = 1, scheduled_change = NULL, updated_at = ? WHERE id = ?").bind(until, nowIso(), orgId).run();
    return orgId;
  }
  const planRow = plan ? await d1.prepare("SELECT ai_quota, monthly_cents, yearly_cents FROM plans WHERE key = ?").bind(plan).first<{ ai_quota: number; monthly_cents: number; yearly_cents: number }>() : null;
  const status = STATUS[sub.status] ?? "active";
  const addonMrr = Math.round(((["seat", "branch"] as const).reduce((sum, kind) => sum + extras[kind] * addonCycleUnit(kind, cycle), 0) / CYCLE_MONTHS[cycle]) * 100);
  const mrr = status === "cancelled" || !planRow ? 0 : (cycle === "monthly" ? planRow.monthly_cents : Math.round(planRow.yearly_cents / 12)) + addonMrr;
  const renewsAt = sub.current_billing_period?.ends_at ?? null;
  // Yeni fatura dönemi başladıysa AI hakkı sıfırlanır.
  const newPeriod = Boolean(renewsAt && org?.renews_at && renewsAt !== org.renews_at);
  const scheduled = sub.scheduled_change?.action ? { action: sub.scheduled_change.action, effectiveAt: sub.scheduled_change.effective_at ?? "" } : null;
  await d1.prepare(`UPDATE organizations SET plan = COALESCE(?, plan), billing_cycle = ?, status = ?, paddle_subscription_id = ?, paddle_customer_id = ?, renews_at = ?, trial_ends_at = CASE WHEN ? = 'active' THEN NULL ELSE trial_ends_at END,
    extra_seats = ?, extra_branches = ?, wallet_plan = 0, ai_quota = COALESCE(?, ai_quota), ai_used = CASE WHEN ? = 1 THEN 0 ELSE ai_used END, mrr_cents = ?, auto_renew = ?, scheduled_change = ?, cancelled_at = CASE WHEN ? = 'cancelled' THEN COALESCE(?, cancelled_at, ?) ELSE cancelled_at END, updated_at = ? WHERE id = ?`)
    .bind(plan, cycle, status, sub.id, sub.customer_id, renewsAt, status, extras.seat, extras.branch, planRow?.ai_quota ?? null, newPeriod ? 1 : 0, mrr, scheduled?.action === "cancel" && org?.renew_method !== "wallet" ? 0 : 1, scheduled && org?.renew_method !== "wallet" ? JSON.stringify(scheduled) : null, status, sub.canceled_at ?? null, nowIso(), nowIso(), orgId).run();
  if (org && org.mrr_cents !== mrr) {
    const type = org.mrr_cents === 0 && mrr > 0 ? "new" : mrr === 0 ? "churn" : mrr > org.mrr_cents ? "expansion" : "contraction";
    await d1.prepare("INSERT INTO mrr_events (id, org_id, type, amount_cents, mrr_after_cents, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(newId("mrr"), orgId, type, mrr - org.mrr_cents, mrr, `Paddle · ${plan ?? org.plan} · ${CYCLE_LABEL[cycle].toLocaleLowerCase("tr-TR")}`, nowIso()).run();
  }
  return orgId;
}

async function applyTransaction(d1: D1Like, tx: Transaction, failed: boolean) {
  const orgId = await orgFor(d1, tx.custom_data, tx.subscription_id, tx.customer_id);
  if (!orgId) return null;
  const amount = Number(tx.details?.totals?.grand_total ?? 0);
  const existing = await d1.prepare("SELECT id, status FROM invoices WHERE provider_ref = ?").bind(tx.id).first<{ id: string; status: string }>();
  // Paddle aynı işlem için birden çok olay yollar (transaction.paid + transaction.completed): e-posta yalnız durum değişince gider.
  const label = period(tx.billing_period?.starts_at, tx.billing_period?.ends_at) || new Date().toLocaleDateString("tr-TR", { month: "long", year: "numeric" });
  // Aynı anda gelen iki olay da "fatura yok" görebilir: kayıt koşullu eklenir, ekleyemeyen olay güncelleme yoluna düşer.
  const inserted = existing ? false : ((await d1.prepare("INSERT INTO invoices (id, org_id, number, period, amount_cents, status, issued_at, paid_at, refunded_cents, provider_ref) SELECT ?, ?, ?, ?, ?, ?, ?, ?, 0, ? WHERE NOT EXISTS (SELECT 1 FROM invoices WHERE provider_ref = ?)")
    .bind(newId("inv"), orgId, tx.invoice_number ?? tx.id, label, amount, failed ? "failed" : "paid", tx.billed_at ?? nowIso(), failed ? null : nowIso(), tx.id, tx.id).run() as { meta?: { changes?: number } })?.meta?.changes ?? 1) > 0;
  let statusChanged = inserted;
  if (!inserted) {
    // Durum yalnız değiştiğinde güncellenir ve e-postayı tek olay tetikler; fatura numarası (sonraki olayda gelebilir) her zaman yazılır.
    const updated = await d1.prepare("UPDATE invoices SET status = ?, paid_at = CASE WHEN ? = 'paid' THEN ? ELSE paid_at END WHERE provider_ref = ? AND status <> ?")
      .bind(failed ? "failed" : "paid", failed ? "failed" : "paid", nowIso(), tx.id, failed ? "failed" : "paid").run() as { meta?: { changes?: number } };
    statusChanged = (updated?.meta?.changes ?? 0) > 0;
    if (tx.invoice_number) await d1.prepare("UPDATE invoices SET number = ? WHERE provider_ref = ?").bind(tx.invoice_number, tx.id).run();
  }
  const card = tx.payments?.[0]?.method_details?.card;
  if (!failed && card?.last4) await d1.prepare("UPDATE organizations SET payment_method = ? WHERE id = ?").bind(JSON.stringify({ brand: (card.type ?? "Kart").replace(/^\w/, (char) => char.toUpperCase()), last4: card.last4, expires: card.expiry_month ? `${String(card.expiry_month).padStart(2, "0")}/${String(card.expiry_year ?? "").slice(-2)}` : "" }), orgId).run();
  // Ek AI yanıt paketi: ödeme ilk kez "ödendi" olduğunda haklar bir kez eklenir.
  if (!failed && statusChanged) {
    for (const item of tx.items ?? []) {
      const pack = item.price?.id ? await aiPackOfPrice(item.price.id) : null;
      if (pack) await d1.prepare("UPDATE organizations SET ai_bonus = ai_bonus + ?, updated_at = ? WHERE id = ?").bind(pack.replies * (item.quantity ?? 1), nowIso(), orgId).run();
      // Cüzdan yüklemesi: tutarın tamamı (indirimsiz) bakiyeye yazılır; işlem kimliğiyle bir kez.
      const wallet = item.price?.id ? await walletPackOfPrice(item.price.id) : null;
      if (wallet) await creditTopUp(d1, orgId, wallet, item.quantity ?? 1, tx.id);
    }
    // Davet satın alma ödülü yalnız paket ödemesinde (cüzdan yüklemesi ya da ek paket değil).
    let planPaid = false;
    for (const item of tx.items ?? []) if (item.price?.id && await planOfPrice(item.price.id)) planPaid = true;
    if (amount > 0 && planPaid) await referralPurchaseReward(d1, orgId, tx.id);
  }
  // Kupon adı tarayıcıdan gelir; sayaç yalnız Paddle gerçekten indirim uyguladıysa artar.
  if (!failed && inserted && tx.custom_data?.coupon && Number(tx.details?.totals?.discount ?? 0) > 0) {
    await d1.batch([
      d1.prepare("UPDATE coupons SET redemptions = redemptions + 1 WHERE code = ?").bind(tx.custom_data.coupon),
      d1.prepare("INSERT INTO coupon_redemptions (id, code, org_id, discount_cents, created_by, created_at) VALUES (?, ?, ?, ?, 'paddle', ?)").bind(newId("red"), tx.custom_data.coupon, orgId, Number(tx.details?.totals?.discount ?? 0), nowIso()),
    ]);
  }
  // Kartla yenileme başarısızsa ve bakiye yetiyorsa tutar cüzdandan alınır; bu durumda "ödeme başarısız" e-postası gitmez.
  const coveredByWallet = failed && statusChanged && tx.origin === "subscription_recurring" ? await walletFallback(d1, orgId, tx) : false;
  const owner = statusChanged && !coveredByWallet ? await ownerOf(d1, orgId) : null;
  if (owner) {
    const billingUrl = `${await appUrl(requestOrigin())}/dashboard/billing/invoices`;
    const vars = { first_name: firstName(owner.name), invoice_number: tx.invoice_number ?? tx.id, amount: `${(amount / 100).toFixed(2)} USD`, period: label, invoice_url: billingUrl, billing_url: billingUrl, grace_days: 7 };
    runInBackground(() => sendTemplate(d1, failed ? "payment_failed" : "invoice_paid", owner.email, vars, { orgId }));
  }
  return orgId;
}

/** Paddle webhook: imza doğrulanır, olay bir kez işlenir (paddle_events). */
export async function handlePaddleWebhook(request: Request) {
  if (Number(request.headers.get("content-length") ?? "0") > 512_000) return new Response("too large", { status: 413 });
  const raw = await readTextLimited(request, 512_000);
  if (raw === null) return new Response("too large", { status: 413 });
  if (!(await verifySignature(request.headers.get("paddle-signature"), raw))) return new Response("invalid signature", { status: 401 });
  const event = JSON.parse(raw) as { event_id: string; event_type: string; occurred_at?: string; data: Subscription & Transaction };
  const d1 = await reviewDb();
  // Olay önce sahiplenilir (INSERT OR IGNORE): aynı olay eşzamanlı iki kez gelirse yalnız biri işler. İşlem hata verirse kayıt silinir, Paddle yeniden dener.
  const claim = await d1.prepare("INSERT OR IGNORE INTO paddle_events (event_id, type, org_id, processed_at, occurred_at) VALUES (?, ?, NULL, ?, ?)").bind(event.event_id, event.event_type, nowIso(), event.occurred_at ?? null).run() as { meta?: { changes?: number } };
  if (claim?.meta?.changes === 0) return new Response("ok");
  try {
    let orgId: string | null = null;
    if (event.event_type.startsWith("subscription.")) {
      // Aynı abonelik için daha yeni bir olay zaten işlendiyse bu geç gelen eski olay durumu ezmez.
      const newer = event.occurred_at ? await d1.prepare("SELECT 1 AS hit FROM paddle_events e JOIN organizations o ON o.id = e.org_id WHERE o.paddle_subscription_id = ? AND e.type LIKE ? AND e.occurred_at > ? LIMIT 1").bind(event.data.id, "subscription.%", event.occurred_at).first() : null;
      if (!newer) orgId = await applySubscription(d1, event.data);
    }
    else if (event.event_type === "transaction.completed" || event.event_type === "transaction.paid") orgId = await applyTransaction(d1, event.data, false);
    else if (event.event_type === "transaction.payment_failed") orgId = await applyTransaction(d1, event.data, true);
    if (orgId) await d1.prepare("UPDATE paddle_events SET org_id = ? WHERE event_id = ?").bind(orgId, event.event_id).run();
  } catch (error) {
    await d1.prepare("DELETE FROM paddle_events WHERE event_id = ?").bind(event.event_id).run();
    throw error;
  }
  return new Response("ok");
}

/* ------------------------------------------------------- Kupon → Paddle indirimi */

/** /admin'de oluşturulan kupon Paddle'da aynı kodla indirim olarak açılır (ödeme penceresinde kodla uygulanır). */
export async function syncCouponToPaddle(d1: D1Like, code: string) {
  if (!(await readSecret("PADDLE_API_KEY"))) return null;
  const coupon = await d1.prepare("SELECT * FROM coupons WHERE code = ?").bind(code).first<CouponRow & { description: string; duration_months: number | null }>();
  if (!coupon) return null;
  const body = {
    description: coupon.description.slice(0, 100), enabled_for_checkout: Boolean(coupon.active), code: coupon.code,
    type: coupon.kind === "percent" ? "percentage" : "flat", amount: coupon.kind === "percent" ? String(coupon.value) : String(coupon.value), ...(coupon.kind === "amount" ? { currency_code: "USD" } : {}),
    recur: coupon.duration !== "once", maximum_recurring_intervals: coupon.duration === "repeating" ? coupon.duration_months : null,
    usage_limit: coupon.max_redemptions, expires_at: coupon.expires_at,
  };
  const result = coupon.provider_ref
    ? await paddle<{ id: string }>(`/discounts/${coupon.provider_ref}`, { method: "PATCH", body: { description: body.description, enabled_for_checkout: body.enabled_for_checkout, usage_limit: body.usage_limit, expires_at: body.expires_at, status: coupon.active ? "active" : "archived" } })
    : await paddle<{ id: string }>("/discounts", { method: "POST", body });
  await d1.prepare("UPDATE coupons SET provider_ref = ? WHERE code = ?").bind(result.id, coupon.code).run();
  return result.id;
}

/** Ödeme ekranlarındaki vergi satırı için oranlar (/admin › Vergiler). Yalnız etkin ülkeler döner. */
export async function taxRates(clientId: unknown) {
  const { d1 } = await billingContext(clientId);
  return { rates: await loadTaxRates(d1) };
}

/** Cüzdan kuponu: kod hediye kredi olarak cüzdana yüklenir; yanıt güncel cüzdanı da taşır. */
export async function redeemCouponToWallet(clientId: unknown, body: Record<string, unknown>) {
  const { d1, org } = await billingContext(clientId);
  const result = await redeemWalletCoupon(d1, org.id, String(body.code ?? ""));
  return { ...result, wallet: await walletSnapshot(clientId) };
}
