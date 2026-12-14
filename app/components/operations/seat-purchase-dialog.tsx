"use client";

import { Check, Info, LoaderCircle, MapPin, Minus, Plus, Sparkles, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ADDON_MAX, AI_PACKS, addonCycleUnit, type AddonKind } from "@/lib/billing/addons";
import { buyAiPack, loadBillingProfile, loadWallet, setAddonQuantity } from "@/lib/billing/client";
import { taxLabel } from "@/lib/billing/tax";
import { PaymentThanks, TaxSummary, useTaxLine } from "./payment-summary";
import type { WalletSnapshot } from "@/lib/billing/wallet";
import { PaymentChoice } from "./payment-choice";
import { CYCLE_LABEL } from "@/lib/billing/cycles";
import { useSubscription } from "@/lib/customer/client";
import { formatUsd, type Plan } from "@/lib/demo/operations-demo";
import { cn } from "@/lib/utils";
import styles from "./operations.module.css";

/*
 * Ek satın alma penceresi — paket ödeme penceresiyle aynı iki sütunlu kart düzeni (solda paketin renginde özet, sağda seçim).
 * - Ek kullanıcı / ek şube: aboneliğe adetli kalem olarak eklenir; artış kayıtlı karttan hemen ve kalan günlere oransal tahsil
 *   edilir, sonraki dönemlerde paketle birlikte faturalanır (lib/billing/paddle.ts › setAddon).
 * - Ek AI yanıt paketi: tek seferlik ücret; haklar ödeme onaylanınca eklenir ve kullanılana kadar geçerlidir (buyAiPack).
 * Ücretli aboneliği olmayan hesapta (deneme) satın alma yapılamaz; sunucu da aynı kuralı uygular.
 */

export type AddonDialogKind = AddonKind | "ai";

const COPY: Record<AddonDialogKind, { title: string; unit: string; intro: string; icon: typeof Users }> = {
  seat: { title: "Ek kullanıcı satın al", unit: "kullanıcı", icon: Users, intro: "Paketinizi değiştirmeden ekibinize kullanıcı ekleyin. Ücret aboneliğinize eklenir; bu dönemin kalan günleri için oransal tahsil edilir." },
  branch: { title: "Ek şube satın al", unit: "şube", icon: MapPin, intro: "Paketinizin şube sınırının üstüne şube ekleyin. Ücret aboneliğinize eklenir; bu dönemin kalan günleri için oransal tahsil edilir." },
  ai: { title: "Ek AI yanıt paketi", unit: "yanıt", icon: Sparkles, intro: "Bu ayki AI yanıt hakkınız yetmiyorsa tek seferlik paket alın. Haklar kullanılana kadar geçerlidir; düzenli ihtiyaçta paket yükseltmek daha ekonomiktir." },
};

