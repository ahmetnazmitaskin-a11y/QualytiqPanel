/*
 * Yönetim panelinde ham anahtar yerine gösterilen Türkçe adlar (sunucu ve istemci ortak; gizli değer yok).
 * Yeni bir AI özelliği (ai_requests.feature) ya da platform (integration_connections.provider) eklenince buraya da eklenir;
 * eklenmezse anahtar baş harfi büyük olarak gösterilir.
 */

export const AI_FEATURE_LABELS: Record<string, string> = {
  assistant: "Qualytiq AI sohbeti",
  support: "Destek botu (Qubi)",
  reply: "AI yanıt üretimi",
  analysis: "Yorum analizi",
  quality: "Yanıt kalite denetimi",
  humanize: "Yanıt doğallaştırma",
  insights: "AI içgörüler",
  report: "Rapor özeti",
  lab: "Test laboratuvarı",
  demo: "Canlı deneme (site)",
};

export const PROVIDER_LABELS: Record<string, string> = {
  google: "Google İşletme Profili",
  trendyol: "Trendyol",
  trustpilot: "Trustpilot",
  tripadvisor: "Tripadvisor",
  booking: "Booking.com",
  hotels: "Hotels.com",
  appstore: "App Store",
  googleplay: "Google Play",
  huawei: "Huawei AppGallery",
  woocommerce: "WooCommerce",
  judgeme: "Judge.me",
  yotpo: "Yotpo",
  holidaycheck: "HolidayCheck",
  yelp: "Yelp",
  etsy: "Etsy",
  reviewsio: "REVIEWS.io",
  feefo: "Feefo",
  expedia: "Expedia",
  agoda: "Agoda",
  tripcom: "Trip.com",
  airbnb: "Airbnb",
  etstur: "Etstur",
  amazon: "Amazon Seller",
  hepsiburada: "Hepsiburada",
  slack: "Slack",
  zapier: "Zapier",
};

const titleCase = (value: string) => (value ? value.charAt(0).toLocaleUpperCase("tr-TR") + value.slice(1) : value);

export const aiFeatureLabel = (feature: string) => AI_FEATURE_LABELS[feature] ?? titleCase(feature);
export const providerLabel = (provider: string) => PROVIDER_LABELS[provider] ?? titleCase(provider);
