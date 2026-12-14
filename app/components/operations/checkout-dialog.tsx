"use client";

import { AlertTriangle, BadgeCheck, Check, CreditCard, Info, LoaderCircle, LockKeyhole, RotateCcw } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { changeSubscriptionPlan, checkCoupon, closeCheckout, loadBillingProfile, loadWallet, openCheckout, payPlanWithWallet, type BillingConfig, type BillingProfileState } from "@/lib/billing/client";
import type { WalletSnapshot } from "@/lib/billing/wallet";
import { PaymentChoice } from "./payment-choice";
import { PaymentThanks, TaxSummary, useTaxRates } from "./payment-summary";
import { applyTax, taxLabel } from "@/lib/billing/tax";
import { CYCLES, CYCLE_FREE_MONTHS, CYCLE_LABEL, CYCLE_MONTHS, cycleTotal, type Cycle } from "@/lib/billing/cycles";
import { formatUsd, type Plan } from "@/lib/demo/operations-demo";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { cn } from "@/lib/utils";
import { KeyValueList } from "../workspace-kit";
import { BillingDetailsForm } from "./billing-details";
import styles from "./operations.module.css";

/*
 * Adım adım ödeme penceresi: 1 Süre → 2 Fatura bilgileri → 3 Ödeme. Solda koyu kart seçilen paketi, limitlerini ve dönem
 * tutarını her adımda gösterir. Paddle kart formu 3. adımda pencerenin içine gömülür (inline checkout); ödeme tamamlanınca
 * pencere başarı ekranına geçer, webhook aboneliği yazar ve panel eşitlenir.
 */

type Step = 0 | 1 | 2 | 3;
const STEPS = ["Süre", "Fatura bilgileri", "Ödeme"] as const;
/** Mevcut abonelikte kart Paddle'da kayıtlı: yalnız süre ve onay adımı var. */
const CHANGE_STEPS = ["Süre", "Onay"] as const;
const PLAN_RANK = ["trial", "starter", "growth", "pro", "enterprise"];

/** Mevcut abonelikten geçiş: yükseltme hemen ve oransal, düşürme dönem sonunda (sunucudaki changePlan ile aynı kural). */
export type PlanChange = { planId: string; planName: string; cycle: Cycle; total: number; daysLeft: number; endLabel: string };

/** Paket yükseliyorsa ya da aynı pakette süre uzuyorsa yükseltmedir. */
export function isUpgrade(change: PlanChange, planId: string, cycle: Cycle) {
  const from = PLAN_RANK.indexOf(change.planId);
  const to = PLAN_RANK.indexOf(planId);
  return to > from || (to === from && CYCLE_MONTHS[cycle] > CYCLE_MONTHS[change.cycle]);
}

/**
 * Bugün ödenecek tahmini tutar: kalan günler için mevcut dönemin kullanılmamış kısmı düşülür. Aynı sürede yalnız fark oransal
 * alınır; süre değişince yeni dönem bugün başlar ve kullanılmamış kısım kredi olur. Kesin tutarı Paddle hesaplar.
 */
export function prorateToday(change: PlanChange, newTotal: number, cycle: Cycle) {
  const periodDays = CYCLE_MONTHS[change.cycle] * 30;
  const unused = Math.min(1, Math.max(0, change.daysLeft / periodDays));
  const amount = cycle === change.cycle ? (newTotal - change.total) * unused : newTotal - change.total * unused;
  return Math.max(0, Math.round(amount * 100) / 100);
}
const FRAME_CLASS = "ql-checkout-frame";

/**
 * İçerik yüksekliği değişince (adım değişimi, fatura formunun açılması, alan eklenmesi) kap yumuşakça büyür/küçülür;
 * pencere birden sıçramaz. Azaltılmış harekette anında.
 */
