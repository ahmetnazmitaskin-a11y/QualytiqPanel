import { AdminHttpError, nowIso } from "@/lib/admin/server/runtime";
import { db } from "@/lib/customer/server";
import { CONSENT_DECISIONS, CONSENT_VERSION, SESSION_ID, type ConsentDecision } from "@/lib/site/consent";
import { knownSitePath } from "@/lib/site/pages";
import { RATE_RULES, withinRateLimit } from "@/lib/security/rate-limit";
import { API_HEADERS, assertSameOriginWrite, clientIpHash, readJsonObject } from "@/lib/security/request";
import { device, humanAgent, locale } from "@/lib/site/tracking";

/*
 * Çerez bandı olayları: bant gösterildi ("shown") ya da ziyaretçi karar verdi ("all" | "none" | "custom"). /admin › Site ›
 * Çerez onayları buradan beslenir. Kişisel veri tutulmaz: `id` tarayıcıda üretilen rastgele kimliktir; IP ve tarayıcı bilgisi
 * yazılmaz. Botlar sayılmaz; aynı kimlik günde en fazla 30 olay yazabilir. Yanıt her zaman 204'tür (bant sonucu beklemez).
 */

const DAILY_CAP = 30;
const done = () => new Response(null, { status: 204, headers: API_HEADERS });

export async function POST(request: Request) {
  try {
    assertSameOriginWrite(request);
    const body = await readJsonObject(request, 1024);
    const userAgent = humanAgent(request);
    const decision = body.decision as ConsentDecision;
    if (!userAgent || typeof body.id !== "string" || !SESSION_ID.test(body.id) || !CONSENT_DECISIONS.includes(decision)) return done();
    const d1 = await db();
    if (!(await withinRateLimit(d1, `consent:${await clientIpHash(request)}`, RATE_RULES.siteConsent))) return done();
    const now = nowIso();
    const day = now.slice(0, 10);
    const seen = await d1.prepare("SELECT COUNT(*) AS n FROM site_consents WHERE consent_id = ? AND day = ?").bind(body.id, day).first<{ n: number }>();
    if ((seen?.n ?? 0) >= DAILY_CAP) return done();
    // "Tümünü kabul" ve "Reddet" kategorileri kendisi belirler; yalnız "custom" seçimi gövdeden okunur.
    const analytics = decision === "all" || (decision === "custom" && body.analytics === true) ? 1 : 0;
    const replay = decision === "all" || (decision === "custom" && body.replay === true) ? 1 : 0;
    await d1.prepare("INSERT INTO site_consents (consent_id, decision, analytics, replay, version, locale, device, path, day, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(body.id, decision, decision === "shown" ? 0 : analytics, decision === "shown" ? 0 : replay, CONSENT_VERSION, locale(body.locale), device(userAgent), knownSitePath(body.path) ?? "/", day, now).run();
    return done();
  } catch (error) {
    if (error instanceof AdminHttpError) return Response.json({ error: error.message }, { status: error.status, headers: API_HEADERS });
    return done();
  }
}
