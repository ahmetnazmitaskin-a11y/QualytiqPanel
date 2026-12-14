import { GUESSABLE_ERROR, PASSWORD_ERROR, checkPassword as checkPasswordPolicy, isGuessablePassword } from "@/lib/password-policy";
import { AdminHttpError, appUrl, decryptSecret, hashPassword, needsRehash, newId, nowIso, randomToken, sha256Hex, verifyPassword, type D1Like } from "@/lib/admin/server/runtime";
import { firstName, sendEmail, sendSecurityAlert, sendTemplate } from "@/lib/email/server";
import { requestOrigin, runInBackground } from "@/lib/runtime-context";
import { addActivity, confirmSecondFactor, recordConsents, seedConsentPreferences } from "./profile";
import { matchTotpStep } from "./totp";
import { sendVerificationEmail } from "./verification";
import { beginAttempt, passAttempt } from "./attempts";
import { db, resolveClient, setting, subscription } from "./server";

/*
 * Müşteri girişi (yalnız sunucu). Oturum, tarayıcının istemci anahtarının bir kullanıcıya bağlanmasıdır (customer_clients):
 * kayıt işletmeyi ve Owner kullanıcıyı açar, giriş şifreyi doğrular ve bu tarayıcıyı kullanıcıya bağlar, çıkış bağı siler.
 * Şifreler PBKDF2-SHA256 (100.000 yineleme, rastgele tuz) ile saklanır. 15 dakikada e-posta başına 8 başarısız deneme sınırı vardır;
 * IP başına sınırlar ve oturum çerezi API kapısındadır (app/api/customer, lib/security/*). Bulunmayan e-postayla girişte de aynı
 * şifre hesabı yapılır (yanıt süresinden hesap varlığı anlaşılmaz). Kayıtta görünmez bot tuzağı alanı (website) doluysa kayıt reddedilir.
 * Davet kodu (ekip daveti, /access/<kod>) kayıtta kullanılırsa davet edilen kullanıcı şifresiyle etkinleşir.
 */

const CLIENT_PATTERN = /^[a-f0-9]{32,64}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const bad = (message: string) => new AdminHttpError(400, message);
const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const emailOf = (value: unknown) => text(value, 160).toLocaleLowerCase("en-US");

function clientIdOf(body: Record<string, unknown>) {
  if (typeof body.clientId !== "string" || !CLIENT_PATTERN.test(body.clientId)) throw bad("İstemci anahtarı geçersiz. Sayfayı yenileyin.");
  return body.clientId;
}

/** Yeni şifre kuralı istemciyle ortaktır (lib/password-policy.ts); mevcut şifrelerle giriş bu kuraldan etkilenmez. */
function checkPassword(password: string) {
  if (password.length > 200 || !checkPasswordPolicy(password).valid) throw bad(PASSWORD_ERROR);
  if (isGuessablePassword(password)) throw bad(GUESSABLE_ERROR);
}

async function bindClient(d1: D1Like, clientId: string, orgId: string, userId: string, method: "password" | "access" | "google") {
  await bindClientHash(d1, await sha256Hex(clientId), orgId, userId, method);
}

/** Tarayıcı bağı istemci anahtarının özetiyle kurulur (Google dönüşünde anahtarın kendisi gelmez; imzalı state'teki özeti gelir). */
export async function bindClientHash(d1: D1Like, hash: string, orgId: string, userId: string, method: "password" | "access" | "google") {
  const now = nowIso();
  // Daha önce görülmemiş tarayıcıdan şifreli giriş: kullanıcı istediyse (Hesabım › Güvenlik) e-posta uyarısı.
  if (method !== "access") await newDeviceAlert(d1, userId, orgId, hash.slice(0, 16));
  await d1.batch([
    d1.prepare("DELETE FROM customer_clients WHERE client_hash = ?").bind(hash),
    d1.prepare("INSERT INTO customer_clients (client_hash, org_id, user_id, created_at, last_seen_at, auth_method) VALUES (?, ?, ?, ?, ?, ?)").bind(hash, orgId, userId, now, now, method),
    d1.prepare("UPDATE platform_users SET last_active_at = ?, sessions = sessions + 1 WHERE id = ?").bind(now, userId),
  ]);
}

/** Tanınan tarayıcılar kullanıcı tercihlerinde (knownDevices, son 20) tutulur; ilk cihaz ve tanınan cihaz uyarı üretmez. */
async function newDeviceAlert(d1: D1Like, userId: string, orgId: string, device: string) {
  const user = await d1.prepare("SELECT name, email, preferences FROM platform_users WHERE id = ?").bind(userId).first<{ name: string; email: string; preferences: string }>();
  if (!user) return;
  let prefs: { security?: { loginAlerts?: boolean }; knownDevices?: string[] } & Record<string, unknown> = {};
  try { prefs = JSON.parse(user.preferences || "{}"); } catch { prefs = {}; }
  const known = Array.isArray(prefs.knownDevices) ? prefs.knownDevices : [];
  if (known.includes(device)) return;
  await d1.prepare("UPDATE platform_users SET preferences = ? WHERE id = ?").bind(JSON.stringify({ ...prefs, knownDevices: [device, ...known].slice(0, 20) }), userId).run();
  if (!known.length || prefs.security?.loginAlerts === false) return;
  runInBackground(() => sendLoginAlert(d1, user, orgId));
}

