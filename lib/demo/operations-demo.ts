import type { FeatureToneName } from "./tones";
import { PERMISSION_MODULES, builtinPermissions, type BuiltinRole } from "@/lib/team-permissions";

/* Analizler, Raporlar, Organizasyon ve Yönetim sayfalarının verisi. Yorum türevli diziler lib/live-data.ts ile sunucudan doldurulur. Yeni hesap boş başlar: yorum, şube,
   ekip, fatura ve kayıtlar platform bağlantıları ve kullanıcı işlemleriyle dolar. Paket, rapor şablonu, rol ve
   politika tanımları ürün yapılandırmasıdır ve korunur. */

/** stars: 5★…1★ yüzde payı; positive/neutral/negative: duygu payı; responseMinutes: ortalama ilk yanıt süresi. */
export const platformStats: { name: string; key: string; score: number; delta: number; volume: number; response: number; responseMinutes: number; positive: number; neutral: number; negative: number; topic: string; praise: string[]; complaints: string[]; stars: [number, number, number, number, number]; tone: FeatureToneName; trend: number[] }[] = [];

export const branchStats: { name: string; region: string; score: number; delta: number; volume: number; responseMinutes: number; satisfaction: number; risk: number; issue: string; tone: FeatureToneName; trend: number[]; manager: string; connected: number }[] = [];

export const riskMatrixCategories = ["Hizmet", "Ürün", "Sağlık", "Teslimat", "Hukuki"] as const;
export const riskMatrix: Record<string, number[]> = {};

export const topicsBySentiment: Record<"positive" | "neutral" | "negative", { label: string; share: number; change: number; mentions: number }[]> = { positive: [], neutral: [], negative: [] };

export const risingComplaints: { label: string; change: number; points: number[] }[] = [];

export const keywordCloud: { word: string; weight: number; sentiment: "positive" | "neutral" | "negative" }[] = [];

export const topicQuotes: { name: string; branch: string; text: string; sentiment: "positive" | "neutral" | "negative" }[] = [];

/* ------------------------------------------------------------------ Raporlar */

export const reportArchive: { id: string; name: string; type: "Marka" | "Şube" | "Özel"; period: string; author: string; created: string; shared: boolean; size: string }[] = [];

export const scheduledReports: { id: string; name: string; frequency: string; next: string; recipients: string[]; format: string; active: boolean }[] = [];

export const exportJobs: { id: string; name: string; format: "PDF" | "Excel" | "CSV"; rows: number; status: "Hazır" | "Hazırlanıyor" | "Başarısız"; progress: number; created: string }[] = [];

/* ------------------------------------------------------------- Organizasyon */

export const teamMembers: { name: string; email: string; title: string; role: "Owner" | "Admin" | "Manager" | "Viewer"; scope: string; status: "Aktif" | "Askıda" | "Devre dışı"; lastActive: string }[] = [];

export const invitations: { email: string; role: string; scope: string; invitedBy: string; sent: string; expires: string; status: "Bekliyor" | "Süresi doldu" | "Kabul edildi" }[] = [];

/* Hazır roller: izin sayısı tek kaynaktaki matristen hesaplanır (lib/team-permissions.ts); kullanıcı sayısı ekipten okunur. */
export const roles: { name: BuiltinRole; description: string; permissions: number; tone: FeatureToneName }[] = ([
  { name: "Owner", description: "Faturalandırma dahil tüm organizasyonu yönetir.", tone: "violet" },
  { name: "Admin", description: "Kullanıcı, şube, ayar ve entegrasyonları yönetir; faturalandırma Owner'dadır.", tone: "teal" },
  { name: "Manager", description: "Atandığı şubelerde yanıt yazar, yayınlar ve rapor oluşturur.", tone: "amber" },
  { name: "Viewer", description: "Atandığı kapsamı yalnız görüntüler; yanıt yazamaz ve yayınlayamaz.", tone: "slate" },
] as const).map((role) => ({ ...role, permissions: builtinPermissions(role.name).length }));

export const permissionModules = PERMISSION_MODULES;

export const branchConnections: { branch: string; platforms: { name: string; status: "Bağlı" | "Hata" | "Bağlı değil"; lastSync: string }[]; health: number }[] = [];

