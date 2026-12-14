"use client";

import { ArrowRightIcon as AnimatedArrowRightIcon } from "@animateicons/react/lucide";
import { formatMinutes } from "@/lib/org-format";
import { RouteRedirect } from "../route-redirect";
import { AnimatePresence, motion } from "motion/react";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import Link from "next/link";
import { Globe2 } from "lucide-react";
import { useState } from "react";
import { branchProfiles, platformStats } from "@/lib/demo/operations-demo";
import { cn } from "@/lib/utils";
import { CellTitle, DataTable, Delta, EASE_OUT, Grid, IconTile, Meter, Page, Panel, Reveal, Sparkline } from "../workspace-kit";
import { PeriodActions, SectionHeader, NoDataPage } from "./shared";
import styles from "./operations.module.css";
import av from "./analytics-views.module.css";
import { AnalyticsBand, analyticsStyles as an } from "../analytics-band";
import { BrandLogo, brandForName } from "@/components/ui/brand-logo";
import CompetitorAnalysis from "./competitor-analysis";

export type AnalyticsSection = "platforms" | "branches" | "topics" | "competitors";

const formatScore = (value: number) => value.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/* Duygu tonu palette.css'ten: olumlu deniz yeşili, nötr kehribar, olumsuz gül. */
/* Duygu yalnız renkle anlatılmaz: anahtar kelimede ikon ve ekran okuyucu etiketi de bulunur. */
/* Puan serisinde yorumsuz dönem 0 gelir; 0 puan çizilmez (çizgi dibe çakıp sahte düşüş göstermesin). */
const ratedPoints = (points: readonly number[]) => { const rated = points.filter((value) => value > 0); return rated.length > 1 ? rated : rated.length ? [rated[0], rated[0]] : [0, 0]; };

export default function AnalyticsViews({ section }: { section: AnalyticsSection }) {
  // Birleştirildi: şube analizi Şubeler › Şube karşılaştırma, konu ve duygu AI İçgörüler içinde.
  if (section === "branches") return <RouteRedirect to="/dashboard/branches/compare" />;
  if (section === "topics") return <RouteRedirect to="/dashboard/ai/insights" />;
  // Rakipler kendi verisiyle kurulur; işletmenin henüz yorumu olmasa da rakip eklenebilir.
  if (section === "competitors") return <CompetitorAnalysis />;
  if (!platformStats.length) return <NoDataPage menu="analytics" view={section} title="Henüz analiz edilecek yorum yok" description="Google İşletme Profili, Booking.com, TripAdvisor, Trustpilot veya Expedia hesabınızı bağladığınızda yorumlar aktarılır; puan, platform, şube ve konu analizleri burada oluşur." />;
  return <PlatformAnalytics />;
}

