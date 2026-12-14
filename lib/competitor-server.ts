import { AdminHttpError, nowIso, type D1Like } from "@/lib/admin/server/runtime";
import { completeJson, effortFor, type AiIdentity } from "@/lib/ai/server";
import {
  COMPETITOR_HARD_CAP, CONSENT_VERSION, INSIGHT_MIN_COMPETITORS, hasCompetitorConsent, REFRESH_EVERY_DAYS, weeklyAdds, addSnapshot, competitorLimit, competitorMetrics, readCompetitorInsight, readCompetitorState,
  readCompetitors, todayKey, type Competitor, type CompetitorInsight, type CompetitorState, type PlaceResult,
} from "@/lib/competitors";
import { cityBounds, demoPlace, geocodeAddress, placeDetails, placesDemoMode, searchPlaces, suggestNearbyPlaces, type Bounds, type LatLng, type PlaceDetails } from "@/lib/google-places";
import { runInBackground } from "@/lib/runtime-context";
import { RATE_RULES, enforceRateLimit, remainingRateLimit, withinRateLimit } from "@/lib/security/rate-limit";

/*
 * Yalnız sunucu: Rakip İtibar Analizi durumu (lib/competitors.ts modeli).
 * Durum işletme ayarlarının `competitorProfiles`, `competitorInsight` ve `competitorState` alanlarındadır ve yalnız burada
 * yazılır (istemcinin ayar kaydı bu alanları değiştiremez — lib/reviews/server.ts › sanitizeSettings).
 *   - Arama: yalnız işletmenin şehirlerinde (merkez + şubeler), ucuz alan sınıfı; aynı arama 24 saat önbellekten,
 *     önbellekte olmayan arama günde en fazla 20 (RATE_RULES.competitorSearch).
 *   - Öneri: merkez adresinin çevresi, 7 gün önbellek; konum ve şehir sınırları kalıcı önbellekte.
 *   - Ekleme: tek istekte puan + yorum sayısı + son yorumlar; haftada paket sınırı kadar ekleme (Growth 5, Pro 10).
 *   - AI önerisi yalnız haftalık üretilir (en az 3 rakip). Ekleme/silme öneriyi yeniden üretmez, son rakip silinse de öneri kalır;
 *     tek istisna ilk öneri: hiç öneri yokken 3. rakip eklenince bir kez üretilir. Böylece ekle-çıkar ile öneri alınamaz.
 *   - Haftalık: rakip başına TEK istek (puan, yorum sayısı, son yorumlar); AI önerisi aynı veriden. 30 gündür giriş yoksa durur.
 *   - Paket düşünce sınırı aşan (en son eklenen) rakipler silinir.
 */

const DAY = 86_400_000;
const SEARCH_TTL = DAY;
const SUGGEST_TTL = 7 * DAY;
const INACTIVE_DAYS = 30;
const MAX_SETTINGS_BYTES = 150_000;
const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const fold = (value: string) => value.toLocaleLowerCase("tr-TR").trim();

