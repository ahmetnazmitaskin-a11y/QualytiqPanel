"use client";

import { useEffect, useSyncExternalStore } from "react";
import { customerFetch, getAuthStatus, readSubscription, syncSubscription } from "@/lib/customer/client";
import { inQuietHours, notificationAllowed, type NotificationEventId, type NotificationSettings } from "@/lib/notification-rules";
import { ageLabel, computeWorkspace } from "@/lib/reviews/analytics";
import type { InsightRun, ReviewDto, WorkspaceSnapshot } from "@/lib/reviews/types";
import * as workspace from "@/lib/demo/workspace-demo";
import * as operations from "@/lib/demo/operations-demo";
import * as aiCenter from "@/lib/demo/ai-center-demo";
import * as notifications from "@/lib/demo/notifications-demo";
import { normalizeReviewAvatarSeed } from "@/lib/reviews/avatar";
import { REASON_INFO } from "@/lib/reviews/policy";
import { providerOf } from "@/lib/platforms";
import { readAccountState, type AccountNotificationCategory } from "@/lib/account-store";

/*
 * Panelin canlı verisi. Yorumlar, bağlantılar, AI içgörüleri ve işletme ayarları /api/customer/workspace'ten gelir;
 * bütün göstergeler lib/reviews/analytics.ts ile hesaplanır ve lib/demo/* modüllerindeki dizilere yerinde yazılır.
 * Böylece mevcut sayfalar aynı veri sözleşmesini okur; useLiveData() çağıran bileşenler veri değişince yeniden çizilir.
 * Veri açılışta ve pencere odağında yüklenir; ardından 2 sn'de bir hafif değişiklik damgası okunur ve yalnız damga değişince
 * (yeni yorum, hat adımı, taslak, yayın) tam veri çekilir. Kuyruk çalışırken adımlar 1,5 sn'de bir yenilenir.
 */

type LiveState = { version: number; loaded: boolean; loading: boolean; error: string | null; fetchedAt: string | null; settings: Record<string, unknown> };

let state: LiveState = { version: 0, loaded: false, loading: false, error: null, fetchedAt: null, settings: {} };
const listeners = new Set<() => void>();
const emit = (patch: Partial<LiveState>) => { state = { ...state, ...patch }; listeners.forEach((listener) => listener()); };

const replace = <T,>(target: readonly T[], items: T[]) => { (target as T[]).splice(0, target.length, ...items); };
const assign = <T extends object>(target: T, source: T) => {
  for (const key of Object.keys(target)) if (!(key in source)) delete (target as Record<string, unknown>)[key];
  Object.assign(target, source);
};

const ACTIVE_PIPELINE = ["queued", "requeued", "processing", "analysis", "generation", "quality", "humanize", "publishing"];

function toReview(review: ReviewDto, queuePosition?: number): workspace.DemoReview {
  return {
    id: review.id, name: review.author, branch: review.branch, platform: review.platform, rating: review.rating, age: ageLabel(review.reviewAt), text: review.text,
    status: review.status, priority: review.priority ?? "Normal", sentiment: review.sentiment ?? "Nötr", confidence: review.draftConfidence ?? review.confidence ?? 0,
    language: (review.language || "tr") as workspace.DemoLanguage, topic: review.topic ?? "Genel", avatarSeed: `review-${review.id}-${normalizeReviewAvatarSeed(review.author)}`,
    draft: review.draft ?? undefined, reply: review.reply ?? undefined, archiveReason: review.archiveReason ?? undefined,
    reviewAt: review.reviewAt, riskLevel: review.riskLevel, riskCategory: review.riskCategory ?? undefined, riskReason: review.riskReason ?? undefined,
    analyzed: review.analyzed, aiError: review.aiError ?? undefined, replySource: review.replySource ?? undefined, repliedAt: review.repliedAt ?? undefined, isTest: review.isTest,
    pipelineStatus: review.pipelineStatus, pipelineNote: review.pipelineNote ?? undefined, pipelineStepAt: review.pipelineStepAt ?? undefined, pipelineLog: review.pipelineLog,
    queuePosition, qualityScore: review.qualityScore, draftHistory: review.draftHistory ?? [], userFeedback: review.userFeedback ?? undefined, receivedAt: review.receivedAt,
    decisionOutcome: review.decisionOutcome ?? null, decisionReasons: review.decisionReasons ?? [], decisionUrgent: review.decisionUrgent ?? false, publishAt: review.publishAt ?? null,
    externalUrl: review.externalUrl ?? null, publishState: review.publishState ?? null, publishError: review.publishError ?? null,
  };
}

