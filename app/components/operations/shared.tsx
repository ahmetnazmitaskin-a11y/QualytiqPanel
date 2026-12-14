"use client";

import { DownloadIcon as AnimatedDownloadIcon } from "@animateicons/react/lucide";
import type { ReactNode } from "react";
import { Building2, Plug } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { InteractiveAnimatedIcon } from "@/components/ui/interactive-animated-icon";
import { PageHeader } from "@/components/ui/page-header";
import { UnifiedSelect } from "@/components/ui/controls";
import { getWorkspaceView, type WorkspaceMenuKey } from "@/lib/workspace-navigation";
import { branchStats } from "@/lib/demo/operations-demo";
import { downloadCsv, type CsvRow } from "@/lib/csv";
import { usePeriodGuard } from "@/lib/plan-access";
import { PERIOD_LABELS } from "@/lib/periods";
import { EmptyState, Page } from "../workspace-kit";

/* Bölüm başlığı: navigasyondaki etiket/açıklama tek kaynaktır. Paket erişimi lib/plan-access.ts ile görünüm düzeyinde kilitlenir. */
export function SectionHeader({ menu, view, actions, title }: { menu: WorkspaceMenuKey; view?: string; actions?: ReactNode; title?: string }) {
  const workspaceView = getWorkspaceView(menu, view);
  return <PageHeader title={title ?? workspaceView?.label ?? ""} description={workspaceView?.description} actions={actions} />;
}

/* Analizler başlığındaki şube + dönem + dışa aktar denetimleriyle aynı dizilim.
   Dönem seçici yalnız veriyi gerçekten döneme göre süzen sayfada (onPeriod verilince) gösterilir;
   hiçbir şeyi değiştirmeyen seçici paket kilidiyle satılmaz. */
export function PeriodActions({ period, onPeriod, branch, onBranch, exportLabel = "CSV indir", exportName = "analiz", rows = [] }: { period?: string; onPeriod?: (value: string) => void; branch?: string; onBranch?: (value: string) => void; exportLabel?: string; exportName?: string; rows?: readonly CsvRow[] }) {
  return <>
    {onBranch ? <UnifiedSelect value={branch ?? "all"} onValueChange={onBranch} ariaLabel="Şube seç" className="branch-select" icon={<Building2 size={16} />} options={[{ value: "all", label: "Tüm şubeler" }, ...branchStats.map((item) => ({ value: item.name, label: item.name }))]} /> : null}
    {onPeriod ? <PeriodSelect period={period ?? "30"} onPeriod={onPeriod} /> : null}
    <Button variant="outline" onClick={() => downloadCsv(exportName, rows)} disabled={!rows.length} title={rows.length ? undefined : "İndirilecek veri yok"}><InteractiveAnimatedIcon icon={AnimatedDownloadIcon} size={16} />{exportLabel}</Button>
  </>;
}


const PERIOD_OPTIONS = (["7", "30", "365"] as const).map((value): { value: string; label: string } => ({ value, label: PERIOD_LABELS[value] }));

/** Dönem seçimi pakete göre sınırlıdır (aylık Growth+, yıllık Pro+). */
function PeriodSelect({ period, onPeriod }: { period: string; onPeriod: (value: string) => void }) {
  const guard = usePeriodGuard(period, PERIOD_OPTIONS, onPeriod);
  return <UnifiedSelect value={guard.value} onValueChange={onPeriod} ariaLabel="Analiz dönemi" className="period-select" options={guard.options} />;
}

/** Veri henüz yokken sayfa başlığı ve tek bir açıklamalı boş durum. Varsayılan eylem entegrasyonlara götürür. */
export function NoDataPage({ menu, view, title, description, icon, action, actions }: { menu: WorkspaceMenuKey; view?: string; title: string; description: string; icon?: ReactNode; action?: ReactNode; actions?: ReactNode }) {
  return (
    <Page>
      <SectionHeader menu={menu} view={view} actions={actions} />
      <EmptyState icon={icon ?? <Plug size={20} />} title={title} description={description} action={action ?? <Button asChild><Link href="/dashboard/integration">Platform bağla</Link></Button>} />
    </Page>
  );
}
