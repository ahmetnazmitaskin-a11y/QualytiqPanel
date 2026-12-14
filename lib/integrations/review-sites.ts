import { readSecret } from "@/lib/admin/server/runtime";
import { PlatformError, clampRating, platformJson, type Adapter, type AdapterContext, type FetchedReview } from "./types";
import { plainText } from "./commerce";

/*
 * Herkese açık yorum siteleri (yalnız sunucu, yalnız okuma; yanıt platformda elle yayınlanır).
 * - Yelp: Places API v3 businesses/{id}/reviews (Premium en fazla 7 alıntı; limit gönderilmez). Anahtar YELP_API_KEY.
 * - Etsy: Open API v3 shops/{shop_id}/reviews (x-api-key "keystring:shared_secret"). Anahtar ETSY_API_KEY.
 * - REVIEWS.io: GET /reviews (herkese açık mağaza anahtarı `store`; mağaza ve ürün yorumları ayrı istenir).
 * - Feefo: Reviews API v20 /reviews/all (merchant_identifier; okuma kimlik istemez). İşletme yanıtı `thread` içinde gelir.
 */

const MAX_PAGES = 5;
const branchOf = (context: AdapterContext) => String(context.config.branch ?? "Merkez");
async function secret(name: string) {
  const value = await readSecret(name);
  if (!value) throw new PlatformError("config", 503, `Platform bağlantısı yapılandırılmadı (${name} tanımlı değil).`);
  return value;
}
/** "2026-12-05 10:00:00" gibi saat dilimsiz tarihleri ISO'ya çevirir; sayı (ms/sn) da kabul edilir. */
function isoOf(value: unknown) {
  if (typeof value === "number") return new Date(value < 1e12 ? value * 1000 : value).toISOString();
  const text = String(value ?? "").trim();
  if (!text) return new Date().toISOString();
  const date = new Date(/^\d{4}-\d{2}-\d{2} \d/.test(text) ? `${text.replace(" ", "T")}Z` : text);
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
}
async function explained<T>(work: () => Promise<T>, provider: string, notFound: string, denied: string) {
  try {
    return await work();
  } catch (error) {
    if (error instanceof PlatformError && (error.status === 404 || error.status === 400)) throw new PlatformError(provider, 404, notFound);
    if (error instanceof PlatformError && (error.status === 401 || error.status === 403)) throw new PlatformError(provider, error.status, denied);
    throw error;
  }
}

/* --------------------------------------------------------------------- Yelp */

const YELP = "https://api.yelp.com/v3";
async function yelpGet<T>(path: string) {
  return platformJson<T>("Yelp", `${YELP}${path}`, { headers: { authorization: `Bearer ${await secret("YELP_API_KEY")}` } });
}

export const yelp: Adapter = {
  provider: "yelp", platform: "Yelp", auth: "form", secrets: ["YELP_API_KEY"],
  fields: [{ key: "business", label: "Yelp işletme adresi", hint: "İşletmenin Yelp sayfa adresi (yelp.com/biz/… ) veya bu adresteki kimlik.", pattern: /^[\w%-]{3,120}$/, extract: /yelp\.[a-z.]+\/biz\/([\w%-]+)/i }],
  async verify(context) {
    const business = await explained(() => yelpGet<{ name?: string; location?: { city?: string } }>(`/businesses/${encodeURIComponent(String(context.config.business))}`), "Yelp", "Yelp'te bu adresle işletme bulunamadı. Sayfa adresini kontrol edin", "Yelp isteği reddetti. Sunucudaki Yelp anahtarının yorum erişimi olan planda (Enhanced/Premium) olduğunu kontrol edin");
    return [business.name, business.location?.city].filter(Boolean).join(" · ") || String(context.config.business);
  },
  async fetch(context) {
    const data = await yelpGet<{ reviews?: { id: string; url?: string; text?: string; rating?: number; time_created?: string; user?: { name?: string } }[] }>(`/businesses/${encodeURIComponent(String(context.config.business))}/reviews?sort_by=yelp_sort`);
    return (data.reviews ?? []).map((review): FetchedReview => ({
      externalId: review.id, author: review.user?.name || "Yelp kullanıcısı", rating: clampRating(review.rating ?? 5),
      // Yelp yalnız alıntı (en fazla ~160 karakter) verir; tam metin bağlantıdadır.
      text: (review.text ?? "").trim(), reviewAt: isoOf(review.time_created), branch: branchOf(context), url: review.url, reply: null,
    }));
  },
};

