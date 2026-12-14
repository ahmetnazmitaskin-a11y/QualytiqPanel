import { normalizeReviewAvatarSeed } from "@/lib/reviews/avatar";

/* Yorum verisi: Yorumlar, AI Merkezi ve Ana sayfa aynı kaynağı kullanır. Dizi lib/live-data.ts tarafından
   sunucudaki yorumlarla (/api/customer/workspace) yerinde doldurulur; yeni hesapta boştur. */

export type DemoReviewStatus = "pending" | "draft" | "manual-review" | "answered" | "archived";
export type DemoPriority = "Kritik" | "Yüksek" | "Normal";
export type DemoSentiment = "Olumlu" | "Nötr" | "Olumsuz";
export type DemoLanguage = "tr" | "en" | "de";

export type DemoReview = {
  id: number;
  name: string;
  branch: string;
  platform: string;
  rating: number;
  age: string;
  text: string;
  status: DemoReviewStatus;
  priority: DemoPriority;
  sentiment: DemoSentiment;
  confidence: number;
  language: DemoLanguage;
  topic: string;
  avatarSeed: string;
  draft?: string;
  reply?: string;
  archiveReason?: string;
  reviewAt?: string;
  riskLevel?: "none" | "low" | "medium" | "high" | "critical";
  riskCategory?: string;
  riskReason?: string;
  analyzed?: boolean;
  aiError?: string;
  replySource?: string;
  repliedAt?: string;
  isTest?: boolean;
  /** AI hattı (lib/reviews/pipeline.ts): sunucudaki kuyruktan anlık gelir. */
  pipelineStatus?: string;
  pipelineNote?: string;
  pipelineStepAt?: string;
  pipelineLog?: { step: string; label: string; startedAt: string; endedAt: string; effort?: string; note?: string; reasons?: string[] }[];
  queuePosition?: number;
  qualityScore?: number | null;
  draftHistory?: { at: string; source: "ai" | "edit" | "rejected" | "published"; text: string; by?: string; note?: string }[];
  userFeedback?: string;
  receivedAt?: string;
  /** Karar politikası: sonuç, gerekçe kodları, acil bildirim, otomatik yayın zamanı. */
  decisionOutcome?: "NO_ACTION" | "BLOCKED" | "DRAFT_ONLY" | "AUTO" | null;
  decisionReasons?: string[];
  decisionUrgent?: boolean;
  publishAt?: string | null;
  /** Platforma yayın durumu (lib/integrations): platformda, platform onayında, elle yayınlanacak veya başarısız. */
  externalUrl?: string | null;
  publishState?: "sent" | "moderation" | "manual" | "failed" | null;
  publishError?: string | null;
};

type Seed = Omit<DemoReview, "avatarSeed">;

const seeds: Seed[] = [];

export const demoReviews: readonly DemoReview[] = seeds.map((review) => ({
  ...review,
  avatarSeed: `review-${review.id}-${normalizeReviewAvatarSeed(review.name)}`,
}));

export const reviewStatusLabels: Record<DemoReviewStatus, string> = {
  pending: "Yanıt bekliyor",
  draft: "Taslak hazır",
  "manual-review": "İnceleme bekliyor",
  answered: "Yanıtlandı",
  archived: "Arşivlendi",
};

export const replyableStatuses: readonly DemoReviewStatus[] = ["pending", "draft"];

export function createDemoDraft(review: DemoReview, revision = 0) {
  const firstName = review.name.split(" ")[0];
  const openers = [
    `Merhaba ${firstName}, geri bildiriminizi paylaştığınız için teşekkür ederiz.`,
    `Merhaba ${firstName}, zaman ayırıp yorum yaptığınız için çok teşekkürler.`,
  ];
  const middle = review.rating <= 2
    ? `${review.topic} konusundaki deneyiminizi ${review.branch} ekibimizle öncelikli olarak inceliyoruz.`
    : review.rating === 3
      ? `${review.topic} konusundaki notunuzu ${review.branch} ekibimizle paylaştık ve süreci takip ediyoruz.`
      : `${review.branch} ekibimiz güzel sözlerinizi duyduğunda çok sevinecek.`;
  const closing = review.rating <= 3
    ? "Size doğrudan yardımcı olabilmemiz için bizimle özel mesaj üzerinden iletişime geçebilirsiniz."
    : "Sizi yeniden ağırlamayı dört gözle bekliyoruz.";
  return `${openers[revision % openers.length]} ${middle} ${closing}`;
}

/* Yorum kuyruğu sayıları tek kaynaktan: menü rozeti, ana sayfa kartı ve Yorumlar aynı değeri gösterir. */
const isOpenReview = (review: DemoReview) => review.status !== "answered" && review.status !== "archived";
/** Kriz modundaki şubeler (karar politikası B09); canlı veriden doldurulur. */
export const activeCrises: { branch: string; reviewCount: number; startedAt: string }[] = [];

export const reviewQueueSummary: { awaiting: number; critical: number } = {
  awaiting: demoReviews.filter((review) => review.status === "pending" || review.status === "draft").length,
  critical: demoReviews.filter((review) => isOpenReview(review) && review.priority === "Kritik").length,
};

/** Ana sayfa ve Analizler dönem özetleri (lib/reviews/analytics.ts ile hesaplanır). */
export type { PeriodDataset } from "@/lib/reviews/analytics";
import type { PeriodDataset } from "@/lib/reviews/analytics";
const emptyPeriod = (): PeriodDataset => ({ score: 0, newReviews: 0, response: 0, responseMinutes: 0, total: 0, positive: 0, neutral: 0, negative: 0, trend: 0, previousReviews: 0, previousResponse: 0, volumeSeries: [], responseSeries: [], chart: [] });
export const periodDatasets: Record<"1" | "7" | "30" | "365", PeriodDataset> = { "1": emptyPeriod(), "7": emptyPeriod(), "30": emptyPeriod(), "365": emptyPeriod() };