function PlatformAnalytics() {
  const reducedMotion = useReducedMotion();
  const [active, setActive] = useState(platformStats[0].name);
  const selected = platformStats.find((platform) => platform.name === active) ?? platformStats[0];
  const maxVolume = Math.max(...platformStats.map((platform) => platform.volume));
  /* Bant yalnız tabloda olmayan toplamları taşır: platform sayısı, toplam yorum, hacme göre ağırlıklı puan ve puan farkı. */
  const totalVolume = platformStats.reduce((sum, platform) => sum + platform.volume, 0);
  const weightedScore = totalVolume ? platformStats.reduce((sum, platform) => sum + platform.score * platform.volume, 0) / totalVolume : 0;
  const scores = platformStats.map((platform) => platform.score);
  const spread = Math.max(...scores) - Math.min(...scores);
  const headline = platformStats.length === 1 ? `Bütün yorumlar ${platformStats[0].name} üzerinden geliyor` : spread >= 0.01 ? `Platformlar arasında ${formatScore(spread)} puan fark var` : "Platform puanları birbirine eşit";

  return (
    <Page>
      <SectionHeader menu="analytics" view="platforms" actions={<PeriodActions exportName="platformlar" rows={platformStats.map(({ name, score, delta, volume, response, responseMinutes, positive, neutral, negative }) => ({ platform: name, puan: score, degisim: delta, yorum: volume, yanit_orani: response, yanit_dk: responseMinutes, olumlu: positive, notr: neutral, olumsuz: negative }))} />} />
      <Reveal index={1}>
        <AnalyticsBand
          id="platform-summary-title"
          label="Platform özeti"
          watermark={<Globe2 size={190} />}
          eyebrow={<><Globe2 size={13} aria-hidden="true" />Platform özeti</>}
          title={headline}
          tiles={[
            { label: "Bağlı platform", value: platformStats.length },
            { label: "Toplam yorum", value: totalVolume },
            { label: "Ağırlıklı puan", value: weightedScore, decimals: 2, suffix: " / 5" },
          ]}
        />
      </Reveal>
      <Grid columns="aside" className={an.stretch}>
        <Reveal index={2}>
          <Panel id="platform-compare" title="Platform karşılaştırması" description="Satıra tıklayarak platform ayrıntısını açın.">
            <DataTable
              label="Platform karşılaştırması"
              activeRow={active}
              onRowClick={setActive}
              columns={[
                { key: "name", label: "Platform", width: "minmax(150px, 1.3fr)" },
                { key: "score", label: "Puan & trend", width: "minmax(100px, 0.8fr)" },
                { key: "volume", label: "Yorum hacmi", width: "minmax(110px, 1.2fr)", hideOnMobile: true },
                { key: "response", label: "Yanıt", width: "52px", align: "end" },
                { key: "negative", label: "Olumsuz", width: "64px", align: "end", hideOnMobile: true },
              ]}
              rows={platformStats.map((platform, index) => ({
                id: platform.name,
                cells: {
                  name: <CellTitle leading={<PlatformMark name={platform.name} tone={platform.tone} />} title={platform.name} meta={platform.topic} />,
                  score: <span className={styles.stackCell}><strong>{formatScore(platform.score)}</strong><Delta value={platform.delta} /></span>,
                  volume: <span className={styles.meterCell}><Meter value={maxVolume ? (platform.volume / maxVolume) * 100 : 0} className={an.inkOcean} delay={index * 0.05} /><b>{platform.volume.toLocaleString("tr-TR")}</b></span>,
                  response: `%${platform.response}`,
                  negative: `%${platform.negative}`,
                },
              }))}
            />
          </Panel>
        </Reveal>
        <Reveal index={3}>
          <Panel id="platform-detail" title={selected.name} description="Son 6 dönemdeki puan eğilimi">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={selected.name} className={styles.detailStack} initial={reducedMotion ? false : { opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={reducedMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, x: -10 }} transition={{ duration: 0.22, ease: EASE_OUT }}>
                <Sparkline points={ratedPoints(selected.trend)} tone={selected.tone} className={cn(styles.detailSpark, an.inkOcean)} label={`${selected.name} puan eğilimi`} />
                <dl className={styles.miniStats}>
                  <div><dt>Ortalama ilk yanıt</dt><dd>{selected.responseMinutes ? formatMinutes(selected.responseMinutes) : "—"}</dd></div>
                </dl>
                <div className={styles.detailBlock}>
                  <h3>Duygu</h3>
                  <span className={av.sentimentBar} role="img" aria-label={`Olumlu yüzde ${selected.positive}, nötr yüzde ${selected.neutral}, olumsuz yüzde ${selected.negative}`}>
                    <i style={{ flexBasis: `${selected.positive}%` }} /><i style={{ flexBasis: `${selected.neutral}%` }} /><i style={{ flexBasis: `${selected.negative}%` }} />
                  </span>
                  <span className={av.legend}><span><i className={av.dotPositive} aria-hidden="true" />Olumlu %{selected.positive}</span><span><i className={av.dotNeutral} aria-hidden="true" />Nötr %{selected.neutral}</span><span><i className={av.dotNegative} aria-hidden="true" />Olumsuz %{selected.negative}</span></span>
                </div>
                <div className={styles.detailBlock}>
                  <h3>Yıldız dağılımı</h3>
                  <ul className={styles.starRows}>{selected.stars.map((share, index) => <li key={index}><span>{5 - index}★</span><Meter value={share} className={an.inkOcean} label={`${5 - index} yıldız yüzde ${share}`} /><b>%{share}</b></li>)}</ul>
                </div>
                <Link href={`/dashboard/reviews?platform=${encodeURIComponent(selected.name)}`} className={styles.textLink}>Bu platformun yorumları <AnimatedArrowRightIcon size={15} duration={0.5} aria-hidden="true" /></Link>
              </motion.div>
            </AnimatePresence>
          </Panel>
        </Reveal>
      </Grid>
      <Grid columns="2" className={an.stretch}>
        <Reveal index={4}>
          <Panel id="platform-branches" title="Şubelere göre platform puanı" description="Aynı platformda şubeler arası fark; boş hücre bağlantı olmadığını gösterir.">
            <DataTable
              label="Şubelere göre platform puanı"
              columns={[{ key: "branch", label: "Şube", width: "minmax(110px, 1fr)" }, ...platformStats.map((platform) => ({ key: platform.key, label: <span className={styles.brandHead}>{brandForName(platform.name) ? <BrandLogo brand={brandForName(platform.name)!} size={14} /> : null}{platform.key}</span>, width: "minmax(76px, 0.7fr)", align: "end" as const }))]}
              rows={Object.entries(branchProfiles).map(([name, profile]) => ({ id: name, cells: {
                branch: name,
                ...Object.fromEntries(platformStats.map((platform) => {
                  const value = profile.platformScores[platform.key];
                  const best = value !== null && value === Math.max(...Object.values(branchProfiles).map((item) => item.platformScores[platform.key] ?? 0));
                  return [platform.key, value === null ? <span className={styles.muted}>Bağlı değil</span> : <strong className={best ? cn(styles.bestScore, av.best) : undefined}>{formatScore(value)}</strong>];
                })),
              } }))}
            />
          </Panel>
        </Reveal>
        <Reveal index={5}>
          <Panel id="platform-topics" title="Platformlara göre öne çıkanlar" description="Her kaynakta en çok övülen ve şikâyet edilen konular.">
            <ul className={styles.platformTopics}>
              {platformStats.map((platform) => (
                <li key={platform.name}>
                  <span className={styles.platformTopicName}><PlatformMark name={platform.name} tone={platform.tone} /><strong>{platform.name}</strong></span>
                  {/* Övülen ve şikâyet edilen konular ayrı satırlarda: çipler alt satıra taşıp karışmaz. */}
                  <span className={av.topicLines}>
                    <span className={av.topicLine}><small>Övülen</small><span className={styles.topicChips}>{platform.praise.length ? platform.praise.map((item) => <span key={item} className={av.praise}>{item}</span>) : <em className={av.none}>—</em>}</span></span>
                    <span className={av.topicLine}><small>Şikâyet</small><span className={styles.topicChips}>{platform.complaints.length ? platform.complaints.map((item) => <span key={item} className={av.complaint}>{item}</span>) : <em className={av.none}>Belirgin şikâyet yok</em>}</span></span>
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
        </Reveal>
      </Grid>
    </Page>
  );
}




/** Platform satırlarında marka logosu; logosu olmayan kaynakta küre ikonu. */
function PlatformMark({ name, tone }: { name: string; tone: Parameters<typeof IconTile>[0]["tone"] }) {
  const brand = brandForName(name);
  return brand ? <span className={styles.logoTileSm}><BrandLogo brand={brand} size={18} /></span> : <IconTile tone={tone} size="sm"><Globe2 size={15} /></IconTile>;
}