/* Entegrasyonlar: eşleştirmesi tamamlanan platform "Kullanılabilir" yapılır; o zamana kadar tümü "Planlanan" (düğme: Yakında). */
export const integrations: { id: string; name: string; category: string; description: string; status: "Bağlı" | "Hata" | "Kullanılabilir" | "Planlanan"; detail: string; tone: FeatureToneName }[] = [
  { id: "google", name: "Google İşletme Profili", category: "Yorum kaynağı", description: "Yorumlar ve puanlar.", status: "Planlanan", detail: "Tüm paketler", tone: "violet" },
  { id: "trustpilot", name: "Trustpilot", category: "Yorum kaynağı", description: "Marka değerlendirmeleri ve davetler.", status: "Planlanan", detail: "Tüm paketler", tone: "teal" },
  { id: "tripadvisor", name: "Tripadvisor", category: "Yorum kaynağı", description: "Otel, restoran ve gezi yerlerinin en yeni yorumları; yanıt Tripadvisor'da elle yayınlanır.", status: "Kullanılabilir", detail: "Tüm paketler", tone: "green" },
  { id: "booking", name: "Booking.com", category: "Yorum kaynağı", description: "Misafir değerlendirmeleri; yanıtlar Booking onayından geçer.", status: "Planlanan", detail: "Tüm paketler", tone: "slate" },
  { id: "hotels", name: "Hotels.com", category: "Yorum kaynağı", description: "Expedia Group misafir yorumları; yanıtlar Expedia onayından geçer.", status: "Planlanan", detail: "Tüm paketler", tone: "rose" },
  { id: "appstore", name: "App Store", category: "Yorum kaynağı", description: "iOS uygulama yorumları; yanıtlar Apple incelemesinden sonra görünür.", status: "Kullanılabilir", detail: "Tüm paketler", tone: "slate" },
  { id: "googleplay", name: "Google Play", category: "Yorum kaynağı", description: "Android uygulama yorumları; yanıtlar hemen yayınlanır (en fazla 350 karakter).", status: "Kullanılabilir", detail: "Tüm paketler", tone: "green" },
  { id: "huawei", name: "Huawei AppGallery", category: "Yorum kaynağı", description: "AppGallery uygulama yorumları; yanıtlar doğrudan yayınlanır.", status: "Kullanılabilir", detail: "Tüm paketler", tone: "rose" },
  { id: "woocommerce", name: "WooCommerce", category: "Yorum kaynağı", description: "WordPress mağazanızın ürün yorumları; yanıtlar ürün sayfasında hemen görünür.", status: "Kullanılabilir", detail: "Tüm paketler", tone: "violet" },
  { id: "judgeme", name: "Judge.me", category: "Yorum kaynağı", description: "Shopify mağaza ve ürün yorumları; yanıtlar Judge.me widget'ında herkese açık görünür.", status: "Kullanılabilir", detail: "Tüm paketler", tone: "teal" },
  { id: "yotpo", name: "Yotpo", category: "Yorum kaynağı", description: "Ürün ve site yorumları (yanıt Yotpo panelinde elle yayınlanır).", status: "Kullanılabilir", detail: "Tüm paketler", tone: "coral" },
  { id: "yelp", name: "Yelp", category: "Yorum kaynağı", description: "Restoran ve yerel işletme yorumlarından alıntılar; yanıt Yelp'te elle yayınlanır.", status: "Kullanılabilir", detail: "Tüm paketler", tone: "rose" },
  { id: "etsy", name: "Etsy", category: "Yorum kaynağı", description: "Etsy mağazanızın alıcı yorumları; yanıt Etsy'de elle yayınlanır.", status: "Kullanılabilir", detail: "Tüm paketler", tone: "coral" },
  { id: "reviewsio", name: "REVIEWS.io", category: "Yorum kaynağı", description: "Mağaza ve ürün yorumları ile mevcut yanıtlarınız; yanıt REVIEWS.io'da elle yayınlanır.", status: "Kullanılabilir", detail: "Tüm paketler", tone: "slate" },
  { id: "feefo", name: "Feefo", category: "Yorum kaynağı", description: "Hizmet ve ürün yorumları ile işletme yanıtları; yanıt Feefo'da elle yayınlanır.", status: "Kullanılabilir", detail: "Tüm paketler", tone: "amber" },
  { id: "holidaycheck", name: "HolidayCheck", category: "Yorum kaynağı", description: "Otel misafir yorumları; iş ortaklığı başvurusu sürüyor.", status: "Planlanan", detail: "Tüm paketler", tone: "amber" },
  { id: "expedia", name: "Expedia", category: "Yorum kaynağı", description: "Expedia misafir yorumları ve yanıtları (EGReviews); bağlantı ortaklığı başvurusu sürüyor.", status: "Planlanan", detail: "Tüm paketler", tone: "slate" },
  { id: "agoda", name: "Agoda", category: "Yorum kaynağı", description: "Agoda misafir yorumları; bağlantı ortaklığı başvurusu sürüyor.", status: "Planlanan", detail: "Tüm paketler", tone: "violet" },
  { id: "tripcom", name: "Trip.com", category: "Yorum kaynağı", description: "Trip.com misafir yorumları; iş birliği görüşmesi bekleniyor.", status: "Planlanan", detail: "Tüm paketler", tone: "teal" },
  { id: "airbnb", name: "Airbnb", category: "Yorum kaynağı", description: "Konaklama yorumları; Airbnb yalnız davet ettiği yazılım ortaklarına API açıyor.", status: "Planlanan", detail: "Tüm paketler", tone: "coral" },
  { id: "etstur", name: "Etstur", category: "Yorum kaynağı", description: "Türkiye otel yorumları (Etstur, Odamax); iş birliği görüşmesi bekleniyor.", status: "Planlanan", detail: "Tüm paketler", tone: "amber" },
  { id: "slack", name: "Slack", category: "Bildirim", description: "Düşük puanlı ve riskli yorumlar, bağlantı hataları ve AI hakkı uyarıları seçtiğiniz kanala düşer.", status: "Kullanılabilir", detail: "Tüm paketler", tone: "rose" },
  { id: "zapier", name: "Zapier", category: "Otomasyon", description: "Yeni yorumlar ve olaylar Zap'larınıza aktarılır; CRM, tablo veya destek aracına bağlayın.", status: "Kullanılabilir", detail: "Tüm paketler", tone: "amber" },
];

