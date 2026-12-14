import { PlatformError, clampRating, platformJson, type Adapter, type AdapterContext, type FetchedReview } from "./types";

/*
 * E-ticaret yorum bağdaştırıcıları (yalnız sunucu). İş ortağı onayı gerekmez: mağaza kendi anahtarını verir,
 * anahtar integration_connections.config içinde APP_SECRET ile şifreli saklanır ve tarayıcıya dönmez.
 * - WooCommerce: WordPress uygulama şifresi (Basic). Okuma wc/v3 products/reviews; yanıt wp/v2/comments (parent = yorum).
 * - Judge.me (Shopify): özel API anahtarı (X-Api-Token) + shop_domain. Okuma /reviews; yanıt /replies (herkese açık).
 * - Yotpo: mağaza kimliği + API sırrı → X-Yotpo-Token. Okuma /v1/apps/{id}/reviews. Herkese açık yanıt yalnız Yotpo
 *   uygulama ortaklarının API'sinde olduğundan yanıt Qualytiq'te hazırlanır, Yotpo panelinde elle yayınlanır.
 */

const MAX_PAGES = 5;
const branchOf = (context: AdapterContext) => String(context.config.branch ?? "Merkez");
const older = (iso: string, since: string | null) => Boolean(since) && new Date(iso).getTime() < new Date(since as string).getTime();

/** HTML etiketlerini ve sık varlıkları düz metne çevirir (yorum metni panelde düz metin gösterilir). */
export function plainText(html: string) {
  return html
    .replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>\s*<p[^>]*>/gi, "\n\n").replace(/<[^>]+>/g, "")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&nbsp;/g, " ").replace(/&quot;/g, "\"").replace(/&#039;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
    .replace(/[ \t]+\n/g, "\n").trim();
}

async function explained<T>(work: () => Promise<T>, provider: string, hint: string) {
  try {
    return await work();
  } catch (error) {
    if (error instanceof PlatformError && (error.status === 401 || error.status === 403)) throw new PlatformError(provider, error.status, hint);
    throw error;
  }
}

/* ------------------------------------------------------------ WooCommerce */

const siteOf = (context: AdapterContext) => String(context.config.siteUrl ?? "").replace(/\/+$/, "");
const wpAuth = (context: AdapterContext) => ({ authorization: `Basic ${btoa(unescape(encodeURIComponent(`${context.config.username}:${String(context.config.appPassword ?? "").replace(/\s+/g, "")}`)))}` });
type WooReview = { id: number; date_created_gmt?: string; date_created?: string; product_id: number; product_name?: string; status?: string; reviewer?: string; review?: string; rating?: number };
const WOO_HINT = "WordPress isteği reddetti. Kullanıcı adının ve uygulama şifresinin doğru olduğunu, kullanıcının mağaza yöneticisi (Shop manager veya Administrator) olduğunu ve sitenin HTTPS ile açıldığını kontrol edin";

