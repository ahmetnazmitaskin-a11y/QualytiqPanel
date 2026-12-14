import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { AboutScene, AiScene, AnalyticsScene, ContactScene, FeaturesScene, FieldScene, IntegrationScene, SecurityScene, StandardScene, TrialScene } from "../../components/site/illustrations";
import { LogoMark } from "../../components/site/logo-mark";
import { OG_CARDS, type OgScene } from "@/lib/site/og";
import styles from "./og.module.css";

/*
 * Open Graph kapak çizim sayfası (1200 × 630, yalnız kapak üretimi için; arama motorlarına kapalı). Bkz. lib/site/og.ts.
 * Geniş sahneler (1200 × 500) başlığın altında tam genişlikte, dar sahneler sağ panelde; koyu kart sahneleri mürekkep zeminde.
 */
export const metadata: Metadata = { title: "Kapak — Qualytiq", robots: { index: false, follow: false } };

const SCENES: Record<OgScene, { node: ReactNode; layout: "wide" | "side"; ink?: boolean }> = {
  features: { node: <FeaturesScene />, layout: "wide" },
  integration: { node: <IntegrationScene />, layout: "wide" },
  about: { node: <AboutScene />, layout: "wide" },
  ai: { node: <AiScene />, layout: "side" },
  analytics: { node: <AnalyticsScene />, layout: "side" },
  security: { node: <SecurityScene />, layout: "side" },
  standard: { node: <StandardScene />, layout: "side" },
  contact: { node: <ContactScene />, layout: "side" },
  trial: { node: <TrialScene />, layout: "side", ink: true },
  field: { node: <FieldScene />, layout: "side", ink: true },
};

export function generateStaticParams() {
  return Object.keys(OG_CARDS).map((slug) => ({ slug }));
}

export default async function OgCardPage({ params }: { params: Promise<{ slug: string }> }) {
  const card = OG_CARDS[(await params).slug];
  if (!card) notFound();
  const scene = SCENES[card.scene];
  return (
    <main className={styles.card} data-layout={scene.layout}>
      <div className={styles.copy}>
        <LogoMark className={styles.logo} />
        <p className={styles.eyebrow}>{card.eyebrow}</p>
        <h1 className={styles.title}>{card.title}</h1>
      </div>
      <div className={styles.panel} data-ink={scene.ink || undefined} aria-hidden="true">{scene.node}</div>
    </main>
  );
}
