import { AdminHttpError, nowIso } from "@/lib/admin/server/runtime";
import { db } from "@/lib/customer/server";
import { knownSitePath } from "@/lib/site/pages";
import { cachedSiteSettings, publicSiteConfig } from "@/lib/site/settings";
import { RATE_RULES, withinRateLimit } from "@/lib/security/rate-limit";
import { API_HEADERS, assertSameOriginWrite, clientIpHash, readJsonObject } from "@/lib/security/request";
import { device, humanAgent, locale, source, visitorHash } from "@/lib/site/tracking";

/*
 * Site ziyareti + site ayarları (tek istek). Tanıtım sitesi her sayfa açılışında yolu gönderir; yanıt sitenin görünür
 * ayarlarıdır (duyuru, Qubi, iletişim formu, kayıt). Sayım çerezsizdir ve kişisel veri tutmaz:
 * - Yalnız bilinen sayfalar (lib/site/pages.ts) ve yalnız kendi sitemizden; gövde en fazla 1 KB.
 * - Ziyaretçi özeti gün başına dönen tuzlu özettir (IP + tarayıcı + gün); ham IP ve tarayıcı bilgisi yazılmaz.
 * - Botlar, aynı ziyaretçinin gün içindeki 300'ü aşan açılışları ve tarayıcının "count: false" dediği tekrarlar (aynı yol 3 sn
 *   içinde yeniden yüklendi) sayılmaz; ayarlar yine döner.
 * - /admin › Site › Site ayarları'nda sayım kapatılabilir; ayarlar yine döner.
 */

const DAILY_CAP = 300;

export async function POST(request: Request) {
  try {
    assertSameOriginWrite(request);
    const body = await readJsonObject(request, 1024);
    const d1 = await db();
    const settings = await cachedSiteSettings(d1);
    const config = publicSiteConfig(settings);
    const path = knownSitePath(body.path);
    const userAgent = humanAgent(request);
    if (settings.site_analytics_enabled !== "false" && body.count !== false && path && userAgent && await withinRateLimit(d1, `visit:${await clientIpHash(request)}`, RATE_RULES.siteVisit)) {
      const now = nowIso();
      const day = now.slice(0, 10);
      const visitor = await visitorHash(request, userAgent, day);
      const seen = await d1.prepare("SELECT COUNT(*) AS n FROM site_pageviews WHERE day = ? AND visitor_hash = ?").bind(day, visitor).first<{ n: number }>();
      if ((seen?.n ?? 0) < DAILY_CAP) {
        await d1.prepare("INSERT INTO site_pageviews (day, path, source, locale, device, visitor_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
          .bind(day, path, source(body, new URL(request.url).hostname), locale(body.locale), device(userAgent), visitor, now).run();
      }
    }
    return Response.json(config, { headers: API_HEADERS });
  } catch (error) {
    if (error instanceof AdminHttpError) return Response.json({ error: error.message }, { status: error.status, headers: API_HEADERS });
    // Veritabanı yoksa site varsayılan ayarlarla çalışır; konsola hata düşmesin diye 200 + boş yanıt.
    return Response.json({}, { headers: API_HEADERS });
  }
}
