"use client";
/* eslint-disable @next/next/no-html-link-for-pages -- Panel, yardım ve yasal sayfalar ayrı kabuktadır; tam yükleme bilinçlidir. */

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  Activity, ArrowRight, BarChart3, BedDouble, BookCheck, Building2, ChevronDown, CircleHelp, Coffee, LayoutDashboard, LayoutGrid, LifeBuoy, Menu,
  Eye, MessageCircle, Network, Package, Plug, ShieldCheck, Sparkles, Stethoscope, Store, UtensilsCrossed, X, type SiteIcon,
} from "./icons";
import { animate, m, AnimatePresence, MotionConfig } from "motion/react";
import { OffscreenPause } from "./offscreen-pause";
import { HelpChat } from "../help/help-chat";
import { Button } from "@/components/ui/button";
import { syncIfSignedIn, useAuthStatus } from "@/lib/customer/client";
import { FOOTER, FOOTER_LEGAL, NAV, type NavGroup } from "@/lib/site/content";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { PAYMENT_METHODS, PaymentLogo } from "./brands";
import { LanguageMenu } from "./language-menu";
import { SiteBanner } from "./site-banner";
import { ConsentManager } from "./consent-manager";
import { isReplayFrame, openConsentPreferences } from "@/lib/site/consent-client";
import { recordVisit, useSiteConfig } from "@/lib/site/site-config";
import { LogoMark } from "./logo-mark";
import { StoryArt } from "./art";
import { useSmoothWheel } from "./smooth-scroll";
import styles from "./site.module.css";
import { useT } from "./i18n";

const EASE = [0.23, 1, 0.32, 1] as const;
const subscribeNoop = () => () => {};

/**
 * Sitenin kabuğu: üst bar, içerik ve altbilgi. Bar altbilgi panelinin kenarlarıyla hizalı bir karttır: en üstte beyaz, kaydırınca
 * bulanık menekşe-mürekkep; biçimi değişmez, kaydırmada yalnız logo daralır. Tüm sayfalar aynı genişlik standardını kullanır (site.module.css --st-gutter / --st-edge).
 */
/** Yasal bağlantılar tek uzun satır yerine iki grupta (sözleşmeler / veri ve gizlilik). */
const PRIVACY_LINKS = new Set(["/legal/gizlilik-politikasi", "/legal/kvkk-aydinlatma-metni", "/legal/cerez-politikasi", "/legal/alt-isleyenler", "/legal/veri-sahibi-basvuru", "/legal/yapay-zeka-seffaflik"]);
const LEGAL_GROUPS = [
  { label: "Sözleşmeler", links: FOOTER_LEGAL.filter((link) => !PRIVACY_LINKS.has(link.href)) },
  { label: "Veri ve gizlilik", links: FOOTER_LEGAL.filter((link) => PRIVACY_LINKS.has(link.href)) },
];

export function SiteShell({ children }: { children: ReactNode }) {
  const t = useT();
  const pathname = usePathname();
  const config = useSiteConfig();
  useSmoothWheel();
  // /admin › Oturum kayıtları oynatıcısının çerçevesi: sayım, Qubi, duyuru ve çerez bandı yok; kaydırma çubuğu gizli.
  const replayFrame = useSyncExternalStore(subscribeNoop, isReplayFrame, () => false);
  // Ziyaret sayımı + /admin'den yönetilen site ayarları (duyuru, Qubi): her sayfa değişiminde tek istek.
  useEffect(() => { if (pathname && !replayFrame) recordVisit(pathname); }, [pathname, replayFrame]);
  useEffect(() => {
    document.documentElement.toggleAttribute("data-replay", replayFrame);
  }, [replayFrame]);
  return (
    <MotionConfig reducedMotion="user">
      <div className={styles.site}>
        <a className="skip-link" href="#site-main">{t("Ana içeriğe geç")}</a>
        <SiteHeader />
        <main id="site-main" tabIndex={-1}>{children}</main>
        <OffscreenPause />
        <SiteFooter />
        {/* Ana sayfada Qubi sayfanın içinde (inline sohbet); diğer sayfalarda sol altta. /admin › Site ayarları kapatabilir. */}
        {pathname !== "/" && config.qubi && !replayFrame ? <HelpChat /> : null}
        {replayFrame ? null : <SiteBanner />}
        {pathname ? <ConsentManager path={pathname} /> : null}
      </div>
    </MotionConfig>
  );
}

