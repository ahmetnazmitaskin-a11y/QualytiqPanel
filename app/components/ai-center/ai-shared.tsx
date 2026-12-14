"use client";

import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { DEFAULT_THRESHOLDS } from "@/lib/reviews/policy";
import { getWorkspaceView } from "@/lib/workspace-navigation";
import { Chip } from "../workspace-kit";

export type AiSection = "replies" | "insights" | "risks";

/**
 * AI güveni ve kalite eşikleri — tek kaynak. Karar politikasının (lib/reviews/policy.ts) varsayılanlarıdır;
 * işletme ayarlarında bu eşikler için bir alan yoktur. Halka, histogram, kalite metresi ve "Yayın eşiği" metni bunu okur.
 */
export const AI_THRESHOLDS = {
  /** Otomatik yayın için AI güveni alt sınırı (%). */
  publish: Math.round(DEFAULT_THRESHOLDS.confAuto * 100),
  /** Bu güvenin altı engellenir / insana kalır (%). */
  block: Math.round(DEFAULT_THRESHOLDS.confBlock * 100),
  /** Otomatik yayın için kalite alt sınırı (%). */
  quality: Math.round(DEFAULT_THRESHOLDS.qualityAuto * 100),
} as const;

/** Puanın eşiklere göre tonu: geçiş eşiği ve üstü başarı, taban ile eşik arası dikkat, taban altı risk. */
export const thresholdTone = (value: number, pass: number, floor: number = AI_THRESHOLDS.block) => (value >= pass ? "success" : value >= floor ? "warning" : "danger") as "success" | "warning" | "danger";

export const aiSections: readonly AiSection[] = ["replies", "insights", "risks"];

export function AiHeader({ section, actions }: { section: AiSection; actions?: ReactNode }) {
  const view = getWorkspaceView("ai", section);
  const status = view?.status;
  return (
    <PageHeader
      title={view?.label ?? "AI Merkezi"}
      description={view?.description}
      actions={<>
        {status && status !== "Aktif" ? <Chip tone={status === "Enterprise" ? "info" : "warning"} dot>{status} · önizleme</Chip> : null}
        {actions}
      </>}
    />
  );
}
