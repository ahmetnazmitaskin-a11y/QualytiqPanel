import { AdminHttpError, nowIso, type D1Like } from "@/lib/admin/server/runtime";

/*
 * Kayan pencereli hız sınırı (D1, `rate_limit_hits`). Anahtar "kapsam:özet" biçimindedir (ör. "signup:ip:<sha256>");
 * ham IP ya da e-posta yazılmaz. Sınır aşılırsa 429 döner ve deneme kaydedilmez (saldırgan pencereyi uzatamaz, kullanıcı
 * pencere bitince yeniden dener). Eski kayıtlar zamanlanmış görevde silinir (pruneRateLimits).
 */

export type RateRule = { limit: number; windowMs: number; message: string };

export const RATE_RULES = {
  login: { limit: 30, windowMs: 15 * 60_000, message: "Bu ağdan çok fazla giriş denemesi yapıldı. 15 dakika sonra tekrar deneyin." },
  signup: { limit: 5, windowMs: 60 * 60_000, message: "Bu ağdan kısa sürede çok fazla hesap açıldı. Bir saat sonra tekrar deneyin." },
  reset: { limit: 10, windowMs: 60 * 60_000, message: "Çok fazla şifre sıfırlama talebi. Bir saat sonra tekrar deneyin." },
  verify: { limit: 30, windowMs: 60 * 60_000, message: "Çok fazla doğrulama denemesi. Bir saat sonra tekrar deneyin." },
  verifyResend: { limit: 3, windowMs: 60 * 60_000, message: "Doğrulama e-postası kısa süre önce gönderildi. Gelen kutunuzu ve istenmeyen klasörünü kontrol edin; bir saat sonra yeniden isteyebilirsiniz." },
  assistant: { limit: 40, windowMs: 60 * 60_000, message: "Qubi'ye bu ağdan kısa sürede çok soru soruldu. Biraz sonra tekrar deneyin." },
  assistantSession: { limit: 200, windowMs: 60 * 60_000, message: "Qualytiq AI'ya kısa sürede çok soru soruldu. Biraz sonra tekrar deneyin." },
  // Kupon kodu tahmini, ücretli dış arama ve ödeme oturumu açma kötüye kullanıma karşı sınırlı.
  coupon: { limit: 20, windowMs: 60 * 60_000, message: "Çok fazla kupon denemesi yapıldı. Bir saat sonra tekrar deneyin." },
  search: { limit: 60, windowMs: 60 * 60_000, message: "Kısa sürede çok fazla arama yapıldı. Biraz sonra tekrar deneyin." },
  checkout: { limit: 30, windowMs: 60 * 60_000, message: "Kısa sürede çok fazla ödeme denemesi yapıldı. Biraz sonra tekrar deneyin." },
  // Destek talebi ve talep mesajı: destek kuyruğu ve bildirim e-postaları sele dönmesin.
  ticket: { limit: 10, windowMs: 60 * 60_000, message: "Kısa sürede çok fazla destek talebi açıldı. Mevcut talebinize yazabilir veya bir saat sonra yeniden deneyebilirsiniz." },
  ticketMessage: { limit: 60, windowMs: 60 * 60_000, message: "Kısa sürede çok fazla mesaj gönderildi. Biraz sonra tekrar deneyin." },
  // Ekip daveti başka adreslere e-posta gönderir: davet/iptal/yeniden gönder döngüsüyle spam aracına dönüşmesin (işletme başına).
  invite: { limit: 40, windowMs: 24 * 60 * 60_000, message: "Bugün çok fazla davet e-postası gönderildi. Yarın tekrar deneyin veya davet bağlantısını kopyalayıp paylaşın." },
  // Pahalı AI üretimleri (işletme başına): tek işletme platformun ortak günlük AI sınırını tüketemesin.
  aiInsights: { limit: 20, windowMs: 24 * 60 * 60_000, message: "Bugün için içgörü üretme sınırına ulaşıldı. Son içgörüler sayfada duruyor; yarın yeniden üretebilirsiniz." },
  aiReport: { limit: 40, windowMs: 24 * 60 * 60_000, message: "Bugün için AI rapor özeti sınırına ulaşıldı. Yarın tekrar deneyin." },
  dataExport: { limit: 10, windowMs: 24 * 60 * 60_000, message: "Bugün için veri indirme sınırına ulaşıldı. Yarın tekrar deneyin." },
  // Rakip ekleme ücretli yer ayrıntısı çağrısı yapar; ekle-sil döngüsü maliyet üretmesin (işletme başına).
  competitorAdd: { limit: 30, windowMs: 24 * 60 * 60_000, message: "Bugün çok fazla rakip eklendi. Yarın tekrar deneyin." },
  // Önbellekte olmayan rakip araması (Google'a ücretli istek): işletme başına günde 10; aynı arama 24 saat hak harcamadan tekrar açılır.
  competitorSearch: { limit: 10, windowMs: 24 * 60 * 60_000, message: "Bugünkü 10 yeni arama hakkınız doldu. Daha önce yaptığınız aramalar 24 saat boyunca tekrar açılabilir; yarın yeniden arayabilirsiniz." },
  draftRequest: { limit: 120, windowMs: 60 * 60_000, message: "Kısa sürede çok fazla taslak istendi. Biraz sonra tekrar deneyin." },
  // Platform API kotası tüm müşterilerce paylaşılır: elle eşitleme ve bağlantı denemeleri işletme başına sınırlı.
  integrationSync: { limit: 20, windowMs: 60 * 60_000, message: "Bu platform kısa sürede çok kez eşitlendi. Eşitleme ayrıca otomatik sürüyor; biraz sonra tekrar deneyin." },
  integrationConnect: { limit: 30, windowMs: 24 * 60 * 60_000, message: "Bugün çok fazla bağlantı denemesi yapıldı. Yarın tekrar deneyin veya destek ekibine yazın." },
  publishRetry: { limit: 60, windowMs: 60 * 60_000, message: "Kısa sürede çok fazla yeniden yayın denemesi yapıldı. Biraz sonra tekrar deneyin." },
  feedback: { limit: 60, windowMs: 60 * 60_000, message: "Çok fazla geri bildirim gönderildi. Biraz sonra tekrar deneyin." },
  // Site ölçümü (çerez onayı, sayfa görüntüleme, oturum kaydı): ziyaretçi kimliği ve tarayıcı bilgisi değiştirilerek günlük
  // sınırlar atlanmasın diye yalnız IP'ye bağlı üst sınırlar. Normal ziyaretçinin çok üstündedir; aşılırsa olay sessizce yazılmaz.
  siteConsent: { limit: 120, windowMs: 60 * 60_000, message: "" },
  siteVisit: { limit: 1200, windowMs: 60 * 60_000, message: "" },
  siteSession: { limit: 1500, windowMs: 60 * 60_000, message: "" },
  siteSessionNew: { limit: 80, windowMs: 24 * 60 * 60_000, message: "" },
} satisfies Record<string, RateRule>;

