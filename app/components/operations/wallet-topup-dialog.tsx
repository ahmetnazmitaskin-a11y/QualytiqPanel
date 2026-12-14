"use client";

import { AlertTriangle, Check, Info, LoaderCircle, LockKeyhole, Wallet } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { loadBillingProfile, topUpWallet, type BillingProfileState } from "@/lib/billing/client";
import { taxLabel } from "@/lib/billing/tax";
import { GIFT_EXPIRY_MONTHS, WALLET_PACKS, formatUsd, walletPackBonus } from "@/lib/billing/wallet";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { KeyValueList } from "../workspace-kit";
import { BillingDetailsForm } from "./billing-details";
import { AutoHeight } from "./checkout-dialog";
import { PaymentThanks, TaxSummary, useTaxLine } from "./payment-summary";
import styles from "./operations.module.css";

/*
 * Cüzdana yükleme penceresi: paket satın alma penceresiyle aynı düzen. 1 Fatura bilgileri → 2 Ödeme → teşekkür ekranı.
 * Tutar sayfada seçilir ve pencerede değiştirilemez (2026-12-11 · 6, kullanıcı kararı); ödeme adımında fatura ülkesine göre vergi gösterilir.
 * Solda koyu özet kartı her adımda ödenecek tutarı ve hediye krediyi gösterir. Ödeme kayıtlı karttan Paddle ile alınır;
 * yerel önizlemede bakiye doğrudan eklenir. Fatura Faturalar sayfasına düşer.
 */

type Step = 1 | 2 | 3;
const STEPS = ["Fatura bilgileri", "Ödeme"] as const;

