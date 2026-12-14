/*
 * Yalnız sunucu: Cloudflare bağlamaları, gizli değerler ve kriptografi yardımcıları.
 * Gizli değerler Cloudflare'de `wrangler secret put`, yerelde `.env.local` ile verilir.
 */

/** D1 bağlamasının kullandığımız asgari yüzeyi (workers-types kurulu değil). */
export type D1Statement = { bind(...values: unknown[]): D1Statement; run(): Promise<unknown>; all<T = unknown>(): Promise<{ results: T[] }>; first<T = unknown>(): Promise<T | null> };
export type D1Like = { prepare(query: string): D1Statement; batch(statements: D1Statement[]): Promise<unknown[]> };

async function workerEnv(): Promise<Record<string, unknown>> {
  try {
    const { env } = await import("cloudflare:workers");
    return env;
  } catch {
    return {};
  }
}

/** Ortam değişkeni (Cloudflare gizli değeri veya yerelde .env.local). */
export async function envSecret(name: string): Promise<string | undefined> {
  const value = (await workerEnv())[name];
  if (typeof value === "string" && value) return value;
  return typeof process !== "undefined" ? process.env[name] || undefined : undefined;
}

/** Yalnız ortamdan okunan değerler (ilk yönetici hesabı); panelden tanımlanamaz. */
const ENV_ONLY = new Set(["ADMIN_EMAIL", "ADMIN_PASSWORD"]);
let panelCache: { at: number; values: Map<string, string> } | null = null;
let generatedSecret: string | null = null;

/** Panelden kaydedilen değer değişince önbellek boşaltılır (lib/admin/server/secrets.ts). */
export function invalidateSecretCache() {
  panelCache = null;
}

/** /admin › Ayarlar › Servisler'de kaydedilen değerler (30 sn önbellek; gizliler APP_SECRET ile çözülür). */
async function panelSecrets() {
  if (panelCache && Date.now() - panelCache.at < 30_000) return panelCache.values;
  const values = new Map<string, string>();
  try {
    const rows = (await (await getD1()).prepare("SELECT key, value FROM platform_secrets").all<{ key: string; value: string }>()).results;
    for (const row of rows) {
      const value = SEALED_PATTERN.test(row.value) ? await decryptSecret<string>(row.value) : row.value;
      if (value) values.set(row.key, value);
    }
  } catch {
    // Tablo henüz kurulmadıysa (ilk istek) yalnız ortam değişkenleri geçerlidir.
  }
  panelCache = { at: Date.now(), values };
  return values;
}

/**
 * APP_SECRET ortamda yoksa veritabanında bir kez üretilen sır kullanılır (kurulumsuz çalışma). Üretimde ortam değişkeni önerilir;
 * sonradan ortama farklı bir değer girilirse panelde kayıtlı gizliler ve platform bağlantıları yeniden girilmelidir.
 */
async function generatedAppSecret() {
  if (generatedSecret) return generatedSecret;
  try {
    const d1 = await getD1();
    const row = await d1.prepare("SELECT value FROM system_settings WHERE key = 'app_secret_generated'").first<{ value: string }>();
    if (row?.value) return (generatedSecret = row.value);
    const value = randomToken(32);
    await d1.prepare("INSERT OR IGNORE INTO system_settings (key, value, updated_at, updated_by) VALUES ('app_secret_generated', ?, ?, 'system')").bind(value, nowIso()).run();
    const stored = await d1.prepare("SELECT value FROM system_settings WHERE key = 'app_secret_generated'").first<{ value: string }>();
    return (generatedSecret = stored?.value ?? value);
  } catch {
    return undefined;
  }
}

/** Gizli değer: önce ortam değişkeni, yoksa /admin panelinde kaydedilen değer. */
export async function readSecret(name: string): Promise<string | undefined> {
  const fromEnv = await envSecret(name);
  if (fromEnv) return fromEnv;
  if (ENV_ONLY.has(name)) return undefined;
  if (name === "APP_SECRET") return generatedAppSecret();
  return (await panelSecrets()).get(name);
}

/** Değerin kaynağı (yönetim ekranı için). */
export async function secretSource(name: string): Promise<"env" | "panel" | "generated" | null> {
  if (await envSecret(name)) return "env";
  if (name === "APP_SECRET") return (await generatedAppSecret()) ? "generated" : null;
  return (await panelSecrets()).has(name) ? "panel" : null;
}