export const woocommerce: Adapter = {
  provider: "woocommerce", platform: "WooCommerce", auth: "form", secrets: [],
  fields: [
    { key: "siteUrl", label: "Mağaza adresi", hint: "Ör. https://magaza.com. Uygulama şifreleri yalnız HTTPS sitelerde çalışır.", pattern: /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/[\w./-]*)?$/i },
    { key: "username", label: "WordPress kullanıcı adı", hint: "Mağaza yöneticisi (Shop manager veya Administrator) yetkili kullanıcı.", pattern: /^[^\s:]{1,60}$/ },
    { key: "appPassword", label: "Uygulama şifresi", hint: "WordPress › Kullanıcılar › Profil › Uygulama şifreleri'nden \"Qualytiq\" adıyla oluşturun (giriş şifreniz değil). Şifreli saklanır.", pattern: /^[A-Za-z0-9 ]{16,40}$/, secret: true },
  ],
  async verify(context) {
    await explained(() => platformJson("WooCommerce", `${siteOf(context)}/wp-json/wc/v3/products/reviews?per_page=1`, { headers: wpAuth(context) }), "WooCommerce", WOO_HINT).catch((error: unknown) => {
      // WordPress REST API yoksa site ham HTML döner; kullanıcıya sayfa kaynağı yerine ne yapacağını söyle.
      if (error instanceof PlatformError && error.status === 404) throw new PlatformError("WooCommerce", 404, "Bu adreste WooCommerce REST API bulunamadı. Adresin mağazanın ana adresi olduğunu, WooCommerce'in etkin olduğunu ve Ayarlar › Kalıcı bağlantılar'ın \"Düz\" dışında bir seçenekte olduğunu kontrol edin");
      throw error;
    });
    return new URL(siteOf(context)).hostname;
  },
  async fetch(context, since) {
    const out: FetchedReview[] = [];
    const reviews: WooReview[] = [];
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const batch = await platformJson<WooReview[]>("WooCommerce", `${siteOf(context)}/wp-json/wc/v3/products/reviews?per_page=100&page=${page}&orderby=date_gmt&order=desc&status=approved`, { headers: wpAuth(context) });
      reviews.push(...batch);
      const last = batch.at(-1);
      if (batch.length < 100 || !last || older(`${last.date_created_gmt ?? last.date_created}Z`, since)) break;
    }
    // Mağazanın mevcut yanıtları: yorumun alt yorumları (parent). Toplu sorgu; bulunamazsa yanıt yok sayılır.
    const replies = new Map<number, string>();
    for (let index = 0; index < reviews.length; index += 100) {
      const ids = reviews.slice(index, index + 100).map((review) => review.id);
      const children = await platformJson<{ parent: number; content?: { rendered?: string } }[]>("WooCommerce",
        `${siteOf(context)}/wp-json/wp/v2/comments?per_page=100&${ids.map((id) => `parent[]=${id}`).join("&")}`, { headers: wpAuth(context) }).catch(() => []);
      for (const child of children) if (!replies.has(child.parent)) replies.set(child.parent, plainText(child.content?.rendered ?? ""));
    }
    for (const review of reviews) {
      out.push({
        externalId: `${review.product_id}:${review.id}`, author: review.reviewer || "Mağaza müşterisi", rating: clampRating(review.rating ?? 5),
        text: [review.product_name ? `[${review.product_name}]` : "", plainText(review.review ?? "")].filter(Boolean).join(" "),
        reviewAt: review.date_created_gmt ? `${review.date_created_gmt}Z` : review.date_created ?? new Date().toISOString(), branch: branchOf(context),
        url: `${siteOf(context)}/?p=${review.product_id}#comment-${review.id}`, reply: replies.get(review.id) || null,
      });
    }
    return out;
  },
  async reply(context, review, text) {
    const [productId, reviewId] = review.externalId.split(":").map(Number);
    if (!productId || !reviewId) throw new PlatformError("WooCommerce", 400, "WooCommerce yorum kimliği okunamadı.");
    await platformJson("WooCommerce", `${siteOf(context)}/wp-json/wp/v2/comments`, { method: "POST", headers: wpAuth(context), body: JSON.stringify({ post: productId, parent: reviewId, content: text, status: "approved" }) });
    return { state: "sent" };
  },
};

/* ---------------------------------------------------------------- Judge.me */

const JUDGEME = "https://api.judge.me/api/v1";
type JudgemeReview = { id: number; title?: string; body?: string; rating?: number; product_title?: string; reviewer?: { name?: string }; curated?: string; hidden?: boolean; created_at?: string; reply?: unknown };
const judgemeHeaders = (context: AdapterContext) => ({ "x-api-token": String(context.config.apiToken ?? "") });
const shop = (context: AdapterContext) => encodeURIComponent(String(context.config.shopDomain ?? ""));
const JUDGEME_HINT = "Judge.me anahtarı reddetti. Mağaza alan adının (ör. magaza.myshopify.com) ve Judge.me › Ayarlar › Entegrasyonlar › Judge.me API'deki özel (private) anahtarın doğru olduğunu kontrol edin";
const judgemeReply = (value: unknown) => (typeof value === "string" ? value : value && typeof value === "object" ? String((value as { content?: unknown }).content ?? "") || null : null);

export const judgeme: Adapter = {
  provider: "judgeme", platform: "Judge.me", auth: "form", secrets: [],
  fields: [
    { key: "shopDomain", label: "Mağaza alan adı", hint: "Shopify mağazanızın .myshopify.com adresi, ör. magaza.myshopify.com.", pattern: /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i },
    { key: "apiToken", label: "Özel API anahtarı (private)", hint: "Judge.me › Ayarlar › Entegrasyonlar › Judge.me API › Private API token. Şifreli saklanır.", pattern: /^[\w-]{16,128}$/, secret: true },
  ],
  async verify(context) {
    const info = await explained(() => platformJson<{ shop?: { name?: string; domain?: string } }>("Judge.me", `${JUDGEME}/shops/info?shop_domain=${shop(context)}`, { headers: judgemeHeaders(context) }), "Judge.me", JUDGEME_HINT);
    return info.shop?.name || String(context.config.shopDomain);
  },
  async fetch(context, since) {
    const out: FetchedReview[] = [];
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const data = await platformJson<{ reviews?: JudgemeReview[] }>("Judge.me", `${JUDGEME}/reviews?shop_domain=${shop(context)}&per_page=100&page=${page}`, { headers: judgemeHeaders(context) });
      const reviews = data.reviews ?? [];
      // Mağazanın gizlediği veya spam işaretlediği yorum mağaza vitrininde yoktur; yanıt kuyruğuna alınmaz.
      for (const review of reviews.filter((item) => !item.hidden && item.curated !== "spam")) {
        out.push({
          externalId: String(review.id), author: review.reviewer?.name || "Mağaza müşterisi", rating: clampRating(review.rating ?? 5),
          text: [review.product_title ? `[${review.product_title}]` : "", review.title, plainText(review.body ?? "")].filter(Boolean).join(" "),
          reviewAt: review.created_at ?? new Date().toISOString(), branch: branchOf(context), reply: judgemeReply(review.reply),
        });
      }
      const last = reviews.at(-1);
      if (reviews.length < 100 || !last?.created_at || older(last.created_at, since)) break;
    }
    return out;
  },
  async reply(context, review, text) {
    await platformJson("Judge.me", `${JUDGEME}/replies?shop_domain=${shop(context)}`, {
      method: "POST", headers: judgemeHeaders(context), body: JSON.stringify({ review_id: Number(review.externalId), send_reply_email: true, reply: { content: text } }),
    });
    return { state: "sent" };
  },
};