async function sendLoginAlert(d1: D1Like, user: { name: string; email: string }, orgId: string) {
  const when = new Date().toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", dateStyle: "long", timeStyle: "short" });
  await sendEmail(d1, { to: user.email, orgId, template: "login_alert", subject: "Qualytiq hesabınıza yeni bir cihazdan giriş yapıldı",
    text: `Merhaba ${firstName(user.name)},

Hesabınıza ${when} tarihinde daha önce kullanılmamış bir tarayıcıdan giriş yapıldı.

Bu siz değilseniz hemen şifrenizi değiştirin ve Hesabım › Güvenlik › Açık oturumlar bölümünden tanımadığınız oturumu kapatın: ${await appUrl(requestOrigin())}/account/security` });
}


/** Bulunmayan kullanıcıda karşılaştırılacak sahte özet (izolat başına bir kez üretilir). */
let dummyCredential: Promise<{ hash: string; salt: string }> | null = null;
const dummy = () => (dummyCredential ??= hashPassword(randomToken(16)));

/** Şifreli hesabı olan kullanıcı (e-posta tektir: aynı e-postayla ikinci hesap açılamaz). */
const credentialed = (d1: D1Like, email: string) => d1.prepare("SELECT id, org_id, name, status, password_hash, password_salt FROM platform_users WHERE email = ? AND password_hash IS NOT NULL AND status NOT IN ('deleted') ORDER BY last_active_at DESC LIMIT 1")
  .bind(email).first<{ id: string; org_id: string; name: string; status: string; password_hash: string; password_salt: string }>();

