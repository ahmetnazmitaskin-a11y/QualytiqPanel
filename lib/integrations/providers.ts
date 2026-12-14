import { readSecret } from "@/lib/admin/server/runtime";
import { appstore, googleplay, huawei } from "./app-stores";
import { judgeme, woocommerce, yotpo } from "./commerce";
import { slack, zapier } from "./outbound";
import { etsy, feefo, reviewsio, yelp } from "./review-sites";
import { PlatformError, clampRating, platformJson, type Adapter, type AdapterContext, type ConnectionConfig, type FetchedReview } from "./types";

/*
 * Platform bağdaştırıcıları (yalnız sunucu). Uç noktalar resmî belgelerdendir:
 * - Google İşletme Profili: OAuth 2.0 (business.manage), Account Management v1, Business Information v1, My Business v4 reviews + reply.
 * - Trustpilot: işletme kullanıcısı OAuth (authenticate.trustpilot.com), private reviews ve reply uçları.
 * - Tripadvisor: Terra API (yalnız okuma; Discover planı konum başına son 3 yorum, yanıt elle yayınlanır).
 * - Booking.com: Connectivity Guest Review API (makine hesabı JWT; yanıt Booking moderasyonundan geçer).
 * - Hotels.com: Expedia Group Lodging Supply GraphQL (reviews sorgusu, setReviewResponse; yanıt Expedia onayından geçer).
 * Okuma en fazla MAX_PAGES sayfa sürer; `since` verilirse o tarihten eski yorumda durulur.
 */

const MAX_PAGES = 5;
const str = (value: unknown) => (typeof value === "string" ? value : "");
const form = (values: Record<string, string>) => new URLSearchParams(values).toString();
const basic = (id: string, secret: string) => `Basic ${btoa(`${id}:${secret}`)}`;
const older = (iso: string, since: string | null) => Boolean(since) && new Date(iso).getTime() < new Date(since as string).getTime();

async function secret(name: string) {
  const value = await readSecret(name);
  if (!value) throw new PlatformError("config", 503, `Platform bağlantısı yapılandırılmadı (${name} tanımlı değil).`);
  return value;
}

/** OAuth erişim belirtecini süresi dolmadan yeniler ve yeni değeri kaydeder. */
async function freshToken(context: AdapterContext, refresh: (refreshToken: string) => Promise<{ access_token: string; refresh_token?: string; expires_in?: number }>) {
  const config = context.config as ConnectionConfig & { accessToken?: string; refreshToken?: string; expiresAt?: number };
  if (config.accessToken && (config.expiresAt ?? 0) > Date.now() + 60_000) return config.accessToken;
  if (!config.refreshToken) throw new PlatformError("oauth", 401, "Platform yetkisi sona erdi; bağlantıyı yeniden yetkilendirin.");
  const token = await refresh(config.refreshToken);
  const next = { ...config, accessToken: token.access_token, refreshToken: token.refresh_token ?? config.refreshToken, expiresAt: Date.now() + (token.expires_in ?? 3600) * 1000 };
  await context.save(next);
  context.config = next;
  return token.access_token;
}

/* ---------------------------------------------------------------- Google */

const GOOGLE_STARS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };
type GoogleLocation = { name: string; title: string; branch: string; enabled: boolean };

const googleRefresh = async (refreshToken: string) => platformJson<{ access_token: string; expires_in: number }>("Google", "https://oauth2.googleapis.com/token", {
  method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
  body: form({ grant_type: "refresh_token", refresh_token: refreshToken, client_id: await secret("GOOGLE_OAUTH_CLIENT_ID"), client_secret: await secret("GOOGLE_OAUTH_CLIENT_SECRET") }),
});

