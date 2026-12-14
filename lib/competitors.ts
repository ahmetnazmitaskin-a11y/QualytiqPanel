/*
 * Rakip İtibar Analizi — veri modeli ve hesaplar (istemci ve sunucu ortak).
 *
 * Tek kaynak Google Places API'dir (Google Haritalar). Growth 5, Pro 10 rakip, Enterprise sınırsız (teknik tavan 50);
 * arama yalnız işletmenin şehirlerinde (merkez + şubeler). Rakip listesi, haftalık anlık görüntüler, haftalık AI önerisi ve
 * önbellekler işletme ayarlarında sunucu tarafından tutulur (`competitorProfiles`, `competitorInsight`, `competitorState`).
 * İstemci bu alanları yazamaz; yalnız sunucu uçları değiştirir.
 *
 * Google hakkı en az kullanım: arama ve öneri ucuz alan sınıfında (ad + adres), arama 24 saat / öneri 7 gün önbellekte,
 * günde en fazla SEARCH_DAILY_LIMIT yeni arama; puan + yorum sayısı + son yorumlar rakip başına haftada TEK istekte alınır
 * ve AI önerisi bu veriden üretilir. 30 gündür giriş yapılmayan işletmede haftalık güncelleme durur.
 *
 * Karşılaştırılan göstergeler: Google puanı, toplam yorum ve yeni yorum hızı (haftalık kayıtların farkından).
 * Google işletme yanıtlarını ve tüm yorumları vermediği için yanıt oranı ve şikâyet konuları karşılaştırılmaz;
 * rakiplerin son yorumları yalnız AI önerisine sinyal olarak verilir ve saklanmaz.
 * Anlık görüntüler en fazla SNAPSHOT_DAYS gün (12 hafta) tutulur.
 */

/** Enterprise "sınırsız"ın teknik tavanı (veri işletme ayarlarında saklanır). */
export const COMPETITOR_HARD_CAP = 50;
/** Paket başına rakip sınırı; özelliği olmayan pakette 0. */
export function competitorLimit(plan: string) {
  return plan === "enterprise" ? COMPETITOR_HARD_CAP : plan === "pro" ? 10 : plan === "growth" ? 5 : 0;
}
/** Ekranda sayı gösterilmeyen (sınırsız) paket. */
export const competitorUnlimited = (plan: string) => plan === "enterprise";
/** Rakip değerlerinin güncellenme aralığı (gün). */
export const REFRESH_EVERY_DAYS = 7;
/** AI önerisi için gereken en az rakip (daha azıyla karşılaştırma anlamsız). */
export const INSIGHT_MIN_COMPETITORS = 3;
/** Haftalık ekleme hakkı penceresi (gün); hak paket sınırı kadardır (Growth 5, Pro 10). */
export const ADD_WINDOW_DAYS = 7;
/** Önbellekte olmayan aramalar için işletme başına günlük sınır. */
export const SEARCH_DAILY_LIMIT = 10;
/** Anlık görüntülerin saklanma süresi (gün): 12 hafta. */
export const SNAPSHOT_DAYS = 84;
/** Yeni yorum hızı için iki anlık görüntü arasında gereken en kısa süre (gün). */
export const VELOCITY_MIN_DAYS = 7;
/** AI önerisinin yenilenme aralığı (gün). */
export const INSIGHT_EVERY_DAYS = 7;

export type CompetitorSnapshot = { day: string; rating: number | null; count: number };
export type Competitor = {
  placeId: string;
  name: string;
  address: string;
  mapsUrl: string;
  addedAt: string;
  updatedAt: string | null;
  snapshots: CompetitorSnapshot[];
  /** Son yenilemede Google'dan veri alınamadıysa kısa neden. */
  error?: string;
  /** Yerel demo: anahtar yokken üretilen örnek işletme (gerçek veri değildir). */
  demo?: boolean;
};
export type CompetitorRecommendation = { title: string; action: string; reason: string; impact: "Yüksek" | "Orta" | "Düşük" };
export type CompetitorInsight = {
  generatedAt: string;
  headline: string;
  recommendations: CompetitorRecommendation[];
  /** Rakiplerin son Google yorumlarından çıkan sinyaller (hangi rakipte ne öne çıkıyor). */
  signals: { competitor: string; signal: string }[];
  /** Demo rakiplerle üretildiyse true (gerçek veri değildir). */
  demo?: boolean;
};
export type PlaceResult = { placeId: string; name: string; address: string; rating: number | null; count: number | null; mapsUrl: string; demo?: boolean; /** Öneride işletmenize kuş uçuşu uzaklık (metre). */ distance?: number };

const DAY = 86_400_000;
export const todayKey = (time = Date.now()) => new Date(time).toISOString().slice(0, 10);

/** Ayarlardaki ham değerden güvenli rakip listesi (eski biçimdeki kayıtlar yok sayılır). */
export function readCompetitors(settings: Record<string, unknown>): Competitor[] {
  const raw = settings.competitorProfiles;
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is Competitor => Boolean(item && typeof item === "object" && typeof (item as Competitor).placeId === "string" && Array.isArray((item as Competitor).snapshots)));
}

