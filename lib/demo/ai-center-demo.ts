/* AI Merkezi içgörü, risk ve kalite verisi. lib/live-data.ts doldurur: risk ve kalite yorum analizinden,
   içgörü/öneri/aksiyon son AI İçgörüler çalıştırmasından (effort high) (/api/customer/insights/generate) gelir. */

/** Son AI İçgörüler çalıştırmasının başlığı ve özeti. */
export const insightSummary: { headline: string; summary: string; period: string; branch: string; reviewCount: number; createdAt: string; model: string } = { headline: "", summary: "", period: "30", branch: "all", reviewCount: 0, createdAt: "", model: "" };

import type { FeatureToneName } from "./tones";

export const summaryTopics: { label: string; share: number; change: number; tone: FeatureToneName }[] = [];

export const summaryActions: { title: string; detail: string; impact: string }[] = [];

export const summaryRuns: { label: string; time: string; count: number }[] = [];

export type DemoInsight = {
  id: string;
  title: string;
  category: "Operasyon" | "Ürün" | "Hizmet";
  why: string;
  evidence: { name: string; quote: string; branch: string }[];
  suggestion: string;
  impact: number;
  confidence: number;
  tone: FeatureToneName;
};

export const insights: DemoInsight[] = [];

export type DemoRisk = {
  id: string;
  severity: "Kritik" | "Yüksek" | "Orta";
  category: string;
  excerpt: string;
  name: string;
  branch: string;
  platform: string;
  detected: string;
  status: "Açık" | "İncelemede" | "Çözüldü";
  reviewId: number;
};

export const risks: DemoRisk[] = [];

export const riskCategories: { label: string; value: number; tone: FeatureToneName }[] = [];

export const trendSeries = {
  "7": { labels: [], score: [], volume: [] },
  "30": { labels: [], score: [], volume: [] },
  "365": { labels: [], score: [], volume: [] },
} as const;

export const trendMovers: { label: string; change: number; points: number[]; tone: FeatureToneName; note: string; good: boolean }[] = [];

export const seasonality: { month: string; value: number }[] = [];

export type DemoSuggestion = {
  id: string;
  title: string;
  detail: string;
  owner: string;
  scope: string;
  impact: "Yüksek" | "Orta" | "Düşük";
  effort: string;
  sources: number;
  tone: FeatureToneName;
};

export const suggestions: DemoSuggestion[] = [];

export const confidenceBuckets: { label: string; value: number; tone: FeatureToneName }[] = [];

export const qualityChecks: { id: number; name: string; branch: string; score: number; result: "Geçti" | "Yeniden üretildi" | "İncelemeye düştü"; time: string }[] = [];

export const seoKeywords: { keyword: string; mentions: number; change: number; intent: string; points: number[] }[] = [];

export const competitors: { name: string; score: number; volume: number; response: number; you?: boolean }[] = [];

export const competitorTopics: { label: string; you: number; market: number }[] = [];

export const memorySources: { label: string; value: number; detail: string; tone: FeatureToneName }[] = [];

export const memoryPatterns: { title: string; strength: number; source: string }[] = [];

export const memoryTimeline: { time: string; text: string }[] = [];