/* Şube karşılaştırma ayrıntıları (MDS 3.6.7 §3–§6): konum, durum, etiket, AI yanıt oranı, günlük hacim,
   bekleyen/çözülmeyen yorum, platform puanı ve öne çıkan konular. Trend ayları: Nis–Eyl 2026. */
export const trendMonths: string[] = ["Nis", "May", "Haz", "Tem", "Ağu", "Eyl"];

export const branchProfiles: Record<string, {
  city: string;
  country: string;
  status: "Aktif" | "Pasif" | "Kurulum aşamasında";
  tags: string[];
  aiReplyRate: number;
  dailyReviews: number;
  pending: number;
  unresolved: number;
  lastReview: string;
  platformScores: Record<string, number | null>;
  praise: string[];
  complaints: string[];
  volumeTrend: number[];
  responseTrend: number[];
}> = {};

export const branchTags = ["Merkez Şube", "Premium Lokasyon", "Pilot Şube", "Franchise"] as const;

/* Entegrasyon yönetimi ayrıntıları (MDS 3.6.9 §6): bağlı hesap, yetki durumu, son senkronizasyon, geçmiş. */
export const integrationDetails: Record<string, { account: string; scopes: string[]; authorization: string; syncEvery: string; lastSync: string; phase: string; stats: { label: string; value: string }[] }> = {};

export const plannedIntegrations: { name: string; phase: string; category: string; description: string }[] = [
  { name: "Booking.com", phase: "Faz 1.5", category: "Yorum kaynağı", description: "Konaklama değerlendirmeleri." },
  { name: "Make", phase: "Faz 2", category: "Otomasyon", description: "Görsel iş akışı otomasyonu." },
  { name: "WhatsApp Business", phase: "Faz 2", category: "İletişim", description: "Müşteri iletişimi ve bildirimler." },
  { name: "CRM sistemleri", phase: "Faz 2", category: "Kurumsal", description: "HubSpot, Salesforce, Zoho gibi CRM'lere aktarım." },
];

/* Entegrasyon kayıtları (MDS 3.6.9 §4, §6): senkronizasyon geçmişi, hata kayıtları, webhook teslimleri. */
export type IntegrationLogLevel = "Bilgi" | "Uyarı" | "Hata";
export const integrationLogs: { id: string; time: string; day: "Bugün" | "Dün" | "28 Eyl"; source: string; event: string; detail: string; level: IntegrationLogLevel; duration: string; requestId: string; branch?: string; http?: number; records?: number }[] = [];

