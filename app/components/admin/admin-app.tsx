"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { lazyRetry } from "@/lib/lazy-retry";
import {
  Activity, Building2, ClipboardList, ExternalLink, Globe, TestTube, LayoutDashboard, LifeBuoy, Link2, LogOut, Megaphone, Menu,
  Search, Settings, ShieldCheck, TrendingUp, Users, Wallet, X, type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ADMIN_ROLE_LABELS, ORG_STATUS_LABELS, PLAN_LABELS, can, type AdminPermission, type OrgStatus, type PlanKey } from "@/lib/admin/permissions";
import { motion } from "motion/react";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { cn } from "@/lib/utils";
import { ADMIN_UNAUTHORIZED_EVENT, AdminProvider, adminFetch, Field, Skeleton, trapTab, useAdmin, useAdminQuery, type AdminSession } from "./admin-kit";
import { AdminTwoFactor } from "./two-factor-panel";
import { isAdminSection, type AdminSectionKey } from "./admin-sections";
import styles from "./admin.module.css";

const Overview = lazyRetry(() => import("./sections-overview"));
const Customers = lazyRetry(() => import("./sections-customers"));
const Revenue = lazyRetry(() => import("./sections-revenue"));
const Operations = lazyRetry(() => import("./sections-operations"));
const Content = lazyRetry(() => import("./sections-content"));
const System = lazyRetry(() => import("./sections-system"));
const Growth = lazyRetry(() => import("./sections-growth"));
const Engage = lazyRetry(() => import("./sections-engage"));
const StatusSection = lazyRetry(() => import("./sections-status"));
const Demo = lazyRetry(() => import("./sections-demo"));
const AiLab = lazyRetry(() => import("./sections-ai-lab"));
const ReplyAudit = lazyRetry(() => import("./sections-reply-audit"));
const PolicySection = lazyRetry(() => import("./sections-policy"));
const SiteSection = lazyRetry(() => import("./sections-site"));
const WalletSection = lazyRetry(() => import("./sections-wallet"));

export type { AdminSectionKey };

/* Menü 12 öğedir: birbirine yakın bölümler tek öğede toplanır ve sayfanın üstünde sekme olarak açılır.
   Her bölümün adresi (/admin/<bölüm>) korunur; sekme, menü ve yetki aynı listeden okunur. */
