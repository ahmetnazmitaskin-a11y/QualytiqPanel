import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLegalDocument, legalDescription } from "@/lib/legal/documents";
import { LegalArticle } from "../../components/legal/legal-layout";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const document = getLegalDocument((await params).slug);
  return document ? { title: `${document.title} — Qualytiq`, description: legalDescription(document.summary), alternates: { canonical: `/legal/${document.slug}` } } : { title: "Belge bulunamadı — Qualytiq" };
}

export default async function LegalDocumentRoute({ params }: Props) {
  const document = getLegalDocument((await params).slug);
  if (!document) notFound();
  return <LegalArticle document={document} />;
}
