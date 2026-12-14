import { PlatformError, clampRating, platformJson, type Adapter, type AdapterContext, type ConnectionConfig, type FetchedReview } from "./types";

/*
 * Uygulama mağazası bağdaştırıcıları (yalnız sunucu). İş ortağı onayı gerekmez: işletme kendi mağaza anahtarını verir,
 * anahtar integration_connections.config içinde APP_SECRET ile şifreli saklanır ve tarayıcıya hiç dönmez.
 * - App Store: App Store Connect API (ES256 JWT, aud appstoreconnect-v1). customerReviews okuma, customerReviewResponses yanıt;
 *   Apple yanıtı yayınlamadan önce inceler (PENDING_PUBLISH) → "moderation".
 * - Google Play: Android Publisher v3 reviews (servis hesabı, RS256 JWT → OAuth belirteci). API yalnız son 7 günde yazılan
 *   veya düzenlenen yorumları verir; 30 dakikalık eşitleme bunları kaçırmaz. Yanıt en fazla 350 karakterdir ve hemen yayınlanır.
 */

const MAX_PAGES = 5;
const b64url = (bytes: Uint8Array | string) => {
  const raw = typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes;
  let binary = "";
  for (const byte of raw) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const older = (iso: string, since: string | null) => Boolean(since) && new Date(iso).getTime() < new Date(since as string).getTime();

/** PEM (PKCS#8) özel anahtarı WebCrypto anahtarına çevirir; satır sonları \n olarak kaçışlı gelmiş olabilir. */
async function importPkcs8(pem: string, algorithm: EcKeyImportParams | RsaHashedImportParams, provider: string) {
  const body = pem.replace(/\\n/g, "\n").replace(/-----(BEGIN|END) PRIVATE KEY-----/g, "").replace(/\s+/g, "");
  try {
    const der = Uint8Array.from(atob(body), (char) => char.charCodeAt(0));
    return await crypto.subtle.importKey("pkcs8", der, algorithm, false, ["sign"]);
  } catch {
    throw new PlatformError(provider, 400, `${provider}: özel anahtar okunamadı. Dosyanın tamamını (BEGIN/END satırları dahil) yapıştırın.`);
  }
}

async function signJwt(header: Record<string, unknown>, claims: Record<string, unknown>, key: CryptoKey, algorithm: AlgorithmIdentifier | EcdsaParams) {
  const input = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(claims))}`;
  // ECDSA imzası WebCrypto'da r||s (IEEE P1363) biçimindedir; JWS ES256 de bunu bekler.
  const signature = new Uint8Array(await crypto.subtle.sign(algorithm, key, new TextEncoder().encode(input)));
  return `${input}.${b64url(signature)}`;
}

const branchOf = (context: AdapterContext) => String(context.config.branch ?? "Merkez");

/** Yetki hatalarını (401/403) kullanıcının düzeltebileceği tek cümleye çevirir; diğer hatalar olduğu gibi geçer. */
async function explained<T>(work: () => Promise<T>, provider: string, hint: string) {
  try {
    return await work();
  } catch (error) {
    if (error instanceof PlatformError && (error.status === 401 || error.status === 403 || /invalid_grant|unauthorized_client/i.test(error.message))) throw new PlatformError(provider, error.status, hint);
    throw error;
  }
}
const APPLE_HINT = "Apple anahtarı reddetti. Issuer ID, Key ID ve .p8 dosyasının aynı anahtara ait olduğunu, anahtarın iptal edilmediğini ve Apple ID'nin bu hesaptaki uygulamaya ait olduğunu kontrol edin";
const PLAY_HINT = "Google Play erişimi reddetti. Servis hesabının Play Console › Kullanıcılar ve izinler'de bu uygulamaya \"Yorumlara yanıt ver\" izniyle davet edildiğini (yeni davetin etkinleşmesi birkaç saat sürebilir), Google Cloud projesinde Google Play Android Developer API'nin açık olduğunu ve paket adının doğru olduğunu kontrol edin";

/* ------------------------------------------------------------ App Store */

const ASC = "https://api.appstoreconnect.apple.com/v1";

async function appStoreToken(config: ConnectionConfig) {
  const key = await importPkcs8(String(config.privateKey ?? ""), { name: "ECDSA", namedCurve: "P-256" }, "App Store");
  const now = Math.floor(Date.now() / 1000);
  // Apple en fazla 20 dakikalık belirteç kabul eder; her istek grubunda yenisi üretilir.
  return signJwt({ alg: "ES256", kid: String(config.keyId), typ: "JWT" }, { iss: String(config.issuerId), iat: now, exp: now + 15 * 60, aud: "appstoreconnect-v1" }, key, { name: "ECDSA", hash: "SHA-256" });
}

type AscReview = { id: string; attributes?: { rating?: number; title?: string; body?: string; reviewerNickname?: string; createdDate?: string; territory?: string }; relationships?: { response?: { data?: { id: string } | null } } };
type AscResponse = { id: string; type: string; attributes?: { responseBody?: string } };

export const appstore: Adapter = {
  provider: "appstore", platform: "App Store", auth: "form", secrets: [],
  fields: [
    { key: "appId", label: "Apple uygulama kimliği (Apple ID)", hint: "App Store Connect › Uygulama › Uygulama bilgileri'ndeki sayısal Apple ID.", pattern: /^\d{6,12}$/ },
    { key: "issuerId", label: "Issuer ID", hint: "App Store Connect › Kullanıcılar ve Erişim › Entegrasyonlar › App Store Connect API sayfasının üstünde.", pattern: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i },
    { key: "keyId", label: "Anahtar kimliği (Key ID)", hint: "Aynı sayfada \"Customer Support\" rolüyle oluşturduğunuz anahtarın 10 karakterlik kimliği.", pattern: /^[A-Z0-9]{10}$/ },
    { key: "privateKey", label: "Özel anahtar (.p8 dosyasının içeriği)", hint: "İndirdiğiniz AuthKey_….p8 dosyasını metin olarak açıp tamamını yapıştırın. Şifreli saklanır, size bir daha gösterilmez.", pattern: /-----BEGIN PRIVATE KEY-----[\s\S]+-----END PRIVATE KEY-----/, multiline: true, secret: true, maxLength: 2000 },
  ],
  async verify(context) {
    const app = await explained(async () => platformJson<{ data?: { attributes?: { name?: string; bundleId?: string } } }>("App Store", `${ASC}/apps/${context.config.appId}`, { headers: { authorization: `Bearer ${await appStoreToken(context.config)}` } }), "App Store", APPLE_HINT);
    return app.data?.attributes?.name ?? `Uygulama ${context.config.appId}`;
  },
  async fetch(context, since) {
    const token = await appStoreToken(context.config);
    const out: FetchedReview[] = [];
    let url: string | null = `${ASC}/apps/${context.config.appId}/customerReviews?sort=-createdDate&limit=200&include=response`;
    for (let page = 0; url && page < MAX_PAGES; page += 1) {
      const data: { data?: AscReview[]; included?: AscResponse[]; links?: { next?: string } } = await platformJson("App Store", url, { headers: { authorization: `Bearer ${token}` } });
      const responses = new Map((data.included ?? []).filter((item) => item.type === "customerReviewResponses").map((item) => [item.id, item.attributes?.responseBody ?? null]));
      const reviews = data.data ?? [];
      for (const review of reviews) {
        const attributes = review.attributes ?? {};
        const responseId = review.relationships?.response?.data?.id;
        out.push({
          externalId: review.id, author: attributes.reviewerNickname || "App Store kullanıcısı", rating: clampRating(attributes.rating ?? 5),
          text: [attributes.title, attributes.body].filter(Boolean).join("\n\n"), reviewAt: attributes.createdDate ?? new Date().toISOString(),
          branch: branchOf(context), reply: responseId ? responses.get(responseId) ?? null : null,
        });
      }
      const last = reviews.at(-1)?.attributes?.createdDate;
      url = reviews.length && data.links?.next && !(last && older(last, since)) ? data.links.next : null;
    }
    return out;
  },
  async reply(context, review, text) {
    await platformJson("App Store", `${ASC}/customerReviewResponses`, {
      method: "POST", headers: { authorization: `Bearer ${await appStoreToken(context.config)}` },
      body: JSON.stringify({ data: { type: "customerReviewResponses", attributes: { responseBody: text }, relationships: { review: { data: { type: "customerReviews", id: review.externalId } } } } }),
    });
    return { state: "moderation" };
  },
};

/* ---------------------------------------------------------- Google Play */

const PLAY = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications";
const PLAY_REPLY_LIMIT = 350;
type ServiceAccount = { client_email?: string; private_key?: string; token_uri?: string };

function serviceAccount(config: ConnectionConfig): ServiceAccount {
  try {
    const parsed = JSON.parse(String(config.serviceAccount ?? "")) as ServiceAccount;
    if (parsed.client_email && parsed.private_key) return parsed;
  } catch { /* aşağıdaki açıklamalı hata */ }
  throw new PlatformError("Google Play", 400, "Google Play: servis hesabı JSON dosyası okunamadı. Dosyanın tamamını yapıştırın.");
}

/** Servis hesabı belirteci; süresi dolana kadar bağlantı yapılandırmasında saklanır. */
async function playToken(context: AdapterContext) {
  const config = context.config as ConnectionConfig & { accessToken?: string; expiresAt?: number };
  if (config.accessToken && (config.expiresAt ?? 0) > Date.now() + 60_000) return config.accessToken;
  const account = serviceAccount(config);
  const key = await importPkcs8(account.private_key!, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, "Google Play");
  const now = Math.floor(Date.now() / 1000);
  const tokenUri = account.token_uri?.startsWith("https://oauth2.googleapis.com/") ? account.token_uri : "https://oauth2.googleapis.com/token";
  const assertion = await signJwt({ alg: "RS256", typ: "JWT" }, { iss: account.client_email, scope: "https://www.googleapis.com/auth/androidpublisher", aud: tokenUri, iat: now, exp: now + 3600 }, key, { name: "RSASSA-PKCS1-v1_5" });
  const token = await platformJson<{ access_token: string; expires_in?: number }>("Google Play", tokenUri, {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }).toString(),
  });
  const next = { ...config, accessToken: token.access_token, expiresAt: Date.now() + (token.expires_in ?? 3600) * 1000 };
  // Doğrulama sırasında bağlantı henüz kaydedilmediği için kalıcı yazım yalnız kayıtlı bağlantıda anlamlıdır.
  await context.save(next).catch(() => undefined);
  context.config = next;
  return token.access_token;
}

type PlayComment = { userComment?: { text?: string; starRating?: number; reviewerLanguage?: string; lastModified?: { seconds?: string } }; developerComment?: { text?: string } };
type PlayReview = { reviewId: string; authorName?: string; comments?: PlayComment[] };
const seconds = (value?: { seconds?: string }) => new Date(Number(value?.seconds ?? Date.now() / 1000) * 1000).toISOString();

export const googleplay: Adapter = {
  provider: "googleplay", platform: "Google Play", auth: "form", secrets: [],
  fields: [
    { key: "packageName", label: "Paket adı", hint: "Play Console'daki uygulama kimliği, ör. com.ornek.uygulama.", pattern: /^[a-zA-Z][\w]*(\.[a-zA-Z][\w]*)+$/ },
    { key: "serviceAccount", label: "Servis hesabı anahtarı (JSON)", hint: "Google Cloud'da servis hesabı oluşturup JSON anahtarını indirin; Play Console › Kullanıcılar ve izinler'den bu hesabı \"Yorumlara yanıt ver\" izniyle davet edin. Dosyanın tamamını yapıştırın; şifreli saklanır.", pattern: /"client_email"[\s\S]+"private_key"|"private_key"[\s\S]+"client_email"/, multiline: true, secret: true, maxLength: 6000 },
  ],
  async verify(context) {
    await explained(async () => platformJson("Google Play", `${PLAY}/${context.config.packageName}/reviews?maxResults=1`, { headers: { authorization: `Bearer ${await playToken(context)}` } }), "Google Play", PLAY_HINT);
    return String(context.config.packageName);
  },
  async fetch(context) {
    const out: FetchedReview[] = [];
    let pageToken = "";
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const data = await platformJson<{ reviews?: PlayReview[]; tokenPagination?: { nextPageToken?: string } }>("Google Play",
        `${PLAY}/${context.config.packageName}/reviews?maxResults=100${pageToken ? `&token=${encodeURIComponent(pageToken)}` : ""}`, { headers: { authorization: `Bearer ${await playToken(context)}` } });
      for (const review of data.reviews ?? []) {
        const user = review.comments?.find((comment) => comment.userComment)?.userComment;
        const developer = review.comments?.find((comment) => comment.developerComment)?.developerComment;
        if (!user) continue;
        out.push({
          externalId: review.reviewId, author: review.authorName || "Google Play kullanıcısı", rating: clampRating(user.starRating ?? 5), language: user.reviewerLanguage,
          text: (user.text ?? "").trim(), reviewAt: seconds(user.lastModified), branch: branchOf(context), reply: developer?.text ?? null,
        });
      }
      pageToken = data.tokenPagination?.nextPageToken ?? "";
      if (!pageToken) break;
    }
    return out;
  },
  async reply(context, review, text) {
    if (text.length > PLAY_REPLY_LIMIT) throw new PlatformError("Google Play", 400, `Google Play yanıtları en fazla ${PLAY_REPLY_LIMIT} karakter olabilir (bu yanıt ${text.length}). Yanıtı kısaltıp yeniden yayınlayın.`);
    await platformJson("Google Play", `${PLAY}/${context.config.packageName}/reviews/${encodeURIComponent(review.externalId)}:reply`, {
      method: "POST", headers: { authorization: `Bearer ${await playToken(context)}` }, body: JSON.stringify({ replyText: text }),
    });
    return { state: "sent" };
  },
};

/* ------------------------------------------------------- Huawei AppGallery */

/*
 * AppGallery Connect API: API istemcisi (client_id + client_secret) → 48 saatlik belirteç. Belirteç, yorum API'siyle aynı
 * veri merkezi alanından alınmalıdır. Yorum listesi zaman aralığı en fazla 6 aydır; yanıt aynı yola POST edilir ve
 * dil + ülke kodu ister, bu yüzden dış kimlik "ülke:dil:yorumKimliği" biçiminde saklanır.
 */
const HUAWEI_HOSTS: Record<string, string> = { dre: "connect-api-dre.cloud.huawei.com", dra: "connect-api-dra.cloud.huawei.com", drru: "connect-api-drru.cloud.huawei.com", cn: "connect-api.cloud.huawei.com" };
const huaweiHost = (context: AdapterContext) => HUAWEI_HOSTS[String(context.config.region ?? "dre").toLowerCase()] ?? HUAWEI_HOSTS.dre;
const HUAWEI_HINT = "AppGallery Connect kimliği reddetti. API istemcisinin Kullanıcılar ve izinler › API anahtarı › Connect API altında \"Operasyon\" veya \"Uygulama yöneticisi\" rolüyle oluşturulduğunu, istemci kimliği ile anahtarın doğru olduğunu ve veri merkezinin uygulamanın yayın bölgesiyle eşleştiğini kontrol edin";
const SIX_MONTHS = 180 * 24 * 3600 * 1000;

async function huaweiToken(context: AdapterContext) {
  const config = context.config as ConnectionConfig & { accessToken?: string; expiresAt?: number };
  if (config.accessToken && Number(config.expiresAt) > Date.now() + 60_000) return config.accessToken;
  const data = await platformJson<{ access_token?: string; expires_in?: number; ret?: unknown }>("Huawei AppGallery", `https://${huaweiHost(context)}/api/oauth2/v1/token`, {
    method: "POST", body: JSON.stringify({ grant_type: "client_credentials", client_id: String(config.apiClientId), client_secret: String(config.apiClientSecret) }),
  });
  if (!data.access_token) throw new PlatformError("Huawei AppGallery", 401, HUAWEI_HINT);
  const next = { ...config, accessToken: data.access_token, expiresAt: Date.now() + (data.expires_in ?? 172800) * 1000 };
  await context.save(next).catch(() => undefined);
  context.config = next;
  return data.access_token;
}

