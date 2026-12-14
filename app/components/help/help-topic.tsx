"use client";

import Link from "next/link";
import { useDeferredValue, useState } from "react";
import { ArrowLeft, BookOpenText, Clock3, Layers, Search } from "../site/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { searchHelp } from "@/lib/help/search";
import { HELP_TOPICS, getHelpTopic, topicArticles, topicMinutes, topicSubtopics } from "@/lib/help/topics";
import { GradientCard, Glass } from "../site/gradient-card";
import { PageHero, Reveal, SectionHead, Window } from "../site/primitives";
import { SiteShell } from "../site/site-shell";
import { CATEGORY_ICONS, TOPIC_ICONS } from "./category-icons";
import { HelpArticleCard, HelpTopicMini } from "./help-cards";
import { askHelpChat } from "./help-chat";
import { HelpSupport } from "./help-support";
import site from "../site/site.module.css";
import company from "../site/company.module.css";
import styles from "./help-center.module.css";

/*
 * Yardım konusu sayfası (/help/konu/<id>, 2026-12-06): hero'da konu adı, açıklama ve sayılar; sağda konu tonunda
 * "Bu konuda" kartı (alt konulara atlama). Gövdede konu içi arama, her alt konu için başlık + rehber kartları,
 * ardından diğer konular ve "Bulamadınız mı?". Arama yalnız bu konunun rehberlerinde çalışır (lib/help/search.ts).
 */
export function HelpTopicPage({ topicId }: { topicId: string }) {
  const topic = getHelpTopic(topicId) ?? HELP_TOPICS[0];
  const Icon = TOPIC_ICONS[topic.id] ?? BookOpenText;
  const subtopics = topicSubtopics(topic);
  const articles = topicArticles(topic);
  const [query, setQuery] = useState("");
  const deferred = useDeferredValue(query.trim());
  // Arama: bütün rehberlerde puanlanır, bu konudakiler alınır; sonuç sırası alaka sırasıdır.
  const matches = deferred ? new Set(searchHelp(deferred, 60).filter((article) => topic.categories.includes(article.category)).map((article) => article.slug)) : null;
  const visible = subtopics.map((subtopic) => ({ ...subtopic, articles: matches ? subtopic.articles.filter((article) => matches.has(article.slug)) : subtopic.articles })).filter((subtopic) => subtopic.articles.length);
  const found = visible.reduce((sum, subtopic) => sum + subtopic.articles.length, 0);
  const anchor = (id: string) => `alt-${id}`;

  return (
    <SiteShell>
      <PageHero tone="document" eyebrow="Yardım merkezi" title={topic.title} lead={topic.description} aside={
        <GradientCard tone={topic.tone} className={styles.toc} watermark={<Icon size={150} weight="fill" />} eyebrow={subtopics.length > 1 ? "Alt konular" : "Bu konuda"} title={`${articles.length} rehber`}>
          <Glass>
            <ul className={styles.tocList}>
              {subtopics.length > 1
                ? subtopics.map((subtopic) => <li key={subtopic.id}><a href={`#${anchor(subtopic.id)}`}><span>{subtopic.title}</span><span>{subtopic.articles.length}</span></a></li>)
                : articles.slice(0, 4).map((article) => <li key={article.slug}><Link href={`/help/${article.slug}`}><span>{article.title}</span><span>{article.minutes} dk</span></Link></li>)}
            </ul>
          </Glass>
        </GradientCard>
      }>
        <ul className={styles.heroMeta} aria-label="Konu bilgileri">
          <li><BookOpenText size={14} aria-hidden="true" />{articles.length} rehber</li>
          <li><Layers size={14} aria-hidden="true" />{subtopics.length} alt konu</li>
          <li><Clock3 size={14} aria-hidden="true" />Toplam {topicMinutes(topic)} dk okuma</li>
        </ul>
        <Link href="/help" className={styles.back}><ArrowLeft size={16} aria-hidden="true" />Tüm konular</Link>
      </PageHero>

      <Window>
        <section className={site.section} aria-labelledby="subtopics-title">
          <div className={site.container}>
            <h2 id="subtopics-title" className="sr-only">{topic.title} rehberleri</h2>
            <div className={styles.filter}>
              <form className={`${company.searchRow} ${styles.filterRow}`} role="search" onSubmit={(event) => event.preventDefault()}>
                <Search size={20} aria-hidden="true" />
                <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`${topic.title} içinde ara`} aria-label={`${topic.title} rehberlerinde ara`} autoComplete="off" />
              </form>
              <p className={styles.filterNote} role="status" aria-live="polite">{deferred ? (found ? `${found} rehber bulundu` : "") : ""}</p>
            </div>

            {visible.length ? (
              <div className={styles.subtopics}>
                {visible.map((subtopic) => {
                  const SubIcon = CATEGORY_ICONS[subtopic.id];
                  return (
                    <section key={subtopic.id} id={anchor(subtopic.id)} className={styles.subtopic} aria-labelledby={`${anchor(subtopic.id)}-h`}>
                      <div className={styles.subHead}>
                        <span className={styles.tile} data-tone={topic.tone}><SubIcon size={18} aria-hidden="true" /></span>
                        <div><h2 id={`${anchor(subtopic.id)}-h`}>{subtopic.title}</h2><p>{subtopic.description}</p></div>
                      </div>
                      <ul className={styles.articleGrid} data-cols="3">
                        {subtopic.articles.map((article, index) => <Reveal as="li" key={article.slug} delay={Math.min(index, 5) * 0.03}><HelpArticleCard article={article} /></Reveal>)}
                      </ul>
                    </section>
                  );
                })}
              </div>
            ) : (
              <div className={styles.empty} role="status">
                <span>“{deferred}” için bu konuda rehber bulunamadı.</span>
                <Button type="button" variant="outline" onClick={() => askHelpChat(deferred)}>Qubi’ye sor</Button>
              </div>
            )}
          </div>
        </section>

        <section className={site.section} aria-labelledby="other-topics-title" style={{ paddingTop: 0 }}>
          <div className={site.container}>
            <SectionHead id="other-topics-title" title="Diğer konular" />
            <ul className={styles.otherGrid}>
              {HELP_TOPICS.filter((item) => item.id !== topic.id).map((item) => <li key={item.id}><HelpTopicMini topic={item} /></li>)}
            </ul>
          </div>
        </section>

        <HelpSupport prompts={articles.slice(0, 3).map((article) => article.title)} />
      </Window>
    </SiteShell>
  );
}