/** Kayıt: yeni işletme + Owner, ya da davet koduyla mevcut işletmeye katılım. Tarayıcı oturumu açılır. */
export async function signup(body: Record<string, unknown>) {
  const d1 = await db();
  const clientId = clientIdOf(body);
  const email = emailOf(body.email);
  const password = typeof body.password === "string" ? body.password : "";
  const name = text(body.name, 80);
  if (!EMAIL_PATTERN.test(email)) throw bad("Geçerli bir e-posta adresi girin.");
  if (name.length < 2) throw bad("Adınızı ve soyadınızı girin.");
  // Bot tuzağı: insan kullanıcı bu alanı görmez (ekran okuyucudan da gizli); doluysa otomatik kayıttır.
  if (text(body.website, 200)) throw bad("Kayıt tamamlanamadı. Sayfayı yenileyip tekrar deneyin.");
  checkPassword(password);
  if (await credentialed(d1, email)) throw new AdminHttpError(409, "Bu e-postayla bir hesap zaten var. Giriş yapın veya şifrenizi sıfırlayın.");
  const { hash, salt } = await hashPassword(password);
  const now = nowIso();

  // Davet koduyla katılım (Ekip › Davetler'de üretilen bağlantının kodu veya bağlantının kendisi).
  const inviteRaw = text(body.invite, 300);
  if (inviteRaw) {
    const code = inviteRaw.split("/").filter(Boolean).pop() ?? "";
    if (!/^[A-Za-z0-9_-]{16,80}$/.test(code)) throw bad("Davet kodu geçersiz. Yöneticinizin gönderdiği bağlantıyı veya kodu olduğu gibi yapıştırın.");
    const row = await d1.prepare("SELECT code_hash, org_id, user_id, expires_at, used_at FROM access_codes WHERE code_hash = ?").bind(await sha256Hex(code)).first<{ code_hash: string; org_id: string; user_id: string; expires_at: string; used_at: string | null }>();
    const invited = row ? await d1.prepare("SELECT id, email, status FROM platform_users WHERE id = ?").bind(row.user_id).first<{ id: string; email: string; status: string }>() : null;
    if (!row || row.used_at || new Date(row.expires_at).getTime() < Date.now() || !invited || invited.status !== "invited") throw new AdminHttpError(410, "Bu davetin süresi dolmuş veya kullanılmış. Yöneticinizden yeni bağlantı isteyin.");
    if (invited.email && invited.email !== email) throw bad(`Bu davet ${invited.email} adresine gönderildi; kayıtta aynı e-postayı kullanın.`);
    // Askıya alınan ya da silinen işletmenin bekleyen daveti kabul edilemez (askıya alma yalnız etkin kullanıcıları kapatır).
    const inviteOrg = await d1.prepare("SELECT status FROM organizations WHERE id = ?").bind(row.org_id).first<{ status: string }>();
    if (!inviteOrg || inviteOrg.status === "suspended" || inviteOrg.status === "deleted") throw new AdminHttpError(410, "Bu davet artık geçerli değil. Yöneticinizle iletişime geçin.");
    // Davet kodu atomik olarak sahiplenilir: aynı bağlantıyla eşzamanlı iki kayıt yalnız birini geçirir.
    const claimed = await d1.prepare("UPDATE access_codes SET used_at = ? WHERE code_hash = ? AND used_at IS NULL").bind(now, row.code_hash).run() as { meta?: { changes?: number } };
    if (claimed?.meta?.changes === 0) throw new AdminHttpError(410, "Bu davetin süresi dolmuş veya kullanılmış. Yöneticinizden yeni bağlantı isteyin.");
    // Davet bu e-postaya gönderildiği için adres kanıtlanmış sayılır.
    await d1.prepare("UPDATE platform_users SET name = ?, status = 'active', password_hash = ?, password_salt = ?, last_active_at = ?, email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ? AND status = 'invited'").bind(name, hash, salt, now, now, invited.id).run();
    await bindClient(d1, clientId, row.org_id, invited.id, "password");
    await recordConsents(d1, row.org_id, email, body.consents);
    await seedConsentPreferences(d1, invited.id, body.consents);
    return subscription(d1, row.org_id, invited.id);
  }

  // /admin › Ayarlar › Yeni kayıtlar kapalıysa yalnız davetle katılım açıktır.
  if ((await setting(d1, "signup_open", "true")) === "false") throw new AdminHttpError(403, "Yeni kayıtlar şu an kapalı. Bir işletmeye yalnız davetle katılabilirsiniz.");
  const business = (body.business && typeof body.business === "object" ? body.business : {}) as Record<string, unknown>;
  const trialDays = Number(await setting(d1, "trial_days", "14"));
  const trialQuota = Number(await setting(d1, "trial_ai_quota", "10"));
  const orgId = newId("org");
  const userId = newId("usr");
  // Çift tıklanan kayıt aynı e-postayla iki işletme açmasın: toplu işlem tek işlemdir; işletme yalnız bu e-postalı hesap yoksa,
  // kullanıcı yalnız işletmesi eklendiyse yazılır.
  await d1.batch([
    d1.prepare(`INSERT INTO organizations (id, name, sector, country, city, owner_email, plan, billing_cycle, status, mrr_cents, extra_seats, branches, ai_quota, ai_used, ai_bonus, trial_ends_at, renews_at, notes, tags, created_at, updated_at)
      SELECT ?, ?, ?, ?, ?, ?, 'trial', 'monthly', 'trial', 0, 0, ?, ?, 0, 0, ?, NULL, '', '', ?, ? WHERE NOT EXISTS (SELECT 1 FROM platform_users WHERE email = ? AND password_hash IS NOT NULL AND status NOT IN ('deleted'))`)
      .bind(orgId, text(business.name, 120) || "Adsız işletme", text(business.sector, 60) || "Belirtilmedi", text(business.country, 60) || "Türkiye", text(business.city, 60) || "—", email,
        Math.max(1, Number.parseInt(text(business.branches, 6), 10) || 1), trialQuota, new Date(Date.now() + trialDays * 86_400_000).toISOString(), now, now, email),
    d1.prepare("INSERT INTO platform_users (id, org_id, name, email, role, status, two_factor, sessions, last_active_at, created_at, password_hash, password_salt) SELECT ?, ?, ?, ?, 'Owner', 'active', 0, 0, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM organizations WHERE id = ?)")
      .bind(userId, orgId, name, email, now, now, hash, salt, orgId),
  ]);
  if (!(await d1.prepare("SELECT id FROM platform_users WHERE id = ?").bind(userId).first<{ id: string }>())) throw new AdminHttpError(409, "Bu e-postayla bir hesap zaten var. Giriş yapın veya şifrenizi sıfırlayın.");
  await bindClient(d1, clientId, orgId, userId, "password");
  await recordConsents(d1, orgId, email, body.consents);
  await seedConsentPreferences(d1, userId, body.consents);
  await saveSignupDetails(d1, orgId, userId, email, business, body.profile);
  // Davet kampanyası (2026-12-11): /signup?ref=KOD ile gelen işletme davet edene bağlanır; ödül ilk ücretli ödemede verilir.
  const ref = text(body.ref, 16).toUpperCase();
  if (/^[A-Z0-9]{6,16}$/.test(ref)) await d1.prepare("UPDATE organizations SET referred_by = (SELECT id FROM organizations WHERE referral_code = ? AND id <> ?) WHERE id = ? AND referred_by IS NULL").bind(ref, orgId, orgId).run();
  const origin = await appUrl(requestOrigin());
  runInBackground(() => sendVerificationEmail(d1, { id: userId, orgId, name, email }));
  runInBackground(() => sendTemplate(d1, "welcome", email, {
    first_name: firstName(name), business_name: text(business.name, 120) || "İşletmeniz", trial_days: trialDays, trial_ai_quota: trialQuota, dashboard_url: `${origin}/dashboard`,
  }, { orgId }));
  return subscription(d1, orgId, userId);
}

