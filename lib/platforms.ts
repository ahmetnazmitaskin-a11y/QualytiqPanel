import type { FeatureToneName } from "@/lib/demo/tones";

/*
 * Yorum platformları — tek kaynak (istemci ve sunucu). `name` yorum kaydındaki platform adıdır (reviews.platform),
 * `provider` bağlantı anahtarıdır (integration_connections.provider). Gerçek aktarım ve yayın lib/integrations/* içindedir.
 */

export type ReviewPlatform = {
  name: string;
  provider: string;
  source: string;
  tone: FeatureToneName;
  /** Platform yanıt API'si sunuyor mu; sunmuyorsa yanıt kopyalanıp platformda elle yayınlanır. */
  replies: "api" | "moderated" | "manual";
};

export const REVIEW_PLATFORMS: readonly ReviewPlatform[] = [
  { name: "Google", provider: "google", source: "Google İşletme Profili", tone: "violet", replies: "api" },
  { name: "Trustpilot", provider: "trustpilot", source: "Trustpilot", tone: "teal", replies: "api" },
  { name: "Tripadvisor", provider: "tripadvisor", source: "Tripadvisor", tone: "green", replies: "manual" },
  { name: "Booking.com", provider: "booking", source: "Booking.com", tone: "slate", replies: "moderated" },
  { name: "Hotels.com", provider: "hotels", source: "Hotels.com (Expedia Group)", tone: "rose", replies: "moderated" },
  { name: "App Store", provider: "appstore", source: "App Store (iOS)", tone: "slate", replies: "moderated" },
  { name: "Google Play", provider: "googleplay", source: "Google Play (Android)", tone: "green", replies: "api" },
  { name: "Huawei AppGallery", provider: "huawei", source: "Huawei AppGallery", tone: "rose", replies: "api" },
  { name: "WooCommerce", provider: "woocommerce", source: "WooCommerce", tone: "violet", replies: "api" },
  { name: "Judge.me", provider: "judgeme", source: "Judge.me (Shopify)", tone: "teal", replies: "api" },
  { name: "Yotpo", provider: "yotpo", source: "Yotpo", tone: "coral", replies: "manual" },
  { name: "Yelp", provider: "yelp", source: "Yelp", tone: "rose", replies: "manual" },
  { name: "Etsy", provider: "etsy", source: "Etsy", tone: "coral", replies: "manual" },
  { name: "REVIEWS.io", provider: "reviewsio", source: "REVIEWS.io", tone: "slate", replies: "manual" },
  { name: "Feefo", provider: "feefo", source: "Feefo", tone: "amber", replies: "manual" },
  { name: "HolidayCheck", provider: "holidaycheck", source: "HolidayCheck", tone: "amber", replies: "api" },
];

export const PLATFORM_NAMES = REVIEW_PLATFORMS.map((platform) => platform.name);

export const platformByName = (name: string) => REVIEW_PLATFORMS.find((platform) => platform.name === name);
export const providerOf = (name: string) => platformByName(name)?.provider ?? name.toLocaleLowerCase("en-US");
export const platformOfProvider = (provider: string) => REVIEW_PLATFORMS.find((platform) => platform.provider === provider);
export const sourceLabel = (name: string) => platformByName(name)?.source ?? name;
