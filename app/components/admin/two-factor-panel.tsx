"use client";

import { ShieldCheck } from "lucide-react";
import { useState } from "react";
import { renderSVG } from "uqr";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Chip, Panel } from "../workspace-kit";
import { AdminDialog, Field, LoadState, adminFetch, dateTime, useAdminAction, useAdminQuery } from "./admin-kit";
import styles from "./admin.module.css";

/*
 * Yöneticinin kendi iki adımlı doğrulaması (Sistem ayarları › Hesabım).
 * Aç: şifre → QR/anahtar → uygulamadaki kod → kurtarma kodları (bir kez gösterilir).
 * Kapat: şifre + güncel kod veya kurtarma kodu. Kurtarma kodlarını yenile: şifre.
 */

type Status = { required?: boolean; enabled: boolean; enabledAt: string | null; recoveryCodesLeft: number };
type Mode = "enable" | "disable" | "recovery";

export function AdminTwoFactor({ onEnabled }: { onEnabled?: () => void } = {}) {
  const status = useAdminQuery<Status>("auth/2fa");
  const [mode, setMode] = useState<Mode | null>(null);
  const data = status.data;
  return (
    <Panel title="İki adımlı doğrulama" description="Girişte şifreye ek olarak doğrulayıcı uygulamadaki 6 haneli kod istenir. Yönetim paneli için önerilir."
      action={data ? <Chip tone={data.enabled ? "success" : "warning"} dot>{data.enabled ? "Açık" : "Kapalı"}</Chip> : undefined}>
      <LoadState loading={status.loading} error={status.error} onRetry={status.reload} empty={!data}>
        {data ? (
          <div className={styles.form}>
            <p className={styles.muted}>
              {data.enabled
                ? `${data.enabledAt ? `${dateTime(data.enabledAt)} tarihinden beri açık. ` : ""}Kalan kurtarma kodu: ${data.recoveryCodesLeft}.${data.recoveryCodesLeft <= 3 ? " Az kaldı; yenilemeniz önerilir." : ""}`
                : "Kapalı. Şifreniz ele geçirilse bile hesabınıza girilememesi için açın."}{data.required ? " Tüm yöneticiler için zorunlu." : ""}
            </p>
            <div className={styles.actionsRow}>
              {data.enabled ? (
                <>
                  <Button variant="outline" onClick={() => setMode("recovery")}>Kurtarma kodlarını yenile</Button>
                  {data.required ? null : <Button variant="outline" onClick={() => setMode("disable")}>Kapat</Button>}
                </>
              ) : <Button onClick={() => setMode("enable")}><ShieldCheck size={16} aria-hidden="true" />İki adımlı doğrulamayı aç</Button>}
            </div>
          </div>
        ) : null}
      </LoadState>
      {mode ? <TwoFactorDialog mode={mode} onClose={() => setMode(null)} onDone={() => { const enabled = mode === "enable"; setMode(null); status.reload(); if (enabled) onEnabled?.(); }} /> : null}
    </Panel>
  );
}