export async function getD1(): Promise<D1Like> {
  const binding = (await workerEnv()).DB as D1Like | undefined;
  if (!binding) throw new AdminHttpError(503, "Veritabanı bağlantısı (D1 `DB`) bulunamadı. .openai/hosting.json içinde d1 alanı \"DB\" olmalı.");
  return binding;
}

/** API katmanında beklenen hataları durum koduyla taşır. */
export class AdminHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/* ------------------------------------------------------------- Kriptografi */

const encoder = new TextEncoder();

const toHex = (buffer: ArrayBuffer | Uint8Array) => Array.from(buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, "0")).join("");

export function randomToken(bytes = 32) {
  const array = new Uint8Array(bytes);
  crypto.getRandomValues(array);
  return toHex(array);
}

export function newId(prefix: string) {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
}

export async function sha256Hex(value: string) {
  return toHex(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
}

/*
 * Şifre özeti. Güncel biçim PBKDF2-HMAC-SHA512, 100.000 yineleme (Workers'ın PBKDF2 üst sınırı), 64 bayt çıktı, 16 bayt
 * rastgele tuz; özet "pbkdf2-sha512$<yineleme>$<hex>" olarak saklanır, böylece algoritma sonradan yükseltilebilir.
 * Eski kayıtlar (önek yok) PBKDF2-SHA256 100.000'dir; doğru şifreyle girişte needsRehash ile güncel biçime çevrilir.
 * SHA-512, GPU ile kaba kuvvet denemesini SHA-256'ya göre belirgin biçimde pahalılaştırır (OWASP önerisi).
 */
const PASSWORD_ITERATIONS = 100_000;
const PASSWORD_PREFIX = "pbkdf2-sha512$";
const PASSWORD_CURRENT = `${PASSWORD_PREFIX}${PASSWORD_ITERATIONS}$`;

async function pbkdf2(password: string, salt: string, hash: "SHA-256" | "SHA-512", iterations: number, bits: number) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  return toHex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash, salt: encoder.encode(salt), iterations }, key, bits));
}

export async function hashPassword(password: string, salt = randomToken(16)) {
  return { hash: PASSWORD_CURRENT + (await pbkdf2(password, salt, "SHA-512", PASSWORD_ITERATIONS, 512)), salt };
}

/** Kayıtlı özet güncel biçimde değilse true: doğru şifreyle girişten sonra yeniden özetlenmelidir. */
export const needsRehash = (storedHash: string | null | undefined) => !storedHash?.startsWith(PASSWORD_CURRENT);

/** Uzunluk sızdırmayan sabit süreli karşılaştırma. */
export function timingSafeEqual(a: string, b: string) {
  const length = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let index = 0; index < length; index += 1) diff |= (a.charCodeAt(index) || 0) ^ (b.charCodeAt(index) || 0);
  return diff === 0;
}

export async function verifyPassword(password: string, salt: string, expectedHash: string) {
  if (expectedHash.startsWith(PASSWORD_PREFIX)) {
    const [, rounds, digest] = expectedHash.split("$");
    const iterations = Number(rounds);
    if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > PASSWORD_ITERATIONS || !digest) return false;
    return timingSafeEqual(await pbkdf2(password, salt, "SHA-512", iterations, 512), digest);
  }
  return timingSafeEqual(await pbkdf2(password, salt, "SHA-256", PASSWORD_ITERATIONS, 256), expectedHash);
}

export const nowIso = () => new Date().toISOString();

/* --------------------------------------------- Uygulama sırrı: şifreleme ve imza */

/*
 * `APP_SECRET`: platform belirteçleri (OAuth), TOTP sırları ve imzalı durum değerleri bununla korunur. Yoksa bu özellikler 503 döner.
 * Anahtarlar HKDF-SHA256 ile amaca göre ayrı türetilir (şifreleme ve imza aynı anahtarı paylaşmaz) ve isolate içinde önbelleğe
 * alınır; her istekte yeniden türetilmez. v1 kayıtları (eski SHA-256 türetimi) okunmaya devam eder, yeni kayıtlar v2'dir.
 */
type KeyUsage = "encrypt" | "sign";
type KeyVersion = "v1" | "v2";
const keyCache = new Map<string, Promise<CryptoKey>>();

