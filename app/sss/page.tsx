/* eslint-disable @next/next/no-html-link-for-pages -- site sayfaları arası bağlantılar düz <a> ile; diğer site sayfalarıyla aynı. */
import type { Metadata } from "next";
import { localizeMetadata } from "@/lib/site/i18n/metadata";
import { ArrowRight, LifeBuoy, MessageCircle } from "@/app/components/site/icons";
import { Button } from "@/components/ui/button";
import { PageHero, Reveal, Window } from "../components/site/primitives";
import { GradientCard } from "../components/site/gradient-card";
import { ClosingBand, HomeFaq } from "../components/site/home";
import { SiteShell } from "../components/site/site-shell";
import site from "../components/site/site.module.css";
import trust from "../components/site/trust.module.css";
import styles from "../components/site/company.module.css";
import { FAQ } from "@/lib/site/content";
import { HELP_ARTICLES } from "@/lib/help/articles";
import { JsonLd } from "../components/site/json-ld";
import { breadcrumbLd, faqPageLd } from "@/lib/site/structured-data";

/* Hero bilgi şeridi: sayılar içerikten hesaplanır (plan 4.7: boş sağ alan yerine doğrulanabilir özet). */
const FAQ_FACTS = [
  { value: String(FAQ.reduce((total, group) => total + group.items.length, 0)), label: "yanıtlı soru" },
  { value: String(FAQ.length), label: "konu" },
  { value: String(HELP_ARTICLES.length), label: "yardım rehberi" },
];

const METADATA: Metadata = {
  title: "Sık sorulan sorular — Qualytiq",
  description: "Qualytiq ve Qualytiq AI hakkında sık sorulanlar: otomatik yayın, platformlar, diller, güvenlik, KVKK, paketler, ödeme ve kurulum.",
  alternates: { canonical: "/sss" },
};

/** Başlık seçili dilde sayfanın adıdır (lib/site/i18n/metadata.ts). */
export function generateMetadata() {
  return localizeMetadata("sss", METADATA);
}

/*
 * SSS (2026-12-05, sıfırdan; ana sayfa + Qualytiq AI teması): açık hero + soru çizimi → bütün sorular (HomeFaq, bu sayfada
 * sınırsız; diğer sayfalarda kategori başına 5) → bulamayana iki yol (renkli kartlar) → kapanış.
 */
export default function FaqPage() {
  return (
    <SiteShell>
      <JsonLd nodes={[faqPageLd(FAQ.flatMap((group) => group.items)), breadcrumbLd([{ name: "Ana sayfa", path: "/" }, { name: "Sık sorulanlar", path: "/sss" }])]} />
      <PageHero tone="editorial" facts={FAQ_FACTS} eyebrow="Sık sorulanlar" title="Aklınıza takılan her şey" lead="Ürün, güvenlik, paketler ve kurulum hakkında en çok sorulanlar. Panelin nasıl kullanılacağına dair ayrıntılı rehberler yardım merkezindedir.">
        <div className={site.heroActions}>
          <Button asChild><a href="/help">Yardım merkezi<ArrowRight size={16} aria-hidden="true" /></a></Button>
          <Button asChild variant="outline"><a href="/iletisim">Bize yazın</a></Button>
        </div>
      </PageHero>
      <Window>
        <HomeFaq title="Tüm sorular" lead="Ürün, güvenlik, paketler ve kurulum. Panel rehberleri yardım merkezinde; bulamadığınızı bize yazın." limit={100} allHref="/help" allLabel="Yardım merkezi" />
        <section className={site.section} aria-labelledby="more-title" style={{ paddingTop: 0 }}>
          <div className={site.container}>
            <h2 id="more-title" className="sr-only">Yanıtı bulamadınız mı?</h2>
            <div className={trust.pair}>
              <Reveal className={styles.cell}>
                <GradientCard tone="ocean" watermark={<LifeBuoy />} eyebrow="Adım adım" title="Yardım merkezindeki rehberler">
                  <p>Kurulum, Google bağlantısı, marka tonu, abonelik ve veri güvenliği; Qubi rehberlere bakarak yanıtlar.</p>
                  <a className={trust.cardLink} href="/help">Rehberlere göz atın<ArrowRight size={15} aria-hidden="true" /></a>
                </GradientCard>
              </Reveal>
              <Reveal delay={0.05} className={styles.cell}>
                <GradientCard tone="violet" watermark={<MessageCircle />} eyebrow="Ekibimiz" title="Sorunuzu bize yazın">
                  <p>Paket seçimi, çok şubeli kurulum ya da Enterprise teklifi için ekibimiz e-postayla döner.</p>
                  <a className={trust.cardLink} href="/iletisim">İletişim formu<ArrowRight size={15} aria-hidden="true" /></a>
                </GradientCard>
              </Reveal>
            </div>
          </div>
        </section>
        <ClosingBand />
      </Window>
    </SiteShell>
  );
}
