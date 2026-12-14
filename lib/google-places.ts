import { AdminHttpError, readSecret } from "@/lib/admin/server/runtime";
import type { PlaceResult } from "@/lib/competitors";

/*
 * Yalnız sunucu: Google Places API (New) istemcisi. Anahtar `GOOGLE_PLACES_API_KEY` gizli değeridir
 * (Cloudflare: `wrangler secret put`, yerelde `.env.local`). İstekler alan maskesiyle yalnız gereken alanları ister;
 * yorum metinleri yalnız AI önerisi üretilirken istenir ve saklanmaz.
 */

const BASE = "https://places.googleapis.com/v1";
/** Rakip detayı (puan + yorum sayısı → Google'ın Enterprise sınıfı; ayda 1.000 ücretsiz). Yalnız ekleme ve haftalık güncellemede istenir. */
const BASIC_FIELDS = ["id", "displayName", "formattedAddress", "rating", "userRatingCount", "googleMapsUri"];
/** Arama ve öneri: yalnız ad + adres (Pro sınıfı; ayda 5.000 ücretsiz, detayın 5 katı). Puan rakip eklenince görünür. */
const SEARCH_FIELDS = ["id", "displayName", "formattedAddress", "googleMapsUri"];
const TIMEOUT_MS = 10_000;

type RawPlace = {
  id?: string; displayName?: { text?: string }; formattedAddress?: string; rating?: number; userRatingCount?: number; googleMapsUri?: string;
  location?: { latitude?: number; longitude?: number };
  viewport?: { low?: LatLng; high?: LatLng };
  reviews?: { rating?: number; text?: { text?: string }; originalText?: { text?: string }; publishTime?: string }[];
};

export type LatLng = { latitude: number; longitude: number };
export type Bounds = { low: LatLng; high: LatLng };

export type PlaceDetails = PlaceResult & { reviews: { rating: number; text: string; publishedAt: string | null }[] };

/* ---------------------------------------------------------------- Yerel demo
 * Anahtar tanımlı değilken ve istek yerel ortamdan (localhost) geliyorsa arama örnek işletmeler döndürür; arayüz
 * uçtan uca denenebilir. Örnek işletmelerin kimliği `demo_` ile başlar ve her yerde "Demo" diye etiketlenir;
 * canlı ortamda anahtar yoksa demo yoktur, açık bir hata döner. Değerler kimlikten türetilir (deterministik) ve
 * yorum sayısı günler ilerledikçe tutarlı artar; böylece günlük kayıtlar ve yorum hızı da gerçekçi oluşur. */

const DEMO_PREFIX = "demo_";
const DEMO_NEIGHBOURS = [
  { name: "Moda Kahve Evi", address: "Caferağa Mah., Kadıköy/İstanbul" },
  { name: "Bahariye Fırın & Cafe", address: "Osmanağa Mah., Kadıköy/İstanbul" },
  { name: "Yeldeğirmeni Bistro", address: "Rasimpaşa Mah., Kadıköy/İstanbul" },
];
const DEMO_REVIEWS = [
  { rating: 5, text: "Servis çok hızlıydı, personel güler yüzlü." },
  { rating: 4, text: "Lezzet güzel ama hafta sonu biraz kalabalık oluyor." },
  { rating: 2, text: "Siparişim 40 dakika gecikti, fiyatlar da arttı." },
  { rating: 5, text: "Mekân temiz ve ferah, tatlıları harika." },
  { rating: 3, text: "Fiyatına göre porsiyonlar küçük." },
];
const DAY = 86_400_000;

