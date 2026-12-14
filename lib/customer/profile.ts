import { AdminHttpError, decryptSecret, encryptSecret, newId, nowIso, sha256Hex, verifyPassword, type D1Like } from "@/lib/admin/server/runtime";
import { matchTotpStep, otpauthUri, randomBase32, recoveryCodes, verifyTotp } from "./totp";
import { normalizeRecovery, parseHashes } from "@/lib/admin/server/two-factor-codes";
import { db, resolveClient } from "./server";
import { sendSecurityAlert } from "@/lib/email/server";
import { runInBackground } from "@/lib/runtime-context";
import { RATE_RULES, enforceRateLimit } from "@/lib/security/rate-limit";
import { beginAttempt, passAttempt } from "./attempts";

/*
 * Hesabım (yalnız sunucu): kişisel profil, tercihler, kişisel bildirim matrisi, sessiz saatler, izinler, etkinlik ve iki adımlı doğrulama.
 * Tercihler platform_users.preferences (JSON) alanında, unvan/telefon kendi sütunlarında saklanır; tarayıcıdaki
 * qualytiq:account:v2 yalnız önbellektir (lib/account-store.ts) ve açılışta sunucudan güncellenir. İzin değişiklikleri
 * consent_records tablosuna sürümle yazılır (KVKK ispat yükü); veri silme talepleri data_requests tablosuna düşer.
 */

const bad = (message: string) => new AdminHttpError(400, message);
const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const CONSENT_VERSION = "2026-10";
const CATEGORIES = ["reviews", "ai", "publishing", "integration", "billing", "team", "security", "reports"] as const;
const LANGUAGES = ["tr", "en", "de", "fr", "es", "it", "nl", "pt", "ar", "ru", "az", "ja"];

export type StoredPreferences = {
  preferences?: { language?: string; timeZone?: string; weeklyReport?: boolean; riskAlerts?: boolean; theme?: "light" | "dark"; dateFormat?: string; timeFormat?: string };
  notifications?: { channels?: Record<string, [boolean, boolean, boolean]>; digest?: "off" | "daily" | "weekly"; quietHours?: { enabled?: boolean; from?: string; to?: string } };
  consents?: { marketing?: boolean; transfer?: boolean; aiNotice?: string | null; updatedAt?: string | null };
  security?: { loginAlerts?: boolean; passwordChangedAt?: string };
  bio?: string;
  activities?: { id: string; title: string; detail: string; createdAt: string }[];
  /** Tanınan tarayıcılar (yeni cihaz uyarısı, lib/customer/auth.ts); istemci yazamaz. */
  knownDevices?: string[];
};

const parse = (raw: string | null | undefined): StoredPreferences => { try { const value = JSON.parse(raw ?? "{}"); return value && typeof value === "object" ? value as StoredPreferences : {}; } catch { return {}; } };
const time = (value: unknown, fallback: string) => (typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : fallback);

/** İstemciden gelen tercihleri bilinen alanlarla sınırlar (serbest JSON saklanmaz). */
function sanitize(input: StoredPreferences, previous: StoredPreferences): StoredPreferences {
  const prefs = input.preferences ?? {};
  const channels: Record<string, [boolean, boolean, boolean]> = {};
  for (const key of CATEGORIES) {
    const row = input.notifications?.channels?.[key] ?? previous.notifications?.channels?.[key];
    // Güvenlik bildirimleri uygulama içinde ve e-postada her zaman açıktır.
    if (Array.isArray(row)) channels[key] = key === "security" ? [true, true, Boolean(row[2])] : [Boolean(row[0]), Boolean(row[1]), Boolean(row[2])];
  }
  return {
    preferences: {
      language: LANGUAGES.includes(String(prefs.language)) ? String(prefs.language) : "tr",
      timeZone: text(prefs.timeZone, 60) || "Europe/Istanbul",
      weeklyReport: prefs.weeklyReport !== false,
      riskAlerts: prefs.riskAlerts !== false,
      theme: prefs.theme === "dark" ? "dark" : "light",
      dateFormat: ["dd.mm.yyyy", "mm/dd/yyyy", "yyyy-mm-dd"].includes(String(prefs.dateFormat)) ? String(prefs.dateFormat) : "dd.mm.yyyy",
      timeFormat: prefs.timeFormat === "12" ? "12" : "24",
    },
    notifications: {
      channels,
      digest: ["off", "daily", "weekly"].includes(String(input.notifications?.digest)) ? input.notifications?.digest : "weekly",
      quietHours: { enabled: input.notifications?.quietHours?.enabled !== false, from: time(input.notifications?.quietHours?.from, "22:00"), to: time(input.notifications?.quietHours?.to, "08:00") },
    },
    consents: previous.consents ?? {},
    security: { loginAlerts: input.security?.loginAlerts !== false, passwordChangedAt: previous.security?.passwordChangedAt },
    bio: text(input.bio, 400),
    activities: previous.activities ?? [],
    knownDevices: previous.knownDevices ?? [],
  };
}