type MenuTab = { key: AdminSectionKey; label: string; permission: AdminPermission };
type MenuItem = { id: string; label: string; icon: LucideIcon; tabs: MenuTab[] };
const MENU: { group: string; items: MenuItem[] }[] = [
  { group: "Genel", items: [
    { id: "home", label: "Genel bakış", icon: LayoutDashboard, tabs: [{ key: "overview", label: "Özet", permission: "overview.read" }, { key: "tasks", label: "Görevlerim", permission: "tasks.read" }] },
  ] },
  { group: "Müşteriler", items: [
    { id: "orgs", label: "İşletmeler", icon: Building2, tabs: [{ key: "organizations", label: "İşletmeler", permission: "orgs.read" }, { key: "health", label: "Müşteri sağlığı", permission: "orgs.read" }] },
    { id: "users", label: "Kullanıcılar", icon: Users, tabs: [{ key: "users", label: "Kullanıcılar", permission: "users.read" }] },
    { id: "tickets", label: "Destek talepleri", icon: LifeBuoy, tabs: [{ key: "tickets", label: "Destek talepleri", permission: "tickets.read" }] },
  ] },
  { group: "Gelir", items: [
    { id: "revenue", label: "Gelir ve faturalar", icon: TrendingUp, tabs: [{ key: "revenue", label: "Gelir analitiği", permission: "billing.read" }, { key: "invoices", label: "Faturalar ve tahsilat", permission: "billing.read" }, { key: "coupons", label: "Kuponlar", permission: "billing.read" }, { key: "referrals", label: "Davet ödülleri", permission: "billing.read" }] },
    { id: "wallet", label: "Cüzdan ve vergi", icon: Wallet, tabs: [{ key: "wallets", label: "Cüzdanlar", permission: "billing.read" }, { key: "wallet-coupons", label: "Cüzdan kuponları", permission: "billing.read" }, { key: "tax-rates", label: "Vergi oranları", permission: "billing.read" }] },
  ] },
  { group: "Ürün", items: [
    { id: "ops", label: "Entegrasyon ve AI", icon: Link2, tabs: [{ key: "integrations", label: "Entegrasyon sağlığı", permission: "integrations.read" }, { key: "ai", label: "AI kullanımı ve maliyet", permission: "ai.read" }] },
    { id: "quality", label: "AI kalite", icon: TestTube, tabs: [{ key: "reply-audit", label: "Yanıt denetimi", permission: "ai.read" }, { key: "ai-lab", label: "Test laboratuvarı", permission: "ai.read" }, { key: "policy", label: "Karar politikası", permission: "ai.read" }, { key: "demo", label: "Demo ve test", permission: "orgs.read" }] },
    { id: "comms", label: "İletişim", icon: Megaphone, tabs: [{ key: "announcements", label: "Panel duyuruları", permission: "announcements.read" }, { key: "campaigns", label: "Kampanyalar", permission: "comms.read" }, { key: "templates", label: "E-posta şablonları", permission: "comms.read" }] },
  ] },
  { group: "Site", items: [
    { id: "site", label: "Site yönetimi", icon: Globe, tabs: [{ key: "site", label: "Site özeti", permission: "site.read" }, { key: "site-pages", label: "Sayfalar", permission: "site.read" }, { key: "site-help", label: "Yardım merkezi", permission: "site.read" }, { key: "site-consent", label: "Çerez onayları", permission: "site.read" }, { key: "site-sessions", label: "Oturum kayıtları", permission: "site.read" }, { key: "leads", label: "Site talepleri", permission: "comms.read" }, { key: "site-settings", label: "Site ayarları", permission: "site.read" }] },
  ] },
  { group: "Sistem", items: [
    { id: "security", label: "Güvenlik ve uyum", icon: ShieldCheck, tabs: [{ key: "security", label: "Güvenlik", permission: "security.read" }, { key: "compliance", label: "KVKK ve rızalar", permission: "compliance.read" }, { key: "audit", label: "Denetim kaydı", permission: "audit.read" }] },
    { id: "system", label: "Sistem", icon: Settings, tabs: [{ key: "status", label: "Sistem durumu", permission: "status.read" }, { key: "settings", label: "Ayarlar", permission: "settings.read" }, { key: "flags", label: "Özellik bayrakları", permission: "flags.read" }, { key: "admins", label: "Yöneticiler", permission: "admins.read" }] },
  ] },
];
const sectionHref = (key: AdminSectionKey) => `/admin/${key === "overview" ? "" : key}`;
const ALL_ITEMS = MENU.flatMap((group) => group.items.flatMap((item) => item.tabs));

