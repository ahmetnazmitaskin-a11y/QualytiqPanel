import type { FeatureToneName } from "@/lib/demo/tones";
import { REVIEW_PLATFORMS, sourceLabel } from "@/lib/platforms";
import type { ConnectionDto, ReviewDto } from "./types";

/*
 * Yorumlardan bütün panel göstergelerini hesaplayan saf fonksiyonlar. İstemci (lib/live-data.ts) ve sunucu
 * (Qualytiq AI araçları) aynı hesaplamayı kullanır; böylece Ana sayfa, Analizler, Şubeler, Raporlar ve AI aynı sayıyı gösterir.
 */

const DAY = 86_400_000;
const PLATFORM_TONES: Record<string, FeatureToneName> = Object.fromEntries(REVIEW_PLATFORMS.map((platform) => [platform.name, platform.tone]));
const BRANCH_TONES: FeatureToneName[] = ["violet", "teal", "amber", "green", "coral", "rose", "slate"];
const MONTH_SHORT = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
export const RISK_COLUMNS = ["Hizmet", "Ürün", "Sağlık", "Teslimat", "Hukuki"] as const;

const round = (value: number, digits = 2) => Number(value.toFixed(digits));
const avg = (values: number[]) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0);
const pct = (count: number, total: number) => (total ? Math.round((count / total) * 100) : 0);
const time = (iso: string | null) => (iso ? new Date(iso).getTime() : 0);

export function ageLabel(iso: string, now = Date.now()) {
  const minutes = Math.max(1, Math.round((now - time(iso)) / 60_000));
  if (minutes < 60) return `${minutes} dk`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} saat`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} gün`;
  return `${Math.round(days / 30)} ay`;
}

const isOpen = (review: ReviewDto) => review.status !== "answered" && review.status !== "archived";
// Göstergeler gerçek müşteri yorumlarından hesaplanır: arşivlenen ve test yorumları girmez (Raporlar ile aynı kapsam).
const active = (reviews: ReviewDto[]) => reviews.filter((review) => review.status !== "archived" && !review.isTest);
const within = (reviews: ReviewDto[], from: number, to: number) => reviews.filter((review) => time(review.reviewAt) >= from && time(review.reviewAt) < to);
const responseMinutes = (reviews: ReviewDto[]) => {
  const answered = reviews.filter((review) => review.repliedAt);
  return Math.round(avg(answered.map((review) => Math.max(1, (time(review.repliedAt) - time(review.reviewAt)) / 60_000))));
};