/**
 * Kayıtta girilen işletme ve profil bilgisi sunucuya yazılır (önceden yalnız tarayıcıda kalıyordu): işletme alanları Şirket ayarları ile
 * aynı anahtarlara (business.*, legal.*), tanışma yanıtları onboarding.* altına; pozisyon ve telefon kullanıcı kaydına.
 */
async function saveSignupDetails(d1: D1Like, orgId: string, userId: string, email: string, business: Record<string, unknown>, rawProfile: unknown) {
  const profile = (rawProfile && typeof rawProfile === "object" ? rawProfile : {}) as Record<string, unknown>;
  const list = (value: unknown, max: number) => (Array.isArray(value) ? value.map((item) => text(item, 60)).filter(Boolean).slice(0, max) : []);
  const country = text(business.countryCode, 2).toUpperCase();
  const logo = text(business.logo, 180_000);
  const settings = {
    business: {
      name: text(business.name, 120), brand: text(business.name, 120), legalName: text(business.legalName, 160), sector: text(business.sector, 60),
      description: text(business.description, 240), website: text(business.website, 200), phone: text(business.phone, 30), email: text(business.email, 120),
      ...(country ? { country } : {}), city: text(business.city, 60), district: text(business.district, 60), address: text(business.address, 200),
      employees: text(business.employees, 20), googleProfile: text(business.googleProfile, 300),
      ...(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(logo) ? { logo } : {}),
    },
    legal: { title: text(business.legalName, 160), taxNumber: text(business.taxNumber, 20).replace(/\s/g, ""), invoiceEmail: text(business.email, 120) || email, sameAddress: true },
    onboarding: {
      workType: text(profile.workType, 60), workplace: text(profile.workplace, 120), teamSize: text(profile.teamSize, 20), heardFrom: text(profile.heardFrom, 80),
      goals: list(profile.goals, 12), platforms: list(profile.platforms, 20), completedAt: nowIso(),
    },
  };
  await d1.batch([
    d1.prepare("INSERT INTO org_settings (org_id, settings, updated_at) VALUES (?, ?, ?) ON CONFLICT(org_id) DO UPDATE SET settings = excluded.settings, updated_at = excluded.updated_at").bind(orgId, JSON.stringify(settings), nowIso()),
    d1.prepare("UPDATE platform_users SET title = ?, phone = ? WHERE id = ?").bind(text(profile.position, 80) || null, text(profile.phone, 30) || null, userId),
  ]);
}

/** Giriş: şifre doğrulanır ve bu tarayıcı kullanıcıya bağlanır. */
export async function login(body: Record<string, unknown>) {
  const d1 = await db();
  const clientId = clientIdOf(body);
  const email = emailOf(body.email);
  const password = typeof body.password === "string" ? body.password : "";
  if (!EMAIL_PATTERN.test(email) || !password) throw bad("E-posta ve şifrenizi girin.");
  const key = `customer:${email}`;
  const attempt = await beginAttempt(d1, key);
  if (attempt === null) throw new AdminHttpError(429, "Çok fazla başarısız deneme. 15 dakika sonra tekrar deneyin veya şifrenizi sıfırlayın.");
  const user = await credentialed(d1, email);
  const reference = user ?? { password_salt: (await dummy()).salt, password_hash: (await dummy()).hash };
  const matches = await verifyPassword(password, reference.password_salt, reference.password_hash);
  const valid = Boolean(user) && matches;
  if (valid) await passAttempt(d1, attempt);
  if (!user || !valid) throw new AdminHttpError(401, "E-posta veya şifre hatalı.");
  if (user.status === "suspended") throw new AdminHttpError(403, "Hesabınız askıya alınmış. İşletme yöneticinizle görüşün.");
  // Eski biçimdeki şifre özeti, şifre doğrulanmışken güncel biçime (PBKDF2-SHA512) çevrilir.
  if (needsRehash(user.password_hash)) {
    const upgraded = await hashPassword(password);
    await d1.prepare("UPDATE platform_users SET password_hash = ?, password_salt = ? WHERE id = ?").bind(upgraded.hash, upgraded.salt, user.id).run();
  }
  // İki adımlı doğrulama açıksa oturum ancak kod doğrulanınca açılır (5 dakika geçerli tek kullanımlık adım).
  const factor = await d1.prepare("SELECT two_factor, totp_secret FROM platform_users WHERE id = ?").bind(user.id).first<{ two_factor: number; totp_secret: string | null }>();
  if (factor?.two_factor && factor.totp_secret) {
    const challenge = randomToken(24);
    await d1.prepare("INSERT INTO login_challenges (token_hash, user_id, org_id, attempts, expires_at, created_at) VALUES (?, ?, ?, 0, ?, ?)")
      .bind(await sha256Hex(challenge), user.id, user.org_id, new Date(Date.now() + 5 * 60_000).toISOString(), nowIso()).run();
    return { twoFactor: true as const, challenge };
  }
  await bindClient(d1, clientId, user.org_id, user.id, "password");
  return subscription(d1, user.org_id, user.id);
}

