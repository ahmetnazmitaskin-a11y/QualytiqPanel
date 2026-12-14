"use client";

import { UserAvatar } from "@/components/ui/user-avatar";
import { RouteRedirect } from "../route-redirect";
import { formatMinutes } from "@/lib/org-format";
import {
  ArrowRightIcon as AnimatedArrowRightIcon,
  FileTextIcon as AnimatedFileTextIcon,
  LinkIcon as AnimatedLinkIcon,
  MailIcon as AnimatedMailIcon,
  PlusIcon as AnimatedPlusIcon,
  RefreshCwIcon as AnimatedRefreshCwIcon,
  SendIcon as AnimatedSendIcon,
  UserPlusIcon as AnimatedUserPlusIcon,
  XIcon as AnimatedXIcon,
} from "@animateicons/react/lucide";
import { AnimatePresence, motion } from "motion/react";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import Link from "next/link";
import { AlertTriangle, ArrowLeftRight, Building2, CircleAlert, Check, ChevronRight, Copy, FileText, Globe2, Link2, LoaderCircle, Lock, MapPin, MessageSquare, MessageSquareWarning, Minus, Plug, Plus, Settings2, ShieldCheck, Sparkles, Store, Timer, Users, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { InteractiveAnimatedIcon } from "@/components/ui/interactive-animated-icon";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { UnifiedSelect, ToggleChip } from "@/components/ui/controls";
import { branchProfiles, branchStats, branchTags, integrationDetails, integrations, permissionModules, plans, roles, trendMonths } from "@/lib/demo/operations-demo";
import { disconnectIntegration, refreshLiveData, useLiveData } from "@/lib/live-data";
import { addInvitation, changeMemberRole, inviteUrl, removeMember, resendInvitation, revokeInvitation, saveRolePermissions, setMemberAccess, setMemberScope, useInvitations, useTeam, useTeamMembers, type TeamMember } from "@/lib/team-store";
import { usePlanAccess } from "@/lib/plan-access";
import { createTicket, listTickets } from "@/lib/customer/client";
import { connectIntegration, listIntegrations, startIntegrationOAuth, syncIntegration, updateIntegration, type IntegrationProvider } from "@/lib/integrations/client";
import { REVIEW_PLATFORMS } from "@/lib/platforms";
import { Dialog, SaveBar } from "@/components/ui/dialog";
import { EDITABLE_ROLES, PERMISSION, builtinPermissions, permissionsFor, roleLabel, withRoleOverrides, type EditableRole, type RolePermissions } from "@/lib/team-permissions";
import { Checkbox } from "@/components/ui/checkbox";
import { PlanLockNote } from "../plan-lock";
import { AddonPurchaseDialog } from "./seat-purchase-dialog";
import { cn } from "@/lib/utils";
import { CellTitle, Chip, DataTable, Delta, EASE_OUT, EmptyState, Grid, IconTile, KeyValueList, Page, Panel, Reveal, Sparkline, Switch, Toolbar, type ChipTone } from "../workspace-kit";
import { SectionHeader } from "./shared";
import styles from "./operations.module.css";
import { BrandLogo, brandForName } from "@/components/ui/brand-logo";

export type OrganizationArea = "branches" | "team" | "integration";

/** Şube başına olası platform bağlantısı: işletmenin bağladığı yorum kaynakları (bağlanmamış platform eksik sayılmaz). */
const REVIEW_SOURCES = REVIEW_PLATFORMS.map((platform) => platform.provider);
const platformTotal = () => Math.max(1, integrations.filter((item) => REVIEW_SOURCES.includes(item.id) && (item.status === "Bağlı" || item.status === "Hata")).length, ...branchStats.map((branch) => branch.connected));
/** Kartta bölge şube adından farklıysa ve yönetici atanmışsa gösterilir; boş "—" yazılmaz. */
const branchMeta = (branch: { name: string; region: string; manager: string }) => [branch.region !== branch.name ? branch.region : "", branch.manager !== "—" ? branch.manager : ""].filter(Boolean).join(" · ") || "Yönetici atanmadı";
/** Bölge seçenekleri gerçek şube verisinden türetilir. */
const regionOptions = () => [{ value: "all", label: "Tüm bölgeler" }, ...Array.from(new Set(branchStats.map((branch) => branch.region))).sort((a, b) => a.localeCompare(b, "tr")).map((value) => ({ value, label: value }))];
/** Bir şubenin yorumlarını Yorumlar'da şube filtresiyle açar. */
const branchReviewsHref = (name: string) => `/dashboard/reviews?branch=${encodeURIComponent(name)}`;


/** Sayfa içi yenileme: canlı veri alınamadıysa düğme "Veri alınamadı · Tekrar dene" yazar. */
function useRefreshState() {
  const live = useLiveData();
  const [busy, setBusy] = useState(false);
  const run = async () => { setBusy(true); try { await refreshLiveData(); } finally { setBusy(false); } };
  return { busy, failed: Boolean(live.error) && !busy, run };
}

type ActNotice = { text: string; tone: "success" | "danger" };
/** Sayfa içi sonuç satırı: başarı (role=status) ve hata (danger tonu, role=alert) ayrı tondadır; kapatılabilir. */
function ActNoticeLine({ notice, onClose }: { notice: ActNotice; onClose: () => void }) {
  return (
    <div className={cn(styles.ocNotice, notice.tone === "danger" ? styles.ocNoticeDanger : styles.ocNoticeSuccess)} role={notice.tone === "danger" ? "alert" : "status"}>
      {notice.tone === "danger" ? <CircleAlert size={16} aria-hidden="true" /> : <Check size={16} aria-hidden="true" />}
      <span>{notice.text}</span>
      <Button variant="ghost" size="icon" aria-label="Bildirimi kapat" onClick={onClose}><InteractiveAnimatedIcon icon={AnimatedXIcon} size={16} /></Button>
    </div>
  );
}

export default function OrganizationCenter({ area, section, initialBranchName }: { area: OrganizationArea; section?: string; initialBranchName?: string }) {
  if (area === "integration") return <IntegrationCatalog />;
  if (area === "team") {
    // Birleştirildi (2026-12-10): kullanıcılar, roller ve izin matrisi tek sayfada; eski alt adresler /dashboard/team'e yönlenir.
    return <TeamUsers />;
  }
  // Karşılaştırma en az iki şube ister; daha azında kısa, karşılaştırmaya özgü boş durum gösterilir.
  if (section === "compare") return branchStats.length < 2 ? <CompareNeedsTwo /> : <BranchCompare />;
  // Birleştirildi: platform bağlantıları ve konum eşleme Entegrasyonlar sayfasında.
  if (section === "connections") return <RouteRedirect to="/dashboard/integration" />;
  // Henüz platform konumu yoksa işletmenin kendi adresi ilk (merkez) şube kartı olarak gösterilir.
  if (!branchStats.length) return <BranchHeadquarters />;
  return <BranchList initialBranchName={initialBranchName} />;
}

/* ------------------------------------------------------------------ Şubeler */

/** Şube yokken: Şirket ayarlarındaki işletme adı ve adresi merkez kartı olur; diğer şubeler platform konumlarından gelir. */
function BranchHeadquarters() {
  const live = useLiveData();
  const business = (live.settings.business && typeof live.settings.business === "object" ? live.settings.business : {}) as Record<string, unknown>;
  const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const name = text(business.name) || "İşletmeniz";
  const address = [text(business.address), text(business.district), text(business.city)].filter(Boolean).join(", ");
  return (
    <Page className={styles["fx-tone-violet"]}>
      <SectionHeader menu="branches" view="all" />
      <Reveal index={1}>
        <ul className={styles.ocBranchGrid}>
          <li>
            <article className={cn(styles.ocBranchCard, styles.ocHqCard)} aria-labelledby="branch-hq-title">
              <header className={styles.ocBranchHead}>
                <IconTile tone="violet"><Building2 size={18} /></IconTile>
                <span className={styles.ocBranchName}>
                  <h2 id="branch-hq-title">{name}</h2>
                  <small>Merkez</small>
                </span>
              </header>
              <div className={styles.ocHqBody}>
                <p className={styles.ocHqAddress}>
                  <MapPin size={15} aria-hidden="true" />
                  {address ? <span>{address}</span> : <span>Adres eklenmedi · <Link href="/dashboard/settings" className={styles.textLink}>Şirket ayarları</Link></span>}
                </p>
                <p className={styles.ocHqHint}>Diğer şubeler, platformlardaki konumlarınızı bağladığınızda burada listelenir.</p>
              </div>
              <footer className={styles.ocHqFoot}>
                <Button asChild><Link href="/dashboard/integration"><Plug size={16} aria-hidden="true" />Platform bağla</Link></Button>
              </footer>
            </article>
          </li>
        </ul>
      </Reveal>
    </Page>
  );
}

function BranchList({ initialBranchName }: { initialBranchName?: string }) {
  const reducedMotion = useReducedMotion();
  const [query, setQuery] = useState("");
  const [region, setRegion] = useState("all");
  // ?branch= ile gelen şubenin ayrıntısı doğrudan açılır.
  const [openName, setOpenName] = useState<string | null>(initialBranchName ?? null);
  const normalized = query.trim().toLocaleLowerCase("tr-TR");
  const visible = branchStats.filter((branch) => (region === "all" || branch.region === region) && (!normalized || `${branch.name} ${branch.manager}`.toLocaleLowerCase("tr-TR").includes(normalized)));
  const opened = openName ? branchStats.find((branch) => branch.name === openName) ?? null : null;
  const total = platformTotal();
  const [branchBuyOpen, setBranchBuyOpen] = useState(false);
  const { plan: branchPlanId, subscription: branchSub } = usePlanAccess();

  return (
    <Page className={styles["fx-tone-violet"]}>
      <SectionHeader menu="branches" view="all" actions={<><Button variant="outline" onClick={() => setBranchBuyOpen(true)}><Plus size={16} aria-hidden="true" />Ek şube satın al</Button><Button asChild><Link href="/dashboard/integration"><InteractiveAnimatedIcon icon={AnimatedPlusIcon} size={16} />Konum bağla</Link></Button></>} />
      <AddonPurchaseDialog kind="branch" open={branchBuyOpen} onClose={() => setBranchBuyOpen(false)} plan={plans.find((item) => item.id === branchPlanId)} used={branchStats.length} limit={branchSub.branchLimit ?? null} />
      {branchStats.length > 1 || query || region !== "all" ? <Reveal index={2}>
        <Toolbar>
          <SearchField value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Şube veya yönetici ara" label="Şubelerde ara" />
          <UnifiedSelect value={region} onValueChange={setRegion} ariaLabel="Bölge" icon={<MapPin size={16} />} options={regionOptions()} />
        </Toolbar>
      </Reveal> : null}
      {/* Şube kartları panel dilindedir (başlık + anahtar–değer satırları); karta tıklayınca o şubenin ayrıntısı açılır. */}
      {visible.length ? (
        <motion.ul className={cn(styles.ocBranchGrid, branchStats.length === 1 && styles.singleBranch)} layout={!reducedMotion}>
          <AnimatePresence initial={false} mode="popLayout">
            {visible.map((branch, index) => (
              <motion.li key={branch.name} layout={!reducedMotion} initial={reducedMotion ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97 }} transition={{ duration: reducedMotion ? 0 : 0.26, ease: EASE_OUT, delay: reducedMotion ? 0 : index * 0.04 }}>
                <article className={styles.ocBranchCard}>
                  <header className={styles.ocBranchHead}>
                    <IconTile tone={branch.tone}><Store size={18} /></IconTile>
                    <span className={styles.ocBranchName}>
                      <h2><button type="button" className={styles.ocBranchOpen} onClick={() => setOpenName(branch.name)} aria-haspopup="dialog">{branch.name}</button></h2>
                      <small>{branchMeta(branch)}</small>
                    </span>
                    <Chip tone={branch.connected < total ? "warning" : "success"} dot>{branch.connected}/{total} platform</Chip>
                  </header>
                  <div className={styles.ocBranchBody}>
                    <KeyValueList items={[
                      { label: "Puan", value: <span className={styles.ocBranchScore}>{branch.score.toLocaleString("tr-TR", { minimumFractionDigits: 2 })}<Delta value={branch.delta} /></span> },
                      { label: "Yorum", value: branch.volume.toLocaleString("tr-TR") },
                      { label: "Yanıt süresi", value: formatMinutes(branch.responseMinutes) },
                      { label: "Memnuniyet", value: `%${branch.satisfaction}` },
                      { label: "Öne çıkan konu", value: branch.issue || "—" },
                    ]} />
                  </div>
                  <footer className={styles.ocBranchFoot} aria-hidden="true">Ayrıntıları aç <ChevronRight size={15} /></footer>
                </article>
              </motion.li>
            ))}
          </AnimatePresence>
        </motion.ul>
      ) : <EmptyState icon={<Building2 size={22} />} title="Eşleşen şube bulunamadı" description="Arama veya bölge filtresini değiştirin." />}
      <Dialog open={Boolean(opened)} onClose={() => setOpenName(null)} size="wide" icon={<Store size={20} />} title={opened?.name ?? ""} description={opened ? branchMeta(opened) : undefined}
        footer={opened ? <>
          {branchStats.length > 1 ? <Button variant="outline" asChild><Link href="/dashboard/branches/compare">Karşılaştır</Link></Button> : null}
          {opened.risk > 0 ? <Button variant="outline" asChild><Link href="/dashboard/ai/risks">Risk & Kalite</Link></Button> : null}
          <Button asChild><Link href={branchReviewsHref(opened.name)}>Yorumları aç <AnimatedArrowRightIcon size={15} duration={0.5} aria-hidden="true" /></Link></Button>
        </> : null}>
        {opened ? (
          <div className={styles.detailStack}>
            <div className={styles.ocBranchHero}>
              <span><strong>{opened.score.toLocaleString("tr-TR", { minimumFractionDigits: 2 })}</strong><small>ortalama puan</small></span>
              <Delta value={opened.delta} />
              <Sparkline points={opened.trend} tone={opened.tone} className={styles.ocBranchSpark} />
            </div>
            <KeyValueList items={[
              { label: "Yorum", value: opened.volume.toLocaleString("tr-TR") },
              { label: "Yanıt süresi", value: formatMinutes(opened.responseMinutes) },
              { label: "Memnuniyet", value: `%${opened.satisfaction}` },
              { label: "Öne çıkan konu", value: opened.issue || "—" },
              { label: "Bağlı platform", value: `${opened.connected} / ${total}` },
              ...(opened.manager ? [{ label: "Sorumlu", value: opened.manager }] : []),
            ]} />
          </div>
        ) : null}
      </Dialog>
    </Page>
  );
}

