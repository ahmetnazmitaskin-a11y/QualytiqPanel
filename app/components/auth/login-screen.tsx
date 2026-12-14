"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, ShieldCheck } from "@/app/components/site/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signIn, signInTwoFactor, syncIfSignedIn, useAuthStatus } from "@/lib/customer/client";
import { safeLocalPath } from "@/lib/security/safe-path";
import { AuthHead, DASHBOARD_PATH, Divider, FormMessage, PasswordInput, GoogleButton, Spinner, isEmail, styles } from "./auth-kit";

type ErrorField = "email" | "password" | "both";

const ERROR_ID = "login-error";

/** Google ile giriş dönüş kodları (lib/customer/google-login.ts). */
const GOOGLE_RESULTS: Record<string, string> = {
  state: "Google ile giriş doğrulanamadı. Tekrar deneyin.",
  cancelled: "Google ile giriş iptal edildi.",
  failed: "Google'a ulaşılamadı. Biraz sonra tekrar deneyin veya e-posta ve şifrenizle girin.",
  unverified: "Google hesabınızın e-posta adresi doğrulanmamış.",
  suspended: "Hesabınız askıya alınmış. İşletme yöneticinizle görüşün.",
};

// Yalnız site içi yol kabul edilir (açık yönlendirme yok).
const nextPath = () => {
  const next = new URLSearchParams(window.location.search).get("next");
  return safeLocalPath(next, DASHBOARD_PATH);
};