const huaweiHeaders = async (context: AdapterContext) => ({ client_id: String(context.config.apiClientId), authorization: `Bearer ${await huaweiToken(context)}` });
type HuaweiResult = { ret?: { rtnCode?: number | string; rtnDesc?: string } };
type HuaweiReview = { reviewId: string; content?: string; rating?: number | string; dateline?: number | string; devReplyContent?: string; countryCode?: string; lang?: string; language?: string };
function huaweiOk<T extends HuaweiResult>(data: T) {
  const code = Number(data.ret?.rtnCode ?? 0);
  if (code !== 0) throw new PlatformError("Huawei AppGallery", 502, `AppGallery ${code}: ${data.ret?.rtnDesc ?? "bilinmeyen hata"}`);
  return data;
}

export const huawei: Adapter = {
  provider: "huawei", platform: "Huawei AppGallery", auth: "form", secrets: [],
  fields: [
    { key: "appId", label: "Uygulama kimliği (App ID)", hint: "AppGallery Connect › Uygulamalarım › Uygulama bilgileri'ndeki App ID.", pattern: /^\d{6,12}$/ },
    { key: "apiClientId", label: "API istemci kimliği (Client ID)", hint: "Kullanıcılar ve izinler › API anahtarı › Connect API'de oluşturduğunuz istemcinin kimliği.", pattern: /^\d{6,24}$/ },
    { key: "apiClientSecret", label: "API istemci anahtarı (Key)", hint: "Aynı istemcinin anahtarı. Şifreli saklanır.", pattern: /^[A-Za-z0-9]{16,128}$/, secret: true },
    { key: "countries", label: "Ülke kodları", hint: "Yorumlarını çekeceğiniz ülkeler, virgülle: ör. TR veya TR,DE. Aynı veri merkezine bağlı ülkeler birlikte sorgulanabilir.", pattern: /^[A-Z]{2}(,[A-Z]{2}){0,19}$/ },
    { key: "region", label: "Veri merkezi", hint: "dre = Avrupa (Almanya; Türkiye dahil), dra = Asya-Pasifik (Singapur), drru = Rusya, cn = Çin.", pattern: /^(dre|dra|drru|cn)$/ },
  ],
  async verify(context) {
    const now = Date.now();
    await explained(async () => huaweiOk(await platformJson<HuaweiResult>("Huawei AppGallery",
      `https://${huaweiHost(context)}/api/reviews/v1/manage/dev/reviews?appId=${context.config.appId}&beginTime=${now - 7 * 24 * 3600 * 1000}&endTime=${now}&countries=${context.config.countries}&limit=1`, { headers: await huaweiHeaders(context) })), "Huawei AppGallery", HUAWEI_HINT);
    return `AppGallery · ${context.config.appId}`;
  },
  async fetch(context, since) {
    const out: FetchedReview[] = [];
    const endTime = Date.now();
    const beginTime = Math.max(endTime - SIX_MONTHS + 60_000, since ? new Date(since).getTime() : 0);
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const data = huaweiOk(await platformJson<HuaweiResult & { data?: { reviewList?: HuaweiReview[]; hasNext?: boolean | number } }>("Huawei AppGallery",
        `https://${huaweiHost(context)}/api/reviews/v1/manage/dev/reviews?appId=${context.config.appId}&beginTime=${beginTime}&endTime=${endTime}&countries=${context.config.countries}&page=${page}&limit=100`, { headers: await huaweiHeaders(context) }));
      for (const review of data.data?.reviewList ?? []) {
        const country = review.countryCode || String(context.config.countries).split(",")[0];
        const lang = review.lang || review.language || (country === "TR" ? "tr_TR" : `en_${country}`);
        out.push({
          externalId: `${country}:${lang}:${review.reviewId}`, author: "AppGallery kullanıcısı", rating: clampRating(Number(review.rating ?? 5)), language: lang.split("_")[0],
          text: (review.content ?? "").trim(), reviewAt: new Date(Number(review.dateline ?? Date.now())).toISOString(), branch: branchOf(context), reply: review.devReplyContent || null,
        });
      }
      if (!data.data?.hasNext) break;
    }
    return out;
  },
  async reply(context, review, text) {
    const [countryCode, lang, ...rest] = review.externalId.split(":");
    const reviewId = rest.join(":");
    if (!countryCode || !lang || !reviewId) throw new PlatformError("Huawei AppGallery", 400, "AppGallery yorum kimliği okunamadı.");
    huaweiOk(await platformJson<HuaweiResult>("Huawei AppGallery", `https://${huaweiHost(context)}/api/reviews/v1/manage/dev/reviews`, {
      method: "POST", headers: { ...(await huaweiHeaders(context)), requestId: crypto.randomUUID() },
      body: JSON.stringify({ lang, appId: String(context.config.appId), reviewId, devReplyContent: text, countryCode }),
    }));
    return { state: "sent" };
  },
};
