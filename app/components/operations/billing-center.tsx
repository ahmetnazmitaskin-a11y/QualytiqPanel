"use client";

import { orgLocale, billingCurrencyLabel } from "@/lib/org-format";
import { readLiveSettings } from "@/lib/live-data";
import {
  DownloadIcon as AnimatedDownloadIcon,
} from "@animateicons/react/lucide";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, BadgeCheck, Building2, CalendarClock, Check, ChevronDown, CreditCard, Info, LoaderCircle, MapPin, Minus, Receipt, Sparkles, Star, Users } from "lucide-react";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InteractiveAnimatedIcon } from "@/components/ui/interactive-animated-icon";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Textarea } from "@/components/ui/textarea";
import { UnifiedSelect, ToggleChip } from "@/components/ui/controls";
import {
  EXTRA_USER_PRICE,
  enterpriseSalesSteps,
  formatUsd,
  invoices,
  planComparison,
  plans,
  usageMeters,
  integrations,
  branchStats,
  subscriptionTimeline,
  type PlanCell,
  type PlanId,
} from "@/lib/demo/operations-demo";
import { readOnboardingState } from "@/lib/onboarding-store";
import { useTeamMembers } from "@/lib/team-store";
import WalletCenter from "./wallet-center";
import { AddonPurchaseDialog, type AddonDialogKind } from "./seat-purchase-dialog";
import { ADDON_MONTHLY, AI_PACKS } from "@/lib/billing/addons";
import { usePlanAccess } from "@/lib/plan-access";
import { roleLabel } from "@/lib/team-permissions";
import { createTicket, useSubscription } from "@/lib/customer/client";
import { afterPayment, cancelPlanChange, cancelSubscription, loadBillingProfile, loadWallet, setAutoRenew, setRenewMethod, updatePaymentMethod, useBillingConfig, type BillingProfileState } from "@/lib/billing/client";
import { BillingDetailsForm } from "./billing-details";
import { CheckoutDialog, type PlanChange } from "./checkout-dialog";
import { Dialog } from "@/components/ui/dialog";
import { CYCLES, CYCLE_FREE_MONTHS, CYCLE_LABEL, CYCLE_MONTHS, cycleTotal, parseCycle, type Cycle } from "@/lib/billing/cycles";
import { useWorkspaces } from "@/lib/workspace-store";
import { useReportStore } from "@/lib/report-store";
import { useLiveData } from "@/lib/live-data";
import { competitorLimit, competitorUnlimited, readCompetitors } from "@/lib/competitors";
import { PLAN_FEATURES, hasFeature, planName } from "@/lib/plan-access";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { cn } from "@/lib/utils";
import { Chip, Grid, IconTile, Page, Panel, Reveal, SettingRow, Switch, type ChipTone } from "../workspace-kit";
import { SectionHeader } from "./shared";
import { downloadInvoicePdf } from "@/lib/invoice-pdf";
import styles from "./operations.module.css";

/* Ödeme geçmişi Faturalar sayfasında, abonelik değişiklikleri Plan özeti'nde gösterilir; eski adresler yönlenir. */
export type BillingSection = "plan" | "usage" | "plans" | "wallet" | "payment-method" | "invoices" | "enterprise";

/* Yeni hesap Deneme ile başlar (14 gün · toplam 10 AI yanıtı). Deneme başlangıcı kayıt tarihidir. */
const TRIAL_DAYS = 14;
const PERIOD_DAYS = 30;

/** Abonelik sayfalarında tek tarih biçimi: "5 Ara 2026" (sunucudaki lib/customer/billing.ts › day ile aynı). */
const BILLING_DATE: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };
export function formatBillingDate(value: Date | string | null | undefined) {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString("tr-TR", BILLING_DATE);
}

/** Müşteriye gösterilen paket adı: "Free Trial" katalog adı arayüzde "Deneme" olarak yazılır. */
const displayPlanName = (plan: { id: string; name: string }) => (plan.id === "trial" ? "Deneme" : plan.name);

/** Paket, deneme durumu ve canlı kullanım sayaçları platform aboneliğinden gelir (lib/customer/client.ts). */
function useBillingPlan() {
  const subscription = useSubscription();
  const teamSize = useTeamMembers().length;
  const workspaces = useWorkspaces().length;
  const planId = subscription.plan;
  const isTrial = planId === "trial";
  const currentPlan = plans.find((plan) => plan.id === planId) ?? plans[0];
  // Ödenmiş abonelik: Paddle aboneliği ya da (elle açılmış hesapta) ödenmiş fatura. Deneme: deneme paketi ya da deneme
  // durumundaki ücretli paket (ör. Pro denemesi); ikisinde de yenileme, ödeme süresi ve iptal gösterilmez.
  const hasProvider = Boolean(subscription.hasProviderSubscription) && subscription.status !== "cancelled";
  const trialing = !hasProvider && (isTrial || subscription.status === "trial" || subscription.status === "trial_expired");
  const paid = hasProvider || (!trialing && invoices.some((invoice) => invoice.status === "Ödendi"));
  const meters: typeof usageMeters = [
    { id: "ai", label: "AI yanıt hakkı", used: subscription.aiUsed, limit: subscription.aiQuota, unit: "yanıt", tone: "violet", note: trialing ? `Deneme süresince toplam ${subscription.aiQuota.toLocaleString("tr-TR")} yanıt` : "Her dönem başında yenilenir" },
    { id: "business", label: "İşletme", used: workspaces, limit: subscription.businessLimit, unit: "işletme", tone: "teal" },
    { id: "users", label: "Kullanıcı", used: teamSize, limit: subscription.userLimit, unit: "kullanıcı", tone: "green" },
    // Şube sınırı paketten gelir (paket şubesi + ek şube); yalnız Enterprise sözleşmesinde sınırsızdır.
    { ...usageMeters[3], used: branchStats.length, limit: subscription.branchLimit !== undefined ? subscription.branchLimit : (Number.parseInt(String(currentPlan.branches), 10) || 1), note: subscription.extraBranches ? `${subscription.extraBranches} ek şube dahil` : undefined },
  ];
  return { subscription, planId, isTrial, trialing, paid, currentPlan, meters };
}

/**
 * Paddle aboneliği olmayan, yönetici tarafından elle açılmış hesaplarda (Enterprise, özel anlaşma) iptal ve fatura ödemesi faturalama
 * ekibine destek kaydı olarak iletilir. Paket satın alma ve değişikliği her zaman Paddle ödeme penceresiyle yapılır.
 */
async function requestBillingChange(subject: string, body: string) {
  // Şirket ayarlarındaki fatura para birimi tercihi faturalama ekibine iletilir.
  const currency = orgLocale(readLiveSettings()).currency;
  await createTicket({ subject, category: "billing", priority: "high", body: `${body}
Fatura para birimi tercihi: ${billingCurrencyLabel(currency)}` });
}
const includedUsersFor = (id: PlanId) => (id === "pro" ? 10 : id === "growth" ? 3 : 1);

/** Deneme/dönem penceresi: kayıt tarihinden hesaplanır; sunucuda ve ilk boyamada bugünü kullanır. */
function useBillingWindow() {
  const { subscription, trialing } = useBillingPlan();
  const [start, setStart] = useState<Date | null>(null);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const completed = readOnboardingState()?.completedAt;
      const parsed = completed ? new Date(completed) : new Date();
      setStart(Number.isNaN(parsed.getTime()) ? new Date() : parsed);
      setNow(Date.now());
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);
  const length = trialing ? TRIAL_DAYS : PERIOD_DAYS;
  // Denemede bitiş her zaman deneme bitişidir; yenileme tarihi gösterilmez (iki farklı bitiş tarihi olmasın).
  const serverEnd = trialing ? subscription.trialEndsAt ?? subscription.renewsAt : subscription.renewsAt;
  const parsedEnd = serverEnd && !Number.isNaN(new Date(serverEnd).getTime()) ? new Date(serverEnd) : null;
  // Sunucu bitişi varsa dönem başlangıcı ondan geriye hesaplanır; aksi hâlde başlangıç bitişten sonra görünebiliyordu (5 Ara → 1 Kas).
  const begin = parsedEnd ? new Date(parsedEnd.getTime() - length * 86_400_000) : start ?? new Date(0);
  const end = parsedEnd ?? new Date(begin.getTime() + length * 86_400_000);
  const daysLeft = now === null || !start ? length : Math.max(0, Math.ceil((end.getTime() - now) / 86_400_000));
  const format = (date: Date) => (start ? formatBillingDate(date) : "—");
  return { startLabel: format(begin), endLabel: format(end), daysLeft, periodDays: length, expired: Boolean(start) && now !== null && end.getTime() <= now };
}

