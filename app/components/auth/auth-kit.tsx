"use client";

import Image from "next/image";
import Link from "next/link";
import { LogoMark } from "@/app/components/site/logo-mark";
import { useEffect, useState, type ReactNode, type Ref } from "react";
import { ArrowLeft, Check, Eye, EyeOff, Info, LoaderCircle, Minus, ShieldCheck, TriangleAlert } from "../site/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { checkPassword } from "@/lib/password-policy";
import { startGoogleSignIn } from "@/lib/customer/client";
import { recordVisit } from "@/lib/site/site-config";
import styles from "./auth.module.css";

export { styles };

export const DASHBOARD_PATH = "/dashboard";
export const EASE_OUT = [0.23, 1, 0.32, 1] as const;
export const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());

/**
 * Kimlik ekranı kabuğu (2026-12-05): giriş/kayıt ekranıyla (auth-screen.tsx) aynı bölünmüş düzen — solda koyu marka paneli,
 * sağda form kartı. Şifre sıfırlama ve davet bağlantısı bunu kullanır; yalnız düzendir, kimlik mantığı çağıran bileşendedir.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  // Site ziyaret sayımı: yalnız listedeki sayfalar sayılır (şifremi unuttum); sıfırlama ve doğrulama bağlantıları sayılmaz.
  useEffect(() => { recordVisit(window.location.pathname); }, []);
  return (
    <div className={styles.screen} data-mode="login">
      <aside className={styles.panel} aria-label="Qualytiq">
        <div className={styles.panelBody}>
          <div className={styles.panelContent}>
            <p className={styles.asideTitle}>Hesabınız güvende.</p>
            <ul className={styles.panelFacts}>
              <li><ShieldCheck size={15} aria-hidden="true" />Giriş ve sıfırlama bağlantıları tek kullanımlıktır; sıfırlama bağlantısı 1 saat geçerlidir.</li>
              <li><ShieldCheck size={15} aria-hidden="true" />Sıfırlama bağlantısı yalnız hesabınızda kayıtlı e-posta adresine gönderilir.</li>
            </ul>
          </div>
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
          <Link href="/giris" className={styles.homeLink}><ArrowLeft size={16} aria-hidden="true" />Giriş</Link>
        </div>
        <main className={styles.formMain} id="auth-main" tabIndex={-1}>
          <div className={styles.card} data-slot="card">{children}</div>
        </main>
        <footer className={styles.footer}>
          <Link href="/legal/gizlilik-politikasi">Gizlilik</Link>
          <Link href="/legal/kullanim-kosullari">Kullanım koşulları</Link>
          <Link href="/legal/kvkk-aydinlatma-metni">KVKK</Link>
          <Link href="/legal/cerez-politikasi">Çerezler</Link>
          <a href="mailto:destek@qualytiq.com">Destek</a>
        </footer>
      </div>
    </div>
  );
}

export function AuthHead({ icon, title, description, success = false, headingRef, align = "center" }: { icon?: ReactNode; title: string; description: ReactNode; success?: boolean; headingRef?: Ref<HTMLHeadingElement>; align?: "center" | "start" }) {
  return (
    <header className={styles.head} data-align={align}>
      {icon ? <span className={`${styles.headIcon} ${success ? styles.isSuccess : ""}`} aria-hidden="true">{icon}</span> : null}
      <h1 ref={headingRef} tabIndex={-1}>{title}</h1>
      <p>{description}</p>
    </header>
  );
}

export function FormMessage({ tone = "error", children }: { tone?: "error" | "info"; children: ReactNode }) {
  return (
    <div className={`${styles.message} ${tone === "error" ? styles.isError : styles.isInfo}`} role={tone === "error" ? "alert" : "status"}>
      {tone === "error" ? <TriangleAlert size={16} /> : <Info size={16} />}
      <span>{children}</span>
    </div>
  );
}

export function Spinner() {
  return <LoaderCircle className={styles.spin} size={18} aria-hidden="true" />;
}

export type SocialProvider = "google" | "linkedin" | "apple";

const providers: { id: SocialProvider; label: string; mark: ReactNode }[] = [
  {
    id: "google",
    label: "Google",
    mark: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.5 5.5 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.7Z" />
        <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24Z" />
        <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1Z" />
        <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9Z" />
      </svg>
    ),
  },
  {
    id: "linkedin",
    label: "LinkedIn",
    mark: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect width="24" height="24" rx="4" fill="#0A66C2" />
        <path fill="#fff" d="M7.1 9.5H4.6V19h2.5V9.5ZM5.9 5a1.4 1.4 0 1 0 0 2.9 1.4 1.4 0 0 0 0-2.9ZM19.4 13.6c0-2.6-.6-4.3-3.5-4.3-1.4 0-2.3.7-2.7 1.4V9.5h-2.4V19h2.5v-4.7c0-1.2.2-2.5 1.8-2.5 1.5 0 1.6 1.4 1.6 2.6V19h2.6l.1-5.4Z" />
      </svg>
    ),
  },
  {
    id: "apple",
    label: "Apple",
    mark: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path fill="currentColor" d="M16.4 12.6c0-2.5 2-3.7 2.1-3.8a4.6 4.6 0 0 0-3.6-2c-1.5-.1-3 .9-3.7.9-.8 0-2-.9-3.2-.9a4.8 4.8 0 0 0-4.1 2.5c-1.8 3-.5 7.6 1.2 10.1.8 1.2 1.8 2.6 3.1 2.5 1.2 0 1.7-.8 3.2-.8s1.9.8 3.2.8c1.3 0 2.2-1.2 3-2.4a10 10 0 0 0 1.4-2.8 4.3 4.3 0 0 1-2.6-4ZM14 5.2c.7-.8 1.1-1.9 1-3-1 0-2.1.7-2.8 1.5-.6.7-1.2 1.8-1 2.9 1.1.1 2.1-.6 2.8-1.4Z" />
      </svg>
    ),
  },
];

/** Sağlayıcının resmî işareti (Hesabım › Bağlı giriş yöntemleri ile ortak). */
export function SocialMark({ provider }: { provider: SocialProvider }) {
  return <>{providers.find((item) => item.id === provider)?.mark}</>;
}