export const google: Adapter = {
  provider: "google", platform: "Google", auth: "oauth", secrets: ["GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET"],
  oauth: {
    clientId: "GOOGLE_OAUTH_CLIENT_ID", clientSecret: "GOOGLE_OAUTH_CLIENT_SECRET",
    authorizeUrl: ({ clientId, redirectUri, state }) => `https://accounts.google.com/o/oauth2/v2/auth?${form({
      client_id: clientId, redirect_uri: redirectUri, response_type: "code", scope: "https://www.googleapis.com/auth/business.manage", access_type: "offline", prompt: "consent", include_granted_scopes: "true", state,
    })}`,
    async exchange({ code, clientId, clientSecret, redirectUri, extra }) {
      const token = await platformJson<{ access_token: string; refresh_token?: string; expires_in: number }>("Google", "https://oauth2.googleapis.com/token", {
        method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
        body: form({ grant_type: "authorization_code", code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri }),
      });
      const auth = { authorization: `Bearer ${token.access_token}` };
      const accounts = (await platformJson<{ accounts?: { name: string; accountName?: string }[] }>("Google", "https://mybusinessaccountmanagement.googleapis.com/v1/accounts", { headers: auth })).accounts ?? [];
      const locations: GoogleLocation[] = [];
      for (const account of accounts.slice(0, 5)) {
        const list = await platformJson<{ locations?: { name: string; title?: string; storefrontAddress?: { locality?: string } }[] }>("Google",
          `https://mybusinessbusinessinformation.googleapis.com/v1/${account.name}/locations?readMask=name,title,storefrontAddress&pageSize=100`, { headers: auth });
        for (const location of list.locations ?? []) {
          const title = location.title || location.storefrontAddress?.locality || location.name;
          locations.push({ name: `${account.name}/${location.name}`, title, branch: extra.branch || title, enabled: true });
        }
      }
      if (!locations.length) throw new PlatformError("Google", 404, "Bu Google hesabında yönetilen işletme konumu bulunamadı. İşletme Profili'nin sahibi veya yöneticisi olan hesapla giriş yapın.");
      // Tek konum varsa varsayılan şube adı panelde seçilen şubedir; birden çoksa konum adları şube olur (Yönet'ten değiştirilebilir).
      if (locations.length === 1 && extra.branch) locations[0].branch = extra.branch;
      return {
        config: { accessToken: token.access_token, refreshToken: token.refresh_token, expiresAt: Date.now() + token.expires_in * 1000, locations },
        account: locations.length === 1 ? locations[0].title : `${locations.length} konum`,
      };
    },
  },
  async fetch(context, since) {
    const token = await freshToken(context, googleRefresh);
    const out: FetchedReview[] = [];
    for (const location of ((context.config.locations ?? []) as GoogleLocation[]).filter((item) => item.enabled !== false)) {
      let pageToken = "";
      for (let page = 0; page < MAX_PAGES; page += 1) {
        const data = await platformJson<{ reviews?: { name: string; reviewer?: { displayName?: string }; starRating?: string; comment?: string; createTime: string; updateTime?: string; reviewReply?: { comment?: string } }[]; nextPageToken?: string }>("Google",
          `https://mybusiness.googleapis.com/v4/${location.name}/reviews?pageSize=50&orderBy=updateTime%20desc${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`, { headers: { authorization: `Bearer ${token}` } });
        const reviews = data.reviews ?? [];
        for (const review of reviews) {
          out.push({
            externalId: review.name, author: review.reviewer?.displayName || "Google kullanıcısı", rating: GOOGLE_STARS[review.starRating ?? ""] ?? 5,
            // Google çeviri ekini (Translated by Google) kaldırır; özgün metin korunur.
            text: str(review.comment).split(/\n\n\(Translated by Google\)|\n\n\(Google tarafından çevrildi\)/)[0].replace(/^\(Original\)\n/, ""),
            reviewAt: review.createTime, branch: location.branch, reply: review.reviewReply?.comment ?? null,
          });
        }
        const last = reviews.at(-1);
        if (!data.nextPageToken || !last || older(last.updateTime ?? last.createTime, since)) break;
        pageToken = data.nextPageToken;
      }
    }
    return out;
  },
  async reply(context, review, text) {
    const token = await freshToken(context, googleRefresh);
    await platformJson("Google", `https://mybusiness.googleapis.com/v4/${review.externalId}/reply`, { method: "PUT", headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ comment: text }) });
    return { state: "sent" };
  },
};