const normalizeRecovery = (code: string) => code.replace(/[^a-z2-7]/g, "").replace(/^(.{4})(.{4})$/, "$1-$2");

/** Girişin ikinci adımı: doğrulayıcı uygulamasındaki 6 haneli kod veya tek kullanımlık kurtarma kodu. 5 hatalı denemede adım düşer. */
export async function loginTwoFactor(body: Record<string, unknown>) {
  const d1 = await db();
  const clientId = clientIdOf(body);
  const challengeHash = await sha256Hex(text(body.challenge, 120));
  const challenge = await d1.prepare("SELECT user_id, org_id, attempts, expires_at, auth_method FROM login_challenges WHERE token_hash = ?").bind(challengeHash).first<{ user_id: string; org_id: string; attempts: number; expires_at: string; auth_method: string | null }>();
  if (!challenge || new Date(challenge.expires_at).getTime() < Date.now() || challenge.attempts >= 5) {
    await d1.prepare("DELETE FROM login_challenges WHERE token_hash = ?").bind(challengeHash).run();
    throw new AdminHttpError(410, "Doğrulama süresi doldu. E-posta ve şifrenizle yeniden giriş yapın.");
  }
  // Kullanıcı başına başarısız kod sayacı: şifreyi bilen biri yeni adımlar açarak (her biri 5 deneme) kodu deneyip bulamasın.
  const twoFactorKey = `2fa:${challenge.user_id}`;
  const attempt = await beginAttempt(d1, twoFactorKey);
  if (attempt === null) throw new AdminHttpError(429, "Çok fazla hatalı kod denendi. 15 dakika sonra tekrar deneyin.");
  const user = await d1.prepare("SELECT totp_secret, recovery_codes, status FROM platform_users WHERE id = ?").bind(challenge.user_id).first<{ totp_secret: string | null; recovery_codes: string | null; status: string }>();
  const secret = await decryptSecret<string>(user?.totp_secret);
  const code = text(body.code, 20).toLowerCase();
  // Aynı kod (aynı ya da daha eski adım) ikinci kez kabul edilmez; güncelleme atomiktir.
  const step = secret ? await matchTotpStep(secret, code) : null;
  let valid = false;
  if (step !== null) {
    const used = await d1.prepare("UPDATE platform_users SET totp_last_step = ? WHERE id = ? AND (totp_last_step IS NULL OR totp_last_step < ?)").bind(step, challenge.user_id, step).run() as { meta?: { changes?: number } };
    valid = used?.meta?.changes !== 0;
  }
  let remaining: string[] | null = null;
  if (!valid && normalizeRecovery(code).length === 9) {
    const hashes = ((): string[] => { try { return JSON.parse(user?.recovery_codes ?? "[]"); } catch { return []; } })();
    const hash = await sha256Hex(normalizeRecovery(code));
    if (hashes.includes(hash)) {
      remaining = hashes.filter((item) => item !== hash);
      // Kod, liste okunduğu hâliyle duruyorsa düşülür: aynı kurtarma kodu eşzamanlı iki istekte iki kez kabul edilmez.
      const used = await d1.prepare("UPDATE platform_users SET recovery_codes = ? WHERE id = ? AND recovery_codes = ?").bind(JSON.stringify(remaining), challenge.user_id, user?.recovery_codes ?? "").run() as { meta?: { changes?: number } };
      valid = used?.meta?.changes !== 0;
    }
  }
  if (!valid || !user || user.status === "suspended" || user.status === "deleted") {
    await d1.prepare("UPDATE login_challenges SET attempts = attempts + 1 WHERE token_hash = ?").bind(challengeHash).run();
    throw new AdminHttpError(401, "Kod hatalı. Uygulamadaki güncel kodu veya bir kurtarma kodunu girin.");
  }
  await passAttempt(d1, attempt);
  await d1.prepare("DELETE FROM login_challenges WHERE token_hash = ?").bind(challengeHash).run();
  // Giriş bağlantısından açılan adım aynı yöntemle bağlanır (şifre sıfırlama penceresi mevcut şifreyi istemez).
  await bindClient(d1, clientId, challenge.org_id, challenge.user_id, challenge.auth_method === "access" ? "access" : challenge.auth_method === "google" ? "google" : "password");
  return { ...(await subscription(d1, challenge.org_id, challenge.user_id)), recoveryCodesLeft: remaining ? remaining.length : undefined };
}

/** Çıkış: bu tarayıcının oturum bağı silinir. */
export async function logout(body: Record<string, unknown>) {
  const d1 = await db();
  await d1.prepare("DELETE FROM customer_clients WHERE client_hash = ?").bind(await sha256Hex(clientIdOf(body))).run();
  return { ok: true };
}

