"use client";
/* eslint-disable @next/next/no-html-link-for-pages -- Vinext RSC prefetching is not reliable on standalone cross-shell routes. */

import Image from "next/image";
import { ArrowRight, LayoutDashboard, LogIn } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { syncIfSignedIn, useAuthStatus } from "@/lib/customer/client";
import styles from "./public-header.module.css";

/*
 * Herkese açık sayfaların (Yardım, Yasal) ortak başlığı: panelin koyu çerçeve şeridi kullanılmaz; açık ve
 * saydam bir üst bar. Oturum yoksa Giriş yap / Ücretsiz başla, oturum varsa Çalışma alanına git gösterilir.
 */
export function PublicHeader({ badge, href, label }: { badge: string; href: string; label: string }) {
  const auth = useAuthStatus();
  useEffect(() => { void syncIfSignedIn(); }, []);
  const signedIn = auth === "signed-in";

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <a className={styles.brand} href={href} aria-label={label}>
          <span className={styles.logo} aria-hidden="true">
            <Image className="standalone-logo-light" src="/brand/logo/primary/svg/primary-black.svg" alt="" width={200} height={200} unoptimized priority />
            <Image className="standalone-logo-dark" src="/brand/logo/primary/svg/primary-white.svg" alt="" width={200} height={200} unoptimized priority />
          </span>
          <span className={styles.badge}>{badge}</span>
        </a>
        <nav className={styles.nav} aria-label="Hesap bağlantıları">
          {signedIn ? (
            <Button asChild><a href="/dashboard"><LayoutDashboard size={16} aria-hidden="true" />Çalışma alanına git</a></Button>
          ) : (
            <>
              <Button asChild variant="ghost"><a className={styles.login} href="/giris"><LogIn size={16} aria-hidden="true" /><span className={styles.loginText}>Giriş yap</span></a></Button>
              <Button asChild><a href="/signup">Ücretsiz başla<ArrowRight size={16} aria-hidden="true" /></a></Button>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}

export function HelpHeader() {
  return <PublicHeader badge="Yardım" href="/help" label="Qualytiq Yardım merkezi" />;
}

export function LegalHeader() {
  return <PublicHeader badge="Yasal" href="/legal" label="Qualytiq yasal metinler" />;
}