/* ------------------------------------------------------------- Trustpilot */

const TRUSTPILOT_TOKEN = "https://api.trustpilot.com/v1/oauth/oauth-business-users-for-applications";
const trustpilotRefresh = async (refreshToken: string) => platformJson<{ access_token: string; refresh_token?: string; expires_in: number }>("Trustpilot", `${TRUSTPILOT_TOKEN}/refresh`, {
  method: "POST", headers: { authorization: basic(await secret("TRUSTPILOT_API_KEY"), await secret("TRUSTPILOT_API_SECRET")), "content-type": "application/x-www-form-urlencoded" },
  body: form({ grant_type: "refresh_token", refresh_token: refreshToken }),
});

export const trustpilot: Adapter = {
  provider: "trustpilot", platform: "Trustpilot", auth: "oauth", secrets: ["TRUSTPILOT_API_KEY", "TRUSTPILOT_API_SECRET"],
  fields: [{ key: "domain", label: "Trustpilot'taki alan adınız", hint: "Ör. ornek.com — Trustpilot işletme sayfanızın adresi", pattern: /^[a-z0-9.-]+\.[a-z]{2,}$/i }],
  oauth: {
    clientId: "TRUSTPILOT_API_KEY", clientSecret: "TRUSTPILOT_API_SECRET",
    authorizeUrl: ({ clientId, redirectUri, state }) => `https://authenticate.trustpilot.com?${form({ client_id: clientId, redirect_uri: redirectUri, response_type: "code", state })}`,
    async exchange({ code, clientId, clientSecret, redirectUri, extra }) {
      const token = await platformJson<{ access_token: string; refresh_token: string; expires_in: number | string; business_user_id?: string; user_id?: string }>("Trustpilot", `${TRUSTPILOT_TOKEN}/accesstoken`, {
        method: "POST", headers: { authorization: basic(clientId, clientSecret), "content-type": "application/x-www-form-urlencoded" },
        body: form({ grant_type: "authorization_code", code, redirect_uri: redirectUri }),
      });
      const unit = await platformJson<{ id: string; displayName?: string; name?: { identifying?: string } }>("Trustpilot", `https://api.trustpilot.com/v1/business-units/find?name=${encodeURIComponent(extra.domain ?? "")}`, { headers: { apikey: clientId } });
      return {
        config: { accessToken: token.access_token, refreshToken: token.refresh_token, expiresAt: Date.now() + Number(token.expires_in || 3600) * 1000, businessUnitId: unit.id, businessUserId: token.business_user_id ?? token.user_id ?? null, branch: extra.branch || "Merkez" },
        account: unit.displayName ?? extra.domain ?? "Trustpilot",
      };
    },
  },
  async fetch(context, since) {
    const token = await freshToken(context, trustpilotRefresh);
    const out: FetchedReview[] = [];
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const data = await platformJson<{ reviews?: { id: string; stars: number; title?: string; text?: string; language?: string; createdAt: string; consumer?: { displayName?: string }; companyReply?: { text?: string } | null }[] }>("Trustpilot",
        `https://api.trustpilot.com/v1/private/business-units/${context.config.businessUnitId}/reviews?perPage=100&page=${page}&orderBy=createdat.desc${since ? `&startDateTime=${encodeURIComponent(since)}` : ""}`,
        { headers: { authorization: `Bearer ${token}`, apikey: await secret("TRUSTPILOT_API_KEY") } });
      const reviews = data.reviews ?? [];
      for (const review of reviews) {
        out.push({
          externalId: review.id, author: review.consumer?.displayName || "Trustpilot kullanıcısı", rating: clampRating(review.stars), language: review.language,
          text: [review.title, review.text].filter(Boolean).join("\n\n"), reviewAt: review.createdAt, branch: String(context.config.branch ?? "Merkez"),
          url: `https://www.trustpilot.com/reviews/${review.id}`, reply: review.companyReply?.text ?? null,
        });
      }
      if (reviews.length < 100) break;
    }
    return out;
  },
  async reply(context, review, text) {
    const token = await freshToken(context, trustpilotRefresh);
    await platformJson("Trustpilot", `https://api.trustpilot.com/v1/private/reviews/${encodeURIComponent(review.externalId)}/reply`, {
      method: "POST", headers: { authorization: `Bearer ${token}` },
      body: JSON.stringify({ message: text, ...(context.config.businessUserId ? { authorBusinessUserId: context.config.businessUserId } : {}) }),
    });
    return { state: "sent" };
  },
};