export const webhookEndpoints: { id: string; url: string; events: string[]; status: "Aktif" | "Duraklatıldı"; success: number; lastDelivery: string }[] = [];

/* ------------------------------------------------------------ Rapor oluşturma
   MDS 3.6.6: tarih seçenekleri, marka/şube raporu ve standart rapor içeriği. */
const MONTH_NAMES = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
const MONTH_SHORT = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
const dayLabel = (date: Date) => `${date.getDate()} ${MONTH_SHORT[date.getMonth()]} ${date.getFullYear()}`;
const rangeLabel = (from: Date, to: Date) => (from.getMonth() === to.getMonth() && from.getFullYear() === to.getFullYear()
  ? `${from.getDate()}–${to.getDate()} ${MONTH_SHORT[to.getMonth()]} ${to.getFullYear()}`
  : `${from.getDate()} ${MONTH_SHORT[from.getMonth()]} – ${dayLabel(to)}`);

/** Rapor dönemi seçenekleri bugünün tarihinden hesaplanır. */
export function buildReportDatePresets(now = new Date()): { value: string; label: string; period: string }[] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysAgo = (days: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - days);
  const lastMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  return [
    { value: "today", label: "Bugün", period: dayLabel(today) },
    { value: "yesterday", label: "Dün", period: dayLabel(daysAgo(1)) },
    { value: "7d", label: "Son 7 gün", period: rangeLabel(daysAgo(6), today) },
    { value: "30d", label: "Son 30 gün", period: rangeLabel(daysAgo(29), today) },
    { value: "this-month", label: "Bu ay", period: `${MONTH_NAMES[today.getMonth()]} ${today.getFullYear()}` },
    { value: "last-month", label: "Geçen ay", period: `${MONTH_NAMES[lastMonth.getMonth()]} ${lastMonth.getFullYear()}` },
    { value: "this-year", label: "Bu yıl", period: `Oca–${MONTH_SHORT[today.getMonth()]} ${today.getFullYear()}` },
    { value: "last-year", label: "Geçen yıl", period: String(today.getFullYear() - 1) },
    { value: "custom", label: "Özel tarih aralığı", period: "" },
  ];
}

export const reportDatePresets = buildReportDatePresets();

export const reportSections: { id: string; label: string; description: string; pages: number; minPlan?: "growth" | "pro" }[] = [
  { id: "summary", label: "Yönetici özeti", description: "Dönemin AI tarafından yazılmış kısa değerlendirmesi", pages: 1 },
  { id: "kpi", label: "Performans göstergeleri (KPI)", description: "Puan, yorum hacmi, yanıt oranı ve süresi", pages: 1 },
  { id: "rating", label: "Ortalama puan analizi", description: "Puan dağılımı ve dönemsel değişim", pages: 1 },
  { id: "volume", label: "Yorum hacmi", description: "Günlük/haftalık hacim ve yoğun dönemler", pages: 1 },
  { id: "platforms", label: "Platform bazlı dağılım", description: "Kaynak bazında puan, hacim ve yanıt", pages: 1 },
  { id: "sentiment", label: "Duygu analizi", description: "Olumlu, nötr, olumsuz pay ve konular", pages: 1 },
  { id: "topics", label: "Övülen ve şikâyet edilen konular", description: "En sık geçen konu ve anahtar kelimeler", pages: 1 },
  { id: "ai", label: "AI performansı", description: "Taslak, düzenleme oranı, kalite ve zaman tasarrufu", pages: 1 },
  { id: "risk", label: "Risk değerlendirmesi", description: "Risk seviyeleri, kategoriler ve çözülenler", pages: 1 },
  { id: "branches", label: "Şube karşılaştırması", description: "Şubelerin aynı ölçütlerle kıyası", pages: 2 },
  { id: "trends", label: "Trend grafikleri", description: "Puan ve hacim trendi, anomaliler", pages: 1, minPlan: "growth" },
  { id: "highlights", label: "Öne çıkan gelişmeler", description: "Dönemin dikkat çeken olayları", pages: 1 },
  { id: "evaluation", label: "AI genel değerlendirme ve öneriler", description: "Aksiyon önerileri ve öncelik sırası", pages: 1, minPlan: "growth" },
  { id: "yearly", label: "Yıllık değerlendirme ve ROI", description: "En iyi/zayıf dönemler ve zaman tasarrufu", pages: 2, minPlan: "pro" },
  { id: "competitors", label: "Rakip karşılaştırması", description: "Google'daki rakiplerle puan ve yorum hızı kıyası", pages: 1, minPlan: "pro" },
];

