import { AdminHttpError, verifyPayload } from "@/lib/admin/server/runtime";
import { AiError } from "@/lib/ai/server";
import { handleReviewRoute } from "@/lib/reviews/customer-api";
import { disconnectIntegration, teamAction, teamSnapshot } from "@/lib/customer/team";
import { billingHistory } from "@/lib/customer/billing";
import { changeEmail, changePassword, setAvatar, listSessions, login, loginTwoFactor, logout, requestPasswordReset, revokeSessions, signup } from "@/lib/customer/auth";
import { exportPersonalData, getProfile, regenerateRecoveryCodes, requestAccountDeletion, saveProfile, twoFactorDisable, twoFactorEnable, twoFactorSetup } from "@/lib/customer/profile";
import { maintenanceState } from "@/lib/customer/platform";
import { connectWithForm, integrationCatalog, startOAuth, syncNow, updateConnection } from "@/lib/integrations/server";
import { redeemCouponToWallet, taxRates, billingConfig, billingProfile, buyAiPack, payPlanWithWallet, topUpWallet, walletSnapshot, setAddon, cancelSubscription, changePlan, cancelPlanChange, checkCoupon, checkoutData, invoicePdf, paymentMethodTransaction, saveBillingProfile, setAutoRenew, setRenewMethod } from "@/lib/billing/paddle";
import { createReport, deleteReport, deleteSchedule, listReports, saveSchedule } from "@/lib/reviews/reports";
import { kickQueue } from "@/lib/reviews/pipeline";
import { consumeAiReplies, createCustomerTicket, db, listCustomerTickets, replyCustomerTicket, setCustomerTicketStatus, syncCustomer } from "@/lib/customer/server";
import { resendVerification, verifyEmail } from "@/lib/customer/verification";
import { API_HEADERS, assertSameOriginWrite, clientIpHash, readJsonObject } from "@/lib/security/request";
import { enforceRateLimit, RATE_RULES, type RateRule } from "@/lib/security/rate-limit";
import { startGoogleLogin } from "@/lib/customer/google-login";
import { clearSessionCookie, issueSession, oauthBindingCookie, refreshSessionCookie, verifySession } from "@/lib/security/session";

/*
 * Müşteri paneli API'si (lib/customer/server.ts): eşitleme, AI hakkı, destek talepleri, hesap ve abonelik.
 * Kapı (documents/BACKEND_GUVENLIK_PLANI.md): değiştiren istek yalnız kendi sitemizden gelir; istemci anahtarı ancak oturum
 * çereziyle birlikte geçerlidir (lib/security/session.ts); giriş, kayıt, sıfırlama ve doğrulama uçlarında IP başına sınır vardır.
 */

/** Oturum açan uçlar: başarılı olunca bağlanan tarayıcıya oturum çerezi verilir. Bu uçlar çerez beklemez. */
const ENTRY_ROUTES = new Set(["auth/signup", "auth/login", "auth/login/2fa", "auth/google", "claim"]);
/** Oturum gerektirmeyen uçlar: geçersiz oturumla gelinse de anonim olarak çalışır. */
const OPEN_ROUTES = new Set(["auth/reset-request", "auth/verify-email", "auth/logout"]);
/** IP başına hız sınırı olan uçlar. */
const IP_LIMITS: Record<string, [string, RateRule]> = {
  "auth/login": ["login", RATE_RULES.login],
  "auth/login/2fa": ["login", RATE_RULES.login],
  "auth/google": ["login", RATE_RULES.login],
  claim: ["login", RATE_RULES.login],
  "auth/signup": ["signup", RATE_RULES.signup],
  "auth/reset-request": ["reset", RATE_RULES.reset],
  "auth/verify-email": ["verify", RATE_RULES.verify],
  // Mevcut şifre ya da 2FA kodu isteyen uçlar giriş sınırını paylaşır (şifre/kod tahmini).
  "auth/password": ["login", RATE_RULES.login],
  "auth/email": ["login", RATE_RULES.login],
  "auth/2fa/enable": ["login", RATE_RULES.login],
  "auth/2fa/disable": ["login", RATE_RULES.login],
  "auth/2fa/recovery": ["login", RATE_RULES.login],
  "billing/coupon": ["coupon", RATE_RULES.coupon],
  "billing/checkout": ["checkout", RATE_RULES.checkout],
  "billing/addon": ["checkout", RATE_RULES.checkout],
  "billing/ai-pack": ["checkout", RATE_RULES.checkout],
  "competitors/search": ["search", RATE_RULES.search],
  "competitors/suggest": ["search", RATE_RULES.search],
  tickets: ["ticket", RATE_RULES.ticket],
};