/* --------------------------------------------------------------------- Etsy */

const ETSY = "https://openapi.etsy.com/v3/application";
async function etsyGet<T>(path: string) {
  return platformJson<T>("Etsy", `${ETSY}${path}`, { headers: { "x-api-key": await secret("ETSY_API_KEY") } });
}

export const etsy: Adapter = {
  provider: "etsy", platform: "Etsy", auth: "form", secrets: ["ETSY_API_KEY"],
  fields: [{ key: "shop", label: "Etsy mağaza adı", hint: "Mağaza adresindeki ad (etsy.com/shop/MagazaAdi) veya adresin tamamı.", pattern: /^[A-Za-z0-9]{3,40}$/, extract: /etsy\.com\/(?:[a-z-]+\/)?shop\/([A-Za-z0-9]+)/i }],
  async verify(context) {
    const name = String(context.config.shop);
    const data = await explained(() => etsyGet<{ results?: { shop_id: number; shop_name: string }[] }>(`/shops?shop_name=${encodeURIComponent(name)}&limit=5`), "Etsy", "Etsy'de bu adla mağaza bulunamadı. Mağaza adını kontrol edin", "Etsy isteği reddetti. Sunucudaki Etsy uygulama anahtarını kontrol edin");
    const shop = data.results?.find((item) => item.shop_name.toLowerCase() === name.toLowerCase()) ?? data.results?.[0];
    if (!shop) throw new PlatformError("Etsy", 404, "Etsy'de bu adla mağaza bulunamadı. Mağaza adını kontrol edin");
    context.config.shopId = shop.shop_id;
    return shop.shop_name;
  },
  async fetch(context, since) {
    const out: FetchedReview[] = [];
    const minCreated = since ? `&min_created=${Math.floor(new Date(since).getTime() / 1000)}` : "";
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const data = await etsyGet<{ results?: { listing_id?: number; transaction_id?: number; buyer_user_id?: number; rating?: number; review?: string; language?: string; created_timestamp?: number }[] }>(
        `/shops/${context.config.shopId}/reviews?limit=100&offset=${page * 100}${minCreated}`);
      const reviews = data.results ?? [];
      for (const review of reviews) {
        out.push({
          externalId: String(review.transaction_id ?? `${review.listing_id}:${review.buyer_user_id}:${review.created_timestamp}`), author: "Etsy alıcısı", rating: clampRating(review.rating ?? 5),
          language: review.language, text: plainText(review.review ?? ""), reviewAt: isoOf(review.created_timestamp), branch: branchOf(context),
          url: review.listing_id ? `https://www.etsy.com/listing/${review.listing_id}` : undefined, reply: null,
        });
      }
      if (reviews.length < 100) break;
    }
    return out;
  },
};

/* --------------------------------------------------------------- REVIEWS.io */

const REVIEWSIO = "https://api.reviews.io";
type ReviewsIoReview = { id: number | string; rating?: number; title?: string; comments?: string; author?: { name?: string }; date_created?: string; sku?: string; replies?: { comments?: string }[] };

