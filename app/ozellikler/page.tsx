import type { Metadata } from "next";
import { localizeMetadata } from "@/lib/site/i18n/metadata";
import { socialMetadata } from "@/lib/site/og";
import { ArrowRight } from "@/app/components/site/icons";
import { Button } from "@/components/ui/button";
import { InkFeature, PageHero, Window } from "../components/site/primitives";
import { FeaturesScene, ApprovalScene } from "../components/site/illustrations";
import { CoreFeatures, InsightSection, RulesSection } from "../components/site/product-sections";
import { ClosingBand } from "../components/site/home";
import { SiteShell } from "../components/site/site-shell";
import site from "../components/site/site.module.css";

const TITLE = "Özellikler: yorum kuyruğu, AI yanıt, risk ve ekip — Qualytiq";
const DESCRIPTION = "Tek yorum kuyruğu, onaylı AI yanıtlar, kontrollü otomatik yayın, Risk & Kalite, AI İçgörüler, marka tonu ve bilgi bankası, ekip rolleri ve bildirimler.";

const METADATA: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/ozellikler" },
  ...socialMetadata("ozellikler", TITLE, DESCRIPTION),
};

/** Başlık seçili dilde sayfanın adıdır (lib/site/i18n/metadata.ts). */
export function generateMetadata() {
  return localizeMetadata("ozellikler", METADATA);
}

/*
 * Özellikler (2026-12-05, sıfırdan; ana sayfa + Qualytiq AI teması): açık hero + kuyruk çizimi → kuyruktan yayına sekmeli
 * tanıtım (kuyruk, AI yanıtlar, otomatik yayın, risk) → neden–kanıt–öneri → marka / ekip / bildirim kartları → paket matrisi →
 * SSS → kapanış. İçerik FEATURES'tan gelir.
 */
export default function FeaturesPage() {
  return (
    <SiteShell>
      <PageHero tone="stage" art={<FeaturesScene />} eyebrow="Özellikler" title={<>Yorum yönetiminin <em>bütün işi</em>, tek çalışma alanında</>} lead="Qualytiq yorumları toplar, Qualytiq AI yanıtı yazar, ekibiniz onaylar.">
        <div className={site.heroActions}>
          <Button asChild><a href="/signup">Ücretsiz başlayın<ArrowRight size={16} aria-hidden="true" /></a></Button>
          <Button asChild variant="outline"><a href="/qualytiq-ai">Qualytiq AI’ı tanıyın</a></Button>
        </div>
      </PageHero>
      <Window>
        <CoreFeatures />
        <InkFeature id="approval-title" eyebrow="İnsan onayı" art={<ApprovalScene />} title="Taslağı Qualytiq AI yazar, son sözü ekibiniz söyler" lead="Yanıtlar varsayılan olarak onayınıza gelir; her kararın gerekçesi yorumun yanında yazar." />
        <InsightSection />
        <RulesSection />
        <ClosingBand />
      </Window>
    </SiteShell>
  );
}
