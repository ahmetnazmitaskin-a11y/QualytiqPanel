import type { AdminContext } from "./auth";
import { audit, bad, first, run, type Input, type Route } from "./http";
import { AdminHttpError, appUrl, encryptSecret, envSecret, invalidateSecretCache, nowIso, randomToken, readSecret, secretSource } from "./runtime";
import { sendEmail } from "@/lib/email/server";
import { requestOrigin } from "@/lib/runtime-context";

/*
 * /admin › Ayarlar › Servisler ve API anahtarları. Uygulamanın dış servisleri (AI, e-posta, ödeme, platformlar, zamanlayıcı)
 * buradan yapılandırılır. Okuma sırası: ortam değişkeni (Cloudflare gizli değeri) → bu ekranda kaydedilen değer
 * (lib/admin/server/runtime.ts › readSecret). Gizli alanlar APP_SECRET ile şifreli saklanır, ekrana yalnız son 4 karakteri gelir.
 * Değiştirme yalnız Owner rolündedir; her değişiklik denetim kaydına (değer olmadan) yazılır.
 */

export type ServiceField = { key: string; label: string; hint?: string; secret: boolean; options?: string[]; pattern?: RegExp; placeholder?: string };
export type ServiceGroup = { id: string; title: string; description: string; fields: ServiceField[]; test?: string; links?: { label: string; path: string }[] };