// Açık risk sayısı yalnız Risk & Kalite’de gösterilir; karşılaştırmada ölçüt değildir.
type CompareMetric = "score" | "volume" | "response" | "satisfaction" | "aiReply";

const compareMetrics: Record<CompareMetric, { label: string; higherBetter: boolean; value: (name: string) => number; format: (value: number) => string }> = {
  score: { label: "Puan", higherBetter: true, value: (name) => branchByName(name).score, format: (value) => value.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) },
  volume: { label: "Yorum", higherBetter: true, value: (name) => branchByName(name).volume, format: (value) => value.toLocaleString("tr-TR") },
  response: { label: "Yanıt süresi", higherBetter: false, value: (name) => branchByName(name).responseMinutes, format: (value) => formatMinutes(value) },
  satisfaction: { label: "Memnuniyet", higherBetter: true, value: (name) => branchByName(name).satisfaction, format: (value) => `%${value}` },
  aiReply: { label: "AI yanıt", higherBetter: true, value: (name) => branchProfiles[name].aiReplyRate, format: (value) => `%${value}` },
};

function branchByName(name: string) {
  return branchStats.find((branch) => branch.name === name) ?? branchStats[0];
}

function CompareNeedsTwo() {
  const only = branchStats[0] as (typeof branchStats)[number] | undefined;
  return (
    <Page className={styles["fx-tone-violet"]}>
      <SectionHeader menu="branches" view="compare" />
      <Reveal index={0}>
        <section className={styles.compareNeeds} aria-labelledby="compare-needs-title">
          <span className={styles.compareNeedsArt} aria-hidden="true">
            <span className={cn(styles.sideBadge, styles.sideA)}>A</span>
            <i />
            <span className={cn(styles.sideBadge, styles.sideB, styles.compareNeedsGhost)}>B</span>
          </span>
          <h2 id="compare-needs-title">Karşılaştırma için en az 2 şube gerekir</h2>
          <p>{only ? <>Şu an yalnız <strong>{only.name}</strong> var. İkinci konumu bağladığınızda şubeler burada yan yana karşılaştırılır.</> : "Şubeler, bağladığınız platform konumlarından oluşur."}</p>
          <div className={styles.buttonRow}>
            <Button variant="outline" asChild><Link href="/dashboard/branches">Şubelere dön</Link></Button>
          </div>
        </section>
      </Reveal>
    </Page>
  );
}