export function WalletTopUpDialog({ open, onClose, initialPack, preview, onDone }: { open: boolean; onClose: () => void; initialPack: string; preview: boolean; onDone: () => void }) {
  const [step, setStep] = useState<Step>(1);
  const [profile, setProfile] = useState<BillingProfileState | null>(null);
  const [profileError, setProfileError] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const reducedMotion = useReducedMotion();
  const [direction, setDirection] = useState(1);

  // Her açılışta sayfada seçilen tutarla baştan başlar.
  const [openedWith, setOpenedWith] = useState<string | null>(null);
  const openKey = open ? initialPack : null;
  if (openKey !== openedWith) {
    setOpenedWith(openKey);
    if (openKey) { setStep(1); setEditing(false); setBusy(false); setError(""); setPending(false); }
  }

  useEffect(() => {
    if (!open) return;
    let alive = true;
    loadBillingProfile().then((next) => { if (alive) { setProfile(next); setProfileError(""); } }).catch((failure) => { if (alive) setProfileError(failure instanceof Error ? failure.message : "Fatura bilgileri yüklenemedi."); });
    return () => { alive = false; };
  }, [open]);

  const selected = WALLET_PACKS.find((item) => item.id === initialPack) ?? WALLET_PACKS[0];
  const bonus = walletPackBonus(selected);
  const profileReady = Boolean(profile && !Object.keys(profile.problems).length);
  const tax = useTaxLine(selected.amount, profile?.profile.country, open);

  const goTo = (next: Step) => {
    setDirection(next > step ? 1 : -1);
    setStep(next);
    window.requestAnimationFrame(() => heading.current?.focus());
  };
  const close = () => { if (!busy) onClose(); };
  const pay = async () => {
    setBusy(true);
    setError("");
    try {
      const result = await topUpWallet(selected.id);
      setPending(Boolean(result.pending));
      onDone();
      goTo(3);
    } catch (failure) {
      setError(failure instanceof Error && failure.message ? failure.message : "Yükleme tamamlanamadı. Lütfen yeniden deneyin.");
    } finally {
      setBusy(false);
    }
  };

  const titles: Record<Step, string> = { 1: "Fatura bilgileri", 2: "Ödeme", 3: pending ? "Ödemeniz alınıyor" : "Teşekkür ederiz" };
  const ease = [0.23, 1, 0.32, 1] as const;
  const stepMotion = {
    initial: (dir: number) => (reducedMotion ? { opacity: 0 } : { opacity: 0, x: 24 * dir }),
    animate: { opacity: 1, x: 0, transition: { duration: reducedMotion ? 0.12 : 0.26, ease } },
    exit: (dir: number) => (reducedMotion ? { opacity: 0, transition: { duration: 0.1 } } : { opacity: 0, x: -24 * dir, transition: { duration: 0.16, ease } }),
  };

  const footer = step === 3 ? (
    <Button type="button" onClick={close}>Tamam</Button>
  ) : step === 1 ? (
    <><Button type="button" variant="ghost" onClick={close}>Vazgeç</Button>{profileReady && !editing ? <Button type="button" onClick={() => goTo(2)}>Ödemeye geç</Button> : null}</>
  ) : (
    <><Button type="button" variant="ghost" onClick={() => goTo(1)} disabled={busy}>Geri</Button><Button type="button" onClick={() => void pay()} disabled={busy}>{busy ? <LoaderCircle size={16} className={styles.spin} aria-hidden="true" /> : null}{formatUsd(tax.known ? tax.total : selected.amount)} öde</Button></>
  );

  return (
    <Dialog open={open} onClose={close} size="xl" icon={step === 3 ? <Check size={20} /> : <Wallet size={20} />} title={step === 3 ? titles[3] : "Cüzdana yükle"} footer={footer}>
      <section className={styles.checkoutLayout}>
        <aside className={styles.checkoutPlan} data-plan="enterprise" aria-label="Yükleme özeti">
          <span className={styles.checkoutPlanEyebrow}><Wallet size={14} aria-hidden="true" />Cüzdan yüklemesi</span>
          <strong className={styles.checkoutPlanName}><AnimatedNumber value={selected.amount + bonus} decimals={Number.isInteger(selected.amount + bonus) ? 0 : 2} animateOnMount={false} /> $</strong>
          <p className={styles.checkoutPlanNote}>cüzdanınıza eklenir · tutar bu pencerede değişmez</p>
          <ul className={styles.checkoutPlanLimits}>
            <li><span>Ödenecek</span><b>{formatUsd(selected.amount)}</b></li>
            <li><span>Hediye kredi</span><b>+{formatUsd(bonus)} (%{selected.bonus})</b></li>
            <li><span>Hediye geçerliliği</span><b>{GIFT_EXPIRY_MONTHS} ay</b></li>
            <li><span>Fatura</span><b>Faturalar sayfasına düşer</b></li>
          </ul>
          <ul className={styles.checkoutPlanFeatures}>
            <li><Check size={14} aria-hidden="true" />Paket, ek kullanıcı ve AI paketlerinde kullanılır</li>
            <li><Check size={14} aria-hidden="true" />Önce hediye kredi harcanır</li>
            <li><Check size={14} aria-hidden="true" />Hediye kredi nakde çevrilmez</li>
          </ul>
        </aside>

        <div className={styles.checkoutMain}>
          {step < 3 ? (
            <ol className={styles.checkoutSteps} aria-label="Yükleme adımları">
              {STEPS.map((label, index) => {
                const done = step > index + 1;
                const current = step === index + 1;
                return (
                  <li key={label} data-state={done ? "done" : current ? "current" : "todo"} aria-current={current ? "step" : undefined}>
                    <span aria-hidden="true">{done ? <Check size={13} strokeWidth={2.6} /> : index + 1}</span>
                    {label}
                    {done ? <span className="sr-only"> (tamamlandı)</span> : null}
                  </li>
                );
              })}
            </ol>
          ) : null}
          <h3 ref={heading} tabIndex={-1} className="sr-only">{titles[step]}</h3>

          <AutoHeight reducedMotion={reducedMotion}>
            <AnimatePresence mode="wait" initial={false} custom={direction}>
              <motion.div key={step} className={styles.checkoutStep} custom={direction} variants={stepMotion} initial="initial" animate="animate" exit="exit">
                {step === 1 ? (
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
                    <KeyValueList items={[
                      { label: "Yükleme", value: `${formatUsd(selected.amount)} + ${formatUsd(bonus)} hediye` },
                      { label: "Ödeme yöntemi", value: "Kayıtlı kart (Paddle)" },
                      { label: "Fatura", value: profile?.profile.email ? `${profile.profile.name} · ${profile.profile.email}` : "Fatura bilgileriniz" },
                    ]} />
                    <TaxSummary line={tax} subtotalLabel="Yükleme tutarı" totalLabel="Bugün ödenecek" />
                    {preview ? <p className={styles.fieldHint}><Info size={14} aria-hidden="true" />Yerel önizleme: ödeme alınmaz, bakiye doğrudan eklenir.</p> : null}
                    {error ? <p className={styles.saveError} role="alert"><AlertTriangle size={14} aria-hidden="true" />{error}</p> : null}
                    <p className={styles.fieldHint}><LockKeyhole size={14} aria-hidden="true" />Ödeme Paddle üzerinden kayıtlı kartınızdan alınır; fatura Faturalar sayfasına düşer.</p>
                  </>
                ) : null}

                {step === 3 ? (
                  <PaymentThanks
                    title={pending ? "Ödemeniz alınıyor" : "Teşekkür ederiz!"}
                    message={pending
                      ? `Ödeme onaylanınca (genellikle birkaç saniye) ${formatUsd(selected.amount)} bakiye ve ${formatUsd(bonus)} hediye kredi cüzdanınıza eklenir.`
                      : `${formatUsd(selected.amount)} bakiye ve ${formatUsd(bonus)} hediye kredi cüzdanınıza eklendi.`}
                    rows={[
                      { label: "Yükleme", value: formatUsd(selected.amount) },
                      { label: "Hediye kredi", value: `+${formatUsd(bonus)}` },
                      ...(tax.known && tax.tax ? [{ label: taxLabel(tax), value: formatUsd(tax.tax) }] : []),
                      { label: "Ödenen", value: formatUsd(tax.known ? tax.total : selected.amount) },
                      { label: "Fatura", value: profile?.profile.email || "Faturalar sayfası" },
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
