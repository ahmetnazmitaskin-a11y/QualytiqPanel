import type { Metadata } from "next";
import { localizeMetadata } from "@/lib/site/i18n/metadata";
import { socialMetadata } from "@/lib/site/og";
import { ArrowRight } from "@/app/components/site/icons";
import { Button } from "@/components/ui/button";
import { InkFeature, PageHero, Window } from "../components/site/primitives";
import { SecurityScene, DecisionScene } from "../components/site/illustrations";
import { RiskGate } from "../components/site/risk-gate";
import { Guarantees, KvkkSection, TestSection } from "../components/site/trust-sections";
import { ClosingBand, HomeFaq } from "../components/site/home";
import { SiteShell } from "../components/site/site-shell";
import site from "../components/site/site.module.css";

const TITLE = "Güvenlik: insan onayı, risk kilidi ve KVKK — Qualytiq";
const DESCRIPTION = "Her yanıt varsayılan olarak onayınıza gelir; riskli yorumlar hiçbir modda otomatik yayınlanmaz. Şifreli belirteçler, iki adımlı doğrulama ve KVKK hakları.";

const METADATA: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/guvenlik" },
  ...socialMetadata("guvenlik", TITLE, DESCRIPTION),
};

/** Başlık seçili dilde sayfanın adıdır (lib/site/i18n/metadata.ts). */
export function generateMetadata() {
  return localizeMetadata("guvenlik", METADATA);
}

/*
 * Güvenlik ve gizlilik (2026-12-05, sıfırdan; ana sayfa + Qualytiq AI teması): açık hero + kalkan çizimi → on güvence
 * (renkli kartlar) → risk kapısı (ana sayfa bileşeni) → iç test → KVKK → SSS (Güvenlik ve veri) → kapanış.
 */
export default function SecurityPage() {
  return (
    <SiteShell>
      <PageHero tone="split" art={<SecurityScene />} eyebrow="Güvenlik ve gizlilik" title={<>Markanızın adına konuşan bir sisteme <em>güvenmeniz için</em></>} lead="Hız için değil, güven için tasarlandı: varsayılan yol insan onayı, kritik riskte kural kodda, her karar kayıtta.">
        <div className={site.heroActions}>
          <Button asChild><a href="/signup">Ücretsiz başlayın<ArrowRight size={16} aria-hidden="true" /></a></Button>
          <Button asChild variant="outline"><a href="/yanit-standardi">Yanıt standardını okuyun</a></Button>
        </div>
      </PageHero>
      <Window>
        <Guarantees />
        <InkFeature id="human-title" eyebrow="Son karar" art={<DecisionScene />} reverse title="Markanızın adına hiçbir şey habersiz yayınlanmaz" lead="Yayın yetkisi her zaman sizdedir; her kararın gerekçesi yorumun yanında yazar." />
        <RiskGate />
        <TestSection />
        <KvkkSection />
        <HomeFaq title="Güvenlik soruları" groups={["Güvenlik ve veri"]} />
        <ClosingBand title={["Kontrol her zaman", "sizde"]} />
      </Window>
    </SiteShell>
  );
}