const hash = (value: string) => [...value].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7);
const encodeName = (name: string) => btoa(unescape(encodeURIComponent(name))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const decodeName = (value: string) => { try { return decodeURIComponent(escape(atob(value.replace(/-/g, "+").replace(/_/g, "/")))); } catch { return "Demo işletme"; } };

/** Örnek işletmenin belirli bir gündeki değerleri (kimlikten türetilir). */
export function demoPlace(placeId: string, at = Date.now()): PlaceDetails {
  const [encoded, addressIndex] = placeId.slice(DEMO_PREFIX.length).split("~");
  const name = decodeName(encoded);
  const seed = hash(name);
  const perDay = 0.4 + (seed % 25) / 10; // günde 0,4–2,8 yeni yorum
  const base = 120 + (seed % 2200);
  const day = Math.floor(at / DAY);
  const reviews = [0, 1, 2, 3, 4].map((offset) => DEMO_REVIEWS[(seed + offset) % DEMO_REVIEWS.length]);
  return {
    placeId, name, demo: true,
    address: DEMO_NEIGHBOURS[Number(addressIndex) % DEMO_NEIGHBOURS.length]?.address ?? "Kadıköy/İstanbul",
    rating: Math.round((3.8 + (seed % 11) / 10) * 10) / 10,
    count: base + Math.floor((day % 10_000) * perDay),
    mapsUrl: "",
    reviews: reviews.map((review, index) => ({ ...review, publishedAt: new Date(at - (index + 1) * 3 * DAY).toISOString() })),
  };
}

export const isDemoPlace = (placeId: string) => placeId.startsWith(DEMO_PREFIX);

function demoSearch(query: string): PlaceResult[] {
  const typed = query.trim().replace(/\s+/g, " ").slice(0, 60);
  const names = [typed, ...DEMO_NEIGHBOURS.map((item) => item.name).filter((name) => name.toLocaleLowerCase("tr-TR") !== typed.toLocaleLowerCase("tr-TR"))].slice(0, 4);
  return names.map((name, index) => {
    const place = demoPlace(`${DEMO_PREFIX}${encodeName(name)}~${index}`);
    return { placeId: place.placeId, name: place.name, address: place.address, rating: place.rating, count: place.count, mapsUrl: place.mapsUrl, demo: true };
  });
}

async function apiKey() {
  const key = await readSecret("GOOGLE_PLACES_API_KEY");
  if (!key) throw new AdminHttpError(503, "Google Places bağlantısı henüz yapılandırılmadı. Yöneticinizden GOOGLE_PLACES_API_KEY tanımlamasını isteyin.");
  return key;
}

async function call<T>(path: string, init: { method: "GET" | "POST"; fields: string[]; body?: unknown }): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      method: init.method,
      headers: { "content-type": "application/json", "x-goog-api-key": await apiKey(), "x-goog-fieldmask": init.fields.join(",") },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    if (error instanceof AdminHttpError) throw error;
    throw new AdminHttpError(504, "Google Places yanıt vermedi. Biraz sonra tekrar deneyin.");
  }
  if (response.status === 404) throw new AdminHttpError(404, "İşletme Google'da bulunamadı.");
  if (response.status === 429) throw new AdminHttpError(429, "Google Places istek sınırına ulaşıldı. Biraz sonra tekrar deneyin.");
  if (!response.ok) throw new AdminHttpError(502, `Google Places isteği başarısız (HTTP ${response.status}).`);
  return response.json() as Promise<T>;
}

const toResult = (place: RawPlace): PlaceResult => ({
  placeId: place.id ?? "",
  name: place.displayName?.text ?? "Adsız işletme",
  address: place.formattedAddress ?? "",
  rating: typeof place.rating === "number" ? Math.round(place.rating * 10) / 10 : null,
  count: typeof place.userRatingCount === "number" ? place.userRatingCount : null,
  mapsUrl: place.googleMapsUri ?? (place.id ? `https://www.google.com/maps/place/?q=place_id:${place.id}` : ""),
});

const normalize = (value: string) => value.toLocaleLowerCase("tr-TR").normalize("NFD").replace(/[̀-ͯ]/g, "");
const isLatLng = (value: unknown): value is LatLng => Boolean(value && typeof (value as LatLng).latitude === "number" && typeof (value as LatLng).longitude === "number");

/** Yerel demo kipi: istek localhost'tan geliyor ve anahtar tanımlı değil (örnek işletmeler gösterilir). */
export async function placesDemoMode(allowDemo: boolean) {
  return allowDemo && !(await readSecret("GOOGLE_PLACES_API_KEY"));
}

/** Şehrin (il) sınırları: aramayı yalnız bu dikdörtgenle sınırlamak için. Sonuç çağıran tarafta kalıcı önbelleğe alınır. */
export async function cityBounds(city: string): Promise<Bounds | null> {
  const data = await call<{ places?: RawPlace[] }>("/places:searchText", {
    method: "POST", fields: ["places.viewport"],
    body: { textQuery: `${city}, Türkiye`, includedType: "administrative_area_level_1", languageCode: "tr", regionCode: "TR", pageSize: 1 },
  });
  const viewport = data.places?.[0]?.viewport;
  return isLatLng(viewport?.low) && isLatLng(viewport?.high) ? { low: viewport.low, high: viewport.high } : null;
}