function LoginScreen({ setupNeeded, expired = false, onLogin }: { setupNeeded: boolean; expired?: boolean; onLogin: (session: AdminSession) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  /* İki adımlı doğrulama açık hesapta şifre doğrulanınca ikinci adım (kod) gösterilir; e-posta ve şifre bellekte kalır, kodla birlikte yeniden gönderilir. */
  const [needsCode, setNeedsCode] = useState(false);
  const [code, setCode] = useState("");
  /* Boş alanla gönderimde düğme sessizce devre dışı kalmaz; tarayıcının zorunlu alan/e-posta doğrulaması ilk hatalı alana odaklanır. */
  useEffect(() => { document.title = "Giriş | Qualytiq Yönetim"; }, []);
  const focusField = (id: string) => window.requestAnimationFrame(() => { const field = document.getElementById(id) as HTMLInputElement | null; field?.focus(); field?.select(); });
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await adminFetch<AdminSession & { twoFactorRequired?: boolean }>("auth/login", { method: "POST", body: { email, password, ...(needsCode ? { code } : {}) } });
      if (result.twoFactorRequired) { setNeedsCode(true); focusField("admin-code"); return; }
      onLogin(result);
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : "Giriş başarısız.");
      /* İstek sürerken gönder düğmesi devre dışı kalır ve odak body'ye düşer; yeniden denemek için ilgili alana dönülür. */
      focusField(needsCode ? "admin-code" : "admin-password");
    } finally {
      setBusy(false);
    }
  };
  const restart = () => { setNeedsCode(false); setCode(""); setPassword(""); setError(""); focusField("admin-password"); };
  return (
    <main className={styles.loginWrap}>
      <form className={styles.loginCard} onSubmit={submit} aria-describedby={error ? "admin-login-error" : undefined}>
        <div className={styles.brand}>
            <span className="brand-logo-crop" role="img" aria-label="Qualytiq">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="brand-logo-light" src="/brand/logo/primary/svg/primary-black.svg" alt="" width={200} height={200} />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="brand-logo-dark" src="/brand/logo/primary/svg/primary-white.svg" alt="" width={200} height={200} />
            </span>
            <span className={styles.brandTag}>Yönetim</span></div>
        <h1>Platform yönetimi</h1>
        <p>Bu alan yalnız Qualytiq ekibi içindir. Tüm işlemler denetim kaydına yazılır.</p>
        {expired && !error ? <p className={styles.loginNote} role="status">Oturumunuz sona erdi (süre doldu, boşta kaldınız veya başka yerden kapatıldı). Devam etmek için yeniden giriş yapın.</p> : null}
        {setupNeeded ? <p className={styles.loginNote}>Henüz yönetici hesabı yok. Sunucuda <code>ADMIN_EMAIL</code> ve <code>ADMIN_PASSWORD</code> gizli değerlerini tanımlayın; ilk Owner hesabı bunlardan oluşturulur.</p> : null}
        {error ? <p id="admin-login-error" className={styles.loginError} role="alert">{error}</p> : null}
        {needsCode ? (
          <>
            <p className={styles.loginNote}><strong>{email}</strong> için iki adımlı doğrulama açık. Doğrulayıcı uygulamadaki 6 haneli kodu ya da bir kurtarma kodunu girin.</p>
            <Field label="Doğrulama kodu" htmlFor="admin-code"><Input id="admin-code" autoComplete="one-time-code" inputMode="text" maxLength={20} aria-invalid={error ? true : undefined} aria-describedby={error ? "admin-login-error" : undefined} value={code} onChange={(event) => setCode(event.target.value)} required className={styles.monoInput} /></Field>
            <Button type="submit" disabled={busy}>{busy ? "Doğrulanıyor…" : "Doğrula ve giriş yap"}</Button>
            <Button type="button" variant="ghost" onClick={restart}>Başka hesapla giriş yap</Button>
          </>
        ) : (
          <>
            <Field label="E-posta" htmlFor="admin-email"><Input id="admin-email" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required /></Field>
            <Field label="Şifre" htmlFor="admin-password"><Input id="admin-password" type="password" autoComplete="current-password" aria-invalid={error ? true : undefined} aria-describedby={error ? "admin-login-error" : undefined} value={password} onChange={(event) => setPassword(event.target.value)} required /></Field>
            <Button type="submit" disabled={busy}>{busy ? "Giriş yapılıyor…" : "Giriş yap"}</Button>
          </>
        )}
        <p className={styles.loginNote}>15 dakikada art arda hatalı denemeler geçici olarak engellenir.</p>
      </form>
    </main>
  );
}

/** Owner 2FA'yı zorunlu kıldıysa: panel açılmadan önce yönetici kendi doğrulamasını kurar (sunucu diğer uçları 403 ile kapatır). */
function TwoFactorGate({ session, onDone, onLogout }: { session: AdminSession; onDone: () => void; onLogout: () => void }) {
  useEffect(() => { document.title = "İki adımlı doğrulama | Qualytiq Yönetim"; }, []);
  return (
    <AdminProvider session={session} navigate={() => undefined}>
      <main className={styles.loginWrap}>
        <div className={styles.gateCard}>
          <h1>İki adımlı doğrulama zorunlu</h1>
          <p className={styles.muted}>Owner tüm yönetici hesapları için iki adımlı doğrulamayı zorunlu kıldı. Panele geçmek için {session.admin.email} hesabında açın; kurulum bitince panel kendiliğinden açılır.</p>
          <AdminTwoFactor onEnabled={onDone} />
          <Button variant="ghost" onClick={onLogout}>Çıkış yap</Button>
        </div>
      </main>
    </AdminProvider>
  );
}