export const SERVICE_GROUPS: ServiceGroup[] = [
  {
    id: "general", title: "Genel", description: "Uygulamanın dış adresi e-posta bağlantılarında, OAuth dönüşlerinde ve webhook adreslerinde kullanılır.",
    fields: [
      { key: "APP_URL", label: "Uygulama adresi", hint: "Ör. https://panel.qualytiq.com (sonda / yok)", secret: false, pattern: /^https?:\/\/[^\s/]+(:\d+)?$/, placeholder: "https://panel.qualytiq.com" },
    ],
  },
  {
    id: "ai", title: "Yapay zekâ", description: "Yanıt motoru ve Qubi OpenRouter üzerinden çalışır; OpenAI anahtarı yedek ve maliyet raporu içindir.", test: "ai",
    fields: [
      { key: "OPENROUTER_API_KEY", label: "OpenRouter API anahtarı", hint: "Zorunlu · openrouter.ai › Keys", secret: true },
      { key: "OPENAI_API_KEY", label: "OpenAI API anahtarı", hint: "İsteğe bağlı yedek", secret: true },
      { key: "OPENAI_ADMIN_KEY", label: "OpenAI yönetici anahtarı", hint: "İsteğe bağlı · AI kullanımı ekranında gerçek harcama", secret: true },
      { key: "GOOGLE_PLACES_API_KEY", label: "Google Places API anahtarı", hint: "Rakip analizi (Places API New)", secret: true },
    ],
  },
  {
    id: "email", title: "E-posta (Resend)", description: "Şifre sıfırlama, davet, bildirim, rapor ve kampanya e-postaları. Gönderen alan adı Resend'de doğrulanmış olmalı.", test: "email",
    fields: [
      { key: "RESEND_API_KEY", label: "Resend API anahtarı", hint: "resend.com › API Keys (re_ ile başlar)", secret: true },
      { key: "EMAIL_FROM", label: "Gönderen", hint: "Ör. Qualytiq <bildirim@qualytiq.com>", secret: false, placeholder: "Qualytiq <bildirim@qualytiq.com>" },
    ],
  },
  {
    id: "payment", title: "Ödeme (Paddle)", description: "Abonelik ödemeleri. Paddle › Developer tools › Notifications'ta webhook adresi olarak aşağıdaki adresi ekleyin (subscription.* ve transaction.* olayları).", test: "payment",
    links: [{ label: "Webhook adresi", path: "/api/paddle/webhook" }],
    fields: [
      { key: "PADDLE_ENV", label: "Ortam", secret: false, options: ["sandbox", "production"] },
      { key: "PADDLE_API_KEY", label: "API anahtarı", hint: "Developer tools › Authentication", secret: true },
      { key: "PADDLE_CLIENT_TOKEN", label: "İstemci belirteci", hint: "Tarayıcıdaki ödeme penceresi için (test_ / live_)", secret: false },
      { key: "PADDLE_WEBHOOK_SECRET", label: "Webhook gizli anahtarı", hint: "Notification destination oluştururken verilir", secret: true },
      { key: "PADDLE_PRICE_STARTER_MONTHLY", label: "Starter · aylık fiyat kimliği", hint: "pri_…", secret: false, pattern: /^pri_[a-z0-9]+$/ },
      { key: "PADDLE_PRICE_STARTER_YEARLY", label: "Starter · yıllık fiyat kimliği", secret: false, pattern: /^pri_[a-z0-9]+$/ },
      { key: "PADDLE_PRICE_GROWTH_MONTHLY", label: "Growth · aylık fiyat kimliği", secret: false, pattern: /^pri_[a-z0-9]+$/ },
      { key: "PADDLE_PRICE_GROWTH_YEARLY", label: "Growth · yıllık fiyat kimliği", secret: false, pattern: /^pri_[a-z0-9]+$/ },
      { key: "PADDLE_PRICE_PRO_MONTHLY", label: "Pro · aylık fiyat kimliği", secret: false, pattern: /^pri_[a-z0-9]+$/ },
      { key: "PADDLE_PRICE_PRO_YEARLY", label: "Pro · yıllık fiyat kimliği", secret: false, pattern: /^pri_[a-z0-9]+$/ },
      { key: "PADDLE_PRICE_STARTER_BIENNIAL", label: "Starter · 2 yıllık fiyat kimliği", hint: "İsteğe bağlı", secret: false, pattern: /^pri_[a-z0-9]+$/ },
      { key: "PADDLE_PRICE_GROWTH_BIENNIAL", label: "Growth · 2 yıllık fiyat kimliği", hint: "İsteğe bağlı", secret: false, pattern: /^pri_[a-z0-9]+$/ },
      { key: "PADDLE_PRICE_PRO_BIENNIAL", label: "Pro · 2 yıllık fiyat kimliği", hint: "İsteğe bağlı", secret: false, pattern: /^pri_[a-z0-9]+$/ },
      { key: "PADDLE_PRICE_SEAT_MONTHLY", label: "Ek kullanıcı · aylık fiyat kimliği", secret: false, pattern: /^pri_[a-z0-9]+$/ },
      { key: "PADDLE_PRICE_SEAT_YEARLY", label: "Ek kullanıcı · yıllık fiyat kimliği", secret: false, pattern: /^pri_[a-z0-9]+$/ },
      { key: "PADDLE_PRICE_SEAT_BIENNIAL", label: "Ek kullanıcı · 2 yıllık fiyat kimliği", secret: false, pattern: /^pri_[a-z0-9]+$/ },
      { key: "PADDLE_PRICE_BRANCH_MONTHLY", label: "Ek şube · aylık fiyat kimliği", secret: false, pattern: /^pri_[a-z0-9]+$/ },
      { key: "PADDLE_PRICE_BRANCH_YEARLY", label: "Ek şube · yıllık fiyat kimliği", secret: false, pattern: /^pri_[a-z0-9]+$/ },
      { key: "PADDLE_PRICE_BRANCH_BIENNIAL", label: "Ek şube · 2 yıllık fiyat kimliği", secret: false, pattern: /^pri_[a-z0-9]+$/ },
      { key: "PADDLE_PRICE_AI_100", label: "Ek AI yanıt · 100 (tek seferlik)", secret: false, pattern: /^pri_[a-z0-9]+$/ },
      { key: "PADDLE_PRICE_AI_500", label: "Ek AI yanıt · 500 (tek seferlik)", secret: false, pattern: /^pri_[a-z0-9]+$/ },
    ],
  },
  {
    id: "google", title: "Google İşletme Profili", description: "Google Cloud › OAuth istemcisi (Web). Yetkili yönlendirme URI'si olarak aşağıdaki adresi ekleyin; Business Profile API erişimi için Google onayı gerekir.",
    links: [{ label: "OAuth dönüş adresi", path: "/api/integrations/oauth/callback" }],
    fields: [
      { key: "GOOGLE_OAUTH_CLIENT_ID", label: "OAuth istemci kimliği", secret: false },
      { key: "GOOGLE_OAUTH_CLIENT_SECRET", label: "OAuth istemci sırrı", secret: true },
    ],
  },
  {
    id: "trustpilot", title: "Trustpilot", description: "Trustpilot Business › Integrations › API. Yönlendirme adresi olarak OAuth dönüş adresini ekleyin.",
    links: [{ label: "OAuth dönüş adresi", path: "/api/integrations/oauth/callback" }],
    fields: [
      { key: "TRUSTPILOT_API_KEY", label: "API anahtarı", secret: false },
      { key: "TRUSTPILOT_API_SECRET", label: "API sırrı", secret: true },
    ],
  },
  {
    id: "tripadvisor", title: "Tripadvisor", description: "Content API anahtarı (yalnız okuma); anahtar uygulama adresinin alan adına kayıtlı olmalı.", test: "tripadvisor",
    fields: [{ key: "TRIPADVISOR_API_KEY", label: "Content API anahtarı", secret: true }],
  },
  {
    id: "booking", title: "Booking.com", description: "Connectivity iş ortağı makine hesabı (Guest Review API izni). Tesisler Extranet'te Qualytiq'i bağlantı sağlayıcısı olarak yetkilendirir.", test: "booking",
    fields: [
      { key: "BOOKING_CLIENT_ID", label: "Makine hesabı client_id", secret: false },
      { key: "BOOKING_CLIENT_SECRET", label: "Makine hesabı client_secret", secret: true },
    ],
  },
  {
    id: "expedia", title: "Hotels.com (Expedia Group)", description: "Lodging Supply API kimlik bilgileri (reviews kapsamı).", test: "expedia",
    fields: [
      { key: "EXPEDIA_API_KEY", label: "API anahtarı", secret: false },
      { key: "EXPEDIA_API_SECRET", label: "API sırrı", secret: true },
    ],
  },
  {
    id: "turnstile", title: "Site koruması (Cloudflare Turnstile)", description: "İsteğe bağlı: sitedeki canlı deneme ve iletişim formunu botlara karşı korur. Tanımlı değilse yalnız IP başına hız sınırı uygulanır.",
    fields: [
      { key: "TURNSTILE_SITE_KEY", label: "Site anahtarı", hint: "Cloudflare › Turnstile › Widget (0x… ile başlar)", secret: false },
      { key: "TURNSTILE_SECRET_KEY", label: "Gizli anahtar", secret: true },
    ],
  },
  {
    id: "cron", title: "Zamanlanmış işler", description: "Cloudflare Cron Trigger her dakika çalışır. Barındırma cron desteklemiyorsa bir dış zamanlayıcı (ör. cron-job.org) aşağıdaki adresi her 1–5 dakikada “Authorization: Bearer <anahtar>” başlığıyla çağırır.",
    links: [{ label: "Cron adresi", path: "/api/cron" }],
    fields: [{ key: "CRON_SECRET", label: "Cron anahtarı", hint: "En az 24 karakter; Oluştur ile rastgele üretebilirsiniz", secret: true, pattern: /^.{24,}$/ }],
  },
];

