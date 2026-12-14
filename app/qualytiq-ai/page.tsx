import type { Metadata } from "next";
import { localizeMetadata } from "@/lib/site/i18n/metadata";
import { socialMetadata } from "@/lib/site/og";
import { ArrowRight } from "@/app/components/site/icons";
import { Button } from "@/components/ui/button";
import { PageHero, Window } from "../components/site/primitives";
import { AiScene } from "../components/site/illustrations";
import { DemoSection } from "../components/site/reply-demo";
import { AiPlatformsSection, CompareSection, PathsSection, ReasonSection, RemovalSection, SetupSection, VoiceSection } from "../components/site/ai-sections";
import { EngineStack } from "../components/site/engine-stack";
import { ClosingBand } from "../components/site/home";
import { BacklogSection } from "../components/site/backlog-section";
import { SiteShell } from "../components/site/site-shell";
import site from "../components/site/site.module.css";

const TITLE = "Qualytiq AI: yanıt motoru nasıl çalışır — Qualytiq";
const DESCRIPTION = "Qualytiq AI her yorumu sekiz adımda okur, riskini tartar, markanızın sesiyle yazar ve bağımsız denetler. Kritik risk kodla durur; karar sizindir.";

const METADATA: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/qualytiq-ai" },
  ...socialMetadata("qualytiq-ai", TITLE, DESCRIPTION),
};

/** Başlık seçili dilde sayfanın adıdır (lib/site/i18n/metadata.ts). */
export function generateMetadata() {
  return localizeMetadata("qualytiq-ai", METADATA);
}

export default function QualytiqAiPage() {
  return (
    <SiteShell>
      <PageHero tone="split" art={<AiScene />} eyebrow="Qualytiq AI" title={<>Önce düşünen, <em>sonra yazan</em> bir yanıt motoru</>} lead="Okur, riskini tartar, sizin sesinizle yazar, bağımsız denetler. Emin değilse karar sizin.">
        <div className={site.heroActions}>
          <Button asChild><a href="/signup">Ücretsiz başlayın<ArrowRight size={16} aria-hidden="true" /></a></Button>
          <Button asChild variant="outline"><a href="#dene">Motoru canlı deneyin</a></Button>
        </div>
      </PageHero>
      <Window>
        <BacklogSection />

        <EngineStack visual="story" eyebrow="Qualytiq AI nasıl çalışır" title="Sekiz adım, üç bağımsız denetim" lead="Altı yapay zekâ adımı ve iki kod kilidi; üç bağımsız denetim aynı yanıtı ayrı ayrı okur. Şüphe kalırsa yanıt dışarı çıkmaz, onayınıza gelir." />
        <CompareSection />
        <PathsSection />

        <VoiceSection />
        <ReasonSection />
        <RemovalSection />

        <AiPlatformsSection />
        <DemoSection />
        <SetupSection />

        <ClosingBand title={["Kendi yorumlarınızda", "deneyin"]} />
      </Window>
    </SiteShell>
  );
}
