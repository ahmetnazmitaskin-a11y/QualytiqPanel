/* Yorum verisinin sunucu ↔ istemci sözleşmesi (çalışma zamanı bağımlılığı yok). */

/** Taslak geçmişi kaydı (Envanter §9.1): AI taslağı, kullanıcı düzenlemesi, reddedilen taslak veya yayınlanan yanıt. */
export type DraftHistoryEntry = { at: string; source: "ai" | "edit" | "rejected" | "published"; text: string; by?: string; note?: string };

export type ReviewStatus = "pending" | "draft" | "manual-review" | "answered" | "archived";

export type ReviewDto = {
  id: number;
  platform: string;
  branch: string;
  author: string;
  rating: number;
  text: string;
  language: string;
  reviewAt: string;
  receivedAt: string;
  status: ReviewStatus;
  sentiment: "Olumlu" | "Nötr" | "Olumsuz" | null;
  priority: "Kritik" | "Yüksek" | "Normal" | null;
  topic: string | null;
  topics: string[];
  keywords: string[];
  riskLevel: "none" | "low" | "medium" | "high" | "critical";
  riskCategory: string | null;
  riskReason: string | null;
  confidence: number | null;
  analyzed: boolean;
  draft: string | null;
  draftConfidence: number | null;
  draftAt: string | null;
  reply: string | null;
  replySource: string | null;
  repliedAt: string | null;
  repliedBy: string | null;
  archiveReason: string | null;
  isTest: boolean;
  aiError: string | null;
  /** AI hattı durumu (Envanter §8.2): idle | queued | requeued | processing | analysis | generation | quality | humanize | publishing | done | manual | failed */
  pipelineStatus: string;
  pipelineNote: string | null;
  pipelineStepAt: string | null;
  pipelineAttempts: number;
  pipelineLog: { step: string; label: string; startedAt: string; endedAt: string; effort?: string; inputTokens?: number; outputTokens?: number; reasoningTokens?: number; costMicros?: number; note?: string }[];
  queuedAt: string | null;
  qualityScore: number | null;
  draftHistory: DraftHistoryEntry[];
  /** Reddedilen taslak için kullanıcının geri bildirimi; bir sonraki üretimde talimat olarak kullanılır. */
  userFeedback: string | null;
  /** Karar politikası: son karar, gerekçe kodları, acil bildirim, otomatik yayın zamanı (geri alma süresi), toplu içe aktarım. */
  decisionOutcome: "NO_ACTION" | "BLOCKED" | "DRAFT_ONLY" | "AUTO" | null;
  decisionReasons: string[];
  decisionUrgent: boolean;
  publishAt: string | null;
  imported: boolean;
  /** Platforma yayın: sent (platformda) | moderation (platform onayında) | manual (elle yayınlanmalı) | failed; null = platform kaydı yok (test). */
  externalUrl: string | null;
  publishState: "sent" | "moderation" | "manual" | "failed" | null;
  publishError: string | null;
};

export type ConnectionDto = { provider: string; status: string; lastSyncAt: string | null; error: string | null; syncCount: number };

export type InsightRun = {
  id: string;
  model: string;
  createdAt: string;
  payload: {
    headline: string; summary: string; period: string; branch: string; reviewCount: number;
    insights: { id: string; title: string; category: "Operasyon" | "Ürün" | "Hizmet"; why: string; suggestion: string; impact: number; confidence: number; evidence: { reviewId: number; name: string; quote: string; branch: string }[] }[];
    suggestions: { id: string; title: string; detail: string; owner: string; scope: string; impact: "Yüksek" | "Orta" | "Düşük"; effort: string; sources: number }[];
    actions: { title: string; detail: string }[];
    seoKeywords: { keyword: string; intent: string; mentions: number }[];
  } | null;
};

export type CrisisDto = { branch: string; reviewCount: number; startedAt: string };

export type WorkspaceSnapshot = {
  reviews: ReviewDto[];
  connections: ConnectionDto[];
  insights: InsightRun | null;
  settings: Record<string, unknown>;
  fetchedAt: string;
  /** Kriz modundaki şubeler (B09). */
  crises?: CrisisDto[];
};