/**
 * Şifre belirleme/değiştirme. Mevcut şifre gerekir; yalnız şifresi hiç olmayan kullanıcı (eski kayıt) veya son 1 saat içinde
 * tek kullanımlık giriş bağlantısıyla açılmış oturum mevcut şifre olmadan yeni şifre belirleyebilir (şifre sıfırlama yolu).
 */
export async function changePassword(body: Record<string, unknown>) {
  const d1 = await db();
  const clientId = clientIdOf(body);
  const identity = await resolveClient(d1, clientId);
  if (!identity) throw new AdminHttpError(401, "Oturum açmanız gerekiyor.");
  const next = typeof body.next === "string" ? body.next : "";
  checkPassword(next);
  const user = await d1.prepare("SELECT password_hash, password_salt FROM platform_users WHERE id = ?").bind(identity.userId).first<{ password_hash: string | null; password_salt: string | null }>();
  const binding = await d1.prepare("SELECT auth_method, created_at FROM customer_clients WHERE client_hash = ?").bind(await sha256Hex(clientId)).first<{ auth_method: string; created_at: string }>();
  const resetWindow = binding?.auth_method === "access" && Date.now() - new Date(binding.created_at).getTime() < 3_600_000;
  if (user?.password_hash && !resetWindow) {
    // Ele geçirilmiş oturumla mevcut şifre deneme yoluyla bulunamasın (e-posta değişikliğiyle aynı kilit).
    const key = `password-change:${identity.userId}`;
    const attempt = await beginAttempt(d1, key);
    if (attempt === null) throw new AdminHttpError(429, "Çok fazla başarısız deneme. 15 dakika sonra tekrar deneyin.");
    const current = typeof body.current === "string" ? body.current : "";
    const valid = Boolean(current && await verifyPassword(current, user.password_salt ?? "", user.password_hash));
    if (valid) await passAttempt(d1, attempt);
    if (!valid) throw new AdminHttpError(403, "Mevcut şifre hatalı.");
  }
  const { hash, salt } = await hashPassword(next);
  const keep = await sha256Hex(clientId);
  // Şifre değişince bu tarayıcı dışındaki oturumlar kapanır.
  await d1.batch([
    d1.prepare("UPDATE platform_users SET password_hash = ?, password_salt = ? WHERE id = ?").bind(hash, salt, identity.userId),
    d1.prepare("DELETE FROM customer_clients WHERE user_id = ? AND client_hash != ?").bind(identity.userId, keep),
    // Eski şifreyle açılmış, kod bekleyen giriş adımları da düşer.
    d1.prepare("DELETE FROM login_challenges WHERE user_id = ?").bind(identity.userId),
    d1.prepare("UPDATE customer_clients SET auth_method = 'password' WHERE client_hash = ?").bind(keep),
  ]);
  await addActivity(d1, identity.userId, "Şifre değiştirildi", "Diğer oturumlar kapatıldı");
  const owner = await d1.prepare("SELECT name, email FROM platform_users WHERE id = ?").bind(identity.userId).first<{ name: string; email: string }>();
  if (owner?.email) runInBackground(() => sendSecurityAlert(d1, { to: owner.email, orgId: identity.orgId, name: owner.name, subject: "Qualytiq şifreniz değiştirildi", change: "Qualytiq hesabınızın şifresi değiştirildi ve diğer cihazlardaki oturumlar kapatıldı." }));
  return { ok: true };
}

/** Profil fotoğrafı: yalnız küçük resim data URL'si (JPEG/PNG/WebP, en fazla ~150 KB) kabul edilir; null fotoğrafı kaldırır. */
const AVATAR_PATTERN = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
export async function setAvatar(body: Record<string, unknown>) {
  const d1 = await db();
  const identity = await resolveClient(d1, clientIdOf(body));
  if (!identity) throw new AdminHttpError(401, "Oturum açmanız gerekiyor.");
  const avatar = body.avatar === null ? null : typeof body.avatar === "string" ? body.avatar : undefined;
  if (avatar === undefined) throw bad("Fotoğraf bulunamadı.");
  if (avatar !== null && (!AVATAR_PATTERN.test(avatar) || avatar.length > 76_000)) throw bad("Fotoğraf JPEG, PNG veya WebP olmalı ve en fazla 55 KB olmalı.");
  await d1.prepare("UPDATE platform_users SET avatar = ? WHERE id = ?").bind(avatar, identity.userId).run();
  return { ok: true };
}

/**
 * Giriş e-postasını değiştirme: mevcut şifre gerekir (doğrulama e-postası servisi bağlanana kadar kimlik şifreyle kanıtlanır).
 * Yeni adres başka bir hesapta kullanılıyorsa reddedilir; sahibi olunan işletmelerin sahip e-postası da güncellenir.
 */