/** Girişte kurtarma kodu kullanıldıysa ve az kaldıysa bir kez uyarır (yenileme Sistem › Ayarlar › Hesabım). */
function RecoveryCodesNotice({ left }: { left?: number }) {
  const { notify } = useAdmin();
  useEffect(() => {
    if (left === undefined) return;
    notify(left === 0 ? "Kurtarma kodunuz kalmadı. Sistem › Ayarlar › Hesabım bölümünden hemen yenileyin." : `Bir kurtarma kodu kullandınız; ${left} kod kaldı.${left <= 3 ? " Sistem › Ayarlar › Hesabım bölümünden yenileyin." : ""}`, left <= 3 ? "danger" : "success");
  }, [left, notify]);
  return null;
}

const NARROW_QUERY = "(max-width: 1050px)";
const subscribeNarrow = (onChange: () => void) => { const media = window.matchMedia(NARROW_QUERY); media.addEventListener("change", onChange); return () => media.removeEventListener("change", onChange); };

function CountBadge({ count }: { count?: number }) {
  if (!count || count < 1) return null;
  return <span className={styles.navBadge}><span aria-hidden="true">{count > 99 ? "99+" : count}</span><span className="sr-only">, {count} dikkat bekleyen</span></span>;
}

/** 1050 px altı: kenar çubuğu kapalıyken ekran dışında durur ve erişilemez (inert) olmalıdır. */
function useNarrow() {
  return useSyncExternalStore(subscribeNarrow, () => window.matchMedia(NARROW_QUERY).matches, () => false);
}

