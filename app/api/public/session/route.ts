import { AdminHttpError, nowIso } from "@/lib/admin/server/runtime";
import { db } from "@/lib/customer/server";
import { SESSION_EVENT_TYPES, SESSION_ID, SESSION_LIMITS, type SessionEvent, type SessionEventType } from "@/lib/site/consent";
import { knownSitePath } from "@/lib/site/pages";
import { cachedSiteSettings } from "@/lib/site/settings";
import { RATE_RULES, withinRateLimit } from "@/lib/security/rate-limit";
import { API_HEADERS, assertSameOriginWrite, clientIpHash, readJsonObject } from "@/lib/security/request";
import { device, humanAgent, locale, source, visitorHash } from "@/lib/site/tracking";

/*
 * Oturum kaydı (yalnız çerez bandında "Analiz" ya da "Oturum kaydı" onayı veren ziyaretçiler; tarayıcı onay olmadan istek
 * göndermez). Her istek oturum özetini günceller; `replay: true` ise ekran olaylarını da parça olarak yazar.
 * - Yalnız kendi sitemizden, yalnız bilinen sayfalar; gövde en fazla 64 KB, istek başına 1500 olay.
 * - Olaylar sunucuda yeniden kurulur: bilinmeyen tür atılır, sayılar sınırlanır, etiketler 60 karakterle kesilir. Yazılan metin,
 *   form değeri ya da sayfa içeriği gelmez ve yazılmaz.
 * - Ziyaretçi başına günde 40 oturum; oturum başına 600 parça / 3 MB. /admin › Site ayarları'nda kapatılabilir.
 */

const done = () => new Response(null, { status: 204, headers: API_HEADERS });
const int = (value: unknown, min: number, max: number) => (typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : min);
const label = (value: unknown) => (typeof value === "string" ? [...value].filter((char) => char >= " ").join("").replace(/\s+/g, " ").trim().slice(0, 60) : "");

/** Gelen olayı güvenli biçimde yeniden kurar; geçersizse null. */
function clean(raw: unknown): SessionEvent | null {
  if (!Array.isArray(raw) || raw.length < 2 || raw.length > 6) return null;
  const t = int(raw[0], 0, SESSION_LIMITS.duration);
  const type = raw[1] as SessionEventType;
  if (!SESSION_EVENT_TYPES.includes(type)) return null;
  switch (type) {
    case "p": { const path = knownSitePath(raw[2]); return path ? [t, type, path, int(raw[3], 0, 10000), int(raw[4], 0, 10000)] : null; }
    case "m": case "x": return [t, type, int(raw[2], -50, 10000), int(raw[3], -50, 10000)];
    case "c": return [t, type, int(raw[2], -50, 10000), int(raw[3], -50, 10000), label(raw[4])];
    case "s": return [t, type, int(raw[2], 0, 500000), int(raw[3], 0, 500000)];
    case "r": return [t, type, int(raw[2], 0, 10000), int(raw[3], 0, 10000)];
    case "v": return [t, type, raw[2] ? 1 : 0];
    case "f": return [t, type, label(raw[2])];
  }
}

export async function POST(request: Request) {
  try {
    assertSameOriginWrite(request);
    const body = await readJsonObject(request, SESSION_LIMITS.body);
    const userAgent = humanAgent(request);
    const path = knownSitePath(body.path);
    const id = typeof body.id === "string" && SESSION_ID.test(body.id) ? body.id : null;
    if (!userAgent || !path || !id) return done();
    const d1 = await db();
    const settings = await cachedSiteSettings(d1);
    if (settings.site_replay_enabled === "false") return done();
    const ip = await clientIpHash(request);
    if (!(await withinRateLimit(d1, `session:${ip}`, RATE_RULES.siteSession))) return done();

    const events = (Array.isArray(body.events) ? body.events.slice(0, SESSION_LIMITS.events) : []).map(clean).filter((event): event is SessionEvent => event !== null);
    const data = JSON.stringify(events);
    const stats = (body.stats && typeof body.stats === "object" ? body.stats : {}) as Record<string, unknown>;
    const meta = (body.meta && typeof body.meta === "object" ? body.meta : {}) as Record<string, unknown>;
    const replay = body.replay === true && events.length > 0;
    const now = nowIso();
    const day = now.slice(0, 10);

    const existing = await d1.prepare("SELECT bytes, (SELECT COUNT(*) FROM site_session_chunks WHERE session_id = ?) AS chunks FROM site_sessions WHERE id = ?").bind(id, id).first<{ bytes: number; chunks: number }>();
    if (!existing) {
      if (!(await withinRateLimit(d1, `session-new:${ip}`, RATE_RULES.siteSessionNew))) return done();
      const visitor = await visitorHash(request, userAgent, day);
      const today = await d1.prepare("SELECT COUNT(*) AS n FROM site_sessions WHERE day = ? AND visitor_hash = ?").bind(day, visitor).first<{ n: number }>();
      if ((today?.n ?? 0) >= SESSION_LIMITS.dailySessions) return done();
      const entry = knownSitePath(meta.entry) ?? path;
      await d1.prepare("INSERT OR IGNORE INTO site_sessions (id, visitor_hash, day, started_at, last_at, device, locale, viewport_w, viewport_h, entry_path, exit_path, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(id, visitor, day, now, now, device(userAgent), locale(meta.locale), int(meta.w, 0, 10000), int(meta.h, 0, 10000), entry, path, source(meta, new URL(request.url).hostname)).run();
    }

    const store = replay && (existing?.chunks ?? 0) < SESSION_LIMITS.chunks && (existing?.bytes ?? 0) + data.length <= SESSION_LIMITS.bytes;
    // Özet sayıları tarayıcıda biriken toplamlardır; yalnız büyüyebilir (geç gelen eski bir parça değerleri geri almaz).
    await d1.prepare(`UPDATE site_sessions SET last_at = ?, exit_path = ?, events = events + ?, bytes = bytes + ?,
      duration_ms = MAX(duration_ms, ?), pages = MAX(pages, ?), clicks = MAX(clicks, ?), rage_clicks = MAX(rage_clicks, ?), max_scroll = MAX(max_scroll, ?),
      replay = MAX(replay, ?) WHERE id = ?`)
      .bind(now, path, events.length, store ? data.length : 0, int(stats.duration, 0, SESSION_LIMITS.duration), int(stats.pages, 1, 500), int(stats.clicks, 0, 100000),
        int(stats.rage, 0, 10000), int(stats.scroll, 0, 100), store ? 1 : 0, id).run();

    if (store) {
      await d1.prepare("INSERT OR IGNORE INTO site_session_chunks (session_id, seq, created_at, data) VALUES (?, ?, ?, ?)").bind(id, int(body.seq, 0, 100000), now, data).run();
    }
    return done();
  } catch (error) {
    if (error instanceof AdminHttpError) return Response.json({ error: error.message }, { status: error.status, headers: API_HEADERS });
    return done();
  }
}