export const reportTemplates: { id: string; name: string; description: string; type: "brand" | "branch" | "custom"; range: string; sections: string[] }[] = [
  { id: "weekly-exec", name: "Haftalık yönetici özeti", description: "Pazartesi toplantısı için 3 sayfa", type: "brand", range: "7d", sections: ["summary", "kpi", "sentiment", "risk"] },
  { id: "monthly-brand", name: "Aylık marka raporu", description: "Tüm şubeler, tam içerik", type: "brand", range: "last-month", sections: ["summary", "kpi", "rating", "volume", "platforms", "sentiment", "topics", "ai", "risk", "trends", "evaluation"] },
  { id: "branch-performance", name: "Şube performansı", description: "Tek şube, karşılaştırmalı", type: "branch", range: "30d", sections: ["summary", "kpi", "rating", "sentiment", "risk", "branches"] },
  { id: "risk-review", name: "Risk değerlendirmesi", description: "Kalite ve hukuk ekipleri için", type: "custom", range: "30d", sections: ["summary", "risk", "topics", "ai", "highlights"] },
];


/* --------------------------------------------------------------- Yönetim
   Paket, limit, fiyat ve politika değerleri Qualytiq MDS v3.9 · 3.5.1–3.5.14 bölümlerinden alınmıştır.
   Fiyatlar ABD doları cinsindendir; Türk lirasıyla ödemede tahsilat işlem anındaki kurla yapılır (3.5.11 §10).
   Yıllık ödeme 12 ay yerine 10 aylık ücrettir (≈ %20 avantaj, 3.5.1 §5). */

export type PlanId = "trial" | "starter" | "growth" | "pro" | "enterprise";

export type Plan = {
  id: PlanId;
  name: string;
  /** Aylık USD; -1 teklif. */
  monthly: number;
  /** Yıllık toplam USD (10 aylık ücret); -1 teklif. */
  yearly: number;
  audience: string;
  description: string;
  aiReplies: string;
  businesses: string;
  /** İşletme başına şube (konum) sınırı. */
  branches: string;
  users: string;
  support: string;
  features: string[];
  current?: boolean;
  highlight?: boolean;
};

export const CURRENT_PLAN_ID: PlanId = "trial";
export const EXTRA_USER_PRICE = 4.9;

export const plans: Plan[] = [
  { id: "trial", name: "Free Trial", monthly: 0, yearly: 0, audience: "Platformu ilk kez deneyen tüm işletmeler", description: "14 gün ve toplam 10 AI yanıtı; hangisi önce dolarsa deneme biter.", aiReplies: "10 (toplam)", businesses: "1", branches: "1", users: "1", support: "Yardım merkezi ve AI destek", features: ["14 gün deneme", "Toplam 10 AI yanıtı", "Gerçek yorumlarda AI yanıt hattı", "Temel duygu analizi"], current: true },
  { id: "starter", name: "Starter", monthly: 19.9, yearly: 199, audience: "Kafe, kuaför, klinik gibi tek işletmeli küçük işletmeler", description: "Manuel yorum yönetiminden AI destekli yönetime ilk profesyonel adım.", aiReplies: "300 / ay", businesses: "1", branches: "1", users: "1", support: "48 saat ilk yanıt", features: ["Aylık 300 AI yanıtı", "1 işletme · 1 şube · 1 kullanıcı", "Günlük ve haftalık analiz", "Günlük & haftalık PDF rapor"] },
  { id: "growth", name: "Growth", monthly: 39.9, yearly: 399, audience: "Büyüyen, ekip çalışmasına geçen işletmeler", description: "Fiyat–performans dengesi en yüksek, en çok tercih edilmesi hedeflenen paket.", aiReplies: "750 / ay", businesses: "2", branches: "3", users: "3", support: "24 saat ilk yanıt · öncelikli", features: ["Aylık 750 AI yanıtı", "2 işletme · 3 şube · 3 kullanıcı", "Aylık analizler ve AI önerileri", "Günlük, haftalık & aylık PDF"] },
  { id: "pro", name: "Pro", monthly: 59.9, yearly: 599, audience: "Zincirler, çok lokasyonlu ve yüksek hacimli işletmeler", description: "En kapsamlı standart paket; yıllık stratejik analiz ve rakip karşılaştırması.", aiReplies: "2.000 / ay", businesses: "10", branches: "5", users: "10", support: "12 saat ilk yanıt · öncelikli destek", features: ["Aylık 2.000 AI yanıtı", "10 işletme · 5 şube · 10 kullanıcı", "Yıllık analiz ve ROI raporu", "AI trend, SEO ve rakip analizi"], highlight: true },
  { id: "enterprise", name: "Enterprise", monthly: -1, yearly: -1, audience: "Franchise, otel grupları, hastane grupları ve ulusal markalar", description: "Limitler, entegrasyonlar ve destek kuruma özel teklifle belirlenir.", aiReplies: "İşletmeye özel", businesses: "Sınırsız", branches: "Sınırsız", users: "Sınırsız", support: "SLA kapsamında · hesap yöneticisi", features: ["Sınırsız işletme, şube ve kullanıcı", "Çok katmanlı rol ve lokasyon yetkisi", "SLA, özel entegrasyon ve API", "Kurumsal rapor formatı"] },
];

