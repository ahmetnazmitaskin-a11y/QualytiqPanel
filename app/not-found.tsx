"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { ArrowLeft, ArrowRight, ChartBar, FileText, LifeBuoy, LogIn, MessageSquareText, Rocket, Sparkles, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { syncIfSignedIn, useAuthStatus } from "@/lib/customer/client";
import { SiteNotFound } from "./components/site/site-not-found";
import styles from "./not-found.module.css";

type Shortcut = { href: string; label: string; hint: string; icon: LucideIcon; tone: string };

/* Kısayollar kenar çubuğundaki sayfa tonlarını taşır (Yorumlar okyanus, AI menekşe, Analizler arduvaz, Yardım deniz yeşili). */
const PANEL_SHORTCUTS: Shortcut[] = [
  { href: "/dashboard/reviews", label: "Yorumlar", hint: "Yanıt bekleyen yorumlar", icon: MessageSquareText, tone: "ocean" },
  { href: "/dashboard/ai", label: "AI Merkezi", hint: "Taslaklar ve onaylar", icon: Sparkles, tone: "violet" },
  { href: "/dashboard/analytics", label: "Analizler", hint: "Puan, trend ve yanıt oranı", icon: ChartBar, tone: "slate" },
  { href: "/help", label: "Yardım merkezi", hint: "Rehberler ve canlı destek", icon: LifeBuoy, tone: "teal" },
];

/* Oturumu olmayan ziyaretçi ve herkese açık adresler (/help, /legal) panele değil, açık sayfalara yönlenir. */
const PUBLIC_SHORTCUTS: Shortcut[] = [
  { href: "/legal", label: "Yasal metinler", hint: "Sözleşmeler, gizlilik ve rıza metinleri", icon: FileText, tone: "slate" },
  { href: "/giris", label: "Giriş yap", hint: "Hesabınızla çalışma alanına dönün", icon: LogIn, tone: "violet" },
  { href: "/signup", label: "Ücretsiz başla", hint: "14 günlük deneme hesabı açın", icon: Rocket, tone: "ocean" },
];

/** Panel adresleri (giriş gerektiren alan): panelin 404 çerçevesi. Diğer her adres tanıtım sitesinin 404'üdür. */
const PANEL_PATH = new RegExp("^/(dashboard|account|admin)(/|$)");

/** Bilinmeyen adresler: site adreslerinde site kabuğu (SiteNotFound), panel adreslerinde panelin çerçeveli yön bulma ekranı. */
export default function NotFound() {
  const pathname = usePathname() ?? "";
  if (!PANEL_PATH.test(pathname)) return <SiteNotFound />;
  return <PanelNotFound pathname={pathname} />;
}

function PanelNotFound({ pathname }: { pathname: string }) {
  const auth = useAuthStatus();
  useEffect(() => { void syncIfSignedIn(); }, []);
  const isPublic = auth === "signed-out" || /^\/(help|legal)(\/|$)/.test(pathname);
  const home = isPublic ? { href: "/help", label: "Yardım merkezine git", brand: "Qualytiq Yardım merkezi" } : { href: "/dashboard", label: "Ana sayfaya dön", brand: "Qualytiq ana sayfa" };
  const shortcuts = isPublic ? PUBLIC_SHORTCUTS : PANEL_SHORTCUTS;

  return (
    <div className={styles.frame}>
      <title>Sayfa bulunamadı — Qualytiq</title>
      <header className={styles.bar}>
        <Link href={home.href} className={styles.brand} aria-label={home.brand}>
          {/* Panel başlığıyla aynı kırpma (brand-logo-crop: 132 × 32); çerçeve koyu olduğu için beyaz logo. */}
          <span className={styles.logo} aria-hidden="true">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/logo/primary/svg/primary-white.svg" alt="" width={200} height={200} />
          </span>
        </Link>
      </header>
      <main className={styles.window}>
        <section className={styles.content} aria-labelledby="not-found-title">
          <p className={styles.code} aria-hidden="true">404</p>
          <h1 id="not-found-title">Bu sayfayı bulamadık</h1>
          <p className={styles.lead}>Adres taşınmış, kaldırılmış ya da yanlış yazılmış olabilir. Aşağıdaki sayfalardan devam edebilirsiniz.</p>
          <div className={styles.actions}>
            <Button asChild><Link href={home.href}><ArrowLeft size={16} aria-hidden="true" />{home.label}</Link></Button>
          </div>
          <nav className={styles.shortcuts} aria-label="Sık kullanılan sayfalar">
            <ul>
              {shortcuts.map(({ href, label, hint, icon: Icon, tone }) => (
                <li key={href}>
                  <Link href={href}>
                    <span className={styles.tile} data-tone={tone} aria-hidden="true"><Icon size={16} /></span>
                    <span className={styles.text}><b>{label}</b><small>{hint}</small></span>
                    <ArrowRight size={16} className={styles.arrow} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </section>
      </main>
    </div>
  );
}