/** Fatura bilgileri (sunucu): ödeme öncesi tam olmalı; Ödeme yöntemi ekranında da gösterilir. */
function useBillingProfile(enabled = true) {
  const [state, setState] = useState<BillingProfileState | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    loadBillingProfile().then((next) => { if (alive) setState(next); }).catch((failure) => { if (alive) setError(failure instanceof Error ? failure.message : "Fatura bilgileri yüklenemedi."); });
    return () => { alive = false; };
  }, [enabled]);
  return { state, setState, error };
}

/** Sayfa özet bandı (Abonelik okyanus, Denetim arduvaz): beyaz metin, cam karolar; karodaki sayı sayfada tekrar edilmez. */
export function ToneBand({ id, tone = "slate", plan, mark, eyebrow, title, description, extra, tiles }: {
  id: string;
  /** Verilirse bant paketin kendi gradyanını taşır (app/palette.css --plan-*). */
  plan?: string;
  tone?: "slate" | "ocean" | "midnight" | "teal" | "violet" | "amber" | "rose";
  mark: ReactNode;
  eyebrow: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  extra?: ReactNode;
  tiles: readonly { label: string; value: ReactNode; note?: string }[];
}) {
  return (
    <section className={styles["mx-band"]} data-tone={plan ? "plan" : tone} data-plan={plan} aria-labelledby={id}>
      <span className={styles["mx-bandMark"]} aria-hidden="true">{mark}</span>
      <div className={styles["mx-bandCopy"]}>
        <span className={styles["mx-bandEyebrow"]}>{eyebrow}</span>
        <h2 id={id}>{title}</h2>
        {description ? <p>{description}</p> : null}
        {extra}
      </div>
      <dl className={styles["mx-bandTiles"]} data-count={tiles.length}>
        {tiles.map((tile) => <div key={tile.label}><dt>{tile.label}</dt><dd>{tile.value}</dd>{tile.note ? <small>{tile.note}</small> : null}</div>)}
      </dl>
    </section>
  );
}

export default function BillingCenter({ section }: { section?: string }) {
  switch (section) {
    case "usage": return <Usage />;
    case "plans": return <Plans />;
    case "wallet": return <WalletCenter />;
    case "payment-method": return <Invoices />;
    case "invoices": return <Invoices />;
    case "enterprise": return <Enterprise />;
    default: return <PlanSummary />;
  }
}

/* ---------------------------------------------------------------- Plan özeti */


function PlanSummary() {
  const { isTrial: IS_TRIAL, trialing, paid, currentPlan, meters, subscription } = useBillingPlan();
  const term = useBillingWindow();
  const ai = meters[0];
  const autoRenew = subscription.autoRenew !== false;
  // Cüzdanla yenilenen pakette ödeme yöntemi "Cüzdan" yazar ("Kart eklenmedi" değil).
  const [walletRenew, setWalletRenew] = useState(false);
  useEffect(() => { let alive = true; loadWallet().then((wallet) => { if (alive) setWalletRenew(wallet.plan.renewMethod === "wallet"); }, () => undefined); return () => { alive = false; }; }, []);
  // Bant tek bitiş tarihi gösterir: denemede deneme bitişi, ödenmiş abonelikte yenileme (kapalıysa bitiş), aksi hâlde paket bitişi.
  const endLabel = trialing ? "Deneme bitişi" : currentPlan.id === "enterprise" && !paid ? "Sözleşme bitişi" : paid ? (autoRenew ? "Sonraki yenileme" : "Bitiş tarihi") : "Paket bitişi";
  return (
    <Page>
      <SectionHeader menu="billing" view="plan" actions={IS_TRIAL ? undefined : <Button asChild><Link href="/dashboard/billing/plans">Planlar</Link></Button>} />
      <Reveal index={0}>
        <ToneBand
          id="plan-hero-title"
          // Bant paketin rengindedir; süre durumu rozet ve karolarda yazılır.
          plan={trialing ? "trial" : currentPlan.id}
          mark={<BadgeCheck size={180} aria-hidden="true" />}
          eyebrow={<><BadgeCheck size={14} aria-hidden="true" />{term.expired ? (trialing ? "Deneme bitti" : "Süresi doldu") : trialing ? "Deneme süreci" : "Aktif plan"}</>}
          title={displayPlanName(currentPlan)}
          description={currentPlan.description}
          extra={<div className={styles["mx-bandPrice"]}>{currentPlan.monthly > 0 ? <><strong><AnimatedNumber value={currentPlan.monthly} decimals={2} /> USD</strong><span>/ ay{trialing ? " · denemeden sonra" : ""}</span></> : <><strong>{currentPlan.id === "enterprise" ? "Özel teklif" : "Ücretsiz"}</strong>{IS_TRIAL ? <span>{TRIAL_DAYS} gün · kart gerekmez</span> : null}</>}</div>}
          tiles={[
            { label: trialing ? "Deneme başlangıcı" : "Dönem başlangıcı", value: term.startLabel },
            { label: endLabel, value: term.endLabel, note: term.expired ? "Sona erdi" : `${term.daysLeft} gün kaldı` },
            // Sayının anlamı yazılır: kullanılan / hak. Denemedeki hak paketin aylık hakkından farklı olabilir; bu yüzden açıkça "deneme süresince" yazılır.
            { label: "AI yanıt hakkı", value: `${ai.used.toLocaleString("tr-TR")} / ${ai.limit === null ? "—" : ai.limit.toLocaleString("tr-TR")}`, note: ai.limit ? (trialing ? `Deneme süresince ${ai.limit.toLocaleString("tr-TR")} · ${Math.max(0, ai.limit - ai.used).toLocaleString("tr-TR")} kaldı` : `${Math.max(0, ai.limit - ai.used).toLocaleString("tr-TR")} kaldı · bu dönem`) : "Kullanılan" },
            { label: "Ödeme yöntemi", value: walletRenew ? "Cüzdan" : subscription.paymentMethod ? `${subscription.paymentMethod.brand} •••• ${subscription.paymentMethod.last4}` : "Kart eklenmedi" },
          ]}
        />
      </Reveal>
      {/* Paket ve fiyat bantta bir kez yazılır; paket avantajları Planlar sayfasındadır (tekrar edilmez). */}
      <Subscription embedded />
    </Page>
  );
}

function InvoiceLines({ lines }: { lines: { label: string; amount: number }[] }) {
  const total = lines.reduce((sum, line) => sum + line.amount, 0);
  return (
    <dl className={styles.invoiceLines}>
      {lines.map((line) => <div key={line.label}><dt>{line.label}</dt><dd>{line.amount < 0 ? "−" : ""}{formatUsd(Math.abs(line.amount))}</dd></div>)}
      <div className={styles.invoiceTotal}><dt>Toplam</dt><dd>{formatUsd(total)}</dd></div>
    </dl>
  );
}

/* -------------------------------------------------------------- Kullanım & limitler */

/** Limit satırı: etiket, kullanılan / limit, ince ilerleme çubuğu ve tek meta satırı. Çip yalnız istisnada (%80 ve dolu). */
function LimitRow({ item, index }: { item: (typeof usageMeters)[number]; index: number }) {
  const reducedMotion = useReducedMotion();
  const unlimited = item.limit === null;
  const unavailable = item.limit === 0;
  const capacity = (item.limit ?? 0) + (item.extra ?? 0);
  const ratio = capacity ? Math.min(100, (item.used / capacity) * 100) : 0;
  const allocated = ["business", "users", "branches"].includes(item.id) && item.used === capacity;
  const state = unavailable ? "off" : unlimited ? "free" : allocated ? "allocated" : ratio >= 100 ? "full" : ratio >= 80 ? "warn" : "ok";
  const remaining = `${Math.max(0, capacity - item.used).toLocaleString("tr-TR")} ${item.unit} kaldı`;
  const meta = unavailable ? item.note ?? "Paketinizde yok" : unlimited ? item.note ?? `${item.used.toLocaleString("tr-TR")} ${item.unit} kullanılıyor` : [remaining, item.note].filter(Boolean).join(" · ");
  return (
    <li className={styles.limitRow} data-state={state}>
      <div className={styles.limitHead}>
        <strong>{item.label}</strong>
        {state === "allocated" ? <Chip tone="neutral">Tümü kullanımda</Chip> : state === "full" ? <Chip tone="danger" dot>Doldu</Chip> : state === "warn" ? <Chip tone="warning" dot>Uyarı</Chip> : null}
        <span className={styles.limitValue}>{unavailable ? "Paketinizde yok" : unlimited ? "Sınırsız" : `${item.used.toLocaleString("tr-TR")} / ${capacity.toLocaleString("tr-TR")}`}</span>
      </div>
      {unlimited || unavailable ? null : (
        <span className={styles.limitBar} role="progressbar" aria-label={`${item.label} kullanımı`} aria-valuemin={0} aria-valuemax={capacity} aria-valuenow={Math.min(item.used, capacity)} aria-valuetext={`${item.used.toLocaleString("tr-TR")} / ${capacity.toLocaleString("tr-TR")} ${item.unit}`}>
          <motion.span initial={{ scaleX: reducedMotion ? ratio / 100 : 0 }} animate={{ scaleX: ratio / 100 }} transition={{ duration: reducedMotion ? 0 : 0.6, delay: reducedMotion ? 0 : 0.1 + index * 0.05, ease: [0.23, 1, 0.32, 1] }} />
        </span>
      )}
      <small>{meta}</small>
    </li>
  );
}

