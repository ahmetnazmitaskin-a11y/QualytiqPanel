import type { Metadata } from "next";
import { fitTitle } from "@/lib/site/title";
import { notFound } from "next/navigation";
import { getHelpTopic, topicArticles } from "@/lib/help/topics";
import { HelpTopicPage } from "../../../components/help/help-topic";

type Props = { params: Promise<{ topic: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const topic = getHelpTopic((await params).topic);
  if (!topic) return { title: "Konu bulunamadı — Qualytiq Yardım" };
  return { title: fitTitle(`${topic.title} — Qualytiq Yardım`, `${topic.title} — Qualytiq`), description: `${topic.description} ${topicArticles(topic).length} adım adım rehber.`, alternates: { canonical: `/help/konu/${topic.id}` } };
}

/** Yardım merkezi ana konusu: alt konular ve rehber kartları (app/components/help/help-topic.tsx). */
export default async function HelpTopicRoute({ params }: Props) {
  const topic = getHelpTopic((await params).topic);
  if (!topic) notFound();
  return <HelpTopicPage topicId={topic.id} />;
}
