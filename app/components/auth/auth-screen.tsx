"use client";

import Image from "next/image";
import Link from "next/link";
import { LogoMark } from "@/app/components/site/logo-mark";
import { lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, m } from "motion/react";
import { ArrowLeft, Check, CheckCheck, ShieldAlert, Sparkles } from "@/app/components/site/icons";
import { BrandLogo } from "@/components/ui/brand-logo";
import { recordVisit } from "@/lib/site/site-config";
import { isReplayFrame } from "@/lib/site/consent-client";
import { ConsentManager } from "@/app/components/site/consent-manager";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { EASE_OUT, styles } from "./auth-kit";

export type AuthMode = "login" | "signup";

/* Giriş ve kayıt formları ayrı parçalardır (2026-12-06, performans): giriş sayfası kayıt akışının telefon, ülke ve seçim
   alanlarını (~300 KB) indirmez. Diğer mod tarayıcı boştayken önceden yüklenir; geçiş anında beklenmez. */
const loadLogin = () => import("./login-screen");
const loadSignup = () => import("./signup-flow");
const LoginScreen = lazy(() => loadLogin().then((module) => ({ default: module.LoginScreen })));
const SignupFlow = lazy(() => loadSignup().then((module) => ({ default: module.SignupFlow })));

const TITLES: Record<AuthMode, string> = { login: "Giriş yap — Qualytiq", signup: "Kayıt ol — Qualytiq" };
const PATHS: Record<AuthMode, string> = { login: "/giris", signup: "/signup" };

/*
 * Giriş ve kayıt tek ekran (2026-12-05): solda koyu ürün paneli, sağda form kartı. “Ücretsiz başlayın” ya da “Giriş yapın”
 * sayfayı yeniden yüklemez; panel daralır/genişler, kart içeriği yer değiştirir, adres çubuğu /giris ↔ /signup olur
 * (replaceState: geçmişe yeni kayıt eklenmez, geri tuşu siteden önceki sayfaya döner). Kimlik mantığı login-screen.tsx ve
 * signup-flow.tsx'tedir; burada yalnız düzen vardır.
 */
export function AuthScreen({ initial }: { initial: AuthMode }) {
  const reducedMotion = useReducedMotion();
  const [mode, setMode] = useState<AuthMode>(initial);
  const [steps, setSteps] = useState<{ labels: string[]; index: number }>({ labels: [], index: 0 });

  const switchTo = useCallback((next: AuthMode) => {
    setMode(next);
    window.history.replaceState(window.history.state, "", PATHS[next]);
    document.title = TITLES[next];
    window.scrollTo({ top: 0 });
  }, []);
  const onStep = useCallback((labels: string[], index: number) => setSteps({ labels, index }), []);
  // Site ziyaret sayımı (/admin › Site): giriş ve kayıt aynı ekranda geçiş yaptığı için mod değişince de sayılır.
  useEffect(() => { if (!isReplayFrame()) recordVisit(PATHS[mode]); }, [mode]);

  useEffect(() => {
    const preload = mode === "login" ? loadSignup : loadLogin;
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(() => void preload(), { timeout: 4000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(() => void preload(), 2000);
    return () => window.clearTimeout(id);
  }, [mode]);

  return (
    <div className={styles.screen} data-mode={mode}>
      <aside className={styles.panel} aria-label="Qualytiq">
        <div className={styles.panelBody}>
          <AnimatePresence mode="wait" initial={false}>
            <m.div
              key={mode}
              className={styles.panelContent}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: reducedMotion ? 0 : 0.28, ease: EASE_OUT }}
            >
              {mode === "login" ? <LoginPanel /> : <SignupPanel labels={steps.labels} index={steps.index} />}
            </m.div>
          </AnimatePresence>
        </div>
        {/* Altbilgideki gibi büyük, hafif saydam logo: panelin tabanında, yanlardan biraz taşar. */}
        <div className={styles.panelMark} aria-hidden="true"><LogoMark /></div>
        <p className={styles.panelFoot}>© {new Date().getFullYear()} Qualytiq</p>
      </aside>

      <div className={styles.formSide}>
        <div className={styles.formTop}>
          <Link href="/" className={`${styles.brand} brand brand-official`} aria-label="Qualytiq ana sayfası">
            <span className="brand-logo-crop" aria-hidden="true">
              <Image className="brand-logo-light" src="/brand/logo/primary/svg/primary-black.svg" alt="" width={200} height={200} unoptimized />
              <Image className="brand-logo-dark" src="/brand/logo/primary/svg/primary-white.svg" alt="" width={200} height={200} unoptimized />
            </span>
          </Link>
          <Link href="/" className={styles.homeLink}><ArrowLeft size={16} aria-hidden="true" />Ana sayfa</Link>
        </div>
        <main className={styles.formMain} id="auth-main" tabIndex={-1}>
          <div className={styles.card} data-slot="card">
            <AnimatePresence mode="wait" initial={false}>
              <m.div
                key={mode}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: reducedMotion ? 0 : 0.22, ease: EASE_OUT }}
              >
                <Suspense fallback={<div className={styles.cardFallback} aria-hidden="true" />}>
                  {mode === "login" ? <LoginScreen onSignup={() => switchTo("signup")} /> : <SignupFlow onLogin={() => switchTo("login")} onStep={onStep} />}
                </Suspense>
              </m.div>
            </AnimatePresence>
          </div>
        </main>
        <footer className={styles.footer}>
          <Link href="/legal/gizlilik-politikasi">Gizlilik</Link>
          <Link href="/legal/kullanim-kosullari">Kullanım koşulları</Link>
          <Link href="/legal/kvkk-aydinlatma-metni">KVKK</Link>
          <Link href="/legal/cerez-politikasi">Çerezler</Link>
          <a href="mailto:destek@qualytiq.com">Destek</a>
        </footer>
      </div>
      <ConsentManager path={PATHS[mode]} />
    </div>
  );
}