function Usage() {
  const { isTrial: IS_TRIAL, trialing, planId, meters } = useBillingPlan();
  const { quota } = useReportStore();
  const live = useLiveData();
  const competitors = readCompetitors(live.settings ?? {}).length;
  const competitorsOn = hasFeature(planId, "ai.competitors");
  const connected = integrations.filter((item) => item.status === "Bağlı" || item.status === "Hata").length;
  // Tüm paket limitleri tek panelde satır satır: AI, işletme, kullanıcı, şube, rapor, rakip ve bağlı platform.
  const all: typeof usageMeters = [
    ...meters,
    { id: "reports", label: "Rapor hakkı", used: quota?.used ?? 0, limit: IS_TRIAL ? 0 : quota?.limit ?? null, unit: "rapor", tone: "violet", note: IS_TRIAL ? "Raporlar ücretli paketlerde açılır" : quota?.limit === null ? undefined : "Her ayın 1'inde yenilenir" },
    { id: "competitors", label: "Rakip takibi", used: competitors, limit: competitorsOn ? (competitorUnlimited(planId) ? null : competitorLimit(planId)) : 0, unit: "rakip", tone: "rose", note: competitorsOn ? undefined : `${planName(PLAN_FEATURES["ai.competitors"].minPlan)} ve üzeri paketlerde açılır` },
    { id: "platforms", label: "Bağlı platform", used: connected, limit: null, unit: "platform", tone: "slate", note: `${connected.toLocaleString("tr-TR")} platform bağlı` },
  ];
  return (
    <Page>
      <SectionHeader menu="billing" view="usage" actions={<Button variant="outline" asChild><Link href="/dashboard/billing/plans">Planlar</Link></Button>} />
      <Reveal index={1}>
        <Panel id="usage-limits" title="Paket limitleri" description={trialing ? "Deneme süresince geçerli limitler ve kullanımınız." : "Paketinizdeki limitler ve bu dönemki kullanımınız."}>
          <ul className={styles.limitList}>
            {all.map((item, index) => <LimitRow key={item.id} item={item} index={index} />)}
          </ul>
        </Panel>
      </Reveal>
    </Page>
  );
}


/* ------------------------------------------------------------------------ Planlar */

const planOrder: PlanId[] = ["trial", "starter", "growth", "pro", "enterprise"];

function PlanValue({ value }: { value: PlanCell }) {
  if (value === true) return <span className={styles.cellYes}><Check size={16} aria-label="Var" /></span>;
  if (value === false) return <span className={styles.cellNo}><Minus size={16} aria-label="Yok" /></span>;
  if (value === "Planlanan") return <Chip tone="warning">Planlanan</Chip>;
  if (value === "Önizleme") return <Chip tone="neutral">Önizleme</Chip>;
  return <span className={styles.cellText}>{value}</span>;
}

