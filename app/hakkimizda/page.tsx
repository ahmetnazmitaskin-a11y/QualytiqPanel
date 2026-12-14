import type { Metadata } from "next";
import { localizeMetadata } from "@/lib/site/i18n/metadata";
import { socialMetadata } from "@/lib/site/og";
import { ArrowRight, Ban, ShieldCheck } from "@/app/components/site/icons";
import { Button } from "@/components/ui/button";
import { PageHero, Reveal, SectionHead, Window } from "../components/site/primitives";
import { AboutScene } from "../components/site/illustrations";
import { GradientCard } from "../components/site/gradient-card";
import { NeverList } from "../components/site/widgets";
import { ClosingBand } from "../components/site/home";
import { SiteShell } from "../components/site/site-shell";
import { PRINCIPLES } from "@/lib/site/content";
import site from "../components/site/site.module.css";
import ai from "../components/site/ai-sections.module.css";
import trust from "../components/site/trust.module.css";
import styles from "../components/site/company.module.css";

const TITLE = "Hakkımızda: neden varız, nasıl çalışırız — Qualytiq";
const DESCRIPTION = "Qualytiq, işletmelerin yorumlarını güvenle yönetmesi için yapıldı. İlkemiz basit: yapay zekâ yardımcıdır, karar işletmenindir; kanıtsız iddia yoktur.";

const METADATA: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/hakkimizda" },
  ...socialMetadata("hakkimizda", TITLE, DESCRIPTION),
};

/** Başlık seçili dilde sayfanın adıdır (lib/site/i18n/metadata.ts). */
export function generateMetadata() {
  return localizeMetadata("hakkimizda", METADATA);
}

const NOT_DOING = [
  "Uydurma müşteri yorumu, logo ya da “binlerce işletme” gibi doğrulanamayan rakamlar kullanmayız.",
  "Olumsuz yorumları gizlemeyi ya da sildirmeyi vaat etmeyiz; yalnız platform kuralını ihlal eden yorum için platform incelemesi öneririz.",
  "Yorumu değiştirme karşılığında müşteriye menfaat teklif etmeyiz, ettirmeyiz.",
  "Sahte yorum üretmeyiz, işletmeler adına yorum yazdırmayız.",
  "Ölçmediğimiz bir başarı oranını yayınlamayız.",
];

/* "Önce kurallarla" paragrafındaki dört yapı taşı; kanıtı Yanıt standardı ve Güvenlik sayfalarındadır. */
const RULES_FIRST = [
  "230 kurallık bir yanıt standardı",
  "Kritik riskte kodla çalışan kilitler",
  "Birbirini denetleyen roller",
  "Her kararın gerekçesiyle tutulan bir kayıt",
];

/*
 * Hakkımızda (2026-12-05, sıfırdan; ana sayfa + Qualytiq AI teması): açık hero + iki kişi çizimi → neden varız
 * (beyaz hikâye kartı | "önce kurallar" renkli kartı) → beş ilke (beyaz kartlar 3+2) → yapmadıklarımız (renkli kart) → kapanış.
 */
export default function AboutPage() {
  return (
    <SiteShell>
      <PageHero tone="stage" art={<AboutScene />} eyebrow="Hakkımızda" title={<>Yorumlar herkese açık. <em>Yanıtlar da öyle olmalı: özenli.</em></>} lead="Qualytiq, işletmelerin müşterilerine kulak vermesini kolaylaştırmak için var. Hızlı olmak kolay; biz doğru olanı hızlı yapmayı seçtik.">
        <div className={site.heroActions}>
          <Button asChild><a href="/signup">Ücretsiz başlayın<ArrowRight size={16} aria-hidden="true" /></a></Button>
          <Button asChild variant="outline"><a href="/iletisim">Bize yazın</a></Button>
        </div>
      </PageHero>
      <Window>
        <section className={site.section} aria-labelledby="story-title">
          <div className={site.container}>
            <SectionHead id="story-title" eyebrow="Neden varız" title="Bir yorumun asıl okuru, bir sonraki müşterinizdir" />
            <div className={trust.pair}>
              <Reveal className={`${trust.whiteCard} ${styles.story}`}>
                <p>Bir işletmeyi tercih etmeden önce yorumlarını okuruz. Yalnız puana değil, işletmenin o yorumlara nasıl yanıt verdiğine de bakarız. <strong>Özenli bir yanıt, kötü bir deneyimi bile güvene çevirebilir; aceleyle yazılmış tek bir cümle ise iyi bir işletmeye zarar verebilir.</strong></p>
                <p>Yorumlar bugün onlarca platforma dağılmış durumda ve çoğu işletmede yorum yönetimi kimsenin tam işi değil. Yapay zekâ bu yükü taşıyabilir; ama yalnız doğru sınırlarla. Bir yapay zekânın sağlık iddiasına kendi başına yanıt vermesi, iade sözü vermesi ya da bir müşterinin bilgisini yanıtta tekrarlaması kabul edilemez.</p>
                <p>Qualytiq’i bu yüzden <strong>önce kurallarla</strong> kurduk.</p>
              </Reveal>
              <Reveal delay={0.05} className={styles.cell}>
                <GradientCard tone="violet" watermark={<ShieldCheck />} eyebrow="Önce kurallar" title="Yapay zekâ bu kuralların içinde çalışır">
                  <NeverList items={RULES_FIRST} check />
                  <p>Emin olmadığı her yerde kararı size bırakır.</p>
                  <a className={trust.cardLink} href="/yanit-standardi">Yanıt standardı<ArrowRight size={15} aria-hidden="true" /></a>
                </GradientCard>
              </Reveal>
            </div>
          </div>
        </section>

        <section className={site.section} aria-labelledby="principles-title" style={{ paddingTop: 0 }}>
          <div className={site.container}>
            <SectionHead id="principles-title" eyebrow="İlkelerimiz" title="Nasıl çalışırız" lead="Ürünün her kararı bu beş ilkeye dayanır." />
            <ol className={styles.principles}>
              {PRINCIPLES.map((item, index) => (
                <Reveal as="li" key={item.title} delay={index * 0.04} className={ai.path}>
                  <span className={ai.pathIcon} data-tone="violet" style={{ font: "var(--at-control)" }}>{String(index + 1).padStart(2, "0")}</span>
                  <h3>{item.title}</h3>
                  <p>{item.body}</p>
                </Reveal>
              ))}
            </ol>
          </div>
        </section>

        <section className={site.section} aria-labelledby="not-title" style={{ paddingTop: 0 }}>
          <div className={site.container}>
            <h2 id="not-title" className="sr-only">Yapmadıklarımız</h2>
            <GradientCard tone="ai" watermark={<Ban />} eyebrow="Yapmadıklarımız" title="Güven, yapmadıklarınızla da kurulur">
              <NeverList items={NOT_DOING} />
            </GradientCard>
          </div>
        </section>

        <ClosingBand title={["Birlikte", "çalışalım"]} />
      </Window>
    </SiteShell>
  );
}