function BranchCompare() {
  const reducedMotion = useReducedMotion();
  const [region, setRegion] = useState("all");
  const [tags, setTags] = useState<string[]>([]);
  const [rankBy, setRankBy] = useState<CompareMetric>("score");
  // Varsayılan karşılaştırma ilk iki gerçek şubedir (bu görünüm en az iki şubeyle açılır).
  const [left, setLeft] = useState(() => branchStats[0]?.name ?? "");
  const [right, setRight] = useState(() => branchStats[1]?.name ?? branchStats[0]?.name ?? "");
  const [trendKind, setTrendKind] = useState<"score" | "volume" | "response">("score");

  const usedTags = branchTags.filter((tag) => branchStats.some((branch) => branchProfiles[branch.name]?.tags.includes(tag)));
  const regionCount = new Set(branchStats.map((branch) => branch.region)).size;
  const pool = branchStats.filter((branch) => (region === "all" || branch.region === region) && (!tags.length || tags.some((tag) => branchProfiles[branch.name].tags.includes(tag))));
  const names = pool.map((branch) => branch.name);
  const metric = compareMetrics[rankBy];
  const ranked = [...names].sort((x, y) => metric.higherBetter ? metric.value(y) - metric.value(x) : metric.value(x) - metric.value(y));
  const values = names.map(metric.value);
  const average = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
  const maxValue = Math.max(...values, 1);
  const minValue = values.length ? Math.min(...values) : 0;
  // Çubuk her zaman 0–1 aralığında: puan en düşük şubeye göre ölçeklenir (dar puan aralığında fark görünür), diğer ölçütler en yükseğe oranlanır.
  const barScale = (value: number) => Math.min(1, Math.max(0, rankBy === "score" ? (maxValue > minValue ? 0.15 + 0.85 * ((value - minValue) / (maxValue - minValue)) : 1) : value / maxValue));
  const linkTotal = platformTotal();

  const a = branchByName(left);
  const b = branchByName(right);
  const pa = branchProfiles[a.name];
  const pb = branchProfiles[b.name];
  const duel = [
    { label: "Ortalama puan", a: a.score, b: b.score, format: compareMetrics.score.format, higherBetter: true },
    { label: "Yorum hacmi (30 gün)", a: a.volume, b: b.volume, format: compareMetrics.volume.format, higherBetter: true },
    { label: "Günlük yorum", a: pa.dailyReviews, b: pb.dailyReviews, format: (value: number) => value.toLocaleString("tr-TR", { maximumFractionDigits: 1 }), higherBetter: true },
    { label: "AI yanıt oranı", a: pa.aiReplyRate, b: pb.aiReplyRate, format: (value: number) => `%${value}`, higherBetter: true },
    { label: "Ort. yanıt süresi", a: a.responseMinutes, b: b.responseMinutes, format: (value: number) => formatMinutes(value), higherBetter: false },
    { label: "Memnuniyet", a: a.satisfaction, b: b.satisfaction, format: (value: number) => `%${value}`, higherBetter: true },
    { label: "Bekleyen yorum", a: pa.pending, b: pb.pending, format: (value: number) => `${value}`, higherBetter: false },
    { label: "Çözülmeyen yorum", a: pa.unresolved, b: pb.unresolved, format: (value: number) => `${value}`, higherBetter: false },
    { label: "Aktif entegrasyon", a: a.connected, b: b.connected, format: (value: number) => `${value}/${linkTotal}`, higherBetter: true },
  ];
  const aWins = duel.filter((row) => row.higherBetter ? row.a > row.b : row.a < row.b).length;
  const bWins = duel.filter((row) => row.higherBetter ? row.b > row.a : row.b < row.a).length;
  const options = branchStats.map((branch) => ({ value: branch.name, label: branch.name }));
  const faster = a.responseMinutes <= b.responseMinutes ? a : b;
  const slower = faster === a ? b : a;
  const trendSeries = trendKind === "score" ? [a.trend, b.trend] : trendKind === "volume" ? [pa.volumeTrend, pb.volumeTrend] : [pa.responseTrend, pb.responseTrend];

  return (
    <Page className={styles["fx-tone-violet"]}>
      <SectionHeader menu="branches" view="compare" actions={<Button variant="outline" asChild><Link href="/dashboard/reports?type=branch"><InteractiveAnimatedIcon icon={AnimatedFileTextIcon} size={16} />Şube raporu</Link></Button>} />

      {regionCount > 1 || usedTags.length ? <Reveal index={0}>
        <Toolbar>
          {regionCount > 1 ? <UnifiedSelect value={region} onValueChange={setRegion} ariaLabel="Bölge" icon={<MapPin size={16} />} options={regionOptions()} /> : null}
          {usedTags.length ? <div className={styles.chipGroupInline} role="group" aria-label="Etiket filtresi">
            {usedTags.map((tag) => <ToggleChip key={tag} onClick={() => setTags((current) => current.includes(tag) ? current.filter((item) => item !== tag) : [...current, tag])} active={tags.includes(tag)} showCheck>{tag}</ToggleChip>)}
          </div> : null}
        </Toolbar>
      </Reveal> : null}

      {names.length ? (
        <>

          <Reveal index={2}>
            <Panel id="compare-ranking" title="Şube sıralaması" description={`${metric.label} ölçütüne göre; ortalama ${metric.format(Number(average.toFixed(rankBy === "score" ? 2 : 0)))}`} action={<SegmentedControl value={rankBy} onValueChange={setRankBy} ariaLabel="Sıralama ölçütü" className={styles.rankSegment} options={(Object.keys(compareMetrics) as CompareMetric[]).map((key) => ({ value: key, label: compareMetrics[key].label }))} />}>
              <ol className={styles.rankList}>
                {ranked.map((name, index) => {
                  const value = metric.value(name);
                  const profile = branchProfiles[name];
                  const aboveAverage = metric.higherBetter ? value >= average : value <= average;
                  return (
                    <motion.li key={name} layout={!reducedMotion} transition={{ duration: reducedMotion ? 0 : 0.28, ease: EASE_OUT }} className={cn((name === left || name === right) && styles.rankSelected)}>
                      <span className={styles.rankNo}>{index + 1}</span>
                      <span className={styles.rowLabel}><strong>{name}</strong><small>{[branchByName(name).region, ...profile.tags].join(" · ")}</small></span>
                      <span className={styles.rankTrack} aria-hidden="true"><motion.i className={aboveAverage ? styles.rankGood : undefined} initial={reducedMotion ? false : { scaleX: 0 }} animate={{ scaleX: barScale(value) }} transition={{ duration: reducedMotion ? 0 : 0.6, ease: EASE_OUT, delay: reducedMotion ? 0 : index * 0.05 }} /></span>
                      <span className={styles.rankValue}><b>{metric.format(value)}</b><small>{aboveAverage ? "Ortalamanın iyisi" : "Ortalamanın altı"}</small></span>
                    </motion.li>
                  );
                })}
              </ol>
            </Panel>
          </Reveal>
        </>
      ) : <EmptyState icon={<Building2 size={22} />} title="Filtreye uyan şube yok" description="Bölge veya etiket filtresini değiştirin." action={<Button variant="outline" onClick={() => { setRegion("all"); setTags([]); }}>Filtreleri temizle</Button>} />}

      <Reveal index={3}>
        <section className={styles.compareBar} aria-label="Karşılaştırılan şubeler">
          <div className={styles.compareSide}><small>A şubesi</small><UnifiedSelect value={left} onValueChange={setLeft} ariaLabel="A şubesi" icon={<span className={cn(styles.sideBadge, styles.sideA)}>A</span>} options={options.filter((option) => option.value !== right)} /></div>
          <Button type="button" variant="outline" size="icon" className={styles.swapButton} onClick={() => { setLeft(right); setRight(left); }} aria-label="A ve B şubelerinin yerini değiştir"><ArrowLeftRight size={17} aria-hidden="true" /></Button>
          <div className={styles.compareSide}><small>B şubesi</small><UnifiedSelect value={right} onValueChange={setRight} ariaLabel="B şubesi" icon={<span className={cn(styles.sideBadge, styles.sideB)}>B</span>} options={options.filter((option) => option.value !== left)} /></div>
        </section>
      </Reveal>

      <Grid columns="wide" className={styles["fx-stretch"]}>
        <Reveal index={4}>
          <Panel id="compare-metrics" title="Ölçüt karşılaştırması" description={`${duel.length} ölçüt · ${a.name} ${aWins}, ${b.name} ${bWins} ölçütte önde`}>
            <ul className={styles.duelList}>
              {duel.map((row, index) => {
                const leftWins = row.higherBetter ? row.a > row.b : row.a < row.b;
                const rightWins = row.higherBetter ? row.b > row.a : row.b < row.a;
                // Çubuklar iki şubeden büyük olana göre ölçeklenir.
                const top = Math.max(row.a, row.b);
                const scale = (value: number) => top > 0 ? value / top : 0;
                return (
                  <li key={row.label}>
                    <span className={cn(styles.duelValue, leftWins && styles.duelWin)}>{row.format(row.a)}</span>
                    <span className={styles.duelTrack}>
                      <motion.i className={cn(styles.duelLeft, leftWins && styles.duelBarWin)} initial={reducedMotion ? false : { scaleX: 0 }} animate={{ scaleX: scale(row.a) }} transition={{ duration: reducedMotion ? 0 : 0.6, ease: EASE_OUT, delay: reducedMotion ? 0 : index * 0.04 }} />
                      <small>{row.label}</small>
                      <motion.i className={cn(styles.duelRight, rightWins && styles.duelBarWinB)} initial={reducedMotion ? false : { scaleX: 0 }} animate={{ scaleX: scale(row.b) }} transition={{ duration: reducedMotion ? 0 : 0.6, ease: EASE_OUT, delay: reducedMotion ? 0 : index * 0.04 }} />
                    </span>
                    <span className={cn(styles.duelValue, rightWins && styles.duelWin)}>{row.format(row.b)}</span>
                  </li>
                );
              })}
            </ul>
          </Panel>
        </Reveal>
        <Reveal index={5}>
            <Panel id="compare-actions" title="Önerilen aksiyonlar" description="Başarılı uygulamaları diğer şubeye taşıyın.">
              <ul className={styles.actionList}>
                {slower.responseMinutes > 90 ? <li><Timer size={16} aria-hidden="true" /><span><strong>{slower.name}</strong> için yanıt hedefini 90 dk altına çekin; {faster.name} kuyruk düzeni örnek alınabilir.</span></li> : null}
                {(pa.pending + pb.pending) > 0 ? <li><MessageSquareWarning size={16} aria-hidden="true" /><span>{pa.pending + pb.pending} bekleyen yorumu AI Yanıtlar kuyruğuna alın.</span></li> : null}
                {a.connected < linkTotal || b.connected < linkTotal ? <li><Link2 size={16} aria-hidden="true" /><span>Eksik platform bağlantılarını tamamlayın ({a.connected < linkTotal ? a.name : b.name}).</span></li> : null}
                <li><ShieldCheck size={16} aria-hidden="true" /><span>{a.risk >= b.risk ? a.name : b.name} şubesindeki açık riskleri <Link href="/dashboard/ai/risks">Risk &amp; Kalite</Link>’de inceleyin.</span></li>
              </ul>
              <div className={styles.buttonRow}>
                <Button variant="outline" asChild><Link href={branchReviewsHref(slower.name)}>Yorumları aç</Link></Button>
                <Button variant="ghost" asChild><Link href="/dashboard/ai/risks">Risk & Kalite <AnimatedArrowRightIcon size={15} duration={0.5} aria-hidden="true" /></Link></Button>
              </div>
            </Panel>
        </Reveal>
      </Grid>

      <Grid columns="2" className={styles["fx-stretch"]}>
        <Reveal index={6}>
          <Panel id="compare-trend" title="Trend" description={`${trendMonths[0]}–${trendMonths[trendMonths.length - 1]} ${new Date().getFullYear()} · aylık`} action={<SegmentedControl value={trendKind} onValueChange={setTrendKind} ariaLabel="Trend ölçütü" className={styles.compactSegment} options={[{ value: "score", label: "Puan" }, { value: "volume", label: "Yorum" }, { value: "response", label: "Yanıt süresi" }]} />}>
            <CompareLineChart key={`${trendKind}-${a.name}-${b.name}`} labels={trendMonths} series={[{ name: a.name, points: trendSeries[0], side: "a" }, { name: b.name, points: trendSeries[1], side: "b" }]} format={trendKind === "score" ? (value) => value.toLocaleString("tr-TR", { minimumFractionDigits: 2 }) : trendKind === "volume" ? (value) => `${value}` : (value) => formatMinutes(value)} />
          </Panel>
        </Reveal>
        <Reveal index={7}>
          <Panel id="compare-platforms" title="Platform bazında puan" description="Bağlı olmayan platformlar boş gösterilir.">
            <DataTable
              label="Platform bazında puan karşılaştırması"
              columns={[{ key: "platform", label: "Platform", width: "minmax(110px, 1fr)" }, { key: "a", label: a.name, width: "90px", align: "end" }, { key: "b", label: b.name, width: "90px", align: "end" }, { key: "diff", label: "Fark", width: "80px", align: "end" }]}
              rows={Object.keys(pa.platformScores).map((platform) => {
                const va = pa.platformScores[platform];
                const vb = pb.platformScores[platform];
                const diff = va !== null && vb !== null ? va - vb : null;
                return { id: platform, cells: {
                  platform: <CellTitle title={platform} />,
                  a: va === null ? <span className={styles.muted}>Bağlı değil</span> : va.toLocaleString("tr-TR", { minimumFractionDigits: 2 }),
                  b: vb === null ? <span className={styles.muted}>Bağlı değil</span> : vb.toLocaleString("tr-TR", { minimumFractionDigits: 2 }),
                  diff: diff === null ? "—" : <Delta value={Number(diff.toFixed(2))} />,
                } };
              })}
            />
          </Panel>
        </Reveal>
      </Grid>

      <Grid columns="2" className={styles["fx-stretch"]}>
        {/* Risk kategorilerine göre açık risk sayıları yalnız Risk & Kalite’de gösterilir. */}
        <Reveal index={9}>
          <Panel id="compare-topics" title="Öne çıkan konular" description="Övülen ve şikâyet edilen başlıklar">
            <div className={styles.topicCompare}>
              {[{ branch: a, profile: pa, side: "a" as const }, { branch: b, profile: pb, side: "b" as const }].map(({ branch, profile, side }) => (
                <div key={branch.name}>
                  <strong><span className={cn(styles.sideBadge, side === "a" ? styles.sideA : styles.sideB)}>{side.toUpperCase()}</span>{branch.name}</strong>
                  <span className={styles.fieldHint}>Övülen</span>
                  <div className={styles.chipRow}>{profile.praise.map((topic) => <Chip key={topic} tone="success">{topic}</Chip>)}</div>
                  <span className={styles.fieldHint}>Şikâyet</span>
                  <div className={styles.chipRow}>{profile.complaints.map((topic) => <Chip key={topic} tone="danger">{topic}</Chip>)}</div>
                  <KeyValueList items={[{ label: "Öne çıkan konu", value: branch.issue }, { label: "Son yorum", value: profile.lastReview }, { label: "Şube müdürü", value: branch.manager }, { label: "Durum", value: <Chip tone={profile.status === "Aktif" ? "success" : profile.status === "Pasif" ? "neutral" : "warning"} dot>{profile.status}</Chip> }]} />
                </div>
              ))}
            </div>
          </Panel>
        </Reveal>
      </Grid>
    </Page>
  );
}