/* ------------------------------------------------------------ Tripadvisor */

// Terra API (Content API'nin yerini aldı, 2026-08-31): anahtar X-API-Key başlığında gider, alan adı kısıtı yoktur.
const TRIPADVISOR = "https://terra.tripadvisor.com/api";
type Localized = { language?: string; value?: string; primary?: boolean }[] | undefined;
const primaryText = (items: Localized) => (items?.find((item) => item.primary) ?? items?.[0])?.value ?? "";
async function tripadvisorGet<T>(path: string) {
  const key = await secret("TRIPADVISOR_API_KEY");
  return platformJson<T>("Tripadvisor", `${TRIPADVISOR}${path}`, { headers: { "X-API-Key": key, accept: "application/json" } });
}

export const tripadvisor: Adapter = {
  provider: "tripadvisor", platform: "Tripadvisor", auth: "form", secrets: ["TRIPADVISOR_API_KEY"],
  fields: [{ key: "locationId", label: "Tripadvisor konum kimliği", hint: "İşletme sayfası adresindeki d ile başlayan sayı (…-d1234567-…) veya adresin tamamı", pattern: /\d{4,12}/ }],
  async verify(context) {
    const detail = await tripadvisorGet<{ names?: Localized; addresses?: { city?: string }[] }>(`/locations/${context.config.locationId}`);
    const name = primaryText(detail.names);
    const city = detail.addresses?.[0]?.city;
    return name ? `${name}${city ? ` · ${city}` : ""}` : `Konum ${context.config.locationId}`;
  },
  async fetch(context) {
    // Discover planı konum başına en yeni 3 yorumu verir; yorumlar özgün dillerinde (primary) istenir.
    const data = await tripadvisorGet<{ data?: { id: number | string; publish_ts: string; rating: number; text?: Localized; title?: Localized; url?: string; user?: { username?: string }; owner_response?: { text?: Localized } }[] }>(
      `/locations/${context.config.locationId}/reviews?language=primary&sort_by=MOST_RECENT&size=20`,
    );
    return (data.data ?? []).map((review): FetchedReview => {
      const body = review.text?.find((item) => item.primary) ?? review.text?.[0];
      return {
        externalId: String(review.id), author: review.user?.username || "Tripadvisor kullanıcısı", rating: clampRating(review.rating), language: body?.language,
        text: [primaryText(review.title), body?.value ?? ""].filter(Boolean).join("\n\n"), reviewAt: review.publish_ts, branch: String(context.config.branch ?? "Merkez"),
        url: review.url, reply: review.owner_response ? primaryText(review.owner_response.text) || null : null,
      };
    });
  },
};

/* ------------------------------------------------------------- Booking.com */

let bookingToken: { jwt: string; until: number } | null = null;
async function bookingJwt() {
  if (bookingToken && bookingToken.until > Date.now()) return bookingToken.jwt;
  const data = await platformJson<{ jwt: string }>("Booking.com", "https://connectivity-authentication.booking.com/token-based-authentication/exchange", {
    method: "POST", body: JSON.stringify({ client_id: await secret("BOOKING_CLIENT_ID"), client_secret: await secret("BOOKING_CLIENT_SECRET") }),
  });
  bookingToken = { jwt: data.jwt, until: Date.now() + 50 * 60_000 };
  return data.jwt;
}