const FIELDS = new Map(SERVICE_GROUPS.flatMap((group) => group.fields.map((field) => [field.key, field] as const)));
const mask = (value: string) => (value.length <= 8 ? "••••" : `••••${value.slice(-4)}`);

function requireOwner(ctx: AdminContext) {
  if (ctx.admin.role !== "owner") throw new AdminHttpError(403, "Servis anahtarlarını yalnız Owner rolü değiştirebilir.");
}

async function listServices(ctx: AdminContext) {
  const base = await appUrl(requestOrigin());
  const groups = await Promise.all(SERVICE_GROUPS.map(async (group) => ({
    id: group.id, title: group.title, description: group.description, test: group.test ?? null,
    links: (group.links ?? []).map((link) => ({ label: link.label, url: `${base}${link.path}` })),
    fields: await Promise.all(group.fields.map(async (field) => {
      const source = await secretSource(field.key);
      const value = source ? await readSecret(field.key) : undefined;
      return { key: field.key, label: field.label, hint: field.hint ?? null, secret: field.secret, options: field.options ?? null, placeholder: field.placeholder ?? null, source, value: value ? (field.secret ? mask(value) : value) : null };
    })),
  })));
  const appSecret = await secretSource("APP_SECRET");
  return { groups, appSecret, canEdit: ctx.admin.role === "owner" };
}

