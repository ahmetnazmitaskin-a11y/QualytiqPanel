"use client";

import { CreditCard, Wallet } from "lucide-react";
import Link from "next/link";
import { WALLET_PACKS, formatUsd, type WalletSnapshot } from "@/lib/billing/wallet";
import { cn } from "@/lib/utils";
import styles from "./operations.module.css";

/*
 * Ödeme yöntemi seçimi (2026-12-11): her satın alma penceresinde iki seçenek — Kredi kartı ve Cüzdan. Cüzdan yetersizse eksik tutar
 * yazılır ve eksiği kapatan en küçük yükleme önerilir (yükleme sayfası o tutar seçili açılır).
 */
export function PaymentChoice({ value, onChange, wallet, amount, walletAllowed = true, cardAllowed = true, walletBlockedNote }: {
  value: "card" | "wallet";
  onChange: (value: "card" | "wallet") => void;
  wallet: WalletSnapshot;
  amount: number;
  walletAllowed?: boolean;
  cardAllowed?: boolean;
  walletBlockedNote?: string;
}) {
  const missing = Math.max(0, Math.round((amount - wallet.balance) * 100) / 100);
  const suggested = WALLET_PACKS.find((pack) => pack.amount >= missing) ?? WALLET_PACKS[WALLET_PACKS.length - 1];
  return (
    <div className={styles.payChoice}>
      <div className={styles.packGrid} role="radiogroup" aria-label="Ödeme yöntemi">
        <button type="button" role="radio" aria-checked={value === "card"} disabled={!cardAllowed} className={cn(styles.packOption, styles.payOption, value === "card" && styles.packOptionActive)} onClick={() => onChange("card")}>
          <CreditCard size={18} aria-hidden="true" /><b>Kredi kartı</b><span>Paddle güvenli ödeme</span>
        </button>
        <button type="button" role="radio" aria-checked={value === "wallet"} disabled={!walletAllowed} className={cn(styles.packOption, styles.payOption, value === "wallet" && styles.packOptionActive)} onClick={() => onChange("wallet")}>
          <Wallet size={18} aria-hidden="true" /><b>Cüzdan</b><span>Bakiye {formatUsd(wallet.balance)}</span>
        </button>
      </div>
      {!walletAllowed && walletBlockedNote ? <p className={styles.note}>{walletBlockedNote}</p> : null}
      {value === "wallet" && walletAllowed && missing > 0 ? (
        <div className={styles.payTopUp} role="status">
          <span>Bakiyeniz bu ödeme için <b>{formatUsd(missing)}</b> eksik. {formatUsd(suggested.amount)} yükleyin, üstüne %{suggested.bonus} hediye kredi kazanın.</span>
          <Link href={`/dashboard/billing/wallet?pack=${suggested.id}`}>Cüzdana yükle</Link>
        </div>
      ) : null}
    </div>
  );
}