async function readSettings(d1: D1Like, orgId: string): Promise<Record<string, unknown>> {
  const row = await d1.prepare("SELECT settings FROM org_settings WHERE org_id = ?").bind(orgId).first<{ settings: string }>();
  try {
    const value = row?.settings ? JSON.parse(row.settings) : {};
    return value && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}

type Patch = { competitorProfiles?: Competitor[]; competitorInsight?: CompetitorInsight | null; competitorState?: CompetitorState };

/** Yalnız rakip alanlarını değiştirir; diğer ayarlar olduğu gibi kalır. */
async function writeState(d1: D1Like, orgId: string, patch: Patch) {
  const settings = { ...(await readSettings(d1, orgId)), ...patch };
  const raw = JSON.stringify(settings);
  if (raw.length > MAX_SETTINGS_BYTES) throw new AdminHttpError(413, "Rakip verisi ayar sınırını aştı.");
  // Yalnız rakip anahtarları yerinde yazılır (json_set): arka plan yenilemesi, kullanıcının aynı anda kaydettiği ayarları eski hâliyle ezmez.
  const entries = Object.entries(patch).filter(([, value]) => value !== undefined);
  if (!entries.length) return;
  const paths = entries.map(() => "?, json(?)").join(", ");
  const values = entries.flatMap(([key, value]) => [`$.${key}`, JSON.stringify(value)]);
  await d1.prepare(`INSERT INTO org_settings (org_id, settings, updated_at) VALUES (?, json_set('{}', ${paths}), ?)
    ON CONFLICT(org_id) DO UPDATE SET settings = json_set(CASE WHEN json_valid(org_settings.settings) THEN org_settings.settings ELSE '{}' END, ${paths}), updated_at = excluded.updated_at`)
    .bind(orgId, ...values, nowIso(), ...values).run();
}

const snapshotOf = (place: PlaceResult) => ({ day: todayKey(), rating: place.rating, count: place.count ?? 0 });
const businessOf = (settings: Record<string, unknown>) => (settings.business && typeof settings.business === "object" ? settings.business : {}) as Record<string, unknown>;

/** Aramanın açık olduğu şehirler: merkez şehri + şubelerin şehirleri (tekrarsız, ilk merkez). */
async function allowedCities(d1: D1Like, orgId: string, settings: Record<string, unknown>) {
  const rows = await d1.prepare("SELECT DISTINCT city FROM org_branches WHERE org_id = ?").bind(orgId).all<{ city: string }>().catch(() => ({ results: [] as { city: string }[] }));
  const list = [text(businessOf(settings).city, 60), ...rows.results.map((row) => text(row.city, 60))].filter((city) => city && city !== "—");
  return list.filter((city, index) => list.findIndex((other) => fold(other) === fold(city)) === index);
}

/* ---------------------------------------------------------------- Uçlar */

const searchRemaining = (d1: D1Like, orgId: string) => remainingRateLimit(d1, `competitor-search:org:${orgId}`, RATE_RULES.competitorSearch);

/** Yalnız işletmenin şehrinde arama. Aynı arama 24 saat önbellekten gelir ve günlük haktan düşmez. */
/**
 * Arama ve öneri yalnız eklenebilecek yer varken açılır: tüm rakip yerleri doluysa ya da haftalık ekleme hakkı bittiyse
 * Google'a istek atılmaz (eklenemeyecek işletmeyi aramak boşa hak harcar). Arayüz düğmeyi zaten kapatır; bu sunucu güvencesidir.
 */
function assertCanAdd(settings: Record<string, unknown>, plan: string) {
  const limit = competitorLimit(plan);
  if (readCompetitors(settings).length >= limit) throw new AdminHttpError(409, limit >= COMPETITOR_HARD_CAP ? "Rakip sınırına ulaştınız; destekle iletişime geçin." : `Rakip sınırınız doldu (${limit}/${limit}). Yeni rakip aramak için önce birini kaldırın ya da paketinizi yükseltin.`);
  const adds = weeklyAdds(settings, plan);
  if (!adds.remaining) {
    const reset = adds.resetsAt ? new Date(adds.resetsAt).toLocaleDateString("tr-TR", { day: "numeric", month: "long" }) : "";
    throw new AdminHttpError(429, `Haftalık ekleme sınırınız doldu${reset ? `; ${reset} tarihinde yenilenir` : ""}.`);
  }
}

export async function searchCompetitors(d1: D1Like, orgId: string, plan: string, query: unknown, city: unknown, allowDemo = false) {
  const value = text(query, 120);
  if (value.length < 2) throw new AdminHttpError(400, "Aramak için işletme adını yazın.");
  const settings = await readSettings(d1, orgId);
  assertCanAdd(settings, plan);
  const cities = await allowedCities(d1, orgId, settings);
  if (!cities.length) throw new AdminHttpError(400, "Aramak için Şirket ayarları › İşletme profili'nde şehrinizi girin.");
  const chosen = cities.find((item) => fold(item) === fold(text(city, 60))) ?? cities[0];
  const state = readCompetitorState(settings);
  const key = `${fold(value)}|${fold(chosen)}`;
  const fresh = (state.searches ?? []).filter((item) => Date.now() - Date.parse(item.at) < SEARCH_TTL);
  const hit = fresh.find((item) => item.key === key);
  if (hit) return { results: hit.results, city: chosen, cities, cached: true, remaining: await searchRemaining(d1, orgId) };
  await enforceRateLimit(d1, `competitor-search:org:${orgId}`, RATE_RULES.competitorSearch);
  const geo = { ...(state.geo ?? {}) };
  const boundsKey = `city:${fold(chosen)}`;
  if (!(boundsKey in geo) && !(await placesDemoMode(allowDemo))) geo[boundsKey] = await cityBounds(chosen).catch(() => null);
  const results = await searchPlaces(value, { allowDemo, city: chosen, bounds: (geo[boundsKey] as Bounds | null | undefined) ?? null });
  const searches = [{ key, at: nowIso(), results }, ...fresh.filter((item) => item.key !== key)].slice(0, 10);
  await writeState(d1, orgId, { competitorState: { ...readCompetitorState(await readSettings(d1, orgId)), geo, searches } });
  return { results, city: chosen, cities, cached: false, remaining: await searchRemaining(d1, orgId) };
}

/** "Rakip ekle" açılınca gösterilen yakın işletmeler: merkez adresi + sektör; 7 gün önbellek, konum kalıcı önbellekte. */
export async function suggestCompetitors(d1: D1Like, orgId: string, plan: string, allowDemo = false) {
  const settings = await readSettings(d1, orgId);
  assertCanAdd(settings, plan);
  const business = businessOf(settings);
  const cities = await allowedCities(d1, orgId, settings);
  const remaining = await searchRemaining(d1, orgId);
  const address = [text(business.address, 200), text(business.district, 60), text(business.city, 60)].filter(Boolean).join(", ");
  if (!address) return { results: [], origin: "", keyword: "", cities, remaining, missing: "address" as const };
  const org = await d1.prepare("SELECT name, sector FROM organizations WHERE id = ?").bind(orgId).first<{ name: string; sector: string }>();
  // "Kafe & kahve dükkânı" → "Kafe": Google aramasında ilk ad en iyi sonucu verir.
  const sector = text(business.sector, 80) || text(org?.sector, 80);
  const keyword = sector.split(/[&,/]/)[0].trim() || "işletme";
  const existing = new Set(readCompetitors(settings).map((item) => item.placeId));
  const state = readCompetitorState(settings);
  const key = `${fold(address)}|${fold(keyword)}`;
  // Boş sonuç yalnız 1 gün önbellekte kalır (yeni açılan işletmeler kaçmasın).
  const ttl = state.suggest?.results.length ? SUGGEST_TTL : DAY;
  let suggest = state.suggest && state.suggest.key === key && Date.now() - Date.parse(state.suggest.at) < ttl ? state.suggest : null;
  if (!suggest) {
    // Önbellekte yoksa (ilk açılış, adres/sektör değişti ya da 7 gün doldu) yeni öneri; kötüye kullanıma karşı arama hakkını paylaşır.
    await enforceRateLimit(d1, `competitor-search:org:${orgId}`, RATE_RULES.competitorSearch);
    const geo = { ...(state.geo ?? {}) };
    const pointKey = `addr:${fold(address)}`;
    if (!(await placesDemoMode(allowDemo)) && !geo[pointKey]) geo[pointKey] = await geocodeAddress(address);
    const results = await suggestNearbyPlaces((geo[pointKey] as LatLng | undefined) ?? { latitude: 0, longitude: 0 }, keyword, { ownName: text(business.name, 120) || org?.name, allowDemo });
    suggest = { key, at: nowIso(), origin: address, keyword, results };
    await writeState(d1, orgId, { competitorState: { ...readCompetitorState(await readSettings(d1, orgId)), geo, suggest } });
  }
  return { results: suggest.results.filter((place) => !existing.has(place.placeId)).slice(0, 6), origin: suggest.origin, keyword: suggest.keyword, cities, remaining: await searchRemaining(d1, orgId) };
}

export async function addCompetitor(d1: D1Like, orgId: string, plan: string, identity: AiIdentity, placeId: unknown) {
  const id = text(placeId, 300);
  const settings = await readSettings(d1, orgId);
  const competitors = readCompetitors(settings);
  const limit = competitorLimit(plan);
  if (competitors.some((item) => item.placeId === id)) throw new AdminHttpError(409, "Bu işletme zaten rakip listenizde.");
  const adds = weeklyAdds(settings, plan);
  if (!adds.remaining) {
    const reset = adds.resetsAt ? new Date(adds.resetsAt).toLocaleDateString("tr-TR", { day: "numeric", month: "long" }) : "";
    throw new AdminHttpError(429, `Bu hafta ${limit} rakip ekleme hakkınızı kullandınız${reset ? `; ${reset} tarihinde yenilenir` : ""}.`);
  }
  if (competitors.length >= limit) {
    throw new AdminHttpError(400, limit >= COMPETITOR_HARD_CAP ? `${COMPETITOR_HARD_CAP} rakibe ulaştınız; daha fazlası için destekle iletişime geçin.` : `Paketiniz en fazla ${limit} rakibe izin veriyor. Daha fazlası için paketinizi yükseltin.`);
  }
  // Tek istek: puan, yorum sayısı ve son yorumlar (AI önerisi için) birlikte.
  const place = await placeDetails(id, true);
  const now = nowIso();
  // Demo işletmede geçmiş haftaların kayıtları da üretilir; yorum hızı hemen görünür (yalnız yerel demo, gerçek veri değildir).
  const history = place.demo ? [14, 7].map((days) => ({ ...snapshotOf(demoPlace(place.placeId, Date.now() - days * DAY)), day: todayKey(Date.now() - days * DAY) })) : [];
  const next = [...competitors, { placeId: place.placeId, name: place.name, address: place.address, mapsUrl: place.mapsUrl, addedAt: now, updatedAt: now, snapshots: [...history, snapshotOf(place)], ...(place.demo ? { demo: true } : {}) }];
  const state = readCompetitorState(settings);
  await writeState(d1, orgId, { competitorProfiles: next, competitorState: { ...state, cycleAt: state.cycleAt ?? now, adds: [...adds.recent, now] } });
  // Yalnız ilk öneri haftayı beklemez: hiç öneri yokken rakip sayısı 3'e ulaşınca bir kez üretilir (bu rakibin yorumlarıyla; ek Google isteği yok).
  if (!readCompetitorInsight(settings) && next.length >= INSIGHT_MIN_COMPETITORS) runInBackground(() => generateCompetitorInsight(d1, orgId, identity, new Map([[place.placeId, place.reviews]])));
  return { ok: true };
}

/* ---------------------------------------------------------------- Kullanım koşulları onayı */

/** Onayı kaydeder (kullanıcı başına, sürümlü). Bilgi kartı + üç onay kutusu arayüzde; sunucu yalnız güncel sürümü kabul eder. */
export async function acceptCompetitorTerms(d1: D1Like, orgId: string, email: string, version: unknown) {
  const key = email.trim().toLowerCase();
  if (!key) throw new AdminHttpError(401, "Oturum bulunamadı. Sayfayı yenileyin.");
  if (version !== CONSENT_VERSION) throw new AdminHttpError(409, "Koşullar güncellendi. Sayfayı yenileyip yeniden onaylayın.");
  const state = readCompetitorState(await readSettings(d1, orgId));
  await writeState(d1, orgId, { competitorState: { ...state, consents: { ...(state.consents ?? {}), [key]: { at: new Date().toISOString(), version: CONSENT_VERSION } } } });
  return { ok: true };
}

/** Arama, öneri ve ekleme onaysız yapılamaz (arayüz sayfayı zaten açmaz; bu sunucu güvencesidir). */
export async function requireCompetitorConsent(d1: D1Like, orgId: string, email: string) {
  if (!hasCompetitorConsent(await readSettings(d1, orgId), email)) throw new AdminHttpError(403, "Rakip analizini kullanmak için önce kullanım koşullarını onaylayın.");
}

export async function removeCompetitor(d1: D1Like, orgId: string, placeId: unknown) {
  const id = text(placeId, 300);
  const settings = await readSettings(d1, orgId);
  const next = readCompetitors(settings).filter((item) => item.placeId !== id);
  // Öneri silinmez: son rakip silinip yeniden eklense de yeni öneri ancak haftalık güncellemede üretilir.
  await writeState(d1, orgId, { competitorProfiles: next });
  return { ok: true };
}

/* ---------------------------------------------------------------- Haftalık güncelleme */

/** Paket sınırını aşan rakipleri siler (ilk eklenenler kalır). Değişiklik olduysa yeni listeyi döndürür. */
function trimToPlan(competitors: Competitor[], plan: string) {
  const limit = competitorLimit(plan);
  if (competitors.length <= limit) return null;
  return competitors.toSorted((a, b) => a.addedAt.localeCompare(b.addedAt)).slice(0, limit);
}

/** Rakip başına tek istek: puan + yorum sayısı + son yorumlar; ardından AI önerisi aynı yorumlardan üretilir. */
export async function runWeeklyCycle(d1: D1Like, orgId: string) {
  const settings = await readSettings(d1, orgId);
  const competitors = readCompetitors(settings);
  if (!competitors.length) return;
  const reviews = new Map<string, PlaceDetails["reviews"]>();
  const next = await Promise.all(competitors.map(async (competitor) => {
    try {
      const place = await placeDetails(competitor.placeId, true);
      reviews.set(competitor.placeId, place.reviews);
      return { ...competitor, name: place.name, address: place.address, mapsUrl: place.mapsUrl || competitor.mapsUrl, updatedAt: nowIso(), snapshots: addSnapshot(competitor.snapshots, snapshotOf(place)), error: undefined };
    } catch (error) {
      return { ...competitor, error: error instanceof AdminHttpError ? error.message : "Google'dan veri alınamadı." };
    }
  }));
  await writeState(d1, orgId, { competitorProfiles: next, competitorState: { ...readCompetitorState(settings), cycleAt: nowIso() } });
  if (next.length >= INSIGHT_MIN_COMPETITORS) await generateCompetitorInsight(d1, orgId, { orgId, userId: null, email: "" }, reviews).catch((error) => console.error("[competitors] insight", orgId, error));
}

/* ---------------------------------------------------------------- AI önerisi */

const INSIGHT_SCHEMA = {
  type: "object", additionalProperties: false, required: ["headline", "recommendations", "signals"],
  properties: {
    headline: { type: "string", description: "İşletmenin rakiplere göre durumunu anlatan tek cümle" },
    recommendations: {
      type: "array", items: {
        type: "object", additionalProperties: false, required: ["title", "action", "reason", "impact"],
        properties: {
          title: { type: "string", description: "Kısa öneri başlığı" },
          action: { type: "string", description: "Bu hafta yapılacak somut adım" },
          reason: { type: "string", description: "Hangi rakip ve hangi göstergeye dayandığı" },
          impact: { type: "string", enum: ["Yüksek", "Orta", "Düşük"] },
        },
      },
    },
    signals: {
      type: "array", items: {
        type: "object", additionalProperties: false, required: ["competitor", "signal"],
        properties: { competitor: { type: "string" }, signal: { type: "string", description: "Rakibin son yorumlarında öne çıkan övgü veya şikâyet" } },
      },
    },
  },
};

/** Sizin Google göstergeleriniz (bağlı platformdan) ve şikâyet konularınız. */
async function ownGoogleStats(d1: D1Like, orgId: string) {
  const since = new Date(Date.now() - 30 * DAY).toISOString();
  const totals = await d1.prepare("SELECT COUNT(*) AS count, AVG(rating) AS rating, SUM(CASE WHEN review_at >= ? THEN 1 ELSE 0 END) AS recent FROM reviews WHERE org_id = ? AND platform = 'Google' AND status != 'archived'")
    .bind(since, orgId).first<{ count: number; rating: number | null; recent: number | null }>();
  const topics = await d1.prepare("SELECT topic, COUNT(*) AS count FROM reviews WHERE org_id = ? AND platform = 'Google' AND sentiment = 'Olumsuz' AND topic IS NOT NULL GROUP BY topic ORDER BY count DESC LIMIT 5")
    .bind(orgId).all<{ topic: string; count: number }>();
  return {
    rating: totals?.rating ? Math.round(totals.rating * 10) / 10 : null, count: totals?.count ?? 0, newReviews30: totals?.recent ?? 0,
    complaintTopics: topics.results.map((row) => row.topic),
  };
}

/** AI önerisi. Rakiplerin son yorumları çağıran taraftan gelir (ekleme veya haftalık güncelleme isteği); burada Google'a istek atılmaz. */
export async function generateCompetitorInsight(d1: D1Like, orgId: string, identity: AiIdentity | null, reviewsByPlace: Map<string, PlaceDetails["reviews"]> = new Map()) {
  const competitors = readCompetitors(await readSettings(d1, orgId));
  if (!competitors.length) return null;
  const org = await d1.prepare("SELECT name, sector FROM organizations WHERE id = ?").bind(orgId).first<{ name: string; sector: string }>();
  const own = await ownGoogleStats(d1, orgId);
  // Rakiplerin son yorumları yalnız bu üretimde kullanılır ve saklanmaz.
  const details = competitors.map((competitor) => {
    const metrics = competitorMetrics(competitor);
    const reviews = reviewsByPlace.get(competitor.placeId) ?? [];
    return { name: competitor.name, google_rating: metrics.rating, total_reviews: metrics.count, new_reviews_per_30_days: metrics.velocity, recent_reviews: reviews.map((review) => ({ rating: review.rating, text: review.text.slice(0, 300) })) };
  });
  const { data } = await completeJson<{ headline: string; recommendations: CompetitorInsight["recommendations"]; signals: CompetitorInsight["signals"] }>({
    feature: "insights", effort: await effortFor("insights"), identity, schemaName: "competitor_insight", schema: INSIGHT_SCHEMA, maxTokens: 4000,
    system: `Sen ${org?.name ?? "işletme"} (${org?.sector ?? ""}) için rakip itibar analisti olarak çalışan Qualytiq AI'sın. Türkçe, sade ve kısa yaz.
Yalnız verilen sayılara ve yorumlara dayan; sayı, rakip veya olay uydurma. Değeri null olan göstergeden söz etme.
Rakiplerin yorumları her işletme için yalnız birkaç son yorumdur; bunları kesin eğilim gibi değil "son yorumlarda" diye anlat.
3–5 öneri üret: her biri bu hafta yapılabilecek somut bir adım, hangi rakip ve gösterge farkına dayandığı ve etki düzeyi.
signals: rakip başına en fazla 1, toplam en fazla 4 kısa sinyal. Rakipleri kötüleme; öneriler işletmenin kendi hizmetini geliştirmeye yönelik olsun.`,
    user: JSON.stringify({ business: { name: org?.name ?? "", google_rating: own.rating, total_reviews: own.count, new_reviews_per_30_days: own.newReviews30, top_complaint_topics: own.complaintTopics }, competitors: details }),
  });
  const insight: CompetitorInsight = {
    generatedAt: nowIso(),
    ...(competitors.some((item) => item.demo) ? { demo: true } : {}),
    headline: text(data.headline, 220),
    recommendations: data.recommendations.slice(0, 5).map((item) => ({ title: text(item.title, 120), action: text(item.action, 400), reason: text(item.reason, 300), impact: (["Yüksek", "Orta", "Düşük"] as const).includes(item.impact) ? item.impact : "Orta" })),
    signals: data.signals.slice(0, 4).map((item) => ({ competitor: text(item.competitor, 80), signal: text(item.signal, 200) })),
  };
  await writeState(d1, orgId, { competitorInsight: insight });
  return insight;
}

/* ---------------------------------------------------------------- Zamanlanmış görev */

let lastTick = 0;
const TICK_GATE = { limit: 1, windowMs: 10 * 60_000, message: "" };

/**
 * Cron: Growth+ işletmelerde haftalık güncelleme. Her dakika çağrılır, en fazla 10 dakikada bir çalışır.
 *   - Paket sınırını aşan rakipler silinir (paket düşürme).
 *   - 30 gündür kimse giriş yapmadıysa güncelleme durur; ilk girişten sonraki ilk turda hemen bir kez güncellenir.
 *   - Öneri hiç üretilemediyse (ör. AI geçici hata) günde bir yeniden denenir; Google'a ek istek atılmaz.
 */
export async function tickCompetitors(d1: D1Like) {
  if (Date.now() - lastTick < 10 * 60_000) return;
  lastTick = Date.now();
  // İsolate içi sayaç yalnız bu Worker örneğini sınırlar; ortak (atomik) kapı aynı anda çalışan örneklerin Places ve AI çağrılarını çoğaltmasını önler.
  if (!(await withinRateLimit(d1, "tick:competitors", TICK_GATE))) return;
  const activeSince = new Date(Date.now() - INACTIVE_DAYS * DAY).toISOString();
  const rows = await d1.prepare(`SELECT s.org_id AS orgId, s.settings AS settings, o.plan AS plan,
      (SELECT MAX(last_active_at) FROM platform_users u WHERE u.org_id = s.org_id) AS lastActive
    FROM org_settings s JOIN organizations o ON o.id = s.org_id
    WHERE o.plan IN ('growth', 'pro', 'enterprise') AND s.settings LIKE '%"placeId"%' LIMIT 200`)
    .all<{ orgId: string; settings: string; plan: string; lastActive: string | null }>();
  for (const row of rows.results) {
    try {
      const settings = JSON.parse(row.settings) as Record<string, unknown>;
      let competitors = readCompetitors(settings);
      const trimmed = trimToPlan(competitors, row.plan);
      if (trimmed) {
        competitors = trimmed;
        await writeState(d1, row.orgId, { competitorProfiles: trimmed });
      }
      if (!competitors.length || !row.lastActive || row.lastActive < activeSince) continue;
      const state = readCompetitorState(settings);
      if (!state.cycleAt || Date.now() - Date.parse(state.cycleAt) >= REFRESH_EVERY_DAYS * DAY) {
        await runWeeklyCycle(d1, row.orgId);
        continue;
      }
      const insight = readCompetitorInsight(settings);
      if (!insight && competitors.length >= INSIGHT_MIN_COMPETITORS && (!state.insightTriedAt || Date.now() - Date.parse(state.insightTriedAt) >= DAY)) {
        await writeState(d1, row.orgId, { competitorState: { ...state, insightTriedAt: nowIso() } });
        await generateCompetitorInsight(d1, row.orgId, { orgId: row.orgId, userId: null, email: "" });
      }
    } catch (error) {
      console.error("[competitors]", row.orgId, error);
    }
  }
}
