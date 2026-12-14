"use client";

import { AiReplies } from "./ai-replies";
import { AiInsightsHub, AiRiskQualityHub } from "./ai-hubs";
import type { AiSection } from "./ai-shared";

/* AI Merkezi: bir ana görünüm (AI Yanıtlar) ve iki alt görünüm. */
export default function AiCenter({ section = "replies", initialReviewId }: { section?: AiSection; initialReviewId?: number }) {
  if (section === "insights") return <AiInsightsHub />;
  if (section === "risks") return <AiRiskQualityHub />;
  return <AiReplies key={initialReviewId ?? "queue"} initialReviewId={initialReviewId} />;
}