/* ------------------------------------------------------------------- Yotpo */

const YOTPO = "https://api.yotpo.com";
type YotpoReview = { id: number; title?: string; content?: string; score?: number; created_at?: string; name?: string; sku?: string; deleted?: boolean; archived?: boolean };

async function yotpoToken(context: AdapterContext) {
  const config = context.config as AdapterContext["config"] & { accessToken?: string };
  if (config.accessToken) return config.accessToken;
  const data = await platformJson<{ access_token?: string }>("Yotpo", `${YOTPO}/core/v3/stores/${encodeURIComponent(String(config.storeId))}/access_tokens`, { method: "POST", body: JSON.stringify({ secret: String(config.secret ?? "") }) });
  if (!data.access_token) throw new PlatformError("Yotpo", 401, "Yotpo belirteci alınamadı.");
  const next = { ...config, accessToken: data.access_token };
  await context.save(next).catch(() => undefined);
  context.config = next;
  return data.access_token;
}

/** Yotpo belirtecinin sabit süresi yoktur; 401 gelirse bir kez yenilenip tekrar denenir. */
async function yotpoGet<T>(context: AdapterContext, path: string) {
  const call = async () => platformJson<T>("Yotpo", `${YOTPO}${path}`, { headers: { "x-yotpo-token": await yotpoToken(context) } });
  try {
    return await call();
  } catch (error) {
    if (!(error instanceof PlatformError && error.status === 401)) throw error;
    context.config = { ...context.config, accessToken: undefined };
    return call();
  }
}
const YOTPO_HINT = "Yotpo anahtarı reddetti. API sırrını yalnız hesap yöneticileri görebilir; mağaza kimliğinin (Store ID / App key) ve API sırrının doğru olduğunu kontrol edin";

export const yotpo: Adapter = {
  provider: "yotpo", platform: "Yotpo", auth: "form", secrets: [],
  fields: [
    { key: "storeId", label: "Mağaza kimliği (Store ID / App key)", hint: "Yotpo › Ayarlar › Mağaza'daki Store ID.", pattern: /^[\w-]{10,64}$/ },
    { key: "secret", label: "API sırrı (Secret)", hint: "Aynı sayfadaki API secret; yalnız hesap yöneticileri görebilir. Şifreli saklanır.", pattern: /^[\w-]{10,128}$/, secret: true },
  ],
  async verify(context) {
    await explained(() => yotpoGet(context, `/v1/apps/${encodeURIComponent(String(context.config.storeId))}/reviews?count=1`), "Yotpo", YOTPO_HINT);
    return `Yotpo · ${context.config.storeId}`;
  },
  async fetch(context, since) {
    const out: FetchedReview[] = [];
    const sinceDate = since ? `&since_updated_at=${since.slice(0, 10)}` : "";
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const data = await yotpoGet<{ reviews?: YotpoReview[] }>(context, `/v1/apps/${encodeURIComponent(String(context.config.storeId))}/reviews?count=100&page=${page}${sinceDate}`);
      const reviews = data.reviews ?? [];
      for (const review of reviews.filter((item) => !item.deleted && !item.archived)) {
        out.push({
          externalId: String(review.id), author: review.name || "Mağaza müşterisi", rating: clampRating(review.score ?? 5),
          text: [review.title ? plainText(review.title) : "", plainText(review.content ?? "")].filter(Boolean).join("\n\n"),
          reviewAt: review.created_at ?? new Date().toISOString(), branch: branchOf(context),
        });
      }
      if (reviews.length < 100) break;
    }
    return out;
  },
};
