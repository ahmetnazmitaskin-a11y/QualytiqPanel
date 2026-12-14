"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useState } from "react";
import { ArrowRight, ChevronRight, Clock3, Search } from "@/app/components/site/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Qubi } from "@/components/ui/qubi";
import { HELP_ARTICLES, POPULAR_HELP, START_HERE, getHelpArticle, getHelpCategory, type HelpArticle, type HelpCategoryId } from "@/lib/help/articles";
import { HELP_TOPICS, topicOfCategory } from "@/lib/help/topics";
import { searchHelp } from "@/lib/help/search";
import { PageHero, Reveal, SectionHead, Window } from "../site/primitives";
import { SiteShell } from "../site/site-shell";
import { askHelpChat, useMediaQuery } from "./help-chat";
import { HelpArticleCard, HelpTopicCard } from "./help-cards";
import { HelpSupport } from "./help-support";
import { CATEGORY_ICONS, TOPIC_ICONS } from "./category-icons";
import cards from "./help-center.module.css";
import site from "../site/site.module.css";
import styles from "../site/company.module.css";

const QUICK = ["Google bağlantısı", "Marka tonu", "Güven puanı", "Paket yükseltme", "İptal ve iade"];
const ICON_OF = (category: HelpCategoryId) => TOPIC_ICONS[topicOfCategory(category).id] ?? CATEGORY_ICONS[category];

/*
 * Yardım merkezi (2026-12-06, kartlı yeni tasarım): editoryal hero + sağda arama (Qubi'ye sor, sık aramalar; sonuçlar
 * aramanın altında açılan katman) → altı ana konu kartı (her biri /help/konu/<id> sayfasını açar; orada alt konular ve
 * rehberler) → hızlı başlangıç (dört numaralı adım) → sık sorulan rehber kartları → Bulamadınız mı? (Qubi + destek ekibi).
 * Eski /help#kategori bağlantıları ilgili konu kartına iner.
 */
export default function HelpHome() {
  const [query, setQuery] = useState("");
  const deferred = useDeferredValue(query);
  const results = searchHelp(deferred, 6);
  const trimmed = query.trim();
  const router = useRouter();
  const compact = useMediaQuery("(max-width: 560px)");
  const showResults = Boolean(trimmed);

  // Enter: sonuç varsa ilk rehber açılır, yoksa soru Qubi'ye gider.
  const onSearch = () => {
    if (!trimmed) return;
    const first = searchHelp(trimmed, 1)[0];
    if (first) router.push(`/help/${first.slug}`);
    else askHelpChat(trimmed);
  };

  return (
    <SiteShell>
      <PageHero tone="editorial" eyebrow="Yardım merkezi" title="Size nasıl yardımcı olabiliriz?" lead={`${HELP_TOPICS.length} konu, ${HELP_ARTICLES.length} rehber. Arayın, konuya göz atın ya da Qubi’ye sorun.`} aside={
        <div className={styles.search}>
          <form className={styles.searchRow} role="search" onSubmit={(event) => { event.preventDefault(); onSearch(); }}>
            <Search size={20} aria-hidden="true" />
            <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={compact ? "Rehberlerde ara" : "Ör. Google bağlantısı, marka tonu, iptal…"} aria-label="Yardım rehberlerinde ara" aria-controls={showResults ? "help-results" : undefined} autoComplete="off" />
            <Button type="button" onClick={() => askHelpChat(trimmed || undefined)}><Qubi size={20} /><span>Qubi’ye sor</span></Button>
          </form>
          {/* Canlı bölge yalnız sonuç sayacıdır; liste her tuşta yeniden okunmaz. */}
          <p className="sr-only" role="status" aria-live="polite">{showResults ? (results.length ? `${results.length} sonuç` : "Rehber bulunamadı") : ""}</p>
          {/* Sonuçlar aramanın altında açılan katmandır; sayfanın geri kalanı yerinden oynamaz, sık aramalar yerini korur. */}
          {showResults ? (
            <div id="help-results" className={styles.results}>
              {results.length ? (
                <ul>{results.map((article) => {
                  const Icon = ICON_OF(article.category);
                  return <li key={article.slug}><Link className={styles.resultLink} href={`/help/${article.slug}`}><Icon size={18} aria-hidden="true" /><span><strong>{article.title}</strong><small>{getHelpCategory(article.category).title} · {article.minutes} dk</small></span><ChevronRight size={16} aria-hidden="true" /></Link></li>;
                })}</ul>
              ) : <p className={styles.noResult}>“{trimmed}” için rehber bulunamadı.</p>}
              <button type="button" className={styles.askRow} onClick={() => askHelpChat(trimmed)}>
                <Qubi size={22} />
                <span><strong>Qubi’ye sor</strong><small>“{trimmed}” · rehberlere bakarak yanıtlar</small></span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </div>
          ) : null}
          <div className={styles.chips} aria-label="Sık aramalar" style={showResults ? { visibility: "hidden" } : undefined}>
            {QUICK.map((item) => <button type="button" key={item} onClick={() => setQuery(item)}>{item}</button>)}
          </div>
        </div>
      } />

      <Window>
        <section className={site.section} aria-labelledby="topics-title">
          <div className={site.container}>
            <SectionHead id="topics-title" title="Konuya göre rehberler" lead="Bir konu seçin; alt konuları ve adım adım rehberleri görün." />
            <ul className={cards.topicGrid} aria-label="Konular">
              {HELP_TOPICS.map((topic, index) => (
                <Reveal as="li" key={topic.id} delay={index * 0.03}>
                  {/* Eski bağlantılar (/help#kategori) bu karta iner. */}
                  {topic.categories.map((category) => <span key={category} id={category} className={cards.anchor} aria-hidden="true" />)}
                  <HelpTopicCard topic={topic} />
                </Reveal>
              ))}
            </ul>
          </div>
        </section>

        <section className={site.section} aria-labelledby="start-title" style={{ paddingTop: 0 }}>
          <div className={site.container}>
            <SectionHead id="start-title" title="Hızlı başlangıç" lead="İlk gün için dört adım: tanıyın, kurun, bağlayın, yanıtlayın." />
            <ol className={cards.steps}>
              {START_HERE.map((slug) => getHelpArticle(slug)).filter((article): article is HelpArticle => Boolean(article)).map((article, index) => (
                <Reveal as="li" key={article.slug} delay={index * 0.03}>
                  <Link href={`/help/${article.slug}`} className={cards.cardLink}>
                    <span className={cards.stepCard}>
                      <span className={cards.stepNum} aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                      <strong>{article.title}</strong>
                      <span className={cards.stepMeta}><Clock3 size={14} aria-hidden="true" />{article.minutes} dk okuma</span>
                    </span>
                  </Link>
                </Reveal>
              ))}
            </ol>
          </div>
        </section>

        <section className={site.section} aria-labelledby="popular-title" style={{ paddingTop: 0 }}>
          <div className={site.container}>
            <SectionHead id="popular-title" title="Sık sorulanlar" lead="En çok açılan rehberler." />
            <ul className={cards.articleGrid} data-cols="3">
              {POPULAR_HELP.slice(0, 6).map((slug) => getHelpArticle(slug)).filter((article): article is HelpArticle => Boolean(article)).map((article, index) => (
                <Reveal as="li" key={article.slug} delay={index * 0.03}><HelpArticleCard article={article} showTopic /></Reveal>
              ))}
            </ul>
          </div>
        </section>

        <HelpSupport />
      </Window>
    </SiteShell>
  );
}