function importAppKey(material: ArrayBuffer, usage: KeyUsage) {
  return usage === "encrypt"
    ? crypto.subtle.importKey("raw", material, "AES-GCM", false, ["encrypt", "decrypt"])
    : crypto.subtle.importKey("raw", material, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}

async function deriveAppKey(secret: string, usage: KeyUsage, version: KeyVersion) {
  if (version === "v1") return importAppKey(await crypto.subtle.digest("SHA-256", encoder.encode(`${usage}:${secret}`)), usage);
  const base = await crypto.subtle.importKey("raw", encoder.encode(secret), "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: encoder.encode("qualytiq/app-secret/v2"), info: encoder.encode(usage) }, base, 256);
  return importAppKey(bits, usage);
}

async function appKey(usage: KeyUsage, version: KeyVersion = "v2") {
  const secret = await readSecret("APP_SECRET");
  if (!secret || secret.length < 32) throw new AdminHttpError(503, "Sunucu sırrı tanımlı değil (APP_SECRET, en az 32 karakter). Yöneticinize bildirin.");
  // Önbellek anahtarı sırrın kendisini değil özetini taşır; sır değişirse yeni anahtar türetilir.
  const cacheKey = `${version}:${usage}:${await sha256Hex(secret)}`;
  let key = keyCache.get(cacheKey);
  if (!key) {
    key = deriveAppKey(secret, usage, version);
    keyCache.set(cacheKey, key);
    key.catch(() => keyCache.delete(cacheKey));
  }
  return key;
}

/** Şifreli kayıt biçimi: `v1.` veya `v2.` önekli. */
export const SEALED_PATTERN = /^v[12]\./;
/** v2 kayıtlarında ek doğrulama verisi: şifreli metin başka bir biçim/sürüm bağlamında çözülemez. */
const SEAL_AAD = encoder.encode("qualytiq:sealed:v2");

const toBase64Url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromBase64Url = (value: string) => Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), (char) => char.charCodeAt(0));

/** AES-256-GCM ile şifreler; çıktı `v2.<iv>.<şifreli>` (base64url, 96 bit rastgele IV, ek doğrulama verisiyle). */
export async function encryptSecret(value: unknown) {
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: SEAL_AAD }, await appKey("encrypt"), encoder.encode(JSON.stringify(value)));
  return `v2.${toBase64Url(iv)}.${toBase64Url(new Uint8Array(sealed))}`;
}

export async function decryptSecret<T>(sealed: string | null | undefined): Promise<T | null> {
  if (!sealed) return null;
  const [version, iv, data] = sealed.split(".");
  if ((version !== "v1" && version !== "v2") || !iv || !data) return null;
  try {
    const params: AesGcmParams = version === "v2" ? { name: "AES-GCM", iv: fromBase64Url(iv), additionalData: SEAL_AAD } : { name: "AES-GCM", iv: fromBase64Url(iv) };
    const plain = await crypto.subtle.decrypt(params, await appKey("encrypt", version), fromBase64Url(data));
    return JSON.parse(new TextDecoder().decode(plain)) as T;
  } catch {
    return null;
  }
}

/** Kısa ömürlü imzalı değer (OAuth `state` gibi): `<yük>.<imza>`; süresi dolmuş veya değiştirilmişse null. */
export async function signPayload(payload: Record<string, unknown>, ttlMs: number) {
  const body = toBase64Url(encoder.encode(JSON.stringify({ ...payload, exp: Date.now() + ttlMs })));
  const signature = toBase64Url(new Uint8Array(await crypto.subtle.sign("HMAC", await appKey("sign"), encoder.encode(body))));
  return `${body}.${signature}`;
}

export async function verifyPayload<T extends Record<string, unknown>>(token: string | null | undefined): Promise<T | null> {
  const [body, signature] = (token ?? "").split(".");
  if (!body || !signature) return null;
  // Güncel (v2) anahtar; anahtar geçişi sırasında süresi dolmamış eski (v1) imzalar da kabul edilir.
  let valid = false;
  for (const version of ["v2", "v1"] as const) {
    const expected = toBase64Url(new Uint8Array(await crypto.subtle.sign("HMAC", await appKey("sign", version), encoder.encode(body))));
    if (timingSafeEqual(expected, signature)) valid = true;
  }
  if (!valid) return null;
  try {
    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(body))) as T & { exp: number };
    return payload.exp > Date.now() ? payload : null;
  } catch {
    return null;
  }
}

/** Uygulamanın dış adresi: e-posta bağlantıları ve OAuth dönüşleri için (`APP_URL`, yoksa isteğin kökeni). */
export async function appUrl(fallbackOrigin?: string) {
  const configured = (await readSecret("APP_URL"))?.replace(/\/+$/, "");
  return configured || fallbackOrigin || "http://localhost:3000";
}
