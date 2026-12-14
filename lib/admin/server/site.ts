import { HELP_ARTICLES } from "@/lib/help/articles";
import { topicOfCategory } from "@/lib/help/topics";
import { SITE_PAGES, sitePage } from "@/lib/site/pages";
import { invalidateSiteSettings, publicSiteConfig, readSiteSettings, SITE_SETTING_KEYS, SITE_SETTING_LABELS, SITE_SETTING_RULES, type EditableSiteSettingKey, type SiteSettingKey } from "@/lib/site/settings";
import { invalidateSettingsCache, type AdminContext } from "./auth";
import { all, audit, bad, first, run, type Input, type Route } from "./http";
import { AdminHttpError, nowIso } from "./runtime";

/*
 * /admin › Site: tanıtım sitesinin trafiği, sayfaları, yardım merkezi geri bildirimi ve site ayarları. Veri çerezsiz ziyaret
 * sayımından (site_pageviews), yardım oylarından (help_feedback), site taleplerinden (site_leads), kayıtlardan (organizations),
 * ve Qubi kullanımından (ai_requests › support) gelir. Güvenlik kapısı denemeleri /admin › Güvenlik'tedir.
 * "Ziyaretçi" günlük tekil ziyaretçidir: aynı kişi farklı günlerde ayrı sayılır (günler arası izleme yapılmaz).
 */

const RANGES = [7, 30, 90] as const;
const dayString = (offset: number) => new Date(Date.now() - offset * 86_400_000).toISOString().slice(0, 10);

function range(query: URLSearchParams) {
  const days = Number(query.get("days"));
  const span = (RANGES as readonly number[]).includes(days) ? days : 30;
  return { days: span, since: dayString(span - 1), prevSince: dayString(span * 2 - 1), prevUntil: dayString(span) };
}

type Count = { views: number; visitors: number };
const totals = (ctx: AdminContext, from: string, to: string) =>
  first<Count>(ctx, "SELECT COUNT(*) AS views, COUNT(DISTINCT day || visitor_hash) AS visitors FROM site_pageviews WHERE day >= ? AND day <= ?", from, to);

