import type { Metadata } from "next";
import { localizeMetadata } from "@/lib/site/i18n/metadata";
import { socialMetadata } from "@/lib/site/og";
import { ArrowRight } from "@/app/components/site/icons";
import { Button } from "@/components/ui/button";
import { PageHero, Window } from "../components/site/primitives";
import { StandardScene } from "../components/site/illustrations";
import { NeverSection, PublishStates, StandardSections } from "../components/site/trust-sections";
import { ClosingBand } from "../components/site/home";
import { SiteShell } from "../components/site/site-shell";
import site from "../components/site/site.module.css";

const TITLE = "Yanıt standardı: AI neyi yazar, neyi asla yazmaz — Qualytiq";
const DESCRIPTION = "Qualytiq AI'ın uyduğu 230 kurallık yanıt standardının açık özeti: 23 bölüm, altı yayın durumu, asla otomatik yayınlanmayan yorumlar ve yasaklar.";

const METADATA: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/yanit-standardi" },
  ...socialMetadata("yanit-standardi", TITLE, DESCRIPTION),
};

/** Başlık seçili dilde sayfanın adıdır (lib/site/i18n/metadata.ts). */
export function generateMetadata() {
  return localizeMetadata("yanit-standardi", METADATA);
}

/*
 * Yanıt standardı (2026-12-05, sıfırdan; ana sayfa + Qualytiq AI teması): açık hero + kural belgesi çizimi → 23 bölüm (beyaz
 * pencere) → altı yayın durumu (renkli kartlar) → risk kilidi ve asla yapılmayacaklar (renkli kartlar) → kapanış.
 */
export default function ResponseStandardPage() {
  return (
    <SiteShell>
      <PageHero tone="sheet" art={<StandardScene />} eyebrow="Yanıt standardı" title={<>Kurallar gizli değil. <em>İşte hepsinin özeti.</em></>} lead="Qualytiq AI 230 kurala göre çalışır: ne zaman yazacağı, ne zaman susacağı, hangi cümleyi asla kurmayacağı. Kritik kurallar kodla uygulanır.">
        <div className={site.heroActions}>
          <Button asChild><a href="/signup">Ücretsiz başlayın<ArrowRight size={16} aria-hidden="true" /></a></Button>
          <Button asChild variant="outline"><a href="/qualytiq-ai">Motoru tanıyın</a></Button>
        </div>
      </PageHero>
      <Window>
        <StandardSections />
        <PublishStates />
        <NeverSection />
        <ClosingBand title={["Kuralları kendi", "yorumlarınızda görün"]} />
      </Window>
    </SiteShell>
  );
}
