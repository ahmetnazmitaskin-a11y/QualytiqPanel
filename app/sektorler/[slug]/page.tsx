/* eslint-disable @next/next/no-html-link-for-pages -- tanıtım sitesi sayfaları düz bağlantıyla açılır (site-shell ile aynı). */
import type { Metadata } from "next";
import { fitTitle } from "@/lib/site/title";
import { socialMetadata } from "@/lib/site/og";
import { JsonLd } from "../../components/site/json-ld";
import { breadcrumbLd } from "@/lib/site/structured-data";
import { notFound } from "next/navigation";
import { ArrowRight, Clock3, Languages, MessageSquareText, ShieldAlert, Zap } from "@/app/components/site/icons";
import { Button } from "@/components/ui/button";
import { PageHero, Reveal, SectionHead, Window } from "../../components/site/primitives";
import { GradientCard, Glass } from "../../components/site/gradient-card";
import { NeverList } from "../../components/site/widgets";
import { Points } from "../../components/site/product-sections";
import { ClosingBand, HomeFaq } from "../../components/site/home";
import { SiteShell } from "../../components/site/site-shell";
import { BusinessIcon } from "../../components/site/business-icons";
import { AllBusinessesCard, BusinessHeroVisual } from "../../components/site/business-sections";
import { InsightSection, JourneySection, RiskSection, ScenarioSection } from "../../components/site/business-detail";
import { BusinessCard } from "../../components/site/business-card";
import { BUSINESS_DETAILS } from "@/lib/site/business-details";
import { BUSINESS_GROUPS, BUSINESSES, businessSettings, getBusiness, getGroup, relatedBusinesses } from "@/lib/site/businesses";
import site from "../../components/site/site.module.css";
import ai from "../../components/site/ai-sections.module.css";
import trust from "../../components/site/trust.module.css";
import styles from "../../components/site/business.module.css";

