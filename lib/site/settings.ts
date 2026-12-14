import { AdminHttpError, type D1Like } from "@/lib/admin/server/runtime";

/*
 * Tanıtım sitesi ayarları (yalnız sunucu). Değerler `system_settings` tablosunda `site_` önekiyle durur; /admin › Site › Site
 * ayarları yazar, site her sayfa açılışında ziyaret ucundan (app/api/public/visit) herkese açık kısmını okur. Kayıt ve canlı
 * deneme anahtarları (signup_open, demo_enabled) Sistem › Ayarlar'da düzenlenir; burada yalnız okunup siteye yansıtılır.
 */

export const SITE_BANNER_TONES = ["info", "promo", "warning"] as const;
export type SiteBannerTone = (typeof SITE_BANNER_TONES)[number];

export const SITE_SETTING_DEFAULTS = {
  site_banner_enabled: "false",
  site_banner_text: "",
  site_banner_link: "",
  site_banner_link_label: "",
  site_banner_tone: "info",
  site_qubi_enabled: "true",
  site_contact_enabled: "true",
  site_analytics_enabled: "true",
  site_replay_enabled: "true",
  signup_open: "true",
  demo_enabled: "true",
} as const;
export type SiteSettingKey = keyof typeof SITE_SETTING_DEFAULTS;
export const SITE_SETTING_KEYS = Object.keys(SITE_SETTING_DEFAULTS) as SiteSettingKey[];

/** Denetim kaydı ve yönetim ekranı için Türkçe ayar adları (ham anahtar gösterilmez). */
export const SITE_SETTING_LABELS: Record<SiteSettingKey, string> = {
  site_banner_enabled: "duyuru açık/kapalı",
  site_banner_text: "duyuru metni",
  site_banner_link: "duyuru bağlantısı",
  site_banner_link_label: "bağlantı metni",
  site_banner_tone: "duyuru tonu",
  site_qubi_enabled: "Qubi",
  site_contact_enabled: "iletişim formu",
  site_analytics_enabled: "ziyaret ölçümü",
  site_replay_enabled: "oturum kaydı",
  signup_open: "kayıt",
  demo_enabled: "canlı deneme",
};

/** Sitenin tarayıcıya giden ayarları: yalnız görünür davranış, gizli değer yok. */
export type PublicSiteConfig = {
  banner: { text: string; link: string; linkLabel: string; tone: SiteBannerTone; id: string } | null;
  qubi: boolean;
  contact: boolean;
  signup: boolean;
  demo: boolean;
  /** Oturum kaydı açık mı (çerez bandında "Oturum kaydı" seçeneği yalnız açıkken görünür). */
  replay: boolean;
};

const bool = (value: unknown) => (value === true || value === "true" ? "true" : "false");
const clean = (value: unknown, max: number, label: string) => {
  if (typeof value !== "string") throw new AdminHttpError(400, `${label} metin olmalı.`);
  const text = [...value].filter((char) => char >= " ").join("").trim();
  if (text.length > max) throw new AdminHttpError(400, `${label} en fazla ${max} karakter olabilir.`);
  return text;
};

/** Duyuru bağlantısı: site içi yol (/fiyatlandirma) ya da https adresi. javascript:, data: ve benzerleri reddedilir. */
function link(value: unknown) {
  const text = clean(value, 300, "Duyuru bağlantısı");
  if (!text) return "";
  if (/^\/(?!\/)[\w\-./?=&#%]*$/.test(text)) return text;
  try {
    const url = new URL(text);
    if (url.protocol === "https:") return url.toString();
  } catch { /* aşağıda reddedilir */ }
  throw new AdminHttpError(400, "Duyuru bağlantısı / ile başlayan site içi bir yol ya da https:// adresi olmalı.");
}

/** /admin › Site ayarları'ndan düzenlenebilen anahtarlar (kayıt ve canlı deneme Sistem › Ayarlar'dadır). */
export type EditableSiteSettingKey = Exclude<SiteSettingKey, "signup_open" | "demo_enabled">;

export const SITE_SETTING_RULES: Record<EditableSiteSettingKey, (value: unknown) => string> = {
  site_banner_enabled: bool,
  site_banner_text: (value) => clean(value, 160, "Duyuru metni"),
  site_banner_link: link,
  site_banner_link_label: (value) => clean(value, 40, "Bağlantı metni"),
  site_banner_tone: (value) => {
    if (!SITE_BANNER_TONES.includes(value as SiteBannerTone)) throw new AdminHttpError(400, "Duyuru tonu info, promo veya warning olmalı.");
    return value as string;
  },
  site_qubi_enabled: bool,
  site_contact_enabled: bool,
  site_analytics_enabled: bool,
  site_replay_enabled: bool,
};

export type SiteSettings = Record<SiteSettingKey, string>;

export async function readSiteSettings(d1: D1Like): Promise<SiteSettings> {
  const placeholders = SITE_SETTING_KEYS.map(() => "?").join(", ");
  const { results } = await d1.prepare(`SELECT key, value FROM system_settings WHERE key IN (${placeholders})`).bind(...SITE_SETTING_KEYS).all<{ key: SiteSettingKey; value: string }>();
  const settings: SiteSettings = { ...SITE_SETTING_DEFAULTS };
  for (const row of results ?? []) settings[row.key] = row.value;
  return settings;
}

/** Kısa ömürlü bellek önbelleği: her sayfa açılışında veritabanına gitmemek için 30 sn. Admin kaydı önbelleği temizler. */
let cache: { at: number; value: SiteSettings } | null = null;
const CACHE_MS = 30_000;

export async function cachedSiteSettings(d1: D1Like) {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  const value = await readSiteSettings(d1);
  cache = { at: Date.now(), value };
  return value;
}

export const invalidateSiteSettings = () => { cache = null; };

export function publicSiteConfig(settings: SiteSettings): PublicSiteConfig {
  const text = settings.site_banner_text.trim();
  const banner = settings.site_banner_enabled === "true" && text
    ? { text, link: settings.site_banner_link, linkLabel: settings.site_banner_link_label, tone: settings.site_banner_tone as SiteBannerTone, id: bannerId(`${text}|${settings.site_banner_link}`) }
    : null;
  return { banner, qubi: settings.site_qubi_enabled !== "false", contact: settings.site_contact_enabled !== "false", signup: settings.signup_open !== "false", demo: settings.demo_enabled !== "false", replay: settings.site_replay_enabled !== "false" };
}

/** Duyurunun kısa kimliği: ziyaretçi kapattığında aynı metin yeniden gösterilmez; metin değişince yeniden görünür. */
function bannerId(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) hash = Math.imul(hash ^ value.charCodeAt(index), 16777619);
  return (hash >>> 0).toString(36);
}