export function AutoHeight({ children, reducedMotion }: { children: ReactNode; reducedMotion: boolean }) {
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | "auto">("auto");
  useEffect(() => {
    const node = inner.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => setHeight(Math.ceil(entry.borderBoxSize?.[0]?.blockSize ?? entry.target.getBoundingClientRect().height)));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return (
    <motion.div className={styles.autoHeight} initial={false} animate={{ height }} transition={{ duration: reducedMotion ? 0 : 0.28, ease: [0.23, 1, 0.32, 1] }}>
      <div ref={inner} className={styles.autoHeightInner}>{children}</div>
    </motion.div>
  );
}

export function CheckoutDialog({ open, onClose, plan, initialCycle, cycles = [...CYCLES], config, change: changeProp }: {
  open: boolean;
  onClose: () => void;
  /** Satın alınan paket (Plan özetindeki kartta seçilen). */
  plan: Plan | null;
  initialCycle: Cycle;
  /** Seçilebilen süreler; "Yıllığa geç" yalnız 12 ayı açar. */
  cycles?: Cycle[];
  config: BillingConfig | null;
  /** Verilirse mevcut abonelik değiştirilir: kart formu yerine onay adımı, yükseltmede oransal tutar. */
  change?: PlanChange;
}) {
  // Cüzdanla ödenen pakette değişiklik de cüzdandan yapılır: kart aboneliği olmadığı için yeni satın alma akışı kullanılır.
  const [wallet, setWallet] = useState<WalletSnapshot | null>(null);
  const [payWith, setPayWith] = useState<"card" | "wallet">("card");
  const [walletBusy, setWalletBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    loadWallet().then((next) => { if (alive) { setWallet(next); if (next.plan.walletPlan) setPayWith("wallet"); } }, () => { if (alive) setWallet(null); });
    return () => { alive = false; };
  }, [open]);
  const change = wallet?.plan.walletPlan ? undefined : changeProp;
  const live = Boolean(config?.enabled);
  const [step, setStep] = useState<Step>(0);
  const [cycle, setCycle] = useState<Cycle>(initialCycle);
  const [coupon, setCoupon] = useState("");
  const [showCoupon, setShowCoupon] = useState(false);
  const [couponNote, setCouponNote] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [profile, setProfile] = useState<BillingProfileState | null>(null);
  const [profileError, setProfileError] = useState("");
  const [editing, setEditing] = useState(false);
  const [payState, setPayState] = useState<"idle" | "loading" | "ready" | "preview" | "error">("idle");
  const [payError, setPayError] = useState("");
  const [changeState, setChangeState] = useState<"idle" | "busy">("idle");
  const [changeError, setChangeError] = useState("");
  const [doneNote, setDoneNote] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);

  // Her açılışta seçilen paket ve süreyle baştan başlar.
  const [openedWith, setOpenedWith] = useState<string | null>(null);
  const openKey = open && plan ? `${plan.id}:${initialCycle}` : null;
  if (openKey !== openedWith) {
    setOpenedWith(openKey);
    if (openKey) { setShowCoupon(false); setCoupon(""); setCouponNote(null); setStep(0); setCycle(initialCycle); setEditing(false); setPayState("idle"); setPayError(""); setChangeState("idle"); setChangeError(""); setDoneNote(""); }
  }

  // Fatura bilgileri pencere açılınca yüklenir; ikinci adıma gelindiğinde hazırdır.
  useEffect(() => {
    if (!open) return;
    let alive = true;
    loadBillingProfile().then((next) => { if (alive) { setProfile(next); setProfileError(""); } }).catch((failure) => { if (alive) setProfileError(failure instanceof Error ? failure.message : "Fatura bilgileri yüklenemedi."); });
    return () => { alive = false; };
  }, [open]);
  const taxRates = useTaxRates(open);

  const priceReady = (value: Cycle) => Boolean(plan && config?.prices?.[plan.id]?.[value]);
  const profileReady = Boolean(profile && !Object.keys(profile.problems).length);
  const months = CYCLE_MONTHS[cycle];
  const total = plan ? cycleTotal(plan, cycle) : 0;

  // İleri adımda içerik sağdan, geri adımda soldan gelir (mekânsal ilişki); azaltılmış harekette yalnız solma.
  const reducedMotion = useReducedMotion();
  const [direction, setDirection] = useState(1);
  const goTo = (next: Step) => {
    if (step === 2 && next !== 2) { closeCheckout(); setPayState("idle"); }
    setDirection(next > step ? 1 : -1);
    setStep(next);
    // Adım değişince odak yeni adımın başlığına gider; ekran okuyucu yeni adımı okur.
    window.requestAnimationFrame(() => heading.current?.focus());
  };
  const finish = () => { setDirection(1); setStep(3); window.requestAnimationFrame(() => heading.current?.focus()); };

  // Ödeme adımı: Paddle formu gömülü kaba yüklenir. Adım geçiş animasyonu bitip kap DOM'a girene kadar beklenir.
  useEffect(() => {
    if (!open || step !== 2 || payState !== "idle" || !plan || change || payWith !== "card") return;
    let frame = 0;
    let tries = 0;
    const start = () => {
      if (!document.querySelector(`.${FRAME_CLASS}`) && tries++ < 60) { frame = window.requestAnimationFrame(start); return; }
      setPayState("loading");
      openCheckout({ plan: plan.id, cycle, coupon: coupon.trim() || undefined }, { frameTarget: FRAME_CLASS, onCompleted: finish })
        .then((result) => setPayState(result.preview ? "preview" : "ready"))
        .catch((failure) => { setPayError(failure instanceof Error && failure.message ? failure.message : "Ödeme formu açılamadı. Lütfen tekrar deneyin."); setPayState("error"); });
    };
    frame = window.requestAnimationFrame(start);
    return () => window.cancelAnimationFrame(frame);
  }, [open, step, payState, plan, cycle, coupon, change, payWith]);

  const close = () => { closeCheckout(); onClose(); };
  const payFromWallet = async () => {
    if (!plan) return;
    setWalletBusy(true);
    setPayError("");
    try {
      const result = await payPlanWithWallet(plan.id, cycle);
      setDoneNote(`${plan.name} paketiniz açıldı; tutar cüzdanınızdan düşüldü. Dönem sonunda (${new Date(result.renewsAt).toLocaleDateString("tr-TR")}) cüzdanınızdan yenilenir.`);
      setPayState("idle");
      finish();
    } catch (failure) {
      setPayError(failure instanceof Error && failure.message ? failure.message : "Cüzdanla ödeme tamamlanamadı.");
    } finally {
      setWalletBusy(false);
    }
  };
  const chooseMethod = (next: "card" | "wallet") => { if (next === payWith) return; closeCheckout(); setPayState("idle"); setPayError(""); setPayWith(next); };

  const verifyCoupon = async () => {
    if (!coupon.trim() || !plan) return;
    try {
      const result = await checkCoupon(coupon.trim(), plan.id);
      setCouponNote({ tone: "ok", text: `${result.code}: ${result.kind === "percent" ? `%${result.value}` : formatUsd(result.value / 100)} indirim${result.duration === "once" ? " (ilk ödeme)" : result.duration === "forever" ? " (her dönem)" : ""}` });
    } catch (failure) {
      setCouponNote({ tone: "error", text: failure instanceof Error && failure.message ? failure.message : "Kupon doğrulanamadı." });
    }
  };

  // Değişiklik onayı: kayıtlı kartla Paddle aboneliği güncellenir; düşürme dönem sonuna planlanır.
  const applyChange = async () => {
    if (!plan || !change) return;
    setChangeState("busy");
    setChangeError("");
    try {
      const result = await changeSubscriptionPlan(plan.id, cycle);
      setDoneNote(result.applied === "now" ? "Yeni haklarınız açıldı; kalan günlerin farkı kayıtlı kartınızdan oransal tahsil edildi."
        : result.applied === "none" ? "Paketiniz değişmedi."
        : `Geçiş ${change.endLabel} yenilemesinde uygulanacak. O güne kadar ${change.planName} haklarınız sürer; Abonelik sayfasından geri alabilirsiniz.`);
      finish();
    } catch (failure) {
      setChangeError(failure instanceof Error && failure.message ? failure.message : "Değişiklik uygulanamadı. Lütfen tekrar deneyin.");
    } finally {
      setChangeState("idle");
    }
  };

  if (!plan) return null;
  const upgrade = change ? isUpgrade(change, plan.id, cycle) : true;
  const today = change ? prorateToday(change, total, cycle) : total;
  const samePlan = change?.planId === plan.id;
  // Vergi fatura ülkesine göre (2026-12-11 · 6): kartla ödenecek tutara eklenir; cüzdan ödemesinde ayrıca alınmaz.
  const tax = applyTax(change ? today : total, profile?.profile.country, taxRates);
  const paidTotal = payWith === "wallet" && !change ? total : tax.known ? tax.total : tax.subtotal;
  const dialogTitle = !change ? `${plan.name} paketini satın al` : samePlan ? "Ödeme süresini değiştir" : upgrade ? `${plan.name} paketine yükselt` : `${plan.name} paketine geç`;
  const stepLabels: readonly string[] = change ? CHANGE_STEPS : STEPS;
  const titles: Record<Step, string> = { 0: "Süre", 1: "Fatura bilgileri", 2: "Ödeme", 3: change ? (upgrade ? "Paketiniz güncellendi" : "Geçiş planlandı") : payState === "preview" ? "Önizleme tamamlandı" : "Ödemeniz alındı" };
  if (change) titles[1] = "Onay";
  const periodLabel = (value: Cycle) => (CYCLE_MONTHS[value] === 1 ? "ay" : CYCLE_MONTHS[value] === 12 ? "yıl" : "2 yıl");
  const ease = [0.23, 1, 0.32, 1] as const;
  const stepMotion = {
    initial: (dir: number) => (reducedMotion ? { opacity: 0 } : { opacity: 0, x: 24 * dir }),
    animate: { opacity: 1, x: 0, transition: { duration: reducedMotion ? 0.12 : 0.26, ease } },
    exit: (dir: number) => (reducedMotion ? { opacity: 0, transition: { duration: 0.1 } } : { opacity: 0, x: -24 * dir, transition: { duration: 0.16, ease } }),
  };

  const footer = step === 3 ? (
    <Button type="button" onClick={close}>Panele dön</Button>
  ) : step === 0 ? (
    <><Button type="button" variant="ghost" onClick={close}>Vazgeç</Button><Button type="button" onClick={() => goTo(1)} disabled={!live || !priceReady(cycle)}>Devam et</Button></>
  ) : step === 1 && change ? (
    <><Button type="button" variant="ghost" onClick={() => goTo(0)}>Geri</Button><Button type="button" onClick={() => void applyChange()} disabled={changeState === "busy" || !live}>{changeState === "busy" ? <LoaderCircle size={16} className={styles.spin} aria-hidden="true" /> : null}{upgrade ? `Onayla ve öde · ${formatUsd(today)}` : "Dönem sonunda geç"}</Button></>
  ) : step === 1 ? (
    <><Button type="button" variant="ghost" onClick={() => goTo(0)}>Geri</Button>{profileReady && !editing ? <Button type="button" onClick={() => goTo(2)}>Ödemeye geç</Button> : null}</>
  ) : payWith === "wallet" ? (
    <><Button type="button" variant="ghost" onClick={() => goTo(1)}>Geri</Button><Button type="button" onClick={() => void payFromWallet()} disabled={walletBusy || (wallet?.balance ?? 0) < total}>{walletBusy ? <LoaderCircle size={16} className={styles.spin} aria-hidden="true" /> : null}Cüzdandan öde · {formatUsd(total)}</Button></>
  ) : (
    <Button type="button" variant="ghost" onClick={() => goTo(1)}>Geri</Button>
  );

  return (
    <Dialog open={open} onClose={close} size="xl" icon={step === 3 ? <Check size={20} /> : <CreditCard size={20} />} title={step === 3 ? titles[3] : dialogTitle} footer={footer}>
      <section className={styles.checkoutLayout}>
        {/* Seçilen paket: her adımda ne alındığı ve limitleri görünür. */}
        <aside className={styles.checkoutPlan} data-plan={plan.id} aria-label="Seçilen paket">
          <span className={styles.checkoutPlanEyebrow}><BadgeCheck size={14} aria-hidden="true" />{change ? (samePlan ? "Paketiniz" : "Yeni paket") : "Seçilen paket"}</span>
          <strong className={styles.checkoutPlanName}>{plan.name}</strong>
          {/* Süre değişince tutar sayarak geçer (AnimatedNumber, azaltılmış harekette anında). */}
          <p className={styles.checkoutPlanPrice}><b><AnimatedNumber value={total} decimals={2} animateOnMount={false} /> USD</b> / {periodLabel(cycle)}</p>
          <p className={styles.checkoutPlanNote}>{months > 1 ? `Ayda ${formatUsd(Math.round((total / months) * 100) / 100)} · ${CYCLE_FREE_MONTHS[cycle]} ay ücretsiz · ` : ""}vergi Paddle&apos;da eklenir</p>
          <ul className={styles.checkoutPlanLimits}>
            <li><span>AI yanıt</span><b>{plan.aiReplies}</b></li>
            <li><span>İşletme</span><b>{plan.businesses}</b></li>
            <li><span>Şube</span><b>{plan.branches}</b></li>
            <li><span>Kullanıcı</span><b>{plan.users}</b></li>
            <li><span>Destek</span><b>{plan.support}</b></li>
          </ul>
          <ul className={styles.checkoutPlanFeatures}>
            {plan.features.slice(2).map((item) => <li key={item}><Check size={14} aria-hidden="true" />{item}</li>)}
          </ul>
        </aside>

        <div className={styles.checkoutMain}>
          {step < 3 ? (
            <ol className={styles.checkoutSteps} aria-label="Ödeme adımları">
              {stepLabels.map((label, index) => {
                const done = step > index;
                return (
                  <li key={label} data-state={done ? "done" : step === index ? "current" : "todo"} aria-current={step === index ? "step" : undefined}>
                    <span aria-hidden="true">{done ? <Check size={13} strokeWidth={2.6} /> : index + 1}</span>
                    {label}
                    {done ? <span className="sr-only"> (tamamlandı)</span> : null}
                  </li>
                );
              })}
            </ol>
          ) : null}
          {/* Adım başlığı yalnız ekran okuyucu ve odak için; görsel olarak adım göstergesi yeterli. */}
          <h3 ref={heading} tabIndex={-1} className="sr-only">{titles[step]}</h3>

          <AutoHeight reducedMotion={reducedMotion}>
          <AnimatePresence mode="wait" initial={false} custom={direction}>
            <motion.div key={step} className={styles.checkoutStep} custom={direction} variants={stepMotion} initial="initial" animate="animate" exit="exit">
          {step === 0 ? (
            <>
              {!live ? <p className={styles.saveError} role="alert"><AlertTriangle size={14} aria-hidden="true" />Online ödeme şu an kullanılamıyor. Biraz sonra tekrar deneyin.</p> : null}
              <div className={styles.cycleChoices} role="radiogroup" aria-label="Abonelik süresi">
                {cycles.map((value) => {
                  const disabled = live && !priceReady(value);
                  const amount = cycleTotal(plan, value);
                  const count = CYCLE_MONTHS[value];
                  return (
                    <label key={value} className={cn(styles.cycleChoice, value === cycle && styles.cycleChoiceActive)} data-disabled={disabled || undefined}>
                      {/* Kendi AnimatePresence kapsamı: dıştaki adım geçişinin initial={false} ayarı bu animasyonu kapatmasın. */}
                      <AnimatePresence>
                      {value === cycle ? (
                        <motion.span key="active" className={styles.cycleActiveLayer} aria-hidden="true" exit={{ opacity: 0, transition: { duration: reducedMotion ? 0 : 0.15 } }}>
                          <motion.span className={styles.cycleHighlight} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: reducedMotion ? 0 : 0.2 }} />
                          {/* Seçilen kartın mor çerçevesi sol üst köşeden başlayıp kartın çevresini sararak çizilir. */}
                          <svg className={styles.cycleRing}>
                            <motion.rect x="1" y="1" rx="14" ry="14" width="100%" height="100%" style={{ width: "calc(100% - 2px)", height: "calc(100% - 2px)" }} initial={{ pathLength: reducedMotion ? 1 : 0 }} animate={{ pathLength: 1 }} transition={{ duration: reducedMotion ? 0 : 0.6, ease: [0.65, 0, 0.35, 1] }} />
                          </svg>
                        </motion.span>
                      ) : null}
                      </AnimatePresence>
                      {CYCLE_FREE_MONTHS[value] ? <em className={styles.cycleBadge}>{CYCLE_FREE_MONTHS[value]} ay ücretsiz</em> : null}
                      <input className="sr-only" type="radio" name="checkout-cycle" value={value} checked={value === cycle} disabled={disabled} onChange={() => setCycle(value)} />
                      <strong>{count} ay</strong>
                      <b>{formatUsd(amount)}</b>
                      <small>{count === 1 ? "Her ay yenilenir" : `Ayda ${formatUsd(Math.round((amount / count) * 100) / 100)}`}</small>
                    </label>
                  );
                })}
              </div>
              <p className={styles.fieldHint}>Süre sonunda aynı süreyle otomatik yenilenir; istediğiniz an iptal edebilirsiniz.</p>
              {change ? null : showCoupon ? (
                <div className={styles.field}>
                  <label className={styles.fieldLabel} htmlFor="checkout-coupon">Kupon kodu</label>
                  <Input id="checkout-coupon" value={coupon} maxLength={24} onChange={(event) => { setCoupon(event.target.value.toUpperCase()); setCouponNote(null); }} onBlur={() => void verifyCoupon()} autoComplete="off" />
                  {couponNote ? <span className={couponNote.tone === "ok" ? styles.fieldHint : styles.saveError} role={couponNote.tone === "ok" ? "status" : "alert"}>{couponNote.text}</span> : null}
                </div>
              ) : (
                <div><Button type="button" variant="link" onClick={() => { setShowCoupon(true); window.requestAnimationFrame(() => document.getElementById("checkout-coupon")?.focus()); }}>Kupon kodum var</Button></div>
              )}
            </>
          ) : null}

          {step === 1 && change ? (
            <>
              <KeyValueList items={[
                { label: "Geçiş", value: `${change.planName} · ${CYCLE_LABEL[change.cycle]} → ${plan.name} · ${CYCLE_LABEL[cycle]}` },
                { label: "Yeni dönem tutarı", value: `${formatUsd(total)} / ${periodLabel(cycle)}` },
                ...(upgrade ? [] : [{ label: "Uygulanma tarihi", value: `${change.endLabel} · sonraki yenileme` }]),
              ]} />
              {upgrade ? <TaxSummary line={tax} subtotalLabel="Oransal fark" totalLabel="Bugün ödenecek (tahmini)" /> : null}
              <p className={styles.fieldHint}><Info size={14} aria-hidden="true" />{upgrade
                ? `Geçiş hemen uygulanır. Mevcut dönemin kalan ${change.daysLeft} gününün kullanılmamış kısmı düşülür; kesin tutarı Paddle hesaplar ve kayıtlı kartınızdan tahsil eder.`
                : `Ödediğiniz dönemin sonuna kadar ${change.planName} haklarınız sürer; iade ya da kredi oluşmaz. Yenilemeye kadar geri alabilirsiniz.`}</p>
              {changeError ? <p className={styles.saveError} role="alert"><AlertTriangle size={14} aria-hidden="true" />{changeError}</p> : null}
            </>
          ) : null}

          {step === 1 && !change ? (
            profileError ? <p className={styles.saveError} role="alert"><AlertTriangle size={14} aria-hidden="true" />{profileError}</p>
              : !profile ? <p className={styles.fieldHint}><LoaderCircle size={14} className={styles.spin} aria-hidden="true" />Yükleniyor…</p>
              : editing || !profileReady ? (
                <BillingDetailsForm initial={profile.profile} problems={profile.problems} submitLabel="Kaydet ve ödemeye geç" onCancel={profileReady ? () => setEditing(false) : undefined} onSaved={(next) => { setProfile(next); setEditing(false); goTo(2); }} />
              ) : (
                <div className={styles.checkoutCard}>
                  <div>
                    <strong>{profile.profile.name}</strong>
                    <span>{[profile.profile.taxNumber, profile.profile.taxOffice].filter(Boolean).join(" · ")}</span>
                    <span>{[profile.profile.address, profile.profile.city].filter(Boolean).join(", ")}</span>
                    <span>{profile.profile.email}</span>
                  </div>
                  <Button type="button" variant="ghost" onClick={() => setEditing(true)}>Düzenle</Button>
                </div>
              )
          ) : null}

          {step === 2 ? (
            <>
              {wallet ? <PaymentChoice value={payWith} onChange={chooseMethod} wallet={wallet} amount={total} cardAllowed={!wallet.plan.walletPlan} /> : null}
              {payWith === "wallet" ? (
                <>
                  <KeyValueList items={[{ label: "Paket", value: `${plan.name} · ${CYCLE_LABEL[cycle]}` }, { label: "Yenileme", value: "Dönem sonunda cüzdandan; bakiye yetmezse 7 gün süre tanınır" }]} />
                  <TaxSummary line={tax} subtotalLabel="Paket tutarı" totalLabel="Cüzdandan düşülecek" taxNote="Cüzdan yüklemesinde alındı" />
                  {payError ? <p className={styles.saveError} role="alert"><AlertTriangle size={14} aria-hidden="true" />{payError}</p> : null}
                  <p className={styles.fieldHint}><Info size={14} aria-hidden="true" />Önce hediye kredi, sonra ödenmiş bakiye kullanılır.</p>
                </>
              ) : <>
              {payState === "error" ? (
                <div className={styles.detailStack}>
                  <p className={styles.saveError} role="alert"><AlertTriangle size={14} aria-hidden="true" />{payError}</p>
                  <div className={styles.buttonRow}><Button type="button" variant="outline" onClick={() => { setPayError(""); setPayState("idle"); }}><RotateCcw size={16} aria-hidden="true" />Tekrar dene</Button></div>
                </div>
              ) : null}
              {payState === "loading" ? <p className={styles.fieldHint} role="status"><LoaderCircle size={14} className={styles.spin} aria-hidden="true" />Güvenli ödeme formu yükleniyor…</p> : null}
              <TaxSummary line={tax} subtotalLabel={`${plan.name} · ${CYCLE_LABEL[cycle]}`} totalLabel="Bugün ödenecek (tahmini)" />
              <div className={cn(FRAME_CLASS, styles.checkoutFrame)} hidden={payState === "error"} />
              {payState === "preview" ? (
                // Yalnız yerel geliştirme sunucusunda, Paddle anahtarları yokken görünür; abonelik değişmez.
                <div className={styles.checkoutPreview}>
                  <strong>Önizleme modu</strong>
                  <p>Paddle anahtarları girildiğinde güvenli kart formu burada açılır. Bu düğme yalnız akışı gösterir; ödeme alınmaz, paketiniz değişmez.</p>
                  <div><Button type="button" onClick={finish}><CreditCard size={16} aria-hidden="true" />Ödemeyi tamamla (önizleme)</Button></div>
                </div>
              ) : null}
              <p className={styles.fieldHint}><LockKeyhole size={14} aria-hidden="true" />Ödeme Paddle&apos;ın şifreli formunda alınır; vergi ve fatura Paddle tarafından düzenlenir.</p>
              </>}
            </>
          ) : null}

          {step === 3 ? (
            <PaymentThanks
              title={change ? titles[3] : payState === "preview" ? "Önizleme tamamlandı" : "Teşekkür ederiz!"}
              message={change || doneNote ? doneNote : payState === "preview" ? `Gerçek ödemede bu ekranda ${plan.name} paketinin açıldığı bildirilir ve fatura ${profile?.profile.email || "fatura e-postanıza"} adresine gönderilir.` : `${plan.name} paketiniz birkaç saniye içinde açılır. Fatura ${profile?.profile.email || "fatura e-postanıza"} adresine gönderilir.`}
              rows={change && !upgrade ? [] : [
                { label: "Paket", value: `${plan.name} · ${CYCLE_LABEL[cycle]}` },
                { label: "Ödeme yöntemi", value: change ? "Kayıtlı kart" : payWith === "wallet" ? "Cüzdan" : "Kart" },
                ...(payWith !== "wallet" && tax.known && tax.tax ? [{ label: taxLabel(tax), value: formatUsd(tax.tax) }] : []),
                { label: change ? "Bugün ödenen (tahmini)" : "Ödenen", value: formatUsd(paidTotal) },
              ]}
            />
          ) : null}
            </motion.div>
          </AnimatePresence>
          </AutoHeight>
        </div>
      </section>
    </Dialog>
  );
}
