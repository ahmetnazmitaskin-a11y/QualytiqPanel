/* eslint-disable @next/next/no-html-link-for-pages -- tanıtım sitesi sayfaları düz bağlantıyla açılır (site-shell ile aynı). */
import type { Metadata } from "next";
import { localizeMetadata } from "@/lib/site/i18n/metadata";
import { socialMetadata } from "@/lib/site/og";
import { ArrowRight } from "@/app/components/site/icons";
import { Button } from "@/components/ui/button";
import { PageHero, Reveal, SectionHead, Window } from "../components/site/primitives";
import { SectorMark } from "../components/site/reply-mark";
import { GradientCard } from "../components/site/gradient-card";
import { ClosingBand } from "../components/site/home";
import { SiteShell } from "../components/site/site-shell";
import { BusinessIcon } from "../components/site/business-icons";
import { softTone } from "../components/site/business-card";
import { AllBusinessesCard } from "../components/site/business-sections";
import { BUSINESS_GROUPS, BUSINESSES, FEATURED_BUSINESSES, businessSettings, getBusiness, getGroup } from "@/lib/site/businesses";
import site from "../components/site/site.module.css";
import ai from "../components/site/ai-sections.module.css";
import styles from "../components/site/business.module.css";

const TITLE = "Çözümler: otel, restoran, kafe ve 50 işletme türü — Qualytiq";
const DESCRIPTION = "Qualytiq AI her işletme türünün hassasiyetini bilir: otelde misafir verisi, restoranda gıda güvenliği, klinikte sağlık iddiası. 50 tür için hazır kurallar.";

const METADATA: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/sektorler" },
  ...socialMetadata("sektorler", TITLE, DESCRIPTION),
};

/** Başlık seçili dilde sayfanın adıdır (lib/site/i18n/metadata.ts). */
export function generateMetadata() {
  return localizeMetadata("sektorler", METADATA);
}

/* "Tüm işletmeler" kartındaki ikon mozaiği: farklı kategorilerden on iki tür. */
const MOSAIC = ["pastane-firin", "butik-otel", "dis-klinigi", "kuafor", "spor-salonu", "e-ticaret", "oto-servis", "kurs", "veteriner", "spa-masaj", "cicekci", "hukuk-burosu"];

const STEPS = [
  { title: "Türünüzü seçin", text: "Kurulumda işletme türünüzü seçersiniz; listede yoksanız size en yakın türle başlarsınız." },
  { title: "Kural seti hazır gelir", text: "Hassas konular, önerilen yanıt tonu, otomatik yayın sınırı ve platform ayarları türünüze göre dolar." },
  { title: "Son söz sizde", text: "Her ayarı panelden değiştirirsiniz. Sağlık, güvenlik ve hukuki süreç içeren yorumlar her türde onayınıza gelir." },
];

/*
 * Çözümler (2026-12-05, yeniden): hero → öne çıkan üç tür (Otel, Restoran, Kafe; grup tonunda renkli kart) + Tüm işletmeler
 * kartı (aynı renkli kart, mor) → sekiz kategori (dizindeki bölümlere bağlantı) → nasıl uyarlanır → kapanış. Her türün kendi sayfası /sektorler/[slug].
 */
export default function SolutionsPage() {
  const featured = FEATURED_BUSINESSES.map((slug) => getBusiness(slug)!);
  const mosaic = MOSAIC.map((slug) => {
    const item = getBusiness(slug)!;
    return { key: item.icon, tone: businessSettings(item).tone };
  });

  return (
    <SiteShell>
      <PageHero visual={<SectorMark />} eyebrow="Çözümler" title={<>Her işletmenin riski farklı. <em>Kuralları da öyle.</em></>} lead="Bir otel yorumundaki oda numarası ile bir restoran yorumundaki “midem bulandı” aynı ciddiyette değildir; ama ikisi de otomatik yanıtlanmamalıdır. Qualytiq AI, işletme türünüzün hassasiyetlerini bilerek başlar.">
        <div className={site.heroActions}>
          <Button asChild><a href="/signup">Ücretsiz başlayın<ArrowRight size={16} aria-hidden="true" /></a></Button>
          <Button asChild variant="outline"><a href="/sektorler/tum-isletmeler">Tüm işletmeler</a></Button>
        </div>
      </PageHero>
      <Window>
        <section className={site.section} aria-labelledby="featured-title">
          <div className={site.container}>
            <SectionHead id="featured-title" title="En çok tercih edilenler" lead={`Otel, restoran ve kafe için hazır kural setleri; diğer ${BUSINESSES.length - featured.length} işletme türü Tüm işletmeler’de.`} />
            <ul className={styles.featured}>
              {featured.map((item, index) => {
                const group = getGroup(item.group);
                const tone = businessSettings(item).tone;
                return (
                  <Reveal as="li" key={item.slug} delay={index * 0.04}>
                    <a className={styles.featuredLink} href={`/sektorler/${item.slug}`}>
                      <GradientCard tone={tone} watermark={<BusinessIcon name={item.icon} />} eyebrow={group.label} title={item.name} className={styles.featuredCard}>
                        <p>{item.short}.</p>
                        <ul>{item.topics.slice(0, 3).map((topic) => <li key={topic}>{topic}</li>)}</ul>
                        <span className={styles.featuredMore}>{item.name} sayfası<ArrowRight size={15} aria-hidden="true" /></span>
                      </GradientCard>
                    </a>
                  </Reveal>
                );
              })}
              <Reveal as="li" delay={0.12}>
                <AllBusinessesCard count={BUSINESSES.length} groups={BUSINESS_GROUPS.length} icons={mosaic} />
              </Reveal>
            </ul>
          </div>
        </section>

        <section className={site.section} aria-labelledby="groups-title" style={{ paddingTop: 0 }}>
          <div className={site.container}>
            <SectionHead id="groups-title" title={`${BUSINESS_GROUPS.length} kategori, ${BUSINESSES.length} işletme türü`} lead="Kategorinizi seçin; Tüm işletmeler sayfasında o kategorinin türlerine gidersiniz." />
            <ul className={styles.groups}>
              {BUSINESS_GROUPS.map((group) => {
                const count = BUSINESSES.filter((item) => item.group === group.id).length;
                return (
                  <li key={group.id}>
                    <a href={`/sektorler/tum-isletmeler#dir-${group.id}`}>
                      <span className={styles.icon} data-tone={softTone(group.tone)}><BusinessIcon name={group.icon} size={20} weight="duotone" aria-hidden="true" /></span>
                      <b>{group.label}</b>
                      <small>{count} işletme türü</small>
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        <section className={site.section} aria-labelledby="steps-title" style={{ paddingTop: 0 }}>
          <div className={site.container}>
            <SectionHead id="steps-title" title="İşletmenize nasıl uyarlanır?" />
            <ol className={ai.setup}>
              {STEPS.map((step, index) => (
                <Reveal as="li" key={step.title} delay={index * 0.04} className={ai.path}>
                  <span className={ai.pathIcon} data-tone="violet">{index + 1}</span>
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                </Reveal>
              ))}
            </ol>
          </div>
        </section>

        <ClosingBand title={["İşletmenizin kurallarıyla", "bugün başlayın"]} />
      </Window>
    </SiteShell>
  );
}