const LINK_ICONS: Record<string, SiteIcon> = {
  "/qualytiq-ai": Sparkles,
  "/ozellikler": LayoutGrid,
  "/analiz-ve-raporlar": BarChart3,
  "/entegrasyonlar": Plug,
  "/guvenlik": ShieldCheck,
  "/yanit-standardi": BookCheck,
  "/status": Activity,
  "/legal/yapay-zeka-seffaflik": Eye,
  "/sektorler": Store,
  "/sektorler/restoran": UtensilsCrossed,
  "/sektorler/otel": BedDouble,
  "/sektorler/kafe": Coffee,
  "/sektorler/klinik": Stethoscope,
  "/sektorler/e-ticaret": Package,
  "/sektorler/zincir": Network,
  "/sektorler/tum-isletmeler": LayoutGrid,
  "/hakkimizda": Building2,
  "/iletisim": MessageCircle,
  "/sss": CircleHelp,
  "/help": LifeBuoy,
};

const QUICK_LINKS = [
  { href: "/fiyatlandirma", label: "Fiyatlandırma" },
  { href: "/sss", label: "Sık sorulan sorular" },
  { href: "/iletisim", label: "İletişim" },
  { href: "/status", label: "Sistem durumu" },
];

/** İçeriğin yüksekliğini izler; panel gruplar arasında geçerken yüksekliği yumuşakça değişir. */
function useHeight<T extends HTMLElement>() {
  const [element, setElement] = useState<T | null>(null);
  const [height, setHeight] = useState<number | "auto">("auto");
  useEffect(() => {
    if (!element) return;
    const observer = new ResizeObserver(() => setHeight(element.offsetHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return { ref: setElement, height };
}

function SiteHeader() {
  const t = useT();
  const nav = t.deep(NAV);
  const auth = useAuthStatus();
  const pathname = usePathname();
  const reducedMotion = useReducedMotion();
  const [open, setOpen] = useState<number | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [direction, setDirection] = useState(0);
  const [drawer, setDrawer] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [light, setLight] = useState(true);
  const headerRef = useRef<HTMLElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const pricingRef = useRef<HTMLAnchorElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const pillShown = useRef(false);
  const timers = useRef<{ open?: number; close?: number; openedAt: number }>({ openedAt: 0 });
  const openRef = useRef<number | null>(null);
  const { ref: measureRef, height } = useHeight<HTMLDivElement>();
  useEffect(() => { openRef.current = open; }, [open]);

  useEffect(() => { void syncIfSignedIn(); }, []);
  useEffect(() => {
    // Bar en üstte ve açık zeminli bir hero'nun ([data-header-light]) üstündeyken beyazdır, hero bitince menekşeye döner;
    // böylece aynı açık zeminde ton değişmez.
    const onScroll = () => {
      setScrolled(window.scrollY > 24);
      const zone = document.querySelector("[data-header-light]");
      const barBottom = headerRef.current?.getBoundingClientRect().bottom ?? 80;
      setLight(window.scrollY <= 24 || (zone ? zone.getBoundingClientRect().bottom > barBottom : false));
    };
    onScroll();
    // Yenilemede tarayıcı kaydırma konumunu sonradan geri yükler (olay gelmeyebilir): bir kare sonra ve yüklenince yeniden ölç.
    const frame = window.requestAnimationFrame(onScroll);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("load", onScroll);
    return () => { window.cancelAnimationFrame(frame); window.removeEventListener("scroll", onScroll); window.removeEventListener("load", onScroll); };
  }, [pathname]);
  // Sayfa değişince açık menü ve çekmece kapanır.
  useEffect(() => { const frame = window.requestAnimationFrame(() => { setOpen(null); setDrawer(false); }); return () => window.cancelAnimationFrame(frame); }, [pathname]);

  const clearTimers = () => { window.clearTimeout(timers.current.open); window.clearTimeout(timers.current.close); };
  const show = useCallback((index: number) => {
    clearTimers();
    const current = openRef.current;
    if (current !== index) { setDirection(current === null ? 0 : index > current ? 1 : -1); timers.current.openedAt = Date.now(); }
    openRef.current = index;
    setOpen(index);
  }, []);
  const close = useCallback((focusTrigger = false) => {
    clearTimers();
    const current = openRef.current;
    if (focusTrigger && current !== null) triggerRefs.current[current]?.focus();
    openRef.current = null;
    setOpen(null);
  }, []);

  useEffect(() => {
    if (open === null && !drawer) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") { close(true); setDrawer(false); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, drawer, close]);
  useEffect(() => {
    document.documentElement.style.overflow = drawer ? "hidden" : "";
    return () => { document.documentElement.style.overflow = ""; };
  }, [drawer]);
  // Menü açıkken (çekmece ya da mega menü) sabit Qubi düğmesi gizlenir: help.module.css › html[data-site-menu].
  useEffect(() => {
    document.documentElement.toggleAttribute("data-site-menu", drawer || open !== null);
    return () => document.documentElement.removeAttribute("data-site-menu");
  }, [drawer, open]);

  const signedIn = auth === "signed-in";
  const active = (href: string) => pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));
  const group = open === null ? null : nav[open];
  // Menü ışığı: açık grubun düğmesinde durur; kapalıyken imlecin üstündeki öğeyi izler.
  const pill = open !== null ? nav[open].label : hover;
  const navKey = nav.map((item) => item.label).join("|");

  /* Menü ışığı tek bir öğedir: hedef düğmenin konumuna yayla kayar (layout animasyonu gerektirmez, hafif hareket
     paketiyle çalışır). Görünmüyorken ilk konumuna anında yerleşir; hızlı geçişlerde yarım kalan kayma yeni hedefe döner. */
  useLayoutEffect(() => {
    const span = pillRef.current;
    if (!span) return;
    const index = pill === null ? -1 : navKey.split("|").indexOf(pill);
    const target = pill === "pricing" ? pricingRef.current : index >= 0 ? triggerRefs.current[index] : null;
    if (!target) { span.style.opacity = "0"; pillShown.current = false; return; }
    const box = { x: target.offsetLeft, y: target.offsetTop + 4, width: target.offsetWidth, height: target.offsetHeight - 8 };
    const controls = animate(span, box, pillShown.current && !reducedMotion ? { type: "spring", bounce: 0.16, duration: 0.42 } : { duration: 0 });
    span.style.opacity = "1";
    pillShown.current = true;
    return () => controls.stop();
  }, [pill, navKey, reducedMotion]);

  return (
    <>
      <header
        ref={headerRef}
        className={styles.header}
        data-scrolled={scrolled || undefined}
        data-bg={light ? "light" : "dark"}
        data-open={open !== null || drawer || undefined}
        onPointerEnter={() => window.clearTimeout(timers.current.close)}
        onPointerLeave={(event) => { if (event.pointerType === "mouse" && open !== null) timers.current.close = window.setTimeout(() => setOpen(null), 200); }}
        onBlur={(event) => { if (!headerRef.current?.contains(event.relatedTarget as Node)) setOpen(null); }}
      >
        <div className={styles.bar}>
          <Link className={styles.brand} href="/" aria-label={t("Qualytiq ana sayfa")}><LogoMark compact={scrolled} className={styles.logo} /></Link>
          <nav className={styles.nav} aria-label={t("Site menüsü")} onPointerLeave={() => setHover(null)}>
            <span ref={pillRef} className={styles.navPill} aria-hidden="true" />
            {nav.map((item, index) => (
              <button
                key={item.label}
                ref={(element) => { triggerRefs.current[index] = element; }}
                type="button"
                className={styles.navTrigger}
                aria-expanded={open === index}
                aria-controls="site-mega"
                onPointerEnter={(event) => {
                  if (event.pointerType !== "mouse") return;
                  setHover(item.label);
                  window.clearTimeout(timers.current.open);
                  if (open !== null) show(index);
                  else timers.current.open = window.setTimeout(() => show(index), 90);
                }}
                onClick={() => (open === index && Date.now() - timers.current.openedAt > 400 ? close() : show(index))}
                onKeyDown={(event) => {
                  if (event.key !== "ArrowDown") return;
                  event.preventDefault();
                  show(index);
                  window.setTimeout(() => panelRef.current?.querySelector<HTMLAnchorElement>("a")?.focus(), 60);
                }}
              >
                {item.label}<ChevronDown size={14} weight="bold" aria-hidden="true" />
              </button>
            ))}
            <Link
              ref={pricingRef}
              className={styles.navTrigger}
              href="/fiyatlandirma"
              aria-current={active("/fiyatlandirma") ? "page" : undefined}
              onPointerEnter={(event) => { if (event.pointerType !== "mouse") return; setHover("pricing"); if (open !== null) close(); }}
            >
              {t("Fiyatlandırma")}
            </Link>
          </nav>
          <div className={styles.headerActions}>
            <LanguageMenu />
            {signedIn ? (
              <Button asChild className={`${styles.hideMobile} ${styles.cta}`}><a href="/dashboard"><LayoutDashboard size={16} aria-hidden="true" />{t("Panele git")}</a></Button>
            ) : (
              <>
                <Button asChild variant="ghost" className={styles.hideMobile}><a href="/giris">{t("Giriş yap")}</a></Button>
                <Button asChild className={`${styles.hideMobile} ${styles.cta}`}><a href="/signup">{t("Ücretsiz başlayın")}<ArrowRight size={16} aria-hidden="true" /></a></Button>
              </>
            )}
            <Button type="button" variant="ghost" size="icon" className={styles.menuButton} aria-label={t(drawer ? "Menüyü kapat" : "Menüyü aç")} aria-expanded={drawer} aria-controls="site-drawer" onClick={() => setDrawer(!drawer)}>
              {drawer ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
            </Button>
          </div>
        </div>

        {/* Barın altında yüzen panel: bütün gruplar aynı paneli kullanır, gruplar arasında içerik yana kayar. */}
        <AnimatePresence>
          {group ? (
            <m.div
              key="mega"
              id="site-mega"
              ref={panelRef}
              className={styles.mega}
              style={{ transformOrigin: "50% 0" }}
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
              animate={reducedMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: reducedMotion ? 0 : 0.22, ease: EASE }}
            >
              <m.div className={styles.megaClip} animate={{ height }} initial={false} transition={{ duration: reducedMotion ? 0 : 0.32, ease: EASE }}>
                <div ref={measureRef}>
                  <AnimatePresence mode="popLayout" initial={false} custom={direction}>
                    <m.div
                      key={group.label}
                      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, x: direction * 32 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: direction * -32 }}
                      transition={{ duration: reducedMotion ? 0 : 0.28, ease: EASE }}
                    >
                      <MegaContent group={group} active={active} onNavigate={() => close()} animate={!reducedMotion && direction === 0} />
                    </m.div>
                  </AnimatePresence>
                  <div className={styles.megaQuick}>
                    <p>{t("Qualytiq AI yanıtı hazırlar; yayın kararı her zaman sizde.")}</p>
                    <nav aria-label={t("Hızlı bağlantılar")}>
                      {QUICK_LINKS.map((link) => <a key={link.href} href={link.href} onClick={() => close()}>{t(link.label)}<ArrowRight size={13} weight="bold" aria-hidden="true" /></a>)}
                    </nav>
                  </div>
                </div>
              </m.div>
            </m.div>
          ) : null}
        </AnimatePresence>
      </header>

      <AnimatePresence>
        {group ? (
          <m.div key="scrim" className={styles.scrim} aria-hidden="true" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reducedMotion ? 0 : 0.24 }} onClick={() => close()} />
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {drawer ? (
          <m.div
            key="drawer"
            id="site-drawer"
            className={styles.drawer}
            role="dialog"
            aria-modal="true"
            aria-label={t("Site menüsü")}
            data-native-scroll=""
            initial={reducedMotion ? { opacity: 0 } : { clipPath: "inset(0 0 100% 0)" }}
            animate={reducedMotion ? { opacity: 1 } : { clipPath: "inset(0 0 0% 0)" }}
            exit={reducedMotion ? { opacity: 0 } : { clipPath: "inset(0 0 100% 0)" }}
            transition={{ duration: reducedMotion ? 0 : 0.42, ease: EASE }}
          >
            <MobileMenu signedIn={signedIn} reducedMotion={reducedMotion} />
          </m.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}

function MegaContent({ group, active, onNavigate, animate }: { group: NavGroup; active: (href: string) => boolean; onNavigate: () => void; animate: boolean }) {
  const t = useT();
  const { feature } = group;
  const enter = (index: number) => (animate ? { initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.4, ease: EASE, delay: 0.06 + index * 0.04 } } : {});
  return (
    <div className={styles.megaGrid}>
      <m.div className={styles.megaIntro} {...enter(0)}>
        <p className={styles.megaLabel}>{group.label}</p>
        <p className={styles.megaSummary}>{group.summary}</p>
      </m.div>
      <ul className={styles.megaLinks} data-count={group.links.length}>
        {group.links.map((link, index) => {
          const Icon = LINK_ICONS[link.href] ?? ArrowRight;
          return (
            <m.li key={link.href} {...enter(index + 1)}>
              <a className={styles.megaLink} href={link.href} aria-current={active(link.href) ? "page" : undefined} data-highlight={link.highlight || undefined} onClick={onNavigate}>
                {link.highlight ? <Icon className={styles.megaWatermark} size={120} aria-hidden="true" /> : null}
                <Icon className={styles.megaIcon} size={22} aria-hidden="true" />
                <span className={styles.megaText}><strong>{link.label}</strong>{link.description ? <small>{link.description}</small> : null}</span>
                <ArrowRight className={styles.megaGo} size={16} weight="bold" aria-hidden="true" />
              </a>
            </m.li>
          );
        })}
      </ul>
      <m.a className={styles.megaFeature} href={feature.href} onClick={onNavigate} {...enter(group.links.length + 1)}>
        {feature.image ? <Image className={styles.megaFeatureArt} src={feature.image} alt="" width={640} height={480} unoptimized /> : <StoryArt kind={feature.art ?? "ribbon"} className={styles.megaFeatureArt} />}
        <span className={styles.megaFeatureText}>
          <small>{feature.eyebrow}</small>
          <strong>{feature.title}</strong>
          <span className={styles.megaFeatureGo}>{t("Keşfedin")}<ArrowRight size={15} aria-hidden="true" /></span>
        </span>
      </m.a>
    </div>
  );
}

function MobileMenu({ signedIn, reducedMotion }: { signedIn: boolean; reducedMotion: boolean }) {
  const t = useT();
  const nav = t.deep(NAV);
  const [expanded, setExpanded] = useState<number | null>(0);
  const enter = (index: number) => (reducedMotion ? {} : { initial: { opacity: 0, y: 16 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.42, ease: EASE, delay: 0.12 + index * 0.05 } });
  return (
    <div className={styles.drawerBody}>
      {nav.map((group, index) => (
        <m.div key={group.label} className={styles.drawerGroup} {...enter(index)}>
          <button type="button" className={styles.drawerTrigger} aria-expanded={expanded === index} aria-controls={`drawer-${index}`} onClick={() => setExpanded(expanded === index ? null : index)}>
            {group.label}<ChevronDown size={18} aria-hidden="true" />
          </button>
          <AnimatePresence initial={false}>
            {expanded === index ? (
              <m.div id={`drawer-${index}`} className={styles.drawerLinks} initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: reducedMotion ? 0 : 0.28, ease: EASE }}>
                {group.links.map((link) => {
                  const Icon = LINK_ICONS[link.href] ?? ArrowRight;
                  return <a key={link.href} href={link.href}><Icon size={20} aria-hidden="true" />{link.label}</a>;
                })}
              </m.div>
            ) : null}
          </AnimatePresence>
        </m.div>
      ))}
      <m.div className={styles.drawerGroup} {...enter(nav.length)}><a className={styles.drawerTrigger} href="/fiyatlandirma">{t("Fiyatlandırma")}</a></m.div>
      <m.div className={styles.drawerActions} {...enter(nav.length + 1)}>
        {signedIn ? <Button asChild><a href="/dashboard">{t("Panele git")}</a></Button> : <>
          <Button asChild className={styles.cta}><a href="/signup">{t("Ücretsiz başlayın")}<ArrowRight size={16} aria-hidden="true" /></a></Button>
          <Button asChild variant="outline"><a href="/giris">{t("Giriş yap")}</a></Button>
        </>}
      </m.div>
    </div>
  );
}

function SiteFooter() {
  const t = useT();
  return (
    <footer className={styles.footer}>
      <div className={styles.footerPanel}>
      <div className={styles.container}>
        <div className={styles.footerGrid}>
          <div className={styles.footerBrand}>
            <LogoMark className={styles.footerLogo} />
            <p>{t("Müşteri yorumlarını tek kuyrukta toplar, Qualytiq AI ile güvenle yanıtlar. Karar her zaman sizde.")}</p>
            <div className={styles.footerActions}>
              <Button asChild className={styles.footerCta}><a href="/signup">{t("Ücretsiz başlayın")}<ArrowRight size={15} aria-hidden="true" /></a></Button>
              <a className={styles.footerStatus} href="/status"><i aria-hidden="true" />{t("Sistem durumu")}</a>
            </div>
          </div>
          {t.deep(FOOTER).map((group) => (
            <nav key={group.label} className={styles.footerCol} aria-label={group.label}>
              <h2>{group.label}</h2>
              <ul>{group.links.map((link) => <li key={link.href}><a className={styles.footerLink} href={link.href}>{link.label}</a></li>)}</ul>
            </nav>
          ))}
        </div>
        <div className={styles.footerPay}>
          <div className={styles.footerPayText}>
            <strong>{t("Güvenli ödeme")}</strong>
            <span>{t("Ödemeler Paddle üzerinden alınır; kart bilgileriniz Qualytiq'e ulaşmaz.")}</span>
          </div>
          <ul className={styles.payments} aria-label={t("Kabul edilen ödeme yöntemleri")}>
            {PAYMENT_METHODS.map((method) => <li key={method.key} title={method.label}><PaymentLogo method={method.key} /><span className="sr-only">{method.label}</span></li>)}
          </ul>
        </div>
        <nav className={styles.footerLegal} aria-label={t("Yasal metinler")}>
          {t.deep(LEGAL_GROUPS).map((group) => (
            <div key={group.label}>
              <h2>{group.label}</h2>
              <ul>{group.links.map((link) => <li key={link.href}><a className={styles.footerLink} href={link.href}>{link.label}</a></li>)}</ul>
            </div>
          ))}
        </nav>
        <div className={styles.footerBottom}>
          <span>© {new Date().getFullYear()} {t("Qualytiq. Tüm hakları saklıdır.")}</span>
          <span>{t("Fiyatlar ABD doları cinsindendir; vergi ve fatura Paddle tarafından düzenlenir.")}</span>
          <button type="button" className={styles.footerConsent} onClick={openConsentPreferences}>{t("Çerez tercihleri")}</button>
        </div>
      </div>
      <div className={styles.footerMark} aria-hidden="true"><LogoMark /></div>
      </div>
    </footer>
  );
}