/* İki seri çizgi grafiği: çizgiler SVG'de, etiketler HTML'de (ölçeklenince bozulmaz). Açılış kırpma ile. */
function CompareLineChart({ labels, series, format }: { labels: readonly string[]; series: { name: string; points: readonly number[]; side: "a" | "b" }[]; format: (value: number) => string }) {
  const reducedMotion = useReducedMotion();
  const width = 300;
  const height = 150;
  const all = series.flatMap((item) => item.points);
  const rawMin = Math.min(...all);
  const rawMax = Math.max(...all);
  const pad = (rawMax - rawMin || 1) * 0.18;
  const min = rawMin - pad;
  const max = rawMax + pad;
  const x = (index: number) => (index / Math.max(1, labels.length - 1)) * width;
  const y = (value: number) => height - ((value - min) / (max - min)) * height;
  const ticks = [max - pad, (min + max) / 2, min + pad];
  return (
    <div className={styles.lineChart}>
      <div className={styles.lineLegend}>
        {series.map((item) => <span key={item.name}><i className={item.side === "a" ? styles.sideA : styles.sideB} aria-hidden="true" />{item.name}<b>{format(item.points[item.points.length - 1])}</b></span>)}
      </div>
      <div className={styles.linePlot} role="img" aria-label={series.map((item) => `${item.name}: ${format(item.points[0])} → ${format(item.points[item.points.length - 1])}`).join("; ")}>
        <div className={styles.lineTicks} aria-hidden="true">{ticks.map((tick) => <span key={tick} style={{ top: `${(y(tick) / height) * 100}%` }}>{format(Number(tick.toFixed(tick < 10 ? 2 : 0)))}</span>)}</div>
        <motion.svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true" initial={reducedMotion ? false : { clipPath: "inset(0 100% 0 0)" }} animate={{ clipPath: "inset(0 0% 0 0)" }} transition={reducedMotion ? { duration: 0 } : { duration: 0.9, ease: EASE_OUT }}>
          {ticks.map((tick) => <line key={tick} x1={0} x2={width} y1={y(tick)} y2={y(tick)} className={styles.lineGrid} />)}
          {series.map((item) => <path key={item.name} d={item.points.map((point, index) => `${index === 0 ? "M" : "L"}${x(index).toFixed(1)} ${y(point).toFixed(1)}`).join(" ")} className={cn(styles.linePath, item.side === "a" ? styles.linePathA : styles.linePathB)} />)}
        </motion.svg>
      </div>
      <div className={styles.lineLabels} aria-hidden="true">{labels.map((label) => <span key={label}>{label}</span>)}</div>
    </div>
  );
}

/** Şube kapsamı penceresi: Ekip listesindeki "Kapsam" düğmesiyle açılır (ayrı Kullanıcı atamaları sayfası buraya katıldı). */
function ScopeDialog({ member, onClose }: { member: TeamMember; onClose: () => void }) {
  const team = useTeam();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const allBranches = branchStats.map((branch) => branch.name);
  const covered = (branch: string) => !member.branches || member.branches.includes(branch);
  // Kapsam sunucuya yazılır (kullanıcının şube kapsamı); tüm şubeler seçiliyse "tümü" olarak saklanır.
  const toggle = async (branch: string, on: boolean) => {
    const current = member.branches ?? allBranches;
    const next = on ? [...new Set([...current, branch])] : current.filter((item) => item !== branch);
    if (!next.length) { setError("En az bir şube seçili kalmalı."); return; }
    setSaving(true);
    const result = await setMemberScope(member.id, allBranches.every((item) => next.includes(item)) ? "all" : next);
    setSaving(false);
    setError(result.ok ? "" : result.reason);
  };
  const locked = member.role === "Owner" || !team.canManage || member.id === "self" || saving;
  return (
    <Dialog open onClose={onClose} icon={<ShieldCheck size={20} />} title={`${member.name} · şube kapsamı`} description="Kullanıcı yalnız seçili şubelerin yorumlarını ve raporlarını görür. Değişiklik hemen kaydedilir."
      footer={<Button variant="outline" onClick={onClose}>Kapat</Button>}>
      <div className={styles.detailStack}>
        {branchStats.length ? branchStats.map((branch) => <div key={branch.name} className={styles.toggleRow}><span><strong>{branch.name}</strong><small>{branch.region}</small></span><Switch checked={covered(branch.name)} onCheckedChange={(on) => void toggle(branch.name, on)} label={`${branch.name} kapsamı`} disabled={locked} /></div>) : <p className={styles.note}><ShieldCheck size={14} aria-hidden="true" />Henüz şube yok; şubeler platform bağlandığında oluşur.</p>}
        {member.role === "Owner" ? <p className={styles.note}><ShieldCheck size={14} aria-hidden="true" />Sahip rolü her zaman tüm şubeleri kapsar.</p> : !team.canManage ? <p className={styles.note}><ShieldCheck size={14} aria-hidden="true" />Kapsamı yalnız Sahip ve Yönetici değiştirebilir.</p> : null}
        {error ? <p className={styles.note} role="alert"><AlertTriangle size={14} aria-hidden="true" />{error}</p> : null}
      </div>
    </Dialog>
  );
}



/* ---------------------------------------------------------------- Kullanıcılar */

// Rol çipi durum rengi taşımaz: yalnız Sahip marka tonunda, diğer roller nötr.
const roleTone: Record<string, ChipTone> = { Owner: "brand", Admin: "neutral", Manager: "neutral", Viewer: "neutral" };
/** Şube yokken "Tüm şubeler" yerine "Tüm işletme" yazılır. */
const scopeLabel = (scope: string) => (scope === "Tüm şubeler" && !branchStats.length ? "Tüm işletme" : scope);
/** Rol açıklamaları; rol adları Türkçe gösterilir, saklanan rol anahtarları değişmez. */
const ROLE_DESCRIPTIONS: Record<string, string> = {
  Owner: "Faturalandırma dahil tüm organizasyonu yönetir.",
  Admin: "Kullanıcı, şube, ayar ve entegrasyonları yönetir; faturalandırma işletme sahibindedir.",
  Manager: "Atandığı şubelerde yanıt yazar, yayınlar ve rapor oluşturur.",
  Viewer: "Atandığı kapsamı yalnız görüntüler; yanıt yazamaz ve yayınlayamaz.",
};
const statusTone: Record<string, ChipTone> = { Aktif: "success", Askıda: "warning", "Devre dışı": "neutral", "Davet bekliyor": "info" };

/** Davet bağlantısını gösterir ve panoya kopyalar (bağlantı yalnız üretildiği anda görünür). */
function InviteLink({ url }: { url: string }) {
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied("done"); } catch { setCopied("failed"); /* pano izni yoksa metin seçilebilir */ }
    window.setTimeout(() => setCopied("idle"), 1800);
  };
  return (
    <div className={styles.inviteLink}>
      <Input value={url} readOnly aria-label="Davet bağlantısı" onFocus={(event) => event.currentTarget.select()} />
      <Button variant="outline" onClick={() => void copy()}>{copied === "done" ? <Check size={16} aria-hidden="true" /> : copied === "failed" ? <CircleAlert size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}<span aria-live="polite">{copied === "done" ? "Kopyalandı" : copied === "failed" ? "Kopyalanamadı · metni seçin" : "Kopyala"}</span></Button>
    </div>
  );
}

/** Üye satırı yönetimi: rol değişikliği, askıya alma/açma ve iki adımlı kaldırma (Owner ve kendiniz hariç). */
function MemberActions({ member, roleOptions }: { member: TeamMember; roleOptions: string[] }) {
  const [busy, setBusy] = useState(false);
  const [scopeOpen, setScopeOpen] = useState(false);
  // Onay bekleyen eylem: rol değişikliği, askıya alma veya kaldırma (tek adımda tek onay).
  const [pending, setPending] = useState<null | { kind: "role"; role: string } | { kind: "suspend" } | { kind: "remove" }>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const run = async (task: () => Promise<{ ok: true } | { ok: false; reason: string }>, success: string) => {
    setBusy(true);
    setDone("");
    const result = await task();
    setBusy(false);
    setError(result.ok ? "" : result.reason);
    if (result.ok) setDone(success);
    setPending(null);
  };
  const suspended = member.status === "Askıda";
  if (pending) {
    const label = pending.kind === "role" ? `Rol ${roleLabel(pending.role)} olsun mu?` : pending.kind === "suspend" ? "Erişim askıya alınsın mı?" : "Kullanıcı ekipten kaldırılsın mı?";
    const confirmTask = pending.kind === "role"
      ? () => void run(() => changeMemberRole(member.id, pending.role), `Rol ${roleLabel(pending.role)} olarak güncellendi.`)
      : pending.kind === "suspend"
        ? () => void run(() => setMemberAccess(member.id, false), "Erişim askıya alındı.")
        : () => void run(() => removeMember(member.id), "Kullanıcı kaldırıldı.");
    return (
      <span className={styles.iconActions}>
        <small className={styles.ocConfirmText}>{label}</small>
        <Button variant="ghost" onClick={() => setPending(null)} disabled={busy}>Vazgeç</Button>
        <Button variant={pending.kind === "role" ? "default" : "destructive"} onClick={confirmTask} disabled={busy} aria-busy={busy}>{busy ? <LoaderCircle size={16} className={styles.spin} aria-hidden="true" /> : null}{pending.kind === "role" ? "Rolü değiştir" : pending.kind === "suspend" ? "Askıya al" : "Kaldırmayı onayla"}</Button>
      </span>
    );
  }
  return (
    <span className={styles.iconActions}>
      <UnifiedSelect value={member.role} onValueChange={(role) => { if (role !== member.role) { setDone(""); setPending({ kind: "role", role }); } }} ariaLabel={`${member.name} rolü`} options={roleOptions.map((role) => ({ value: role, label: roleLabel(role) }))} disabled={busy} />
      {suspended
        ? <Button variant="ghost" onClick={() => void run(() => setMemberAccess(member.id, true), "Erişim yeniden açıldı.")} disabled={busy}>Etkinleştir</Button>
        : <Button variant="ghost" onClick={() => { setDone(""); setPending({ kind: "suspend" }); }} disabled={busy}>Askıya al</Button>}
      <Button variant="ghost" onClick={() => setScopeOpen(true)} disabled={busy}>Kapsam</Button>
      <Button variant="ghost" onClick={() => { setDone(""); setPending({ kind: "remove" }); }} disabled={busy}>Kaldır</Button>
      {scopeOpen ? <ScopeDialog member={member} onClose={() => setScopeOpen(false)} /> : null}
      {error ? <small className={styles.inlineError} role="alert">{error}</small> : null}
      {done && !error ? <small className={styles.ocDoneText} role="status"><Check size={12} aria-hidden="true" />{done}</small> : null}
    </span>
  );
}

/** İzin matrisi grup ikonları: her modül kendi alanının ikonunu taşır. */
const PERMISSION_ICONS: Record<string, LucideIcon> = { "Yorumlar & yanıtlar": MessageSquare, "AI Merkezi": Sparkles, Raporlar: FileText, Yönetim: Settings2 };
function PermissionIcon({ module }: { module: string }) {
  const Icon = PERMISSION_ICONS[module] ?? Users;
  return <Icon size={14} aria-hidden="true" />;
}

