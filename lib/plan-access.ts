"use client";

import { useEffect } from "react";
import { plans, type PlanId } from "@/lib/demo/operations-demo";
import { useSubscription } from "@/lib/customer/client";

/*
 * Paket bazlı özellik erişimi — tek kaynak (Özellik Envanteri v1.0 §4.1 ve §6, MDS 3.5).
 * Erişilemeyen modül kaybolmaz; değerini anlatan ve yükseltme yolu sunan kilitli durumla gösterilir.
 * Paket bilgisi sunucudaki abonelikten gelir (lib/customer/client.ts); yönetici /admin'den paketi
 * değiştirdiğinde haklar bir sonraki eşitlemede açılır veya kapanır.
 */

export const PLAN_ORDER: readonly PlanId[] = ["trial", "starter", "growth", "pro", "enterprise"];
export const planRank = (plan: PlanId) => PLAN_ORDER.indexOf(plan);
export const planName = (plan: PlanId) => plans.find((item) => item.id === plan)?.name ?? plan;

export type PlanFeature =
  | "ai.insights" | "ai.risks" | "ai.trend" | "ai.seo" | "ai.competitors"
  | "analytics.topics" | "analytics.branches" | "analytics.monthly" | "analytics.yearly"
  | "reports" | "reports.brand" | "reports.scheduled" | "reports.excel"
  | "branches" | "branches.assignments"
  | "team" | "team.permissions"
  | "audit" | "audit.detailed"
  | "billing.enterprise";

type FeatureSpec = { minPlan: PlanId; title: string; value: string };

export const PLAN_FEATURES: Record<PlanFeature, FeatureSpec> = {
  "ai.insights": { minPlan: "starter", title: "AI İçgörüler", value: "Yönetici özeti, neden–kanıt–öneri içgörüleri ve uygulanabilir aksiyon önerileri." },
  "ai.risks": { minPlan: "starter", title: "Risk & Kalite", value: "Hukuki, sağlık ve itibar risklerini tek kuyrukta toplayın; AI güven skorlarını izleyin." },
  "ai.trend": { minPlan: "pro", title: "AI Trend", value: "Memnuniyet, puan ve şikâyet değişimlerini dönemsel olarak izleyin." },
  "ai.seo": { minPlan: "pro", title: "Anahtar kelime ve SEO", value: "Yorumlardan arama görünürlüğünü artıracak anahtar kelime önerileri." },
  "ai.competitors": { minPlan: "growth", title: "Rakip itibar analizi", value: "Google'daki rakiplerinizle puan, yorum sayısı ve yorum hızını karşılaştırın; yapay zekâ her hafta öneri hazırlar." },
  "analytics.topics": { minPlan: "starter", title: "Konu & duygu analizi", value: "Övülen ve şikâyet edilen konular, anahtar kelimeler ve duygu kırılımı." },
  "analytics.branches": { minPlan: "starter", title: "Şube analizi", value: "Şubeleri puan, yanıt süresi ve risk yoğunluğuyla karşılaştırın." },
  "analytics.monthly": { minPlan: "growth", title: "Aylık analiz", value: "90 günlük görünüm, aylık performans ve AI önerileri." },
  "analytics.yearly": { minPlan: "pro", title: "Yıllık analiz", value: "Yıllık puan trendi, en iyi/zayıf dönemler ve zaman tasarrufu." },
  reports: { minPlan: "starter", title: "PDF raporlar", value: "Yönetici özeti, KPI'lar ve AI değerlendirmesi içeren kurumsal PDF raporlar." },
  "reports.brand": { minPlan: "growth", title: "Marka raporları", value: "Organizasyon genelindeki marka itibarını tek raporda toplayın." },
  "reports.scheduled": { minPlan: "growth", title: "Otomatik raporlar", value: "Haftalık, aylık ve yıllık raporları ekibinize düzenli gönderin." },
  "reports.excel": { minPlan: "enterprise", title: "Excel dışa aktarım", value: "Ham rapor verisini Excel'de işleyin." },
  branches: { minPlan: "starter", title: "Şube yönetimi", value: "Lokasyonlarınızı tek panelde karşılaştırın ve bağlantılarını yönetin." },
  "branches.assignments": { minPlan: "growth", title: "Kullanıcı atamaları", value: "Ekip üyelerini şube ve bölgelere kapsamlandırın." },
  team: { minPlan: "growth", title: "Ekip çalışması", value: "Ekip arkadaşlarınızı davet edin ve hazır rollerle yetkilendirin." },
  "team.permissions": { minPlan: "growth", title: "Ayrıntılı izinler", value: "Modül ve işlem bazında izin tanımlayın." },
  audit: { minPlan: "starter", title: "Yanıt işlem kayıtları", value: "Kimin hangi yanıtı oluşturup yayımladığını izleyin." },
  "audit.detailed": { minPlan: "enterprise", title: "Ayrıntılı denetim kayıtları", value: "Kullanıcı, entegrasyon ve güvenlik olaylarının değiştirilemez kaydı." },
  "billing.enterprise": { minPlan: "enterprise", title: "Enterprise sözleşmesi", value: "Kurumsal lisans, özel limitler ve SLA." },
};