/*
 * İşletme sayfası (2026-12-05): 50 işletme türünün her biri aynı ana temayla, kendi içeriğiyle. Hero (temsilî yorum + AI
 * taslağı) → konular | dikkat (grup tonunda renkli kart + insan onayı örneği) | kazanç → önerilen başlangıç ayarları ve
 * platformlar → benzer işletmeler → kapanış. Otel, Restoran ve Kafe (BUSINESS_DETAILS) ayrıca yolculuk, konuya göre
 * yanıt örnekleri, risk senaryoları, analiz ve sektöre özel SSS bölümlerini alır. İçerik lib/site/businesses.ts'ten; uydurma müşteri veya rakam yoktur.
 */

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return BUSINESSES.map((item) => ({ slug: item.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const item = getBusiness((await params).slug);
  if (!item) return { title: "Sayfa bulunamadı — Qualytiq" };
  const title = fitTitle(`${item.name} için yorum yönetimi ve AI yanıt — Qualytiq`, `${item.name} için yorum yönetimi — Qualytiq`, `${item.name} yorum yönetimi — Qualytiq`);
  return {
    title,
    description: item.lead,
    alternates: { canonical: `/sektorler/${item.slug}` },
    ...socialMetadata("sektorler", title, item.lead),
  };
}

const AUTO_TEXT = {
  kisa: "Varsayılan olarak kapalı. Açarsanız (Growth ve üzeri) yalnız kısa 4–5 yıldız teşekkürleri onay beklemez; diğer yorumlar onayınıza gelir.",
  kapali: "Kapalı kalması önerilir; her yanıt onayınıza gelir.",
} as const;

export default async function BusinessPage({ params }: Props) {
  const item = getBusiness((await params).slug);
  if (!item) notFound();
  const group = getGroup(item.group);
  const settings = businessSettings(item);
  const related = relatedBusinesses(item);
  const detail = BUSINESS_DETAILS[item.slug];
  const mosaic = BUSINESS_GROUPS.flatMap((g) => BUSINESSES.filter((b) => b.group === g.id).slice(0, 2)).slice(0, 12).map((b) => ({ key: b.icon, tone: b.tone ?? getGroup(b.group).tone }));

  return (
    <SiteShell>
      <JsonLd nodes={[breadcrumbLd([{ name: "Ana sayfa", path: "/" }, { name: "Çözümler", path: "/sektorler" }, { name: "Tüm işletmeler", path: "/sektorler/tum-isletmeler" }, { name: item.name, path: `/sektorler/${item.slug}` }])]} />
      <PageHero
        visual={<BusinessHeroVisual item={item} tone={settings.tone} platform={settings.platforms[0]} auto={settings.auto} />}
        eyebrow={`Çözümler · ${group.label}`}
        title={<>{item.name} için <em>yorum yönetimi.</em></>}
        lead={item.lead}
      >
        <div className={site.heroActions}>
          <Button asChild><a href="/signup">Ücretsiz başlayın<ArrowRight size={16} aria-hidden="true" /></a></Button>
          <Button asChild variant="outline"><a href="/sektorler/tum-isletmeler">Tüm işletmeler</a></Button>
        </div>
      </PageHero>
      <Window>
        <section className={site.section} aria-labelledby="fit-title">
          <div className={site.container}>
            <SectionHead id="fit-title" eyebrow={item.name} title="Yorumlarınızı tanır, riskini ayrı tartar" lead={group.lead} />
            <div className={styles.grid}>
              <Reveal className={styles.cell}>
                <div className={trust.whiteCard}>
                  <span className={ai.pathIcon} data-tone="violet"><MessageSquareText size={18} aria-hidden="true" /></span>
                  <h3 className={styles.cardTitle}>Yorumlarda öne çıkan konular</h3>
                  <ol className={styles.topics}>{item.topics.map((topic) => <li key={topic}>{topic}</li>)}</ol>
                  <p className={styles.note}>Temsilî liste. Qualytiq AI konuları kendi yorumlarınızdan çıkarır.</p>
                </div>
              </Reveal>
              <Reveal delay={0.04} className={styles.cell}>
                <GradientCard tone={settings.tone} watermark={<BusinessIcon name={item.icon} />} eyebrow="Qualytiq AI burada dikkatli" title="Otomatik yanıtlanmaz">
                  <NeverList items={item.risks} icon={<ShieldAlert size={15} aria-hidden="true" />} />
                  <Glass className={styles.hold}>
                    <span className={styles.holdHead}><Clock3 size={14} aria-hidden="true" />İnsan onayında · Temsilî örnek</span>
                    <q>{item.hold.text}</q>
                    <small>{item.hold.why}</small>
                  </Glass>
                </GradientCard>
              </Reveal>
              <Reveal delay={0.08} className={ai.path}>
                <span className={ai.pathIcon} data-tone="teal"><BusinessIcon name={item.icon} size={18} aria-hidden="true" /></span>
                <h3>Size kazandırdıkları</h3>
                <Points items={item.fits} />
              </Reveal>
            </div>
          </div>
        </section>

        {detail ? (
          <>
            <JourneySection name={item.name} detail={detail} />
            <ScenarioSection name={item.name} detail={detail} />
            <RiskSection detail={detail} />
            <InsightSection name={item.name} detail={detail} />
          </>
        ) : null}

        <section className={site.section} aria-labelledby="setup-title" style={{ paddingTop: 0 }}>
          <div className={site.container}>
            <SectionHead id="setup-title" title="Önerilen başlangıç ayarları" lead={`${item.name} için bu ayarlarla başlarsınız; hepsini panelden istediğiniz an değiştirebilirsiniz.`} />
            <ol className={ai.setup}>
              <Reveal as="li" className={ai.path}>
                <span className={ai.pathIcon} data-tone="violet"><MessageSquareText size={18} aria-hidden="true" /></span>
                <h3>Yanıt tonu</h3>
                <p>{settings.voice}. Kısa, birbirini tekrar etmeyen, markanızın sesiyle yazılmış yanıtlar.</p>
              </Reveal>
              <Reveal as="li" delay={0.04} className={ai.path}>
                <span className={ai.pathIcon} data-tone={settings.auto === "kapali" ? "rose" : "teal"}><Zap size={18} aria-hidden="true" /></span>
                <h3>Otomatik yayın</h3>
                <p>{AUTO_TEXT[settings.auto]}</p>
              </Reveal>
              <Reveal as="li" delay={0.08} className={ai.path}>
                <span className={ai.pathIcon} data-tone="slate"><Languages size={18} aria-hidden="true" /></span>
                <h3>Diller</h3>
                <p>{settings.languages ? "Yorum hangi dildeyse yanıt o dilde hazırlanır; panel Türkçe kalır." : "Türkçe yanıtlar; yabancı dilde gelen yorum o dilde yanıtlanabilir."}</p>
              </Reveal>
            </ol>
          </div>
        </section>

        <section className={site.section} aria-labelledby="related-title" style={{ paddingTop: 0 }}>
          <div className={site.container}>
            <SectionHead id="related-title" eyebrow={group.label} title="Benzer işletmeler" />
            <ul className={styles.cards}>
              {related.map((other) => (
                <li key={other.slug}><BusinessCard item={{ slug: other.slug, name: other.name, short: other.short, icon: other.icon, tone: other.tone ?? group.tone }} /></li>
              ))}
              <li><AllBusinessesCard count={BUSINESSES.length} groups={BUSINESS_GROUPS.length} icons={mosaic} compact /></li>
            </ul>
          </div>
        </section>

        {detail ? <HomeFaq title={`${item.name} için sık sorulanlar`} questions={detail.faq} /> : null}

        <ClosingBand title={[`${item.name} için`, "bugün başlayın"]} />
      </Window>
    </SiteShell>
  );
}
