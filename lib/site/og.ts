import type { Metadata } from "next";

/*
 * Sayfa başına Open Graph kapakları (2026-12-06, plan 5.3). Kapaklar 1200 × 630 PNG'dir: `app/og/[slug]` kart sayfası ilgili
 * sayfanın düz vektör hero sahnesini çizer, `npm run og` (scripts/generate-og.mjs) çalışan sunucudan ekran görüntüsünü
 * `public/og/<slug>.png` dosyasına yazar. Metin değişirse kapakları yeniden üretin.
 */

export type OgScene = "features" | "ai" | "analytics" | "integration" | "security" | "standard" | "trial" | "about" | "contact" | "field";
export type OgCard = { eyebrow: string; title: string; scene: OgScene };

export const OG_CARDS: Record<string, OgCard> = {
  home: { eyebrow: "Yorum yönetimi + Qualytiq AI", title: "Bütün yorumlarınız tek panelde. Karar sizindir.", scene: "features" },
  ozellikler: { eyebrow: "Özellikler", title: "Tek kuyruk, onaylı AI yanıtlar, ekip ve analiz", scene: "features" },
  "qualytiq-ai": { eyebrow: "Qualytiq AI", title: "Okur, riski tartar, markanızın sesiyle yazar", scene: "ai" },
  "analiz-ve-raporlar": { eyebrow: "Analiz ve raporlar", title: "Puanınız neden değişiyor, kanıt yorumlarıyla", scene: "analytics" },
  entegrasyonlar: { eyebrow: "Entegrasyonlar", title: "Beş platform, tek bağlantı ekranı", scene: "integration" },
  guvenlik: { eyebrow: "Güvenlik ve gizlilik", title: "Riskli yorum hiçbir modda otomatik çıkmaz", scene: "security" },
  "yanit-standardi": { eyebrow: "Yanıt standardı", title: "230 kural: ne yazar, ne asla yazmaz", scene: "standard" },
  fiyatlandirma: { eyebrow: "Fiyatlandırma", title: "14 gün kartsız deneme, sade paketler", scene: "trial" },
  hakkimizda: { eyebrow: "Hakkımızda", title: "Yapay zekâ yardımcıdır, karar işletmenindir", scene: "about" },
  iletisim: { eyebrow: "İletişim", title: "Paketler, Enterprise ve iş ortaklığı için yazın", scene: "contact" },
  sektorler: { eyebrow: "Çözümler", title: "Her işletmenin riski farklı. Kuralları da öyle.", scene: "field" },
};

/** Sayfanın Open Graph ve Twitter alanları (kök layout'taki genel kapağın yerine sayfanın kendi kapağı). */
export function socialMetadata(slug: keyof typeof OG_CARDS, title: string, description: string): Pick<Metadata, "openGraph" | "twitter"> {
  const image = { url: `/og/${slug}.png`, width: 1200, height: 630, alt: `${OG_CARDS[slug].eyebrow} — Qualytiq` };
  return {
    openGraph: { title, description, siteName: "Qualytiq", locale: "tr_TR", type: "website", images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
  };
}