type BookingReview = { review_id: string; created_timestamp: string; content?: { language_code?: string; headline?: string; positive?: string; negative?: string } | null; scoring?: { review_score?: number } | null; reviewer?: { name?: string } | null; reply?: { text?: string } | null };

export const booking: Adapter = {
  provider: "booking", platform: "Booking.com", auth: "form", secrets: ["BOOKING_CLIENT_ID", "BOOKING_CLIENT_SECRET"],
  fields: [{ key: "propertyId", label: "Booking.com tesis kimliği (Hotel ID)", hint: "Extranet'te tesis adının yanındaki sayı. Extranet › Hesap › Bağlantı sağlayıcı'dan Qualytiq'i yetkilendirin.", pattern: /^\d{4,12}$/ }],
  async verify(context) {
    await platformJson("Booking.com", `https://supply-xml.booking.com/review-api/properties/${context.config.propertyId}/reviews?limit=1`, { headers: { authorization: `Bearer ${await bookingJwt()}` } });
    return `Tesis ${context.config.propertyId}`;
  },
  async fetch(context, since) {
    const from = (since ? new Date(since) : new Date(Date.now() - 365 * 86_400_000)).toISOString().slice(0, 10);
    let url: string | null = `https://supply-xml.booking.com/review-api/properties/${context.config.propertyId}/reviews?from_date=${from}&limit=50`;
    const out: FetchedReview[] = [];
    for (let page = 0; url && page < MAX_PAGES * 2; page += 1) {
      const data: { data?: { reviews?: BookingReview[] }; meta?: { next_page?: string } } = await platformJson("Booking.com", url, { headers: { authorization: `Bearer ${await bookingJwt()}` } });
      const reviews = data.data?.reviews ?? [];
      for (const review of reviews) {
        const content = review.content;
        const text = [content?.headline, content?.positive ? `Olumlu: ${content.positive}` : "", content?.negative ? `Olumsuz: ${content.negative}` : ""].filter(Boolean).join("\n");
        out.push({
          externalId: review.review_id, author: review.reviewer?.name || "Booking.com misafiri", language: content?.language_code,
          // Booking puanı 10 üzerindendir; 5 yıldıza çevrilir.
          rating: clampRating((review.scoring?.review_score ?? 10) / 2), text, reviewAt: review.created_timestamp, branch: String(context.config.branch ?? "Merkez"), reply: review.reply?.text ?? null,
        });
      }
      url = reviews.length && data.meta?.next_page ? (data.meta.next_page.startsWith("http") ? data.meta.next_page : `https://supply-xml.booking.com${data.meta.next_page}`) : null;
    }
    return out;
  },
  async reply(context, review, text) {
    await platformJson("Booking.com", `https://supply-xml.booking.com/review-api/properties/${context.config.propertyId}/reviews/${encodeURIComponent(review.externalId)}`, {
      method: "POST", headers: { authorization: `Bearer ${await bookingJwt()}` }, body: JSON.stringify({ reply: text }),
    });
    return { state: "moderation" };
  },
};

/* -------------------------------------------------- Hotels.com (Expedia Group) */

const EXPEDIA_GRAPHQL = "https://api.expediagroup.com/supply/lodging/graphql";
let expediaToken: { token: string; until: number } | null = null;
async function expediaBearer() {
  if (expediaToken && expediaToken.until > Date.now()) return expediaToken.token;
  const data = await platformJson<{ access_token: string; expires_in: number }>("Hotels.com", "https://api.expediagroup.com/identity/oauth2/v3/token", {
    method: "POST", headers: { authorization: basic(await secret("EXPEDIA_API_KEY"), await secret("EXPEDIA_API_SECRET")), "content-type": "application/x-www-form-urlencoded" },
    body: form({ grant_type: "client_credentials" }),
  });
  expediaToken = { token: data.access_token, until: Date.now() + Math.max(60, data.expires_in - 60) * 1000 };
  return data.access_token;
}