/** Değerleri kaydeder: boş metin değeri siler (ortam değişkeni varsa o geçerli kalır). */
async function saveServices(ctx: AdminContext, { body }: Input) {
  requireOwner(ctx);
  const values = (body.values && typeof body.values === "object" ? body.values : {}) as Record<string, unknown>;
  const changed: string[] = [];
  for (const [key, raw] of Object.entries(values)) {
    const field = FIELDS.get(key);
    if (!field) throw bad(`Bilinmeyen alan: ${key}`);
    const value = typeof raw === "string" ? raw.trim() : "";
    if (!value) {
      // Panelde kayıtlı değer yoksa silinecek bir şey yok; denetim kaydına yanlış "silindi" yazılmasın.
      if (!(await first(ctx, "SELECT key FROM platform_secrets WHERE key = ?", key))) continue;
      await run(ctx, "DELETE FROM platform_secrets WHERE key = ?", key);
      changed.push(`${key} silindi`);
      continue;
    }
    if (value.length > 4000) throw bad(`${field.label} çok uzun.`);
    if (field.options && !field.options.includes(value)) throw bad(`${field.label} geçersiz.`);
    if (field.pattern && !field.pattern.test(value)) throw bad(`${field.label} biçimi geçersiz.`);
    const stored = field.secret ? await encryptSecret(value) : value;
    await run(ctx, "INSERT INTO platform_secrets (key, value, updated_at, updated_by) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by", key, stored, nowIso(), ctx.admin.email);
    changed.push(`${key} ${field.secret ? "güncellendi" : `= ${value.slice(0, 80)}`}`);
  }
  invalidateSecretCache();
  if (changed.length) await audit(ctx, "settings.services", "system", null, `Servis ayarları: ${changed.join(", ")}`);
  return { ok: true, message: changed.length ? "Servis ayarları kaydedildi." : "Değişiklik yok." };
}

const ok = (message: string) => ({ ok: true, message });
async function probe(url: string, init: RequestInit, label: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000), ...init });
  if (!response.ok) throw new AdminHttpError(502, `${label} bağlantısı başarısız (HTTP ${response.status}): ${(await response.text()).replace(/\s+/g, " ").slice(0, 200)}`);
  return response;
}
const need = async (name: string) => {
  const value = await readSecret(name);
  if (!value) throw bad(`${name} tanımlı değil.`);
  return value;
};