export const reviewsio: Adapter = {
  provider: "reviewsio", platform: "REVIEWS.io", auth: "form", secrets: [],
  fields: [{ key: "store", label: "Mağaza kimliği (Store ID)", hint: "REVIEWS.io › Entegrasyonlar › API sayfasındaki herkese açık Store ID.", pattern: /^[\w.-]{2,80}$/ }],
  async verify(context) {
    const data = await explained(() => platformJson<{ store_name?: string }>("REVIEWS.io", `${REVIEWSIO}/reviews?store=${encodeURIComponent(String(context.config.store))}&type=store_review&per_page=1`), "REVIEWS.io", "REVIEWS.io'da bu Store ID bulunamadı. Kimliği kontrol edin", "REVIEWS.io bu Store ID'yi tanımadı. REVIEWS.io › Entegrasyonlar › API sayfasındaki kimliği kontrol edin");
    // Bazı mağazalarda store_name bir sayfa yolu olarak gelir; son parça gösterilir.
    return data.store_name?.split("/").filter(Boolean).pop() || String(context.config.store);
  },
  async fetch(context, since) {
    const out: FetchedReview[] = [];
    const from = since ? `&dateFrom=${since.slice(0, 10)}` : "";
    for (const type of ["store_review", "product_review"] as const) {
      for (let page = 1; page <= MAX_PAGES; page += 1) {
        const data = await platformJson<{ reviews?: ReviewsIoReview[] }>("REVIEWS.io", `${REVIEWSIO}/reviews?store=${encodeURIComponent(String(context.config.store))}&type=${type}&per_page=100&page=${page}&sort=date_desc${from}`);
        const reviews = data.reviews ?? [];
        for (const review of reviews) {
          out.push({
            externalId: `${type === "store_review" ? "s" : "p"}:${review.id}`, author: review.author?.name || "Mağaza müşterisi", rating: clampRating(review.rating ?? 5),
            text: [type === "product_review" && review.sku ? `[${review.sku}]` : "", review.title ?? "", plainText(review.comments ?? "")].filter(Boolean).join(" "),
            reviewAt: isoOf(review.date_created), branch: branchOf(context), reply: review.replies?.find((reply) => reply.comments)?.comments ?? null,
          });
        }
        if (reviews.length < 100) break;
      }
    }
    return out;
  },
};

/* -------------------------------------------------------------------- Feefo */

const FEEFO = "https://api.feefo.com/api/20/reviews/all";
type FeefoThread = { type?: string; comment?: string }[];
type FeefoPart = { id?: string; title?: string; review?: string; rating?: { rating?: number }; created_at?: string | number; thread?: FeefoThread };
type FeefoReview = { url?: string; customer?: { display_name?: string }; service?: FeefoPart; products?: (FeefoPart & { product?: { title?: string } })[] };
const merchantReply = (thread?: FeefoThread) => thread?.filter((item) => item.type === "merchant_comment" && item.comment).at(-1)?.comment ?? null;
async function feefoGet<T>(context: AdapterContext, query: string) {
  return explained(() => platformJson<T>("Feefo", `${FEEFO}?merchant_identifier=${encodeURIComponent(String(context.config.merchantId))}&${query}`), "Feefo",
    "Feefo bu işletme kimliğini tanımadı veya hesap kapalı. Feefo yorum sayfanızın adresindeki kimliği kontrol edin", "Feefo isteği reddetti. İşletme kimliğini kontrol edin");
}

export const feefo: Adapter = {
  provider: "feefo", platform: "Feefo", auth: "form", secrets: [],
  fields: [{ key: "merchantId", label: "Feefo işletme kimliği", hint: "Feefo yorum sayfanızın adresindeki kimlik (feefo.com/…/reviews/isletme-kimligi) veya adresin tamamı.", pattern: /^[A-Za-z0-9-]{2,80}$/, extract: /feefo\.com\/[a-z_-]+\/reviews\/([A-Za-z0-9-]+)/i }],
  async verify(context) {
    const data = await feefoGet<{ summary?: { merchant?: { name?: string } } }>(context, "page_size=1");
    return data.summary?.merchant?.name || String(context.config.merchantId);
  },
  async fetch(context) {
    const out: FetchedReview[] = [];
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const data = await feefoGet<{ reviews?: FeefoReview[]; summary?: { meta?: { pages?: number } } }>(context, `page_size=100&page=${page}&full_thread=include`);
      for (const review of data.reviews ?? []) {
        const author = review.customer?.display_name || "Feefo müşterisi";
        const service = review.service;
        if (service?.id) {
          out.push({
            externalId: `s:${service.id}`, author, rating: clampRating(service.rating?.rating ?? 5), text: [service.title, service.review].filter(Boolean).join("\n\n"),
            reviewAt: isoOf(service.created_at), branch: branchOf(context), url: review.url, reply: merchantReply(service.thread),
          });
        }
        for (const product of review.products ?? []) {
          if (!product.id || !product.review) continue;
          out.push({
            externalId: `p:${product.id}`, author, rating: clampRating(product.rating?.rating ?? 5), text: [product.product?.title ? `[${product.product.title}]` : "", product.review].filter(Boolean).join(" "),
            reviewAt: isoOf(product.created_at), branch: branchOf(context), url: review.url, reply: merchantReply(product.thread),
          });
        }
      }
      if (page >= (data.summary?.meta?.pages ?? 1)) break;
    }
    return out;
  },
};
