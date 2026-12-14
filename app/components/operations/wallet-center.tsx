"use client";

import { ArrowDownLeft, Check, Clock3, Copy, Gift, Link2, ShoppingBag, Ticket, Trophy, UserPlus, Wallet, XCircle, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCallback, useEffect, useState } from "react";
import { loadWallet, redeemWalletCoupon } from "@/lib/billing/client";
import {
  GIFT_EXPIRY_MONTHS, GIFT_HOLD_DAYS, REFERRAL_INVITEE_DISCOUNT, REFERRAL_MONTHLY_CAP, REFERRAL_MONTHLY_MAX, REFERRAL_PURCHASE_REWARD, REFERRAL_SIGNUP_REWARD, WALLET_PACKS,
  daysUntil, formatUsd, walletPackBonus, type ReferralInvite, type WalletKind, type WalletSnapshot, type WalletTransaction,
} from "@/lib/billing/wallet";
import { cn } from "@/lib/utils";
import { Page } from "../workspace-kit";
import { SectionHeader } from "./shared";
import { formatBillingDate } from "./billing-center";
import { WalletPackChoices } from "./wallet-pack-choices";
import { WalletTopUpDialog } from "./wallet-topup-dialog";
import styles from "./operations.module.css";

/*
 * Cüzdan v2 (2026-12-11): ödenmiş bakiye + hediye kredi; sabit yüklemeler (yazan tutar ödenir, üstüne %5–%15 hediye kredi);
 * davet bağlantısı, Davetlerim ve renkli ikonlu hareketler. Bekleyen hediyede kalan gün yazılır.
 */

const KIND: Record<WalletKind, { label: string; icon: LucideIcon; tone: string }> = {
  topup: { label: "Yükleme", icon: ArrowDownLeft, tone: "success" },
  bonus: { label: "Yükleme bonusu", icon: Gift, tone: "violet" },
  referral_signup: { label: "Davet kayıt ödülü", icon: UserPlus, tone: "ocean" },
  referral_purchase: { label: "Davet satın alma ödülü", icon: Trophy, tone: "amber" },
  spend: { label: "Harcama", icon: ShoppingBag, tone: "slate" },
  expire: { label: "Süresi doldu", icon: Clock3, tone: "slate" },
  revoke: { label: "Geri alındı", icon: XCircle, tone: "danger" },
  coupon: { label: "Kupon", icon: Ticket, tone: "violet" },
  adjust: { label: "Düzeltme", icon: Wallet, tone: "slate" },
};
const FLAG: Record<string, string> = { monthly_cap: "Aylık 5 ödül sınırı doldu", duplicate_platform: "Aynı işletme başka hesapta bağlı", refunded: "Ödeme iade edildi", admin: "Yönetim tarafından iptal edildi" };

function statusLine(item: WalletTransaction) {
  if (item.status === "pending") return { tone: "amber", text: `Bekliyor · ${daysUntil(item.availableAt)} gün kaldı` };
  if (item.status === "revoked") return { tone: "danger", text: item.flag ? FLAG[item.flag] ?? "İptal edildi" : "İptal edildi" };
  if (item.status === "expired") return { tone: "slate", text: "Süresi doldu" };
  if (item.amount > 0 && item.expiresAt && (item.kind === "bonus" || item.kind === "coupon" || item.kind === "adjust" || item.kind.startsWith("referral"))) return { tone: "success", text: `Kullanılabilir · ${formatBillingDate(item.expiresAt)} tarihine kadar` };
  return null;
}

const STAGES: { id: ReferralInvite["stage"]; label: string }[] = [{ id: "joined", label: "Kayıt" }, { id: "integrated", label: "Entegrasyon" }, { id: "purchased", label: "Paket" }];
const REWARD_LABEL: Record<string, string> = { pending: "Bekliyor", active: "Kazanıldı", expired: "Süresi doldu", revoked: "İptal", capped: "Aylık sınır", none: "—" };