function applyInsights(run: InsightRun | null, reviews: ReviewDto[]) {
  const payload = run?.payload;
  replace(aiCenter.insights, payload ? payload.insights.map((item, index) => ({
    id: item.id, title: item.title, category: item.category, why: item.why, suggestion: item.suggestion, impact: item.impact, confidence: item.confidence,
    evidence: item.evidence.map((evidence) => ({ name: evidence.name, quote: evidence.quote, branch: evidence.branch })), tone: (["violet", "teal", "amber", "coral", "green", "rose"] as const)[index % 6],
  })) : []);
  replace(aiCenter.suggestions, payload ? payload.suggestions.map((item, index) => ({ ...item, tone: (["violet", "teal", "amber", "green"] as const)[index % 4] })) : []);
  replace(aiCenter.summaryActions, payload ? payload.actions.map((item) => ({ title: item.title, detail: item.detail, impact: "" })) : []);
  replace(aiCenter.seoKeywords, payload ? payload.seoKeywords.map((item) => {
    const mentions = reviews.filter((review) => review.text.toLocaleLowerCase("tr-TR").includes(item.keyword.toLocaleLowerCase("tr-TR"))).length;
    return { keyword: item.keyword, mentions: mentions || item.mentions, change: 0, intent: item.intent, points: [] as number[] };
  }) : []);
  assign(aiCenter.insightSummary, payload
    ? { headline: payload.headline, summary: payload.summary, period: payload.period, branch: payload.branch, reviewCount: payload.reviewCount, createdAt: run?.createdAt ?? "", model: run?.model ?? "" }
    : { headline: "", summary: "", period: "30", branch: "all", reviewCount: 0, createdAt: "", model: "" });
}

/**
 * Yanıt denetim kaydı (Envanter REV-014): kim hangi yanıtı oluşturdu, düzenledi, reddetti veya yayınladı. Kayıtlar yorumların
 * taslak geçmişinden, yayın bilgisinden ve AI hattının sonucundan türetilir; son 90 gün, en yeni üstte.
 */