/** Adresin konumu (yakındaki öneriler için). Sonuç çağıran tarafta kalıcı önbelleğe alınır. */
export async function geocodeAddress(address: string): Promise<LatLng> {
  const data = await call<{ places?: RawPlace[] }>("/places:searchText", {
    method: "POST", fields: ["places.location"],
    body: { textQuery: address, languageCode: "tr", regionCode: "TR", pageSize: 1 },
  });
  const point = data.places?.[0]?.location;
  if (!isLatLng(point)) throw new AdminHttpError(404, "Merkez adresiniz Google'da bulunamadı. Şirket ayarlarında açık adresi kontrol edin.");
  return { latitude: point.latitude, longitude: point.longitude };
}

/** Metinle işletme arama, yalnız verilen şehirde (ör. "Moda Kahve" + İstanbul); en fazla 6 sonuç. Puan/yorum sayısı istenmez. */
export async function searchPlaces(query: string, options: { allowDemo?: boolean; city?: string; bounds?: Bounds | null } = {}): Promise<PlaceResult[]> {
  // Yerel ortamda anahtar yoksa örnek sonuçlar (yalnız istek localhost'tan geliyorsa; canlıda açık hata).
  if (options.allowDemo && !(await readSecret("GOOGLE_PLACES_API_KEY"))) return demoSearch(query);
  const data = await call<{ places?: RawPlace[] }>("/places:searchText", {
    method: "POST", fields: SEARCH_FIELDS.map((field) => `places.${field}`),
    body: { textQuery: options.city ? `${query} ${options.city}` : query, languageCode: "tr", regionCode: "TR", pageSize: 10, ...(options.bounds ? { locationRestriction: { rectangle: options.bounds } } : {}) },
  });
  const city = options.city ? normalize(options.city) : "";
  return (data.places ?? []).map(toResult).filter((place) => place.placeId && (!city || normalize(place.address).includes(city))).slice(0, 6);
}

const SUGGEST_RADIUS_M = 2_000;

/** İki koordinat arası kuş uçuşu uzaklık (metre). */
function meters(a: LatLng, b: LatLng) {
  const rad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * rad;
  const dLng = (b.longitude - a.longitude) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLng / 2) ** 2;
  return Math.round(6_371_000 * 2 * Math.asin(Math.sqrt(h)));
}

/**
 * Yakındaki rakip önerisi: verilen konumun çevresinde aynı türdeki işletmeler (ör. "Kafe") yakından uzağa.
 * Ucuz alan sınıfı (ad + adres + konum); en fazla 10 sonuç, 2 km içi. Çağıran taraf 7 gün önbelleğe alır.
 */
export async function suggestNearbyPlaces(point: LatLng, keyword: string, options: { ownName?: string; allowDemo?: boolean } = {}): Promise<PlaceResult[]> {
  if (options.allowDemo && !(await readSecret("GOOGLE_PLACES_API_KEY"))) return demoSearch(keyword).slice(1);
  const data = await call<{ places?: RawPlace[] }>("/places:searchText", {
    method: "POST", fields: [...SEARCH_FIELDS, "location"].map((field) => `places.${field}`),
    body: { textQuery: keyword, languageCode: "tr", regionCode: "TR", pageSize: 12, rankPreference: "DISTANCE", locationBias: { circle: { center: point, radius: SUGGEST_RADIUS_M } } },
  });
  const own = options.ownName?.trim().toLocaleLowerCase("tr-TR");
  return (data.places ?? [])
    .map((place) => ({ ...toResult(place), distance: isLatLng(place.location) ? meters(point, place.location) : undefined }))
    .filter((place) => place.placeId && (!own || place.name.toLocaleLowerCase("tr-TR") !== own) && (place.distance === undefined || place.distance <= SUGGEST_RADIUS_M * 1.5))
    .sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity))
    .slice(0, 10);
}

/** Bir işletmenin güncel puanı ve yorum sayısı; `withReviews` ile Google'ın verdiği en fazla 5 son yorum. */
export async function placeDetails(placeId: string, withReviews = false): Promise<PlaceDetails> {
  if (isDemoPlace(placeId)) return demoPlace(placeId);
  if (!/^[A-Za-z0-9_-]{10,300}$/.test(placeId)) throw new AdminHttpError(400, "Geçersiz Google işletme kimliği.");
  const place = await call<RawPlace>(`/places/${encodeURIComponent(placeId)}?languageCode=tr`, {
    method: "GET", fields: withReviews ? [...BASIC_FIELDS, "reviews"] : BASIC_FIELDS,
  });
  return {
    ...toResult({ ...place, id: place.id ?? placeId }),
    reviews: (place.reviews ?? []).slice(0, 5).map((review) => ({
      rating: typeof review.rating === "number" ? review.rating : 0,
      text: (review.originalText?.text ?? review.text?.text ?? "").slice(0, 500),
      publishedAt: review.publishTime ?? null,
    })),
  };
}
