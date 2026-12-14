import type { Metadata } from "next";
import { fitTitle } from "@/lib/site/title";
import { notFound } from "next/navigation";
import { getHelpArticle, HELP_CATEGORIES } from "@/lib/help/articles";
import { articleLd, breadcrumbLd, organizationLd } from "@/lib/site/structured-data";
import { JsonLd } from "../../components/site/json-ld";
import { HelpArticlePage } from "../../components/help/help-article";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const article = getHelpArticle((await params).slug);
  return article ? { title: fitTitle(`${article.title} — Qualytiq Yardım`, `${article.title} — Qualytiq`, article.title), description: article.summary, alternates: { canonical: `/help/${article.slug}` } } : { title: "Rehber bulunamadı — Qualytiq Yardım" };
}

export default async function HelpArticleRoute({ params }: Props) {
  const article = getHelpArticle((await params).slug);
  if (!article) notFound();
  const path = `/help/${article.slug}`;
  const category = HELP_CATEGORIES.find((item) => item.id === article.category);
  return (
    <>
      <JsonLd
        nodes={[
          organizationLd(),
          articleLd({ title: article.title, summary: article.summary, path }),
          breadcrumbLd([{ name: "Yardım Merkezi", path: "/help" }, ...(category ? [{ name: category.title, path: `/help#${category.id}` }] : []), { name: article.title, path }]),
        ]}
      />
      <HelpArticlePage article={article} />
    </>
  );
}