/** Sunucuya ait durum: haftalık döngü zamanı ve Google önbellekleri (konum, şehir sınırı, arama 24 saat, öneri 7 gün). */
export type CompetitorState = {
  cycleAt?: string | null;
  /** Son ADD_WINDOW_DAYS gündeki ekleme zamanları (haftalık ekleme hakkı). */
  adds?: string[];
  /** Kullanım koşulları onayı (kullanıcı e-postası → zaman + sürüm); koşullar değişince CONSENT_VERSION artar, yeniden sorulur. */
  consents?: Record<string, { at: string; version: string }>;
  insightTriedAt?: string | null;
  geo?: Record<string, { low: { latitude: number; longitude: number }; high: { latitude: number; longitude: number } } | { latitude: number; longitude: number } | null>;
  searches?: { key: string; at: string; results: PlaceResult[] }[];
  suggest?: { key: string; at: string; origin: string; keyword: string; results: PlaceResult[] } | null;
};

export function readCompetitorState(settings: Record<string, unknown>): CompetitorState {
  const raw = settings.competitorState;
  return raw && typeof raw === "object" ? raw as CompetitorState : {};
}

/** Rakip analizi kullanım koşullarının sürümü: metin değişince artırılır, her kullanıcıdan yeniden onay alınır. */
export const CONSENT_VERSION = "2026-12-10";

/** Kullanıcı güncel kullanım koşullarını onaylamış mı (onaysız sayfa açılmaz, arama/öneri/ekleme sunucuda reddedilir). */
export function hasCompetitorConsent(settings: Record<string, unknown>, email: string | null | undefined) {
  const key = String(email ?? "").trim().toLowerCase();
  return Boolean(key) && readCompetitorState(settings).consents?.[key]?.version === CONSENT_VERSION;
}

/** Bu haftaki ekleme hakkı: kullanılan, kalan ve en eski eklemenin düşeceği zaman. */
export function weeklyAdds(settings: Record<string, unknown>, plan: string, now = Date.now()) {
  const recent = (readCompetitorState(settings).adds ?? []).filter((at) => now - Date.parse(at) < ADD_WINDOW_DAYS * DAY).sort();
  const limit = competitorLimit(plan);
  return { used: recent.length, remaining: Math.max(0, limit - recent.length), resetsAt: recent.length ? new Date(Date.parse(recent[0]) + ADD_WINDOW_DAYS * DAY).toISOString() : null, recent };
}

/** Sonraki haftalık güncellemenin zamanı (ilk rakip eklenince başlar). */
export function nextRefreshAt(settings: Record<string, unknown>) {
  const at = readCompetitorState(settings).cycleAt;
  return at ? new Date(Date.parse(at) + REFRESH_EVERY_DAYS * DAY).toISOString() : null;
}

export function readCompetitorInsight(settings: Record<string, unknown>): CompetitorInsight | null {
  const raw = settings.competitorInsight as CompetitorInsight | null | undefined;
  return raw && typeof raw === "object" && Array.isArray(raw.recommendations) ? raw : null;
}

/* ---------------------------------------------------------------- Göstergeler */

export type MetricKey = "rating" | "count" | "velocity";
export type Metrics = Record<MetricKey, number | null> & { updated: string | null; velocityFrom?: string };

export const METRICS: { key: MetricKey; label: string; hint: string; decimals: number }[] = [
  { key: "rating", label: "Google puanı", hint: "Google Haritalar'da görünen genel puan", decimals: 1 },
  { key: "count", label: "Toplam yorum", hint: "Google'daki toplam yorum sayısı", decimals: 0 },
  { key: "velocity", label: "Yeni yorum / 30 gün", hint: "Haftalık kayıtların farkından hesaplanan hız", decimals: 0 },
];

/** Anlık görüntülerden 30 günlük yeni yorum hızı: en yeni kayıt ile en az VELOCITY_MIN_DAYS gün önceki en eski kayıt. */
export function snapshotVelocity(snapshots: readonly CompetitorSnapshot[]) {
  if (snapshots.length < 2) return null;
  const last = snapshots[snapshots.length - 1];
  const first = snapshots.find((item) => (Date.parse(last.day) - Date.parse(item.day)) / DAY >= VELOCITY_MIN_DAYS);
  if (!first) return null;
  const days = (Date.parse(last.day) - Date.parse(first.day)) / DAY;
  const added = last.count - first.count;
  return added >= 0 ? { value: Math.round((added / days) * 30), from: first.day } : null;
}

export function competitorMetrics(competitor: Competitor): Metrics {
  const last = competitor.snapshots[competitor.snapshots.length - 1];
  const velocity = snapshotVelocity(competitor.snapshots);
  return { rating: last?.rating ?? null, count: last ? last.count : null, velocity: velocity?.value ?? null, velocityFrom: velocity?.from, updated: competitor.updatedAt };
}

/** Yorum hızı henüz yoksa ne zaman oluşacağı (ilk kayıttan VELOCITY_MIN_DAYS gün sonra). */
export function velocityReadyOn(competitor: Competitor) {
  const first = competitor.snapshots[0];
  return first ? todayKey(Date.parse(first.day) + VELOCITY_MIN_DAYS * DAY) : null;
}

/** Sunucu: günün anlık görüntüsünü ekler (aynı gün varsa günceller) ve SNAPSHOT_DAYS'ten eskileri atar. */
export function addSnapshot(snapshots: readonly CompetitorSnapshot[], next: CompetitorSnapshot, now = Date.now()) {
  const cutoff = todayKey(now - SNAPSHOT_DAYS * DAY);
  return [...snapshots.filter((item) => item.day !== next.day && item.day >= cutoff), next].sort((a, b) => a.day.localeCompare(b.day));
}