async function overview(ctx: AdminContext, { query }: Input) {
  const { days, since, prevSince, prevUntil } = range(query);
  const today = dayString(0);
  const sinceIso = `${since}T00:00:00.000Z`;
  const [current, previous, daily, pages, sources, locales, devices, live, signups, leads, feedback, qubi, signupVisitors, siteSettings] = await Promise.all([
    totals(ctx, since, today),
    totals(ctx, prevSince, prevUntil),
    all<{ day: string; views: number; visitors: number }>(ctx, "SELECT day, COUNT(*) AS views, COUNT(DISTINCT visitor_hash) AS visitors FROM site_pageviews WHERE day >= ? GROUP BY day ORDER BY day", since),
    all<{ path: string; views: number; visitors: number }>(ctx, "SELECT path, COUNT(*) AS views, COUNT(DISTINCT day || visitor_hash) AS visitors FROM site_pageviews WHERE day >= ? GROUP BY path ORDER BY views DESC LIMIT 10", since),
    all<{ source: string; views: number }>(ctx, "SELECT source, COUNT(*) AS views FROM site_pageviews WHERE day >= ? GROUP BY source ORDER BY views DESC LIMIT 8", since),
    all<{ locale: string; views: number }>(ctx, "SELECT locale, COUNT(*) AS views FROM site_pageviews WHERE day >= ? GROUP BY locale ORDER BY views DESC LIMIT 12", since),
    all<{ device: string; views: number }>(ctx, "SELECT device, COUNT(*) AS views FROM site_pageviews WHERE day >= ? GROUP BY device ORDER BY views DESC", since),
    first<{ visitors: number; views: number }>(ctx, "SELECT COUNT(DISTINCT visitor_hash) AS visitors, COUNT(*) AS views FROM site_pageviews WHERE day >= ? AND created_at >= ?", dayString(1), new Date(Date.now() - 30 * 60_000).toISOString()),
    first<{ n: number }>(ctx, "SELECT COUNT(*) AS n FROM organizations WHERE created_at >= ?", sinceIso),
    first<{ total: number; open: number }>(ctx, "SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'new' THEN 1 ELSE 0 END) AS open FROM site_leads WHERE created_at >= ?", sinceIso),
    first<{ yes: number; no: number }>(ctx, "SELECT SUM(helpful) AS yes, SUM(1 - helpful) AS no FROM help_feedback WHERE day >= ?", since),
    first<{ n: number; cost: number }>(ctx, "SELECT COUNT(*) AS n, COALESCE(SUM(cost_micros), 0) AS cost FROM ai_requests WHERE feature = 'support' AND day >= ?", since),
    first<{ n: number }>(ctx, "SELECT COUNT(DISTINCT day || visitor_hash) AS n FROM site_pageviews WHERE path = '/signup' AND day >= ?", since),
    readSiteSettings(ctx.d1),
  ]);
  const config = publicSiteConfig(siteSettings);

  // Boş günler sıfırla doldurulur: grafik her zaman seçilen gün sayısı kadar sütun gösterir.
  const byDay = new Map(daily.map((row) => [row.day, row]));
  const series = Array.from({ length: days }, (_, index) => {
    const day = dayString(days - 1 - index);
    const row = byDay.get(day);
    return { day, views: row?.views ?? 0, visitors: row?.visitors ?? 0 };
  });

  return {
    days,
    totals: { views: current?.views ?? 0, visitors: current?.visitors ?? 0, prevViews: previous?.views ?? 0, prevVisitors: previous?.visitors ?? 0 },
    live: { visitors: live?.visitors ?? 0, views: live?.views ?? 0 },
    series,
    pages: pages.map((row) => ({ ...row, title: sitePage(row.path)?.title ?? row.path })),
    sources, locales, devices,
    conversions: { signupVisitors: signupVisitors?.n ?? 0, signups: signups?.n ?? 0, leads: leads?.total ?? 0, openLeads: leads?.open ?? 0 },
    help: { yes: feedback?.yes ?? 0, no: feedback?.no ?? 0, qubiQuestions: qubi?.n ?? 0, qubiCostMicros: qubi?.cost ?? 0 },
    // Sitenin şu anki davranışı: özet sayfasında tek satırda gösterilir (sayım kapalıyken boş grafiğin nedeni de budur).
    status: { banner: config.banner?.text ?? null, qubi: config.qubi, contact: config.contact, signup: config.signup, demo: config.demo, analytics: siteSettings.site_analytics_enabled !== "false", replay: config.replay },
  };
}

/** Tüm site sayfaları ve seçilen dönemdeki görüntülenmeleri (görüntülenmeyen sayfalar da listelenir). */
async function pages(ctx: AdminContext, { query }: Input) {
  const { days, since } = range(query);
  const rows = await all<{ path: string; views: number; visitors: number; last: string }>(ctx, "SELECT path, COUNT(*) AS views, COUNT(DISTINCT day || visitor_hash) AS visitors, MAX(created_at) AS last FROM site_pageviews WHERE day >= ? GROUP BY path", since);
  const byPath = new Map(rows.map((row) => [row.path, row]));
  return {
    days,
    items: SITE_PAGES.map((page) => {
      const row = byPath.get(page.path);
      return { path: page.path, title: page.title, group: page.group, indexed: page.indexed, views: row?.views ?? 0, visitors: row?.visitors ?? 0, lastViewAt: row?.last ?? null };
    }),
  };
}