/** Çalışma alanı görünümlerinin ("menü/görünüm") gerektirdiği özellik. Listede olmayan görünüm tüm paketlerde açıktır. */
export const VIEW_FEATURES: Record<string, PlanFeature> = {
  "ai/insights": "ai.insights",
  "ai/risks": "ai.risks",
  "analytics/topics": "analytics.topics",
  "analytics/branches": "analytics.branches",
  "analytics/competitors": "ai.competitors",
  "reports/create": "reports",
  "reports/archive": "reports",
  "reports/scheduled": "reports.scheduled",
  "branches/all": "branches",
  "branches/compare": "branches",
  "branches/assignments": "branches.assignments",
  "branches/connections": "branches",
  "team/users": "team",
  "team/invitations": "team",
  "team/roles": "team.permissions",
  "team/permissions": "team.permissions",
  "audit/activity": "audit.detailed",
  "audit/responses": "audit",
  "audit/users": "audit.detailed",
  "audit/integrations": "audit.detailed",
  "audit/security": "audit.detailed",
};

export function hasFeature(plan: PlanId, feature: PlanFeature) {
  return planRank(plan) >= planRank(PLAN_FEATURES[feature].minPlan);
}

export function viewFeature(menuKey: string, viewId: string) {
  return VIEW_FEATURES[`${menuKey}/${viewId}`];
}

export function usePlanAccess() {
  const subscription = useSubscription();
  const plan = subscription.plan;
  return {
    plan,
    subscription,
    can: (feature: PlanFeature) => hasFeature(plan, feature),
    canView: (menuKey: string, viewId: string) => {
      const feature = viewFeature(menuKey, viewId);
      return !feature || hasFeature(plan, feature);
    },
  };
}

/** Analiz dönemi (gün) paket kuralı: günlük ve haftalık tüm paketlerde; aylık Growth+, yıllık Pro+ (Envanter ANL-001…004). */
export function periodAllowed(plan: PlanId, days: string) {
  if (days === "365") return hasFeature(plan, "analytics.yearly");
  if (days === "30" || days === "90") return hasFeature(plan, "analytics.monthly");
  return true;
}

/** Seçili dönem paketin dışında kaldıysa izin verilen en uzun döneme düşer. */
export function usePeriodGuard<T extends string>(period: T, options: readonly { value: T; label: string }[], onPeriod: (value: T) => void) {
  const { plan } = usePlanAccess();
  const allowed = options.filter((option) => periodAllowed(plan, option.value));
  const fallback = allowed.at(-1)?.value ?? period;
  const current = allowed.some((option) => option.value === period) ? period : fallback;
  useEffect(() => { if (current !== period) onPeriod(current); }, [current, period, onPeriod]);
  const locked = options.filter((option) => !periodAllowed(plan, option.value));
  return { options: allowed, value: current, locked };
}
