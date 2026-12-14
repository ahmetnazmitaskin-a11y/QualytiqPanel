/*
 * Fatura bilgileri (yalnız sunucu ve paylaşılan tipler). Tek kaynak işletme ayarlarıdır (org_settings):
 * Şirket ayarları › Şirket kimliği ile aynı anahtarlar kullanılır, böylece iki ekran birbirini ezmez.
 *   legal.kind        "individual" | "business"
 *   legal.title       ticari unvan (kurumsal) veya ad soyad (bireysel)
 *   legal.taxOffice   vergi dairesi
 *   legal.taxNumber   VKN (10 hane) veya TCKN (11 hane)
 *   legal.invoiceEmail fatura e-postası
 *   legal.billing     { country, city, postalCode, address }: fatura adresi
 * Boş alanlar işletme bilgisinden (business.*) ve hesap sahibinden doldurulur. Paddle (merchant of record) faturayı bu bilgilerle keser.
 */

export type BillingKind = "individual" | "business";
export type BillingProfile = {
  kind: BillingKind;
  name: string;
  taxOffice: string;
  taxNumber: string;
  email: string;
  country: string;
  city: string;
  postalCode: string;
  address: string;
};

type Settings = Record<string, unknown>;
const obj = (value: unknown) => (value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {});
const str = (value: unknown, max = 200) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** Posta kodu zorunlu olan ülkeler (Paddle bu ülkelerde adresi posta koduyla doğrular). */
const POSTAL_REQUIRED = new Set(["US", "CA", "GB", "AU", "DE", "FR", "NL", "IT", "ES"]);

/** Ülke alanı kod (TR) ya da eski kayıtlarda ad (Türkiye) olabilir; Paddle ISO-3166 alpha-2 bekler. */
export function countryCode(value: unknown) {
  const raw = str(value, 60);
  if (/^[A-Za-z]{2}$/.test(raw)) return raw.toUpperCase();
  const known: Record<string, string> = { türkiye: "TR", turkiye: "TR", turkey: "TR", almanya: "DE", germany: "DE", deutschland: "DE", "birleşik krallık": "GB", "united kingdom": "GB", "amerika birleşik devletleri": "US", "united states": "US", hollanda: "NL", fransa: "FR", italya: "IT", ispanya: "ES", azerbaycan: "AZ", "kuzey kıbrıs": "CY", kktc: "CY" };
  return known[raw.toLocaleLowerCase("tr-TR")] ?? (raw ? "" : "TR");
}

/** Ayarlardan fatura profili (eksikler işletme ve hesap bilgisinden tamamlanır). */
export function profileFromSettings(settings: Settings, fallback: { orgName: string; ownerName: string; ownerEmail: string; orgCity?: string; orgCountry?: string }): BillingProfile {
  const legal = obj(settings.legal);
  const business = obj(settings.business);
  const billing = obj(legal.billing);
  const kind: BillingKind = legal.kind === "individual" ? "individual" : "business";
  return {
    kind,
    name: str(legal.title, 120) || (kind === "individual" ? fallback.ownerName : str(business.legalName, 120) || str(business.name, 120) || fallback.orgName),
    taxOffice: str(legal.taxOffice, 80),
    taxNumber: str(legal.taxNumber, 20).replace(/\s/g, ""),
    email: str(legal.invoiceEmail, 120) || str(business.email, 120) || fallback.ownerEmail,
    country: countryCode(billing.country ?? business.country ?? fallback.orgCountry) || "TR",
    city: str(billing.city, 60) || str(business.city, 60) || (fallback.orgCity && fallback.orgCity !== "—" ? str(fallback.orgCity, 60) : ""),
    postalCode: str(billing.postalCode, 12) || str(business.postalCode, 12),
    address: str(billing.address, 200) || [str(business.address, 160), str(business.district, 40)].filter(Boolean).join(", "),
  };
}

/** Eksik veya hatalı alanlar: alan adı → kullanıcıya gösterilecek açıklama. Boş nesne profilin tam olduğunu gösterir. */
export function profileProblems(profile: BillingProfile): Partial<Record<keyof BillingProfile, string>> {
  const problems: Partial<Record<keyof BillingProfile, string>> = {};
  if (profile.name.length < 2) problems.name = profile.kind === "business" ? "Ticari unvanı girin." : "Adınızı ve soyadınızı girin.";
  if (!EMAIL.test(profile.email)) problems.email = "Geçerli bir fatura e-postası girin.";
  if (!/^[A-Z]{2}$/.test(profile.country)) problems.country = "Ülkeyi seçin.";
  if (profile.city.length < 2) problems.city = "Şehri girin.";
  if (profile.address.length < 5) problems.address = "Açık adresi girin.";
  if (POSTAL_REQUIRED.has(profile.country) && !profile.postalCode) problems.postalCode = "Bu ülkede posta kodu zorunludur.";
  if (profile.postalCode && !/^[A-Za-z0-9 -]{3,12}$/.test(profile.postalCode)) problems.postalCode = "Posta kodu geçersiz.";
  if (profile.kind === "business") {
    if (!profile.taxNumber) problems.taxNumber = "Vergi numarasını girin.";
    else if (profile.country === "TR" && !/^\d{10,11}$/.test(profile.taxNumber)) problems.taxNumber = "VKN 10, TCKN 11 haneli olmalı.";
    if (profile.country === "TR" && profile.taxOffice.length < 2) problems.taxOffice = "Vergi dairesini girin.";
  } else if (profile.taxNumber && profile.country === "TR" && !/^\d{11}$/.test(profile.taxNumber)) problems.taxNumber = "TCKN 11 haneli olmalı.";
  // Formdaki görünüm sırası: ilk hata ilk boş alanı gösterir.
  return Object.fromEntries(PROFILE_ORDER.filter((key) => problems[key]).map((key) => [key, problems[key]])) as typeof problems;
}

/** Fatura formundaki alan sırası. */
export const PROFILE_ORDER: (keyof BillingProfile)[] = ["name", "taxNumber", "taxOffice", "email", "country", "city", "address", "postalCode"];

/** İstemciden gelen profil (yalnız bilinen alanlar, kırpılmış). */
export function profileFromBody(body: Record<string, unknown>): BillingProfile {
  return {
    kind: body.kind === "individual" ? "individual" : "business",
    name: str(body.name, 120),
    taxOffice: str(body.taxOffice, 80),
    taxNumber: str(body.taxNumber, 20).replace(/\s/g, ""),
    email: str(body.email, 120).toLowerCase(),
    country: countryCode(body.country) || "",
    city: str(body.city, 60),
    postalCode: str(body.postalCode, 12),
    address: str(body.address, 200),
  };
}

/** Profili ayarlara yazar (Şirket kimliği ekranıyla aynı anahtarlar). */
export function writeProfile(settings: Settings, profile: BillingProfile): Settings {
  const legal = obj(settings.legal);
  const business = obj(settings.business);
  const sameAddress = profile.address === str(business.address, 200) && profile.city === str(business.city, 60);
  return {
    ...settings,
    legal: {
      ...legal,
      kind: profile.kind,
      // Şirket türü seçimi korunur; bireysel profilde tür anlamsızdır.
      type: profile.kind === "individual" ? "other" : legal.type ?? "ltd",
      title: profile.name,
      taxOffice: profile.taxOffice,
      taxNumber: profile.taxNumber,
      invoiceEmail: profile.email,
      sameAddress,
      invoiceAddress: [profile.address, profile.postalCode, profile.city].filter(Boolean).join(", "),
      billing: { country: profile.country, city: profile.city, postalCode: profile.postalCode, address: profile.address },
    },
  };
}
