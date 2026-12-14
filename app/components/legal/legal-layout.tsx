import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft, ArrowRight, CircleCheck, Eye, FileText, Lock, ScrollText, type SiteIcon } from "../site/icons";
import { LEGAL_DOCUMENTS, LEGAL_UPDATED, LEGAL_VERSION, type LegalCategory, type LegalDocument } from "@/lib/legal/documents";
import { slugifyHeading } from "@/lib/help/articles";
import { PageHero, Window } from "../site/primitives";
import { SiteShell } from "../site/site-shell";
import site from "../site/site.module.css";
import styles from "./legal.module.css";

/*
 * Yasal metinler (2026-12-05: site kabuğuna taşındı). Dizin: site hero'su + kategori kartları; belge: yan menü + belge
 * kartı. Üst menü ve alt bilgi SiteShell'den gelir; SiteShell içerik için <main id="site-main"> açtığı için burada <div>.
 */

const CATEGORY_ORDER: LegalCategory[] = ["Sözleşme", "Gizlilik", "Rıza", "Bilgilendirme"];

function LegalNav({ current }: { current: string }) {
  return (
    <nav className={styles.nav} aria-label="Yasal metinler">
      <Link href="/legal" className={styles.navAll}>Tüm yasal metinler</Link>
      {CATEGORY_ORDER.map((category) => (
        <div key={category} className={styles.navGroup}>
          <span>{category}</span>
          <ul>
            {LEGAL_DOCUMENTS.filter((document) => document.category === category).map((document) => (
              <li key={document.slug}><Link href={`/legal/${document.slug}`} aria-current={document.slug === current ? "page" : undefined}>{document.title}</Link></li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

const versionNote = () => `Sürüm ${LEGAL_VERSION} · Son güncelleme ${LEGAL_UPDATED}`;

/** Belge sayfası kabuğu: açık kanvas, üst menü yüksekliği kadar boşluk, solda yapışkan yan menü. */
function ArticleShell({ current, children }: { current: string; children: ReactNode }) {
  return (
    <SiteShell>
      <div className={styles.page} data-header-light="">
        <div className={styles.body}>
          <LegalNav current={current} />
          <div id="legal-main" tabIndex={-1} className={styles.main}>{children}</div>
        </div>
        <p className={styles.footer}>{versionNote()}</p>
      </div>
    </SiteShell>
  );
}

/* Dizin kategorileri: her kategori sayfayı kaplayan büyük bir kart (sırayla koyu ve açık); solda büyük ikon karosu ve açıklama, sağda belgeler büyük kartlarda. */
const CATEGORY_INFO: Record<LegalCategory, { text: string; icon: SiteIcon }> = {
  Sözleşme: { text: "Hizmeti kullanma koşulları, kabul edilebilir kullanım kuralları ve iptal, iade ve cayma hakları.", icon: ScrollText },
  Gizlilik: { text: "Kişisel verilerin hangi amaçla işlendiği, nasıl saklandığı ve haklarınızı nasıl kullanacağınız.", icon: Lock },
  Rıza: { text: "Pazarlama iletişimi ve yurt dışına aktarım için açık rızanızı istediğimiz metinler.", icon: CircleCheck },
  Bilgilendirme: { text: "Yapay zekâ kullanımı, alt işleyenler, künye ve erişilebilirlik hakkında bilgilendirme.", icon: Eye },
};

export function LegalIndex() {
  return (
    <SiteShell>
      <PageHero tone="editorial" facts={[{ value: String(LEGAL_DOCUMENTS.length), label: "belge" }, { value: String(CATEGORY_ORDER.length), label: "kategori" }]} eyebrow="Yasal" title={<>Yasal metinler. <em>Açıkça yazılmış.</em></>} lead="Qualytiq’i kullanırken geçerli sözleşmeler, gizlilik bildirimleri ve rıza metinleri tek yerde." />
      <Window>
        <div className={site.section} style={{ paddingBottom: 0 }}>
          <div className={site.container}>
            <p className={styles.draft} role="note">Bu metinler taslaktır ve hukuki inceleme sonrası kesinleşecektir. Köşeli parantez içindeki alanlar şirket tescili tamamlandığında doldurulacaktır.</p>
          </div>
        </div>
        {CATEGORY_ORDER.map((category, index) => {
          const documents = LEGAL_DOCUMENTS.filter((document) => document.category === category);
          const id = `legal-${slugifyHeading(category)}`;
          const CategoryIcon = CATEGORY_INFO[category].icon;
          return (
            <section key={category} className={`${index % 2 === 0 ? site.ink : styles.bigLight} ${styles.bigGroup}`} data-reverse={index % 2 === 1 || undefined} aria-labelledby={id}>
              <div className={styles.bigIntro}>
                <span className={styles.bigMark} aria-hidden="true"><CategoryIcon size={34} /></span>
                <p className={site.eyebrow}>{documents.length} belge</p>
                <h2 id={id} className={site.h2}>{category}</h2>
                <p className={site.lead}>{CATEGORY_INFO[category].text}</p>
              </div>
              <ul className={styles.bigDocs}>
                {documents.map((document) => (
                  <li key={document.slug}>
                    <Link href={`/legal/${document.slug}`} className={styles.bigDoc}>
                      <span className={styles.bigDocIcon}><FileText size={20} aria-hidden="true" /></span>
                      <strong>{document.title}</strong>
                      <span>{document.summary}</span>
                      <em>Okuyun<ArrowRight size={15} aria-hidden="true" /></em>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
        <div className={site.container}><p className={styles.version}>{versionNote()}</p></div>
        <div style={{ height: "clamp(48px, 6vw, 96px)" }} aria-hidden="true" />
      </Window>
    </SiteShell>
  );
}

export function LegalArticle({ document }: { document: LegalDocument }) {
  const headings = document.blocks.flatMap((block) => ("h" in block ? [block.h] : []));
  return (
    <ArticleShell current={document.slug}>
      <article className={styles.article} aria-labelledby="legal-title">
        <Link href="/legal" className={styles.back}><ArrowLeft size={16} aria-hidden="true" />Tüm yasal metinler</Link>
        <h1 id="legal-title">{document.title}</h1>
        <p className={styles.lead}>{document.summary}</p>
        <ul className={styles.meta} aria-label="Belge bilgileri">
          <li>{document.category}</li>
          <li>{document.markets}</li>
          <li>Sürüm {LEGAL_VERSION} · {LEGAL_UPDATED}</li>
        </ul>
        <p className={styles.draft} role="note">Taslak metin — hukuki inceleme sonrası kesinleşecektir.</p>
        {headings.length > 1 ? (
          <nav className={styles.toc} aria-labelledby="legal-toc-title">
            <h2 id="legal-toc-title">Bu sayfada</h2>
            <ul>{headings.map((heading) => <li key={heading}><a href={`#${slugifyHeading(heading)}`}>{heading}</a></li>)}</ul>
          </nav>
        ) : null}
        <div className={styles.prose}>
          {document.blocks.map((block, index) => {
            if ("h" in block) return <h2 key={index} id={slugifyHeading(block.h)}>{block.h}</h2>;
            if ("ul" in block) return <ul key={index}>{block.ul.map((item) => <li key={item}>{item}</li>)}</ul>;
            return <p key={index}>{block.p}</p>;
          })}
        </div>
      </article>
    </ArticleShell>
  );
}
