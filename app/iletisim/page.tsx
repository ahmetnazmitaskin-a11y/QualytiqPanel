import type { Metadata } from "next";
import { localizeMetadata } from "@/lib/site/i18n/metadata";
import { socialMetadata } from "@/lib/site/og";
import { Activity, ArrowRight, LifeBuoy, Rocket } from "@/app/components/site/icons";
import { PageHero, Reveal, Window } from "../components/site/primitives";
import { ContactScene } from "../components/site/illustrations";
import { GradientCard, type GradientTone } from "../components/site/gradient-card";
import { ContactForm } from "../components/site/contact-form";
import { SiteShell } from "../components/site/site-shell";
import site from "../components/site/site.module.css";
import trust from "../components/site/trust.module.css";
import styles from "../components/site/company.module.css";

const TITLE = "İletişim: satış ve Enterprise görüşmesi — Qualytiq";
const DESCRIPTION = "Paketler, Enterprise teklifi, entegrasyon talebi ya da iş ortaklığı için Qualytiq ekibine yazın.";

const METADATA: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/iletisim" },
  ...socialMetadata("iletisim", TITLE, DESCRIPTION),
};

/** Başlık seçili dilde sayfanın adıdır (lib/site/i18n/metadata.ts). */
export function generateMetadata() {
  return localizeMetadata("iletisim", METADATA);
}

const LINKS: { icon: typeof Rocket; tone: GradientTone; title: string; body: string; href: string; label: string }[] = [
  { icon: Rocket, tone: "violet", title: "Hemen denemek mi istiyorsunuz?", body: "14 gün ve 10 AI yanıtıyla kartsız başlayın; kurulum birkaç dakika sürer.", href: "/signup", label: "Ücretsiz başla" },
  { icon: LifeBuoy, tone: "teal", title: "Zaten müşterimiz misiniz?", body: "Panel içindeki destek ve yardım merkezi en hızlı yoldur.", href: "/help", label: "Yardım merkezi" },
  { icon: Activity, tone: "slate", title: "Bir aksaklık mı var?", body: "Hizmetlerin anlık durumu ve geçmiş olaylar.", href: "/status", label: "Sistem durumu" },
];

/*
 * İletişim (2026-12-05, sıfırdan; ana sayfa + Qualytiq AI teması): açık hero + zarf çizimi → beyaz kartta form (ContactForm
 * ve /api/public/contact davranışı değişmedi) | diğer yollar renkli kartlarda. ?konu= parametresi formun konusunu seçer.
 */
export default async function ContactPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { konu } = await searchParams;
  return (
    <SiteShell>
      <PageHero tone="split" art={<ContactScene />} eyebrow="İletişim" title="Konuşalım" lead="Paket seçimi, çok şubeli kurulum, Enterprise teklifi ya da yeni bir platform bağlantısı… Talebinizi yazın, ekibimiz size e-postayla dönsün." />
      <Window>
        <section className={site.section} aria-labelledby="form-title">
          <div className={`${site.container} ${styles.contact}`}>
            <Reveal className={`${trust.whiteCard} ${styles.formCard}`}>
              <h2 id="form-title" className={site.h3} style={{ margin: 0 }}>Talebinizi yazın</h2>
              <ContactForm initialTopic={typeof konu === "string" ? konu : undefined} />
            </Reveal>
            <ul className={styles.ways} aria-label="Diğer yollar">
              {LINKS.map(({ icon: Icon, tone, title, body, href, label }, index) => (
                <Reveal as="li" key={href} delay={0.04 + index * 0.04}>
                  <GradientCard tone={tone} watermark={<Icon />} title={title}>
                    <p>{body}</p>
                    <a className={trust.cardLink} href={href}>{label}<ArrowRight size={15} aria-hidden="true" /></a>
                  </GradientCard>
                </Reveal>
              ))}
            </ul>
          </div>
        </section>
      </Window>
    </SiteShell>
  );
}