export default function WalletCenter() {
  const [wallet, setWallet] = useState<WalletSnapshot | null>(null);
  const [error, setError] = useState("");
  const [pack, setPack] = useState<string>(WALLET_PACKS[2].id);
  const [confirming, setConfirming] = useState(false);
  const [copied, setCopied] = useState<"code" | "link" | null>(null);

  const refresh = useCallback(() => loadWallet().then(setWallet, (failure: unknown) => setError(failure instanceof Error ? failure.message : "Cüzdan yüklenemedi.")), []);
  useEffect(() => {
    void refresh();
    // Yetersiz bakiyeden gelindiyse (?pack=50) ilgili tutar seçili açılır.
    const wanted = new URLSearchParams(window.location.search).get("pack");
    if (!wanted || !WALLET_PACKS.some((item) => item.id === wanted)) return;
    const frame = window.requestAnimationFrame(() => setPack(wanted));
    return () => window.cancelAnimationFrame(frame);
  }, [refresh]);

  const selected = WALLET_PACKS.find((item) => item.id === pack) ?? WALLET_PACKS[0];
  const bonus = walletPackBonus(selected);

  // Cüzdan kuponu (2026-12-11 · 6): /admin'de oluşturulan kod hediye kredi olarak hemen yüklenir.
  const [couponCode, setCouponCode] = useState("");
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponNote, setCouponNote] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const redeem = async () => {
    if (!couponCode.trim() || couponBusy) return;
    setCouponBusy(true);
    setCouponNote(null);
    try {
      const result = await redeemWalletCoupon(couponCode.trim());
      setWallet(result.wallet);
      setCouponCode("");
      setCouponNote({ tone: "ok", text: `${result.code}: ${formatUsd(result.amount)} hediye kredi cüzdanınıza eklendi.` });
    } catch (failure) {
      setCouponNote({ tone: "error", text: failure instanceof Error && failure.message ? failure.message : "Kupon kullanılamadı." });
    } finally {
      setCouponBusy(false);
    }
  };

  const copy = async (what: "code" | "link") => {
    if (!wallet) return;
    try { await navigator.clipboard.writeText(what === "code" ? wallet.referral.code : wallet.referral.link); setCopied(what); window.setTimeout(() => setCopied(null), 1800); } catch { setCopied(null); }
  };

  return (
    <Page>
      <SectionHeader menu="billing" view="wallet" />

      <section className={styles.walletBalance} aria-labelledby="wallet-balance-title">
        <div>
          <span id="wallet-balance-title" className={styles.walletEyebrow}><Wallet size={15} aria-hidden="true" />Kullanılabilir bakiye</span>
          <strong className={styles.walletAmount}>{wallet ? formatUsd(wallet.balance) : "—"}</strong>
          <p>Harcamada önce hediye kredi düşülür. Hediye kredi nakde çevrilmez, {GIFT_EXPIRY_MONTHS} ay geçerlidir.</p>
        </div>
        <dl>
          <div><dt>Ödenmiş bakiye</dt><dd>{formatUsd(wallet?.paid ?? 0)}</dd></div>
          <div><dt>Hediye kredi</dt><dd>{formatUsd(wallet?.gift ?? 0)}</dd></div>
          <div><dt>Bekleyen hediye</dt><dd>{formatUsd(wallet?.pending ?? 0)}</dd></div>
        </dl>
      </section>

      <section className={styles.walletGrid}>
        <article className={cn(styles.card, styles.walletTopUpCard)} aria-labelledby="wallet-topup-title">
          <h2 id="wallet-topup-title" className={styles.cardTitle}>Cüzdana yükle</h2>
          <p className={styles.bodyText}>Ödeyeceğiniz tutarı seçin. Hediye kredi bakiyenize otomatik eklenir.</p>
          <WalletPackChoices value={pack} onChange={setPack} name="wallet-page-pack" />
          <div className={styles.walletAction}>
            <p aria-live="polite" aria-atomic="true"><span>Cüzdana eklenecek</span><b>{formatUsd(selected.amount + bonus)}</b></p>
            <button type="button" className={styles.topUpButton} onClick={() => setConfirming(true)}><span className={styles.topUpShine} aria-hidden="true" /><Wallet size={16} aria-hidden="true" />{formatUsd(selected.amount)} yükle<em>+{formatUsd(bonus)}</em></button>
          </div>
          {error ? <p className={styles.inlineError} role="alert">{error}</p> : null}
          <form className={styles.walletCoupon} onSubmit={(event) => { event.preventDefault(); void redeem(); }}>
            <label htmlFor="wallet-coupon">Cüzdan kuponunuz mu var?</label>
            <Input id="wallet-coupon" value={couponCode} maxLength={24} autoComplete="off" placeholder="KUPON-KODU" onChange={(event) => { setCouponCode(event.target.value.toUpperCase()); setCouponNote(null); }} />
            <Button type="submit" variant="outline" disabled={!couponCode.trim() || couponBusy}><Ticket size={16} aria-hidden="true" />{couponBusy ? "Kontrol ediliyor…" : "Kuponu kullan"}</Button>
            {couponNote ? <p className={styles.walletCouponNote} data-tone={couponNote.tone} role={couponNote.tone === "ok" ? "status" : "alert"}>{couponNote.text}</p> : null}
          </form>
        </article>

        <section className={styles.card} aria-labelledby="wallet-history-title">
          <h2 id="wallet-history-title" className={styles.cardTitle}>Hareketler</h2>
          {wallet && wallet.transactions.length ? (
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Kaydırılabilir işlem geçmişine klavyeyle erişim.
            <ul className={styles.walletHistory} tabIndex={0} aria-labelledby="wallet-history-title">
              {wallet.transactions.map((item) => {
                const meta = KIND[item.kind] ?? KIND.spend;
                const Icon = meta.icon;
                const status = statusLine(item);
                return (
                  <li key={item.id} data-status={item.status}>
                    <span className={styles.historyIcon} data-tone={meta.tone} aria-hidden="true"><Icon size={16} /></span>
                    <span className={styles.historyBody}>
                      <b>{meta.label}</b>
                      <small>{item.note}</small>
                      {status ? <em data-tone={status.tone}>{status.text}</em> : null}
                    </span>
                    <time dateTime={item.createdAt}>{formatBillingDate(item.createdAt)}</time>
                    <strong data-negative={item.amount < 0 || undefined} data-muted={item.status !== "active" || undefined}>{item.amount > 0 ? "+" : "−"}{formatUsd(Math.abs(item.amount))}</strong>
                  </li>
                );
              })}
            </ul>
          ) : <p className={styles.bodyText}>{wallet ? "Henüz hareket yok. İlk yüklemeniz ya da davet ödülünüz burada görünür." : "Yükleniyor…"}</p>}
        </section>
      </section>

      <article className={styles.referralCard} aria-labelledby="wallet-referral-title">
        <div className={styles.referralHead}>
          <h2 id="wallet-referral-title">Davetlerle ayda en fazla {formatUsd(REFERRAL_MONTHLY_MAX)} kazanın</h2>
          <p>Bağlantınızla katılan her işletme için kredi kazanırsınız; ödüller {GIFT_HOLD_DAYS} gün sonra hediye krediye döner.</p>
        </div>
        <dl className={styles.referralRules}>
          <div><dt>{formatUsd(REFERRAL_SIGNUP_REWARD)}</dt><dd>Kayıt olup ilk platformunu bağladığında · ayda {REFERRAL_MONTHLY_CAP} kez</dd></div>
          <div><dt>{formatUsd(REFERRAL_PURCHASE_REWARD)}</dt><dd>Paket satın aldığında · ayda {REFERRAL_MONTHLY_CAP} kez</dd></div>
          <div><dt>{formatUsd(REFERRAL_SIGNUP_REWARD)} + %{REFERRAL_INVITEE_DISCOUNT}</dt><dd>Davet edilene: katılım kredisi ve ilk paket ödemesinde indirim</dd></div>
        </dl>
        <div className={styles.referralShare}>
          <div className={styles.referralCode}>
            <span>Davet kodu</span>
            <b>{wallet?.referral.code ?? "········"}</b>
          </div>
          <div className={styles.referralButtons}>
            <button type="button" onClick={() => void copy("code")} disabled={!wallet}>{copied === "code" ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}{copied === "code" ? "Kopyalandı" : "Kodu kopyala"}</button>
            <button type="button" onClick={() => void copy("link")} disabled={!wallet}>{copied === "link" ? <Check size={15} aria-hidden="true" /> : <Link2 size={15} aria-hidden="true" />}{copied === "link" ? "Kopyalandı" : "Bağlantıyı kopyala"}</button>
          </div>
        </div>
        <div className={styles.referralCap}>
          <span>Bu ayki kayıt ödülü</span>
          <span className={styles.referralMeter} role="progressbar" aria-label="Bu ayki kayıt ödülü" aria-valuemin={0} aria-valuemax={wallet?.referral.monthlyCap ?? REFERRAL_MONTHLY_CAP} aria-valuenow={wallet?.referral.monthlyUsed ?? 0}><i style={{ width: `${((wallet?.referral.monthlyUsed ?? 0) / (wallet?.referral.monthlyCap ?? REFERRAL_MONTHLY_CAP)) * 100}%` }} /></span>
          <b>{wallet?.referral.monthlyUsed ?? 0} / {wallet?.referral.monthlyCap ?? REFERRAL_MONTHLY_CAP}</b>
        </div>
      </article>

      <section className={styles.card} aria-labelledby="wallet-invites-title">
        <h2 id="wallet-invites-title" className={styles.cardTitle}>Davetlerim</h2>
        {wallet?.referral.invites.length ? (
          <ul className={styles.inviteList}>
            {wallet.referral.invites.map((invite) => {
              const reached = STAGES.findIndex((stage) => stage.id === invite.stage);
              return (
                <li key={invite.id}>
                  <span className={styles.inviteName}><b>{invite.name}</b><small>{formatBillingDate(invite.joinedAt)} tarihinde katıldı</small></span>
                  <ol className={styles.inviteStages} aria-label="Davet aşaması">
                    {STAGES.map((stage, index) => <li key={stage.id} data-done={index <= reached || undefined}>{index <= reached ? <Check size={12} aria-hidden="true" /> : null}{stage.label}</li>)}
                  </ol>
                  <span className={styles.inviteReward}><small>Kayıt</small><b data-state={invite.signup}>{REWARD_LABEL[invite.signup]}</b></span>
                  <span className={styles.inviteReward}><small>Paket</small><b data-state={invite.purchase}>{REWARD_LABEL[invite.purchase]}</b></span>
                </li>
              );
            })}
          </ul>
        ) : <p className={styles.bodyText}>{wallet ? "Henüz davetle katılan yok. Bağlantınızı paylaştığınızda katılanlar burada aşama aşama görünür." : "Yükleniyor…"}</p>}
      </section>

      <WalletTopUpDialog open={confirming} onClose={() => setConfirming(false)} initialPack={pack} preview={Boolean(wallet?.preview)} onDone={() => void refresh()} />
    </Page>
  );
}