function Plans() {
  const { planId: CURRENT_PLAN_ID, currentPlan, trialing, paid } = useBillingPlan();
  const term = useBillingWindow();
  const [cycle, setCycle] = useState<Cycle>("monthly");
  const [diffOnly, setDiffOnly] = useState(false);
  const currentIndex = planOrder.indexOf(CURRENT_PLAN_ID);
  // Paket yükseltme ve düşürme yalnız burada yapılır. Abonelik yoksa kart adım adım ödeme penceresini açar; varsa aynı pencere
  // değişiklik modunda açılır: yükseltme hemen ve oransal, düşürme dönem sonunda.
  const billing = useBillingConfig();
  const subscription = useSubscription();
  const live = Boolean(billing?.enabled);
  const hasSub = live && Boolean(subscription.hasProviderSubscription) && subscription.status !== "cancelled";
  const [checkout, setCheckout] = useState<{ plan: PlanId; cycle: Cycle } | null>(null);
  const currentCycle = parseCycle(subscription.billingCycle);
  const change: PlanChange | undefined = hasSub ? { planId: CURRENT_PLAN_ID, planName: currentPlan.name, cycle: currentCycle, total: cycleTotal(currentPlan, currentCycle), daysLeft: term.daysLeft, endLabel: term.endLabel } : undefined;

  const paidPlans = plans.filter((plan) => plan.id !== "trial" && plan.id !== "enterprise");
  const enterprise = plans.find((plan) => plan.id === "enterprise");
  // Sözleşmeli Enterprise müşterisi self-servis paketlere buradan geçmez; değişiklik hesap yöneticisiyle yapılır.
  const onContract = CURRENT_PLAN_ID === "enterprise" && !paid;
  // Tek dolu düğme: ücretli paketin denemesindeyken (henüz satın alınmamış) o paket, aksi hâlde bir üstteki paket önerilir.
  const currentIsPaidTier = paidPlans.some((plan) => plan.id === CURRENT_PLAN_ID);
  const recommendedId = !paid && currentIsPaidTier ? CURRENT_PLAN_ID : paidPlans.find((plan) => planOrder.indexOf(plan.id) > currentIndex)?.id;

  // "Yalnız farklar": ücretli paketlerde (deneme hariç) değeri aynı olan satırlar gizlenir; denemenin "yok"ları her satırı farklı göstermesin.
  const paidIndexes = plans.map((plan, index) => (plan.id === "trial" ? -1 : index)).filter((index) => index >= 0);
  const differs = (values: readonly PlanCell[]) => new Set(paidIndexes.map((index) => String(values[index]))).size > 1;
  const totalRows = planComparison.reduce((sum, group) => sum + group.rows.length, 0);
  const rows = planComparison.map((group) => ({ ...group, rows: diffOnly ? group.rows.filter((row) => differs(row.values)) : group.rows })).filter((group) => group.rows.length);
  const hiddenRows = totalRows - rows.reduce((sum, group) => sum + group.rows.length, 0);

  return (
    <Page>
      <SectionHeader menu="billing" view="plans" actions={<SegmentedControl value={cycle} onValueChange={(value) => setCycle(value as Cycle)} ariaLabel="Ödeme süresi" className={styles.planCycleSegment} options={CYCLES.map((value) => ({ value, label: CYCLE_FREE_MONTHS[value] ? `${CYCLE_LABEL[value]} · ${CYCLE_FREE_MONTHS[value]} ay ücretsiz` : CYCLE_LABEL[value] }))} />} />
      <section className={styles.planRow} aria-label="Paketler">
        {paidPlans.map((plan, index) => {
          const total = cycleTotal(plan, cycle);
          const months = CYCLE_MONTHS[cycle];
          const perMonth = Math.round((total / months) * 100) / 100;
          const planIndex = planOrder.indexOf(plan.id);
          const isCurrent = plan.id === CURRENT_PLAN_ID;
          const recommended = plan.id === recommendedId;
          return (
            <Reveal index={index + 1} key={plan.id}>
              <article className={styles.planTile} data-plan={plan.id} data-current={isCurrent || undefined} data-recommended={recommended || undefined}>
                {isCurrent ? <em className={styles.cycleBadge}>{trialing ? "Deneme paketiniz" : "Mevcut paket"}</em> : null}
                {plan.id === "growth" ? <span className={styles.popularBadge}><Star size={12} aria-hidden="true" />En çok tercih edilen</span> : null}
                <h2>{plan.name}</h2>
                <p className={styles.planTileAudience}>{plan.audience}</p>
                <p className={styles.planTilePrice}><b><AnimatedNumber value={perMonth} decimals={2} animateOnMount={false} /> USD</b> / ay</p>
                <small className={styles.planTileNote}>{months === 1 ? `Yıllık ödemede ${formatUsd(plan.yearly)}` : `${formatUsd(total)} ${months === 12 ? "yıllık" : "2 yıllık"} · ${CYCLE_FREE_MONTHS[cycle]} ay ücretsiz`}</small>
                <dl className={styles.planTileLimits}>
                  <div><dt>AI yanıt</dt><dd>{plan.aiReplies}</dd></div>
                  <div><dt>İşletme</dt><dd>{plan.businesses}</dd></div>
                  <div><dt>Şube</dt><dd>{plan.branches}</dd></div>
                  <div><dt>Kullanıcı</dt><dd>{plan.users}</dd></div>
                  <div><dt>Destek</dt><dd>{plan.support}</dd></div>
                </dl>
                <ul className={styles.checkBullets}>{plan.features.slice(2).map((feature) => <li key={feature}><Check size={14} aria-hidden="true" />{feature}</li>)}</ul>
                {onContract ? <Button variant="ghost" disabled className={styles.fullButton}>Hesap yöneticinizle değiştirilir</Button>
                  : isCurrent && (paid || change) ? <Button variant="ghost" disabled className={styles.fullButton}>Kullandığınız paket</Button>
                  : change ? <Button variant={recommended ? "default" : "outline"} className={styles.fullButton} onClick={() => setCheckout({ plan: plan.id, cycle })} aria-label={`${plan.name} paketine ${planIndex > currentIndex ? "yükselt" : "düşür"}`}>{planIndex > currentIndex ? "Yükselt" : "Düşür"}</Button>
                  : <Button variant={recommended ? "default" : "outline"} className={styles.fullButton} disabled={!live} onClick={() => setCheckout({ plan: plan.id, cycle })} aria-label={`${plan.name} paketini satın al`}>Satın al</Button>}
              </article>
            </Reveal>
          );
        })}
      </section>

      {enterprise ? (
        <Reveal index={4}>
          <section className={styles.enterpriseRow} aria-label="Enterprise">
            <div><span className={styles.checkoutPlanEyebrow}><Building2 size={14} aria-hidden="true" />Enterprise</span><h2>Zincirler ve çok şubeli kurumlar için</h2><p>{enterprise.audience}. Sınırsız işletme ve kullanıcı, sözleşmeli SLA, düzenlenebilir rol izinleri.</p></div>
            {onContract ? <Chip tone="neutral">Kullandığınız paket</Chip> : <Button variant="secondary" asChild><Link href="/dashboard/billing/enterprise">Satış ekibiyle görüş</Link></Button>}
          </section>
        </Reveal>
      ) : null}

      <Reveal index={5}>
        <Panel id="plan-matrix" title="Ayrıntılı karşılaştırma" description={diffOnly ? <span role="status">Ücretli paketlerde aynı olan {hiddenRows} satır gizlendi; yalnız paketleri ayıran özellikler listeleniyor.</span> : <span role="status">{totalRows} özellik, beş paket.</span>} action={<span className={styles.liveToggle}><Switch checked={diffOnly} onCheckedChange={setDiffOnly} label="Yalnız farkları göster" /><span aria-hidden="true">Yalnız farklar</span></span>}>
          <div className={styles.compareScroll}>
            <table className={cn(styles.compareTable, styles["mx-compareTable"])}>
              <caption className="sr-only">Paket özellik karşılaştırması</caption>
              <thead>
                <tr>
                  <th scope="col">Özellik</th>
                  {plans.map((plan) => <th scope="col" key={plan.id} className={cn(plan.id === CURRENT_PLAN_ID && styles["mx-compareCurrent"])}>{displayPlanName(plan)}{plan.id === CURRENT_PLAN_ID ? <small>Mevcut</small> : null}</th>)}
                </tr>
              </thead>
              <tbody>
                {rows.map((group) => (
                  <Fragment key={group.group}>
                    <tr className={styles.compareGroup}><th scope="rowgroup" colSpan={plans.length + 1}>{group.group}</th></tr>
                    {group.rows.map((row) => (
                      <tr key={row.label}>
                        <th scope="row"><span>{row.label}</span>{row.hint ? <small>{row.hint}</small> : null}</th>
                        {row.values.map((value, index) => <td key={plans[index].id} className={cn(plans[index].id === CURRENT_PLAN_ID && styles["mx-compareCurrent"])}><PlanValue value={value} /></td>)}
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </Reveal>

      <CheckoutDialog open={Boolean(checkout)} onClose={() => setCheckout(null)} plan={checkout ? plans.find((item) => item.id === checkout.plan) ?? null : null} initialCycle={checkout?.cycle ?? "monthly"} config={billing} change={change} />
    </Page>
  );
}

/* --------------------------------------------------------------- Ödeme yöntemi */

/** Fatura bilgileri: Faturalar sayfasının ilk bölümü. Kart Paddle'da saklanır ve burada gösterilmez; başarısız ödemede
 * faturadaki "Öde" düğmesi Paddle'ın güvenli kart penceresini açar. */
function PaymentDetails() {
  const profile = useBillingProfile();
  const [savedNote, setSavedNote] = useState(false);
  const subscription = useSubscription();
  const billing = useBillingConfig();
  const hasSub = Boolean(billing?.enabled && subscription.hasProviderSubscription && subscription.status !== "cancelled");
  // Fatura bilgilerinin tek kaynağı bu sayfadır. Eksiksiz kayıt varsa kart küçük özet olarak durur (Düzenle ile form açılır);
  // kaydedince form kendiliğinden özete döner. Eksik alan varsa form doğrudan açık gelir.
  const [editing, setEditing] = useState(false);
  const complete = Boolean(profile.state && profile.state.profile.name && !Object.keys(profile.state.problems ?? {}).length);
  const p = profile.state?.profile;
  return (
    <section id="payment-method" className={styles.stack} aria-label="Fatura bilgileri">
        <Reveal index={1}>
          <Panel id="billing-info" title="Fatura bilgileri" description="Paddle faturalarınızı bu bilgilerle keser">
            {profile.error ? <p className={styles.saveError} role="alert"><AlertTriangle size={14} aria-hidden="true" />{profile.error}</p>
              : !profile.state ? <p className={styles.fieldHint}><LoaderCircle size={14} className={styles.spin} aria-hidden="true" />Yükleniyor…</p>
              : (
                <>
                  {complete && !editing && p ? (
                    <div className={styles.billingSummary}>
                      <dl>
                        <div><dt>{p.kind === "individual" ? "Ad soyad" : "Ticari unvan"}</dt><dd>{p.name}</dd></div>
                        <div><dt>{p.kind === "individual" ? "TCKN" : "VKN"}{p.taxOffice ? " · vergi dairesi" : ""}</dt><dd>{[p.taxNumber || "—", p.taxOffice].filter(Boolean).join(" · ")}</dd></div>
                        <div><dt>Fatura e-postası</dt><dd>{p.email}</dd></div>
                        <div><dt>Fatura adresi</dt><dd>{[p.address, p.postalCode, p.city, p.country].filter(Boolean).join(", ")}</dd></div>
                      </dl>
                      <Button type="button" variant="outline" onClick={() => { setEditing(true); setSavedNote(false); }}>Düzenle</Button>
                    </div>
                  ) : (
                    <BillingDetailsForm initial={profile.state.profile} onCancel={complete ? () => setEditing(false) : undefined} onSaved={(next) => { profile.setState(next); setSavedNote(true); setEditing(false); }} />
                  )}
                  {savedNote ? <p className={styles.successLine} role="status"><Check size={16} aria-hidden="true" />Fatura bilgileri kaydedildi{hasSub ? "; sonraki fatura bu bilgilerle kesilir" : ""}.</p> : null}
                </>
              )}
          </Panel>
        </Reveal>
    </section>
  );
}

/* ---------------------------------------------------------------------- Faturalar */

const invoiceTone: Record<string, ChipTone> = { "Ödendi": "success", "Bekliyor": "warning", "Başarısız": "danger" };

function Invoices() {
  return (
    <Page>
      <SectionHeader menu="billing" view="invoices" />
      <PaymentDetails />
      <Reveal index={3}>
        <Panel id="invoice-list" title="Faturalar">
          {invoices.length ? <InvoiceTable /> : <p className={styles.bodyText}>İlk faturanız paket satın aldığınızda burada görünür.</p>}
        </Panel>
      </Reveal>
    </Page>
  );
}

/** Faturanın Qualytiq tasarımlı PDF'i tarayıcıda üretilir ve doğrudan iner (lib/invoice-pdf.ts). */
async function downloadInvoice(invoice: (typeof invoices)[number]) {
  const profile = await loadBillingProfile().then((state) => state.profile, () => null);
  await downloadInvoicePdf({
    number: invoice.id, issuedAt: invoice.date, paidAt: invoice.paidAt, status: invoice.status, description: invoice.period, plan: invoice.plan || "—",
    method: invoice.method ?? "", amount: invoice.amount, lines: invoice.lines, customer: profile,
  });
}

/**
 * Faturalar yalnız tablo satırıdır (2026-12-11, kullanıcı kararı). Satıra basınca detay satırın altına doğru açılır (akordeon):
 * kalemler, toplam, PDF indirme ve ödenmemişse ödeme işlemi. Yan düğme, ayrı detay paneli ya da ödeme denemeleri bölümü yoktur.
 */
function InvoiceTable() {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className={styles.invoiceRows} role="list" aria-label="Faturalar">
      <div className={styles.invoiceHead} aria-hidden="true"><span>Fatura</span><span>Açıklama</span><span>Tutar</span><span>Durum</span><span /></div>
      {invoices.map((invoice) => <InvoiceRow key={invoice.id} invoice={invoice} open={open === invoice.id} onToggle={() => setOpen((current) => (current === invoice.id ? null : invoice.id))} />)}
    </div>
  );
}

function InvoiceRow({ invoice, open, onToggle }: { invoice: (typeof invoices)[number]; open: boolean; onToggle: () => void }) {
  const reducedMotion = useReducedMotion();
  const subscription = useSubscription();
  const billing = useBillingConfig();
  const hasSub = Boolean(billing?.enabled && subscription.hasProviderSubscription);
  const [state, setState] = useState<"idle" | "busy" | "done" | "pdf">("idle");
  const [error, setError] = useState("");
  const detailId = `invoice-detail-${invoice.id}`;
  const requestPayment = async () => {
    setState("busy");
    setError("");
    try {
      if (hasSub) { await updatePaymentMethod(); setState("idle"); return; }
      await requestBillingChange(`Ödeme yeniden deneme: ${invoice.id}`, `${invoice.id} faturasının (${formatUsd(invoice.amount)}) ödemesinin yeniden denenmesini talep ediyoruz.`);
      setState("done");
    } catch (failure) {
      setState("idle");
      setError(failure instanceof Error ? failure.message : "Talep gönderilemedi.");
    }
  };
  const pdf = async () => { setState("pdf"); try { await downloadInvoice(invoice); } finally { setState("idle"); } };
  return (
    <div className={styles.invoiceItem} role="listitem" data-open={open || undefined}>
      <button type="button" className={styles.invoiceRow} aria-expanded={open} aria-controls={detailId} onClick={onToggle}>
        <span className={styles.invoiceCellMain}><IconTile tone="slate" size="sm" className={styles["mx-tile-slate"]}><Receipt size={15} /></IconTile><span><strong>{invoice.id}</strong><small>{invoice.date}</small></span></span>
        <span className={styles.invoiceCellDesc}>{invoice.lines[0]?.label ?? invoice.period}</span>
        <span className={styles.invoiceCellAmount}>{formatUsd(invoice.amount)}</span>
        <span><Chip tone={invoiceTone[invoice.status]} dot>{invoice.status}</Chip></span>
        <ChevronDown size={16} className={styles.invoiceChevron} data-open={open || undefined} aria-hidden="true" />
      </button>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div key="detail" id={detailId} className={styles.invoiceDetail} initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: reducedMotion ? 0 : 0.24, ease: [0.23, 1, 0.32, 1] }}>
            <div className={styles.invoiceDetailInner}>
              <p className={styles.invoiceDetailMeta}>{invoice.paidAt ? `Ödeme ${invoice.paidAt}` : `Kesim ${invoice.date}`}{invoice.method ? ` · ${invoice.method}` : ""}</p>
              <InvoiceLines lines={invoice.lines} />
              <div className={styles.invoiceDetailActions}>
                <Button variant="outline" size="sm" onClick={() => void pdf()} disabled={state === "pdf"}>{state === "pdf" ? <LoaderCircle size={14} className={styles.spin} aria-hidden="true" /> : <InteractiveAnimatedIcon icon={AnimatedDownloadIcon} size={14} />}PDF indir</Button>
                {invoice.status !== "Ödendi" ? <Button size="sm" disabled={state === "busy" || state === "done"} onClick={() => void requestPayment()}>{state === "busy" ? "Açılıyor…" : state === "done" ? "Talep iletildi" : hasSub ? "Kartı güncelle ve öde" : "Ödeme talebi gönder"}</Button> : null}
              </div>
              {error ? <p className={styles.saveError} role="alert"><AlertTriangle size={14} aria-hidden="true" />{error}</p> : null}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/* ------------------------------------------------------- Abonelik değişiklikleri */

const cancelReasons = ["Fiyat", "İhtiyaç kalmadı", "Eksik özellik", "Başka araca geçiş", "Geçici ara", "Diğer"];

function Subscription({ embedded = false }: { embedded?: boolean }) {
  const { isTrial: IS_TRIAL, trialing, paid, currentPlan, planId: CURRENT_PLAN_ID } = useBillingPlan();
  // Planlar sayfasındaki "<Paket> paketine yükselt/düşür" hedefi ?target= ile gelir.
  const searchParams = useSearchParams();
  const targetParam = searchParams.get("target");
  const cycleParam = searchParams.get("cycle");
  const paidReturn = searchParams.get("checkout") === "success";
  // Paddle'dan "ödeme tamamlandı" dönüşü: webhook aboneliği birkaç saniye içinde yazar, panel eşitlenir.
  useEffect(() => { if (paidReturn) afterPayment(); }, [paidReturn]);
  const targetOptions = plans.filter((plan) => plan.id !== "trial" && plan.id !== "enterprise" && plan.id !== CURRENT_PLAN_ID);
  const teamSize = useTeamMembers().length;
  const term = useBillingWindow();
  const extraUsers = Math.max(0, teamSize - includedUsersFor(CURRENT_PLAN_ID));
  const [addon, setAddon] = useState<AddonDialogKind | null>(null);
  const planSub = usePlanAccess().subscription;
  const seatLimit = planSub.userLimit;
  useLiveData();
  const branchCount = branchStats.length;
  const [cancelStep, setCancelStep] = useState<"idle" | "confirm" | "busy" | "done">("idle");
  const [reason, setReason] = useState<string | null>(null);
  // Her talebin hatası kendi panelinde gösterilir.
  const [changeError, setChangeError] = useState("");
  const [cycleError, setCycleError] = useState("");
  const [cancelError, setCancelError] = useState("");
  const failure = (error: unknown) => (error instanceof Error && error.message ? error.message : "İşlem tamamlanamadı. Lütfen tekrar deneyin.");
  // Paddle yapılandırılmışsa ödeme ve abonelik değişiklikleri doğrudan yapılır; yoksa faturalama ekibine talep olarak gider.
  const billing = useBillingConfig();
  const subscription = useSubscription();
  const live = Boolean(billing?.enabled);
  const hasSub = live && Boolean(subscription.hasProviderSubscription) && subscription.status !== "cancelled";
  const pending = subscription.pendingChange ?? null;
  const pendingPlan = pending ? plans.find((plan) => plan.id === pending.plan) : undefined;
  const [undoBusy, setUndoBusy] = useState(false);
  const undoPending = async () => {
    setUndoBusy(true);
    setChangeError("");
    try { await cancelPlanChange(); } catch (error) { setChangeError(failure(error)); } finally { setUndoBusy(false); }
  };
  // Abonelik yoksa satın alma adım adım ödeme penceresinde yapılır (Paket → Fatura bilgileri → Ödeme).
  const [checkout, setCheckout] = useState<{ plan: PlanId; cycle: Cycle; cycles?: Cycle[]; change?: PlanChange } | null>(null);
  // Ödeme süresi: abonelikte yalnız daha uzun süreye geçilir (yükseltme, oransal); paket değişikliği Planlar sayfasındadır.
  const currentCycle = parseCycle(subscription.billingCycle);
  const longerCycles = CYCLES.filter((value) => CYCLE_MONTHS[value] > CYCLE_MONTHS[currentCycle]);
  const openPeriod = () => {
    if (hasSub) {
      if (!longerCycles.length) return;
      setCheckout({ plan: CURRENT_PLAN_ID, cycle: longerCycles[0], cycles: longerCycles, change: { planId: CURRENT_PLAN_ID, planName: currentPlan.name, cycle: currentCycle, total: cycleTotal(currentPlan, currentCycle), daysLeft: term.daysLeft, endLabel: term.endLabel } });
      return;
    }
    // Paddle aboneliği olmayan ücretli hesap: mevcut paket yeni bir Paddle aboneliğiyle satın alınır.
    setCheckout({ plan: CURRENT_PLAN_ID, cycle: currentCycle });
  };
  // Kayıt veya Planlar sayfasından paket seçilerek gelindiyse pencere bir kez kendiliğinden açılır.
  const [autoOpened, setAutoOpened] = useState(false);
  if (!autoOpened && live && !hasSub && !paidReturn && targetOptions.some((plan) => plan.id === targetParam)) {
    setAutoOpened(true);
    setCheckout({ plan: targetParam as PlanId, cycle: parseCycle(cycleParam) });
  }
  const [renewBusy, setRenewBusy] = useState(false);
  // Yenilemeyi kapatmak ve iptal etmek onay penceresinden geçer: kullanıcı paketin hangi gün biteceğini görüp onaylar.
  const [renewConfirm, setRenewConfirm] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const autoRenew = subscription.autoRenew !== false;
  // Yenileme ödeme yöntemi (2026-12-11): varsayılan kart, istenirse cüzdan; kart başarısız olursa bakiye yetiyorsa cüzdandan alınır.
  const [renewInfo, setRenewInfo] = useState<{ method: "card" | "wallet"; walletPlan: boolean; card: boolean; balance: number } | null>(null);
  const [methodBusy, setMethodBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    loadWallet().then((wallet) => { if (alive) setRenewInfo({ method: wallet.plan.renewMethod ?? (wallet.plan.walletPlan ? "wallet" : "card"), walletPlan: wallet.plan.walletPlan, card: wallet.plan.hasCardSubscription, balance: wallet.balance }); }, () => undefined);
    return () => { alive = false; };
  }, []);
  const renewFromWallet = renewInfo?.method === "wallet";
  const changeMethod = async (method: "card" | "wallet") => {
    if (!renewInfo || method === renewInfo.method) return;
    setMethodBusy(true);
    setCycleError("");
    try { await setRenewMethod(method); setRenewInfo({ ...renewInfo, method }); } catch (error) { setCycleError(failure(error)); } finally { setMethodBusy(false); }
  };
  const toggleRenew = async (on: boolean) => {
    setRenewBusy(true);
    setCycleError("");
    try { await setAutoRenew(on); } catch (error) { setCycleError(failure(error)); } finally { setRenewBusy(false); setRenewConfirm(false); }
  };
  const cancel = async () => {
    setCancelStep("busy");
    setCancelError("");
    try {
      if (hasSub) { await cancelSubscription(reason); setCancelStep("done"); setCancelOpen(false); return; }
      await requestBillingChange("Abonelik iptali", `${currentPlan.name} aboneliğinin dönem sonunda (${term.endLabel}) iptali.\nNeden: ${reason ?? "belirtilmedi"}`);
      setCancelStep("done");
      setCancelOpen(false);
    } catch (error) {
      setCancelError(failure(error));
      setCancelStep("confirm");
    }
  };
  const errorLine = (message: string) => (message ? <p className={styles.saveError} role="alert"><AlertTriangle size={14} aria-hidden="true" />{message}</p> : null);
  const dialog = <CheckoutDialog open={Boolean(checkout)} onClose={() => setCheckout(null)} plan={checkout ? plans.find((item) => item.id === checkout.plan) ?? null : null} initialCycle={checkout?.cycle ?? "monthly"} cycles={checkout?.cycles} config={billing} change={checkout?.change} />;

  // Deneme hesabı: tek karar — paket seç. Yenileme, iptal, geçmiş ve kurallar abonelik başlayınca görünür.
  if (IS_TRIAL && !hasSub) {
    return (
      <section id="subscription" className={styles.stack} aria-label="Paket seçimi">
        {embedded ? null : <SectionHeader menu="billing" view="plan" />}
        {paidReturn ? <p className={styles.successLine} role="status"><Check size={16} aria-hidden="true" />Ödemeniz alındı. Paketiniz birkaç saniye içinde açılır.</p> : null}
        {billing && !live ? <p className={styles.saveError} role="alert"><AlertTriangle size={14} aria-hidden="true" />Online ödeme şu an kullanılamıyor. Biraz sonra tekrar deneyin.</p> : null}
        {/* Paket kartları yalnız Planlar'da; burada iki renkli giriş kartı kalır. */}
        <div className={styles.entryCards}>
          <Reveal index={1}>
            <article className={styles.entryCard} data-tone="ocean" id="subscription-change">
              <span className={styles.entryCardIcon} aria-hidden="true"><CreditCard size={20} /></span>
              <h3>Paket seçin</h3>
              <p>Aylık, yıllık (2 ay ücretsiz) veya 2 yıllık (6 ay ücretsiz). Aylık {formatUsd(Math.min(...targetOptions.map((plan) => plan.monthly)))}&apos;dan başlar; haklar ödeme anında açılır.</p>
              <Button variant="secondary" asChild><Link href="/dashboard/billing/plans">Paketleri gör</Link></Button>
            </article>
          </Reveal>
          <Reveal index={2}>
            <article className={styles.entryCard} data-tone="violet">
              <span className={styles.entryCardIcon} aria-hidden="true"><BadgeCheck size={20} /></span>
              <h3>Paketleri karşılaştırın</h3>
              <p>AI yanıt hakkı, işletme, şube ve kullanıcı sınırları, raporlar ve destek; tüm farklar tek tabloda.</p>
              <Button variant="secondary" asChild><Link href="/dashboard/billing/plans#plan-matrix">Karşılaştır</Link></Button>
            </article>
          </Reveal>
        </div>
        {dialog}
      </section>
    );
  }

  // Değişiklik geçmişi az kayıtlıysa (≤3) ana kartın altında tam genişlik kısa liste; yan sütun boş kalmasın.
  const history = subscriptionTimeline.length ? subscriptionTimeline : [{ date: term.startLabel, title: `${displayPlanName(currentPlan)} başladı`, detail: trialing ? `${TRIAL_DAYS} gün ve toplam ${subscription.aiQuota.toLocaleString("tr-TR")} AI yanıtı.` : "Abonelik başladı." }];
  const compactHistory = history.length <= 3;
  // Ödenmemiş (deneme ya da satın alınmamış) pakette yenileme anahtarı ve ödeme süresi yerine tek cümle ve satın alma düğmesi.
  const expired = subscription.status === "trial_expired" || term.daysLeft === 0;
  // Enterprise sözleşmeyle (yönetim panelinden) atanır; self-servis satın alma yerine satış ekibine yönlendirilir.
  const contract = currentPlan.id === "enterprise" && !hasSub;
  const unpaidLine = trialing
    ? (expired ? `Deneme süreniz ${term.endLabel} tarihinde bitti. Devam etmek için paketi satın alın.` : `Deneme süreniz ${term.endLabel} tarihinde bitiyor. Kesintisiz devam etmek için paketi satın alın.`)
    : contract ? `Enterprise sözleşmeniz ${term.endLabel} tarihine kadar geçerli. Yenileme, limit ve kullanıcı değişiklikleri hesap yöneticinizle yapılır.`
    : expired ? `Paketiniz ${term.endLabel} tarihinde sona erdi. Devam etmek için paketi satın alın.` : `Paketiniz ${term.endLabel} tarihine kadar açık. Kesintisiz devam etmek için paketi satın alın.`;
  const settingsPanel = (
    <Reveal index={0}>
      <Panel id="subscription-settings" title={paid ? "Yenileme ve dönem" : "Abonelik"} description={paid ? "Paket yükseltme ve düşürme Planlar sayfasından yapılır." : undefined}>
        {paidReturn && !hasSub ? <p className={styles.successLine} role="status"><Check size={16} aria-hidden="true" />Ödemeniz alındı. Paketiniz birkaç saniye içinde açılır; fatura e-postanıza gönderilir.</p> : null}
        {billing && !live ? <p className={styles.saveError} role="alert"><AlertTriangle size={14} aria-hidden="true" />Online ödeme şu an kullanılamıyor. Birkaç dakika sonra tekrar deneyin; sorun sürerse destek@qualytiq.com adresine yazın.</p> : null}
        {pending && pendingPlan && hasSub ? (
          <div className={styles.pendingChange} role="status">
            <CalendarClock size={16} aria-hidden="true" />
            <span><strong>{pendingPlan.name} paketine geçiş planlandı.</strong> {term.endLabel} yenilemesinde uygulanır; o güne kadar {currentPlan.name} haklarınız sürer.</span>
            <Button variant="outline" onClick={() => void undoPending()} disabled={undoBusy}>{undoBusy ? "Geri alınıyor…" : "Geri al"}</Button>
          </div>
        ) : null}
        {errorLine(changeError)}
        {paid ? (
          <>
            <SettingRow title="Otomatik yenileme" description={autoRenew ? `Abonelik ${term.endLabel} tarihinde ${renewFromWallet ? "cüzdanınızdan" : "kayıtlı kartınızdan"} yenilenir.` : `Yenileme kapalı; abonelik ${term.endLabel} tarihinde sona erer. Açarsanız kesinti olmaz.`} control={<Switch checked={autoRenew} onCheckedChange={(value) => { if (value) void toggleRenew(true); else setRenewConfirm(true); }} label="Otomatik yenileme" disabled={renewBusy} />} />
            {renewInfo && autoRenew ? (
              <SettingRow title="Yenileme ödeme yöntemi"
                description={renewFromWallet
                  ? `Dönem sonunda tutar cüzdandan düşülür (bakiye ${formatUsd(renewInfo.balance)}); yetmezse 7 gün ek süre tanınır.`
                  : `Kart başarısız olursa bakiye yetiyorsa tutar otomatik cüzdandan alınır; yetmezse çekilmez. Bakiye ${formatUsd(renewInfo.balance)}.`}
                control={<SegmentedControl value={renewInfo.method} onValueChange={(value) => void changeMethod(value as "card" | "wallet")} ariaLabel="Yenileme ödeme yöntemi" disabled={methodBusy} className={styles.compactSegment}
                  options={[{ value: "card", label: "Kart", disabled: renewInfo.walletPlan && !renewInfo.card }, { value: "wallet", label: "Cüzdan" }]} />} />
            ) : null}
            {/* Ödeme süresi bilgi satırıdır; değer düz metindir (düğmeye benzeyen çip değil). */}
            <SettingRow title="Ödeme süresi" description={`${formatUsd(cycleTotal(currentPlan, currentCycle))} / dönem${CYCLE_FREE_MONTHS[currentCycle] ? ` · ${CYCLE_FREE_MONTHS[currentCycle]} ay ücretsiz` : ""}`} control={<span className={styles.settingValue}>{CYCLE_LABEL[currentCycle]}</span>} />
            {errorLine(cycleError)}
          </>
        ) : <p className={styles.bodyText} role="status">{unpaidLine}</p>}
        {contract ? null : <SettingRow title="Ek kullanıcı" description={extraUsers ? `${extraUsers} ek kullanıcı × ${formatUsd(EXTRA_USER_PRICE)} / ay` : `Paketinize dahil kullanıcı sayısını aştığınızda kullanıcı başı ${formatUsd(EXTRA_USER_PRICE)} / ay`} control={<Button variant="outline" onClick={() => setAddon("seat")}><Users size={16} aria-hidden="true" />Ek kullanıcı satın al</Button>} />}
        {contract ? null : <SettingRow title="Ek şube" description={planSub.extraBranches ? `${planSub.extraBranches} ek şube × ${formatUsd(ADDON_MONTHLY.branch)} / ay · toplam sınır ${planSub.branchLimit ?? "sınırsız"}` : `Paketinizde ${currentPlan.branches} şube var; üstü şube başı ${formatUsd(ADDON_MONTHLY.branch)} / ay`} control={<Button variant="outline" onClick={() => setAddon("branch")}><MapPin size={16} aria-hidden="true" />Ek şube satın al</Button>} />}
        {contract ? null : <SettingRow title="Ek AI yanıt paketi" description={`Tek seferlik: ${AI_PACKS.map((pack) => `${pack.replies} yanıt ${formatUsd(pack.price)}`).join(" · ")}; haklar kullanılana kadar geçerli`} control={<Button variant="outline" onClick={() => setAddon("ai")}><Sparkles size={16} aria-hidden="true" />Yanıt paketi al</Button>} />}
        <AddonPurchaseDialog kind={addon ?? "seat"} open={addon !== null} onClose={() => setAddon(null)} plan={currentPlan} used={addon === "ai" ? planSub.aiUsed : addon === "branch" ? branchCount : teamSize} limit={addon === "ai" ? planSub.aiQuota : addon === "branch" ? planSub.branchLimit ?? null : seatLimit} />
        <div className={styles.buttonRow}>
          {contract ? <Button variant="outline" asChild><Link href="/dashboard/billing/enterprise">Satış ekibiyle görüş</Link></Button>
            : <Button onClick={openPeriod} disabled={!live || (hasSub && !longerCycles.length)}><CreditCard size={16} aria-hidden="true" />{hasSub ? "Ödeme süresini uzat" : `${currentPlan.name} paketini satın al`}</Button>}
        </div>
        {hasSub && !longerCycles.length ? <p className={styles.note}><Info size={14} aria-hidden="true" />En uzun ödeme süresindesiniz (2 yıllık · 6 ay ücretsiz).</p> : null}
        {contract ? null : <p className={styles.note}><Info size={14} aria-hidden="true" />Fiyatlar USD’dir; Türk lirasıyla ödemede işlem anındaki kur uygulanır.</p>}
      </Panel>
    </Reveal>
  );
  // İptal kartı yalnız ödenmiş abonelikte (deneme ya da satın alınmamış pakette iptal edilecek bir şey yoktur).
  const cancelPanel = paid && !IS_TRIAL ? (
    <Reveal index={2}>
      <Panel id="subscription-cancel" title="Aboneliği iptal et">
        {cancelStep === "done"
          ? <p className={styles.successLine} role="status"><Check size={16} aria-hidden="true" />{hasSub ? "Aboneliğiniz dönem sonunda sona erecek;" : "İptal talebiniz iletildi;"} erişim {term.endLabel} tarihine kadar sürer.</p>
          : <div className={styles.detailStack}>
              <p className={styles.bodyText}>İptal ederseniz haklarınız dönem sonuna kadar sürer. Erken fesih cezası yoktur.</p>
              <div className={styles.buttonRow}><Button variant="destructive" onClick={() => { setCancelStep("confirm"); setCancelError(""); setCancelOpen(true); }}>İptal et</Button></div>
            </div>}
      </Panel>
    </Reveal>
  ) : null;
  const historyPanel = (
    <Reveal index={3}>
      <Panel id="subscription-timeline" title="Değişiklik geçmişi" className={styles.historyPanel}>
        {compactHistory ? (
          <ul className={styles.historyRows}>{history.map((item, index) => <li key={`${item.date}-${index}`}><p><strong>{item.title}</strong> · {item.detail}</p><time>{item.date}</time></li>)}</ul>
        ) : (
          <ol className={cn(styles.timeline, styles["mx-timeline"])}>{history.map((item, index) => <li key={`${item.date}-${index}`}><i aria-hidden="true" /><span><p><strong>{item.title}</strong> · {item.detail}</p><time>{item.date}</time></span></li>)}</ol>
        )}
      </Panel>
    </Reveal>
  );

  return (
    <section id="subscription" aria-label="Abonelik değişiklikleri">
      {embedded ? null : <SectionHeader menu="billing" view="plan" />}
      {compactHistory ? (
        <div className={styles.stack}>{settingsPanel}{cancelPanel}{historyPanel}</div>
      ) : (
        <Grid columns="aside" className={styles.equalHistory}>
          <div className={styles.stack}>{settingsPanel}{cancelPanel}</div>
          <div className={styles.stack}>{historyPanel}</div>
        </Grid>
      )}
      {dialog}
      <Dialog open={renewConfirm} onClose={() => { if (!renewBusy) setRenewConfirm(false); }} tone="danger" icon={<CalendarClock size={20} />} title="Otomatik yenileme kapatılsın mı?"
        description={<>{currentPlan.name} paketiniz <strong>{term.endLabel}</strong> tarihinde, dönem sonunda sona erecek. O güne kadar tüm haklarınız sürer; sonra AI yanıtlar, raporlar ve ücretli özellikler kapanır. Yenilemeyi istediğiniz zaman yeniden açabilirsiniz.</>}
        footer={<><Button variant="ghost" onClick={() => setRenewConfirm(false)} disabled={renewBusy}>Vazgeç</Button><Button variant="destructive" onClick={() => void toggleRenew(false)} disabled={renewBusy}>{renewBusy ? "Kapatılıyor…" : "Yenilemeyi kapat"}</Button></>}>
        {null}
      </Dialog>
      <Dialog open={cancelOpen} onClose={() => { if (cancelStep !== "busy") { setCancelOpen(false); setCancelStep("idle"); setCancelError(""); } }} tone="danger" icon={<AlertTriangle size={20} />} title="Aboneliği iptal et"
        description={<>{currentPlan.name} aboneliğiniz <strong>{term.endLabel}</strong> tarihinde sona erer.</>}
        footer={<><Button variant="ghost" onClick={() => { setCancelOpen(false); setCancelStep("idle"); setCancelError(""); }} disabled={cancelStep === "busy"}>Vazgeç</Button><Button variant="destructive" onClick={() => void cancel()} disabled={cancelStep === "busy"}>{cancelStep === "busy" ? "Gönderiliyor…" : hasSub ? "Dönem sonunda iptal et" : "İptal talebini gönder"}</Button></>}>
        <div className={styles.detailStack}>
          <div className={styles.chipGroup} role="group" aria-label="İptal nedeni"><span className={styles.fieldHint}>İptal nedeniniz (isteğe bağlı)</span><div>{cancelReasons.map((item) => <ToggleChip key={item} onClick={() => setReason(reason === item ? null : item)} active={reason === item}>{item}</ToggleChip>)}</div></div>
                    <ul className={styles.explain}>
                      <li>{hasSub ? "Otomatik yenileme durur;" : "İptal talep olarak faturalama ekibine iletilir; onaylanınca otomatik yenileme durur ve"} haklarınız <strong>{term.endLabel}</strong> tarihine kadar sürer.</li>
                      <li>Dönem sonunda AI yanıtlar, raporlar ve ücretli özellikler kapanır.</li>
                      <li>Erken fesih cezası yoktur; iade koşulları yandaki kurallardadır.</li>
                      <li>Hesabınız açık kaldıkça verileriniz korunur ve yeniden abone olabilirsiniz.</li>
                    </ul>
          {errorLine(cancelError)}
        </div>
      </Dialog>
    </section>
  );
}

/* ------------------------------------------------------------ Enterprise sözleşmesi */

const enterpriseNeeds = ["Çok katmanlı organizasyon", "Rol izinleri", "SLA", "CRM / ERP entegrasyonu", "WhatsApp Business", "Kurumsal rapor şablonu", "Onboarding ve eğitim"];

function Enterprise() {
  const reducedMotion = useReducedMotion();
  const [needs, setNeeds] = useState<string[]>([]);
  const [branches, setBranches] = useState("21–50");
  const [sent, setSent] = useState<"idle" | "busy" | "done">("idle");
  const [company, setCompany] = useState("");
  const [volume, setVolume] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const send = async () => {
    if (company.trim().length < 2) { setError("Kurum adını yazın."); return; }
    setSent("busy");
    setError("");
    try {
      await createTicket({ subject: `Enterprise görüşme talebi: ${company.trim()}`, category: "billing", priority: "normal", body: `Kurum: ${company.trim()}
Şube sayısı: ${branches}
Aylık yorum hacmi: ${volume || "belirtilmedi"}
İhtiyaçlar: ${needs.join(", ") || "belirtilmedi"}
Notlar: ${notes || "—"}` });
      setSent("done");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Talep gönderilemedi.");
      setSent("idle");
    }
  };
  return (
    <Page>
      <SectionHeader menu="billing" view="enterprise" />
      <Reveal index={0}>
        <ToneBand id="enterprise-hero-title" plan="enterprise" mark={<Building2 size={180} aria-hidden="true" />} eyebrow={<><Building2 size={14} aria-hidden="true" />Enterprise</>} title="Zincirler ve çok şubeli kurumlar için" description="Fiyat, süre ve SLA birebir görüşmeyle sözleşmeye yazılır; doğrudan satın alma yoktur."
          extra={<Button variant="secondary" onClick={() => { const target = document.getElementById("ent-company"); target?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "center" }); target?.focus({ preventScroll: true }); }}>Görüşme talep et</Button>}
          tiles={[
            { label: "İşletme / şube", value: "Sınırsız", note: "Hiyerarşik yapı" },
            { label: "Kullanıcı", value: "Sınırsız", note: "Rol izinleri düzenlenebilir" },
            { label: "Fiyat ve süre", value: "Teklifle", note: "Sözleşmeye yazılır" },
            { label: "Destek", value: "SLA", note: "Hesap yöneticisi" },
          ]} />
      </Reveal>
      <Grid columns="2" className={styles["mx-equal"]}>
        <Reveal index={1}><Panel id="sla" title="Destek ve SLA"><ul className={styles.checkBullets}>{["Erişilebilirlik ve kritik hata müdahale süreleri sözleşmeye yazılır", "Size atanmış bir hesap yöneticisi", "Taahhüdün altında kalınan ay için hizmet kredisi"].map((item) => <li key={item}><Check size={14} aria-hidden="true" />{item}</li>)}</ul></Panel></Reveal>
        <Reveal index={2}><Panel id="enterprise-roles" title="Kurumsal yetki"><ul className={styles.checkBullets}>{[...["Owner", "Admin", "Manager", "Viewer"].map(roleLabel), "Düzenlenebilir rol izinleri"].map((role) => <li key={role}><Check size={14} aria-hidden="true" />{role}</li>)}</ul></Panel></Reveal>
      </Grid>
      <Reveal index={3}>
        <Panel id="enterprise-steps" title="Satış ve kurulum süreci" description="Talepten canlıya geçişe kadar her adımda size atanmış ekip yanınızda.">
          <ol className={styles.salesSteps}>
            {enterpriseSalesSteps.map((step, index) => (
              <motion.li key={step.title} initial={reducedMotion ? false : { opacity: 0, y: 10 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.4 }} transition={{ duration: reducedMotion ? 0 : 0.32, delay: reducedMotion ? 0 : index * 0.07, ease: [0.23, 1, 0.32, 1] }}>
                <span aria-hidden="true">{index + 1}</span><strong>{step.title}</strong><p>{step.detail}</p>
              </motion.li>
            ))}
          </ol>
        </Panel>
      </Reveal>
        <Reveal index={4}>
          <Panel id="enterprise-contact" title="Satış ekibiyle görüşün" description="Bilgileriniz yalnız teklif hazırlığı için kullanılır.">
            {sent === "done" ? <p className={styles.successLine} role="status"><Check size={16} aria-hidden="true" />Talebiniz alındı; satış ekibi iletişime geçecek.</p> : (
              <div className={styles.formStack}>
                <div className={styles.field}><label htmlFor="ent-company" className={styles.fieldLabel}>Kurum adı</label><Input id="ent-company" placeholder="Kurum adı" value={company} onChange={(event) => setCompany(event.target.value)} /></div>
                <div className={styles.formGrid}>
                  <div className={styles.field}><span className={styles.fieldLabel}>Şube sayısı</span><UnifiedSelect value={branches} onValueChange={setBranches} ariaLabel="Şube sayısı" icon={<Building2 size={16} />} options={["6–20", "21–50", "51–200", "200+"].map((value) => ({ value, label: `${value} şube` }))} /></div>
                  <div className={styles.field}><label htmlFor="ent-volume" className={styles.fieldLabel}>Aylık yorum hacmi</label><Input id="ent-volume" inputMode="numeric" placeholder="Ör. 5000" value={volume} onChange={(event) => setVolume(event.target.value.replace(/[^0-9.]/g, ""))} /></div>
                </div>
                <div className={styles.chipGroup} role="group" aria-label="İhtiyaçlar"><span className={styles.fieldHint}>İhtiyaçlar</span><div>{enterpriseNeeds.map((need) => <ToggleChip key={need} onClick={() => setNeeds((current) => current.includes(need) ? current.filter((item) => item !== need) : [...current, need])} active={needs.includes(need)} showCheck>{need}</ToggleChip>)}</div></div>
                <div className={styles.field}><label htmlFor="ent-notes" className={styles.fieldLabel}>Notlar</label><Textarea id="ent-notes" rows={3} placeholder="Mevcut süreçler, kullanılan yazılımlar, güvenlik beklentileri" value={notes} onChange={(event) => setNotes(event.target.value)} /></div>
                {error ? <p className={styles.note} role="alert"><AlertTriangle size={14} aria-hidden="true" />{error}</p> : null}
                <Button onClick={() => void send()} disabled={sent === "busy"}>{sent === "busy" ? <LoaderCircle size={16} className={styles.spin} aria-hidden="true" /> : null}Görüşme talep et</Button>
              </div>
            )}
          </Panel>
        </Reveal>
    </Page>
  );
}