function Shell({ session, section, detailId, onLogout }: { session: AdminSession; section: AdminSectionKey; detailId: string | null; onLogout: () => void }) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const narrow = useNarrow();
  const reducedMotion = useReducedMotion();
  // Seçili kapsülün kayması (menü ve bölüm sekmeleri); reduced-motion'da anında yer değiştirir.
  const pillTransition = reducedMotion ? { duration: 0 } : { type: "spring" as const, bounce: 0.16, duration: 0.42 };
  const drawerMenu = narrow && menuOpen;
  const sidebarRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const navigate = useCallback((path: string) => { setMenuOpen(false); router.push(`/admin/${path}`); }, [router]);
  const closeMenu = useCallback(() => { setMenuOpen(false); window.requestAnimationFrame(() => toggleRef.current?.focus()); }, []);
  // Dar ekranda açık menü: odak menüye taşınır, Tab menüde kalır, Escape kapatır ve odağı düğmeye geri verir.
  useEffect(() => {
    if (!drawerMenu) return;
    // Seçili sayfa bağlantısı öncelikli (virgüllü seçici belge sırasına baktığı için önce "Menüyü kapat" seçiliyordu).
    const frame = window.requestAnimationFrame(() => (sidebarRef.current?.querySelector<HTMLElement>("a[aria-current='page']") ?? sidebarRef.current?.querySelector<HTMLElement>("a, button"))?.focus());
    const onKey = (event: KeyboardEvent) => {
      // Menü çekmecesi de aria-modal taşır; yalnız onun dışındaki bir pencere açıksa klavyeyi o yönetir.
      if (Array.from(document.querySelectorAll("[aria-modal='true']")).some((node) => node !== sidebarRef.current)) return;
      if (event.key === "Escape") { event.preventDefault(); closeMenu(); return; }
      trapTab(event, sidebarRef.current);
    };
    document.addEventListener("keydown", onKey);
    return () => { window.cancelAnimationFrame(frame); document.removeEventListener("keydown", onKey); };
  }, [drawerMenu, closeMenu]);
  const allowed = (permission: AdminPermission) => can(session.admin.role, permission);
  const badges = useAdminQuery<{ kpis: { openTickets: number; integrationErrors: number; pastDueOrgs: number }; tasks: { mine: number }; health: { risk: number }; openIncidents: number }>("overview");
  // Rozetler bölüm değişince tazelenir: talep kapatma, görev tamamlama gibi işlemlerden sonra menü eski sayıyı göstermez.
  const reloadBadges = badges.reload;
  useEffect(() => { reloadBadges(); }, [section, reloadBadges]);
  const tabsRef = useRef<HTMLElement>(null);
  // Dar ekranda sekme çubuğu yatay kayar; seçili sekme görünür alana getirilir (sayfa dikeyde kaymaz).
  useEffect(() => {
    const nav = tabsRef.current;
    const active = nav?.querySelector<HTMLElement>("[aria-current=page]");
    if (nav && active && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = Math.max(0, active.offsetLeft - nav.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2);
  }, [section]);
  const badgeFor: Partial<Record<AdminSectionKey, number>> = { tickets: badges.data?.kpis.openTickets, integrations: badges.data?.kpis.integrationErrors, invoices: badges.data?.kpis.pastDueOrgs, tasks: badges.data?.tasks.mine, health: badges.data?.health.risk, status: badges.data?.openIncidents };
  const current = ALL_ITEMS.find((item) => item.key === section) ?? ALL_ITEMS[0];
  const currentMenu = MENU.flatMap((group) => group.items).find((item) => item.tabs.some((tab) => tab.key === section));
  const menuTabs = currentMenu?.tabs.filter((tab) => allowed(tab.permission)) ?? [];
  /* Sekme başlığı bölümü söyler; tarayıcı geçmişinde ve açık sekmeler arasında bölümler ayırt edilir. */
  const pageTitle = currentMenu && currentMenu.label !== current.label ? `${current.label} · ${currentMenu.label}` : current.label;
  useEffect(() => {
    document.title = `${pageTitle} | Qualytiq Yönetim`;
    return () => { document.title = "Qualytiq Yönetim"; };
  }, [pageTitle]);
  const local = typeof window !== "undefined" && ["localhost", "127.0.0.1"].includes(window.location.hostname);

  const body = (() => {
    if (!allowed(current.permission)) return <p className={styles.loadError}>Bu bölümü görüntüleme yetkiniz yok.</p>;
    switch (section) {
      case "overview": return <Overview />;
      case "organizations": case "users": return <Customers section={section} detailId={detailId} />;
      case "invoices": return <Revenue />;
      case "revenue": case "health": case "coupons": case "referrals": return <Growth section={section} />;
      case "tasks": case "campaigns": case "templates": case "leads": return <Engage section={section} />;
      case "status": case "security": return <StatusSection section={section} />;
      case "ai": case "integrations": case "tickets": return <Operations section={section} detailId={detailId} />;
      case "announcements": case "flags": return <Content section={section} />;
      case "wallets": case "wallet-coupons": case "tax-rates": return <WalletSection section={section} />;
      case "demo": return <Demo />;
      case "ai-lab": return <AiLab />;
      case "reply-audit": return <ReplyAudit />;
      case "policy": return <PolicySection />;
      case "site": case "site-pages": case "site-help": case "site-consent": case "site-sessions": case "site-settings": return <SiteSection section={section} />;
      default: return <System section={section} />;
    }
  })();

  return (
    <AdminProvider session={session} navigate={navigate}>
      <RecoveryCodesNotice left={session.recoveryCodesLeft} />
      {/* Müşteri paneliyle aynı çerçeveli kabuk: menekşe-mürekkep üst bar (beyaz logo, ortam, arama, kimlik);
          kenar çubuğu ve içerik bu çerçevenin içinde yuvarlatılmış tek pencere gibi durur (app/shell-frame.css). */}
      <div className={styles.shell}>
        <header className={styles.topbar} inert={drawerMenu}>
          <div className={styles.topbarLeft}>
            <Button ref={toggleRef} type="button" variant="ghost" size="icon" className={cn(styles.menuToggle, styles.frameButton)} onClick={() => setMenuOpen((open) => !open)} aria-label={menuOpen ? "Menüyü kapat" : "Menüyü aç"} aria-expanded={menuOpen} aria-controls="admin-sidebar">{menuOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}</Button>
            <Link href="/admin" className={styles.frameBrand} aria-label="Qualytiq yönetim ana sayfası">
              <span className={styles.frameLogo} aria-hidden="true">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/brand/logo/primary/svg/primary-white.svg" alt="" width={200} height={200} />
              </span>
              <span className={styles.brandTag}>Yönetim</span>
            </Link>
            <span className={cn(styles.env, local ? styles.envLocal : styles.envLive)} title={local ? "Yerel ortam" : "Canlı ortam"}><span className={styles.envFull}>{local ? "Yerel ortam" : "Canlı ortam"}</span><span className={styles.envShort} aria-hidden="true">{local ? "Yerel" : "Canlı"}</span></span>
            <GlobalSearch />
          </div>
          <div className={styles.identity}>
            <span><strong>{session.admin.name}</strong><small>{session.admin.email} · {ADMIN_ROLE_LABELS[session.admin.role]}</small></span>
            <Button type="button" variant="ghost" className={styles.frameButton} onClick={onLogout} aria-label="Çıkış"><LogOut size={16} aria-hidden="true" /><span className={styles.logoutText}>Çıkış</span></Button>
          </div>
        </header>
        <div className={styles.window}>
        {drawerMenu ? <button type="button" className={styles.sidebarScrim} aria-label="Menüyü kapat" tabIndex={-1} onClick={closeMenu} /> : null}
        <aside ref={sidebarRef} id="admin-sidebar" className={cn(styles.sidebar, menuOpen && styles.sidebarOpen)} aria-label="Yönetim menüsü" inert={narrow && !menuOpen} {...(drawerMenu ? { role: "dialog", "aria-modal": true } : {})}>
          {drawerMenu ? <div className={styles.drawerHead}><span className={styles.brandTag}>Yönetim</span><Button type="button" variant="ghost" size="icon" className={styles.sidebarClose} onClick={closeMenu} aria-label="Menüyü kapat"><X size={18} /></Button></div> : null}
          <nav>
            {MENU.map((group) => {
              const items = group.items.map((item) => ({ ...item, tabs: item.tabs.filter((tab) => allowed(tab.permission)) })).filter((item) => item.tabs.length);
              if (!items.length) return null;
              return (
                <div key={group.group} className={styles.navGroup}>
                  <p>{group.group}</p>
                  {items.map((item) => {
                    const Icon = item.icon;
                    const active = item.tabs.some((tab) => tab.key === section);
                    const badge = item.tabs.reduce((sum, tab) => sum + (badgeFor[tab.key] ?? 0), 0);
                    return (
                      <Link key={item.id} href={sectionHref(item.tabs[0].key)} className={cn(styles.navLink, active && styles.navActive)} aria-current={active ? "page" : undefined} onClick={() => setMenuOpen(false)}>
                        {active ? <motion.span layoutId="admin-nav-pill" className={styles.navPill} transition={pillTransition} aria-hidden="true" /> : null}
                        <Icon size={18} aria-hidden="true" /><span>{item.label}</span>
                        <CountBadge count={badge} />
                      </Link>
                    );
                  })}
                </div>
              );
            })}
          </nav>
          <div className={styles.sidebarFoot}>
            <a href="/" target="_blank" rel="noopener noreferrer" className={styles.navLink}><ExternalLink size={18} aria-hidden="true" />Siteyi aç</a>
            <Link href="/dashboard" className={styles.navLink}><Activity size={18} aria-hidden="true" />Müşteri paneline git</Link>
            <Link href="/admin/settings#account" className={styles.navLink}><ClipboardList size={18} aria-hidden="true" />Hesabım ve şifre</Link>
          </div>
        </aside>
        <div className={styles.main} inert={drawerMenu}>
          <main id="admin-content" className={styles.content} tabIndex={-1}>
            {menuTabs.length > 1 ? (
              <nav ref={tabsRef} className={styles.sectionTabs} aria-label={`${currentMenu?.label ?? ""} bölümleri`}>
                {menuTabs.map((tab) => <Link key={tab.key} href={sectionHref(tab.key)} className={cn(styles.sectionTab, tab.key === section && styles.sectionTabActive)} aria-current={tab.key === section ? "page" : undefined}>{tab.key === section ? <motion.span layoutId="admin-section-pill" className={styles.tabPill} transition={pillTransition} aria-hidden="true" /> : null}<span className={styles.sectionTabLabel}>{tab.label}<CountBadge count={badgeFor[tab.key]} /></span></Link>)}
              </nav>
            ) : null}
            <Suspense fallback={<Skeleton label="Bölüm yükleniyor…" />}><div key={section} className={styles.sectionEnter}>{body}</div></Suspense>
          </main>
        </div>
        </div>
      </div>
    </AdminProvider>
  );
}