export type PlanCell = boolean | string;
export const planComparison: { group: string; rows: { label: string; hint?: string; values: [PlanCell, PlanCell, PlanCell, PlanCell, PlanCell] }[] }[] = [
  { group: "Fiyat ve dönem", rows: [
    { label: "Aylık fiyat", values: ["Ücretsiz", "19,90 USD", "39,90 USD", "59,90 USD", "Teklif"] },
    { label: "Yıllık ödeme", hint: "12 ay yerine 10 aylık ücret", values: ["—", "199 USD", "399 USD", "599 USD", "Sözleşmeye göre"] },
    { label: "Süre", values: ["14 gün", "Aylık / yıllık", "Aylık / yıllık", "Aylık / yıllık", "Sözleşme süresi"] },
    { label: "Ek kullanıcı", values: [false, "4,90 USD / ay", "4,90 USD / ay", "4,90 USD / ay", "Sözleşmeye göre"] },
    { label: "Ek şube", values: [false, "9,90 USD / ay", "9,90 USD / ay", "9,90 USD / ay", "Sözleşmeye göre"] },
    { label: "Ek AI yanıt paketi", hint: "Tek seferlik; haklar kullanılana kadar geçerli", values: [false, "100: 14,90 · 500: 49,90 USD", "100: 14,90 · 500: 49,90 USD", "100: 14,90 · 500: 49,90 USD", "Sözleşmeye göre"] },
  ] },
  { group: "Kullanım limitleri", rows: [
    { label: "AI yanıt hakkı", values: ["10 (toplam)", "300 / ay", "750 / ay", "2.000 / ay", "İşletmeye özel"] },
    { label: "İşletme", hint: "Bağımsız Google İşletme Profili sayısı", values: ["1", "1", "2", "10", "Sınırsız"] },
    { label: "Şube", hint: "İşletme başına konum sayısı; ek şube satın alınabilir", values: ["1", "1", "3", "5", "Sınırsız"] },
    { label: "Kullanıcı", values: ["1", "1", "3", "10", "Sınırsız"] },
    { label: "Çok şubeli yönetim", values: [false, true, true, true, "Bölge, franchise, merkez–şube"] },
    { label: "Limit aşımı", values: ["Deneme biter", "Uyarı + ek paket veya yükseltme", "Uyarı + ek paket veya yükseltme", "Uyarı + ek paket veya yükseltme", "Sözleşmeye göre"] },
  ] },
  { group: "Analizler", rows: [
    { label: "Günlük analiz", hint: "Ortalama puan, yeni yorum, AI yanıt, yanıt süresi, kritik yorum", values: ["Önizleme", true, true, true, true] },
    { label: "Haftalık analiz", hint: "Şikâyet/övgü konuları, duygu, anahtar kelime", values: ["Önizleme", true, true, true, true] },
    { label: "Aylık analiz", hint: "Performans raporu, AI önerileri, personel ve kanal analizi", values: [false, false, true, true, true] },
    { label: "Yıllık analiz", hint: "Puan trendi, en iyi/zayıf dönemler, zaman tasarrufu (ROI)", values: [false, false, false, true, true] },
    { label: "Rakip analizi", hint: "Google Haritalar verisiyle puan, yorum sayısı ve yorum hızı karşılaştırması", values: [false, false, "5 rakip", "10 rakip", "Sınırsız"] },
  ] },
  { group: "Raporlar", rows: [
    { label: "PDF rapor", values: [false, "Günlük & haftalık", "Günlük, haftalık & aylık", "Tüm raporlar", "Özel + kurumsal format"] },
    { label: "Kurumsal şablon ve logo", values: [false, false, false, false, true] },
    { label: "Excel dışa aktarım", values: [false, false, false, false, "Planlanan"] },
    { label: "Otomatik raporlama", hint: "Haftalık, aylık ve yıllık raporlar e-postayla", values: [false, false, true, true, true] },
  ] },
  { group: "AI modülleri", rows: [
    { label: "AI yanıtları", values: [true, true, true, true, true] },
    { label: "AI özet, analiz ve içgörüler", values: [false, true, true, true, true] },
    { label: "AI risk tespiti ve öneriler", values: [false, true, true, true, true] },
    { label: "AI trend tespiti", values: [false, false, false, true, true] },
    { label: "AI anahtar kelime ve SEO önerileri", values: [false, false, false, true, true] },
    { label: "Kuruma özel AI yapılandırması", values: [false, false, false, false, true] },
    { label: "Yayın onayı", hint: "Her yanıtı onayla veya güven eşiğini geçenleri otomatik yayımla", values: ["Ayarlanabilir", "Ayarlanabilir", "Ayarlanabilir", "Ayarlanabilir", "Ayarlanabilir"] },
  ] },
  { group: "Ekip ve güvenlik", rows: [
    { label: "Ekip çalışması", values: [false, false, true, true, true] },
    { label: "Hazır roller", hint: "Owner, Admin, Manager, Viewer", values: [false, false, true, true, true] },
    { label: "Rol izinlerini düzenleme", hint: "Owner, Admin, Manager ve Viewer izinlerini açıp kapatır", values: [false, true, true, true, true] },
    { label: "İki adımlı doğrulama", values: [true, true, true, true, true] },
    { label: "Tek oturum açma (SSO)", values: [false, false, false, false, "Planlanan"] },
    { label: "Beyaz etiket (kendi markanızla)", values: [false, false, false, false, "Planlanan"] },
  ] },
  { group: "Entegrasyonlar", rows: [
    { label: "Google İşletme Profili", values: [true, true, true, true, true] },
    { label: "Trustpilot, Tripadvisor, Booking.com, Hotels.com", values: [true, true, true, true, true] },
    { label: "Play Store, App Store, Airbnb", hint: "Faz 1.5", values: ["Planlanan", "Planlanan", "Planlanan", "Planlanan", "Öncelikli erişim"] },
    { label: "Zapier", values: [false, "Planlanan", "Planlanan", "Planlanan", "Planlanan"] },
    { label: "API erişimi", values: [false, false, false, false, "Gelişmiş"] },
    { label: "Özel entegrasyon (CRM, ERP, WhatsApp Business, webhook)", values: [false, false, false, false, true] },
  ] },
  { group: "Destek", rows: [
    { label: "Hedeflenen ilk yanıt", values: ["—", "48 saat", "24 saat", "12 saat", "SLA kapsamında"] },
    { label: "E-posta, uygulama içi ve AI destek", values: [true, true, true, true, true] },
    { label: "Öncelikli destek", values: [false, false, true, true, true] },
    { label: "Hesap yöneticisi, onboarding ve eğitim", values: [false, false, false, false, true] },
    { label: "Hizmet seviyesi sözleşmesi (SLA)", values: [false, false, false, false, true] },
  ] },
];