/** Sosyal giriş (Google/LinkedIn/Apple OAuth) bağlanınca true yapılır; o zamana kadar düğmeler hiç gösterilmez (pasif "yakında" düğmeleri yeni kullanıcıya bitmemiş ürün izlenimi veriyordu). */
export const SOCIAL_LOGIN_ENABLED = false;

/** `comingSoon`: sağlayıcı (OAuth) bağlanana kadar düğmeler açılamaz ve “Yakında” etiketi taşır (DESIGN.md). Verilmezse davranış değişmez. */
export function SocialButtons({ verb, pending = null, onSelect, comingSoon = false, compact = false }: { verb: string; pending?: SocialProvider | null; onSelect?: (provider: SocialProvider) => void; comingSoon?: boolean; compact?: boolean }) {
  /* `compact`: yan yana üç kısa düğme ve tek “Yakında” notu; açılamayan üç tam genişlik düğme formun yarısını kaplıyordu. */
  if (compact) {
    return (
      <div className={styles.socialCompact}>
        <div className={styles.socialRow}>
          {providers.map((provider) => (
            <Button key={provider.id} type="button" variant="outline" disabled={comingSoon || pending !== null} aria-busy={pending === provider.id} aria-label={`${provider.label} ile ${verb}${comingSoon ? " (yakında)" : ""}`} onClick={() => onSelect?.(provider.id)}>
              <span className={styles.socialMark}>{pending === provider.id ? <Spinner /> : provider.mark}</span>
              {provider.label}
            </Button>
          ))}
        </div>
        {comingSoon ? <p className={styles.socialNote}>Google, LinkedIn ve Apple ile giriş <Badge variant="secondary" className={styles.soon}>Yakında</Badge></p> : null}
      </div>
    );
  }
  return (
    <div className={styles.social}>
      {providers.map((provider) => (
        <Button key={provider.id} type="button" variant="outline" disabled={comingSoon || pending !== null} aria-busy={pending === provider.id} onClick={() => onSelect?.(provider.id)}>
          <span className={styles.socialMark}>{pending === provider.id ? <Spinner /> : provider.mark}</span>
          {`${provider.label} ile ${verb}`}
          {comingSoon ? <Badge variant="secondary" className={styles.soon}>Yakında</Badge> : null}
        </Button>
      ))}
    </div>
  );
}

/** Google ile giriş/kayıt düğmesi (tek etkin sosyal sağlayıcı). Tıklanınca Google'a yönlenir; hata düğmenin altında gösterilir. */
export function GoogleButton({ verb, mode, next }: { verb: string; mode: "login" | "signup"; next?: string }) {
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState("");
  const google = providers[0];
  const start = async () => {
    setPending(true);
    setFailure("");
    try {
      await startGoogleSignIn(mode, next);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "Google ile devam edilemedi.");
      setPending(false);
    }
  };
  return (
    <div className={styles.social}>
      <Button type="button" variant="outline" disabled={pending} aria-busy={pending} onClick={() => void start()}>
        <span className={styles.socialMark}>{pending ? <Spinner /> : google.mark}</span>
        {`Google ile ${verb}`}
      </Button>
      {failure ? <FormMessage>{failure}</FormMessage> : null}
    </div>
  );
}

export function Divider({ children = "veya e-postayla" }: { children?: ReactNode }) {
  return <div className={styles.divider} role="separator" data-slot="separator">{children}</div>;
}

export function PasswordInput({ id, value, onChange, autoComplete, placeholder, invalid, describedBy }: { id: string; value: string; onChange: (value: string) => void; autoComplete: string; placeholder?: string; invalid?: boolean; describedBy?: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className={styles.inputWrap}>
      <Input id={id} type={visible ? "text" : "password"} value={value} onChange={(event) => onChange(event.target.value)} autoComplete={autoComplete} placeholder={placeholder} aria-invalid={invalid || undefined} aria-describedby={describedBy} />
      <Button type="button" variant="ghost" size="icon" className={styles.inputAction} onClick={() => setVisible((current) => !current)} aria-label={visible ? "Şifreyi gizle" : "Şifreyi göster"} aria-pressed={visible}>
        {visible ? <EyeOff size={18} /> : <Eye size={18} />}
      </Button>
    </div>
  );
}

export function PasswordStrength({ id, value }: { id: string; value: string }) {
  const { rules, passed } = checkPassword(value);
  return (
    <div className={styles.strength} id={id}>
      <div className={styles.strengthBars} data-level={value ? Math.max(1, passed) : 0} aria-hidden="true"><span /><span /><span /></div>
      <ul className={styles.rules}>
        {rules.map((rule) => (
          <li key={rule.id} data-ok={rule.ok || undefined}>
            {rule.ok ? <Check size={13} aria-hidden="true" /> : <Minus size={13} aria-hidden="true" />}
            <span className="sr-only">{rule.ok ? "Karşılandı: " : "Eksik: "}</span>{rule.label}
          </li>
        ))}
      </ul>
    </div>
  );
}