/** Yardım rehberleri: 90 günlük görüntülenme ve "yardımcı oldu mu?" oyları; en çok "hayır" alan üstte. */
async function help(ctx: AdminContext) {
  const since = dayString(89);
  const [votes, views] = await Promise.all([
    all<{ slug: string; yes: number; no: number; last: string }>(ctx, "SELECT slug, SUM(helpful) AS yes, SUM(1 - helpful) AS no, MAX(created_at) AS last FROM help_feedback WHERE day >= ? GROUP BY slug", since),
    all<{ path: string; views: number }>(ctx, "SELECT path, COUNT(*) AS views FROM site_pageviews WHERE day >= ? AND path LIKE '/help/%' GROUP BY path", since),
  ]);
  const voteBy = new Map(votes.map((row) => [row.slug, row]));
  const viewBy = new Map(views.map((row) => [row.path, row.views]));
  const items = HELP_ARTICLES.map((article) => {
    const vote = voteBy.get(article.slug);
    return {
      slug: article.slug, title: article.title, topic: topicOfCategory(article.category)?.title ?? article.category,
      views: viewBy.get(`/help/${article.slug}`) ?? 0, yes: vote?.yes ?? 0, no: vote?.no ?? 0, lastVoteAt: vote?.last ?? null,
    };
  }).sort((a, b) => b.no - a.no || b.views - a.views);
  const totalsRow = items.reduce((sum, item) => ({ yes: sum.yes + item.yes, no: sum.no + item.no, views: sum.views + item.views }), { yes: 0, no: 0, views: 0 });
  return { items, totals: { ...totalsRow, articles: items.length, withoutVotes: items.filter((item) => !item.yes && !item.no).length } };
}

async function settings(ctx: AdminContext) {
  const placeholders = SITE_SETTING_KEYS.map(() => "?").join(", ");
  const meta = await all<{ key: string; updated_at: string; updated_by: string | null }>(ctx, `SELECT key, updated_at, updated_by FROM system_settings WHERE key IN (${placeholders})`, ...SITE_SETTING_KEYS);
  return { values: await readSiteSettings(ctx.d1), meta: Object.fromEntries(meta.map((row) => [row.key, { updatedAt: row.updated_at, updatedBy: row.updated_by }])) };
}

async function updateSettings(ctx: AdminContext, { body }: Input) {
  const entries = Object.entries(body).filter((entry): entry is [EditableSiteSettingKey, unknown] => Object.hasOwn(SITE_SETTING_RULES, entry[0]));
  if (!entries.length) throw bad("Değişiklik yok.");
  const now = nowIso();
  const applied: Record<string, string> = {};
  for (const [key, value] of entries) applied[key] = SITE_SETTING_RULES[key](value);
  // Açık duyuru boş metinle kaydedilemez (sitede görünmez ama "açık" görünür, kafa karıştırır).
  const merged = { ...(await readSiteSettings(ctx.d1)), ...applied };
  if (merged.site_banner_enabled === "true" && !merged.site_banner_text) throw bad("Duyuruyu açmak için metin yazın.");
  if (merged.site_banner_link && !merged.site_banner_link_label) throw bad("Duyuru bağlantısı için bağlantı metni yazın (ör. Ayrıntılar).");
  for (const [key, value] of Object.entries(applied)) {
    await run(ctx, "INSERT INTO system_settings (key, value, updated_at, updated_by) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by", key, value, now, ctx.admin.email);
  }
  invalidateSiteSettings();
  invalidateSettingsCache();
  await audit(ctx, "site.settings", "system", null, `Site ayarları güncellendi: ${Object.keys(applied).map((key) => SITE_SETTING_LABELS[key as SiteSettingKey] ?? key).join(", ")}`, applied);
  return { ok: true };
}


/*
 * Çerez onayları: bant gösterimleri ve kararlar. "Kabul oranı" tümünü kabul edenlerin karar verenlere oranıdır; "Yanıt oranı"
 * bandı görüp bir karar verenlerin oranıdır. Kararını değiştiren tarayıcılar aynı rastgele kimlikten birden fazla karar yazar.
 */
