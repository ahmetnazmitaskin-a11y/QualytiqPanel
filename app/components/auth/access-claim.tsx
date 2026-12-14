"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRight, KeyRound, ShieldCheck } from "../site/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { readAccountState, writeAccountState } from "@/lib/account-store";
import { customerFetch, signInTwoFactor, syncSubscription } from "@/lib/customer/client";
import { AuthHead, AuthShell, FormMessage, Spinner, styles } from "./auth-kit";

const ERROR_ID = "access-code-error";

// Tam yükleme: önbellekteki önceki işletmenin verisi taşınmaz.
// Şifre sıfırlama bağlantısı yeni şifre ekranına döner; başka hedef kabul edilmez (açık yönlendirme yok).
const leave = () => {
  const next = new URLSearchParams(window.location.search).get("next");
  window.location.replace(next === "/reset-password" ? next : "/dashboard");
};

/** Yöneticinin ürettiği tek kullanımlık bağlantı: bu tarayıcıyı bağlantının işletmesine bağlar ve panele yönlendirir.
 * Hesapta iki adımlı doğrulama açıksa bağlantı oturumu tek başına açmaz; doğrulayıcı kodu istenir. */
export function AccessClaimScreen({ code }: { code: string }) {
  const [error, setError] = useState("");
  const [challenge, setChallenge] = useState<string | null>(null);
  const [otp, setOtp] = useState("");
  const [verifying, setVerifying] = useState(false);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      try {
        const result = await customerFetch<{ ok: true; orgName: string; user: { name: string; email: string } | null } | { twoFactor: true; challenge: string }>("claim", { body: { code } });
        if ("twoFactor" in result) { setChallenge(result.challenge); return; }
        if (result.user) {
          const account = readAccountState();
          writeAccountState({ ...account, profile: { ...account.profile, name: result.user.name, email: result.user.email } });
        }
        await syncSubscription();
        leave();
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : "Bağlantı doğrulanamadı.");
      }
    })();
  }, [code]);

  async function verify(event: FormEvent) {
    event.preventDefault();
    if (!challenge) return;
    if (otp.replace(/s+/g, "").length < 6) return setError("Uygulamadaki 6 haneli kodu veya bir kurtarma kodunu girin.");
    setError("");
    setVerifying(true);
    try {
      await signInTwoFactor(challenge, otp.trim());
      leave();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Kod doğrulanamadı.");
      setVerifying(false);
    }
  }

  if (challenge) {
    return (
      <AuthShell>
        <div className={styles.cardBody}>
          <AuthHead icon={<ShieldCheck size={22} />} title="İki adımlı doğrulama" description="Bu hesapta iki adımlı doğrulama açık. Doğrulayıcı uygulamanızdaki 6 haneli kodu veya bir kurtarma kodunu girin." />
          <form className={styles.stack} onSubmit={(event) => void verify(event)} noValidate>
            <div className={styles.field}>
              <Label htmlFor="access-code">Doğrulama kodu</Label>
              <Input id="access-code" value={otp} onChange={(event) => { setOtp(event.target.value); setError(""); }} autoComplete="one-time-code" inputMode="text" placeholder="123456" maxLength={12} aria-invalid={Boolean(error) || undefined} aria-describedby={error ? ERROR_ID : undefined} />
            </div>
            {error ? <div id={ERROR_ID}><FormMessage>{error}</FormMessage></div> : null}
            <Button className={styles.primary} type="submit" disabled={verifying}>
              {verifying ? <><Spinner />Doğrulanıyor</> : <>Doğrula ve devam et <ArrowRight size={18} /></>}
            </Button>
          </form>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <div className={styles.cardBody}>
        <AuthHead icon={<KeyRound size={22} />} title={error ? "Bağlantı kullanılamıyor" : "Hesabınız açılıyor"} description={error ? "Yöneticinizden yeni bir giriş bağlantısı isteyin." : "Bağlantı doğrulanıyor; birazdan panele yönlendirileceksiniz."} />
        {error ? (
          <div className={styles.stack}>
            {/* FormMessage hata tonunda role="alert" taşır. */}
            <FormMessage>{error}</FormMessage>
            <Button asChild className={styles.primary}><Link href="/giris">Giriş ekranına dön</Link></Button>
          </div>
        ) : (
          <div className={styles.claimStatus} role="status"><Spinner /><span className="sr-only">Bağlantı doğrulanıyor</span></div>
        )}
      </div>
    </AuthShell>
  );
}