async function identityOf(d1: D1Like, clientId: unknown) {
  const identity = await resolveClient(d1, clientId);
  if (!identity) throw new AdminHttpError(401, "Oturum açmanız gerekiyor.");
  return identity;
}

type UserRow = { name: string; email: string; title: string | null; phone: string | null; avatar: string | null; preferences: string; two_factor: number; totp_secret: string | null; recovery_codes: string | null; password_hash: string | null; password_salt: string | null };
const userRow = (d1: D1Like, id: string) => d1.prepare("SELECT name, email, title, phone, avatar, preferences, two_factor, totp_secret, recovery_codes, password_hash, password_salt FROM platform_users WHERE id = ?").bind(id).first<UserRow>();

function profileDto(row: UserRow) {
  const stored = parse(row.preferences);
  const codes = ((): string[] => { try { return JSON.parse(row.recovery_codes ?? "[]"); } catch { return []; } })();
  return {
    profile: { name: row.name, email: row.email, title: row.title ?? "", phone: row.phone ?? "", bio: stored.bio ?? "" },
    preferences: stored.preferences ?? null, notifications: stored.notifications ?? null, consents: stored.consents ?? null, security: stored.security ?? null,
    activities: stored.activities ?? [], twoFactor: Boolean(row.two_factor), recoveryCodesLeft: row.two_factor ? codes.length : 0,
  };
}

export async function getProfile(clientId: unknown) {
  const d1 = await db();
  const identity = await identityOf(d1, clientId);
  const row = await userRow(d1, identity.userId);
  if (!row) throw new AdminHttpError(404, "Kullanıcı bulunamadı.");
  return profileDto(row);
}

/** Kişisel etkinlik kaydı (Hesabım › Etkinlik): en yeni üstte, en fazla 50 kayıt. */
export async function addActivity(d1: D1Like, userId: string, title: string, detail: string) {
  const row = await d1.prepare("SELECT preferences FROM platform_users WHERE id = ?").bind(userId).first<{ preferences: string }>();
  const stored = parse(row?.preferences);
  stored.activities = [{ id: newId("act"), title: title.slice(0, 120), detail: detail.slice(0, 200), createdAt: nowIso() }, ...(stored.activities ?? [])].slice(0, 50);
  await d1.prepare("UPDATE platform_users SET preferences = ? WHERE id = ?").bind(JSON.stringify(stored), userId).run();
}

