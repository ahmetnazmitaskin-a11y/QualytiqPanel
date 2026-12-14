/* eslint-disable @next/next/no-html-link-for-pages -- Yasal metinler düz bağlantıdır (eski güvenlik sayfasındaki gibi). */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowRight, Brain, FileText, ShieldCheck, TriangleAlert, UserCheck } from "@/app/components/site/icons";
import { Button } from "@/components/ui/button";
import { getLegalDocument, legalDescription, LEGAL_UPDATED, LEGAL_VERSION, type LegalBlock } from "@/lib/legal/documents";
import { PageHero, Window } from "../../components/site/primitives";
import { SiteShell } from "../../components/site/site-shell";
import site from "../../components/site/site.module.css";
import styles from "../../components/site/transparency.module.css";

const SLUG = "yapay-zeka-seffaflik";

export function generateMetadata(): Metadata {
  const document = getLegalDocument(SLUG);
  return document ? { title: `${document.title} — Qualytiq`, description: legalDescription(document.summary), alternates: { canonical: `/legal/${SLUG}` } } : {};
}

const TONES = ["violet", "teal", "ocean", "amber"] as const;
const ICONS = [Brain, UserCheck, ShieldCheck, TriangleAlert];

/** Bölümün ilk cümlesi (paragrafsa) ya da ilk maddesi: "Kısaca" kartı belgeden birebir alıntıdır, yeni iddia eklemez. */
function firstLine(blocks: LegalBlock[]) {
  const block = blocks[0];
  if (!block) return "";
  // "Başlık: açıklama" biçimli liste başlıklarıyla özetlenir; düz liste ilk maddesini gösterir.
  if ("ul" in block) return block.ul.length > 1 && block.ul.every((item) => item.includes(":")) ? `${block.ul.length} alan: ${block.ul.map((item) => item.split(":")[0]).join(", ")}.` : block.ul[0];
  if ("p" in block) return block.p.split(/(?<=\.)\s/)[0];
  return "";
}

/*
 * Yapay Zekâ Kullanım ve Şeffaflık Bildirimi (2026-12-06, baştan): metin değişmedi, belge lib/legal/documents.ts'ten olduğu
 * gibi okunur. Giriş: başlık, belge bilgileri ve belgenin kendi cümlelerinden "Kısaca" kartı. Gövde: solda yapışkan içindekiler,
 * sağda numaralı bölüm kartları (her bölüm kendi tonunda ikonla). Taslak uyarısı gizlenmez, sakin bir notla görünür kalır.
 */
export default function AiTransparencyPage() {
  const document = getLegalDocument(SLUG);
  if (!document) notFound();
  const groups: { h: string; blocks: LegalBlock[] }[] = [];
  for (const block of document.blocks) {
    if ("h" in block) groups.push({ h: block.h, blocks: [] });
    else groups.at(-1)?.blocks.push(block);
  }
  const anchor = (index: number) => `bolum-${index + 1}`;
  return (
    <SiteShell>
      <PageHero tone="document" eyebrow="Yapay zekâ şeffaflığı" title={document.title} lead={document.summary} aside={
            <aside className={styles.glance} aria-labelledby="glance-title">
              <p id="glance-title" className={styles.glanceTitle}><ShieldCheck size={16} weight="bold" aria-hidden="true" />Kısaca</p>
              <ol>
                {groups.map((group, index) => {
                  const Icon = ICONS[index % ICONS.length];
                  return (
                    <li key={group.h} data-tone={TONES[index % TONES.length]}>
                      <span className={styles.glanceIcon}><Icon size={16} aria-hidden="true" /></span>
                      <span><a href={`#${anchor(index)}`}>{group.h}</a><small>{firstLine(group.blocks)}</small></span>
                    </li>
                  );
                })}
              </ol>
            </aside>
          }>
        <ul className={styles.meta} aria-label="Belge bilgileri">
          <li><FileText size={14} aria-hidden="true" />Sürüm {LEGAL_VERSION} · {LEGAL_UPDATED}</li>
          <li>{document.markets}</li>
          <li>{document.category}</li>
        </ul>
      </PageHero>

      <Window>
        <section className={site.section} aria-labelledby="doc-title">
          <div className={site.container}>
            <h2 id="doc-title" className="sr-only">Bildirimin tamamı</h2>
            <p className={styles.draft} role="note"><TriangleAlert size={16} aria-hidden="true" />Taslak metin — hukuki inceleme sonrası kesinleşecektir.</p>
            <div className={styles.doc}>
              <nav className={styles.toc} aria-label="İçindekiler">
                <p>İçindekiler</p>
                <ol>{groups.map((group, index) => <li key={group.h}><a href={`#${anchor(index)}`}><b>{String(index + 1).padStart(2, "0")}</b>{group.h}</a></li>)}</ol>
              </nav>
              <div className={styles.sections}>
                {groups.map((group, index) => {
                  const Icon = ICONS[index % ICONS.length];
                  return (
                    <article key={group.h} id={anchor(index)} className={styles.section} data-tone={TONES[index % TONES.length]} aria-labelledby={`${anchor(index)}-h`}>
                      <header>
                        <span className={styles.sectionIcon}><Icon size={20} aria-hidden="true" /></span>
                        <span className={styles.sectionNum}>{String(index + 1).padStart(2, "0")}</span>
                        <h3 id={`${anchor(index)}-h`}>{group.h}</h3>
                      </header>
                      {group.blocks.map((block, blockIndex) => ("ul" in block
                        ? <ul key={blockIndex} className={styles.list}>{block.ul.map((item) => <li key={item}>{item}</li>)}</ul>
                        : "p" in block ? <p key={blockIndex}>{block.p}</p> : null))}
                    </article>
                  );
                })}
                <div className={styles.contact}>
                  <span><strong>Sorunuz mu var?</strong><small>Yapay zekâ kullanımımızla ilgili her soruyu yanıtlarız.</small></span>
                  <div className={styles.contactActions}>
                    <Button asChild variant="outline"><a href="/iletisim?konu=diger">Bize yazın</a></Button>
                    <a className={site.textLink} href="/legal">Tüm yasal metinler<ArrowRight size={15} aria-hidden="true" /></a>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </Window>
    </SiteShell>
  );
}
