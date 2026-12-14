"use client";

import { ArrowRight, BarChart3, CalendarClock, Check, FileText, Globe2, History, KeyRound, Lightbulb, Lock, Network, ShieldAlert, Store, Swords, Tags, Users, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { PLAN_FEATURES, planName, type PlanFeature } from "@/lib/plan-access";
import { useSubscription } from "@/lib/customer/client";
import { getWorkspaceView, type WorkspaceMenuKey } from "@/lib/workspace-navigation";
import { PageHeader } from "@/components/ui/page-header";
import { Page } from "./workspace-kit";
import styles from "./plan-lock.module.css";

/*
 * Paketin kapsamadığı görünüm (Envanter §4.1): sayfa kaybolmaz; site moru zeminde, o sayfaya özel bir kilit kartı
 * sayfanın ne yaptığını (navigasyondaki açıklama ve özellikler), hangi paketle açıldığını ve yükseltme yolunu gösterir.
 * Her görünüm kendi ikonunu taşır.
 */

type Preview = "insights" | "risk" | "topics" | "bars" | "document" | "calendar" | "cards" | "people" | "matrix" | "timeline";

const VIEW_STYLE: Record<string, { icon: LucideIcon; preview: Preview }> = {
  "ai/insights": { icon: Lightbulb, preview: "insights" },
  "ai/risks": { icon: ShieldAlert, preview: "risk" },
  "analytics/topics": { icon: Tags, preview: "topics" },
  "analytics/branches": { icon: BarChart3, preview: "bars" },
  "analytics/platforms": { icon: Globe2, preview: "bars" },
  "analytics/competitors": { icon: Swords, preview: "bars" },
  "reports/create": { icon: FileText, preview: "document" },
  "reports/archive": { icon: History, preview: "document" },
  "reports/scheduled": { icon: CalendarClock, preview: "calendar" },
  "branches/all": { icon: Store, preview: "cards" },
  "branches/compare": { icon: BarChart3, preview: "bars" },
  "branches/assignments": { icon: Network, preview: "people" },
  "branches/connections": { icon: Network, preview: "cards" },
  "team/users": { icon: Users, preview: "people" },
  "team/invitations": { icon: Users, preview: "people" },
  "team/roles": { icon: KeyRound, preview: "people" },
  "team/permissions": { icon: KeyRound, preview: "matrix" },
  "audit/activity": { icon: History, preview: "timeline" },
  "audit/responses": { icon: History, preview: "timeline" },
  "audit/users": { icon: History, preview: "timeline" },
  "audit/integrations": { icon: History, preview: "timeline" },
  "audit/security": { icon: History, preview: "timeline" },
};

/* Sahte önizleme çizimleri kaldırıldı (denetim #26): kilit kartı yalnız ne açıldığını ve yükseltme yolunu söyler. */

/** Kilitli görünüm: sayfaya özel marka menekşesi kilit kartı. */
export function PlanLockedPage({ feature, menu, view }: { feature: PlanFeature; menu?: WorkspaceMenuKey; view?: string }) {
  const { plan } = useSubscription();
  const spec = PLAN_FEATURES[feature];
  const workspaceView = menu ? getWorkspaceView(menu, view) : undefined;
  const key = `${menu}/${workspaceView?.id ?? view}`;
  const look = VIEW_STYLE[key] ?? { icon: Lock, preview: "document" as Preview };
  const Icon = look.icon;
  const required = planName(spec.minPlan);
  const features = workspaceView?.features?.length ? workspaceView.features.slice(0, 4) : [spec.value];
  return (
    <Page>
      <PageHeader title={workspaceView?.label ?? spec.title} />
      <section className={styles.banner} aria-labelledby="plan-lock-title">
        <Icon className={styles.watermark} size={180} aria-hidden="true" />
        <div className={styles.copy}>
          <span className={styles.eyebrow}><Lock size={13} aria-hidden="true" />Paketinize dahil değil</span>
          <h2 id="plan-lock-title">{spec.minPlan === "enterprise" ? "Enterprise paketinde açılır" : `${required} ve üzeri paketlerde açılır`}</h2>
          <p>{workspaceView?.description ?? spec.value}</p>
          <ul className={styles.features}>{features.map((item) => <li key={item}><Check size={15} aria-hidden="true" />{item}</li>)}</ul>
          <div className={styles.actions}>
            <Button asChild className={styles.primary}><Link href={`/dashboard/billing/plans?focus=${spec.minPlan}`}>Paketi yükselt <ArrowRight size={16} aria-hidden="true" /></Link></Button>
            <Button asChild variant="ghost" className={styles.secondary}><Link href="/dashboard/billing">Mevcut paket: {planName(plan)}</Link></Button>
          </div>
          <small className={styles.footnote}>Yükselttiğinizde verileriniz ve ayarlarınız korunur; yeni haklar hemen açılır.</small>
        </div>
      </section>
    </Page>
  );
}

/** Sayfa içindeki tek bir kilitli eylem/bölüm için satır içi not. */
export function PlanLockNote({ feature }: { feature: PlanFeature }) {
  const spec = PLAN_FEATURES[feature];
  return <span className="plan-lock-note"><Lock size={13} aria-hidden="true" />{planName(spec.minPlan)} ve üzeri · <Link href={`/dashboard/billing/plans?focus=${spec.minPlan}`}>Yükselt</Link></span>;
}