/** İzin değişikliklerini sürümle kaydeder; yalnız değişen veya ilk kez verilen izinler yazılır. */
export async function recordConsents(d1: D1Like, orgId: string, email: string, input: unknown, previous: StoredPreferences["consents"] = {}) {
  if (!input || typeof input !== "object") return;
  const consents = input as Record<string, unknown>;
  const now = nowIso();
  const rows: [string, boolean][] = [];
  if (consents.terms === true) rows.push(["terms", true]);
  for (const type of ["marketing", "transfer"] as const) if (typeof consents[type] === "boolean" && consents[type] !== Boolean(previous?.[type])) rows.push([type, consents[type] as boolean]);
  if (consents.aiNotice && !previous?.aiNotice) rows.push(["ai_notice", true]);
  if (!rows.length) return;
  await d1.batch(rows.map(([type, granted]) => d1.prepare("INSERT INTO consent_records (id, org_id, email, type, granted, version, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(newId("cns"), orgId, email, type, granted ? 1 : 0, CONSENT_VERSION, now)));
}

/** Kayıtta verilen izinleri kullanıcının tercih kaydına da yazar (kampanya alıcı süzgeci ve Hesabım bunu okur). */
export async function seedConsentPreferences(d1: D1Like, userId: string, input: unknown) {
  if (!input || typeof input !== "object") return;
  const consents = input as Record<string, unknown>;
  const row = await d1.prepare("SELECT preferences FROM platform_users WHERE id = ?").bind(userId).first<{ preferences: string }>();
  const stored = parse(row?.preferences);
  stored.consents = { ...stored.consents, marketing: consents.marketing === true, transfer: consents.transfer === true, updatedAt: nowIso() };
  await d1.prepare("UPDATE platform_users SET preferences = ? WHERE id = ?").bind(JSON.stringify(stored), userId).run();
}

export async function saveProfile(body: Record<string, unknown>) {
  const d1 = await db();
  const identity = await identityOf(d1, body.clientId);
  const row = await userRow(d1, identity.userId);
  if (!row) throw new AdminHttpError(404, "Kullanıcı bulunamadı.");
  const profile = (body.profile && typeof body.profile === "object" ? body.profile : {}) as Record<string, unknown>;
  const name = text(profile.name, 80);
  if (name.length < 2) throw bad("Adınızı ve soyadınızı girin.");
  const phone = text(profile.phone, 24);
  if (phone && !/^\+\d{6,18}$/.test(phone)) throw bad("Telefon numarası uluslararası biçimde olmalı (ör. +905321234567).");
  const previous = parse(row.preferences);
  const next = sanitize({ ...(body as StoredPreferences), bio: profile.bio as string }, previous);
  const consentsIn = (body.consents && typeof body.consents === "object" ? body.consents : null) as StoredPreferences["consents"] | null;
  if (consentsIn) {
    await recordConsents(d1, identity.orgId, row.email, consentsIn, previous.consents);
    const changed = consentsIn.marketing !== previous.consents?.marketing || consentsIn.transfer !== previous.consents?.transfer || Boolean(consentsIn.aiNotice) !== Boolean(previous.consents?.aiNotice);
    next.consents = {
      marketing: Boolean(consentsIn.marketing), transfer: Boolean(consentsIn.transfer),
      aiNotice: consentsIn.aiNotice ? previous.consents?.aiNotice ?? nowIso() : null, updatedAt: changed ? nowIso() : previous.consents?.updatedAt ?? null,
    };
  }
  next.activities = [{ id: newId("act"), title: "Hesap ayarları güncellendi", detail: "Hesabım", createdAt: nowIso() }, ...(previous.activities ?? [])].slice(0, 50);
  await d1.prepare("UPDATE platform_users SET name = ?, title = ?, phone = ?, preferences = ? WHERE id = ?").bind(name, text(profile.title, 80) || null, phone || null, JSON.stringify(next), identity.userId).run();
  return profileDto((await userRow(d1, identity.userId))!);
}

/* ------------------------------------------------------ İki adımlı doğrulama */

/** Oturum içi şifre onayı: ele geçirilmiş oturumla şifre deneme yoluyla bulunamasın diye kullanıcı başına kilitli. */
async function confirmPassword(d1: D1Like, userId: string, row: UserRow, password: unknown) {
  if (!row.password_hash) return;
  const key = `password-confirm:${userId}`;
  const attempt = await beginAttempt(d1, key);
  if (attempt === null) throw new AdminHttpError(429, "Çok fazla başarısız deneme. 15 dakika sonra tekrar deneyin.");
  const valid = typeof password === "string" && Boolean(password) && await verifyPassword(password, row.password_salt ?? "", row.password_hash);
  if (valid) await passAttempt(d1, attempt);
  if (!valid) throw new AdminHttpError(403, "Şifre hatalı.");
}

/** Kurulum: yeni sır üretilir ve şifreli saklanır; doğrulama kodu girilene kadar 2FA kapalı kalır. */
export async function twoFactorSetup(body: Record<string, unknown>) {
  const d1 = await db();
  const identity = await identityOf(d1, body.clientId);
  const row = await userRow(d1, identity.userId);
  if (!row) throw new AdminHttpError(404, "Kullanıcı bulunamadı.");
  if (row.two_factor) throw bad("İki adımlı doğrulama zaten açık.");
  await confirmPassword(d1, identity.userId, row, body.password);
  const secret = randomBase32(32);
  await d1.prepare("UPDATE platform_users SET totp_secret = ? WHERE id = ?").bind(await encryptSecret(secret), identity.userId).run();
  return { secret, uri: otpauthUri(secret, row.email) };
}

export async function twoFactorEnable(body: Record<string, unknown>) {
  const d1 = await db();
  const identity = await identityOf(d1, body.clientId);
  const row = await userRow(d1, identity.userId);
  const secret = await decryptSecret<string>(row?.totp_secret);
  if (!row || !secret) throw bad("Önce kurulumu başlatın.");
  if (!(await verifyTotp(secret, text(body.code, 10)))) throw bad("Kod doğrulanamadı. Uygulamadaki güncel 6 haneli kodu girin; telefonunuzun saati otomatik olmalı.");
  const codes = recoveryCodes();
  await d1.prepare("UPDATE platform_users SET two_factor = 1, recovery_codes = ? WHERE id = ?").bind(JSON.stringify(await Promise.all(codes.map((code) => sha256Hex(code)))), identity.userId).run();
  await addActivity(d1, identity.userId, "İki adımlı doğrulama açıldı", "Doğrulayıcı uygulama");
  return { ok: true, recoveryCodes: codes };
}

/**
 * Şifre tek başına yetmez: doğrulayıcı kodu veya bir kurtarma kodu da istenir. 2FA'yı kapatma ve kurtarma kodu yenileme
 * bunu ister; aksi hâlde ele geçirilmiş oturum + şifre yeni kurtarma kodu üretip 2FA'yı devre dışı bırakabilirdi.
 */
/** Oturum içi 2. faktör onayı: girişteki kullanıcı başına kod kilidini (2fa:<id>) paylaşır; kod deneme yoluyla bulunamaz. */
export async function confirmSecondFactor(d1: D1Like, userId: string, row: { totp_secret: string | null; recovery_codes: string | null }, input: unknown) {
  const attempt = await beginAttempt(d1, `2fa:${userId}`);
  if (attempt === null) throw new AdminHttpError(429, "Çok fazla hatalı kod denendi. 15 dakika sonra tekrar deneyin.");
  const code = typeof input === "string" ? input.trim().toLowerCase().slice(0, 20) : "";
  const secret = await decryptSecret<string>(row.totp_secret);
  const matched = secret ? await matchTotpStep(secret, code) : null;
  // Girişteki gibi aynı kod (aynı ya da daha eski adım) ikinci kez kabul edilmez; güncelleme atomiktir.
  const fresh = matched !== null && ((await d1.prepare("UPDATE platform_users SET totp_last_step = ? WHERE id = ? AND (totp_last_step IS NULL OR totp_last_step < ?)").bind(matched, userId, matched).run()) as { meta?: { changes?: number } })?.meta?.changes !== 0;
  const step = fresh ? matched : null;
  const recovery = normalizeRecovery(code);
  const recoveryHash = step === null && recovery.length === 9 ? await sha256Hex(recovery) : "";
  const hashes = parseHashes(row.recovery_codes);
  // Kurtarma kodu tek kullanımlıktır: liste okunduğu hâliyle duruyorsa koşullu olarak düşülür.
  const recoveryOk = Boolean(recoveryHash) && hashes.includes(recoveryHash) && ((await d1.prepare("UPDATE platform_users SET recovery_codes = ? WHERE id = ? AND recovery_codes = ?").bind(JSON.stringify(hashes.filter((item) => item !== recoveryHash)), userId, row.recovery_codes ?? "").run()) as { meta?: { changes?: number } })?.meta?.changes !== 0;
  if (step !== null || recoveryOk) await passAttempt(d1, attempt);
  if (step === null && !recoveryOk) throw new AdminHttpError(403, "Doğrulama kodu hatalı. Uygulamadaki güncel kodu veya bir kurtarma kodunu girin.");
}

export async function twoFactorDisable(body: Record<string, unknown>) {
  const d1 = await db();
  const identity = await identityOf(d1, body.clientId);
  const row = await userRow(d1, identity.userId);
  if (!row) throw new AdminHttpError(404, "Kullanıcı bulunamadı.");
  await confirmPassword(d1, identity.userId, row, body.password);
  if (row.two_factor) await confirmSecondFactor(d1, identity.userId, row, body.code);
  await d1.prepare("UPDATE platform_users SET two_factor = 0, totp_secret = NULL, recovery_codes = NULL WHERE id = ?").bind(identity.userId).run();
  await addActivity(d1, identity.userId, "İki adımlı doğrulama kapatıldı", "Hesabım › Güvenlik");
  runInBackground(() => sendSecurityAlert(d1, { to: row.email, orgId: identity.orgId, name: row.name, subject: "Qualytiq hesabınızda iki adımlı doğrulama kapatıldı", change: "Qualytiq hesabınızda iki adımlı doğrulama kapatıldı. Hesabınız artık yalnız şifreyle açılabiliyor." }));
  return { ok: true };
}

export async function regenerateRecoveryCodes(body: Record<string, unknown>) {
  const d1 = await db();
  const identity = await identityOf(d1, body.clientId);
  const row = await userRow(d1, identity.userId);
  if (!row?.two_factor) throw bad("İki adımlı doğrulama kapalı.");
  await confirmPassword(d1, identity.userId, row, body.password);
  await confirmSecondFactor(d1, identity.userId, row, body.code);
  const codes = recoveryCodes();
  await d1.prepare("UPDATE platform_users SET recovery_codes = ? WHERE id = ?").bind(JSON.stringify(await Promise.all(codes.map((code) => sha256Hex(code)))), identity.userId).run();
  return { ok: true, recoveryCodes: codes };
}

/* --------------------------------------------------------- KVKK veri talepleri */

/** Kişisel verilerin sunucudaki kopyası (KVKK m.11 erişim hakkı): profil, tercihler, izin geçmişi, oturumlar ve destek talepleri. */
export async function exportPersonalData(clientId: unknown) {
  const d1 = await db();
  const identity = await identityOf(d1, clientId);
  // Her indirme KVKK kaydı (data_requests) yazar; kayıt tablosu şişirilemesin.
  await enforceRateLimit(d1, `data-export:user:${identity.userId}`, RATE_RULES.dataExport);
  const row = await userRow(d1, identity.userId);
  if (!row) throw new AdminHttpError(404, "Kullanıcı bulunamadı.");
  const [consents, sessions, tickets] = await Promise.all([
    d1.prepare("SELECT type, granted, version, created_at FROM consent_records WHERE email = ? ORDER BY created_at").bind(row.email).all(),
    d1.prepare("SELECT created_at, last_seen_at, auth_method FROM customer_clients WHERE user_id = ?").bind(identity.userId).all(),
    d1.prepare("SELECT number, subject, status, created_at FROM support_tickets WHERE requester_email = ? ORDER BY created_at DESC").bind(row.email).all(),
  ]);
  const now = nowIso();
  await d1.prepare("INSERT INTO data_requests (id, org_id, email, type, status, due_at, created_at, resolved_at, note) VALUES (?, ?, ?, 'export', 'completed', ?, ?, ?, 'Hesabım › Gizlilik üzerinden anında indirildi')")
    .bind(newId("dsr"), identity.orgId, row.email, now, now, now).run();
  const { password_hash: _hash, password_salt: _salt, totp_secret: _totp, recovery_codes: _codes, ...safe } = row;
  void _hash; void _salt; void _totp; void _codes;
  return { exportedAt: now, user: { ...safe, preferences: parse(row.preferences) }, consents: consents.results, sessions: sessions.results, tickets: tickets.results };
}

/** Hesap silme talebi: 30 gün içinde sonuçlandırılmak üzere data_requests'e düşer (/admin › KVKK ve rızalar). */
export async function requestAccountDeletion(body: Record<string, unknown>) {
  const d1 = await db();
  const identity = await identityOf(d1, body.clientId);
  const row = await userRow(d1, identity.userId);
  if (!row) throw new AdminHttpError(404, "Kullanıcı bulunamadı.");
  const open = await d1.prepare("SELECT id FROM data_requests WHERE email = ? AND type = 'delete' AND status IN ('received','in_progress')").bind(row.email).first<{ id: string }>();
  if (open) return { ok: true, id: open.id, existing: true };
  const id = newId("dsr");
  const now = nowIso();
  // Çift gönderimde ikinci açık talep oluşmaz: kayıt yalnız açık silme talebi yoksa eklenir.
  const inserted = await d1.prepare("INSERT INTO data_requests (id, org_id, email, type, status, due_at, created_at, resolved_at, note) SELECT ?, ?, ?, 'delete', 'received', ?, ?, NULL, ? WHERE NOT EXISTS (SELECT 1 FROM data_requests WHERE email = ? AND type = 'delete' AND status IN ('received','in_progress'))")
    .bind(id, identity.orgId, row.email, new Date(Date.now() + 30 * 86_400_000).toISOString(), now, text(body.reason, 400), row.email).run() as { meta?: { changes?: number } };
  if (inserted?.meta?.changes === 0) {
    const existing = await d1.prepare("SELECT id FROM data_requests WHERE email = ? AND type = 'delete' AND status IN ('received','in_progress')").bind(row.email).first<{ id: string }>();
    return { ok: true, id: existing?.id ?? id, existing: true };
  }
  await addActivity(d1, identity.userId, "Hesap silme talebi gönderildi", "30 gün içinde sonuçlandırılır");
  return { ok: true, id };
}