function topCounts(values: string[], limit: number) {
  const counts = new Map<string, number>();
  for (const value of values) if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  return Array.from(counts, ([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count).slice(0, limit);
}

/** Son 6 ayın etiketleri ve aylık ortalama puanı. */
function monthlyTrend(reviews: ReviewDto[], now: number) {
  const months = Array.from({ length: 6 }, (_, index) => { const date = new Date(now); date.setDate(1); date.setMonth(date.getMonth() - (5 - index)); return date; });
  const labels = months.map((date) => MONTH_SHORT[date.getMonth()]);
  const values = months.map((date) => {
    const inMonth = reviews.filter((review) => { const reviewDate = new Date(review.reviewAt); return reviewDate.getMonth() === date.getMonth() && reviewDate.getFullYear() === date.getFullYear(); });
    return inMonth.length ? round(avg(inMonth.map((review) => review.rating))) : 0;
  });
  // Boş aylar önceki değeri taşır; çizgi sıfıra düşmez.
  let last = values.find((value) => value > 0) ?? 0;
  return { labels, values: values.map((value) => { if (value > 0) last = value; return last; }) };
}

export type PeriodKey = "1" | "7" | "30" | "365";
export type PeriodDataset = { score: number; newReviews: number; response: number; responseMinutes: number; total: number; positive: number; neutral: number; negative: number; trend: number; previousReviews: number; previousResponse: number; volumeSeries: number[]; responseSeries: number[]; chart: { label: string; value: number; volume: number }[] };

/**
 * Dönem penceresi: 7/30/365 gün takvim günüyle hesaplanır (bugün dahil, gece yarısından) — Raporlar'daki
 * "Son 30 gün" ile birebir aynı aralık. 1 gün kayan son 24 saattir.
 */
export function periodWindow(days: number, now: number) {
  if (days === 1) return { from: now - DAY, to: now + DAY, span: DAY };
  const date = new Date(now);
  const today = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  return { from: today - (days - 1) * DAY, to: today + DAY, span: days * DAY };
}

function periodDataset(reviews: ReviewDto[], days: number, now: number): PeriodDataset {
  const window = periodWindow(days, now);
  const current = within(active(reviews), window.from, window.to);
  const previous = within(active(reviews), window.from - window.span, window.from);
  const score = round(avg(current.map((review) => review.rating)));
  const previousScore = avg(previous.map((review) => review.rating));
  const buckets = days === 1 ? 6 : days === 7 ? 7 : days === 30 ? 10 : 12;
  const span = window.span / buckets;
  const chart = Array.from({ length: buckets }, (_, index) => {
    const from = window.from + index * span;
    const items = within(current, from, from + span);
    // Etiket aralığın son günüdür (gece yarısı sınırı ertesi güne kaymasın); 24 saatlik görünümde saat sonu.
    const date = new Date(from + span - (days === 1 ? 0 : 1));
    const label = days === 1 ? `${String(date.getHours()).padStart(2, "0")}:00` : days === 365 ? MONTH_SHORT[date.getMonth()] : `${date.getDate()} ${MONTH_SHORT[date.getMonth()]}`;
    return { label, value: items.length ? round(avg(items.map((review) => review.rating))) : 0, volume: items.length };
  });
  let carry = chart.find((point) => point.value > 0)?.value ?? score;
  for (const point of chart) { if (point.value > 0) carry = point.value; else point.value = carry; }
  const answered = (items: ReviewDto[]) => pct(items.filter((review) => review.status === "answered").length, items.length);
  // Haftalık grafik, Son 7 gün özetiyle aynı takvim gününde biter.
  const weekEnd = periodWindow(7, now).to;
  const weeks = Array.from({ length: 7 }, (_, index) => within(active(reviews), weekEnd - (7 - index) * 7 * DAY, weekEnd - (6 - index) * 7 * DAY));
  return {
    score, newReviews: current.length, total: current.length, response: answered(current),
    responseMinutes: responseMinutes(current), positive: pct(current.filter((review) => review.sentiment === "Olumlu").length, current.length),
    neutral: pct(current.filter((review) => review.sentiment === "Nötr").length, current.length), negative: pct(current.filter((review) => review.sentiment === "Olumsuz").length, current.length),
    trend: previous.length && current.length ? round(score - previousScore) : 0, previousReviews: previous.length, previousResponse: answered(previous),
    volumeSeries: weeks.map((week) => week.length), responseSeries: weeks.map((week) => answered(week)), chart,
  };
}

export function computeWorkspace(reviews: ReviewDto[], connections: ConnectionDto[], now = Date.now()) {
  const live = active(reviews);
  const month = periodWindow(30, now);
  const last30 = within(live, month.from, month.to);
  const prev30 = within(live, month.from - month.span, month.from);

  /* ---------------- Platformlar */
  const platformNames = Array.from(new Set(live.map((review) => review.platform)));
  const platformStats = platformNames.map((name) => {
    const items = live.filter((review) => review.platform === name);
    const recent = last30.filter((review) => review.platform === name);
    const before = prev30.filter((review) => review.platform === name);
    const negative = items.filter((review) => review.sentiment === "Olumsuz");
    return {
      name, key: name,
      score: round(avg(items.map((review) => review.rating))),
      delta: recent.length && before.length ? round(avg(recent.map((review) => review.rating)) - avg(before.map((review) => review.rating))) : 0,
      volume: items.length, response: pct(items.filter((review) => review.status === "answered").length, items.length), responseMinutes: responseMinutes(items),
      positive: pct(items.filter((review) => review.sentiment === "Olumlu").length, items.length), neutral: pct(items.filter((review) => review.sentiment === "Nötr").length, items.length), negative: pct(negative.length, items.length),
      topic: topCounts(items.map((review) => review.topic ?? ""), 1)[0]?.label ?? "—",
      praise: topCounts(items.filter((review) => review.sentiment === "Olumlu").map((review) => review.topic ?? ""), 3).map((item) => item.label),
      complaints: topCounts(negative.map((review) => review.topic ?? ""), 3).map((item) => item.label),
      stars: [5, 4, 3, 2, 1].map((star) => pct(items.filter((review) => review.rating === star).length, items.length)) as [number, number, number, number, number],
      tone: PLATFORM_TONES[name] ?? "slate", trend: monthlyTrend(items, now).values,
    };
  }).sort((a, b) => b.volume - a.volume);

  /* ---------------- Şubeler */
  const branchNames = Array.from(new Set(live.map((review) => review.branch)));
  const riskOpen = (items: ReviewDto[]) => items.filter((review) => isOpen(review) && (review.riskLevel === "high" || review.riskLevel === "critical" || review.priority === "Kritik"));
  const branchStats = branchNames.map((name, index) => {
    const items = live.filter((review) => review.branch === name);
    const recent = last30.filter((review) => review.branch === name);
    const before = prev30.filter((review) => review.branch === name);
    const negative = items.filter((review) => review.sentiment === "Olumsuz");
    return {
      name, region: name, score: round(avg(items.map((review) => review.rating))),
      delta: recent.length && before.length ? round(avg(recent.map((review) => review.rating)) - avg(before.map((review) => review.rating))) : 0,
      volume: items.length, responseMinutes: responseMinutes(items), satisfaction: pct(items.filter((review) => review.rating >= 4).length, items.length),
      risk: riskOpen(items).length, issue: topCounts(negative.map((review) => review.topic ?? ""), 1)[0]?.label ?? "Belirgin şikâyet yok",
      tone: BRANCH_TONES[index % BRANCH_TONES.length], trend: monthlyTrend(items, now).values, manager: "—",
      connected: new Set(items.map((review) => review.platform)).size,
    };
  }).sort((a, b) => b.volume - a.volume);

  const branchProfiles = Object.fromEntries(branchStats.map((branch) => {
    const items = live.filter((review) => review.branch === branch.name);
    const weeks = Array.from({ length: 6 }, (_, index) => within(items, now - (6 - index) * 7 * DAY, now - (5 - index) * 7 * DAY));
    return [branch.name, {
      city: "", country: "Türkiye", status: "Aktif" as const, tags: [] as string[], aiReplyRate: pct(items.filter((review) => review.replySource === "ai" || review.replySource === "ai_edited").length, Math.max(1, items.filter((review) => review.reply).length)),
      dailyReviews: round(within(items, now - 30 * DAY, now + DAY).length / 30, 1), pending: items.filter((review) => review.status === "pending" || review.status === "draft").length,
      unresolved: riskOpen(items).length, lastReview: items[0] ? ageLabel(items[0].reviewAt, now) : "—",
      platformScores: Object.fromEntries(Array.from(new Set(live.map((review) => review.platform))).map((platform) => { const list = items.filter((review) => review.platform === platform); return [platform, list.length ? round(avg(list.map((review) => review.rating))) : null]; })),
      praise: topCounts(items.filter((review) => review.sentiment === "Olumlu").map((review) => review.topic ?? ""), 3).map((item) => item.label),
      complaints: topCounts(items.filter((review) => review.sentiment === "Olumsuz").map((review) => review.topic ?? ""), 3).map((item) => item.label),
      volumeTrend: weeks.map((week) => week.length), responseTrend: weeks.map((week) => responseMinutes(week)),
    }];
  }));

  /* ---------------- Konular */
  const sentimentKey = { Olumlu: "positive", Nötr: "neutral", Olumsuz: "negative" } as const;
  const topicsBySentiment = { positive: [] as { label: string; share: number; change: number; mentions: number }[], neutral: [] as { label: string; share: number; change: number; mentions: number }[], negative: [] as { label: string; share: number; change: number; mentions: number }[] };
  for (const [sentiment, key] of Object.entries(sentimentKey) as [keyof typeof sentimentKey, (typeof sentimentKey)[keyof typeof sentimentKey]][]) {
    const items = live.filter((review) => review.sentiment === sentiment);
    const recent = last30.filter((review) => review.sentiment === sentiment);
    const before = prev30.filter((review) => review.sentiment === sentiment);
    topicsBySentiment[key] = topCounts(items.flatMap((review) => review.topics.length ? review.topics : [review.topic ?? ""]), 6).map((topic) => {
      const now30 = pct(recent.filter((review) => review.topics.includes(topic.label) || review.topic === topic.label).length, recent.length);
      const then30 = pct(before.filter((review) => review.topics.includes(topic.label) || review.topic === topic.label).length, before.length);
      return { label: topic.label, share: pct(topic.count, items.length), change: before.length ? now30 - then30 : 0, mentions: topic.count };
    });
  }
  /* Konu eğilimi: son 6 haftanın haftalık yorum sayısı; değişim son 3 haftanın önceki 3 haftaya göre yüzdesidir (çizgiyle aynı veri). */
  const weeklyTopic = (topic: string, sentiment: keyof typeof sentimentKey) => Array.from({ length: 6 }, (_, index) => within(live, now - (6 - index) * 7 * DAY, now - (5 - index) * 7 * DAY)
    .filter((review) => review.sentiment === sentiment && (review.topics.includes(topic) || review.topic === topic)).length);
  const seriesChange = (points: number[]) => {
    const before = points.slice(0, 3).reduce((sum, value) => sum + value, 0);
    const after = points.slice(3).reduce((sum, value) => sum + value, 0);
    return before ? Math.round(((after - before) / before) * 100) : after ? 100 : 0;
  };
  // Şikâyetler artış/azalış yönüyle: azalan (iyileşen) konu yeşil, artan kırmızı gösterilir; en çok değişen üstte.
  const risingComplaints = topicsBySentiment.negative.slice(0, 6).map((topic) => {
    const points = weeklyTopic(topic.label, "Olumsuz");
    return { label: topic.label, change: seriesChange(points), points };
  }).filter((item) => item.points.some((value) => value > 0)).sort((a, b) => b.change - a.change).slice(0, 5);
  const keywordCloud = topCounts(live.flatMap((review) => review.keywords.map((word) => `${word}|${review.sentiment ?? "Nötr"}`)), 24).map((item) => {
    const [word, sentiment] = item.label.split("|");
    return { word, weight: item.count, sentiment: (sentimentKey[sentiment as keyof typeof sentimentKey] ?? "neutral") as "positive" | "neutral" | "negative" };
  });
  const topicQuotes = live.filter((review) => review.text.length > 20).slice(0, 30).map((review) => ({ name: review.author, branch: review.branch, text: review.text.slice(0, 220), sentiment: (sentimentKey[review.sentiment ?? "Nötr"] ?? "neutral") as "positive" | "neutral" | "negative" }));

  /* ---------------- Risk */
  const riskMatrix = Object.fromEntries(branchStats.map((branch) => [branch.name, RISK_COLUMNS.map((category) => live.filter((review) => review.branch === branch.name && isOpen(review) && review.riskCategory === category && review.riskLevel !== "none").length)]));
  const severity = (review: ReviewDto) => (review.riskLevel === "critical" || review.priority === "Kritik" ? "Kritik" : review.riskLevel === "high" ? "Yüksek" : "Orta") as "Kritik" | "Yüksek" | "Orta";
  const riskReviews = live.filter((review) => review.riskLevel !== "none" && review.riskLevel !== "low");
  const risks = riskReviews.slice(0, 60).map((review) => ({
    id: `risk-${review.id}`, severity: severity(review), category: review.riskCategory ?? "Diğer", excerpt: review.text.slice(0, 200), name: review.author, branch: review.branch, platform: review.platform,
    detected: `${ageLabel(review.reviewAt, now)} önce`, status: (review.status === "answered" ? "Çözüldü" : review.status === "manual-review" ? "İncelemede" : "Açık") as "Açık" | "İncelemede" | "Çözüldü", reviewId: review.id,
  }));
  // Bir yorum birden çok risk taşıyabilir ("Suç isnadı, Ödeme uyuşmazlığı"); her kategori ayrı sayılır, oran açık risklerin yüzdesidir.
  const riskCategories = topCounts(riskReviews.filter(isOpen).flatMap((review) => (review.riskCategory ?? "Diğer").split(",").map((part) => part.trim()).filter(Boolean)), 5).map((item, index) => ({ label: item.label, value: pct(item.count, riskReviews.filter(isOpen).length), tone: (["coral", "amber", "rose", "violet", "slate"] as FeatureToneName[])[index] }));
  const drafted = reviews.filter((review) => review.draftConfidence !== null);
  const confidenceBuckets = ["<60", "60–70", "70–80", "80–90", "90–100"].map((label, index) => {
    const [from, to] = [[0, 60], [60, 70], [70, 80], [80, 90], [90, 101]][index];
    return { label, value: drafted.filter((review) => (review.draftConfidence ?? 0) >= from && (review.draftConfidence ?? 0) < to).length, tone: (index < 2 ? "coral" : index < 3 ? "amber" : "green") as FeatureToneName };
  });
  // Son kalite kontrolleri yorum hattının gerçek sonucundan gelir: kalite puanı, deneme sayısı ve manuel incelemeye düşme.
  const qualityChecks = drafted.toSorted((a, b) => time(b.draftAt) - time(a.draftAt)).slice(0, 6).map((review) => ({
    id: review.id, name: `${review.author} · ${review.rating}★`, branch: review.branch, score: review.qualityScore ?? review.draftConfidence ?? 0,
    result: (review.pipelineStatus === "manual" ? "İncelemeye düştü" : review.pipelineAttempts > 1 ? "Yeniden üretildi" : "Geçti") as "Geçti" | "Yeniden üretildi" | "İncelemeye düştü",
    time: `${ageLabel(review.draftAt ?? review.reviewAt, now)} önce`,
  }));
  // Öne çıkan konular: en çok şikâyet ve övgü alan ikişer konu, kendi duygusundaki haftalık seriyle (aynı konu iki kez olabilir).
  const trendMovers = [
    ...topicsBySentiment.negative.slice(0, 2).map((topic) => ({ topic, kind: "Olumsuz" as const })),
    ...topicsBySentiment.positive.slice(0, 2).map((topic) => ({ topic, kind: "Olumlu" as const })),
  ].map(({ topic, kind }) => {
    const praise = kind === "Olumlu";
    const points = weeklyTopic(topic.label, kind);
    const change = seriesChange(points);
    const good = praise ? change >= 0 : change <= 0;
    const total = points.reduce((sum, value) => sum + value, 0);
    return { label: topic.label, change, points, tone: (good ? "green" : "coral") as FeatureToneName, note: `${praise ? "Övgü" : "Şikâyet"} · son 6 haftada ${total} yorum`, good };
  });
  const summaryTopics = topCounts(live.map((review) => review.topic ?? ""), 4).map((item, index) => ({ label: item.label, share: pct(item.count, live.length), change: 0, tone: BRANCH_TONES[index] }));

  /* ---------------- Kuyruk ve dönemler */
  const reviewQueueSummary = { awaiting: reviews.filter((review) => review.status === "pending" || review.status === "draft").length, critical: reviews.filter((review) => isOpen(review) && review.priority === "Kritik").length };
  const periodDatasets = { "1": periodDataset(reviews, 1, now), "7": periodDataset(reviews, 7, now), "30": periodDataset(reviews, 30, now), "365": periodDataset(reviews, 365, now) } satisfies Record<PeriodKey, PeriodDataset>;

  /* ---------------- Entegrasyonlar */
  const connectionByProvider = new Map(connections.map((connection) => [connection.provider, connection]));
  const branchConnections = branchStats.map((branch) => {
    const platforms = REVIEW_PLATFORMS.filter((platform) => connectionByProvider.has(platform.provider) || live.some((review) => review.platform === platform.name)).map(({ name, provider }) => {
      const connection = connectionByProvider.get(provider);
      const used = live.some((review) => review.branch === branch.name && review.platform === name);
      return { name, status: (connection && used ? (connection.status === "error" ? "Hata" : "Bağlı") : "Bağlı değil") as "Bağlı" | "Hata" | "Bağlı değil", lastSync: connection?.lastSyncAt ? `${ageLabel(connection.lastSyncAt, now)} önce` : "—" };
    });
    const linked = platforms.filter((platform) => platform.status !== "Bağlı değil");
    return { branch: branch.name, platforms, health: linked.length ? pct(linked.filter((platform) => platform.status === "Bağlı").length, linked.length) : 0 };
  });
  const integrationLogs = live.toSorted((a, b) => time(b.receivedAt) - time(a.receivedAt)).slice(0, 80).map((review) => {
    const received = new Date(review.receivedAt);
    const days = Math.floor((now - received.getTime()) / DAY);
    return {
      id: `log-${review.id}`, time: received.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
      day: (days === 0 ? "Bugün" : days === 1 ? "Dün" : `${received.getDate()} ${MONTH_SHORT[received.getMonth()]}`) as "Bugün" | "Dün" | "28 Eyl",
      source: sourceLabel(review.platform),
      event: review.isTest ? "Test yorumu alındı" : "Yorum senkronize edildi", detail: `${review.author} · ${review.rating}★ · ${review.branch}`,
      level: (review.aiError ? "Uyarı" : "Bilgi") as "Bilgi" | "Uyarı" | "Hata", duration: "—", requestId: `rv_${review.id}`, branch: review.branch, http: 200, records: 1,
    };
  });

  return {
    platformStats, branchStats, branchProfiles, topicsBySentiment, risingComplaints, keywordCloud, topicQuotes, riskMatrix, risks, riskCategories, confidenceBuckets, qualityChecks,
    trendMovers, summaryTopics, reviewQueueSummary, periodDatasets, branchConnections, integrationLogs, trendLabels: monthlyTrend([], now).labels,
  };
}

export type WorkspaceComputed = ReturnType<typeof computeWorkspace>;