export async function changeEmail(body: Record<string, unknown>) {
  const d1 = await db();
  const clientId = clientIdOf(body);
  const identity = await resolveClient(d1, clientId);
  if (!identity) throw new AdminHttpError(401, "Oturum açmanız gerekiyor.");
  const email = emailOf(body.email);
  if (!EMAIL_PATTERN.test(email)) throw bad("Geçerli bir e-posta adresi girin.");
  const user = await d1.prepare("SELECT email, password_hash, password_salt, two_factor, totp_secret, recovery_codes FROM platform_users WHERE id = ?").bind(identity.userId)
    .first<{ email: string; password_hash: string | null; password_salt: string | null; two_factor: number; totp_secret: string | null; recovery_codes: string | null }>();
  if (!user) throw new AdminHttpError(401, "Oturum açmanız gerekiyor.");
  if (user.email === email) throw bad("Yeni adres mevcut adresinizle aynı.");
  const key = `email-change:${identity.userId}`;
  const attempt = await beginAttempt(d1, key);
  if (attempt === null) throw new AdminHttpError(429, "Çok fazla başarısız deneme. 15 dakika sonra tekrar deneyin.");
  const current = typeof body.password === "string" ? body.password : "";
  const valid = Boolean(user.password_hash && current && await verifyPassword(current, user.password_salt ?? "", user.password_hash));
  if (valid) await passAttempt(d1, attempt);
  if (!valid) throw new AdminHttpError(403, "Şifre hatalı.");
  // 2FA açıksa giriş adresi (kurtarma kanalı) yalnız şifreyle değişmez: doğrulayıcı veya kurtarma kodu da istenir.
  if (user.two_factor && user.totp_secret) await confirmSecondFactor(d1, identity.userId, user, body.code);
  const taken = await d1.prepare("SELECT id FROM platform_users WHERE email = ? AND id != ? AND status NOT IN ('deleted') LIMIT 1").bind(email, identity.userId).first<{ id: string }>();
  if (taken) throw new AdminHttpError(409, "Bu e-posta başka bir hesapta kullanılıyor.");
  // Yeni adres doğrulanana kadar doğrulanmamış sayılır; bağlantı yeni adrese gider.
  await d1.batch([
    d1.prepare("UPDATE platform_users SET email = ?, email_verified_at = NULL WHERE id = ?").bind(email, identity.userId),
    // Eski adrese gitmiş, kullanılmamış doğrulama bağlantısı yeni adresi doğrulayamasın (yeni bağlantı arka planda gönderilir).
    // Eski adrese gitmiş şifre sıfırlama bağlantıları da düşer: eski posta kutusuna erişen biri hesabı ele geçiremesin.
    d1.prepare("DELETE FROM access_codes WHERE user_id = ? AND used_at IS NULL AND created_by IN ('email-verify', 'password-reset')").bind(identity.userId),
    d1.prepare("UPDATE organizations SET owner_email = ?, updated_at = ? WHERE id = ? AND owner_email = ?").bind(email, nowIso(), identity.orgId, user.email),
    // Açık KVKK başvurusu yeni adresi izler; yoksa silme tamamlanınca kullanıcı bulunamaz.
    d1.prepare("UPDATE data_requests SET email = ? WHERE org_id = ? AND email = ? AND status IN ('received','in_progress')").bind(email, identity.orgId, user.email),
  ]);
  const profile = await d1.prepare("SELECT name FROM platform_users WHERE id = ?").bind(identity.userId).first<{ name: string }>();
  runInBackground(() => sendVerificationEmail(d1, { id: identity.userId, orgId: identity.orgId, name: profile?.name ?? "", email }));
  // Eski adrese uyarı: şifre ele geçirilip adres değiştirildiyse gerçek sahip haberdar olur (yeni adres maskelenir).
  const masked = email.replace(/^(.).*?(@.*)$/, "$1•••$2");
  runInBackground(() => sendEmail(d1, {
    to: user.email, orgId: identity.orgId, template: "security:email-changed", subject: "Qualytiq hesabınızın e-posta adresi değiştirildi",
    text: `Merhaba ${firstName(profile?.name ?? "")},\n\nQualytiq hesabınızın giriş e-postası ${masked} olarak değiştirildi.\n\nBu değişikliği siz yaptıysanız bir şey yapmanıza gerek yok. Siz yapmadıysanız bu e-postayı yanıtlayarak hemen destek ekibimize yazın; hesabınızı birlikte güvenceye alalım.`,
  }));
  return { ok: true, email };
}

/**
 * Şifre sıfırlama: kayıtlı adrese 1 saat geçerli tek kullanımlık bağlantı (/access/<kod>?next=/reset-password) e-postalanır;
 * bağlantıyla açılan oturum 1 saat içinde mevcut şifre olmadan yeni şifre belirler (changePassword). Hesabın varlığı yanıttan anlaşılmaz.
 * E-posta servisi yapılandırılmamışsa veya gönderim başarısızsa talep destek ekibine düşer (/admin › Destek talepleri).
 */