export const usageMeters: { id: string; label: string; used: number; limit: number | null; unit: string; tone: FeatureToneName; note?: string; extra?: number }[] = [
  { id: "ai", label: "AI yanıt hakkı", used: 0, limit: 10, unit: "yanıt", tone: "violet", note: "Deneme süresince toplam 10 yanıt" },
  { id: "business", label: "İşletme", used: 1, limit: 1, unit: "işletme", tone: "teal" },
  { id: "users", label: "Kullanıcı", used: 1, limit: 1, unit: "kullanıcı", tone: "green" },
  { id: "branches", label: "Şube", used: 0, limit: null, unit: "şube", tone: "amber", note: "Şube sayısı işletme limitinden bağımsızdır" },
];

export const moduleUsage: { module: string; value: number; unit: string; share: number }[] = [];

export const monthlyUsage: { month: string; value: number; limit: number }[] = [];

export const invoices: { id: string; period: string; amount: number; status: "Ödendi" | "Bekliyor" | "Başarısız"; date: string; paidAt: string; plan: string; method?: string; lines: { label: string; amount: number }[] }[] = [];

export const payments: { id: string; date: string; amount: number; method: string; result: "Başarılı" | "Başarısız" | "Yeniden denendi"; note: string; invoice: string }[] = [];

