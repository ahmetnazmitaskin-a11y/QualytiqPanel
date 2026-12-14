"use client";

import { useEffect, useSyncExternalStore } from "react";
import { plans } from "@/lib/demo/operations-demo";
import { customerFetch } from "@/lib/customer/client";
import type { ReportContent } from "@/lib/report-print";
import { REPORT_QUOTAS, quotaResetLabel, sendsThisMonth, type Cadence, type SchedulePlan } from "@/lib/report-schedule";

/*
 * Rapor arşivi, aylık rapor hakkı ve otomatik rapor planları sunucudadır (/api/customer/reports, lib/reviews/reports.ts):
 * ekipteki herkes aynı arşivi görür, hak sunucuda uygulanır ve zamanı gelen plan rapor üretip arşive yazar.
 * Her paketin aylık rapor hakkı vardır; elle oluşturulan raporlar ve etkin planların o ay üreteceği raporlar bu haktan düşer.
 */

export { REPORT_QUOTAS, quotaResetLabel, sendsThisMonth };
export type { Cadence, SchedulePlan };

export type ArchivedReport = { id: string; name: string; type: "Marka" | "Şube" | "Özel"; period: string; author: string; createdAt: string; pages: number; size: string; content?: ReportContent; status?: "generating" | "ready" | "failed"; automatic?: boolean };
export type SchedulePlanEntry = SchedulePlan & { nextRunAt?: string | null; lastRunAt?: string | null };

export type ReportQuota = {
  planName: string; limit: number | null; generated: number; scheduled: number; used: number; remaining: number | null; resetsAt: string;
  /** Yeni rapor için hak var mı? */ canGenerate: boolean;
};

type ServerQuota = { plan: string; limit: number | null; generated: number; scheduled: number; used: number; remaining: number | null; resetsAt: string; canGenerate: boolean };
type ReportState = { loaded: boolean; plans: SchedulePlanEntry[]; archive: ArchivedReport[]; quota: ReportQuota };

const EMPTY_QUOTA: ReportQuota = { planName: "", limit: 0, generated: 0, scheduled: 0, used: 0, remaining: 0, resetsAt: quotaResetLabel(), canGenerate: false };
let state: ReportState = { loaded: false, plans: [], archive: [], quota: EMPTY_QUOTA };
const listeners = new Set<() => void>();
const emit = (next: Partial<ReportState>) => { state = { ...state, ...next }; listeners.forEach((listener) => listener()); };
let inflight: Promise<void> | null = null;

/** Arşiv, planlar ve hak sunucudan yeniden okunur. */
export function refreshReports() {
  inflight ??= (async () => {
    try {
      const data = await customerFetch<{ archive: ArchivedReport[]; plans: SchedulePlanEntry[]; quota: ServerQuota }>("reports");
      emit({
        loaded: true, archive: data.archive, plans: data.plans,
        quota: { ...data.quota, planName: plans.find((plan) => plan.id === data.quota.plan)?.name ?? data.quota.plan },
      });
    } catch {
      emit({ loaded: true });
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
const SERVER: ReportState = { loaded: false, plans: [], archive: [], quota: EMPTY_QUOTA };

export function useReportStore() {
  const snapshot = useSyncExternalStore(subscribe, () => state, () => SERVER);
  useEffect(() => { void refreshReports(); }, []);
  // Hazırlanan (otomatik plan dahil) rapor varken arşiv birkaç saniyede bir yenilenir.
  const generating = snapshot.archive.some((item) => item.status === "generating");
  useEffect(() => {
    if (!generating) return;
    const timer = window.setInterval(() => void refreshReports(), 4000);
    return () => window.clearInterval(timer);
  }, [generating]);
  return { loaded: snapshot.loaded, plans: snapshot.plans, archive: snapshot.archive, quota: snapshot.quota };
}

/**
 * Raporu oluşturur: sunucu hakkı denetler, içeriği arşive yazar ve AI yönetici özetini (effort high) ekler.
 * Hak yoksa veya paket uygun değilse hata fırlatır; tamamlanınca arşiv kaydını döner.
 */
export async function createReport(report: Omit<ArchivedReport, "id" | "createdAt" | "status" | "content"> & { content: ReportContent }) {
  try {
    return await customerFetch<ArchivedReport | null>("reports", { body: report });
  } finally {
    void refreshReports();
  }
}

export async function removeArchivedReport(id: string) {
  await customerFetch<{ ok: true }>(`reports/${id}/delete`, { body: {} });
  await refreshReports();
}

/** Planı kaydeder; etkin planın bu ayki üretimleri kalan hakkı aşıyorsa sunucu gerekçeyle reddeder. */
export async function savePlan(plan: SchedulePlan): Promise<{ ok: true } | { ok: false; reason: string }> {
  try {
    await customerFetch<{ ok: true }>("reports/schedules", { body: plan });
    await refreshReports();
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : "Plan kaydedilemedi." };
  }
}

export async function removePlan(id: string) {
  await customerFetch<{ ok: true }>(`reports/schedules/${id}/delete`, { body: {} });
  await refreshReports();
}