async function consent(ctx: AdminContext, { query }: Input) {
  const { days, since, prevSince, prevUntil } = range(query);
  const decisionTotals = (from: string, to: string) => all<{ decision: string; n: number; people: number; analytics: number; replay: number }>(ctx,
    "SELECT decision, COUNT(*) AS n, COUNT(DISTINCT consent_id) AS people, SUM(analytics) AS analytics, SUM(replay) AS replay FROM site_consents WHERE day >= ? AND day <= ? GROUP BY decision", from, to);
  const today = dayString(0);
  const [current, previous, daily, locales, devices, paths, recent, changed, speed, versions] = await Promise.all([
    decisionTotals(since, today),
    decisionTotals(prevSince, prevUntil),
    all<{ day: string; decision: string; n: number }>(ctx, "SELECT day, decision, COUNT(*) AS n FROM site_consents WHERE day >= ? GROUP BY day, decision", since),
    all<{ locale: string; decided: number; accepted: number; rejected: number }>(ctx, "SELECT locale, SUM(decision != 'shown') AS decided, SUM(decision = 'all') AS accepted, SUM(decision = 'none') AS rejected FROM site_consents WHERE day >= ? GROUP BY locale HAVING decided > 0 ORDER BY decided DESC LIMIT 12", since),
    all<{ device: string; shown: number; decided: number; accepted: number; rejected: number }>(ctx, "SELECT device, SUM(decision = 'shown') AS shown, SUM(decision != 'shown') AS decided, SUM(decision = 'all') AS accepted, SUM(decision = 'none') AS rejected FROM site_consents WHERE day >= ? GROUP BY device ORDER BY decided DESC", since),
    all<{ path: string; decided: number; accepted: number }>(ctx, "SELECT path, SUM(decision != 'shown') AS decided, SUM(decision = 'all') AS accepted FROM site_consents WHERE day >= ? GROUP BY path HAVING decided > 0 ORDER BY decided DESC LIMIT 8", since),
    all<{ decision: string; analytics: number; replay: number; locale: string; device: string; path: string; created_at: string }>(ctx, "SELECT decision, analytics, replay, locale, device, path, created_at FROM site_consents WHERE decision != 'shown' ORDER BY id DESC LIMIT 25"),
    first<{ n: number }>(ctx, "SELECT COUNT(*) AS n FROM (SELECT consent_id FROM site_consents WHERE decision != 'shown' AND day >= ? GROUP BY consent_id HAVING COUNT(*) > 1)", since),
    // Bandın görünmesinden ilk karara kadar geçen süre (bir saati aşanlar sonradan dönülmüş sayılır, ortalamaya girmez).
    first<{ seconds: number | null; n: number }>(ctx, `SELECT AVG(seconds) AS seconds, COUNT(*) AS n FROM (
      SELECT (julianday(MIN(d.created_at)) - julianday(s.shown_at)) * 86400 AS seconds FROM site_consents d
      JOIN (SELECT consent_id, MIN(created_at) AS shown_at FROM site_consents WHERE decision = 'shown' AND day >= ? GROUP BY consent_id) s ON s.consent_id = d.consent_id
      WHERE d.decision != 'shown' AND d.created_at >= s.shown_at GROUP BY d.consent_id) WHERE seconds <= 3600`, since),
    all<{ version: string; n: number }>(ctx, "SELECT version, COUNT(*) AS n FROM site_consents WHERE decision != 'shown' AND day >= ? GROUP BY version ORDER BY version DESC", since),
  ]);
  const summarize = (rows: typeof current) => {
    const by = Object.fromEntries(rows.map((row) => [row.decision, row]));
    const accepted = by.all?.n ?? 0, rejected = by.none?.n ?? 0, custom = by.custom?.n ?? 0;
    const decided = accepted + rejected + custom;
    return {
      shown: by.shown?.people ?? 0, decided, accepted, rejected, custom,
      analytics: rows.filter((row) => row.decision !== "shown").reduce((sum, row) => sum + (row.analytics ?? 0), 0),
      replay: rows.filter((row) => row.decision !== "shown").reduce((sum, row) => sum + (row.replay ?? 0), 0),
    };
  };
  const byDay = new Map<string, { shown: number; all: number; none: number; custom: number }>();
  for (const row of daily) {
    const entry = byDay.get(row.day) ?? { shown: 0, all: 0, none: 0, custom: 0 };
    if (row.decision in entry) entry[row.decision as keyof typeof entry] = row.n;
    byDay.set(row.day, entry);
  }
  const series = Array.from({ length: days }, (_, index) => {
    const day = dayString(days - 1 - index);
    return { day, ...(byDay.get(day) ?? { shown: 0, all: 0, none: 0, custom: 0 }) };
  });
  return {
    days,
    totals: summarize(current),
    previous: summarize(previous),
    series,
    locales, devices,
    paths: paths.map((row) => ({ ...row, title: sitePage(row.path)?.title ?? row.path })),
    recent: recent.map((row) => ({ decision: row.decision, analytics: !!row.analytics, replay: !!row.replay, locale: row.locale, device: row.device, path: row.path, title: sitePage(row.path)?.title ?? row.path, createdAt: row.created_at })),
    changed: changed?.n ?? 0,
    decisionSeconds: speed?.n ? Math.round((speed.seconds ?? 0) * 10) / 10 : null,
    versions,
  };
}

