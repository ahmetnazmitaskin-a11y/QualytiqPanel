import { randomToken, sha256Hex, type D1Like } from "@/lib/admin/server/runtime";

/*
 * Oturum sabitleme (yalnız sunucu). Panel tarayıcıda bir istemci anahtarı tutar (localStorage, `x-qualytiq-client`); bu
 * anahtar tek başına artık oturum değildir. Giriş, kayıt, 2FA ve tek kullanımlık bağlantı başarılı olunca sunucu rastgele
 * bir belirteci HttpOnly + SameSite=Strict çerezle verir ve `customer_clients.cookie_hash` alanına yalnız SHA-256 özetini
 * yazar. Sonraki her istekte anahtar ve çerez birlikte doğrulanır: JavaScript çereze erişemediği için XSS ile çalınan
 * anahtar başka cihazda işe yaramaz. HTTPS'te çerez `__Host-` önekli ve `Secure`'dur (alt alan adı ya da yol taşıyamaz).
 * Oturum 30 gün kullanılmazsa düşer; her eşitlemede çerez süresi yenilenir.
 *
 * Oturum ipucu: oturum çereziyle aynı ömürde, sır taşımayan okunabilir bir "qhint=1" çerezi de yazılır. Tanıtım sitesi ve giriş
 * ekranı yalnız bu ipucu varsa sunucuya oturum sorar; oturumu olmayan ziyaretçi için istek atılmaz, konsola 401 düşmez. İpucu
 * yetki vermez: oturumun kendisi her istekte HttpOnly çerezle doğrulanır.
 */

const CLIENT_PATTERN = /^[a-f0-9]{32,64}$/;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;
export const SESSION_MAX_AGE = 30 * 86_400;
const IDLE_MS = SESSION_MAX_AGE * 1000;
/** Mutlak oturum süresi: kullanım sürse de 90 günde bir yeniden giriş istenir (çalınan oturum sonsuza kadar yaşamaz). */
const ABSOLUTE_MS = 90 * 86_400_000;

const isHttps = (request: Request) => new URL(request.url).protocol === "https:";
const cookieName = (request: Request) => (isHttps(request) ? "__Host-qsid" : "qsid");

function readCookie(request: Request, name: string) {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const index = part.indexOf("=");
    if (index > 0 && part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return null;
}

const oauthCookieName = (request: Request) => (isHttps(request) ? "__Host-qoauth" : "qoauth");
/** OAuth bağlama çerezi: bağlantıyı başlatan tarayıcıyı dönüşte tanır. Lax: platformdan dönen üst düzey yönlendirmede gönderilir
 * (oturum çerezi Strict olduğu için orada yoktur). Başkasına gönderilen izin bağlantısı bu çerez olmadan işe yaramaz. */
export const oauthBindingCookie = (request: Request, value: string, maxAge = 15 * 60) =>
  `${oauthCookieName(request)}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${isHttps(request) ? "; Secure" : ""}`;
export const readOAuthBinding = (request: Request) => readCookie(request, oauthCookieName(request));

export const SESSION_HINT_COOKIE = "qhint";

/** Oturum çerezi + ipucu çerezi (aynı ömür). Set-Cookie başlıkları olarak sırayla eklenir. */
function cookieHeaders(request: Request, value: string, maxAge: number) {
  const secure = isHttps(request) ? "; Secure" : "";
  return [
    `${cookieName(request)}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`,
    `${SESSION_HINT_COOKIE}=${maxAge ? "1" : ""}; Path=/; SameSite=Strict; Max-Age=${maxAge}${secure}`,
  ];
}

export const clearSessionCookie = (request: Request) => cookieHeaders(request, "", 0);

export type SessionState = "ok" | "none" | "invalid";

/**
 * İstemci anahtarı + çerez eşleşmesi. "none": anahtarın bağlı oturumu yok (anonim). "invalid": oturum var ama çerez yok,
 * eşleşmiyor ya da 30 gündür kullanılmamış — anonim sayılır; süresi dolan bağ silinir.
 */
export async function verifySession(d1: D1Like, request: Request, clientId: unknown): Promise<SessionState> {
  if (typeof clientId !== "string" || !CLIENT_PATTERN.test(clientId)) return "none";
  const clientHash = await sha256Hex(clientId);
  const row = await d1.prepare("SELECT cookie_hash, last_seen_at, created_at FROM customer_clients WHERE client_hash = ?").bind(clientHash).first<{ cookie_hash: string | null; last_seen_at: string; created_at: string }>();
  if (!row) return "none";
  if (Date.now() - new Date(row.last_seen_at).getTime() > IDLE_MS || Date.now() - new Date(row.created_at).getTime() > ABSOLUTE_MS) {
    await d1.prepare("DELETE FROM customer_clients WHERE client_hash = ?").bind(clientHash).run();
    return "invalid";
  }
  const token = readCookie(request, cookieName(request));
  if (!row.cookie_hash || !token || !TOKEN_PATTERN.test(token)) return "invalid";
  return (await sha256Hex(token)) === row.cookie_hash ? "ok" : "invalid";
}

/** Bağ varsa yeni belirteç üretir, özetini yazar ve Set-Cookie değerlerini döndürür; bağ yoksa (ör. 2FA adımı bekleniyor) null. */
export async function issueSession(d1: D1Like, request: Request, clientId: unknown): Promise<string[] | null> {
  if (typeof clientId !== "string" || !CLIENT_PATTERN.test(clientId)) return null;
  return issueSessionForHash(d1, request, await sha256Hex(clientId));
}

/** issueSession ile aynı; istemci anahtarının özetiyle (Google ile giriş dönüşü). */
export async function issueSessionForHash(d1: D1Like, request: Request, clientHash: string): Promise<string[] | null> {
  if (!/^[a-f0-9]{64}$/.test(clientHash)) return null;
  const row = await d1.prepare("SELECT client_hash FROM customer_clients WHERE client_hash = ?").bind(clientHash).first<{ client_hash: string }>();
  if (!row) return null;
  const token = randomToken(32);
  await d1.prepare("UPDATE customer_clients SET cookie_hash = ? WHERE client_hash = ?").bind(await sha256Hex(token), clientHash).run();
  return cookieHeaders(request, token, SESSION_MAX_AGE);
}

/** Geçerli oturumun çerez süresini yeniler (aynı belirteç; veritabanı değişmez). */
export function refreshSessionCookie(request: Request) {
  const token = readCookie(request, cookieName(request));
  return token && TOKEN_PATTERN.test(token) ? cookieHeaders(request, token, SESSION_MAX_AGE) : null;
}
