"use client";

import { useSyncExternalStore } from "react";
import { readAccountState, writeAccountState, type AccountDemoState } from "@/lib/account-store";
import { readOnboardingState } from "@/lib/onboarding-store";
import type { PlanId } from "@/lib/demo/operations-demo";
import type { Cycle } from "@/lib/billing/cycles";

/*
 * Müşteri panelinin platform veritabanıyla bağı (sunucu: lib/customer/server.ts).
 * - İstemci anahtarı: tarayıcıda bir kez üretilir; her istekte `x-qualytiq-client` başlığıyla gider.
 * - Abonelik: paket, durum, AI hakkı ve limitler sunucudan gelir ve burada önbelleğe alınır; yönetici
 *   /admin'den paketi veya hakkı değiştirdiğinde bir sonraki eşitlemede panel güncellenir.
 */

const CLIENT_KEY = "qualytiq:client:v1";
const SUBSCRIPTION_KEY = "qualytiq:subscription:v1";
const CHANGE_EVENT = "qualytiq:subscription-change";

export type SubscriptionStatus = "trial" | "trial_expired" | "active" | "past_due" | "suspended" | "cancelled" | "deleted";

export type Subscription = {
  orgId: string | null;
  orgName: string;
  plan: PlanId;
  status: SubscriptionStatus;
  trialEndsAt: string | null;
  renewsAt: string | null;
  aiQuota: number;
  aiUsed: number;
  userLimit: number | null;
  businessLimit: number | null;
  /** Paket şubesi + ek şube; null = sınırsız. */
  branchLimit?: number | null;
  extraSeats?: number;
  extraBranches?: number;
  syncedAt: string | null;
  /** Oturumdaki kullanıcı (sunucudan). */
  user?: { name: string; email: string; role: string; hasPassword: boolean; avatar?: string | null; twoFactor?: boolean; emailVerified?: boolean } | null;
  /** Paddle aboneliği: otomatik yenileme, dönem, kayıtlı kart ve planlı değişiklik (lib/billing/paddle.ts). */
  autoRenew?: boolean;
  billingCycle?: Cycle;
  paymentMethod?: { brand: string; last4: string; expires: string } | null;
  scheduledChange?: { action: string; effectiveAt: string } | null;
  pendingChange?: { plan: string; cycle: Cycle; effectiveAt: string | null } | null;
  hasProviderSubscription?: boolean;
  /** /admin duyuruları, açık olaylar, bakım modu ve özellik bayrakları (lib/customer/platform.ts). */
  platform?: PlatformNotices;
};

export type PlatformNotices = {
  announcements: { id: string; title: string; body: string; level: "info" | "warning" | "critical" }[];
  incidents: { id: string; title: string; impact: string; status: string; update: string; updatedAt: string }[];
  maintenance: { on: boolean; message: string };
  flags: string[];
};

export const DEFAULT_SUBSCRIPTION: Subscription = {
  orgId: null, orgName: "", plan: "trial", status: "trial", trialEndsAt: null, renewsAt: null, aiQuota: 10, aiUsed: 0, userLimit: 1, businessLimit: 1, syncedAt: null,
};

let memoryClientId: string | null = null;

export function getClientId() {
  if (typeof window === "undefined") return "";
  try {
    const existing = window.localStorage.getItem(CLIENT_KEY);
    if (existing && /^[a-f0-9]{32,64}$/.test(existing)) return existing;
  } catch { /* depolama kapalı */ }
  if (!memoryClientId) {
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    memoryClientId = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  }
  try { window.localStorage.setItem(CLIENT_KEY, memoryClientId); } catch { /* yalnız bu oturum */ }
  return memoryClientId;
}

/* ---------------------------------------------------------------- Abonelik */

let cache: { raw: string | null; value: Subscription } = { raw: null, value: DEFAULT_SUBSCRIPTION };