/*
 * Oturum kayıtları: özet ve liste. "Hemen çıkma" tek sayfada 10 saniyeden kısa kalan oturumdur. Ekran kaydı olan oturumlar
 * (replay = 1) /admin'de oynatılabilir; yalnız analiz onayı verenlerin oturumunda yalnız özet vardır.
 */
const SESSION_FILTERS = ["all", "replay", "rage", "bounce"] as const;
async function sessions(ctx: AdminContext, { query }: Input) {
  const { days, since } = range(query);
  const filter = (SESSION_FILTERS as readonly string[]).includes(query.get("filter") ?? "") ? query.get("filter") : "all";
  const where = filter === "replay" ? " AND replay = 1" : filter === "rage" ? " AND rage_clicks > 0" : filter === "bounce" ? " AND pages = 1 AND duration_ms < 10000" : "";
  const [stats, daily, entries, exits, list, devices] = await Promise.all([
    first<{ n: number; duration: number | null; pages: number | null; rage: number; bounce: number; replay: number; scroll: number | null; clicks: number | null; bytes: number | null }>(ctx,
      "SELECT COUNT(*) AS n, AVG(duration_ms) AS duration, AVG(pages) AS pages, SUM(rage_clicks > 0) AS rage, SUM(pages = 1 AND duration_ms < 10000) AS bounce, SUM(replay) AS replay, AVG(max_scroll) AS scroll, AVG(clicks) AS clicks, SUM(bytes) AS bytes FROM site_sessions WHERE day >= ?", since),
    all<{ day: string; n: number; replay: number }>(ctx, "SELECT day, COUNT(*) AS n, SUM(replay) AS replay FROM site_sessions WHERE day >= ? GROUP BY day", since),
    all<{ path: string; n: number; bounce: number }>(ctx, "SELECT entry_path AS path, COUNT(*) AS n, SUM(pages = 1 AND duration_ms < 10000) AS bounce FROM site_sessions WHERE day >= ? GROUP BY entry_path ORDER BY n DESC LIMIT 6", since),
    all<{ path: string; n: number }>(ctx, "SELECT exit_path AS path, COUNT(*) AS n FROM site_sessions WHERE day >= ? GROUP BY exit_path ORDER BY n DESC LIMIT 6", since),
    all<{ id: string; started_at: string; last_at: string; duration_ms: number; pages: number; clicks: number; rage_clicks: number; max_scroll: number; replay: number; device: string; locale: string; viewport_w: number; viewport_h: number; entry_path: string; exit_path: string; source: string }>(ctx,
      `SELECT id, started_at, last_at, duration_ms, pages, clicks, rage_clicks, max_scroll, replay, device, locale, viewport_w, viewport_h, entry_path, exit_path, source FROM site_sessions WHERE day >= ?${where} ORDER BY started_at DESC LIMIT 100`, since),
    all<{ device: string; n: number }>(ctx, "SELECT device, COUNT(*) AS n FROM site_sessions WHERE day >= ? GROUP BY device ORDER BY n DESC", since),
  ]);
  const byDay = new Map(daily.map((row) => [row.day, row]));
  const title = (path: string) => sitePage(path)?.title ?? path;
  return {
    days, filter,
    stats: {
      sessions: stats?.n ?? 0, avgDurationMs: Math.round(stats?.duration ?? 0), avgPages: Math.round((stats?.pages ?? 0) * 10) / 10, avgScroll: Math.round(stats?.scroll ?? 0),
      avgClicks: Math.round((stats?.clicks ?? 0) * 10) / 10, rage: stats?.rage ?? 0, bounce: stats?.bounce ?? 0, replay: stats?.replay ?? 0, bytes: stats?.bytes ?? 0,
    },
    series: Array.from({ length: days }, (_, index) => { const day = dayString(days - 1 - index); const row = byDay.get(day); return { day, sessions: row?.n ?? 0, replay: row?.replay ?? 0 }; }),
    entries: entries.map((row) => ({ ...row, title: title(row.path) })),
    exits: exits.map((row) => ({ ...row, title: title(row.path) })),
    devices,
    items: list.map((row) => ({
      id: row.id, startedAt: row.started_at, lastAt: row.last_at, durationMs: row.duration_ms, pages: row.pages, clicks: row.clicks, rageClicks: row.rage_clicks, maxScroll: row.max_scroll,
      replay: !!row.replay, device: row.device, locale: row.locale, viewport: { w: row.viewport_w, h: row.viewport_h },
      entryPath: row.entry_path, entryTitle: title(row.entry_path), exitPath: row.exit_path, exitTitle: title(row.exit_path), source: row.source,
    })),
  };
}