export async function requestPasswordReset(body: Record<string, unknown>) {
  const d1 = await db();
  const email = emailOf(body.email);
  if (!EMAIL_PATTERN.test(email)) throw bad("Geçerli bir e-posta adresi girin.");
  const key = `reset:${email}`;
  if ((await beginAttempt(d1, key)) === null) return { ok: true };
  const user = await d1.prepare("SELECT id, org_id, name FROM platform_users WHERE email = ? AND status NOT IN ('deleted') ORDER BY last_active_at DESC LIMIT 1").bind(email).first<{ id: string; org_id: string; name: string }>();
  if (user) {
    const code = randomToken(24);
    await d1.batch([
      d1.prepare("DELETE FROM access_codes WHERE user_id = ? AND used_at IS NULL AND created_by = 'password-reset'").bind(user.id),
      d1.prepare("INSERT INTO access_codes (code_hash, org_id, user_id, created_by, expires_at, used_at, created_at) VALUES (?, ?, ?, 'password-reset', ?, NULL, ?)")
        .bind(await sha256Hex(code), user.org_id, user.id, new Date(Date.now() + 3_600_000).toISOString(), nowIso()),
    ]);
    const resetUrl = `${await appUrl(requestOrigin())}/access/${code}?next=/reset-password`;
    // Gönderim arka planda: kayıtlı adreste yanıt e-posta servisini beklemez, süre farkından hesabın varlığı anlaşılmaz.
    runInBackground(async () => {
      const sent = await sendTemplate(d1, "password_reset", email, { first_name: firstName(user.name), reset_url: resetUrl, expires_minutes: 60 }, { orgId: user.org_id });
      if (sent.sent) return;
      const id = newId("tkt");
      const now = nowIso();
      await d1.batch([
        d1.prepare("INSERT INTO support_tickets (id, number, org_id, requester_email, subject, category, priority, status, assignee_id, created_at, updated_at) SELECT ?, COALESCE(MAX(number), 1000) + 1, ?, ?, 'Şifre sıfırlama talebi', 'account', 'high', 'open', NULL, ?, ? FROM support_tickets")
          .bind(id, user.org_id, email, now, now),
        d1.prepare("INSERT INTO ticket_messages (id, ticket_id, author, author_type, body, created_at) VALUES (?, ?, ?, 'customer', ?, ?)")
          .bind(newId("msg"), id, user.name || email, `${email} adresi için şifre sıfırlama istendi. Kimliği doğrulayıp kullanıcıya tek kullanımlık giriş bağlantısı gönderin; bağlantıyla açılan oturumda Hesabım › Güvenlik'ten yeni şifre belirlenir.`, now),
      ]);
    });
  }
  return { ok: true };
}

/* ---------------------------------------------------------------- Oturumlar */

const METHOD_LABELS: Record<string, string> = { password: "E-posta ve şifre", access: "Tek kullanımlık bağlantı", legacy: "Eski oturum" };

/** Kullanıcının açık tarayıcı oturumları (en son etkin olan üstte). */
export async function listSessions(clientId: unknown) {
  const d1 = await db();
  const identity = await resolveClient(d1, clientId);
  if (!identity) throw new AdminHttpError(401, "Oturum açmanız gerekiyor.");
  const current = await sha256Hex(String(clientId));
  const rows = (await d1.prepare("SELECT client_hash, created_at, last_seen_at, auth_method FROM customer_clients WHERE user_id = ? ORDER BY last_seen_at DESC LIMIT 30").bind(identity.userId)
    .all<{ client_hash: string; created_at: string; last_seen_at: string; auth_method: string }>()).results;
  return { sessions: rows.map((row) => ({ id: row.client_hash.slice(0, 16), createdAt: row.created_at, lastSeenAt: row.last_seen_at, method: METHOD_LABELS[row.auth_method] ?? row.auth_method, current: row.client_hash === current })) };
}

/** Oturum kapatma: id verilirse o oturum, verilmezse bu tarayıcı dışındaki bütün oturumlar. */
export async function revokeSessions(body: Record<string, unknown>) {
  const d1 = await db();
  const clientId = clientIdOf(body);
  const identity = await resolveClient(d1, clientId);
  if (!identity) throw new AdminHttpError(401, "Oturum açmanız gerekiyor.");
  const current = await sha256Hex(clientId);
  const id = typeof body.id === "string" && /^[a-f0-9]{16}$/.test(body.id) ? body.id : null;
  if (id) await d1.prepare("DELETE FROM customer_clients WHERE user_id = ? AND substr(client_hash, 1, 16) = ? AND client_hash != ?").bind(identity.userId, id, current).run();
  else await d1.prepare("DELETE FROM customer_clients WHERE user_id = ? AND client_hash != ?").bind(identity.userId, current).run();
  return { ok: true };
}