/** Bağlantı testi: gerçek API'ye hafif bir istek atar (ödeme, e-posta gibi yan etkisi olmayan uçlar). */
async function testService(ctx: AdminContext, { params }: Input) {
  switch (params.id) {
    case "ai": {
      await probe("https://openrouter.ai/api/v1/key", { headers: { authorization: `Bearer ${await need("OPENROUTER_API_KEY")}` } }, "OpenRouter");
      return ok("OpenRouter anahtarı geçerli.");
    }
    case "email": {
      const result = await sendEmail(ctx.d1, { to: ctx.admin.email, subject: "Qualytiq e-posta testi", text: "Bu e-posta /admin › Ayarlar › Servisler ekranındaki bağlantı testidir. E-posta servisi çalışıyor.", template: "test:services" });
      if (!result.sent) throw new AdminHttpError(502, `E-posta gönderilemedi: ${result.error ?? "bilinmeyen hata"}`);
      return ok(`Test e-postası ${ctx.admin.email} adresine gönderildi.`);
    }
    case "payment": {
      const base = (await readSecret("PADDLE_ENV")) === "production" ? "https://api.paddle.com" : "https://sandbox-api.paddle.com";
      await probe(`${base}/event-types`, { headers: { authorization: `Bearer ${await need("PADDLE_API_KEY")}` } }, "Paddle");
      const missing = ["STARTER", "GROWTH", "PRO"].flatMap((plan) => ["MONTHLY", "YEARLY"].map((cycle) => `PADDLE_PRICE_${plan}_${cycle}`));
      const absent: string[] = [];
      for (const key of missing) if (!(await readSecret(key))) absent.push(key);
      return ok(`Paddle API anahtarı geçerli${absent.length ? `; eksik fiyat kimlikleri: ${absent.length}` : ""}${(await readSecret("PADDLE_WEBHOOK_SECRET")) ? "" : "; webhook gizli anahtarı eksik"}.`);
    }
    case "tripadvisor": {
      await probe(`https://api.content.tripadvisor.com/api/v1/location/search?searchQuery=Istanbul&language=tr&key=${encodeURIComponent(await need("TRIPADVISOR_API_KEY"))}`, { headers: { referer: await appUrl(requestOrigin()) } }, "Tripadvisor");
      return ok("Tripadvisor anahtarı geçerli.");
    }
    case "booking": {
      await probe("https://connectivity-authentication.booking.com/token-based-authentication/exchange", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_id: await need("BOOKING_CLIENT_ID"), client_secret: await need("BOOKING_CLIENT_SECRET") }) }, "Booking.com");
      return ok("Booking.com makine hesabı doğrulandı.");
    }
    case "expedia": {
      await probe("https://api.expediagroup.com/identity/oauth2/v3/token", { method: "POST", headers: { authorization: `Basic ${btoa(`${await need("EXPEDIA_API_KEY")}:${await need("EXPEDIA_API_SECRET")}`)}`, "content-type": "application/x-www-form-urlencoded" }, body: "grant_type=client_credentials" }, "Expedia");
      return ok("Expedia kimlik bilgileri doğrulandı.");
    }
    default:
      throw bad("Bu servis için test yok.");
  }
}

/** Rastgele anahtar üretir (ör. CRON_SECRET); kaydetmez. */
async function generateSecret() {
  return { value: randomToken(24) };
}

/** Yayına hazırlık listesi: zorunlu ve önerilen ayarların durumu. */
async function readiness() {
  const check = async (key: string) => Boolean(await envSecret(key)) || Boolean(await readSecret(key));
  const items = [
    { label: "Uygulama adresi (APP_URL)", ok: await check("APP_URL"), required: true },
    { label: "Uygulama sırrı ortam değişkeninde (APP_SECRET)", ok: Boolean(await envSecret("APP_SECRET")), required: false },
    { label: "Yanıt motoru (OPENROUTER_API_KEY)", ok: await check("OPENROUTER_API_KEY"), required: true },
    { label: "E-posta (RESEND_API_KEY)", ok: await check("RESEND_API_KEY"), required: true },
    { label: "Ödeme (PADDLE_API_KEY + webhook)", ok: (await check("PADDLE_API_KEY")) && (await check("PADDLE_WEBHOOK_SECRET")), required: true },
    { label: "En az bir platform bağlantısı (Google veya diğer)", ok: (await check("GOOGLE_OAUTH_CLIENT_SECRET")) || (await check("TRUSTPILOT_API_SECRET")) || (await check("TRIPADVISOR_API_KEY")) || (await check("BOOKING_CLIENT_SECRET")) || (await check("EXPEDIA_API_SECRET")), required: true },
    { label: "Zamanlayıcı yedeği (CRON_SECRET)", ok: await check("CRON_SECRET"), required: false },
  ];
  return { items };
}

export const SECRET_ROUTES: Route[] = [
  { method: "GET", path: "services", permission: "settings.read", handler: listServices },
  { method: "PATCH", path: "services", permission: "settings.write", handler: saveServices },
  { method: "POST", path: "services/:id/test", permission: "settings.write", handler: testService },
  { method: "POST", path: "services/generate", permission: "settings.write", handler: generateSecret },
  { method: "GET", path: "services/readiness", permission: "settings.read", handler: readiness },
];
