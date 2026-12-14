import type { Metadata } from "next";
import { localizeMetadata } from "@/lib/site/i18n/metadata";
import { socialMetadata } from "@/lib/site/og";
import { ArrowRight } from "@/app/components/site/icons";
import { Button } from "@/components/ui/button";
import { InkFeature, PageHero, SectionHead, Window } from "../components/site/primitives";
import { IntegrationScene, PublishScene } from "../components/site/illustrations";
import { PlatformGrid } from "../components/site/sections";
import { ConnectSteps, MorePlatforms } from "../components/site/trust-sections";
import { ClosingBand } from "../components/site/home";
import { SiteShell } from "../components/site/site-shell";
import site from "../components/site/site.module.css";

const TITLE = "Entegrasyonlar: Google, Booking.com ve 3 platform — Qualytiq";
const DESCRIPTION = "Google İşletme Profili, Trustpilot, Tripadvisor, Booking.com ve Hotels.com yorumları tek kuyrukta. Her platformun yanıt yayınlama kuralı açıkça gösterilir.";

const METADATA: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/entegrasyonlar" },
  ...socialMetadata("entegrasyonlar", TITLE, DESCRIPTION),
};

/** Başlık seçili dilde sayfanın adıdır (lib/site/i18n/metadata.ts). */
export function generateMetadata() {
  return localizeMetadata("entegrasyonlar", METADATA);
}

/*
 * Entegrasyonlar (2026-12-05, sıfırdan; ana sayfa + Qualytiq AI teması): açık hero + bağlantı çizimi → beş platform
 * (PlatformGrid) → platform sekmeli bağlantı/okuma/yayın kartı → üç adımda bağlantı → talep üzerine / planlanan (renkli
 * kartlar) → kapanış. Metinler INTEGRATION_DETAILS ve REVIEW_PLATFORMS'tan.
 */
export default function IntegrationsPage() {
  return (
    <SiteShell>
      <PageHero tone="stage" art={<IntegrationScene />} eyebrow="Entegrasyonlar" title={<>Yorum nerede yazılırsa yazılsın, <em>tek kuyrukta</em></>} lead="Bir kez bağlayın; yeni yorumlar kendiliğinden gelir. Her platformun yanıt kuralını Qualytiq size açıkça söyler.">
        <div className={site.heroActions}>
          <Button asChild><a href="/signup">Ücretsiz başlayın<ArrowRight size={16} aria-hidden="true" /></a></Button>
          <Button asChild variant="outline"><a href="/iletisim?konu=entegrasyon">Entegrasyon talep edin</a></Button>
        </div>
      </PageHero>
      <Window>
        <section className={site.section} aria-labelledby="platforms-title">
          <div className={site.container}>
            <SectionHead id="platforms-title" title="Beş platform, tek kuyruk" lead="Bağlı her platformun yorumları aynı listeye düşer." />
            <PlatformGrid framed />
          </div>
        </section>
        <InkFeature id="publish-title" eyebrow="Yanıt nasıl yayınlanır" art={<PublishScene />} title="Her platformun kuralı farklı; Qualytiq hepsini bilir" lead="Onayladığınız yanıt, platformun izin verdiği yoldan yayına çıkar. Hangi yanıtın nerede beklediğini kuyrukta görürsünüz." />
        <ConnectSteps />
        <MorePlatforms />
        <ClosingBand title={["İlk platformunuzu", "bugün bağlayın"]} lead="Google bağlantısı birkaç dakika sürer." />
      </Window>
    </SiteShell>
  );
}