type SearchResult = { orgs: { id: string; name: string; plan: string; status: string; city: string }[]; users: { id: string; name: string; email: string; org_name: string }[]; invoices: { id: string; number: string; org_id: string; org_name: string }[]; tickets: { id: string; number: number; subject: string }[] };

/**
 * Üst çubukta global arama (WAI-ARIA combobox + listbox): "/" ile odaklanır; ok tuşları sonuçlar arasında gezer
 * (aria-activedescendant, odak kutuda kalır), Enter seçili sonuca gider, Escape listeyi kapatır ve metni temizler.
 */
function GlobalSearch() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<SearchResult | null>(null);
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      /* Açık pencere/çekmece varken odak arkadaki aramaya kaçmasın; değiştirici tuşlu basışlar kısayol değildir. */
      if (event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey && !["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "") && !target?.isContentEditable && !document.querySelector("[aria-modal='true']")) { event.preventDefault(); input.current?.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    /* Yazmaya devam edilirken geç gelen eski sorgu yanıtı yenisinin sonucunu ezmesin. */
    let stale = false;
    const timer = window.setTimeout(() => {
      adminFetch<SearchResult>(`search?q=${encodeURIComponent(q)}`)
        .then((data) => { if (stale) return; setResult(data); setFailed(false); setActive(-1); })
        .catch(() => { if (stale) return; setResult(null); setFailed(true); setActive(-1); });
    }, 220);
    return () => { stale = true; window.clearTimeout(timer); };
  }, [query]);
  const groups = result ? [
    { label: "İşletmeler", items: result.orgs.map((org) => ({ key: `o-${org.id}`, href: `/admin/organizations/${org.id}`, title: org.name, meta: `${org.city} · ${PLAN_LABELS[org.plan as PlanKey] ?? org.plan} · ${ORG_STATUS_LABELS[org.status as OrgStatus] ?? org.status}` as string | null })) },
    { label: "Kullanıcılar", items: result.users.map((user) => ({ key: `u-${user.id}`, href: `/admin/users?user=${user.id}`, title: user.name, meta: `${user.email} · ${user.org_name}` as string | null })) },
    { label: "Faturalar", items: result.invoices.map((invoice) => ({ key: `i-${invoice.id}`, href: `/admin/invoices?org=${invoice.org_id}`, title: invoice.number, meta: invoice.org_name as string | null })) },
    { label: "Destek talepleri", items: result.tickets.map((ticket) => ({ key: `t-${ticket.id}`, href: `/admin/tickets/${ticket.id}`, title: `#${ticket.number} ${ticket.subject}`, meta: null as string | null })) },
  ].filter((group) => group.items.length) : [];
  const items = groups.flatMap((group) => group.items);
  const visible = open && query.trim().length >= 2 && (result || failed);
  const close = () => { setOpen(false); setQuery(""); setResult(null); setFailed(false); setActive(-1); };
  const go = (href: string) => { close(); router.push(href); };
  const optionId = (position: number) => `${listId}-opt-${position}`;
  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") { event.preventDefault(); close(); return; }
    if (!visible || !items.length) return;
    if (event.key === "ArrowDown") { event.preventDefault(); setActive((current) => (current + 1) % items.length); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setActive((current) => (current <= 0 ? items.length - 1 : current - 1)); }
    else if (event.key === "Enter" && active >= 0) { event.preventDefault(); go(items[active].href); }
  };
  useEffect(() => { if (active >= 0) document.getElementById(`${listId}-opt-${active}`)?.scrollIntoView({ block: "nearest" }); }, [active, listId]);
  let index = -1;
  return (
    <div className={styles.searchBox} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setOpen(false); }}>
      <label className={styles.globalSearch}>
        <Search size={16} aria-hidden="true" />
        <span className="sr-only">Panelde ara</span>
        <input ref={input} value={query} onChange={(event) => { setQuery(event.target.value); setOpen(true); setActive(-1); }} onFocus={() => setOpen(true)} onKeyDown={onKeyDown} placeholder="İşletme, kullanıcı, fatura, talep ara…"
          role="combobox" aria-autocomplete="list" aria-expanded={Boolean(visible && items.length)} aria-controls={listId} aria-activedescendant={visible && active >= 0 ? optionId(active) : undefined} />
        <kbd>/</kbd>
      </label>
      {visible ? (
        <div className={styles.searchResults}>
          {!result ? <p className={styles.searchError} role="alert">Arama başarısız. Bağlantıyı kontrol edip yeniden yazın.</p> : null}
          {result && !items.length ? <p role="status">Sonuç yok</p> : null}
          {items.length ? (
            <div id={listId} role="listbox" aria-label="Arama sonuçları">
              {groups.map((group) => (
                <div key={group.label} role="group" aria-label={group.label}>
                  <p aria-hidden="true">{group.label}</p>
                  {group.items.map((item) => {
                    index += 1;
                    const own = index;
                    return (
                      <Link key={item.key} id={optionId(own)} href={item.href} role="option" aria-selected={own === active} tabIndex={-1} onClick={close} onMouseEnter={() => setActive(own)}>
                        {item.title}{item.meta ? <small>{item.meta}</small> : null}
                      </Link>
                    );
                  })}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function AdminApp() {
  const pathname = usePathname() ?? "/admin";
  const segments = pathname.replace(/^\/admin\/?/, "").split("/").filter(Boolean);
  // Bilinmeyen bölüm sunucuda 404 olur (app/admin/[...section]/page.tsx); yalnız /admin kökü Genel bakış'tır.
  const section: AdminSectionKey = isAdminSection(segments[0]) ? segments[0] : "overview";
  const detailId = segments[1] ? decodeURIComponent(segments[1]) : null;
  const [state, setState] = useState<{ status: "loading" } | { status: "anonymous"; setupNeeded: boolean; expired?: boolean } | { status: "ready"; session: AdminSession }>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/auth/session", { credentials: "same-origin", headers: { "x-qualytiq-admin": "1" } })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (cancelled) return;
        if (response.ok) setState({ status: "ready", session: data as AdminSession });
        else setState({ status: "anonymous", setupNeeded: Boolean((data as { setupNeeded?: boolean }).setupNeeded), expired: Boolean((data as { expired?: boolean }).expired) });
      })
      .catch(() => { if (!cancelled) setState({ status: "anonymous", setupNeeded: false }); });
    // Açık oturum sunucuda düştüyse (süre, boşta kalma, uzaktan kapatma) giriş ekranı nedenini söyler.
    const onUnauthorized = () => setState((current) => ({ status: "anonymous", setupNeeded: false, expired: current.status === "ready" }));
    window.addEventListener(ADMIN_UNAUTHORIZED_EVENT, onUnauthorized);
    return () => { cancelled = true; window.removeEventListener(ADMIN_UNAUTHORIZED_EVENT, onUnauthorized); };
  }, []);

  const logout = async () => {
    try { await adminFetch("auth/logout", { method: "POST" }); } catch { /* oturum zaten kapalı olabilir */ }
    setState({ status: "anonymous", setupNeeded: false });
  };

  if (state.status === "loading") return <div className={styles.loginWrap}><Skeleton style={{ width: "min(100%, 420px)" }} label="Oturum kontrol ediliyor…" /></div>;
  if (state.status === "anonymous") return <LoginScreen setupNeeded={state.setupNeeded} expired={state.expired} onLogin={(session) => setState({ status: "ready", session })} />;
  if (state.session.twoFactorSetupRequired) return <TwoFactorGate session={state.session} onDone={() => setState({ status: "ready", session: { ...state.session, twoFactorSetupRequired: false } })} onLogout={logout} />;
  return <Shell session={state.session} section={section} detailId={detailId} onLogout={logout} />;
}
