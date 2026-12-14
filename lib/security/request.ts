import { AdminHttpError, readSecret, sha256Hex } from "@/lib/admin/server/runtime";
import { readTextLimited } from "./body";
import { networkKey } from "./ip";

export { readTextLimited };

/*
 * İstek kapısı yardımcıları (yalnız sunucu): köken denetimi, IP özeti ve güvenli gövde okuma. Müşteri API'si, Qubi ucu ve
 * herkese açık uçlar aynı kuralları buradan kullanır (documents/BACKEND_GUVENLIK_PLANI.md).
 */

/** İstemci IP'si: Cloudflare'in yazdığı başlık güvenilirdir; yerelde X-Forwarded-For, yoksa "local". */
export function clientIp(request: Request) {
  return request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
}

/** IP'nin tuzlu SHA-256 özeti (KVKK: ham IP saklanmaz). Tuz APP_SECRET'tır; yoksa sabit önek kullanılır. */
export async function clientIpHash(request: Request, scope = "ip") {
  const salt = (await readSecret("APP_SECRET").catch(() => undefined)) ?? "qualytiq";
  // IPv6 /64 bloğu tek anahtar sayılır (lib/security/ip.ts): bloktaki adresler değiştirilerek sınır aşılamaz.
  return sha256Hex(`${scope}:${salt}:${networkKey(clientIp(request))}`);
}

/**
 * Değiştiren istekler yalnız kendi sitemizden gelebilir: `Origin` başlığı aynı konak olmalı; tarayıcı Origin göndermediyse
 * `Sec-Fetch-Site: same-origin` aranır. İkisi de yoksa ya da başka siteyi gösteriyorsa 403 (CSRF ve dışarıdan betik çağrısı).
 */
export function assertSameOriginWrite(request: Request) {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return;
  const host = new URL(request.url).host;
  const origin = request.headers.get("origin");
  if (origin) {
    let originHost = "";
    try { originHost = new URL(origin).host; } catch { originHost = ""; }
    if (originHost === host) return;
    throw new AdminHttpError(403, "Bu istek yalnız Qualytiq sitesinden gönderilebilir.");
  }
  if (request.headers.get("sec-fetch-site") === "same-origin") return;
  throw new AdminHttpError(403, "Bu istek yalnız Qualytiq sitesinden gönderilebilir.");
}

/** Gövdeyi boyut sınırıyla okur ve düz JSON nesnesi döndürür (dizi, metin ve bozuk JSON reddedilir). */
export async function readJsonObject(request: Request, maxBytes: number): Promise<Record<string, unknown>> {
  const raw = await readTextLimited(request, maxBytes);
  if (raw === null) throw new AdminHttpError(413, "İstek çok büyük.");
  if (!raw) return {};
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new AdminHttpError(400, "Geçersiz istek."); }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new AdminHttpError(400, "Geçersiz istek.");
  return value as Record<string, unknown>;
}

/** API yanıtlarında ortak başlıklar: önbelleğe alınmaz, tür tahmini kapalı. */
export const API_HEADERS = { "cache-control": "no-store", "x-content-type-options": "nosniff" } as const;
