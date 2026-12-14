import type { Metadata } from "next";
import { redirect } from "next/navigation";
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- ana sayfada geçici olarak kapalı, geri açılacak
import { EngineStack } from "./components/site/engine-stack";
import { ClosingBand, FeatureGrid, HomeFaq, HomePricing, SectorCards, StoryRail } from "./components/site/home";
import { HomeHero } from "./components/site/home-hero";
import { HowFlow } from "./components/site/how-flow";
import { RiskGate } from "./components/site/risk-gate";
import { SiteI18nProvider } from "./components/site/i18n";
import { SiteShell } from "./components/site/site-shell";
import site from "./components/site/site.module.css";
import { JsonLd } from "./components/site/json-ld";
import { organizationLd, softwareApplicationLd } from "@/lib/site/structured-data";
import { localizeMetadata } from "@/lib/site/i18n/metadata";
import { getRequestSiteLocale, getSiteMessages } from "@/lib/site/i18n/server";

const TITLE = "Qualytiq — Yorum yönetimi ve Qualytiq AI yanıt motoru";
const DESCRIPTION = "Google, Trustpilot, Tripadvisor, Booking.com ve Hotels.com yorumları tek panelde. Qualytiq AI riski tartar, yanıtı markanızın sesiyle yazar; karar sizindir.";

export function generateMetadata(): Promise<Metadata> {
  return localizeMetadata("home", { title: TITLE, description: DESCRIPTION, alternates: { canonical: "/" } });
}

/*
 * Tanıtım sitesinin ana sayfası: açık hero (süzülen yorumlar → tek kuyruk → yanıt kartı) ve platform bandı; ardından
 * yuvarlak kanvas penceresinde nasıl çalışır (sabitlenen sahne) → risk kapısı → özellik ızgarası → sektörler → "Daha fazlasını
 * keşfedin" rafı → fiyat → SSS → kapanış. Eski giriş bağlantıları (`/?next=…`) giriş
 * sayfasına yönlenir. Ana sayfa çevrilmiş tek sayfadır: dil çerezden (yoksa Accept-Language'dan) seçilir, yalnız o dilin
 * sözlüğü istemciye gider; dil değişince `key` ile bütün ağaç yeniden kurulur (sekme, akordeon gibi durumlar sıfırlanır).
 */
export default async function HomePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { next } = await searchParams;
  if (typeof next === "string") redirect(`/giris?next=${encodeURIComponent(next)}`);
  const locale = await getRequestSiteLocale();
  const messages = await getSiteMessages(locale);
  return (
    <SiteI18nProvider key={locale} locale={locale} messages={messages}>
    <SiteShell>
      <JsonLd nodes={[organizationLd(), softwareApplicationLd()]} />
      <HomeHero />
      <div className={site.window}>
        {/* Satış sırası (2026-12-07): nasıl çalışır → en büyük itiraz olan "AI yanlış bir şey yayınlar mı?" sorusunun yanıtı
            (risk kapısı) → kapsam (özellikler) → "benim işime uyar mı?" (sektörler, keşfet rafı) → karar bloğu kesintisiz:
            fiyat → SSS → kapanış. */}
        <HowFlow />
        <RiskGate />
        <FeatureGrid />
        <SectorCards />
        {/* Sekiz katman paneli ana sayfadan geçici olarak kaldırıldı (2026-12-04); bileşen duruyor, geri açmak için yorumu kaldırın. */}
        {/* <EngineStack /> */}
        <StoryRail />
        <HomePricing />
        <HomeFaq />
        <ClosingBand />
      </div>
    </SiteShell>
    </SiteI18nProvider>
  );
}
