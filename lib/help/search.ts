import { HELP_ARTICLES, getHelpCategory, type HelpArticle, type HelpBlock } from "./articles";

/* Yardım makalelerinde arama — arama kutusu ve Qualytiq AI destek aracı aynı sıralamayı kullanır. */

export const foldText = (text: string) => text.toLocaleLowerCase("tr-TR").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ı/g, "i");

/** Sık kullanılan kısa ekleri atarak kökü yaklaştırır ("paketimi" → "paket"). */
const stem = (term: string) => (term.length > 5 ? term.replace(/(larimi|lerimi|lari|leri|imi|umu|ini|unu|lar|ler|mi|mu|yi|yu|si|su|in|un|im|um|i|u|a|e)$/, "") : term);

const STOP = new Set(["ve", "ile", "bir", "bu", "su", "nasil", "neden", "ne", "mi", "mu", "var", "yok", "icin", "gibi", "da", "de", "ben", "benim", "nerede", "hangi", "kac", "olur", "yapilir", "yapabilirim", "istiyorum"]);

export function blockText(block: HelpBlock): string {
  if ("h" in block) return block.h;
  if ("p" in block) return block.p;
  if ("ul" in block) return block.ul.join(" ");
  if ("steps" in block) return block.steps.join(" ");
  if ("tip" in block) return block.tip;
  if ("warning" in block) return block.warning;
  return [block.table.head.join(" "), ...block.table.rows.map((row) => row.join(" "))].join(" ");
}

export function articleText(article: HelpArticle) {
  return article.blocks.map(blockText).join(" ");
}

export function searchHelp(query: string, limit = 8): HelpArticle[] {
  const terms = foldText(query.trim()).split(/[^a-z0-9]+/).filter((term) => term.length > 1 && !STOP.has(term)).map(stem);
  if (!terms.length) return [];
  return HELP_ARTICLES
    .map((article) => {
      const title = foldText(article.title);
      const head = foldText(`${article.summary} ${article.keywords} ${getHelpCategory(article.category).title}`);
      const body = foldText(articleText(article));
      let score = 0;
      let hits = 0;
      for (const term of terms) {
        const inTitle = title.includes(term);
        const inHead = head.includes(term);
        const inBody = body.includes(term);
        if (inTitle || inHead || inBody) hits += 1;
        score += (inTitle ? 4 : 0) + (inHead ? 2 : 0) + (inBody ? 1 : 0);
      }
      // Terimlerin en az yarısı eşleşmeli; tek kelimelik aramada o kelime bulunmalı.
      return { article, score: hits >= Math.ceil(terms.length / 2) ? score + hits * 2 : 0 };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((item) => item.article);
}