type RouteContext = { params: Promise<{ path?: string[] }> };

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: API_HEADERS });
const readBody = (request: Request) => readJsonObject(request, 80_000);

async function handle(request: Request, context: RouteContext) {
  const response = await dispatch(request, context);
  response.headers.set("cache-control", "no-store");
  return response;
}

async function dispatch(request: Request, context: RouteContext): Promise<Response> {
  try {
    const { path = [] } = await context.params;
    const route = path.join("/");
    const method = request.method.toUpperCase();
    // Kuyruk zinciri: işleyici kendini sunucudan yeni istekle sürdürür (Origin taşımaz). Yalnız bekleyen işi olan işletmede
    // işleyiciyi başlatır; veri döndürmez, oturum yerine sunucunun imzaladığı kısa ömürlü belirteci ister.
    if (method === "POST" && route === "queue/kick") {
      const payload = await readBody(request);
      const signed = typeof payload.token === "string" ? await verifyPayload<{ kind?: string; orgId?: string }>(payload.token) : null;
      if (signed?.kind === "queue-kick" && typeof signed.orgId === "string" && signed.orgId === payload.orgId) kickQueue(signed.orgId);
      return json({ ok: true });
    }
    if (method !== "GET" && method !== "POST") return json({ error: "Yöntem desteklenmiyor." }, 405);
    assertSameOriginWrite(request);
    const d1 = await db();
    // Oturum: istemci anahtarı + HttpOnly çerez. Bağlı oturumu olan anahtar çerezsiz/yanlış çerezle gelirse 401 (panel çıkış
    // durumuna geçer; çalınan anahtar işe yaramaz). Bağı olmayan anahtar anonimdir ve olduğu gibi geçer (sunucu 401 üretir).
    // Oturum açan uçlar çerez beklemez: onlar oturum kurar.
    const headerClient = request.headers.get("x-qualytiq-client");
    const entry = ENTRY_ROUTES.has(route);
    const session = entry ? "none" : await verifySession(d1, request, headerClient);
    if (session === "invalid" && !OPEN_ROUTES.has(route)) {
      const response = json({ error: "Oturumunuzun süresi doldu veya bu tarayıcıda doğrulanamadı. Yeniden giriş yapın." }, 401);
      for (const cookie of clearSessionCookie(request)) response.headers.append("set-cookie", cookie);
      return response;
    }
    const clientId = session === "invalid" ? null : headerClient;
    const limit = method === "POST" ? IP_LIMITS[route] ?? (/^tickets\/[^/]+\/messages$/.test(route) ? ["ticket-message", RATE_RULES.ticketMessage] as [string, RateRule] : undefined) : undefined;
    if (limit) await enforceRateLimit(d1, `${limit[0]}:ip:${await clientIpHash(request)}`, limit[1]);
    if (method === "GET" && route === "tickets") return json(await listCustomerTickets(clientId));
    if (method === "GET" && route === "auth/profile") return json(await getProfile(clientId));
    if (method === "GET" && route === "auth/export") return json(await exportPersonalData(clientId));
    if (method === "GET" && route === "integrations") return json(await integrationCatalog(clientId));
    if (method === "GET" && route === "billing/config") return json(await billingConfig(clientId));
    if (method === "GET" && route === "billing/wallet") return json(await walletSnapshot(clientId));
    if (method === "GET" && route === "billing/profile") return json(await billingProfile(clientId));
    if (method === "GET" && route === "billing/tax-rates") return json(await taxRates(clientId));
    if (method === "GET" && route === "team") return json(await teamSnapshot(clientId));
    if (method === "GET" && route === "reports") return json(await listReports(clientId));
    if (method === "GET" && route === "billing") return json(await billingHistory(clientId));
    if (method === "GET" && route === "auth/sessions") return json(await listSessions(clientId));
    const body = method === "POST" ? await readBody(request) : {};
    // İstemci anahtarı yalnız başlıktan ve doğrulanmış oturumdan gelir; gövdedeki değer yok sayılır.
    body.clientId = clientId ?? undefined;
    // Bakım modu (/admin › Ayarlar): giriş, eşitleme ve destek dışındaki değişiklikler geçici olarak kabul edilmez.
    if (method === "POST" && !/^(auth\/|sync$|claim$|tickets)/.test(route)) {
      const maintenance = await maintenanceState(d1);
      if (maintenance.on) return json({ error: maintenance.message, maintenance: true }, 503);
    }
    // Yalnız sunucu belirler (istemci değeri ezilir): yerel ortam isteği; rakip araması anahtar yokken demo verir.
    body.requestIsLocal = ["localhost", "127.0.0.1"].includes(new URL(request.url).hostname);
    const reviewResult = await handleReviewRoute(method, path, body.clientId, body);
    if (reviewResult) return route === "claim" ? withSession(json(reviewResult), await issueSession(d1, request, clientId)) : json(reviewResult);
    if (method !== "POST") return json({ error: "Uç nokta bulunamadı." }, 404);
    if (path[0] === "team" && path.length >= 2) return json(await teamAction(body.clientId, path, body));
    if (path[0] === "integrations" && path.length === 3 && path[2] === "disconnect") return json(await disconnectIntegration(body.clientId, path[1]));
    // Platform bağlantıları (lib/integrations/server.ts): OAuth başlatma, form ile bağlanma, şube eşlemesi ve elle eşitleme.
    if (path[0] === "integrations" && path.length === 3 && path[2] === "oauth") {
      const { url, binding } = await startOAuth(body.clientId, path[1], body);
      const response = json({ url });
      response.headers.append("set-cookie", oauthBindingCookie(request, binding));
      return response;
    }
    if (path[0] === "integrations" && path.length === 3 && path[2] === "connect") return json(await connectWithForm(body.clientId, path[1], body));
    if (path[0] === "integrations" && path.length === 3 && path[2] === "config") return json(await updateConnection(body.clientId, path[1], body));
    if (path[0] === "integrations" && path.length === 3 && path[2] === "sync") return json(await syncNow(body.clientId, path[1]));
    // Abonelik (lib/billing/paddle.ts): ödeme penceresi verisi, kupon, paket değişikliği, iptal, otomatik yenileme, kart ve fatura PDF'i.
    if (route === "billing/profile") return json(await saveBillingProfile(body.clientId, body));
    if (route === "billing/checkout") return json(await checkoutData(body.clientId, body));
    if (route === "billing/coupon") return json(await checkCoupon(body.clientId, body));
    if (route === "billing/change") return json(await changePlan(body.clientId, body));
    if (route === "billing/change/cancel") return json(await cancelPlanChange(body.clientId));
    if (route === "billing/addon") return json(await setAddon(body.clientId, body));
    if (route === "billing/ai-pack") return json(await buyAiPack(body.clientId, body));
    if (route === "billing/wallet/topup") return json(await topUpWallet(body.clientId, body));
    if (route === "billing/wallet/plan") return json(await payPlanWithWallet(body.clientId, body));
    if (route === "billing/wallet/coupon") return json(await redeemCouponToWallet(body.clientId, body));
    if (route === "billing/cancel") return json(await cancelSubscription(body.clientId, body));
    if (route === "billing/auto-renew") return json(await setAutoRenew(body.clientId, body));
    if (route === "billing/renew-method") return json(await setRenewMethod(body.clientId, body));
    if (route === "billing/payment-method") return json(await paymentMethodTransaction(body.clientId));
    if (route === "billing/invoice") return json(await invoicePdf(body.clientId, body));
    // Raporlar: arşiv, aylık hak ve otomatik planlar sunucudadır (lib/reviews/reports.ts).
    if (route === "reports") return json(await createReport(body.clientId, body));
    if (path[0] === "reports" && path.length === 3 && path[2] === "delete") return json(await deleteReport(body.clientId, path[1]));
    if (route === "reports/schedules") return json(await saveSchedule(body.clientId, body));
    if (path[0] === "reports" && path[1] === "schedules" && path.length === 4 && path[3] === "delete") return json(await deleteSchedule(body.clientId, path[2]));
    // Google ile giriş (lib/customer/google-login.ts): izin adresi + tarayıcı bağlama çerezi; oturum dönüşte açılır.
    if (route === "auth/google") {
      const { url, binding } = await startGoogleLogin(body);
      const response = json({ url });
      response.headers.append("set-cookie", oauthBindingCookie(request, binding));
      return response;
    }
    // Hesap girişi (lib/customer/auth.ts)
    if (entry) {
      const result = route === "auth/signup" ? await signup(body) : route === "auth/login" ? await login(body) : route === "auth/login/2fa" ? await loginTwoFactor(body) : null;
      if (result) return withSession(json(result), await issueSession(d1, request, clientId));
    }
    if (route === "auth/verify-email") return json(await verifyEmail(body));
    if (route === "auth/verify-email/resend") return json(await resendVerification(body));
    // Hesabım (lib/customer/profile.ts): profil ve tercihler, iki adımlı doğrulama, KVKK silme talebi.
    if (route === "auth/profile") return json(await saveProfile(body));
    if (route === "auth/2fa/setup") return json(await twoFactorSetup(body));
    if (route === "auth/2fa/enable") return json(await twoFactorEnable(body));
    if (route === "auth/2fa/disable") return json(await twoFactorDisable(body));
    if (route === "auth/2fa/recovery") return json(await regenerateRecoveryCodes(body));
    if (route === "auth/delete-request") return json(await requestAccountDeletion(body));
    if (route === "auth/logout") {
      const response = json(body.clientId ? await logout(body) : { ok: true });
      for (const cookie of clearSessionCookie(request)) response.headers.append("set-cookie", cookie);
      return response;
    }
    if (route === "auth/password") return json(await changePassword(body));
    if (route === "auth/email") return json(await changeEmail(body));
    if (route === "auth/avatar") return json(await setAvatar(body));
    if (route === "auth/reset-request") return json(await requestPasswordReset(body));
    if (route === "auth/sessions/revoke") return json(await revokeSessions(body));
    if (route === "sync") return withSession(json(await syncCustomer(body)), refreshSessionCookie(request));
    if (route === "ai/consume") return json(await consumeAiReplies(body));
    if (route === "tickets") return json(await createCustomerTicket(body));
    if (path[0] === "tickets" && path.length === 3 && path[2] === "messages") return json(await replyCustomerTicket(path[1], body));
    if (path[0] === "tickets" && path.length === 3 && path[2] === "status") return json(await setCustomerTicketStatus(path[1], body));
    return json({ error: "Uç nokta bulunamadı." }, 404);
  } catch (error) {
    if (error instanceof AdminHttpError || error instanceof AiError) return json({ error: error.message }, error.status);
    // Beklenmeyen hata istemciye ayrıntısız döner; ayrıntı yalnız sunucu günlüğüne yazılır.
    console.error("[customer]", error);
    return json({ error: "Sunucuya ulaşılamadı. Biraz sonra tekrar deneyin." }, 503);
  }
}

function withSession(response: Response, cookies: string[] | null) {
  for (const cookie of cookies ?? []) response.headers.append("set-cookie", cookie);
  return response;
}

export const GET = handle;
export const POST = handle;
