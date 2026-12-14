import type { Metadata } from "next";
import { localizeMetadata } from "@/lib/site/i18n/metadata";
import { socialMetadata } from "@/lib/site/og";
import { ArrowRight } from "@/app/components/site/icons";
import { Button } from "@/components/ui/button";
import { InkFeature, PageHero, Window } from "../components/site/primitives";
import { AnalyticsScene, FieldScene } from "../components/site/illustrations";
import { BranchSection, ReportSection, RivalSection, ScoreSection, TopicSection } from "../components/site/product-sections";
import { ClosingBand } from "../components/site/home";
import { SiteShell } from "../components/site/site-shell";
import site from "../components/site/site.module.css";

const TITLE = "Analiz ve raporlar: puan, konu, şube ve rakip — Qualytiq";
const DESCRIPTION = "Puan ve yanıt performansı, konu ve duygu analizi, şube karşılaştırması, rakip itibar analizi, A4 PDF raporlar ve e-postayla otomatik raporlar.";

const METADATA: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/analiz-ve-raporlar" },
  ...socialMetadata("analiz-ve-raporlar", TITLE, DESCRIPTION),
};

/** Başlık seçili dilde sayfanın adıdır (lib/site/i18n/metadata.ts). */
export function generateMetadata() {
  return localizeMetadata("analiz-ve-raporlar", METADATA);
}

/*
 * Analiz ve raporlar (2026-12-05, sıfırdan; ana sayfa + Qualytiq AI teması): açık hero + trend çizimi → puan ve yanıt
 * performansı (dönem sekmeleri) → konu ve duygu (ana sayfanın 3B puan sahnesi) → şube karşılaştırması → rakip analizi →
 * raporlar → paket matrisi → kapanış. İçerik ANALYTICS'ten; bütün rakamlar temsilîdir.
 */
export default function AnalyticsPage() {
  return (
    <SiteShell>
      <PageHero tone="split" art={<AnalyticsScene />} eyebrow="Analiz ve raporlar" title={<>Puanınız neden değişiyor, <em>kanıtıyla görün</em></>} lead="Qualytiq yorumları konu, şube ve dönem bazında okur; neyin neden değiştiğini ve ne yapmanız gerektiğini kanıt yorumlarıyla gösterir.">
        <div className={site.heroActions}>
          <Button asChild><a href="/signup">Ücretsiz başlayın<ArrowRight size={16} aria-hidden="true" /></a></Button>
          <Button asChild variant="outline"><a href="/fiyatlandirma">Paketleri karşılaştırın</a></Button>
        </div>
      </PageHero>
      <Window>
        <ScoreSection />
        <TopicSection />
        <BranchSection />
        <InkFeature id="field-title" eyebrow="Sahadan masaya" art={<FieldScene />} reverse title="Yorumdaki sorun, ilgili ekibin önüne gelsin" lead="Resepsiyon, mutfak ya da teslimat: puanı düşüren konu, kanıt yorumlarıyla birlikte ilgili ekibe gelir." />
        <RivalSection />
        <ReportSection />
        <ClosingBand />
      </Window>
    </SiteShell>
  );
}