function TwoFactorDialog({ mode, onClose, onDone }: { mode: Mode; onClose: () => void; onDone: () => void }) {
  const [step, setStep] = useState<"password" | "scan" | "codes">("password");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [codes, setCodes] = useState<string[]>([]);
  const { busy, run } = useAdminAction();

  const submit = async () => {
    if (step === "codes") { onDone(); return; }
    if (mode === "enable" && step === "password") {
      const result = await run(() => adminFetch<{ secret: string; uri: string }>("auth/2fa/setup", { method: "POST", body: { password } }));
      if (result) { setSetup(result); setStep("scan"); }
      return;
    }
    if (mode === "enable" && step === "scan") {
      const result = await run(() => adminFetch<{ recoveryCodes: string[] }>("auth/2fa/enable", { method: "POST", body: { code: code.trim() } }), "İki adımlı doğrulama açıldı.");
      if (result) { setCodes(result.recoveryCodes); setStep("codes"); }
      return;
    }
    if (mode === "recovery") {
      const result = await run(() => adminFetch<{ recoveryCodes: string[] }>("auth/2fa/recovery", { method: "POST", body: { password, code: code.trim() } }), "Yeni kurtarma kodları üretildi; eskiler geçersiz.");
      if (result) { setCodes(result.recoveryCodes); setStep("codes"); }
      return;
    }
    if (await run(() => adminFetch("auth/2fa/disable", { method: "POST", body: { password, code: code.trim() } }), "İki adımlı doğrulama kapatıldı.")) onDone();
  };

  const qr = setup ? renderSVG(setup.uri, { border: 1, pixelSize: 6, ecc: "M" }) : "";
  const title = mode === "disable" ? "İki adımlı doğrulamayı kapat" : mode === "recovery" ? "Kurtarma kodlarını yenile" : "İki adımlı doğrulamayı aç";
  const description = step === "scan"
    ? "Google Authenticator, Microsoft Authenticator veya 1Password ile QR kodu tarayın, ardından uygulamanın gösterdiği 6 haneli kodu girin."
    : step === "codes"
      ? "Bu kodları güvenli bir yere kaydedin; her biri bir kez kullanılır ve bir daha gösterilmez. Telefonunuza erişemezseniz girişte kod yerine bunlardan birini yazın."
      : mode === "disable" ? "Kapatınca girişte yalnız şifre istenir. Şifrenizi ve uygulamadaki güncel kodu (veya bir kurtarma kodunu) girin." : mode === "recovery" ? "Şifrenizi ve uygulamadaki güncel kodu (veya bir kurtarma kodunu) girin; eski kurtarma kodları geçersiz olur." : "Devam etmek için şifrenizi girin.";
  const needsCode = (mode === "enable" && step === "scan") || mode === "disable" || mode === "recovery";
  const canSubmit = !busy && (step === "codes" || ((step === "password" ? password.length > 0 : true) && (!needsCode || code.trim().length >= 6)));
  const primary = step === "codes" ? "Kodları kaydettim" : step === "scan" ? "Doğrula ve aç" : mode === "disable" ? "Kapat" : mode === "recovery" ? "Yenile" : "Devam";

  return (
    <AdminDialog open onClose={step === "codes" ? onDone : onClose} title={title} description={description}
      footer={<>{step !== "codes" ? <Button variant="outline" onClick={onClose}>Vazgeç</Button> : null}<Button variant={mode === "disable" ? "destructive" : "default"} disabled={!canSubmit} onClick={() => void submit()}>{busy ? "Bekleyin…" : primary}</Button></>}>
      <form className={styles.form} onSubmit={(event) => { event.preventDefault(); if (canSubmit) void submit(); }}>
        {step === "password" ? <Field label="Şifre" htmlFor="tfa-password" required><Input id="tfa-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} /></Field> : null}
        {step === "scan" && setup ? (
          <>
            {/* QR yalnız bu pencerede, tarayıcıda üretilir; sır sunucuda şifreli saklanır. */}
            <div className={styles.qr} role="img" aria-label="Doğrulayıcı uygulama için QR kod" dangerouslySetInnerHTML={{ __html: qr }} />
            <p className={styles.muted}>QR okutamıyorsanız anahtarı elle girin: <span className={styles.monoInput}>{setup.secret.replace(/(.{4})/g, "$1 ").trim()}</span></p>
          </>
        ) : null}
        {needsCode && step !== "codes" ? <Field label={mode === "disable" || mode === "recovery" ? "Doğrulama kodu veya kurtarma kodu" : "Uygulamadaki 6 haneli kod"} htmlFor="tfa-code" required><Input id="tfa-code" autoComplete="one-time-code" maxLength={20} value={code} onChange={(event) => setCode(event.target.value)} className={styles.monoInput} /></Field> : null}
        {step === "codes" ? <ol className={styles.recoveryCodes} aria-label="Kurtarma kodları">{codes.map((item) => <li key={item}>{item}</li>)}</ol> : null}
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </AdminDialog>
  );
}