export const paymentMethods: { id: string; brand: string; last4: string; expires: string; isDefault: boolean }[] = [];

export const subscriptionTimeline: { date: string; title: string; detail: string }[] = [];

/* Abonelik kuralları — kullanıcıya açıkça gösterilen politika metinleri (MDS 3.5.11, 3.5.12). */
export const billingPolicies: { title: string; detail: string }[] = [
  { title: "Yükseltme", detail: "Yeni haklar anında açılır; kalan süre orantılı (prorata) hesaplanıp yeni ücretten düşülür." },
  { title: "Düşürme", detail: "Mevcut plan dönem sonuna kadar kullanılır; yeni plan sonraki dönemde başlar." },
  { title: "İptal", detail: "Otomatik yenileme durur, haklar dönem sonuna kadar sürer. Erken fesih cezası yoktur." },
  { title: "Aylık iade", detail: "Dönem içinde iptalde kullanılmayan gün için iade yapılmaz." },
  { title: "Yıllık iade", detail: "İlk 14 günde anlamlı kullanım yoksa tam iade; kullanım varsa kalan dönem orantılı iade edilir." },
  { title: "Fiyat değişikliği", detail: "En az 30 gün önce e-posta ve panelden duyurulur; itiraz eden abone ücretsiz iptal edebilir." },
  { title: "Fiyat koruması", detail: "İlk 12 ayda gelen abonelere 12 ay koruma; kullanıcının kendi paket değişikliğiyle sona erer." },
  { title: "Kur farkı", detail: "Fiyatlar USD'dir; Türk lirasıyla ödemede işlem anındaki kur uygulanır ve fiyat değişikliği sayılmaz." },
  { title: "Veri sürekliliği", detail: "Paket değişikliğinde yorum geçmişi, AI ayarları, marka tonu, roller ve bildirim ayarları korunur." },
];

export const enterpriseSalesSteps: { title: string; detail: string }[] = [
  { title: "İlk iletişim", detail: "Sektör, şube sayısı, yorum hacmi, kullanıcılar ve entegrasyon ihtiyaçları konuşulur." },
  { title: "Demo", detail: "AI Pipeline, çok şubeli yönetim, yetkilendirme ve raporlama canlı gösterilir." },
  { title: "İhtiyaç analizi", detail: "Operasyon yükü, AI hacmi, güvenlik gereksinimleri ve özel geliştirmeler değerlendirilir." },
  { title: "Teklif", detail: "İşletme, şube, kullanıcı, AI hacmi, destek ve sözleşme süresine göre özel fiyat." },
  { title: "Kurulum", detail: "Organizasyon, şubeler, roller, AI ayarları ve marka tonu yapılandırılır." },
  { title: "İş ortaklığı", detail: "Düzenli değerlendirme toplantıları ve yeni özelliklere öncelikli erişim." },
];

export const formatUsd = (value: number) => `${value.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`;

export type AuditCategory = "activity" | "responses" | "users" | "integrations" | "security";

export type AuditEvent = { id: string; category: Exclude<AuditCategory, "activity">; time: string; actor: string; action: string; target: string; result: "Başarılı" | "Hatalı" | "Uyarı"; before?: string; after?: string; ip: string };
/** Denetim kaydı; canlı veriden (lib/live-data.ts) doldurulur. */
export const auditEvents: AuditEvent[] = [];
