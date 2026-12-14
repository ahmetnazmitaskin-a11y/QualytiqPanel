"use client";

import Link from "next/link";
import { changePassword, CustomerApiError, requestPasswordReset, useAuthStatus } from "@/lib/customer/client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, m } from "motion/react";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { ArrowLeft, ArrowRight, Check, KeyRound, MailCheck } from "../site/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PASSWORD_ERROR, checkPassword } from "@/lib/password-policy";
import { AuthHead, AuthShell, EASE_OUT, FormMessage, PasswordInput, PasswordStrength, Spinner, isEmail, styles } from "./auth-kit";

const RESEND_SECONDS = 30;

function useSwap() {
  const reducedMotion = useReducedMotion();
  return {
    initial: { opacity: 0, transform: reducedMotion ? "none" : "translateY(6px)" },
    animate: { opacity: 1, transform: "translateY(0px)" },
    exit: { opacity: 0 },
    transition: { duration: reducedMotion ? 0 : 0.22, ease: EASE_OUT },
  };
}

function useFocusOnChange(key: unknown) {
  const ref = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    ref.current?.focus({ preventScroll: true });
  }, [key]);
  return ref;
}

function BackToLogin() {
  return <Button asChild variant="ghost" className={styles.primary}><Link href="/giris"><ArrowLeft size={18} />Giriş ekranına dön</Link></Button>;
}

