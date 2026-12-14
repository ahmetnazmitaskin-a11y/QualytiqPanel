/*
 * Site ölçümünün ortak sunucu yardımcıları (ziyaret sayımı, çerez onayı, oturum kaydı). Ham IP ve tarayıcı bilgisi yazılmaz:
 * ziyaretçi özeti gün başına dönen tuzlu özettir; ertesi gün aynı kişi farklı özet alır.
 */
import { sha256Hex } from "@/lib/admin/server/runtime";
import { clientIpHash } from "@/lib/security/request";

export const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|monitor|curl|wget|python|axios|node-fetch/i;
const SOURCE = /^[a-z0-9.-]{1,80}$/;
const LOCALE = /^[a-z]{2}$/;

export function device(userAgent: string) {
  if (/ipad|tablet|kindle|silk/i.test(userAgent)) return "tablet";
  if (/mobi|iphone|android/i.test(userAgent)) return "mobile";
  return "desktop";
}

export const locale = (value: unknown) => (typeof value === "string" && LOCALE.test(value) ? value : "tr");

/** Kaynak: utm_source varsa o, yoksa başka bir siteden gelindiyse yalnız alan adı (www. atılır). Kendi sitemiz kaynak değildir. */
export function source(body: Record<string, unknown>, host: string) {
  const utm = typeof body.utm === "string" ? body.utm.trim().toLowerCase().slice(0, 80) : "";
  if (utm && SOURCE.test(utm)) return `utm:${utm}`;
  if (typeof body.referrer !== "string" || !body.referrer) return "";
  try {
    const referrer = new URL(body.referrer).hostname.toLowerCase().replace(/^www\./, "");
    return referrer && referrer !== host.replace(/^www\./, "") && SOURCE.test(referrer) ? referrer : "";
  } catch {
    return "";
  }
}

/** Tarayıcı bilgisi; bot ya da boşsa null (ölçüm yapılmaz). */
export function humanAgent(request: Request) {
  const userAgent = (request.headers.get("user-agent") ?? "").slice(0, 400);
  return userAgent && !BOT.test(userAgent) ? userAgent : null;
}

export async function visitorHash(request: Request, userAgent: string, day: string) {
  return (await sha256Hex(`${await clientIpHash(request, `visit:${day}`)}:${userAgent}`)).slice(0, 32);
}