/** Penceredeki deneme sayısı sınıra ulaştıysa 429 fırlatır; değilse bu denemeyi kaydeder. */
export async function enforceRateLimit(d1: D1Like, key: string, rule: RateRule) {
  const since = new Date(Date.now() - rule.windowMs).toISOString();
  // Sayım ve kayıt tek koşullu sorguda: eşzamanlı istek seli sınırı aşamaz.
  const result = await d1.prepare("INSERT INTO rate_limit_hits (key, created_at) SELECT ?, ? WHERE (SELECT COUNT(*) FROM rate_limit_hits WHERE key = ? AND created_at > ?) < ?")
    .bind(key, nowIso(), key, since, rule.limit).run() as { meta?: { changes?: number } };
  if (result?.meta?.changes === 0) throw new AdminHttpError(429, rule.message);
}

/** Penceredeki kalan deneme hakkı (kayıt yazmaz). */
export async function remainingRateLimit(d1: D1Like, key: string, rule: RateRule) {
  const since = new Date(Date.now() - rule.windowMs).toISOString();
  const row = await d1.prepare("SELECT COUNT(*) AS count FROM rate_limit_hits WHERE key = ? AND created_at > ?").bind(key, since).first<{ count: number }>();
  return Math.max(0, rule.limit - (row?.count ?? 0));
}

/** Sessiz sınır: aşıldıysa false döner (yanıt değişmez, olay yazılmaz); değilse denemeyi kaydeder ve true döner. */
export async function withinRateLimit(d1: D1Like, key: string, rule: RateRule) {
  try { await enforceRateLimit(d1, key, rule); return true; } catch (error) { if (error instanceof AdminHttpError && error.status === 429) return false; throw error; }
}

/** 24 saatten eski hız sınırı kayıtlarını siler (lib/scheduled.ts). */
export async function pruneRateLimits(d1: D1Like) {
  await d1.prepare("DELETE FROM rate_limit_hits WHERE created_at < ?").bind(new Date(Date.now() - 24 * 3_600_000).toISOString()).run();
}