export function ForgotPasswordScreen() {
  const swap = useSwap();
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const headingRef = useFocusOnChange(sent);

  useEffect(() => {
    if (!cooldown) return;
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  // Sunucu kayıtlı adrese 1 saat geçerli tek kullanımlık bağlantı e-postalar (lib/customer/auth.ts › requestPasswordReset).
  const send = async () => {
    setSending(true);
    setError("");
    try {
      await requestPasswordReset(email.trim());
      setSent(true);
      setCooldown(RESEND_SECONDS);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Talep gönderilemedi.");
    } finally {
      setSending(false);
    }
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isEmail(email)) return setError("Geçerli bir e-posta adresi girin.");
    setError("");
    void send();
  };

  return (
    <AuthShell>
      <div className={styles.cardBody}>
        <AnimatePresence mode="wait" initial={false}>
          {sent ? (
            <m.div key="sent" {...swap}>
              <AuthHead headingRef={headingRef} icon={<MailCheck size={22} />} success title="E-postanızı kontrol edin" description={<><strong>{email}</strong> adresine kayıtlı bir hesap varsa birkaç dakika içinde şifre sıfırlama bağlantısı gelecek.</>} />
              <div className={styles.stack}>
                <FormMessage tone="info">Bağlantı bir saat geçerlidir ve yalnız bir kez kullanılır; açtığınızda yeni şifre ekranı gelir. E-posta görünmüyorsa gereksiz klasörünü kontrol edin.</FormMessage>
                {error ? <FormMessage>{error}</FormMessage> : null}
                <Button type="button" variant="outline" className={styles.primary} disabled={cooldown > 0 || sending} aria-busy={sending || undefined} onClick={() => void send()}>
                  {sending ? <><Spinner />Gönderiliyor</> : cooldown > 0 ? `Tekrar gönder (${cooldown} sn)` : "Tekrar gönder"}
                </Button>
                <Button type="button" variant="link" onClick={() => { setError(""); setSent(false); }}>Farklı bir e-posta kullan</Button>
              </div>
            </m.div>
          ) : (
            <m.div key="request" {...swap}>
              <AuthHead headingRef={headingRef} icon={<KeyRound size={22} />} title="Şifrenizi mi unuttunuz?" description="Hesabınızın e-posta adresini girin; size tek kullanımlık giriş bağlantısı gönderelim." />
              <form className={styles.stack} onSubmit={(event) => void submit(event)} noValidate>
                <div className={styles.field}>
                  <Label htmlFor="forgot-email">E-posta</Label>
                  <Input id="forgot-email" type="email" value={email} onChange={(event) => { setEmail(event.target.value); setError(""); }} autoComplete="email" placeholder="ad@sirketiniz.com" aria-invalid={Boolean(error) || undefined} />
                </div>
                {error ? <FormMessage>{error}</FormMessage> : null}
                <Button className={styles.primary} type="submit" disabled={sending}>{sending ? <><Spinner />Gönderiliyor</> : "Sıfırlama bağlantısı gönder"}</Button>
                <BackToLogin />
              </form>
            </m.div>
          )}
        </AnimatePresence>
      </div>
    </AuthShell>
  );
}

export function ResetPasswordScreen() {
  const swap = useSwap();
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const headingRef = useFocusOnChange(done);
  const [noSession, setNoSession] = useState(false);
  // İstemcide oturum ancak bir istek 401 dönünce "signed-out" olur; bilinmiyorsa bilgi notu gösterilir.
  const authStatus = useAuthStatus();

  // Tek kullanımlık giriş bağlantısıyla açılan oturumda (1 saat) mevcut şifre olmadan yeni şifre belirlenir.
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!checkPassword(password).valid) return setError(PASSWORD_ERROR);
    if (password !== again) return setError("Şifreler eşleşmiyor.");
    setError("");
    setSaving(true);
    try {
      await changePassword("", password);
      setDone(true);
    } catch (failure) {
      const status = failure instanceof CustomerApiError ? failure.status : 0;
      setNoSession(status === 401);
      setError(status === 401 ? "Oturum bulunamadı: bu sayfayı e-postanıza gelen tek kullanımlık bağlantıdan açın. Bağlantınız yoksa ya da süresi geçtiyse yenisini isteyin." : status === 403 ? "Bağlantının süresi geçti; Hesabım › Güvenlik’ten mevcut şifrenizle değiştirin veya yeni bağlantı isteyin." : failure instanceof Error ? failure.message : "Şifre güncellenemedi.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AuthShell>
      <div className={styles.cardBody}>
        <AnimatePresence mode="wait" initial={false}>
          {done ? (
            <m.div key="done" {...swap}>
              <AuthHead headingRef={headingRef} icon={<Check size={22} />} success title="Şifreniz güncellendi" description="Bundan sonra yeni şifrenizle giriş yaparsınız; diğer cihazlardaki oturumlar kapatıldı." />
              <Button asChild className={styles.primary}><Link href="/dashboard">Panele git <ArrowRight size={18} /></Link></Button>
            </m.div>
          ) : (
            <m.div key="form" {...swap}>
              <AuthHead headingRef={headingRef} icon={<KeyRound size={22} />} title="Yeni şifre belirleyin" description="Daha önce kullanmadığınız güçlü bir şifre seçin." />
              <form className={styles.stack} onSubmit={(event) => void submit(event)} noValidate>
                {authStatus !== "signed-in" && !noSession ? <FormMessage tone="info">Bu sayfayı e-postanıza gelen tek kullanımlık bağlantıdan açın; bağlantı olmadan şifre güncellenemez.</FormMessage> : null}
                <div className={styles.field}>
                  <Label htmlFor="reset-pass">Yeni şifre</Label>
                  <PasswordInput id="reset-pass" value={password} onChange={(value) => { setPassword(value); setError(""); }} autoComplete="new-password" describedBy="reset-pass-strength" />
                  <PasswordStrength id="reset-pass-strength" value={password} />
                </div>
                <div className={styles.field}>
                  <Label htmlFor="reset-pass-again">Yeni şifre tekrar</Label>
                  <PasswordInput id="reset-pass-again" value={again} onChange={(value) => { setAgain(value); setError(""); }} autoComplete="new-password" />
                </div>
                {error ? <FormMessage>{error}</FormMessage> : null}
                {noSession ? (
                  <Button asChild className={styles.primary}><Link href="/forgot-password">Yeni bağlantı iste <ArrowRight size={18} /></Link></Button>
                ) : (
                  <Button className={styles.primary} type="submit" disabled={saving}>{saving ? <><Spinner />Kaydediliyor</> : "Şifreyi güncelle"}</Button>
                )}
                <BackToLogin />
              </form>
            </m.div>
          )}
        </AnimatePresence>
      </div>
    </AuthShell>
  );
}
