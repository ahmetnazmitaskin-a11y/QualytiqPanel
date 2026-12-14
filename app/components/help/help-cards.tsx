import Link from "next/link";
import { ArrowRight, Clock3 } from "../site/icons";
import { GradientCard } from "../site/gradient-card";
import type { HelpArticle } from "@/lib/help/articles";
import { topicArticles, topicOfCategory, topicSubtopics, type HelpTopic } from "@/lib/help/topics";
import { CATEGORY_ICONS, TOPIC_ICONS } from "./category-icons";
import styles from "./help-center.module.css";

/*
 * Yardım merkezinin kart ailesi (tek kaynak): ana konu kartı (renkli, GradientCard), rehber kartı ve küçük konu kartı
 * (beyaz). Ana sayfa ve konu sayfası bunları kullanır; aynı kart yeniden yazılmaz (DESIGN.md › Bileşen standardı).
 */

/** Ana konu kartı: kartın tamamı /help/konu/<id> bağlantısıdır. Birden çok alt konusu olan konuda alt konular, tek alt konulu konuda ilk rehberler listelenir. */
export function HelpTopicCard({ topic, headingLevel = "h3" }: { topic: HelpTopic; headingLevel?: "h2" | "h3" }) {
  const Icon = TOPIC_ICONS[topic.id];
  const subtopics = topicSubtopics(topic);
  const articles = topicArticles(topic);
  const rows = subtopics.length > 1
    ? subtopics.map((subtopic) => ({ key: subtopic.id, label: subtopic.title, meta: `${subtopic.articles.length} rehber` }))
    : articles.slice(0, 3).map((article) => ({ key: article.slug, label: article.title, meta: `${article.minutes} dk` }));
  const Heading = headingLevel;
  return (
    <Link href={`/help/konu/${topic.id}`} className={styles.cardLink}>
      <GradientCard tone={topic.tone} className={styles.topicCard} watermark={Icon ? <Icon size={150} weight="fill" /> : null}>
        <div className={styles.topicTop}>
          <span className={styles.topicIcon}>{Icon ? <Icon size={22} weight="bold" aria-hidden="true" /> : null}</span>
          <span className={styles.topicCount}>{articles.length} rehber</span>
        </div>
        <div className={styles.topicText}>
          <Heading className={styles.topicTitle}>{topic.title}</Heading>
          <p>{topic.description}</p>
        </div>
        <ul className={styles.sublist} aria-label={subtopics.length > 1 ? "Alt konular" : "Öne çıkan rehberler"}>
          {rows.map((row) => <li key={row.key}><span>{row.label}</span><span>{row.meta}</span></li>)}
        </ul>
        <span className={styles.topicMore}>Konuyu aç<ArrowRight size={16} aria-hidden="true" /></span>
      </GradientCard>
    </Link>
  );
}

/** Rehber kartı (beyaz): alt konu ikonu, okuma süresi, başlık, kısa özet ve "Rehberi oku". */
export function HelpArticleCard({ article, showTopic = false }: { article: HelpArticle; showTopic?: boolean }) {
  const Icon = CATEGORY_ICONS[article.category];
  const topic = topicOfCategory(article.category);
  return (
    <Link href={`/help/${article.slug}`} className={styles.cardLink}>
      <article className={styles.articleCard}>
        <div className={styles.articleTop}>
          <span className={styles.tile} data-tone={topic.tone}><Icon size={18} aria-hidden="true" /></span>
          <span className={styles.minutes}><Clock3 size={14} aria-hidden="true" />{article.minutes} dk okuma</span>
        </div>
        <h3>{article.title}</h3>
        <p>{article.summary}</p>
        <div className={styles.articleFoot}>
          <span>{showTopic ? topic.title : "Adım adım rehber"}</span>
          <b>Rehberi oku<ArrowRight size={15} aria-hidden="true" /></b>
        </div>
      </article>
    </Link>
  );
}

/** Küçük konu kartı (konu sayfasının "Diğer konular" sırası). */
export function HelpTopicMini({ topic }: { topic: HelpTopic }) {
  const Icon = TOPIC_ICONS[topic.id];
  return (
    <Link href={`/help/konu/${topic.id}`} className={styles.cardLink}>
      <span className={styles.otherCard}>
        <span className={styles.tile} data-tone={topic.tone}>{Icon ? <Icon size={18} aria-hidden="true" /> : null}</span>
        <strong>{topic.title}</strong>
        <small>{topicArticles(topic).length} rehber</small>
      </span>
    </Link>
  );
}