/** Giriş formu (ve iki adımlı doğrulama). Kabuğu AuthScreen verir; `onSignup` aynı sayfada kayda geçer. */
export function LoginScreen({ onSignup }: { onSignup?: () => void }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<{ field: ErrorField; message: string } | null>(null);
  const [loading, setLoading] = useState(false);
  // İki adımlı doğrulama: şifre doğrulanınca sunucunun verdiği tek kullanımlık adım (5 dk) ve girilen kod.
  const [challenge, setChallenge] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const auth = useAuthStatus();

  // Oturumu açık tarayıcı giriş formunu görmez: sunucu oturumu doğrularsa panele (veya ?next=) geçilir.
  // Panel yalnız sunucu 401 dönünce buraya yönlendirdiği için döngü oluşmaz.
  useEffect(() => { void syncIfSignedIn(); }, []);
  // Google ile giriş dönüşü: iki adımlı doğrulama adımı URL parçasında (#g2fa=…), sonuç kodu sorgu dizesinde (?google=…) gelir.
  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const pendingChallenge = hash.get("g2fa");
    const result = new URLSearchParams(window.location.search).get("google");
    if (pendingChallenge || result) window.history.replaceState(null, "", window.location.pathname + window.location.search.replace(/[?&]google=[^&]*/, "").replace(/^&/, "?"));
    window.requestAnimationFrame(() => {
      if (pendingChallenge) setChallenge(pendingChallenge);
      else if (result && GOOGLE_RESULTS[result]) setError({ field: "both", message: GOOGLE_RESULTS[result] });
    });
  }, []);
  useEffect(() => { if (auth === "signed-in" && !loading) router.replace(nextPath()); }, [auth, loading, router]);

  // Şifre sunucuda doğrulanır; başarılı girişte bu tarayıcı hesaba bağlanır ve panel açılır.
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isEmail(email)) return setError({ field: "email", message: "Geçerli bir e-posta adresi girin." });
    if (!password) return setError({ field: "password", message: "Şifrenizi girin." });
    setError(null);
    setLoading(true);
    try {
      const result = await signIn(email, password);
      if ("challenge" in result) {
        setChallenge(result.challenge);
        setLoading(false);
        return;
      }
      router.push(nextPath());
    } catch (failure) {
      // Sunucu hangi alanın hatalı olduğunu söylemez; iki alan da işaretlenir.
      setError({ field: "both", message: failure instanceof Error ? failure.message : "Giriş yapılamadı." });
      setLoading(false);
    }
  };

  const verify = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!challenge) return;
    if (code.replace(/\s+/g, "").length < 6) return setError({ field: "password", message: "Uygulamadaki 6 haneli kodu veya bir kurtarma kodunu girin." });
    setError(null);
    setLoading(true);
    try {
      await signInTwoFactor(challenge, code.trim());
      router.push(nextPath());
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : "Kod doğrulanamadı.";
      // Adımın süresi dolduysa şifre ekranına dönülür.
      if (/süresi doldu/i.test(message)) { setChallenge(null); setCode(""); }
      setError({ field: "password", message });
      setLoading(false);
    }
  };

  if (challenge) {
    return (
        <div className={styles.cardBody}>
          <AuthHead icon={<ShieldCheck size={22} />} title="İki adımlı doğrulama" description="Doğrulayıcı uygulamanızdaki 6 haneli kodu girin. Telefonunuza erişemiyorsanız kurtarma kodlarınızdan birini kullanın." />
          <form className={styles.stack} onSubmit={(event) => void verify(event)} noValidate>
            <div className={styles.field}>
              <Label htmlFor="login-code">Doğrulama kodu</Label>
              <Input id="login-code" value={code} onChange={(event) => { setCode(event.target.value); setError(null); }} autoComplete="one-time-code" inputMode="text" placeholder="123456" maxLength={12} aria-invalid={Boolean(error) || undefined} aria-describedby={error ? ERROR_ID : undefined} />
            </div>
            {error ? <div id={ERROR_ID}><FormMessage>{error.message}</FormMessage></div> : null}
            <Button className={styles.primary} type="submit" disabled={loading}>
              {loading ? <><Spinner />Doğrulanıyor</> : <>Doğrula ve giriş yap <ArrowRight size={18} /></>}
            </Button>
            <Button type="button" variant="link" onClick={() => { setChallenge(null); setCode(""); setError(null); }}>Başka hesapla giriş yap</Button>
          </form>
        </div>
    );
  }

  const emailInvalid = error?.field === "email" || error?.field === "both";
  const passwordInvalid = error?.field === "password" || error?.field === "both";

  return (
      <div className={styles.cardBody}>
        <AuthHead title="Tekrar hoş geldiniz" description="Qualytiq hesabınıza giriş yapın." />
        <div className={styles.stack}>
          <form className={styles.stack} onSubmit={(event) => void submit(event)} noValidate>
            <div className={styles.field}>
              <Label htmlFor="login-email">E-posta</Label>
              <Input id="login-email" type="email" value={email} onChange={(event) => { setEmail(event.target.value); setError(null); }} autoComplete="email" placeholder="ad@sirketiniz.com" aria-invalid={emailInvalid || undefined} aria-describedby={emailInvalid ? ERROR_ID : undefined} />
            </div>
            <div className={styles.field}>
              <div className={styles.labelRow}>
                <Label htmlFor="login-password">Şifre</Label>
                <Link href="/forgot-password">Şifremi unuttum</Link>
              </div>
              <PasswordInput id="login-password" value={password} onChange={(value) => { setPassword(value); setError(null); }} autoComplete="current-password" invalid={passwordInvalid} describedBy={passwordInvalid ? ERROR_ID : undefined} />
            </div>
            {error ? <div id={ERROR_ID}><FormMessage>{error.message}</FormMessage></div> : null}
            <Button className={styles.primary} type="submit" disabled={loading}>
              {loading ? <><Spinner />Giriş yapılıyor</> : <>Giriş yap <ArrowRight size={18} /></>}
            </Button>
          </form>
          <p className={styles.switch}>Hesabınız yok mu? <Link href="/signup" onClick={(event) => { if (onSignup) { event.preventDefault(); onSignup(); } }}>14 gün ücretsiz başlayın</Link></p>
          <Divider>veya</Divider>
          <GoogleButton verb="giriş yap" mode="login" next={typeof window === "undefined" ? undefined : nextPath()} />
        </div>
      </div>
  );
}
