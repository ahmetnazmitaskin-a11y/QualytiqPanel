/* eslint-disable @next/next/no-html-link-for-pages -- tanıtım sitesi sayfaları düz bağlantıyla açılır (site-shell ile aynı). */
import type { Metadata } from "next";
import { localizeMetadata } from "@/lib/site/i18n/metadata";
import { socialMetadata } from "@/lib/site/og";
import { JsonLd } from "../../components/site/json-ld";
import { breadcrumbLd } from "@/lib/site/structured-data";
import { ArrowRight } from "@/app/components/site/icons";
import { Button } from "@/components/ui/button";
import { PageHero, SectionHead, Window } from "../../components/site/primitives";
import { ClosingBand } from "../../components/site/home";
import { SiteShell } from "../../components/site/site-shell";
import { BusinessDirectory, type DirectoryGroup } from "../../components/site/business-directory";
import { BUSINESS_GROUPS, BUSINESSES } from "@/lib/site/businesses";
import site from "../../components/site/site.module.css";

const METADATA: Metadata = {
  title: `Tüm işletmeler: ${BUSINESSES.length} tür için yorum yönetimi — Qualytiq`,
  description: "Restorandan hukuk bürosuna, her işletme türü için hazır kural setleri: hassas konular, önerilen yanıt tonu, otomatik yayın ve platform ayarları.",
  alternates: { canonical: "/sektorler/tum-isletmeler" },
  ...socialMetadata("sektorler", `Tüm işletmeler: ${BUSINESSES.length} işletme türü için yorum yönetimi — Qualytiq`, "Restorandan hukuk bürosuna, her işletme türü için hazır kural setleri: hassas konular, önerilen yanıt tonu, otomatik yayın ve platform ayarları."),
};

/** Başlık seçili dilde sayfanın adıdır (lib/site/i18n/metadata.ts). */
export function generateMetadata() {
  return localizeMetadata("tum-isletmeler", METADATA);
}

/* Tüm işletmeler (2026-12-05): hero → arama + kategori süzgeçli dizin (istemci) → kapanış. Kart verisi sunucuda daraltılır. */
export default function AllBusinessesPage() {
  const groups: DirectoryGroup[] = BUSINESS_GROUPS.map((group) => ({
    id: group.id,
    label: group.label,
    items: BUSINESSES.filter((item) => item.group === group.id).map((item) => ({ slug: item.slug, name: item.name, short: item.short, icon: item.icon, tone: item.tone ?? group.tone })),
  }));

  return (
    <SiteShell>
      <JsonLd nodes={[breadcrumbLd([{ name: "Ana sayfa", path: "/" }, { name: "Çözümler", path: "/sektorler" }, { name: "Tüm işletmeler", path: "/sektorler/tum-isletmeler" }])]} />
      <PageHero tone="editorial" facts={[
        { value: String(BUSINESSES.length), label: "işletme türü" },
        { value: String(BUSINESS_GROUPS.length), label: "kategori" },
        { value: String(BUSINESSES.reduce((total, business) => total + business.risks.length, 0)), label: "türe özel risk konusu" },
      ]} eyebrow="Çözümler · Tüm işletmeler" title={<>{BUSINESSES.length} işletme türü. <em>Her birinin kendi kuralları.</em></>} lead="İşletmenizin türünü seçin; Qualytiq AI o türün hassas konularını, önerilen yanıt tonunu ve platform ayarlarını hazır getirir. Her sayfada temsilî bir yorum, yanıt taslağı ve insan onayına giden örnek bulunur.">
        <div className={site.heroActions}>
          <Button asChild><a href="/signup">Ücretsiz başlayın<ArrowRight size={16} aria-hidden="true" /></a></Button>
          <Button asChild variant="outline"><a href="/sektorler">Çözümlere dönün</a></Button>
        </div>
      </PageHero>
      <Window>
        <section className={site.section} aria-labelledby="directory-title">
          <div className={site.container}>
            <SectionHead id="directory-title" title="İşletmenizi bulun" lead={`${BUSINESS_GROUPS.length} kategoride ${BUSINESSES.length} işletme türü. Listede yoksanız da aynı yanıt standardı geçerlidir.`} />
            <BusinessDirectory groups={groups} />
          </div>
        </section>
        <ClosingBand title={["İşletmenizin kurallarıyla", "bugün başlayın"]} />
      </Window>
    </SiteShell>
  );
}