function applyAudit(reviews: ReviewDto[]) {
  const since = Date.now() - 90 * 86_400_000;
  const stamp = (iso: string) => new Date(iso).toLocaleString("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const events: operations.AuditEvent[] = [];
  const order = new Map<string, number>();
  const add = (at: number, event: operations.AuditEvent) => { events.push(event); order.set(event.id, at); };
  for (const review of reviews) {
    const target = `${review.author} · ${review.branch} · ${review.platform} ${review.rating}★`;
    const history = review.draftHistory ?? [];
    history.forEach((entry, index) => {
      const at = new Date(entry.at).getTime();
      if (at < since) return;
      const action = entry.source === "ai" ? "AI taslağı oluşturuldu" : entry.source === "edit" ? "Taslak düzenlendi" : entry.source === "rejected" ? "Taslak reddedildi" : "Yanıt yayımlandı";
      const previous = history.slice(0, index).findLast((item) => item.source === "ai" || item.source === "edit");
      add(at, { id: `r${review.id}-h${index}`, category: "responses", time: stamp(entry.at), actor: entry.by ?? "Panel", action: entry.note ? `${action} · ${entry.note}` : action, target,
        result: entry.source === "rejected" ? "Uyarı" : "Başarılı", before: entry.source === "published" || entry.source === "edit" ? previous?.text : undefined, after: entry.text, ip: "panel" });
    });
    // Taslak geçmişi tutulmadan önce yayımlanmış yanıtlar
    if (review.repliedAt && !history.some((entry) => entry.source === "published") && new Date(review.repliedAt).getTime() >= since) {
      add(new Date(review.repliedAt).getTime(), { id: `r${review.id}-pub`, category: "responses", time: stamp(review.repliedAt), actor: review.repliedBy ?? "Panel",
        action: review.replySource === "manual" ? "Manuel yanıt yayımlandı" : review.replySource === "ai_edited" ? "Düzenlenmiş AI yanıtı yayımlandı" : "AI yanıtı yayımlandı", target, result: "Başarılı", after: review.reply ?? undefined, ip: "panel" });
    }
    if ((review.pipelineStatus === "manual" || review.pipelineStatus === "failed") && review.pipelineStepAt && new Date(review.pipelineStepAt).getTime() >= since) {
      add(new Date(review.pipelineStepAt).getTime(), { id: `r${review.id}-pipe`, category: "responses", time: stamp(review.pipelineStepAt), actor: "Sistem",
        action: review.pipelineStatus === "failed" ? "AI hattı başarısız oldu" : "Manuel incelemeye alındı", target, result: review.pipelineStatus === "failed" ? "Hatalı" : "Uyarı", after: review.pipelineNote ?? undefined, ip: "panel" });
    }
  }
  replace(operations.auditEvents, events.toSorted((a, b) => (order.get(b.id) ?? 0) - (order.get(a.id) ?? 0)).slice(0, 400));
}

/** Acil kararlar (B04, B06, B09): bu cihazda okundu işaretlenmiş olsalar bile her yüklemede okunmamış gelir. */
export const urgentNotificationIds = new Set<number>();

/* Bildirimler Şirket ayarları › Ekip bildirimleri ve Yanıt tercihlerine göre üretilir (lib/notification-rules.ts):
   olay × kanal matrisi ve rol grubu süzer; düşük puan eşiği ve hedef yanıt süresi olayları belirler; sessiz saatlerde kritik olmayanlar okunmamış gelmez. */
/** Olay → kişisel bildirim kategorisi (lib/account-store.ts; sunucudaki e-posta eşlemesiyle aynı: lib/notifications/server.ts). */
const PERSONAL_CATEGORY: Record<NotificationEventId, AccountNotificationCategory> = {
  newReview: "reviews", lowScore: "reviews", risky: "reviews", overdue: "reviews", aiReady: "ai", published: "publishing", limit: "billing", integration: "integration",
};

function applyNotifications(reviews: ReviewDto[], settings: Record<string, unknown>, connections: WorkspaceSnapshot["connections"]) {
  const now = Date.now();
  const rules = (settings.notifications ?? {}) as NotificationSettings;
  const responses = (settings.responses ?? {}) as { target?: string; lowScore?: string };
  const toggles = (settings.toggles ?? {}) as Record<string, boolean>;
  const lowScore = Math.max(1, Math.min(3, Number(responses.lowScore ?? 2) || 2));
  const targetMinutes = Math.max(15, Number(responses.target ?? 90) || 90);
  const subscriptionNow = readSubscription();
  const role = subscriptionNow.user?.role ?? "Owner";
  // Kişisel tercih (Hesabım › Bildirimler) ekip kuralını yalnız daraltır: kategori × Uygulama içi kapalıysa olay gösterilmez; kişisel sessiz saatler de uygulanır.
  const personal = readAccountState().notifications;
  const personalAllows = (event: NotificationEventId) => personal.channels[PERSONAL_CATEGORY[event]]?.[0] !== false;
  const quiet = inQuietHours(toggles.quietHours !== false, rules.quietFrom, rules.quietTo) || inQuietHours(personal.quietHours.enabled, personal.quietHours.from, personal.quietHours.to);
  // Acil kararlar (karar politikası: B04, B06, B09) yaştan bağımsız listelenir ve bildirim tercihleri kapalı olsa bile okunmamış gelir.
  const recent = reviews.filter((review) => review.decisionUrgent || now - new Date(review.receivedAt).getTime() < 7 * 86_400_000).slice(0, 40);
  const group = (iso: string): notifications.NotificationGroup => { const days = Math.floor((now - new Date(iso).getTime()) / 86_400_000); return days === 0 ? "Bugün" : days === 1 ? "Dün" : "Bu hafta"; };
  // Eylem gerektirmeyen yeni yorumlar (olumlu/nötr, gecikmemiş) tek tek bildirim üretmez; gün başına tek özet satırında toplanır.
  const digest = new Map<string, ReviewDto[]>();
  const items: notifications.NotificationItem[] = recent.flatMap((review) => {
    const urgent = review.decisionUrgent && review.status !== "answered" && review.status !== "archived";
    const critical = urgent || review.riskLevel === "critical" || review.priority === "Kritik";
    const reasonLabel = (review.decisionReasons ?? []).map((code) => REASON_INFO[code]?.label).find(Boolean);
    const risky = critical || review.riskLevel === "high";
    const auto = review.status === "answered" && review.replySource === "ai" && review.repliedBy === "Otomatik yayın";
    const waiting = review.status === "pending" || review.status === "draft" || review.status === "manual-review";
    const overdue = waiting && now - new Date(review.receivedAt).getTime() > targetMinutes * 60_000;
    const event: NotificationEventId = risky ? "risky" : auto ? "published" : review.rating <= lowScore ? "lowScore" : overdue ? "overdue" : review.draft && review.status === "draft" ? "aiReady" : "newReview";
    // Acil kararlar tercihlerden bağımsız her zaman gösterilir.
    if (!urgent && (!notificationAllowed(rules, event, role) || !personalAllows(event))) return [];
    if (event === "newReview" && !urgent) {
      // Anahtar bildirim grubuyla aynıdır (Bugün / Dün son 24–48 saat); daha eskiler takvim gününe göre toplanır.
      const bucket = group(review.receivedAt);
      const day = bucket === "Bu hafta" ? new Date(review.receivedAt).toDateString() : bucket;
      digest.set(day, [...(digest.get(day) ?? []), review]);
      return [];
    }
    const unread = urgent || (now - new Date(review.receivedAt).getTime() < 86_400_000 && review.status !== "answered");
    return [{
      id: review.id,
      title: urgent ? `Acil: ${reasonLabel ?? "kritik risk"}` : review.pipelineStatus === "scheduled" ? "Otomatik yanıt yayınlanacak · iptal edebilirsiniz" : review.decisionOutcome === "BLOCKED" ? `Yanıt üretilmedi: ${reasonLabel ?? "inceleme gerekli"}` : auto ? "Yanıt otomatik yayımlandı" : risky ? `${critical ? "Kritik" : "Riskli"} yorum: ${review.riskCategory ?? review.topic ?? "inceleme gerekli"}` : event === "lowScore" ? `Düşük puanlı yorum: ${review.rating}★` : event === "overdue" ? `Yanıt süresi hedefi aşıldı (${targetMinutes >= 60 ? `${Math.round(targetMinutes / 60)} sa` : `${targetMinutes} dk`})` : review.draft && review.status === "draft" ? "AI taslağı hazır" : `Yeni ${review.rating}★ yorum`,
      message: `${review.author} · ${review.branch} · “${review.text.slice(0, 90)}${review.text.length > 90 ? "…" : ""}”`,
      time: `${ageLabel(review.receivedAt, now)} önce`, group: group(review.receivedAt),
      priority: critical ? "critical" : risky || review.rating <= 2 ? "warning" : "info",
      category: auto ? "publishing" : review.draft ? "ai" : "reviews",
      href: `/dashboard/ai?review=${review.id}`, actionLabel: review.status === "answered" ? "Yanıtı gör" : "Yanıtla", reviewId: review.id, branch: review.branch, source: review.platform,
      channels: ["in-app"], initiallyUnread: unread && (urgent || critical || !quiet),
    }];
  });
  // Günlük özet: kimlik günün tarihinden türetilir (okundu bilgisi o güne bağlı kalır); en yeni yorum zamanıyla sıralanır.
  for (const reviews of digest.values()) {
    const latest = reviews.reduce((max, review) => review.receivedAt > max ? review.receivedAt : max, reviews[0].receivedAt);
    const date = new Date(latest);
    const average = (reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length).toLocaleString("tr-TR", { maximumFractionDigits: 1 });
    const branches = Array.from(new Set(reviews.map((review) => review.branch)));
    const label = group(latest) === "Bugün" ? "Bugün" : group(latest) === "Dün" ? "Dün" : date.toLocaleDateString("tr-TR", { day: "numeric", month: "long" });
    items.push({
      // Kimlik: son yorumun tarihi + grup sırası (aynı takvim günü iki grupta olsa da çakışmaz; okundu bilgisi korunur).
      id: -(Number(`${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`) * 10 + ["Bugün", "Dün", "Bu hafta"].indexOf(group(latest))),
      title: `${label} ${reviews.length} yeni yorum`,
      message: `Acil işlem gerektirmeyen yorumlar · ortalama ${average}★ · ${branches.slice(0, 3).join(", ")}${branches.length > 3 ? ` +${branches.length - 3}` : ""}`,
      time: `${ageLabel(latest, now)} önce`, group: group(latest), priority: "info", category: "reviews",
      href: "/dashboard/reviews", actionLabel: "Yorumları gör", source: "Qualytiq", channels: ["in-app"],
      initiallyUnread: !quiet && now - new Date(latest).getTime() < 86_400_000,
    });
  }
  items.sort((a, b) => (["Bugün", "Dün", "Bu hafta"].indexOf(a.group) - ["Bugün", "Dün", "Bu hafta"].indexOf(b.group)));
  // AI hakkı uyarı eşiği (Şirket ayarları › AI kuralları) ve entegrasyon hataları da bildirim üretir.
  const quotaLimit = subscriptionNow.aiQuota;
  const threshold = Math.max(50, Math.min(100, Number((settings.ai as { quotaAlert?: string } | undefined)?.quotaAlert ?? 80) || 80));
  if (quotaLimit > 0 && subscriptionNow.aiUsed / quotaLimit * 100 >= threshold && notificationAllowed(rules, "limit", role) && personalAllows("limit")) {
    items.unshift({ id: -1, title: `AI yanıt hakkının %${Math.round(subscriptionNow.aiUsed / quotaLimit * 100)}'i kullanıldı`, message: `${subscriptionNow.aiUsed} / ${quotaLimit} yanıt. Hak dolunca yanıtları elle yazabilirsiniz.`, time: "Şimdi", group: "Bugün", priority: "warning", category: "billing", href: "/dashboard/billing/usage", actionLabel: "Kullanımı gör", source: "Qualytiq", channels: ["in-app"], initiallyUnread: !quiet } as notifications.NotificationItem);
  }
  connections.filter((connection) => connection.status === "error").forEach((connection, index) => {
    if (!notificationAllowed(rules, "integration", role) || !personalAllows("integration")) return;
    items.unshift({ id: -10 - index, title: `Entegrasyon hatası: ${connection.provider}`, message: connection.error ?? "Bağlantı yeniden yetki istiyor.", time: connection.lastSyncAt ? `${ageLabel(connection.lastSyncAt, now)} önce` : "—", group: "Bugün", priority: "critical", category: "integration", href: "/dashboard/integration", actionLabel: "Entegrasyonlar", source: connection.provider, channels: ["in-app"], initiallyUnread: true } as notifications.NotificationItem);
  });
  replace(notifications.notificationItems, items);
  replace(notifications.initialUnreadNotificationIds, items.filter((item) => item.initiallyUnread).map((item) => item.id));
  urgentNotificationIds.clear();
  recent.forEach((review) => { if (review.decisionUrgent && review.status !== "answered" && review.status !== "archived") urgentNotificationIds.add(review.id); });
}


export function applySnapshot(snapshot: WorkspaceSnapshot) {
  const computed = computeWorkspace(snapshot.reviews, snapshot.connections);
  // Kuyruk sırası: işletmenin aktif yorumları eskiden yeniye (sunucudaki işleyiciyle aynı sıra).
  const queue = snapshot.reviews.filter((review) => ACTIVE_PIPELINE.includes(review.pipelineStatus)).toSorted((a, b) => a.reviewAt.localeCompare(b.reviewAt) || a.id - b.id);
  const position = new Map(queue.map((review, index) => [review.id, index + 1]));
  replace(workspace.demoReviews, snapshot.reviews.map((review) => toReview(review, position.get(review.id))));
  replace(workspace.activeCrises, snapshot.crises ?? []);
  // Kuyruk bitince AI hakkı değişmiştir: abonelik hemen eşitlenir.
  if (pipelineBusy && !queue.length) { lastSync = Date.now(); void syncSubscription(); }
  pipelineBusy = queue.length > 0;
  assign(workspace.reviewQueueSummary as { awaiting: number; critical: number }, computed.reviewQueueSummary);
  for (const key of ["1", "7", "30", "365"] as const) Object.assign(workspace.periodDatasets[key], computed.periodDatasets[key]);

  replace(operations.platformStats, computed.platformStats);
  replace(operations.branchStats, computed.branchStats);
  assign(operations.branchProfiles, computed.branchProfiles);
  for (const key of ["positive", "neutral", "negative"] as const) replace(operations.topicsBySentiment[key], computed.topicsBySentiment[key]);
  replace(operations.risingComplaints, computed.risingComplaints);
  replace(operations.keywordCloud, computed.keywordCloud);
  replace(operations.topicQuotes, computed.topicQuotes);
  assign(operations.riskMatrix, computed.riskMatrix);
  replace(operations.branchConnections, computed.branchConnections);
  replace(operations.integrationLogs, computed.integrationLogs);
  replace(operations.trendMonths as unknown as string[], computed.trendLabels);
  for (const integration of operations.integrations) {
    const connection = snapshot.connections.find((item) => item.provider === integration.id);
    // Kaldırılan (disconnected) bağlantı kartı katalogdaki ilk durumuna döner; Yakında'ya düşmez.
    const card = integration as { status: string; baseStatus?: string };
    card.baseStatus ??= card.status;
    card.status = connection?.status === "error" ? "Hata" : connection?.status === "connected" ? "Bağlı" : card.baseStatus;
  }
  assign(operations.integrationDetails, Object.fromEntries(snapshot.connections.map((connection) => [connection.provider, connection.provider === "slack" || connection.provider === "zapier" ? {
    // Giden entegrasyon: yorum aktarmaz, olay gönderir; sayaç teslim edilen olay sayısıdır.
    account: `${connection.syncCount.toLocaleString("tr-TR")} olay`, scopes: ["Olay gönderimi"], authorization: connection.status === "error" ? "Hata" : "Gönderim açık", syncEvery: "Olay anında",
    lastSync: connection.lastSyncAt ? `${ageLabel(connection.lastSyncAt)} önce` : "—", phase: "Olay gönderimi",
    stats: [{ label: "Gönderilen olay", value: connection.syncCount.toLocaleString("tr-TR") }],
  } : {
    // Platform hesap adı OAuth bağlanınca gelecek; o zamana kadar genel bir metin yerine gerçek aktarım sayısı gösterilir.
    account: `${snapshot.reviews.filter((review) => providerOf(review.platform) === connection.provider).length.toLocaleString("tr-TR")} yorum`, scopes: ["Yorum aktarımı"], authorization: connection.status === "error" ? "Hata" : "Aktarım açık", syncEvery: "Yeni yorum geldikçe",
    lastSync: connection.lastSyncAt ? `${ageLabel(connection.lastSyncAt)} önce` : "—", phase: "Aktarım · yanıtlar platforma gönderilmez",
    stats: [{ label: "Senkron", value: connection.syncCount.toLocaleString("tr-TR") }, { label: "Yorum", value: snapshot.reviews.filter((review) => providerOf(review.platform) === connection.provider).length.toLocaleString("tr-TR") }],
  }])));

  replace(aiCenter.risks, computed.risks);
  replace(aiCenter.riskCategories, computed.riskCategories);
  replace(aiCenter.confidenceBuckets, computed.confidenceBuckets);
  replace(aiCenter.qualityChecks, computed.qualityChecks);
  replace(aiCenter.trendMovers, computed.trendMovers);
  replace(aiCenter.summaryTopics, computed.summaryTopics);
  applyInsights(snapshot.insights, snapshot.reviews);
  applyNotifications(snapshot.reviews, snapshot.settings ?? {}, snapshot.connections);
  applyAudit(snapshot.reviews);
  emit({ version: state.version + 1, loaded: true, loading: false, error: null, fetchedAt: snapshot.fetchedAt, settings: snapshot.settings ?? {} });
}

let inflight: Promise<void> | null = null;
let pipelineBusy = false;
let lastFetch = 0;
let lastSync = 0;
let lastStamp = "";
let stampInflight = false;

export function refreshLiveData() {
  inflight ??= (async () => {
    lastFetch = Date.now();
    emit({ loading: true });
    try {
      // Abonelik (paket, AI hakkı) dakikada bir eşitlenir; yorum verisi her yenilemede gelir.
      // İlk eşitleme işletme kaydını açar (veri ondan sonra okunabilir); en fazla 10 sn beklenir, asılı kalırsa yoklama sürer.
      if (Date.now() - lastSync > 60_000) {
        lastSync = Date.now();
        await Promise.race([syncSubscription(), new Promise((resolve) => window.setTimeout(resolve, 10_000))]);
        void refreshBilling();
      }
      // Damga veriden önce okunur: arada gelen değişiklik bir sonraki damga kontrolünde yakalanır, kaçmaz.
      const stamp = await customerFetch<{ stamp: string }>("workspace/stamp").catch(() => null);
      const snapshot = await customerFetch<WorkspaceSnapshot>("workspace");
      if (stamp) lastStamp = stamp.stamp;
      applySnapshot(snapshot);
      writeCachedSnapshot(snapshot);
    } catch (error) {
      emit({ loading: false, loaded: true, error: error instanceof Error ? error.message : "Veri alınamadı." });
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/*
 * Hızlı ilk boyama: son başarılı veri bu sekmenin oturum deposunda (sessionStorage) tutulur. Sayfa yenilenince
 * veya panele dönülünce önce bu veri anında çizilir, ardından sunucudan taze veri gelir. Kayıt işletme kimliğine
 * bağlıdır (başka işletmenin verisi gösterilmez), çıkışta silinir (lib/customer/client.ts › signOut), sekme
 * kapanınca kendiliğinden gider. Büyük işletmelerde (≈2 MB üstü) önbellek tutulmaz.
 */
export const WORKSPACE_CACHE_KEY = "qualytiq:workspace-cache:v1";
const CACHE_LIMIT = 2_000_000;

function readCachedSnapshot(): WorkspaceSnapshot | null {
  try {
    const raw = window.sessionStorage.getItem(WORKSPACE_CACHE_KEY);
    if (!raw) return null;
    const cached = JSON.parse(raw) as { orgId?: string; snapshot?: WorkspaceSnapshot };
    const orgId = readSubscription().orgId;
    return orgId && cached.orgId === orgId && cached.snapshot ? cached.snapshot : null;
  } catch {
    return null;
  }
}

function writeCachedSnapshot(snapshot: WorkspaceSnapshot) {
  try {
    const orgId = readSubscription().orgId;
    if (!orgId) return;
    const raw = JSON.stringify({ orgId, snapshot });
    if (raw.length > CACHE_LIMIT) { window.sessionStorage.removeItem(WORKSPACE_CACHE_KEY); return; }
    window.sessionStorage.setItem(WORKSPACE_CACHE_KEY, raw);
  } catch { /* depolama dolu veya kapalı: önbelleksiz devam */ }
}

let started = false;
function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  // Önbellekteki son veri hemen uygulanır (iskelet beklemesi olmaz); taze veri arka planda gelir.
  if (!state.loaded) {
    const cached = readCachedSnapshot();
    if (cached) { try { applySnapshot(cached); } catch { /* eski biçimli kayıt: yok sayılır */ } }
  }
  void refreshLiveData();
  window.addEventListener("focus", () => { void refreshLiveData(); });
  window.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void checkStamp(); });
  // Kuyruk çalışırken adımlar 1,5 sn'de bir tam yenilenir; boştayken 2 sn'de bir damga okunur, değişiklik varsa tam veri gelir.
  window.setInterval(() => {
    // Oturum kapalıyken (401) yoklama durur; giriş veya pencere odağı yeniden başlatır.
    if (document.visibilityState !== "visible" || inflight || getAuthStatus() === "signed-out") return;
    if (pipelineBusy) { if (Date.now() - lastFetch >= 1_500) void refreshLiveData(); return; }
    if (Date.now() - lastFetch >= 2_000) void checkStamp();
  }, 500);
}

async function checkStamp() {
  if (stampInflight || inflight) return;
  stampInflight = true;
  lastFetch = Date.now();
  try {
    const { stamp } = await customerFetch<{ stamp: string }>("workspace/stamp");
    if (stamp !== lastStamp) await refreshLiveData();
  } catch { /* geçici ağ hatası: bir sonraki turda yeniden denenir */ } finally {
    stampInflight = false;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const SERVER_STATE: LiveState = { version: 0, loaded: false, loading: false, error: null, fetchedAt: null, settings: {} };

/** Canlı veriyi okuyan bileşen bunu çağırır; veri güncellenince yeniden çizilir. */
export function useLiveData() {
  const snapshot = useSyncExternalStore(subscribe, () => state, () => SERVER_STATE);
  useEffect(start, []);
  return snapshot;
}

/** Faturalar, ödemeler ve abonelik geçmişi (dakikada bir, abonelik eşitlemesiyle birlikte). */
export async function refreshBilling() {
  try {
    const data = await customerFetch<{ invoices: typeof operations.invoices; payments: typeof operations.payments; timeline: typeof operations.subscriptionTimeline }>("billing");
    replace(operations.invoices, data.invoices);
    replace(operations.payments, data.payments);
    replace(operations.subscriptionTimeline, data.timeline);
    emit({ version: state.version + 1 });
  } catch { /* geçici hata: bir sonraki eşitlemede yeniden denenir */ }
}

/* ------------------------------------------------------------------ Eylemler */

/** Yorumu AI kuyruğuna alır (taslak üret / yeniden üret). Sonuç adım adım panelde görünür. */
export async function requestDraft(reviewId: number) {
  const result = await customerFetch<{ ok: true; queued: true }>(`reviews/${reviewId}/draft`, { body: {} });
  await refreshLiveData();
  return result;
}

export async function saveDraft(reviewId: number, text: string) {
  const result = await customerFetch<{ ok: true }>(`reviews/${reviewId}/draft-save`, { body: { text } });
  void refreshLiveData();
  return result;
}

export async function publishReview(reviewId: number, text: string, source?: "manual") {
  const result = await customerFetch<{ ok: true; source: string; publishState: "sent" | "moderation" | "manual" | "failed" | null; publishError: string | null }>(`reviews/${reviewId}/publish`, { body: { text, source } });
  await refreshLiveData();
  return result;
}

/** Platforma gönderilemeyen yanıtı yeniden dener (lib/integrations/server.ts › deliverReply). */
export async function retryPublish(reviewId: number) {
  const result = await customerFetch<{ state: "sent" | "moderation" | "manual" | "failed" | null; error?: string }>(`reviews/${reviewId}/publish-retry`, { body: {} });
  await refreshLiveData();
  return result;
}

/** Yanıt API'si olmayan platformda (Tripadvisor) elle yayınlanan yanıtı "platformda" olarak işaretler. */
export async function markPublished(reviewId: number) {
  await customerFetch(`reviews/${reviewId}/publish-done`, { body: {} });
  await refreshLiveData();
}

/** Geri alma süresi dolmadan otomatik yayını iptal eder; taslak onaya kalır. */
export async function cancelAutoReply(reviewId: number) {
  await customerFetch<{ ok: true }>(`reviews/${reviewId}/cancel-auto`, { body: {} });
  await refreshLiveData();
}

/** Şubenin kriz modunu bitirir (B09). */
export async function endCrisisMode(branch: string) {
  await customerFetch<{ ok: true }>("crisis/end", { body: { branch } });
  await refreshLiveData();
}

/** Entegrasyon bağlantısını kaldırır (yorum alımı durur, geçmiş yorumlar korunur). */
export async function disconnectIntegration(provider: string) {
  await customerFetch<{ ok: true }>(`integrations/${provider}/disconnect`, { body: {} });
  await refreshLiveData();
}

/** Taslağı reddeder (Envanter §9.1, politika: "Reddet (yanıtsız bırak)"); regenerate ile geri bildirimle yeniden kuyruğa girer, aksi hâlde yanıtsız bırakılır. */
export async function rejectReviewDraft(reviewId: number, feedback: string, regenerate: boolean) {
  const result = await customerFetch<{ ok: true; queued: boolean }>(`reviews/${reviewId}/reject`, { body: { feedback, regenerate, leaveUnanswered: !regenerate } });
  await refreshLiveData();
  return result;
}

export async function setReviewStatus(reviewId: number, status: "pending" | "manual-review" | "archived", reason?: string) {
  const result = await customerFetch<{ ok: true; status: string }>(`reviews/${reviewId}/status`, { body: { status, reason } });
  await refreshLiveData();
  return result;
}

export async function generateInsightRun(period: string, branch: string) {
  const result = await customerFetch<InsightRun>("insights/generate", { body: { period, branch } });
  await refreshLiveData();
  return result;
}

/* Rakip İtibar Analizi (Google Places): arama sonuç döndürür; ekleme/kaldırma sonrası panel verisi yenilenir. */
export type CompetitorSearchResult = { results: import("@/lib/competitors").PlaceResult[]; city: string; cities: string[]; cached: boolean; remaining: number };
export async function searchCompetitorPlaces(query: string, city?: string) {
  return customerFetch<CompetitorSearchResult>("competitors/search", { body: { query, city } });
}

export async function suggestCompetitorPlaces() {
  return customerFetch<{ results: import("@/lib/competitors").PlaceResult[]; origin: string; keyword: string; cities: string[]; remaining: number; missing?: "address" }>("competitors/suggest", { body: {} });
}

export async function addCompetitorPlace(placeId: string) {
  await customerFetch<{ ok: true }>("competitors/add", { body: { placeId } });
  await refreshLiveData();
}

export async function acceptCompetitorTerms(version: string) {
  await customerFetch<{ ok: true }>("competitors/consent", { body: { version } });
  await refreshLiveData();
}

export async function removeCompetitorPlace(placeId: string) {
  await customerFetch<{ ok: true }>("competitors/remove", { body: { placeId } });
  await refreshLiveData();
}

export async function generateReportSummary(input: { title: string; period: string; kpis: Record<string, unknown>; sections: string[] }) {
  return customerFetch<{ model: string; summary: string; highlights: string[]; recommendations: string[] }>("reports/summary", { body: input });
}

export async function saveOrgSettings(settings: Record<string, unknown>) {
  await customerFetch<{ ok: true }>("settings", { body: { settings } });
  emit({ settings, version: state.version + 1 });
}

export const readLiveSettings = () => state.settings;
