import { BarChart3, CircleCheck, Clock3, FileText, Languages, ShieldAlert, Sparkles, TrendingUp, type SiteIcon } from "./icons";
import { Reveal, SectionHead } from "./primitives";
import { TabbedCard } from "./product-sections";
import { PlatformLogo } from "./brands";
import { PlatformMark, Stars } from "./home-kit";
import { PLATFORM_LABEL } from "@/lib/site/businesses";
import type { BusinessDetail, Scenario } from "@/lib/site/business-details";
import { PUBLISH_BEHAVIOR } from "@/lib/site/content";
import { platformOfProvider } from "@/lib/platforms";
import site from "./site.module.css";
import ai from "./ai-sections.module.css";
import styles from "./business.module.css";

/*
 * Öne çıkan işletme sayfalarının (Otel, Restoran, Kafe) ek bölümleri (2026-12-05): misafir yolculuğu → konuya göre yanıt
 * örnekleri (ortak TabbedCard; gövdeler üst üste, sekme değişince kutu oynamaz) → risk senaryoları → analiz. İçerik
 * lib/site/business-details.ts'ten; yorum ve yanıtlar temsilîdir.
 */

const INSIGHT_ICONS: SiteIcon[] = [BarChart3, TrendingUp, FileText];

/** Misafirin yolculuğu: dört durak, her durakta yorumda geçen konular. */
export function JourneySection({ name, detail }: { name: string; detail: BusinessDetail }) {
  return (
    <section className={site.section} aria-labelledby="journey-title" style={{ paddingTop: 0 }}>
      <div className={site.container}>
        <SectionHead id="journey-title" eyebrow={`${name} · Yolculuk`} title={detail.journeyTitle} lead="Qualytiq AI her yorumu bu duraklardaki konulara ayırır; hangi anın puanınızı taşıdığını, hangisinin düşürdüğünü görürsünüz." />
        <ol className={styles.journey}>
          {detail.journey.map((step, index) => (
            <Reveal as="li" key={step.stage} delay={index * 0.04}>
              <span className={styles.journeyNum} aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
              <h3>{step.stage}</h3>
              <p>{step.text}</p>
              <ul aria-label={`${step.stage} konuları`}>{step.topics.map((topic) => <li key={topic}>{topic}</li>)}</ul>
            </Reveal>
          ))}
        </ol>
      </div>
    </section>
  );
}

function ScenarioBody({ scenario }: { scenario: Scenario }) {
  const replies = platformOfProvider(scenario.platform)?.replies ?? "manual";
  const label = PLATFORM_LABEL[scenario.platform];
  return (
    <div className={styles.scenario}>
      <div className={styles.scenarioCards}>
        <div className={styles.review}>
          <div className={styles.reviewHead}>
            <PlatformMark name={label} size={14} />
            <b>{scenario.author}</b>
            <Stars value={scenario.stars} size={12} />
            <span className={styles.lang}>{scenario.language}</span>
          </div>
          <p>“{scenario.text}”</p>
        </div>
        <div className={styles.reply}>
          <div className={styles.replyHead}>
            <span><Sparkles size={14} aria-hidden="true" />Qualytiq AI taslağı</span>
            <em data-state={scenario.decision === "auto" ? "ready" : "review"}>{scenario.decision === "auto" ? "Otomatik yayına uygun" : "Onayınıza gelir"}</em>
          </div>
          <p>{scenario.reply}</p>
        </div>
      </div>
      <dl className={styles.scenarioMeta}>
        <div><dt>Konu</dt><dd>{scenario.topic}</dd></div>
        <div><dt>Platform</dt><dd><PlatformLogo name={label} size={18} />{label} · {PUBLISH_BEHAVIOR[replies]}</dd></div>
        <div><dt>Karar</dt><dd>{scenario.decision === "auto" ? <CircleCheck size={16} aria-hidden="true" /> : <Clock3 size={16} aria-hidden="true" />}{scenario.note}</dd></div>
        <div><dt>Dil</dt><dd><Languages size={16} aria-hidden="true" />Yanıt yorumun dilinde: {scenario.language}</dd></div>
      </dl>
    </div>
  );
}

/** Konuya göre yanıt örnekleri: her sekme bir konu; yorum, taslak ve kararın nedeni. */
export function ScenarioSection({ name, detail }: { name: string; detail: BusinessDetail }) {
  return (
    <section className={site.section} aria-labelledby="scenarios-title" style={{ paddingTop: 0 }}>
      <div className={site.container}>
        <SectionHead id="scenarios-title" title="Konuya göre yanıt örnekleri" lead={`${name} yorumlarında Qualytiq AI ne yazar, neden onaya getirir. Temsilî örnekler.`} />
        <TabbedCard label="Yanıt örneği konusu" tabs={detail.scenarios.map((scenario) => ({ value: scenario.id, label: scenario.topic, body: <ScenarioBody scenario={scenario} /> }))} />
      </div>
    </section>
  );
}

/** Risk senaryoları: yorum, Qualytiq AI'ın davranışı. Beyaz kartlar (renkli kart yalnız GradientCard). */
export function RiskSection({ detail }: { detail: BusinessDetail }) {
  return (
    <section className={site.section} aria-labelledby="risks-title" style={{ paddingTop: 0 }}>
      <div className={site.container}>
        <SectionHead id="risks-title" title="Zor yorumlarda ne olur?" lead="Qualytiq AI ne yapacağını bilir; son kararı siz verirsiniz." />
        <ul className={ai.setup}>
          {detail.risks.map((risk, index) => (
            <Reveal as="li" key={risk.title} delay={index * 0.04} className={ai.path}>
              <span className={ai.pathIcon} data-tone="rose"><ShieldAlert size={18} aria-hidden="true" /></span>
              <h3>{risk.title}</h3>
              <blockquote className={styles.riskQuote}>{risk.text}</blockquote>
              <p>{risk.action}</p>
            </Reveal>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** Analiz: yorumlardan çıkan içgörü (Analiz ve raporlar sayfasındaki özelliklerin sektöre uyarlanmış anlatımı). */
export function InsightSection({ name, detail }: { name: string; detail: BusinessDetail }) {
  return (
    <section className={site.section} aria-labelledby="insights-title" style={{ paddingTop: 0 }}>
      <div className={site.container}>
        <SectionHead id="insights-title" title="Yanıtın ötesinde: ne değişmeli?" lead={`${name} yorumlarından yalnız yanıt değil, iyileştirme listesi de çıkar.`} />
        <ul className={ai.setup}>
          {detail.insights.map((insight, index) => {
            const Icon = INSIGHT_ICONS[index % INSIGHT_ICONS.length];
            return (
              <Reveal as="li" key={insight.title} delay={index * 0.04} className={ai.path}>
                <span className={ai.pathIcon} data-tone="violet"><Icon size={18} aria-hidden="true" /></span>
                <h3>{insight.title}</h3>
                <p>{insight.text}</p>
              </Reveal>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
