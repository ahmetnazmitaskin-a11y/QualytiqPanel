/*
 * Güvenlik başlıkları (next.config.ts › headers; bütün yanıtlar). İzin verilen dış kaynaklar yalnız ödeme penceresi
 * (Paddle) ve bot doğrulaması (Cloudflare Turnstile). Satır içi betik izni, sunucu bileşenlerinin akış verisi için gereklidir;
 * buna karşın dış betik kaynağı, eklenti (object), base etiketi, form hedefi ve başka sitede çerçevelenme kapalıdır
 * (yalnız aynı köken çerçeveleyebilir; /admin oturum kaydı oynatıcısı için).
 * CSP yalnız üretimde gönderilir: geliştirme sunucusunun canlı yenilemesi (WebSocket, eval) bozulmasın.
 */

const PADDLE = "https://*.paddle.com";
const TURNSTILE = "https://challenges.cloudflare.com";

export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${TURNSTILE} ${PADDLE}`,
  `style-src 'self' 'unsafe-inline' ${PADDLE}`,
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self' ${TURNSTILE} ${PADDLE}`,
  `frame-src 'self' ${TURNSTILE} ${PADDLE}`,
  "worker-src 'self' blob:",
  "media-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  // Yalnız kendi sitemiz çerçeveleyebilir: /admin › Oturum kayıtları oynatıcısı site sayfasını aynı kökenden açar.
  "frame-ancestors 'self'",
  // HTTP üzerinden yanlışlıkla eklenen alt kaynaklar HTTPS'e yükseltilir.
  "upgrade-insecure-requests",
].join("; ");

export function securityHeaders(production: boolean) {
  const headers = [
    { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "SAMEORIGIN" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), usb=(), payment=(self \"https://*.paddle.com\"), interest-cohort=()" },
    // Paddle ödeme ve platform OAuth pencereleri açılır pencere olarak çalışabilsin.
    { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
    { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
  ];
  if (production) headers.push({ key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY });
  return headers;
}