async function expediaQuery<T>(query: string, variables: Record<string, unknown>) {
  const data = await platformJson<{ data?: T; errors?: { message: string }[] }>("Hotels.com", EXPEDIA_GRAPHQL, { method: "POST", headers: { authorization: `Bearer ${await expediaBearer()}` }, body: JSON.stringify({ query, variables }) });
  if (data.errors?.length) throw new PlatformError("Hotels.com", 502, `Hotels.com: ${data.errors.map((error) => error.message).join("; ").slice(0, 220)}`);
  return data.data as T;
}

const localized = (value: unknown) => (typeof value === "string" ? value : value && typeof value === "object" ? str((value as { value?: unknown }).value) : "");
type ExpediaReview = { id: string; title?: unknown; body?: unknown; createdDateTime?: string; starRatings?: { category?: string; value?: number | string }[]; response?: { body?: unknown } | null };

// Şema: Lodging Supply GraphQL › property(id, idSource) › reviews(pageSize, after) → { cursor, reviews[] } (Expedia Group reviews reference).
const EXPEDIA_REVIEWS = `query QualytiqReviews($id: String!, $after: String) {
  property(id: $id, idSource: EXPEDIA) {
    reviews(pageSize: 50, after: $after) {
      cursor
      reviews { id title { value } body { value locale } createdDateTime starRatings { category value } response { body { value } } }
    }
  }
}`;

export const hotels: Adapter = {
  provider: "hotels", platform: "Hotels.com", auth: "form", secrets: ["EXPEDIA_API_KEY", "EXPEDIA_API_SECRET"],
  fields: [{ key: "propertyId", label: "Expedia tesis kimliği (EID)", hint: "Expedia Partner Central'daki tesis numarası; Hotels.com yorumları aynı tesiste toplanır.", pattern: /^\d{3,12}$/ }],
  async verify(context) {
    await expediaQuery(EXPEDIA_REVIEWS.replace("pageSize: 50", "pageSize: 1"), { id: String(context.config.propertyId), after: null });
    return `Tesis ${context.config.propertyId}`;
  },
  async fetch(context, since) {
    const out: FetchedReview[] = [];
    let after: string | null = null;
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const data: { property?: { reviews?: { cursor?: string | null; reviews?: ExpediaReview[] } } } = await expediaQuery(EXPEDIA_REVIEWS, { id: String(context.config.propertyId), after });
      const reviews = data.property?.reviews?.reviews ?? [];
      for (const review of reviews) {
        const overall = review.starRatings?.find((rating) => /overall/i.test(rating.category ?? "")) ?? review.starRatings?.[0];
        out.push({
          externalId: review.id, author: "Hotels.com misafiri", rating: clampRating(Number(overall?.value ?? 5)),
          text: [localized(review.title), localized(review.body)].filter(Boolean).join("\n\n"), reviewAt: review.createdDateTime ?? new Date().toISOString(),
          branch: String(context.config.branch ?? "Merkez"), reply: review.response ? localized(review.response.body) || null : null,
        });
      }
      const last = reviews.at(-1);
      after = data.property?.reviews?.cursor ?? null;
      if (!after || !reviews.length || (last?.createdDateTime && older(last.createdDateTime, since))) break;
    }
    return out;
  },
  async reply(context, review, text) {
    await expediaQuery(`mutation QualytiqReply($input: SetReviewResponseInput!) { setReviewResponse(input: $input) { __typename } }`, {
      input: { propertyId: String(context.config.propertyId), propertyIdSource: "EXPEDIA", reviewId: review.externalId, body: { value: text, locale: "tr-TR" } },
    });
    return { state: "moderation" };
  },
};

export const ADAPTERS: Record<string, Adapter> = { google, trustpilot, tripadvisor, booking, hotels, appstore, googleplay, huawei, woocommerce, judgeme, yotpo, yelp, etsy, reviewsio, feefo, slack, zapier };
