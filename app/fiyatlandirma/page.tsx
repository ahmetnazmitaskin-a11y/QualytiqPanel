import type { Metadata } from "next";
import { localizeMetadata } from "@/lib/site/i18n/metadata";
import { socialMetadata } from "@/lib/site/og";
import { ArrowRight } from "@/app/components/site/icons";
import { Button } from "@/components/ui/button";
import { InkFeature, PageHero, SectionHead, Window } from "../components/site/primitives";
import { TrialScene } from "../components/site/illustrations";
import { EnterpriseBand, PlanCards, PricingPromises } from "../components/site/pricing-sections";
import { PlanComparison } from "../components/site/sections";
import { ClosingBand, HomeFaq } from "../components/site/home";
import { SiteShell } from "../components/site/site-shell";
import site from "../components/site/site.module.css";
import { JsonLd } from "../components/site/json-ld";
import { FAQ } from "@/lib/site/content";
import { breadcrumbLd, faqPageLd, softwareApplicationLd } from "@/lib/site/structured-data";

/* Sayfada görünen SSS maddeleri: HomeFaq "Paketler ve ödeme" grubunun ilk beşi (bileşenin varsayılan sınırı). */
const PRICING_FAQ = (FAQ.find((group) => group.group === "Paketler ve ödeme")?.items ?? []).slice(0, 5);

const TITLE = "Fiyatlandırma: Starter, Growth, Pro ve Enterprise — Qualytiq";
const DESCRIPTION = "14 gün ve 10 AI yanıtıyla kartsız deneme. Starter 19,90 USD, Growth 39,90 USD, Pro 59,90 USD aylık; yıllık ödemede 2 ay hediye. Enterprise için teklif alın.";

const METADATA: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/fiyatlandirma" },
  ...socialMetadata("fiyatlandirma", TITLE, DESCRIPTION),
};

/** Başlık seçili dilde sayfanın adıdır (lib/site/i18n/metadata.ts). */
export function generateMetadata() {
  return localizeMetadata("fiyatlandirma", METADATA);
}

/*
 * Fiyatlandırma (2026-12-05, sıfırdan; ana sayfa + Qualytiq AI teması): açık hero + paket çizimi → dört paket (dönem seçici,
 * En kapsamlı renkli kart) → her pakette aynı güvence + ödeme ve fatura → paketler yan yana (beyaz pencerede tablo) →
 * Enterprise (renkli kart) → fatura ve paket soruları → kapanış.
 */
export default function PricingPage() {
  return (
    <SiteShell>
      <JsonLd nodes={[softwareApplicationLd(), faqPageLd(PRICING_FAQ), breadcrumbLd([{ name: "Ana sayfa", path: "/" }, { name: "Fiyatlandırma", path: "/fiyatlandirma" }])]} />
      <PageHero center facts={[{ value: "14 gün", label: "ücretsiz deneme" }, { value: "10", label: "AI yanıtı denemede" }, { value: "Kartsız", label: "başlarsınız" }]} eyebrow="Fiyatlandırma" title={<>Sürprizsiz fiyat, <em>her pakette aynı güvence</em></>} lead="Qualytiq AI, risk kilidi ve insan onayı her pakette vardır.">
        <div className={site.heroActions}>
          <Button asChild><a href="/signup">Ücretsiz başlayın<ArrowRight size={16} aria-hidden="true" /></a></Button>
          <Button asChild variant="outline"><a href="#compare-title">Paketleri karşılaştırın</a></Button>
        </div>
      </PageHero>
      <Window>
        <PlanCards />
        <PricingPromises />
        <InkFeature id="trial-title" eyebrow="Ücretsiz deneme" art={<TrialScene />} title="Önce kendi yorumlarınızda görün" lead="Denemeyi gerçek yorumlarınızla yaparsınız." points={["14 gün ve 10 AI yanıtı, hangisi önce dolarsa", "Deneme bitince hesabınız kendiliğinden ücretli olmaz"]} />
        <section className={site.section} aria-labelledby="compare-title" style={{ paddingTop: 0 }}>
          <div className={site.container}>
            <SectionHead id="compare-title" eyebrow="Karşılaştırma" title="Paketler yan yana" lead="Tablo panelin fatura ekranındaki karşılaştırmayla aynı kaynaktan gelir." />
            <PlanComparison />
          </div>
        </section>
        <EnterpriseBand />
        <HomeFaq title="Fatura ve paket soruları" groups={["Paketler ve ödeme"]} />
        <ClosingBand title={["Önce deneyin,", "sonra karar verin"]} lead="" />
      </Window>
    </SiteShell>
  );
}