/** Tek oturum: özet + bütün ekran olayları (parçalar sırayla birleştirilir). */
async function sessionDetail(ctx: AdminContext, { params }: Input) {
  const row = await first<{ id: string; started_at: string; duration_ms: number; pages: number; clicks: number; rage_clicks: number; max_scroll: number; replay: number; device: string; locale: string; viewport_w: number; viewport_h: number; entry_path: string; exit_path: string; source: string }>(ctx,
    "SELECT id, started_at, duration_ms, pages, clicks, rage_clicks, max_scroll, replay, device, locale, viewport_w, viewport_h, entry_path, exit_path, source FROM site_sessions WHERE id = ?", params.id);
  if (!row) throw new AdminHttpError(404, "Oturum bulunamadı ya da saklama süresi doldu.");
  const chunks = await all<{ data: string }>(ctx, "SELECT data FROM site_session_chunks WHERE session_id = ? ORDER BY seq", params.id);
  const events: unknown[] = [];
  for (const chunk of chunks) { try { const parsed = JSON.parse(chunk.data); if (Array.isArray(parsed)) events.push(...parsed); } catch { /* bozuk parça atlanır */ } }
  events.sort((a, b) => (Array.isArray(a) && Array.isArray(b) ? Number(a[0]) - Number(b[0]) : 0));
  return {
    id: row.id, startedAt: row.started_at, durationMs: row.duration_ms, pages: row.pages, clicks: row.clicks, rageClicks: row.rage_clicks, maxScroll: row.max_scroll, replay: !!row.replay,
    device: row.device, locale: row.locale, viewport: { w: row.viewport_w, h: row.viewport_h }, entryPath: row.entry_path, exitPath: row.exit_path, source: row.source, events,
  };
}

async function deleteSession(ctx: AdminContext, { params }: Input) {
  if (!(await first(ctx, "SELECT id FROM site_sessions WHERE id = ?", params.id))) throw new AdminHttpError(404, "Oturum bulunamadı ya da saklama süresi doldu.");
  await run(ctx, "DELETE FROM site_session_chunks WHERE session_id = ?", params.id);
  await run(ctx, "DELETE FROM site_sessions WHERE id = ?", params.id);
  await audit(ctx, "site.session.delete", "site_session", params.id, "Oturum kaydı silindi");
  return { ok: true };
}

export const SITE_ROUTES: Route[] = [
  { method: "GET", path: "site/overview", permission: "site.read", handler: overview },
  { method: "GET", path: "site/pages", permission: "site.read", handler: pages },
  { method: "GET", path: "site/help", permission: "site.read", handler: help },
  { method: "GET", path: "site/consent", permission: "site.read", handler: consent },
  { method: "GET", path: "site/sessions", permission: "site.read", handler: sessions },
  { method: "GET", path: "site/sessions/:id", permission: "site.read", handler: sessionDetail },
  { method: "DELETE", path: "site/sessions/:id", permission: "site.write", handler: deleteSession },
  { method: "GET", path: "site/settings", permission: "site.read", handler: settings },
  { method: "PATCH", path: "site/settings", permission: "site.write", handler: updateSettings },
];
