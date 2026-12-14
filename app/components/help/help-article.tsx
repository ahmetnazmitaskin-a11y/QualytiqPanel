import Link from "next/link";
import { ArrowRight, Lightbulb, TriangleAlert } from "../site/icons";
import { Button } from "@/components/ui/button";
import { HELP_TOPICS, topicOfCategory } from "@/lib/help/topics";
import { HELP_ARTICLES, HELP_UPDATED, getHelpArticle, getHelpCategory, slugifyHeading, type HelpArticle } from "@/lib/help/articles";
import { SiteShell } from "../site/site-shell";
import { CATEGORY_ICONS } from "./category-icons";
import { HelpFeedback } from "./help-feedback";
import { AskHelpChatButton } from "./help-chat";
import styles from "./help.module.css";

function Blocks({ article }: { article: HelpArticle }) {
  return (
    <div className={styles.prose}>
      {article.blocks.map((block, index) => {
        if ("h" in block) return <h2 key={index} id={slugifyHeading(block.h)}>{block.h}</h2>;
        if ("p" in block) return <p key={index}>{block.p}</p>;
        if ("ul" in block) return <ul key={index}>{block.ul.map((item) => <li key={item}>{item}</li>)}</ul>;
        if ("steps" in block) return <ol key={index} className={styles.steps}>{block.steps.map((item) => <li key={item}>{item}</li>)}</ol>;
        if ("tip" in block) return <p key={index} className={`${styles.note} ${styles.tip}`}><Lightbulb size={17} aria-hidden="true" /><span><strong>İpucu: </strong>{block.tip}</span></p>;
        if ("warning" in block) return <p key={index} className={`${styles.note} ${styles.warning}`}><TriangleAlert size={17} aria-hidden="true" /><span>{block.warning}</span></p>;
        return (
          <div key={index} className={styles.tableWrap}>
            <table className={styles.table}>
              <thead><tr>{block.table.head.map((cell) => <th key={cell} scope="col">{cell}</th>)}</tr></thead>
              <tbody>{block.table.rows.map((row) => <tr key={row.join("|")}>{row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}</tr>)}</tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}

export function HelpArticlePage({ article }: { article: HelpArticle }) {
  const category = getHelpCategory(article.category);
  const topic = topicOfCategory(article.category);
  const Icon = CATEGORY_ICONS[article.category];
  const siblings = HELP_ARTICLES.filter((item) => item.category === article.category);
  const position = HELP_ARTICLES.indexOf(article);
  const previous = HELP_ARTICLES[position - 1];
  const next = HELP_ARTICLES[position + 1];
  const headings = article.blocks.flatMap((block) => ("h" in block ? [block.h] : []));
  const related = (article.related ?? []).map((slug) => getHelpArticle(slug)).filter((item): item is HelpArticle => Boolean(item));

  return (
    <SiteShell>
      <div className={styles.page} data-header-light="">
      <div className={styles.main}>
        <nav aria-label="Konum">
          <ol className={styles.crumbs}>
            <li><Link href="/help">Yardım merkezi</Link></li>
            <li aria-hidden="true">/</li>
            <li><Link href={`/help/konu/${topic.id}`}>{topic.title}</Link></li>
            <li aria-hidden="true">/</li>
            <li aria-current="page">{article.title}</li>
          </ol>
        </nav>

        <div className={styles.articleLayout}>
          <article className={styles.article} aria-labelledby="article-title">
            <h1 id="article-title">{article.title}</h1>
            <p className={styles.lead}>{article.summary}</p>
            <ul className={styles.meta} aria-label="Rehber bilgileri">
              <li><Icon size={13} aria-hidden="true" />{category.title}</li>
              <li>{article.minutes} dk okuma</li>
              <li>Güncelleme: {HELP_UPDATED}</li>
            </ul>

            <Blocks article={article} />

            {article.actions?.length ? (
              <div className={styles.actions}>
                {article.actions.map((action, index) => (
                  <Button key={action.href} asChild variant={index === 0 ? "default" : "outline"}>
                    <Link href={action.href}>{action.label}<ArrowRight size={16} aria-hidden="true" /></Link>
                  </Button>
                ))}
              </div>
            ) : null}

            <HelpFeedback slug={article.slug} />

            <nav className={styles.pager} aria-label="Önceki ve sonraki rehber">
              {previous ? <Link href={`/help/${previous.slug}`}><small>Önceki</small><strong>{previous.title}</strong></Link> : <span />}
              {next ? <Link href={`/help/${next.slug}`}><small>Sonraki</small><strong>{next.title}</strong></Link> : <span />}
            </nav>
          </article>

          <aside className={styles.aside} aria-label="Rehber gezinmesi">
            <section className={styles.askCard} aria-labelledby="ask-title">
              <h2 id="ask-title">Sorunuz mu var?</h2>
              <p>Qubi bu rehbere ve diğerlerine bakarak saniyeler içinde yanıtlar.</p>
              <AskHelpChatButton prompt={`“${article.title}” rehberini kısaca özetler misiniz?`} className={styles.askCardButton}>Qubi&apos;ye sor</AskHelpChatButton>
            </section>
            {headings.length > 1 ? (
              <section aria-labelledby="toc-title">
                <h2 id="toc-title">Bu sayfada</h2>
                <ul>{headings.map((heading) => <li key={heading}><a href={`#${slugifyHeading(heading)}`}>{heading}</a></li>)}</ul>
              </section>
            ) : null}
            <section aria-labelledby="siblings-title">
              <h2 id="siblings-title">{category.title}</h2>
              <ul>{siblings.map((item) => <li key={item.slug}><Link href={`/help/${item.slug}`} aria-current={item.slug === article.slug ? "page" : undefined}>{item.title}</Link></li>)}</ul>
            </section>
            {related.length ? (
              <section aria-labelledby="related-title">
                <h2 id="related-title">İlgili rehberler</h2>
                <ul>{related.map((item) => <li key={item.slug}><Link href={`/help/${item.slug}`}>{item.title}</Link></li>)}</ul>
              </section>
            ) : null}
            <section aria-labelledby="other-title">
              <h2 id="other-title">Diğer konular</h2>
              <ul>{HELP_TOPICS.filter((item) => item.id !== topic.id).map((item) => <li key={item.id}><Link href={`/help/konu/${item.id}`}>{item.title}</Link></li>)}</ul>
            </section>
          </aside>
        </div>
      </div>
      </div>
    </SiteShell>
  );
}