/* ---------- Giriş paneli: yorum kuyruğundan canlı bir kesit (örnek veri). Durumlar sırayla ilerler: yazılıyor → taslak →
   yayınlandı; riskli yorum hep insan onayında kalır. Hareket azaltmada ilk kare sabit durur. */
type QueueState = "done" | "writing" | "draft" | "hold";
const QUEUE: { platform: "google" | "tripadvisor" | "trustpilot"; who: string; text: string; states: QueueState[] }[] = [
  { platform: "google", who: "Elif K. · 5★", text: "Pazar kahvaltısı harikaydı, simitler sıcacıktı.", states: ["done", "done", "done"] },
  { platform: "tripadvisor", who: "Sarah W. · 4★", text: "Great menemen, a bit slow though.", states: ["writing", "draft", "done"] },
  { platform: "google", who: "Ayşe T. · 2★", text: "Paket servis 50 dakika sürdü, yemekler soğuktu.", states: ["draft", "draft", "draft"] },
  { platform: "trustpilot", who: "Murat A. · 1★", text: "Yemekten sonra gece rahatsızlandık…", states: ["hold", "hold", "hold"] },
];
const STATE: Record<QueueState, { label: string; icon: ReactNode }> = {
  done: { label: "Yayınlandı", icon: <Check size={12} aria-hidden="true" /> },
  writing: { label: "Yazılıyor", icon: <span className={styles.typing} aria-hidden="true"><i /><i /><i /></span> },
  draft: { label: "Taslak hazır", icon: <Sparkles size={12} aria-hidden="true" /> },
  hold: { label: "İnsan onayında", icon: <ShieldAlert size={12} aria-hidden="true" /> },
};

function LoginPanel() {
  const reducedMotion = useReducedMotion();
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (reducedMotion) return;
    const timer = window.setInterval(() => setTick((current) => (current + 1) % 3), 2800);
    return () => window.clearInterval(timer);
  }, [reducedMotion]);
  const frame = reducedMotion ? 0 : tick;
  return (
    <>
      <p className={styles.asideTitle}>Kaldığınız yerden devam edin.</p>
      <span className={styles.asideEyebrow}>Bugünün kuyruğu <em>Örnek veri</em></span>
      <ul className={styles.asideQueue}>
        {QUEUE.map((item) => {
          const state = item.states[frame];
          return (
            <li key={item.who}>
              <span className={styles.asideLogo}><BrandLogo brand={item.platform} size={16} /></span>
              <span className={styles.asideText}><strong>{item.who}</strong>{item.text}</span>
              <AnimatePresence mode="wait" initial={false}>
                <m.span
                  key={state}
                  className={styles.asideState}
                  data-state={state}
                  initial={{ opacity: 0, scale: 0.92 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.92 }}
                  transition={{ duration: 0.18, ease: EASE_OUT }}
                >
                  {STATE[state].icon}{STATE[state].label}
                </m.span>
              </AnimatePresence>
            </li>
          );
        })}
      </ul>
      <p className={styles.asideNote}><ShieldAlert size={15} aria-hidden="true" />Riskli yorumlar hiçbir modda otomatik yayınlanmaz; son karar sizde.</p>
    </>
  );
}

/* ---------- Kayıt paneli: adımlar dikey listede (kartın yatay çubuğunun masaüstü karşılığı) ve deneme koşulları. */
function SignupPanel({ labels, index }: { labels: string[]; index: number }) {
  return (
    <>
      <p className={styles.asideTitle}>14 gün ücretsiz deneyin.</p>
      <ol className={styles.panelSteps} aria-label="Kayıt adımları">
        {labels.map((label, position) => {
          const state = position === index ? "current" : position < index ? "done" : "todo";
          return (
            <li key={label} data-state={state} aria-current={state === "current" ? "step" : undefined}>
              <b>{state === "done" ? <Check size={13} aria-hidden="true" /> : position + 1}</b>
              {label}
            </li>
          );
        })}
      </ol>
      <ul className={styles.panelFacts}>
        <li><CheckCheck size={15} aria-hidden="true" />Kart gerekmez; 14 gün ve 10 AI yanıtı, hangisi önce dolarsa.</li>
        <li><CheckCheck size={15} aria-hidden="true" />Riskli yorumlar hiçbir modda otomatik yayınlanmaz.</li>
      </ul>
    </>
  );
}