export function AddonPurchaseDialog({ open, onClose, kind, plan, used, limit }: {
  open: boolean;
  onClose: () => void;
  kind: AddonDialogKind;
  plan: Plan | null | undefined;
  /** Kullanılan miktar (üye + bekleyen davet, şube ya da AI yanıtı). */
  used: number;
  /** Şu anki toplam sınır; null = sınırsız. */
  limit: number | null;
}) {
  const subscription = useSubscription();
  const cycle = subscription.billingCycle ?? "monthly";
  const current = kind === "seat" ? subscription.extraSeats ?? 0 : kind === "branch" ? subscription.extraBranches ?? 0 : 0;
  const paid = Boolean(subscription.hasProviderSubscription) || (subscription.plan !== "trial" && subscription.status === "active");
  const [count, setCount] = useState(1);
  const [pack, setPack] = useState<string>(AI_PACKS[0].id);
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [openedFor, setOpenedFor] = useState(false);
  // Ek AI paketi cüzdan bakiyesiyle de ödenebilir (2026-12-11); bakiye pencere açılınca okunur.
  const [wallet, setWallet] = useState<WalletSnapshot | null>(null);
  const [payWith, setPayWith] = useState<"card" | "wallet">("card");
  useEffect(() => {
    if (!open) return;
    let alive = true;
    loadWallet().then((next) => { if (alive) { setWallet(next); if (next.plan.walletPlan) setPayWith("wallet"); } }, () => { if (alive) setWallet(null); });
    return () => { alive = false; };
  }, [open]);
  // Vergi fatura ülkesine göre (2026-12-11 · 6); ülke fatura profilinden okunur.
  const [country, setCountry] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    loadBillingProfile().then((next) => { if (alive) setCountry(next.profile.country); }, () => undefined);
    return () => { alive = false; };
  }, [open]);
  if (open !== openedFor) {
    setOpenedFor(open);
    if (open) { setCount(1); setPack(AI_PACKS[0].id); setState("idle"); setError(""); setNote(""); setPayWith("card"); }
  }

  const copy = COPY[kind];
  const Icon = copy.icon;
  const selectedPack = AI_PACKS.find((item) => item.id === pack) ?? AI_PACKS[0];
  const unitPrice = kind === "ai" ? selectedPack.price : addonCycleUnit(kind, cycle);
  const total = kind === "ai" ? selectedPack.price : Math.round(count * unitPrice * 100) / 100;
  const added = kind === "ai" ? selectedPack.replies : count;
  const tax = useTaxLine(total, country, open);
  const charged = payWith === "wallet" ? total : tax.known ? tax.total : total;
  const period = cycle === "monthly" ? "ay" : CYCLE_LABEL[cycle].toLocaleLowerCase("tr-TR");

  const close = () => { if (state !== "busy") onClose(); };
  const submit = async () => {
    setState("busy");
    setError("");
    try {
      if (kind === "ai") {
        const result = await buyAiPack(selectedPack.id, payWith === "wallet");
        setNote(result.wallet ? `${selectedPack.replies} ek AI yanıtı hesabınıza eklendi; tutar cüzdanınızdan düşüldü.` : result.pending ? `${selectedPack.replies} ek AI yanıtı ödeme onaylanınca (genellikle birkaç saniye) hesabınıza eklenir.` : `${selectedPack.replies} ek AI yanıtı hesabınıza eklendi.`);
      } else {
        const result = await setAddonQuantity(kind, current + count, payWith === "wallet");
        if (result.wallet) { setNote(`${count} ${copy.unit} eklendi; kalan günlerin tutarı cüzdanınızdan düşüldü.`); setState("done"); return; }
        setNote(`${count} ${copy.unit} eklendi. Yeni sınırınız hemen geçerli; ücret aboneliğinize eklendi.`);
      }
      setState("done");
    } catch (failure) {
      setState("idle");
      setError(failure instanceof Error ? failure.message : "Satın alma tamamlanamadı. Lütfen yeniden deneyin.");
    }
  };

  const footer = state === "done"
    ? <Button type="button" onClick={onClose}>Tamam</Button>
    : <>
        <Button type="button" variant="outline" onClick={close} disabled={state === "busy"}>Vazgeç</Button>
        <Button type="submit" disabled={state === "busy" || !paid || (payWith === "wallet" && (wallet?.balance ?? 0) < total)}>{state === "busy" ? <LoaderCircle className="animate-spin" size={16} aria-hidden="true" /> : null}{formatUsd(charged)} öde</Button>
      </>;

  return (
    <Dialog open={open} onClose={close} size="xl" icon={state === "done" ? <Check size={20} /> : <Icon size={20} />} title={state === "done" ? "Satın alma tamamlandı" : copy.title} footer={footer} onSubmit={state === "idle" ? () => { void submit(); } : undefined}>
      <section className={styles.checkoutLayout}>
        <aside className={styles.checkoutPlan} data-plan={plan?.id} aria-label="Satın alma özeti">
          <span className={styles.checkoutPlanEyebrow}><Icon size={14} aria-hidden="true" />{plan ? `${plan.name} paketine ek` : "Ek satın alma"}</span>
          <strong className={styles.checkoutPlanName}>{added.toLocaleString("tr-TR")} ek {copy.unit}</strong>
          <p className={styles.checkoutPlanPrice}><b><AnimatedNumber value={total} decimals={2} animateOnMount={false} /> USD</b>{kind === "ai" ? " tek seferlik" : ` / ${period}`}</p>
          <p className={styles.checkoutPlanNote}>{kind === "ai" ? `Yanıt başı ${formatUsd(Math.round((selectedPack.price / selectedPack.replies) * 1000) / 1000)}` : `Birim ${formatUsd(unitPrice)} / ${period}`} · vergi faturada eklenir</p>
          <ul className={styles.checkoutPlanLimits}>
            <li><span>Kullanılan</span><b>{used.toLocaleString("tr-TR")}</b></li>
            <li><span>Şu anki sınır</span><b>{limit === null ? "Sınırsız" : limit.toLocaleString("tr-TR")}</b></li>
            <li><span>Yeni sınır</span><b>{limit === null ? "Sınırsız" : (limit + added).toLocaleString("tr-TR")}</b></li>
          </ul>
        </aside>
        <div className={styles.checkoutMain}>
          {state === "done" ? (
            <PaymentThanks message={note} rows={[
              { label: "Satın alınan", value: `${added.toLocaleString("tr-TR")} ek ${copy.unit}` },
              { label: "Ödeme yöntemi", value: payWith === "wallet" ? "Cüzdan" : "Kart" },
              ...(payWith !== "wallet" && tax.known && tax.tax ? [{ label: taxLabel(tax), value: formatUsd(tax.tax) }] : []),
              { label: kind === "ai" ? "Ödenen" : "Dönem tutarı", value: formatUsd(charged) },
            ]} />
          ) : (
            <>
              <p className={styles.bodyText}>{copy.intro}</p>
              {kind === "ai" ? (
                <div className={styles.packGrid} role="radiogroup" aria-label="Paket seçimi">
                  {AI_PACKS.map((item) => (
                    <button key={item.id} type="button" role="radio" aria-checked={pack === item.id} className={cn(styles.packOption, pack === item.id && styles.packOptionActive)} onClick={() => setPack(item.id)}>
                      <b>{item.replies.toLocaleString("tr-TR")} yanıt</b>
                      <span>{formatUsd(item.price)}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className={styles.seatStepper} role="group" aria-label={`Ek ${copy.unit} adedi`}>
                  <Button type="button" variant="outline" size="icon" onClick={() => setCount((value) => Math.max(1, value - 1))} disabled={count <= 1} aria-label="Bir azalt"><Minus size={16} aria-hidden="true" /></Button>
                  <output aria-live="polite"><b>{count}</b><span>{copy.unit}</span></output>
                  <Button type="button" variant="outline" size="icon" onClick={() => setCount((value) => Math.min(ADDON_MAX - current, value + 1))} disabled={count >= ADDON_MAX - current} aria-label="Bir artır"><Plus size={16} aria-hidden="true" /></Button>
                </div>
              )}
              <TaxSummary line={tax} subtotalLabel={kind === "ai" ? "Tek seferlik tutar" : `Dönem tutarı (${CYCLE_LABEL[cycle].toLocaleLowerCase("tr-TR")})`} totalLabel={payWith === "wallet" ? "Cüzdandan düşülecek" : kind === "ai" ? "Bugün ödenecek (tahmini)" : "Dönem toplamı (vergi dahil)"} taxNote={payWith === "wallet" ? "Cüzdan yüklemesinde alındı" : undefined} />
              {wallet ? <PaymentChoice value={payWith} onChange={setPayWith} wallet={wallet} amount={total} walletAllowed={kind === "ai" || wallet.plan.walletPlan} cardAllowed={!wallet.plan.walletPlan || kind === "ai"} walletBlockedNote="Kart aboneliğinizdeki ek kalemler kayıtlı kartla ödenir." /> : null}
              {current && kind !== "ai" ? <p className={styles.note}><Info size={14} aria-hidden="true" />Şu an {current} ek {copy.unit} aboneliğinizde.</p> : null}
              {!paid ? <p className={styles.note}><Info size={14} aria-hidden="true" />Ek satın alma ücretli bir paket aboneliğiyle yapılır; önce paketinizi satın alın.</p> : null}
              {error ? <p className={styles.inlineError} role="alert">{error}</p> : null}
              <p className={styles.note}><Info size={14} aria-hidden="true" />Ödeme kayıtlı kartınızdan Paddle üzerinden alınır; fatura Faturalar ve ödeme bölümünde görünür.</p>
            </>
          )}
        </div>
      </section>
    </Dialog>
  );
}