export function readSubscription(): Subscription {
  if (typeof window === "undefined") return DEFAULT_SUBSCRIPTION;
  let raw: string | null = null;
  try { raw = window.localStorage.getItem(SUBSCRIPTION_KEY); } catch { raw = null; }
  if (raw === cache.raw) return cache.value;
  let value = DEFAULT_SUBSCRIPTION;
  try { if (raw) value = { ...DEFAULT_SUBSCRIPTION, ...(JSON.parse(raw) as Partial<Subscription>) }; } catch { /* bozuk kayıt */ }
  cache = { raw, value };
  return value;
}

function writeSubscription(value: Subscription) {
  const raw = JSON.stringify(value);
  cache = { raw, value };
  try { window.localStorage.setItem(SUBSCRIPTION_KEY, raw); } catch { /* yalnız bu oturum */ }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(onChange: () => void) {
  const onStorage = (event: StorageEvent) => { if (event.key === SUBSCRIPTION_KEY) onChange(); };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => { window.removeEventListener(CHANGE_EVENT, onChange); window.removeEventListener("storage", onStorage); };
}

export function useSubscription() {
  return useSyncExternalStore(subscribe, readSubscription, () => DEFAULT_SUBSCRIPTION);
}

/* ---------------------------------------------------------------- İstekler */

export class CustomerApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/* ---------------------------------------------------------------- Oturum
 * Oturum, bu tarayıcının istemci anahtarının sunucuda bir kullanıcıya bağlı olmasıdır (lib/customer/auth.ts). Herhangi bir
 * uç 401 dönerse oturum kapanmış sayılır ve panel giriş ekranına yönlenir. */

export type AuthStatus = "unknown" | "signed-in" | "signed-out";
let authStatus: AuthStatus = "unknown";
const authListeners = new Set<() => void>();
function setAuthStatus(next: AuthStatus) {
  if (authStatus === next) return;
  authStatus = next;
  authListeners.forEach((listener) => listener());
}
export const getAuthStatus = () => authStatus;
export function useAuthStatus() {
  return useSyncExternalStore((listener) => { authListeners.add(listener); return () => { authListeners.delete(listener); }; }, () => authStatus, () => "unknown" as AuthStatus);
}

/** Sunucudaki kullanıcı adı/e-postası yerel profile yazılır (yeni cihazda giriş). */
function adoptUser(result: Subscription) {
  if (!result.user) return;
  const account = readAccountState();
  if (account.profile.email === result.user.email && account.profile.name) return;
  writeAccountState({ ...account, profile: { ...account.profile, email: result.user.email, name: account.profile.email === result.user.email && account.profile.name ? account.profile.name : result.user.name } });
}

export async function customerFetch<T>(path: string, init: { method?: "GET" | "POST"; body?: unknown } = {}): Promise<T> {
  const method = init.method ?? (init.body === undefined ? "GET" : "POST");
  // Okuma istekleri 15 sn içinde dönmezse kesilir: asılı kalan tek istek canlı yoklamayı durdurmaz. AI üreten POST uçları süre sınırı taşımaz.
  const response = await fetch(`/api/customer/${path}`, {
    method,
    signal: method === "GET" ? AbortSignal.timeout(15_000) : undefined,
    headers: { "content-type": "application/json", "x-qualytiq-client": getClientId() },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
  });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (response.status === 401 && !path.startsWith("auth/")) setAuthStatus("signed-out");
  if (!response.ok) throw new CustomerApiError(response.status, data.error ?? `İstek başarısız (HTTP ${response.status}).`);
  return data;
}

let pendingSync: Promise<Subscription | null> | null = null;

/** Profil ve işletme bilgisini sunucuya iletir, güncel aboneliği alır. Sunucu yoksa önbellek korunur. */
export function syncSubscription() {
  pendingSync ??= (async () => {
    try {
      const account = readAccountState();
      const business = readOnboardingState()?.business;
      const result = await customerFetch<Subscription>("sync", {
        body: {
          profile: { name: account.profile.name, email: account.profile.email },
          business: business ? { name: business.name, sector: business.sector, city: business.city, country: business.country, branches: business.branches } : null,
        },
      });
      writeSubscription({ ...DEFAULT_SUBSCRIPTION, ...result });
      adoptUser(result);
      setAuthStatus("signed-in");
      return result;
    } catch {
      return null;
    } finally {
      pendingSync = null;
    }
  })();
  return pendingSync;
}

/** Sunucunun oturumla birlikte yazdığı okunabilir ipucu (lib/security/session.ts). Yetki vermez; yalnız gereksiz isteği önler. */
export const hasSessionHint = () => typeof document !== "undefined" && /(?:^|;\s*)qhint=1(?:;|$)/.test(document.cookie);

/** Tanıtım sitesi ve giriş ekranı: ipucu yoksa oturum yoktur, sunucuya sorulmaz (konsola 401 düşmez); varsa eşitlenir. */
export function syncIfSignedIn() {
  if (hasSessionHint()) return syncSubscription();
  setAuthStatus("signed-out");
  return Promise.resolve(null);
}

/** AI yanıt hakkından düşer. Hak doluysa CustomerApiError (402) fırlatır. Sunucuya ulaşılamazsa yerel sayaçla devam eder. */
export async function consumeAiReplies(count = 1) {
  try {
    const result = await customerFetch<Subscription>("ai/consume", { body: { count } });
    writeSubscription({ ...DEFAULT_SUBSCRIPTION, ...result });
    return result;
  } catch (error) {
    if (error instanceof CustomerApiError && error.status !== 503 && error.status !== 401) throw error;
    const current = readSubscription();
    if (current.aiUsed + count > current.aiQuota) throw new CustomerApiError(402, `AI yanıt hakkınız doldu (${current.aiUsed}/${current.aiQuota}).`);
    const next = { ...current, aiUsed: current.aiUsed + count };
    writeSubscription(next);
    return next;
  }
}

/* --------------------------------------------------------- Destek talepleri */

export type TicketStatus = "open" | "pending" | "resolved" | "closed";
export type TicketPriority = "low" | "normal" | "high" | "urgent";
export type TicketMessage = { id: string; author: string; author_type: "customer" | "admin"; body: string; created_at: string };
export type CustomerTicket = { id: string; number: number; subject: string; category: string; priority: TicketPriority; status: TicketStatus; created_at: string; updated_at: string; messages: TicketMessage[] };

export const TICKET_CATEGORIES = [
  { value: "account", label: "Hesap ve giriş" },
  { value: "billing", label: "Abonelik ve ödeme" },
  { value: "integration", label: "Platform bağlantıları" },
  { value: "ai", label: "AI yanıtları" },
  { value: "reports", label: "Raporlar" },
  { value: "bug", label: "Hata bildirimi" },
  { value: "other", label: "Diğer" },
] as const;

export const TICKET_PRIORITIES: { value: TicketPriority; label: string }[] = [
  { value: "low", label: "Düşük" }, { value: "normal", label: "Normal" }, { value: "high", label: "Yüksek" }, { value: "urgent", label: "Acil" },
];

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = { open: "Açık", pending: "Yanıtlandı", resolved: "Çözüldü", closed: "Kapandı" };

export async function listTickets() {
  await syncSubscription();
  return (await customerFetch<{ tickets: CustomerTicket[] }>("tickets")).tickets;
}

export async function createTicket(input: { subject: string; category: string; priority: TicketPriority; body: string; email?: string }) {
  await syncSubscription();
  return customerFetch<{ id: string }>("tickets", { body: input });
}

export const replyTicket = (id: string, body: string) => customerFetch<{ ok: true }>(`tickets/${encodeURIComponent(id)}/messages`, { body: { body } });
export const setTicketStatus = (id: string, status: "open" | "resolved") => customerFetch<{ ok: true }>(`tickets/${encodeURIComponent(id)}/status`, { body: { status } });

/* ---------------------------------------------------------- Giriş ve kayıt */

const afterAuth = (result: Subscription) => {
  writeSubscription({ ...DEFAULT_SUBSCRIPTION, ...result });
  adoptUser(result);
  setAuthStatus("signed-in");
  return result;
};

/** Giriş: iki adımlı doğrulama açıksa oturum açılmaz, { twoFactor, challenge } döner ve signInTwoFactor ile tamamlanır. */
export async function signIn(email: string, password: string): Promise<Subscription | { twoFactor: true; challenge: string }> {
  const result = await customerFetch<Subscription | { twoFactor: true; challenge: string }>("auth/login", { body: { email, password } });
  if ("twoFactor" in result && result.twoFactor === true) return result;
  return afterAuth(result as Subscription);
}

export async function signInTwoFactor(challenge: string, code: string) {
  return afterAuth(await customerFetch<Subscription & { recoveryCodesLeft?: number }>("auth/login/2fa", { body: { challenge, code } }));
}

export async function signUp(input: { email: string; password: string; name: string; invite?: string | null; ref?: string; business?: (Record<string, string> & { name: string; sector: string; city: string; country: string; branches: string }) | null; profile?: Record<string, unknown>; consents?: { terms: boolean; marketing: boolean; transfer: boolean }; website?: string }) {
  return afterAuth(await customerFetch<Subscription>("auth/signup", { body: input }));
}

/** Google ile giriş/kayıt: sunucudan izin adresi alınır ve tarayıcı Google'a gider; oturum dönüşte (/api/auth/google/callback) açılır. */
export async function startGoogleSignIn(mode: "login" | "signup", next?: string) {
  const { url } = await customerFetch<{ url: string }>("auth/google", { body: { mode, next } });
  window.location.assign(url);
}

/** Çıkış: sunucudaki oturum bağı silinir, bu tarayıcıdaki işletme önbelleği temizlenir. */
export async function signOut() {
  try { await customerFetch<{ ok: true }>("auth/logout", { body: {} }); } catch { /* ağ hatası: yerel temizlik yine yapılır */ }
  try { window.localStorage.removeItem(SUBSCRIPTION_KEY); } catch { /* depolama kapalı */ }
  // Panelin son veri önbelleği (lib/live-data.ts › WORKSPACE_CACHE_KEY) de silinir; başka hesapla girişte görünmez.
  try { window.sessionStorage.removeItem("qualytiq:workspace-cache:v1"); } catch { /* depolama kapalı */ }
  // Qualytiq AI konuşmaları ve arşivi (lib/bots/client.ts › ASSISTANT_STORAGE_KEY, ASSISTANT_ARCHIVE_KEY) işletme verisi içerir;
  // ortak bilgisayarda sonraki hesaba kalmasın.
  // Hesap önbelleği (lib/account-store.ts: ad, telefon, tercihler) ve dışa aktarma geçmişi (Raporlar) de kişiye özeldir.
  for (const key of ["qualytiq:assistant:v1", "qualytiq:assistant-archive:v1", "qualytiq:account:v2", "qualytiq:exports:v1"]) {
    try { window.localStorage.removeItem(key); } catch { /* depolama kapalı */ }
  }
  setAuthStatus("signed-out");
}

export const changePassword = (current: string, next: string) => customerFetch<{ ok: true }>("auth/password", { body: { current, next } });
/** Profil fotoğrafını kaydeder (256 px kare data URL) veya kaldırır (null); ardından abonelik eşitlenir ve her yerde güncellenir. */
export async function saveAvatar(avatar: string | null) {
  await customerFetch<{ ok: true }>("auth/avatar", { body: { avatar } });
  await syncSubscription();
}
export const changeEmail = (email: string, password: string, code = "") => customerFetch<{ ok: true; email: string }>("auth/email", { body: { email, password, code } });
export const requestPasswordReset = (email: string) => customerFetch<{ ok: true }>("auth/reset-request", { body: { email } });

export type CustomerSession = { id: string; createdAt: string; lastSeenAt: string; method: string; current: boolean };
export const listSessions = () => customerFetch<{ sessions: CustomerSession[] }>("auth/sessions");
export const revokeSessions = (id?: string) => customerFetch<{ ok: true }>("auth/sessions/revoke", { body: id ? { id } : {} });

/* ------------------------------------------------------------- Hesabım (sunucu)
 * Profil, tercihler, kişisel bildirimler ve izinler sunucudadır (lib/customer/profile.ts); qualytiq:account:v2 yalnız önbellektir. */

export type ServerProfile = {
  profile: { name: string; email: string; title: string; phone: string; bio: string };
  preferences: Partial<AccountDemoState["preferences"]> | null;
  notifications: AccountDemoState["notifications"] | null;
  consents: AccountDemoState["consents"] | null;
  security: { loginAlerts?: boolean; passwordChangedAt?: string } | null;
  activities: AccountDemoState["activities"];
  twoFactor: boolean;
  recoveryCodesLeft: number;
};

/** Sunucudaki profili yerel önbelleğe yazar (sunucu kazanır; yalnız sunucuda olmayan alanlar yerelde kalır). */
export function mergeServerProfile(account: AccountDemoState, server: ServerProfile): AccountDemoState {
  return {
    ...account,
    profile: { ...account.profile, ...server.profile },
    preferences: { ...account.preferences, ...(server.preferences ?? {}), twoFactor: server.twoFactor },
    notifications: server.notifications ? { ...account.notifications, ...server.notifications, channels: { ...account.notifications.channels, ...server.notifications.channels }, quietHours: { ...account.notifications.quietHours, ...server.notifications.quietHours } } : account.notifications,
    consents: server.consents ? { ...account.consents, ...server.consents } : account.consents,
    security: { ...account.security, loginAlerts: server.security?.loginAlerts ?? account.security.loginAlerts, passwordChangedAt: server.security?.passwordChangedAt ?? account.security.passwordChangedAt },
    activities: server.activities.length ? server.activities : account.activities,
  };
}

export async function pullProfile() {
  const server = await customerFetch<ServerProfile>("auth/profile");
  const merged = mergeServerProfile(readAccountState(), server);
  writeAccountState(merged);
  return { account: merged, server };
}

/** Hesabım kaydı: profil, tercihler, bildirimler ve izinler sunucuya yazılır; yanıt önbelleğe işlenir. */
export async function pushProfile(account: AccountDemoState) {
  const server = await customerFetch<ServerProfile>("auth/profile", {
    body: {
      profile: { name: account.profile.name, title: account.profile.title, phone: account.profile.phone, bio: account.profile.bio },
      preferences: account.preferences, notifications: account.notifications, security: { loginAlerts: account.security.loginAlerts },
      consents: { marketing: account.consents.marketing, transfer: account.consents.transfer, aiNotice: account.consents.aiNotice },
    },
  });
  const merged = mergeServerProfile(account, server);
  writeAccountState(merged);
  return merged;
}

export const twoFactorSetup = (password: string) => customerFetch<{ secret: string; uri: string }>("auth/2fa/setup", { body: { password } });
export const twoFactorEnable = (code: string) => customerFetch<{ ok: true; recoveryCodes: string[] }>("auth/2fa/enable", { body: { code } });
export const twoFactorDisable = (password: string, code: string) => customerFetch<{ ok: true }>("auth/2fa/disable", { body: { password, code } });
export const regenerateRecoveryCodes = (password: string, code: string) => customerFetch<{ ok: true; recoveryCodes: string[] }>("auth/2fa/recovery", { body: { password, code } });
export const exportPersonalData = () => customerFetch<Record<string, unknown>>("auth/export");
export const requestAccountDeletion = (reason: string) => customerFetch<{ ok: true; id: string; existing?: boolean }>("auth/delete-request", { body: { reason } });

/* ------------------------------------------------------------- Özellik bayrakları */

/** /admin › Özellik bayrakları: işletme için açık mı (tanımlı olmayan bayrak açık sayılır; bayrak listesi yoksa açık). */
export function useFeature(key: string) {
  const subscription = useSubscription();
  const flags = subscription.platform?.flags;
  if (!flags) return true;
  return flags.includes(key) || !KNOWN_FLAGS.has(key);
}
/** Paneli etkileyen bayraklar (seed: lib/admin/server/seed.ts). Listede olmayan anahtar her zaman açıktır. */
// Otomatik raporlar ve rakip analizi paketle açılır; bayrakla kapatılmaz.
const KNOWN_FLAGS = new Set(["live_support_chat"]);