function TeamUsers() {
  const reducedMotion = useReducedMotion();
  const team = useTeam();
  const members = useTeamMembers();
  const invites = useInvitations();
  const [query, setQuery] = useState("");
  const [inviting, setInviting] = useState(false);
  const [inviteLink, setInviteLink] = useState("");
  const [role, setRole] = useState("all");
  // Davetler sayfasındaki "Yeni davet" formu açık getirir (?invite=1); ikinci tıklama gerekmez.
  const searchParams = useSearchParams();
  const [inviteOpen, setInviteOpen] = useState(() => searchParams.get("invite") === "1");
  const [inviteState, setInviteState] = useState<"idle" | "sent">("idle");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("Viewer");
  const [inviteError, setInviteError] = useState("");
  // Ana sayfa fırsat kartı ?seats=1 ile ek kullanıcı penceresini açık getirir.
  const [seatOpen, setSeatOpen] = useState(() => searchParams.get("seats") === "1");
  const { plan: planId, subscription } = usePlanAccess();
  const plan = plans.find((item) => item.id === planId);
  const seatLimit = subscription.userLimit;
  const normalized = query.trim().toLocaleLowerCase("tr-TR");
  const rows = members.filter((member) => (role === "all" || member.role === role) && (!normalized || `${member.name} ${member.email}`.toLocaleLowerCase("tr-TR").includes(normalized)));
  const pending = invites.filter((invite) => invite.status === "Bekliyor").length;
  const roleOptions = ["Admin", "Manager", "Viewer"];
  const seatsLeft = seatLimit === null ? null : Math.max(0, seatLimit - members.length - pending);
  const sendInvite = async () => {
    // Paket kullanıcı sınırı: mevcut ekip + bekleyen davetler sınırı aşamaz (ek kullanıcı Abonelik'ten eklenir). Sunucu da aynı sınırı uygular.
    if (seatLimit !== null && members.length + pending >= seatLimit) { setInviteError(`${plan?.name ?? "Paketiniz"} en fazla ${seatLimit} kullanıcı içerir. Ek kullanıcı için Abonelik > Abonelik değişiklikleri'ni kullanın.`); return; }
    setInviting(true);
    const result = await addInvitation({ email: inviteEmail, role: inviteRole });
    setInviting(false);
    if (!result.ok) { setInviteError(result.reason); return; }
    setInviteError("");
    setInviteEmail("");
    setInviteLink(result.path ? inviteUrl(result.path) : "");
    setInviteState("sent");
  };

  return (
    <Page className={styles["fx-tone-slate"]}>
      <SectionHeader menu="team" view="users" actions={<><Button variant="outline" onClick={() => setSeatOpen(true)}><Plus size={16} aria-hidden="true" />Ek kullanıcı satın al</Button><Button onClick={() => { setInviteOpen((open) => !open); setInviteState("idle"); setInviteError(""); }} aria-expanded={inviteOpen}><InteractiveAnimatedIcon icon={inviteOpen ? AnimatedXIcon : AnimatedUserPlusIcon} size={16} />{inviteOpen ? "Daveti kapat" : "Kullanıcı davet et"}</Button></>} />
      <AddonPurchaseDialog kind="seat" open={seatOpen} onClose={() => setSeatOpen(false)} plan={plan} used={members.length + pending} limit={seatLimit} />
      <AnimatePresence initial={false}>
        {inviteOpen ? (
          <motion.div key="invite" className={styles.collapse} initial={reducedMotion ? false : { height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={reducedMotion ? { opacity: 0 } : { height: 0, opacity: 0 }} transition={{ duration: 0.26, ease: EASE_OUT }}>
            <Panel id="invite-form" title="Yeni davet" description="Davet 7 gün geçerlidir; bekleyen davetler bu sayfanın altında listelenir." tone="violet">
              {inviteState === "sent" ? (
                <motion.div className={styles.detailStack} initial={reducedMotion ? false : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} role="status">
                  <p className={styles.successLine}><Check size={16} aria-hidden="true" />Davet oluşturuldu. <a href="#invitations" className={styles.textLink}>Bekleyen davetleri gör</a></p>
                  {inviteLink ? <><p className={styles.note}><Link2 size={14} aria-hidden="true" />Bu tek kullanımlık bağlantıyı davet ettiğiniz kişiyle paylaşın; bir daha gösterilmez (gerekirse bekleyen davetlerden yeni bağlantı üretilir).</p><InviteLink url={inviteLink} /></> : null}
                  <div className={styles.buttonRow}><Button variant="outline" onClick={() => { setInviteState("idle"); setInviteLink(""); }}>Başka davet oluştur</Button></div>
                </motion.div>
              ) : (
                <div className={styles.inviteGrid}>
                  <div className={styles.field}><label htmlFor="field-e-posta" className={styles.fieldLabel}>E-posta</label><Input id="field-e-posta" type="email" value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} placeholder="ad@şirket.com" aria-invalid={Boolean(inviteError)} aria-describedby={inviteError ? "invite-error" : undefined} /></div>
                  <div className={styles.field}><span className={styles.fieldLabel}>Rol</span><UnifiedSelect value={inviteRole} onValueChange={setInviteRole} ariaLabel="Rol" options={roleOptions.map((value) => ({ value, label: roleLabel(value) }))} /></div>
                  <Button onClick={() => void sendInvite()} disabled={!inviteEmail.trim() || inviting || !team.canManage}>{inviting ? <LoaderCircle size={16} className={styles.spin} aria-hidden="true" /> : <InteractiveAnimatedIcon icon={AnimatedSendIcon} size={16} />}Davet oluştur</Button>
                  {team.loaded && !team.canManage ? <p className={styles.note}><ShieldCheck size={14} aria-hidden="true" />Davet ve ekip yönetimi yalnız Sahip ve Yönetici rolündedir.</p> : null}
                  {inviteError ? <p id="invite-error" className={styles.note} role="alert"><AlertTriangle size={14} aria-hidden="true" />{inviteError}</p> : null}
                </div>
              )}
            </Panel>
          </motion.div>
        ) : null}
      </AnimatePresence>
      <Reveal index={3}>
        <Panel id="team-users" description={rows.length !== members.length ? `${rows.length} kullanıcı eşleşti` : seatsLeft === null ? `${members.length} kullanıcı · sınırsız koltuk` : `${members.length + pending} / ${seatLimit} koltuk kullanımda${seatsLeft ? ` · ${seatsLeft} davet hakkı` : " · sınıra ulaşıldı"}`}>
          <Toolbar>
            <SearchField value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Ad veya e-posta ara" label="Kullanıcılarda ara" />
            <SegmentedControl value={role} onValueChange={setRole} ariaLabel="Rol" options={[{ value: "all", label: "Tümü" }, ...["Owner", "Admin", "Manager", "Viewer"].map((value) => ({ value, label: roleLabel(value) }))]} className={styles.compactSegment} />
          </Toolbar>
          <DataTable
            label="Kullanıcılar"
            columns={[{ key: "name", label: "Kullanıcı", width: "minmax(200px, 1.6fr)" }, { key: "role", label: "Rol", width: "100px" }, { key: "scope", label: "Kapsam", width: "minmax(110px, 1fr)", hideOnMobile: true }, { key: "status", label: "Durum", width: "110px" }, { key: "last", label: "Son etkinlik", width: "110px", align: "end", hideOnMobile: true }, ...(team.canManage ? [{ key: "actions", label: "Yönet", width: "minmax(250px, 1.4fr)", align: "end" as const }] : [])]}
            rows={rows.map((member) => ({ id: member.id, cells: { name: <CellTitle leading={<UserAvatar name={member.name} email={member.email} src={member.avatar} className={styles.rowAvatar} />} title={member.you ? `${member.name} (siz)` : member.name} meta={member.email} />, role: <Chip tone={roleTone[member.role] ?? "neutral"}>{roleLabel(member.role)}</Chip>, scope: scopeLabel(member.scope), status: <Chip tone={statusTone[member.status]} dot>{member.status}</Chip>, last: <span className={styles.muted}>{member.lastActive}</span>, actions: member.role === "Owner" || member.you ? <span className="sr-only">{member.role === "Owner" ? "Sahip rolü değiştirilemez" : "Kendi hesabınız burada yönetilmez"}</span> : <MemberActions member={member} roleOptions={roleOptions} /> } }))}
          />
        </Panel>
      </Reveal>
      <PendingInvites />
      <Roles />
    </Page>
  );
}

/** Bekleyen davetler: ayrı sayfa yerine Ekip listesinin altında, yalnız davet varken görünür (yeniden gönder / iptal). */
function PendingInvites() {
  const team = useTeam();
  const invites = useInvitations();
  const [now] = useState(() => Date.now());
  // Yeniden gönderilen davetin yeni bağlantısı (eski bağlantı geçersiz olur).
  const [links, setLinks] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const resend = async (userId: string) => {
    setBusy(userId);
    const result = await resendInvitation(userId);
    setBusy(null);
    if (!result.ok) { setError(result.reason); return; }
    setError("");
    if (result.path) setLinks((current) => ({ ...current, [userId]: inviteUrl(result.path!) }));
  };
  const [revoking, setRevoking] = useState<string[]>([]);
  const revokeTimers = useRef(new Map<string, number>());
  const revoke = async (userId: string) => {
    revokeTimers.current.delete(userId);
    setBusy(userId);
    const result = await revokeInvitation(userId);
    setBusy(null);
    setRevoking((current) => current.filter((id) => id !== userId));
    setError(result.ok ? "" : result.reason);
  };
  // İptal 5 sn bekletilir; bu sürede "Geri al" ile vazgeçilebilir.
  const scheduleRevoke = (userId: string) => {
    setRevoking((current) => [...current, userId]);
    revokeTimers.current.set(userId, window.setTimeout(() => void revoke(userId), 5000));
  };
  const undoRevoke = (userId: string) => {
    window.clearTimeout(revokeTimers.current.get(userId));
    revokeTimers.current.delete(userId);
    setRevoking((current) => current.filter((id) => id !== userId));
  };
  const inviteTone: Record<string, ChipTone> = { Bekliyor: "warning", "Süresi doldu": "danger", "Kabul edildi": "success" };
  const sentLabel = (iso: string) => new Date(iso).toLocaleDateString("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  // Süre yalnız bekleyen davette anlamlıdır; dolmuş veya kabul edilmiş davetin durumu zaten Durum çipinde yazar.
  const expiresLabel = (iso: string, status: string) => { const days = Math.ceil((Date.parse(iso) - now) / 86_400_000); return status === "Bekliyor" && days > 0 ? `${days} gün kaldı` : "—"; };
  if (!invites.length) return null;
  return (
      <Reveal index={4}>
        <Panel id="invitations" title="Bekleyen davetler" description="Davetler 7 gün geçerlidir; yeniden gönderebilir veya iptal edebilirsiniz.">
          {invites.length ? (
            <DataTable
              label="Davetler"
              columns={[{ key: "email", label: "E-posta", width: "minmax(200px, 1.5fr)" }, { key: "role", label: "Rol & kapsam", width: "minmax(130px, 1fr)", hideOnMobile: true }, { key: "status", label: "Durum", width: "120px" }, { key: "expires", label: "Süre", width: "110px", hideOnMobile: true }, { key: "actions", label: <span className="sr-only">İşlemler</span>, width: "minmax(220px, 1.6fr)", align: "end" }]}
              rows={invites.map((invite) => {
                const status = invite.status;
                return { id: invite.userId, cells: {
                  email: <CellTitle leading={<IconTile tone="slate" size="sm"><AnimatedMailIcon size={15} isAnimated={false} /></IconTile>} title={invite.email} meta={`${invite.invitedBy} · ${sentLabel(invite.sentAt)}`} />,
                  role: `${roleLabel(invite.role)} · ${scopeLabel(invite.scope)}`,
                  status: <Chip tone={inviteTone[status]} dot>{status}</Chip>,
                  expires: <span className={styles.muted}>{expiresLabel(invite.expiresAt, status)}</span>,
                  actions: team.canManage ? (revoking.includes(invite.userId) ? (
                    <span className={styles.iconActions} role="status">
                      <small className={styles.ocConfirmText}>{busy === invite.userId ? "Davet iptal ediliyor…" : "Davet 5 sn içinde iptal edilecek."}</small>
                      <Button variant="outline" onClick={() => undoRevoke(invite.userId)} disabled={busy === invite.userId}>Geri al</Button>
                    </span>
                  ) : <span className={styles.iconActions}>
                    {links[invite.userId] ? <InviteLink url={links[invite.userId]} /> : <Button variant="ghost" onClick={() => void resend(invite.userId)} disabled={busy === invite.userId}>{busy === invite.userId ? <LoaderCircle size={16} className={styles.spin} aria-hidden="true" /> : <InteractiveAnimatedIcon icon={AnimatedLinkIcon} size={16} />}Yeni bağlantı</Button>}
                    <Button variant="ghost" aria-label={`${invite.email} davetini iptal et`} onClick={() => scheduleRevoke(invite.userId)} disabled={busy === invite.userId}>Daveti iptal et</Button>
                  </span>) : null,
                } };
              })}
            />
          ) : null}
          {error ? <p className={styles.note} role="alert"><AlertTriangle size={14} aria-hidden="true" />{error}</p> : null}
        </Panel>
      </Reveal>
  );
}

function Roles() {
  const reducedMotion = useReducedMotion();
  const members = useTeamMembers();
  const team = useTeam();
  // Kartlardaki izin sayısı işletmenin geçerli izin setinden (düzenlenmişse o, değilse varsayılan matris) gelir.
  const effective = withRoleOverrides([], team.rolePermissions);
  const countFor = (name: string) => permissionsFor(name, effective).length;
  // Panel kaydırma kabında olduğu için #bağlantı yerine matrise doğrudan kaydırılır; odak matris başlığına taşınır.
  const showMatrix = () => {
    const heading = document.getElementById("permission-matrix-title");
    if (!heading) return;
    // Önce odak (kaydırmasız), sonra kaydırma: odak değişimi yumuşak kaydırmayı yarıda kesmesin.
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    heading.closest("section")?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
  };
  return (
    <section id="roles" className={styles.ocRolesSection} aria-labelledby="roles-title">
      <header className={styles.ocRolesHead}>
        <div><h2 id="roles-title">Roller ve izinler</h2><p>Ekibinizdeki görevleri ve erişim kapsamlarını karşılaştırın.</p></div>
        <Button variant="outline" onClick={showMatrix}>İzin matrisine git <AnimatedArrowRightIcon size={15} duration={0.5} aria-hidden="true" /></Button>
      </header>
      <ul className={styles.roleSummary}>
        {roles.map((role) => {
          const assigned = members.filter((member) => member.role === role.name);
          const edited = role.name !== "Owner" && Boolean(team.rolePermissions[role.name as EditableRole]);
          return (
            <li key={role.name}>
              <div><strong>{roleLabel(role.name)}</strong>{edited && <Chip tone="neutral">Düzenlendi</Chip>}</div>
              <p>{ROLE_DESCRIPTIONS[role.name] ?? role.description}</p>
              <div>
                {assigned.length > 0 && <span className={styles.avatarStack}>{assigned.slice(0, 3).map((member) => <UserAvatar key={member.id} name={member.name} email={member.email} src={member.avatar} className={styles.stackAvatar} />)}</span>}
                {assigned.length} kullanıcı
              </div>
              <span>{countFor(role.name)} izin</span>
            </li>
          );
        })}
      </ul>
      <PermissionMatrix />
    </section>
  );
}

/** Hazır rollerin izin matrisi: Owner, Admin/Manager/Viewer izinlerini işletmeye özel düzenler (ücretsiz deneme dışındaki paketler); diğerleri salt okur. */
function PermissionMatrix() {
  const roleNames = ["Owner", ...EDITABLE_ROLES] as const;
  const team = useTeam();
  const { can } = usePlanAccess();
  const editable = team.myRole === "Owner" && can("team.permissions");
  const saved = (role: EditableRole) => team.rolePermissions[role] ?? builtinPermissions(role);
  const [draft, setDraft] = useState<RolePermissions | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const current = (role: EditableRole) => draft?.[role] ?? saved(role);
  const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((item) => b.includes(item));
  const dirty = Boolean(draft) && EDITABLE_ROLES.some((role) => !same(current(role), saved(role)));
  const customized = EDITABLE_ROLES.some((role) => team.rolePermissions[role]);
  const toggle = (role: EditableRole, permission: string) => {
    const list = current(role);
    setDraft({ ...draft, [role]: list.includes(permission) ? list.filter((item) => item !== permission) : [...list, permission] });
    setMessage(null);
  };
  const persist = async (next: RolePermissions, done: string) => {
    setBusy(true);
    const result = await saveRolePermissions(next);
    setBusy(false);
    if (!result.ok) { setMessage({ tone: "error", text: result.reason }); return; }
    setDraft(null);
    setMessage({ tone: "ok", text: done });
  };
  // Yalnız varsayılandan farklı roller saklanır; varsayılana eşit rol matrisi izlemeye devam eder.
  const save = () => {
    const next: RolePermissions = {};
    for (const role of EDITABLE_ROLES) if (!same(current(role), builtinPermissions(role))) next[role] = current(role);
    void persist(next, "İzinler kaydedildi; bu rollerdeki kullanıcıların sonraki işlemleri yeni izinlerle denetlenir.");
  };
  return (
      <Reveal index={4}>
        <Panel id="permission-matrix" className={styles.ocScrollTarget} title="İzin matrisi"
          description={editable ? "Yönetici, Müdür ve İzleyici rollerinin izinlerini işletmenize göre açıp kapatın. Sahip tüm izinlere sahiptir; görüntüleme her rolde açık kalır. Kaydettiğiniz izinler her işlemde sunucuda denetlenir." : "Hazır rollerin izinleri; her işlem sunucuda bu matrise göre denetlenir. Sahip tüm izinlere sahiptir. İzinleri yalnız işletme sahibi değiştirebilir."}
          action={editable && customized ? <Button variant="ghost" disabled={busy} onClick={() => void persist({}, "Hazır rollerin varsayılan izinlerine dönüldü.")}>Varsayılana dön</Button> : undefined}>
          {editable ? null : <PlanLockNote feature="team.permissions" />}
          {message ? <p className={styles.note} role={message.tone === "error" ? "alert" : "status"}>{message.tone === "error" ? <AlertTriangle size={14} aria-hidden="true" /> : <Check size={14} aria-hidden="true" />}{message.text}</p> : null}
          <div className={styles.matrix} role="table" aria-label="İzin matrisi">
            <div role="row" className={styles.matrixHead}><span role="columnheader">İşlem</span>{roleNames.map((name) => <span role="columnheader" key={name} className={name === "Owner" ? styles.ocMatrixLockedHead : undefined}>{name === "Owner" ? <Lock size={12} aria-hidden="true" /> : null}{roleLabel(name)}{name === "Owner" ? <span className="sr-only"> (değiştirilemez)</span> : null}</span>)}</div>
            {permissionModules.map((module) => (
              <div key={module.module} role="rowgroup">
                <div role="row" className={styles.matrixGroup}><span role="rowheader"><PermissionIcon module={module.module} />{module.module}</span></div>
                {module.actions.map((action) => {
                  const permission = `${module.module} · ${action.label}`;
                  return (
                    <div role="row" key={action.label} className={styles.matrixRow}>
                      <span role="rowheader">{action.label}</span>
                      {roleNames.map((name) => {
                        const on = name === "Owner" || current(name).includes(permission);
                        const label = `${roleLabel(name)} · ${action.label}: ${on ? "izinli" : "izin yok"}`;
                        // Sahip sütunu ve görüntüleme izni sabittir: kimse işletmede görüntüleme dışı bırakılamaz.
                        const fixed = name === "Owner" || permission === PERMISSION.view;
                        return (
                          <span role="cell" key={name}>
                            {fixed
                              ? <span className={styles.ocPermLocked} role="img" aria-label={name === "Owner" ? "Sahip · her zaman açık" : `${roleLabel(name)} · ${action.label}: her zaman açık`}><Check size={16} aria-hidden="true" /></span>
                              : editable
                                ? <Checkbox checked={on} onCheckedChange={() => toggle(name as EditableRole, permission)} aria-label={label} disabled={busy} className={styles.ocPermCheck} />
                                : <span className={cn(styles.ocPermStatic, on && styles.ocPermStaticOn)} role="img" aria-label={label}>{on ? <Check size={12} aria-hidden="true" /> : <Minus size={12} aria-hidden="true" />}</span>}
                          </span>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          <SaveBar open={dirty} busy={busy} message="İzin matrisinde kaydedilmemiş değişiklikler var." onDiscard={() => { setDraft(null); setMessage(null); }} onSave={save} />
        </Panel>
      </Reveal>
  );
}

/* --------------------------------------------------------------- Entegrasyon */

const integrationTone: Record<string, ChipTone> = { "Bağlı": "success", "Hata": "danger", "Kullanılabilir": "neutral", "Planlanan": "warning" };

/** Bağlantı penceresi: şube ve platform kimliği; OAuth platformunda izin ekranına, form platformunda doğrudan bağlanır. */
function ConnectDialog({ provider, name, open, onClose, onConnected }: { provider: IntegrationProvider; name: string; open: boolean; onClose: () => void; onConnected: (text: string) => void }) {
  const [branch, setBranch] = useState(provider.connection?.branch ?? branchStats[0]?.name ?? "Merkez");
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const missing = provider.fields.some((field) => !values[field.key]?.trim()) || !branch.trim();
  // Sade pencere: başlıkta platform logosu; tek şube (Merkez) varken şube alanı gösterilmez, yorumlar merkeze yazılır.
  const brand = brandForName(name);
  const askBranch = !provider.outbound && branchStats.length > 1;
  const submit = async () => {
    if (missing || busy) return;
    setBusy(true);
    setError("");
    try {
      if (provider.auth === "oauth") {
        const { url } = await startIntegrationOAuth(provider.provider, { branch: branch.trim(), ...values });
        window.location.assign(url);
        return;
      }
      const result = await connectIntegration(provider.provider, { branch: branch.trim(), ...values });
      onConnected(provider.outbound ? `${name} bağlandı; deneme mesajı gönderildi. Olaylar artık ${name}'e iletilecek.` : `${name} bağlandı (${result.account}). ${result.added ? `${result.added.toLocaleString("tr-TR")} yorum aktarıldı${result.queued ? `, ${result.queued} yorum AI kuyruğunda` : ""}.` : "Henüz yeni yorum yok; yorumlar 30 dakikada bir eşitlenir."}`);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Bağlantı kurulamadı.");
    } finally {
      setBusy(false);
    }
  };
  const replyNote = provider.outbound ? (provider.provider === "slack" ? "Düşük puanlı ve riskli yorumlar, bağlantı hataları ve AI hakkı uyarıları kanala gönderilir; e-posta bildirim kurallarından bağımsızdır." : "Yeni yorumlar, düşük puan, riskli yorum, taslak hazır, yayın ve hata olayları Zap'ınıza JSON olarak gönderilir.") : provider.provider === "googleplay" ? "Onayladığınız yanıtlar doğrudan Google Play’de yayımlanır; Google Play yanıtları en fazla 350 karakter olabilir." : provider.replies === "api" ? "Onayladığınız yanıtlar doğrudan platformda yayımlanır." : provider.replies === "moderated" ? "Yanıtlar platforma gönderilir ve platformun onayından sonra görünür (48 saate kadar sürebilir)." : "Platform yanıt API'si sunmuyor: yanıtı Qualytiq'te hazırlar, tek tıkla kopyalayıp platformda yayınlarsınız.";
  return (
    <Dialog open={open} onClose={onClose} onSubmit={() => void submit()} icon={brand ? <BrandLogo brand={brand} size={22} /> : <Plug size={20} />} title={`${name} bağla`}
      description={provider.outbound ? `Qualytiq seçili olayları ${name} adresinize gönderir; bağlarken bir deneme mesajı yollanır. Adres şifreli saklanır ve bir daha gösterilmez.` : provider.auth === "oauth" ? `${name} hesabınızla giriş yapıp Qualytiq'e yorumları okuma ve yanıtlama izni verirsiniz; ardından bu sayfaya dönersiniz.` : provider.fields.some((field) => field.secret) ? `Qualytiq, ${name} hesabınızın API anahtarıyla yorumları okur${provider.replies === "manual" ? "" : " ve onayladığınız yanıtları yayınlar"}. Anahtar şifreli saklanır ve bir daha gösterilmez.` : `Qualytiq, ${name} iş ortağı erişimiyle yorumlarınızı okur. Aşağıdaki kimliği girin.`}
      footer={<><Button type="button" variant="ghost" onClick={onClose}>Vazgeç</Button><Button type="submit" disabled={missing || busy}>{busy ? <LoaderCircle size={16} className={styles.spin} aria-hidden="true" /> : null}{busy ? "Bağlanıyor…" : provider.auth === "oauth" ? `${name} ile devam et` : "Bağla"}</Button></>}>
      {!askBranch ? null : <div className={styles.field}>
        <label className={styles.fieldLabel} htmlFor="connect-branch">Şube</label>
        <Input id="connect-branch" value={branch} onChange={(event) => setBranch(event.target.value)} list="connect-branches" maxLength={80} />
        <datalist id="connect-branches">{branchStats.map((item) => <option key={item.name} value={item.name} />)}</datalist>
        <span className={styles.fieldHint}>Bu hesaptan gelen yorumlar bu şubeye yazılır{provider.provider === "google" ? "; birden çok konum varsa her konum kendi adıyla gelir, Yönet'ten eşleştirebilirsiniz" : ""}.</span>
      </div>}
      {provider.fields.map((field) => (
        <div key={field.key} className={styles.field}>
          <label className={styles.fieldLabel} htmlFor={`connect-${field.key}`}>{field.label}</label>
          {field.multiline
            ? <Textarea id={`connect-${field.key}`} className={styles.secretField} value={values[field.key] ?? ""} onChange={(event) => { setValues((current) => ({ ...current, [field.key]: event.target.value })); setError(""); }} maxLength={field.maxLength ?? 300} rows={5} autoComplete="off" spellCheck={false} />
            : <Input id={`connect-${field.key}`} value={values[field.key] ?? ""} onChange={(event) => { setValues((current) => ({ ...current, [field.key]: event.target.value })); setError(""); }} maxLength={field.maxLength ?? 300} type={field.secret ? "password" : "text"} autoComplete={field.secret ? "new-password" : "off"} spellCheck={false} />}
          <span className={styles.fieldHint}>{field.hint}</span>
        </div>
      ))}
      <p className={styles.connectNote}><ShieldCheck size={14} aria-hidden="true" />{replyNote}</p>
      {error ? <p className={styles.saveError} role="alert"><AlertTriangle size={14} aria-hidden="true" />{error}</p> : null}
    </Dialog>
  );
}

/** Google konumları ve şube eşlemesi (Yönet paneli). */
function LocationMapping({ provider, onSaved }: { provider: IntegrationProvider; onSaved: (text: string) => void }) {
  const [rows, setRows] = useState(provider.connection?.locations ?? []);
  const [branch, setBranch] = useState(provider.connection?.branch ?? "");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      await updateIntegration(provider.provider, rows.length ? { locations: rows } : { branch });
      onSaved("Şube eşlemesi kaydedildi; sonraki eşitlemeden itibaren uygulanır.");
    } catch (failure) {
      onSaved(failure instanceof Error ? `Kaydedilemedi: ${failure.message}` : "Kaydedilemedi.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={styles.detailStack}>
      {rows.length ? rows.map((row, index) => (
        <div key={row.name} className={styles.field}>
          <label className={styles.fieldLabel} htmlFor={`loc-${index}`}>{row.title}</label>
          <div className={styles.buttonRow}>
            <Input id={`loc-${index}`} value={row.branch} maxLength={80} list="connect-branches" onChange={(event) => setRows((current) => current.map((item, i) => (i === index ? { ...item, branch: event.target.value } : item)))} />
            <Switch checked={row.enabled} label={`${row.title} eşitlensin`} onCheckedChange={(checked) => setRows((current) => current.map((item, i) => (i === index ? { ...item, enabled: checked } : item)))} />
          </div>
        </div>
      )) : (
        <div className={styles.field}>
          <label className={styles.fieldLabel} htmlFor="conn-branch">Şube</label>
          <Input id="conn-branch" value={branch} maxLength={80} list="connect-branches" onChange={(event) => setBranch(event.target.value)} />
        </div>
      )}
      <datalist id="connect-branches">{branchStats.map((item) => <option key={item.name} value={item.name} />)}</datalist>
      <div className={styles.buttonRow}><Button variant="outline" onClick={() => void save()} disabled={busy}>{busy ? "Kaydediliyor…" : "Eşlemeyi kaydet"}</Button></div>
    </div>
  );
}

const CONNECT_ERRORS: Record<string, string> = { state: "Bağlantı isteğinin süresi doldu; yeniden deneyin.", provider: "Bilinmeyen platform.", denied: "İzin verilmedi; bağlantı kurulmadı.", access_denied: "İzin verilmedi; bağlantı kurulmadı." };

function IntegrationCatalog() {
  const reducedMotion = useReducedMotion();
  const searchParams = useSearchParams();
  const [filter, setFilter] = useState("all");
  const [platformQuery, setPlatformQuery] = useState("");
  // Durum her çizimde canlı veriden okunur; yalnız bu ekranda yapılan değişiklikler üstüne yazılır.
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  // Talep edilen (otomatik bağlantısı olmayan) platformlar sunucudaki açık destek taleplerinden okunur.
  const [requested, setRequested] = useState<string[]>([]);
  const [catalog, setCatalog] = useState<IntegrationProvider[] | null>(null);
  // Kart ya hemen bağlanabilir ya Yakında'dır: sunucuda anahtarı tanımlı olmayan "Kullanılabilir" servis Yakında'ya düşer.
  const ready = (id: string) => !catalog || Boolean(catalog.find((entry) => entry.provider === id)?.configured);
  const statuses: Record<string, string> = { ...Object.fromEntries(integrations.map((item) => [item.id, item.status === "Kullanılabilir" && !ready(item.id) ? "Planlanan" : item.status])), ...overrides };
  const [connecting, setConnecting] = useState<string | null>(null);
  const [actMessage, setActMessage] = useState<ActNotice | null>(() => {
    const connected = searchParams.get("connected");
    const failed = searchParams.get("error");
    const name = integrations.find((item) => item.id === (connected ?? searchParams.get("provider")))?.name ?? "Platform";
    if (connected) return { tone: "success", text: `${name} bağlandı. Yorumlar aktarılıyor; birkaç dakika içinde Yorumlar'da görünür.` };
    if (failed) return { tone: "danger", text: `${name} bağlanamadı: ${CONNECT_ERRORS[failed] ?? failed}` };
    return null;
  });
  const [managed, setManaged] = useState<string | null>(null);
  const refresh = useRefreshState();
  const [syncing, setSyncing] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const loadCatalog = () => listIntegrations().then(setCatalog).catch(() => setCatalog([]));
  useEffect(() => {
    void loadCatalog();
    void listTickets().then((tickets) => setRequested(integrations.filter((item) => tickets.some((ticket) => ticket.subject === `Entegrasyon bağlantısı: ${item.name}` && (ticket.status === "open" || ticket.status === "pending"))).map((item) => item.id))).catch(() => undefined);
  }, []);
  const serverOf = (id: string) => catalog?.find((entry) => entry.provider === id);
  const term = platformQuery.trim().toLowerCase();
  const visible = integrations.filter((item) =>
    (filter === "all" || statuses[item.id] === filter || (filter === "Bağlı" && statuses[item.id] === "Hata")) &&
    (!term || item.name.toLowerCase().includes(term) || item.id.toLowerCase().includes(term))
  );
  // Otomatik bağlantısı olan platformlar bağlantı penceresini açar; olmayanlar (veya sunucuda anahtarı tanımlı değilse) talep olarak /admin'e düşer.
  const act = async (id: string) => {
    const item = integrations.find((entry) => entry.id === id);
    if (!item) return;
    if (serverOf(id)?.configured) { setConnecting(id); return; }
    setBusy(id);
    setActMessage(null);
    try {
      await createTicket({ subject: `Entegrasyon bağlantısı: ${item.name}`, category: "integration", priority: "normal", body: `${item.name} hesabımızın Qualytiq'e bağlanmasını (${statuses[id] === "Hata" ? "yetki yenileme" : "ilk kurulum"}) talep ediyoruz.` });
      setRequested((current) => Array.from(new Set([...current, id])));
      setActMessage({ tone: "success", text: `${item.name} bağlantı talebiniz alındı. Durumu Hesabım > Destek taleplerim'den izleyebilirsiniz.` });
    } catch (error) {
      setActMessage({ tone: "danger", text: error instanceof Error ? error.message : "Talep gönderilemedi." });
    } finally {
      setBusy(null);
    }
  };
  const syncNow = async (id: string) => {
    setSyncing(true);
    try {
      const result = await syncIntegration(id);
      setActMessage({ tone: "success", text: result.added ? `${result.added.toLocaleString("tr-TR")} yeni yorum aktarıldı.` : `Eşitlendi; yeni yorum yok (${result.fetched.toLocaleString("tr-TR")} yorum kontrol edildi).` });
      void loadCatalog();
    } catch (error) {
      setActMessage({ tone: "danger", text: error instanceof Error ? error.message : "Eşitlenemedi." });
    } finally {
      setSyncing(false);
    }
  };
  const managedItem = integrations.find((item) => item.id === managed);
  const managedDetail = managed ? integrationDetails[managed] : undefined;
  const managedServer = managed ? serverOf(managed) : undefined;
  const connectingItem = integrations.find((item) => item.id === connecting);
  const connectingServer = connecting ? serverOf(connecting) : undefined;
  const broken = integrations.filter((item) => statuses[item.id] === "Hata").map((item) => item.name);
  const openManage = (id: string) => { setManaged(id); setConfirmRemove(false); window.requestAnimationFrame(() => document.getElementById("integration-manage")?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "nearest" })); };
  // Kart tek yerde tanımlanır; iki bölüm (entegre / yakında) aynı kartı kullanır.
  const renderCard = (item: (typeof integrations)[number], index: number) => {
          const status = statuses[item.id];
          const detail = integrationDetails[item.id];
          const brand = brandForName(item.name);
          const server = serverOf(item.id);
          const self = Boolean(server?.configured);
          return (
            <motion.li key={item.id} layout={!reducedMotion} initial={reducedMotion ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97 }} transition={{ duration: reducedMotion ? 0 : 0.26, ease: EASE_OUT, delay: reducedMotion ? 0 : index * 0.03 }}>
              <article className={cn(styles.card, status === "Hata" && styles.cardAlert, managed === item.id && styles.cardActive)}>
                <header className={styles.cardHead}>{brand ? <span className={styles.logoTile}><BrandLogo brand={brand} size={22} /></span> : <IconTile tone={status === "Hata" ? "coral" : "violet"} semantic>{item.category === "Yorum kaynağı" ? <Globe2 size={19} /> : <AnimatedLinkIcon size={19} isAnimated={false} />}</IconTile>}{status === "Kullanılabilir" ? null : <Chip tone={integrationTone[status]} dot>{status === "Planlanan" ? "Yakında" : status}</Chip>}</header>
                <h3 className={styles.cardTitle}>{item.name}</h3>
                <p className={styles.cardText}>{item.description}</p>
                {/* Bağlı olmayan kartlarda her kartta aynı olan kategori/bağlanma satırı gösterilmez (tekrar eden yazı); yalnız bağlı kartta durum özeti kalır. */}
                {status === "Bağlı" || status === "Hata" ? <p className={styles.ocCardMeta}>{detail ? detail.phase : item.status !== "Bağlı" ? "Az önce bağlandı" : item.category}</p> : null}
                {detail && (status === "Bağlı" || status === "Hata") ? <KeyValueList className={styles.cardFacts} items={[{ label: item.category === "Yorum kaynağı" ? "Aktarılan" : "Gönderilen", value: detail.account }, { label: item.category === "Yorum kaynağı" ? "Son senkronizasyon" : "Son gönderim", value: detail.lastSync }]} /> : null}
                <footer className={styles.cardFoot}>
                  {status === "Bağlı" || (status === "Hata" && detail) ? <Button variant={status === "Hata" ? "default" : "ghost"} onClick={() => openManage(item.id)} aria-expanded={managed === item.id} aria-controls="integration-manage">{status === "Hata" ? "İncele" : "Yönet"}</Button> : status === "Planlanan" ? <Button variant="ghost" disabled>Yakında</Button> : !self && requested.includes(item.id) ? <Chip tone="info" dot>Talep edildi</Chip> : <Button variant="outline" onClick={() => void act(item.id)} disabled={busy === item.id || !catalog}>{busy === item.id ? <LoaderCircle size={16} className={styles.spin} aria-hidden="true" /> : <InteractiveAnimatedIcon icon={AnimatedLinkIcon} size={16} />}{busy === item.id ? "Gönderiliyor…" : self ? "Bağla" : "Bağlantı talep et"}</Button>}
                </footer>
              </article>
            </motion.li>
          );
  };
  const groups = [
    { key: "connected", title: "Bağlı platformlar", hint: "Yorumları aktarılan veya olay gönderilen servisler.", items: visible.filter((item) => statuses[item.id] === "Bağlı" || statuses[item.id] === "Hata") },
    { key: "ready", title: "Bağlanabilir platformlar", hint: "Hemen bağlayabileceğiniz servisler.", items: visible.filter((item) => statuses[item.id] === "Kullanılabilir") },
    { key: "soon", title: "Yakında", hint: "İş ortaklığı başvurusu veya geliştirmesi süren servisler.", items: visible.filter((item) => statuses[item.id] === "Planlanan") },
  ].filter((group) => group.items.length);

  return (
    <Page className={styles["fx-tone-ocean"]}>
      <SectionHeader menu="integration" view="catalog" />
      {actMessage ? <ActNoticeLine notice={actMessage} onClose={() => setActMessage(null)} /> : null}
      {broken.length ? <div className={cn(styles.ocNotice, styles.ocNoticeDanger)} role="alert"><CircleAlert size={16} aria-hidden="true" /><span>{broken.join(", ")} bağlantısı müdahale bekliyor.</span></div> : null}

      <AnimatePresence initial={false}>
        {managedItem && managedDetail ? (
          <motion.div key={managedItem.id} className={styles.collapse} initial={reducedMotion ? false : { opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }} transition={{ duration: 0.26, ease: EASE_OUT }}>
            <Panel id="integration-manage" title="Bağlantı ayarları" action={<Button variant="ghost" size="icon" aria-label="Ayrıntıyı kapat" onClick={() => setManaged(null)}><InteractiveAnimatedIcon icon={AnimatedXIcon} size={17} /></Button>}>
              <div className={styles.manageGrid}>
                <div className={styles.detailStack}>
                  <KeyValueList items={[
                    { label: "Hesap", value: managedServer?.connection?.account ?? managedDetail.authorization },
                    { label: "Senkronizasyon", value: managedServer?.outbound ? "Olay anında gönderilir" : managedServer?.connection?.live ? "30 dakikada bir · elle de eşitlenebilir" : managedDetail.syncEvery },
                    { label: managedServer?.outbound ? "Gönderilen" : "Yanıt yayını", value: managedServer?.outbound ? (managedServer.provider === "slack" ? "Kritik olaylar" : "Tüm olaylar") : managedServer ? (managedServer.replies === "api" ? "Doğrudan platformda" : managedServer.replies === "moderated" ? "Platform onayından sonra" : "Elle (kopyala ve yayınla)") : "—" },
                  ]} />
                  {managedServer?.connection?.error ? <p className={styles.saveError} role="alert"><AlertTriangle size={14} aria-hidden="true" />{managedServer.connection.error}</p> : null}
                  {managedServer?.connection?.live && !managedServer.outbound ? <LocationMapping key={managedServer.provider} provider={managedServer} onSaved={(text) => setActMessage({ tone: text.startsWith("Kaydedilemedi") ? "danger" : "success", text })} /> : null}
                  <p className={styles.note}><ShieldCheck size={14} aria-hidden="true" />Yalnız resmî API ve en az yetki kullanılır; belirteçler şifreli saklanır, bağlantı kaldırılınca silinir.</p>
                </div>
                <div className={styles.detailStack}>
                  <div className={styles.miniStatGrid}>{managedDetail.stats.map((stat) => <span key={stat.label}><b>{stat.value}</b><small>{stat.label}</small></span>)}</div>
                  <div className={styles.buttonRow}>
                    {managedServer?.outbound ? null : managedServer?.connection?.live
                      ? <Button variant="outline" onClick={() => void syncNow(managedItem.id)} disabled={syncing} aria-busy={syncing}>{syncing ? <LoaderCircle size={16} className={styles.spin} aria-hidden="true" /> : <InteractiveAnimatedIcon icon={AnimatedRefreshCwIcon} size={16} />}{syncing ? "Eşitleniyor…" : "Şimdi eşitle"}</Button>
                      : <Button variant={refresh.failed ? "destructive" : "outline"} onClick={() => void refresh.run()} disabled={refresh.busy} aria-busy={refresh.busy}>{refresh.busy ? <LoaderCircle size={16} className={styles.spin} aria-hidden="true" /> : refresh.failed ? <CircleAlert size={16} aria-hidden="true" /> : <InteractiveAnimatedIcon icon={AnimatedRefreshCwIcon} size={16} />}{refresh.busy ? "Yenileniyor…" : refresh.failed ? "Veri alınamadı · Tekrar dene" : "Verileri yenile"}</Button>}
                    {statuses[managedItem.id] === "Hata" ? <Button onClick={() => void act(managedItem.id)} disabled={busy === managedItem.id}><InteractiveAnimatedIcon icon={AnimatedRefreshCwIcon} size={16} />Yetkiyi yenile</Button> : null}
                    {confirmRemove ? (
                      <><Button variant="ghost" onClick={() => setConfirmRemove(false)}>Vazgeç</Button><Button variant="destructive" disabled={busy === managedItem.id} onClick={() => { const id = managedItem.id; setBusy(id); void disconnectIntegration(id).then(() => { setOverrides((current) => ({ ...current, [id]: serverOf(id)?.configured ? "Kullanılabilir" : "Planlanan" })); setManaged(null); void loadCatalog(); setActMessage({ tone: "success", text: `${managedItem.name} bağlantısı kaldırıldı; geçmiş yorumlar korunur.` }); }).catch((error: unknown) => setActMessage({ tone: "danger", text: error instanceof Error ? error.message : "Bağlantı kaldırılamadı." })).finally(() => setBusy(null)); }}>Kaldırmayı onayla</Button></>
                    ) : <Button variant="ghost" onClick={() => setConfirmRemove(true)}>Bağlantıyı kaldır</Button>}
                  </div>
                  {confirmRemove ? <p className={styles.note} role="status"><AlertTriangle size={14} aria-hidden="true" />Erişim belirteci anında silinir; aktarılmış yorumlar korunur.</p> : null}
                </div>
              </div>
            </Panel>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <Reveal index={2}>
        <div className={styles.catalogTools}>
          <SearchField value={platformQuery} onChange={(event) => setPlatformQuery(event.target.value)} placeholder="Platform ara" label="Platformlarda ara" />
          <SegmentedControl value={filter} onValueChange={setFilter} ariaLabel="Bağlantı durumu" options={[{ value: "all", label: "Tümü" }, { value: "Bağlı", label: "Bağlı" }, { value: "Kullanılabilir", label: "Hazır" }, { value: "Planlanan", label: "Yakında" }]} className={styles.wideSegment} />
        </div>
      </Reveal>
      {/* Katalog sunucudan gelene kadar kartlar çizilmez (2026-12-11 · 6): aksi halde anahtarı olmayan servisler (ör. Etsy) önce
          "Bağlanabilir" grubunda "Bağlantı talep et" düğmesiyle görünüp sonra Yakında'ya kayıyordu. */}
      {!catalog ? (
        <div className={styles.cardGrid3} role="status" aria-label="Platformlar yükleniyor">{Array.from({ length: 6 }, (_, index) => <span key={index} className={styles.catalogSkeleton} />)}</div>
      ) : groups.map((group) => (
        <section key={group.key} className={styles.catalogGroup} aria-labelledby={"integration-group-" + group.key}>
          <header className={styles.catalogGroupHead}>
            <h2 id={"integration-group-" + group.key}>{group.title}<span>{group.items.length.toLocaleString("tr-TR")}</span></h2>
            <p>{group.hint}</p>
          </header>
          <motion.ul className={styles.cardGrid3} layout={!reducedMotion}>
            <AnimatePresence initial={false} mode="popLayout">
              {group.items.map((item, index) => renderCard(item, index))}
            </AnimatePresence>
          </motion.ul>
        </section>
      ))}
      {!catalog || groups.length ? null : term
        ? <EmptyState icon={<Link2 size={22} />} title="Eşleşen platform yok" description="Aramayı veya bağlantı durumunu değiştirin." action={<Button variant="outline" onClick={() => { setPlatformQuery(""); setFilter("all"); }}>Tümünü göster</Button>} />
        : filter === "Bağlı"
        ? <EmptyState icon={<Link2 size={22} />} title="Henüz bağlı platform yok" description="Yorumlarınızın aktarılması için ilk platformunuzu bağlayın." action={<Button onClick={() => setFilter("Kullanılabilir")}>Bağlanabilir platformları gör</Button>} />
        : <EmptyState icon={<Link2 size={22} />} title="Bu filtrede platform yok" description="Başka bir sekme seçin." action={<Button variant="outline" onClick={() => setFilter("all")}>Tümünü göster</Button>} />}
      {connectingItem && connectingServer ? <ConnectDialog key={connectingItem.id} provider={connectingServer} name={connectingItem.name} open onClose={() => setConnecting(null)} onConnected={(text) => { setConnecting(null); setOverrides((current) => ({ ...current, [connectingItem.id]: "Bağlı" })); setActMessage({ tone: "success", text }); void loadCatalog(); }} /> : null}
    </Page>
  );
}
