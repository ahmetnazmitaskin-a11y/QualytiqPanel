import { plans } from "@/lib/demo/operations-demo";
import { SITE_URL } from "@/lib/site/url";

/*
 * Tanıtım sitesinin yapılandırılmış verisi (schema.org JSON-LD, 2026-12-06, plan 5.2). Yalnız sayfada görünen, doğrulanabilir
 * bilgiler yazılır: şirket adı ve logosu, ürün ve paket fiyatları (`plans`), sayfadaki SSS maddeleri, gezinti yolu.
 * Puan, yorum sayısı ya da müşteri rozeti gibi alanlar bilerek yoktur (uydurma kanıt politikası).
 */

const abs = (path: string) => new URL(path, SITE_URL).toString();

type JsonLdNode = Record<string, unknown>;

export function organizationLd(): JsonLdNode {
  return {
    "@type": "Organization",
    "@id": abs("/#organization"),
    name: "Qualytiq",
    url: abs("/"),
    logo: abs("/brand/logo/icon/png/256x256/icon-master.png"),
  };
}

/** Ürün ve standart paketler (fiyatı teklifle belirlenen Enterprise ve ücretsiz deneme dışarıda; fiyatlar USD, aylık). */
export function softwareApplicationLd(): JsonLdNode {
  const priced = plans.filter((plan) => plan.monthly > 0);
  return {
    "@type": "SoftwareApplication",
    name: "Qualytiq",
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    url: abs("/"),
    description: "Google, Trustpilot, Tripadvisor, Booking.com ve Hotels.com yorumlarını tek panelde toplayan yorum yönetimi; Qualytiq AI yanıt taslağını yazar, yayın kararı işletmenindir.",
    publisher: { "@id": abs("/#organization") },
    offers: priced.map((plan) => ({
      "@type": "Offer",
      name: plan.name,
      price: plan.monthly.toFixed(2),
      priceCurrency: "USD",
      url: abs("/fiyatlandirma"),
    })),
  };
}

export function faqPageLd(items: { q: string; a: string }[]): JsonLdNode {
  return {
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({ "@type": "Question", name: item.q, acceptedAnswer: { "@type": "Answer", text: item.a } })),
  };
}

export function breadcrumbLd(trail: { name: string; path: string }[]): JsonLdNode {
  return {
    "@type": "BreadcrumbList",
    itemListElement: trail.map((step, index) => ({ "@type": "ListItem", position: index + 1, name: step.name, item: abs(step.path) })),
  };
}

/** Yardım rehberi: başlık, özet ve yayıncı (tarih alanı yok; rehberler tek bir güncelleme tarihi taşır). */
export function articleLd(article: { title: string; summary: string; path: string }): JsonLdNode {
  return {
    "@type": "TechArticle",
    headline: article.title,
    description: article.summary,
    url: abs(article.path),
    inLanguage: "tr-TR",
    publisher: { "@id": abs("/#organization") },
    isPartOf: { "@type": "WebSite", name: "Qualytiq Yardım Merkezi", url: abs("/help") },
  };
}

/** Birden çok düğümü tek `@graph` içinde, `</script>` kaçışıyla dizgiye çevirir. */
export function serializeLd(nodes: JsonLdNode[]): string {
  return JSON.stringify({ "@context": "https://schema.org", "@graph": nodes }).replace(/</g, "\\u003c");
}
