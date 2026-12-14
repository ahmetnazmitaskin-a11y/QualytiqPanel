"use client";

import { SelfAvatar } from "@/components/ui/user-avatar";
import { RouteRedirect } from "./route-redirect";
import { formatMinutes } from "@/lib/org-format";
import {
  HeadsetIcon as AnimatedHeadsetIcon,
  ArrowLeftIcon as AnimatedArrowLeftIcon,
  ArrowRightIcon as AnimatedArrowRightIcon,
  BellIcon as AnimatedBellIcon,
  CheckIcon as AnimatedCheckIcon,
  ChevronDownIcon as AnimatedChevronDownIcon,
  ChevronRightIcon as AnimatedChevronRightIcon,
  CreditCardIcon as AnimatedCreditCardIcon,
  LogOutIcon as AnimatedLogOutIcon,
  MenuIcon as AnimatedMenuIcon,
  MoonIcon as AnimatedMoonIcon,
  SettingsIcon as AnimatedSettingsIcon,
  ShieldCheckIcon as AnimatedShieldCheckIcon,
  StoreIcon as AnimatedStoreIcon,
  SunIcon as AnimatedSunIcon,
  UserRoundIcon as AnimatedUserRoundIcon,
  XIcon as AnimatedXIcon,
} from "@animateicons/react/lucide";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { useAccountProfile } from "@/lib/use-account-profile";
import { Drawer } from "vaul";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { UnifiedSelect } from "@/components/ui/controls";
import { PageSkeleton } from "@/components/page-skeleton";
import { NotificationCenter } from "./notification-center";
import { initialUnreadNotificationIds, type NotificationItem } from "@/lib/demo/notifications-demo";
import { AssistantChat } from "./assistant/assistant-chat";
import { Qubi } from "@/components/ui/qubi";
import type { AiSection } from "./ai-center/ai-shared";
import { InteractiveAnimatedIcon } from "@/components/ui/interactive-animated-icon";
import { LanguageFlag, type LanguageCode } from "@/components/ui/language-flag";
import { SUPPORTED_LANGUAGES, getLanguage } from "@/lib/languages";
import { readAccountState, writeAccountState } from "@/lib/account-store";
import { PageHeader } from "@/components/ui/page-header";
import { QUALYTIQ_THEME_CHANGE_EVENT, applyQualytiqTheme, getStoredQualytiqTheme } from "@/lib/theme";
import { PLAN_FEATURES, planName, usePeriodGuard, usePlanAccess, viewFeature } from "@/lib/plan-access";
import { downloadCsv } from "@/lib/csv";
import { pullProfile, syncSubscription, signOut, useAuthStatus } from "@/lib/customer/client";
import { PlatformNotices } from "./platform-notices";
import { PlanLockedPage } from "./plan-lock";
import { HomeOverview } from "./home-overview";
import { HeaderInvite, HeaderPromo } from "./header-promo";
import { workspaceMenuGroups, workspaceMenus, type WorkspaceMenu, type WorkspaceMenuKey } from "@/lib/workspace-navigation";
import {
  Activity,
  ChartBar,
  CreditCard,
  FileText,
  Info,
  LayoutDashboard,
  Link as LinkIcon,
  MessageSquareText,
  Settings,
  Sparkles,
  Store,
  Users,
  type LucideIcon,
  ChartSpline,
  Download,
  Languages,
  Lock,
  Plug,
  TrendingUp,
} from "lucide-react";
import { CellTitle, DataErrorBanner, DataErrorState, DataTable, EmptyState, Meter, Page, Panel, ToastCard, kitStyles, type ToastTone } from "./workspace-kit";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { AnalyticsBand, analyticsStyles as an } from "./analytics-band";
import { createContext, Suspense, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { lazyRetry } from "@/lib/lazy-retry";
import type { CSSProperties, ReactNode } from "react";
import { demoReviews, periodDatasets, reviewQueueSummary, type PeriodDataset } from "@/lib/demo/workspace-demo";
import { refreshLiveData, urgentNotificationIds, useLiveData } from "@/lib/live-data";
import { PERIOD_LABELS, periodRangeLabel, readStoredPeriod, storePeriod } from "@/lib/periods";
import { periodWindow } from "@/lib/reviews/analytics";
import { branchStats, platformStats, topicsBySentiment } from "@/lib/demo/operations-demo";
import { BrandLogo, brandForName } from "@/components/ui/brand-logo";
import { useCurrentWorkspaceId, useWorkspaces, writeCurrentWorkspaceId } from "@/lib/workspace-store";


export type PageKey = WorkspaceMenuKey | "chat";
type PeriodKey = "1" | "7" | "30" | "365";
type SentimentKey = "positive" | "neutral" | "negative";
export type SettingsTab = "profile" | "billing" | "business" | "legal" | "tone" | "responses" | "ai" | "knowledge" | "instructions" | "localization" | "notifications" | "reports" | "security" | "api" | "data";
type AccountSectionKey = "profile" | "workspaces" | "support" | "security" | "activity" | "notifications" | "language" | "appearance" | "privacy";
type ToastState = { id: number; title: string; message?: string; tone?: ToastTone };
export type WorkspaceToastInput = Omit<ToastState, "id">;

const TOAST_DURATION_MS = 5000;
let toastSequence = 0;

const NOTIFICATION_READ_KEY = "qualytiq:notifications-read:v1";
/** Bu cihazda okundu işaretlenen bildirim kimlikleri; depolama kapalıysa sessizce boş döner. */
function readStoredNotificationIds(): number[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(NOTIFICATION_READ_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((id): id is number => typeof id === "number") : [];
  } catch {
    return [];
  }
}
function writeStoredNotificationIds(ids: readonly number[]) {
  try {
    window.localStorage.setItem(NOTIFICATION_READ_KEY, JSON.stringify(ids.slice(-400)));
  } catch { /* depolama kapalı: okundu durumu yalnız bu oturumda kalır */ }
}
type NavigationItem = Omit<WorkspaceMenu, "icon"> & { icon: LucideIcon; tone: string };

const OverviewEChartView = lazyRetry(() => import("./overview-echart"));
const ReportsCenterView = lazyRetry(() => import("./operations/reports-center"));
const AnalyticsViewsView = lazyRetry(() => import("./operations/analytics-views"));
const OrganizationCenterView = lazyRetry(() => import("./operations/organization-center"));
const ManagementCenterView = lazyRetry(() => import("./operations/management-center"));
const AiCenterView = lazyRetry(() => import("./ai-center/ai-center"));
const aiCenterSections: readonly string[] = ["replies", "insights", "risks"];
const ReviewsCenterView = lazyRetry(() => import("./reviews-center"));
const WorkspaceCommandPalette = lazyRetry(() => import("./workspace-command-palette"));

/* Kenar çubuğu ikonları animasyonsuz, nötr (gri; seçili/üzerinde mürekkep) lucide çizimleridir. */
const navigationIconMap: Record<WorkspaceMenu["icon"], LucideIcon> = {
  overview: LayoutDashboard,
  reviews: MessageSquareText,
  ai: Sparkles,
  analytics: ChartBar,
  reports: FileText,
  branches: Store,
  team: Users,
  integration: LinkIcon,
  billing: CreditCard,
  settings: Settings,
  audit: Activity,
};

/** Kenar çubuğu ikon karosunun tonu = sayfanın özet bandı tonu (DESIGN.md › Palette tonları). */
const navigationTone: Record<WorkspaceMenu["icon"], string> = {
  overview: "violet", reviews: "ocean", ai: "violet", analytics: "ocean", reports: "slate", branches: "teal",
  team: "slate", integration: "ocean", billing: "ocean", settings: "slate", audit: "slate",
};

const navigationItems: NavigationItem[] = workspaceMenus.map((menu) => ({ ...menu, icon: navigationIconMap[menu.icon], tone: navigationTone[menu.icon] }));
const navigationGroups: { label: string; items: NavigationItem[] }[] = workspaceMenuGroups.map((group) => ({
  label: group.label,
  items: group.keys.map((key) => navigationItems.find((item) => item.key === key)).filter((item): item is NavigationItem => Boolean(item)),
}));

const pageDescriptions: Record<PageKey, string> = {
  overview: "Qualytiq AI ve itibar önceliklerinizi tek akışta yönetin.",
  chat: "İtibar verilerinizi konuşarak inceleyin ve sonraki adımı belirleyin.",
  reviews: "Tüm müşteri yorumlarını tek yerden yönetin.",
  ai: "Taslakları kontrol edin, marka tonunu koruyun ve güvenle yayınlayın.",
  analytics: "Puan, duygu ve yanıt performansındaki değişimi izleyin.",
  reports: "Yönetim ve şube ekipleri için anlaşılır itibar özetleri hazırlayın.",
  branches: "Lokasyonların puan, risk ve yanıt temposunu karşılaştırın.",
  integration: "Bağlı, kullanılabilir ve planlanan servisleri tek katalogda görün.",
  team: "İtibar işini doğru kişilerle ve doğru kapsamda paylaşın.",
  settings: "Marka tonu, bildirim ve yanıt tercihlerini yapılandırın.",
  billing: "Planı, kullanımı, ödemeleri ve abonelik yaşam döngüsünü yönetin.",
  audit: "Kritik kullanıcı, AI, yayın, entegrasyon ve güvenlik işlemlerini denetleyin.",
};

// Sayfa başlığı kenar çubuğundaki menü adıyla aynıdır (lib/workspace-navigation.ts).
const pageTitle = (page: PageKey) => page === "chat" ? "Qualytiq AI" : workspaceMenus.find((menu) => menu.key === page)?.label ?? "Ana sayfa";


/* Şube ve konu listeleri her çizimde canlı veriden okunur (lib/live-data.ts). */
const branchesByRisk = () => branchStats.map((branch) => ({ name: branch.name, score: branch.score, reviews: branch.volume, response: branch.satisfaction, trend: branch.delta, risk: branch.risk, issue: branch.issue })).sort((left, right) => right.risk - left.risk);

const sentimentReasons = (key: SentimentKey) => topicsBySentiment[key].map((topic) => ({ label: topic.label, value: topic.share, change: topic.change }));


const sentimentHeadings: Record<SentimentKey, string> = {
  positive: "Olumlu yorumlarda öne çıkanlar",
  neutral: "Kararsız yorumlarda öne çıkanlar",
  negative: "Olumsuz yorumlarda öne çıkanlar",
};



/** Dönem özetleri yorum verisinden hesaplanır; yeni hesapta henüz veri yoktur. */
/* Dönem özetleri ve kuyruk sayıları lib/live-data.ts ile sunucudaki yorumlardan hesaplanır; her çizimde güncel değer okunur. */
const hasReviewData = () => demoReviews.length > 0;
function Brand({ dashboard = false, compact = false }: { dashboard?: boolean; compact?: boolean }) {
  return (
    <div className={`brand brand-official ${compact ? "is-compact" : ""}`} aria-label={dashboard ? "Qualytiq Dashboard" : "Qualytiq"}>
      <span className="brand-logo-crop" aria-hidden="true">
        <Image className="brand-logo-light" src="/brand/logo/primary/svg/primary-black.svg" alt="" width={200} height={200} unoptimized />
        <Image className="brand-logo-dark" src="/brand/logo/primary/svg/primary-white.svg" alt="" width={200} height={200} unoptimized />
      </span>
      <Image className="brand-symbol" src="/brand/logo/icon/svg/icon-black.svg" alt="" aria-hidden="true" width={34} height={34} unoptimized />
    </div>
  );
}

/** Haftalık yanıt oranı. İşletmenin tanımladığı bir hedef olmadığından iç hedef çizgisi ve hüküm gösterilmez. */
function ResponseSpark({ values }: { values: number[] }) {
  const width = 120;
  const height = 48;
  const min = Math.max(0, Math.min(...values) - 4);
  const max = 100;
  const y = (value: number) => height - ((value - min) / Math.max(1, max - min)) * height;
  const step = width / Math.max(1, values.length - 1);
  const points = values.map((value, index) => `${(index * step).toFixed(1)},${y(value).toFixed(1)}`).join(" ");
  return (
    <svg className={`${an.spark} ql-draw`} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label={`Haftalık yanıt oranı: ${values.map((value) => `%${value}`).join(", ")}`}>
      <polygon className={an.sparkArea} points={`0,${height} ${points} ${width},${height}`} />
      <polyline className={an.sparkLine} points={points} />
    </svg>
  );
}



const noopSubscribe = () => () => {};

/**
 * Kilitli menü işareti: kilidin yanında, üzerine gelince veya klavye odağında hangi paketle açıldığı belirir
 * (kenar çubuğu taşmayı kestiği için dışarı açılan ipucu yerine satır içinde). Ekran okuyucu her zaman okur.
 */
function NavLock({ plan, size }: { plan: string; size: number }) {
  return (
    <span className="ql-nav-lock-wrap">
      {plan ? <span className="ql-nav-lock-plan" aria-hidden="true">{plan}</span> : null}
      <Lock size={size} className="ql-nav-lock" aria-hidden="true" />
      <span className="sr-only">{plan ? `, kilitli · ${plan} paketinde açılır` : ", kilitli"}</span>
    </span>
  );
}

function SidebarItem({ item, active, activeView, expanded, onActivate, onSelectPath, onPrefetchPath }: {
  item: NavigationItem;
  active: PageKey;
  activeView?: string;
  expanded: boolean;
  onActivate: (page: WorkspaceMenuKey, hasChildren: boolean) => void;
  onSelectPath: (path: string) => void;
  onPrefetchPath: (path: string) => void;
}) {
  const reducedMotion = useReducedMotion();
  useLiveData();
  const { canView: canViewPlan } = usePlanAccess();
  // Sunucu ve ilk istemci çizimi varsayılan paketi bilir; kilitler gerçek paket okunduktan sonra görünür (Pro hesapta kilit yanıp sönmez).
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const canView = (menuKey: string, viewId: string) => !hydrated || canViewPlan(menuKey, viewId);
  // Menü, açık bir alt görünümü varsa kilitli sayılmaz (ör. Starter: Denetim › Yanıt işlemleri).
  const menuLocked = !item.views.some((view) => canView(item.key, view.id));
  const lockPlan = (viewId: string) => { const feature = viewFeature(item.key, viewId); return feature ? planName(PLAN_FEATURES[feature].minPlan) : ""; };
  // Şube karşılaştırma en az iki şube varken menüde görünür.
  const childViews = item.showViewsInSidebar === false ? [] : item.views.filter((view) => view.path !== item.path && !view.hideInSidebar && !(item.key === "branches" && view.id === "compare" && branchStats.length < 2));
  const childrenId = `ql-nav-children-${item.key}`;
  const itemCount = item.key === "reviews" ? reviewQueueSummary.awaiting : item.count;

  return (
    <div className="ql-sidebar-item">
      <Button
        asChild
        variant="ghost"
        className={`ql-nav-button ${active === item.key ? "is-active" : ""} ${active === item.key && childViews.some((view) => view.id === activeView) ? "has-active-child" : ""}`}
        onClick={(event) => { if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey && event.button === 0) { event.preventDefault(); onActivate(item.key, childViews.length > 0); } }}
        onPointerEnter={() => onPrefetchPath(item.path)}
        onFocus={() => onPrefetchPath(item.path)}
        aria-current={active === item.key && !activeView ? "page" : undefined}
        aria-expanded={childViews.length ? expanded : undefined}
        aria-controls={childViews.length ? childrenId : undefined}
      >
        <Link href={item.path} data-tone={item.tone} title={item.label}>
        {active === item.key && !childViews.some((view) => view.id === activeView) ? <span className="ql-nav-active-bg" aria-hidden="true" /> : null}
        <span className="ql-nav-tile" aria-hidden="true"><item.icon size={17} strokeWidth={1.8} /></span>
        <span className="ql-nav-label">{item.label}</span>
        {itemCount ? <b><span aria-hidden="true">{itemCount}</span><span className="sr-only">, {itemCount} {item.key === "reviews" ? "yanıt bekliyor" : "öğe"}</span></b> : null}{menuLocked ? <NavLock plan={lockPlan(item.views[0]?.id ?? "")} size={13} /> : null}</Link>
      </Button>
      <AnimatePresence initial={false}>
        {expanded && childViews.length > 0 ? (
          <motion.div
            id={childrenId}
            className="ql-nav-children-motion"
            initial={reducedMotion ? { opacity: 0 } : { height: 0, opacity: 0, transform: "translateY(-4px)" }}
            animate={reducedMotion ? { opacity: 1 } : { height: "auto", opacity: 1, transform: "translateY(0)" }}
            exit={reducedMotion ? { opacity: 0 } : { height: 0, opacity: 0, transform: "translateY(-4px)" }}
            transition={{ duration: reducedMotion ? 0.12 : 0.26, ease: [0.23, 1, 0.32, 1] }}
          >
            <div className="ql-nav-children">
              {childViews.map((view) => (
                <Button
                  asChild
                  variant="ghost"
                  className={active === item.key && activeView === view.id ? "is-active" : ""}
                  aria-current={active === item.key && activeView === view.id ? "page" : undefined}
                  onClick={(event) => { if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey && event.button === 0) { event.preventDefault(); onSelectPath(view.path); } }}
                  onPointerEnter={() => onPrefetchPath(view.path)}
                  onFocus={() => onPrefetchPath(view.path)}
                  key={view.id}
                >
                  <Link href={view.path} data-tone={item.tone}>{active === item.key && activeView === view.id ? <span className="ql-nav-active-bg" aria-hidden="true" /> : null}<span className="ql-nav-label">{view.label}</span>
                  {!canView(item.key, view.id) ? <NavLock plan={lockPlan(view.id)} size={12} /> : null}</Link>
                </Button>
              ))}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function SidebarContent({ active, activeView, expandedItem, onActivate, onSelectPath, onPrefetchPath, onClose, onHelp, onQubi, qubiOpen, mobile = false }: {
  active: PageKey;
  activeView?: string;
  expandedItem: WorkspaceMenuKey | null;
  onActivate: (page: WorkspaceMenuKey, hasChildren: boolean) => void;
  onSelectPath: (path: string) => void;
  onPrefetchPath: (path: string) => void;
  onClose: () => void;
  onHelp: () => void;
  onQubi: () => void;
  qubiOpen: boolean;
  mobile?: boolean;
}) {
  return (
    <>
      {mobile ? (
        <div className="sidebar-brand">
          <Brand dashboard compact />
          <Button type="button" variant="ghost" size="icon" className="sidebar-mobile-close" onClick={onClose} aria-label="Menüyü kapat"><InteractiveAnimatedIcon icon={AnimatedXIcon} size={20} /></Button>
        </div>
      ) : null}
      {/* Qubi (2026-12-11): menülerin üstünde; basınca sohbet sağdan açılır, sayfa sola kayar. */}
      <div className="sidebar-qubi">
        <Button type="button" variant="ghost" className="ql-qubi-button" onClick={onQubi} aria-expanded={qubiOpen} aria-controls="qubi-panel" title="Qubi">
          
          <span className="ql-qubi-mark" aria-hidden="true"><Qubi size={30} /></span>
          <span className="ql-nav-label">Qubi&apos;ye sor</span>
        </Button>
      </div>
      <nav className="sidebar-navigation" aria-label="Çalışma alanı sayfaları">
        {navigationGroups.map((group, groupIndex) => (
          <section
            className={`sidebar-category ${groupIndex === 0 ? "is-primary" : ""}`}
            aria-label={groupIndex === 0 ? "Ana gezinme" : undefined}
            aria-labelledby={groupIndex === 0 ? undefined : `sidebar-category-${groupIndex}`}
            key={group.label}
          >
            {groupIndex === 0 ? null : <p id={`sidebar-category-${groupIndex}`}>{group.label}</p>}
            <div>
              {group.items.map((item) => (
                <SidebarItem
                  key={item.key}
                  item={item}
                  active={active}
                  activeView={activeView}
                  expanded={expandedItem === item.key}
                  onActivate={onActivate}
                  onSelectPath={onSelectPath}
                  onPrefetchPath={onPrefetchPath}
                />
              ))}
            </div>
          </section>
        ))}
      </nav>
      <div className="sidebar-bottom">
        <Button type="button" variant="ghost" className="ql-nav-button ql-nav-help" onClick={onHelp}><span className="ql-nav-tile" aria-hidden="true"><Info size={17} strokeWidth={1.8} /></span><span className="ql-nav-label">Yardım merkezi<small>Rehberler ve canlı destek</small></span></Button>
      </div>
    </>
  );
}

function Sidebar({ active, activeView, open, onSelect, onSelectPath, onClose, onHelp, onQubi, qubiOpen }: {
  active: PageKey;
  activeView?: string;
  open: boolean;
  onSelect: (page: PageKey) => void;
  onSelectPath: (path: string) => void;
  onClose: () => void;
  onHelp: () => void;
  onQubi: () => void;
  qubiOpen: boolean;
}) {
  const router = useRouter();
  const [isMobile, setIsMobile] = useState(false);
  const [expandedItem, setExpandedItem] = useState<WorkspaceMenuKey | null>(() => active === "overview" || active === "chat" ? null : active as WorkspaceMenuKey);
  const [trackedActive, setTrackedActive] = useState(active);

  if (trackedActive !== active) {
    setTrackedActive(active);
    setExpandedItem(active === "overview" || active === "chat" ? null : active as WorkspaceMenuKey);
  }

  useEffect(() => {
    const media = window.matchMedia("(max-width: 1050px)");
    const sync = () => setIsMobile(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  const activateItem = (page: WorkspaceMenuKey, hasChildren: boolean) => {
    setExpandedItem(hasChildren ? page : null);
    onSelect(page);
    if (isMobile || !hasChildren) onClose();
  };
  const selectPath = (path: string) => {
    onSelectPath(path);
    onClose();
  };
  const prefetchPath = useCallback((path: string) => { router.prefetch(path); }, [router]);
  const contentProps = { active, activeView, expandedItem, onActivate: activateItem, onSelectPath: selectPath, onPrefetchPath: prefetchPath, onClose, onHelp, onQubi: () => { onQubi(); onClose(); }, qubiOpen };

  if (isMobile) {
    return <Drawer.Root open={open} onOpenChange={(nextOpen) => { if (!nextOpen) onClose(); }} direction="left"><Drawer.Portal><Drawer.Overlay className="ql-sidebar-overlay" /><Drawer.Content className="ql-sidebar-drawer" aria-describedby={undefined}><Drawer.Title className="sr-only">Ana menü</Drawer.Title><SidebarContent {...contentProps} mobile /></Drawer.Content></Drawer.Portal></Drawer.Root>;
  }

  return <aside className="sidebar" aria-label="Ana menü"><SidebarContent {...contentProps} /></aside>;
}



function AppHeader({ onMenu, onNavigate, onNavigateUrl, onSearch, notificationCount, notificationOpen, onNotification, onProfileSection, onAccountSection, onLogout, darkMode, onDarkModeChange }: {
  onMenu: () => void;
  onNavigate: (page: PageKey) => void;
  onNavigateUrl: (url: string) => void;
  onSearch: (query: string) => void;
  notificationCount: number;
  notificationOpen: boolean;
  onNotification: () => void;
  onProfileSection: (section: SettingsTab) => void;
  onAccountSection: (section: AccountSectionKey) => void;
  onLogout: () => void;
  darkMode: boolean;
  onDarkModeChange: (darkMode: boolean) => void;
}) {
  const profile = useAccountProfile();
  const [commandOpen, setCommandOpen] = useState(false);
  // Arama paleti boşta önceden yüklenip kapalı olarak bağlanır: ilk tıklamada gecikme olmaz,
  // açılış ve kapanış geçişi (bileşen kaldırılmadığı için) yumuşak oynar.
  const [paletteReady, setPaletteReady] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const load = () => { void import("./workspace-command-palette").then(() => { if (!cancelled) setPaletteReady(true); }); };
    const idle = typeof window.requestIdleCallback === "function" ? window.requestIdleCallback(load, { timeout: 2500 }) : window.setTimeout(load, 1200);
    return () => { cancelled = true; if (typeof window.cancelIdleCallback === "function") window.cancelIdleCallback(idle as number); else window.clearTimeout(idle as number); };
  }, []);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profilePane, setProfilePane] = useState<"main" | "language" | "workspace">("main");
  const currentWorkspaceId = useCurrentWorkspaceId();
  const workspaces = useWorkspaces();
  const currentWorkspace = workspaces.find((workspace) => workspace.id === currentWorkspaceId) ?? workspaces[0];
  const [language, setLanguageState] = useState<LanguageCode>("tr");
  const activeLanguageLabel = getLanguage(language)?.nativeLabel ?? "Türkçe";
  useEffect(() => {
    // Seçim Hesabım > Dil ile aynı tercihtir; hidrasyon sonrası tarayıcı deposundan okunur.
    const frame = window.requestAnimationFrame(() => setLanguageState(readAccountState().preferences.language));
    return () => window.cancelAnimationFrame(frame);
  }, []);
  const setLanguage = (code: LanguageCode) => {
    setLanguageState(code);
    const state = readAccountState();
    writeAccountState({ ...state, preferences: { ...state.preferences, language: code } });
  };
  const reducedMotion = useReducedMotion();
  useEffect(() => {
    const openSearch = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLocaleLowerCase("tr-TR") === "k") {
        event.preventDefault();
        setCommandOpen((current) => !current);
      }
    };
    window.addEventListener("keydown", openSearch);
    return () => window.removeEventListener("keydown", openSearch);
  }, []);
  return (
    <>
      <header className="app-header">
        <div className="header-brand-group">
          <Button type="button" variant="ghost" size="icon" className="mobile-menu" onClick={onMenu} aria-label="Menüyü aç"><InteractiveAnimatedIcon icon={AnimatedMenuIcon} size={19} /></Button>
          <Brand dashboard compact />
          <HeaderInvite />
        </div>
        <HeaderPromo />
        <div className="header-actions">
          <Button type="button" variant="ghost" size="icon" className={`notification-button tooltip-trigger ${notificationCount ? "has-new" : ""}`} onClick={onNotification} aria-label={notificationCount ? `${notificationCount} okunmamış bildirimi aç` : "Bildirimleri aç"} aria-expanded={notificationOpen} aria-controls="notification-center" data-tooltip="Bildirimler"><InteractiveAnimatedIcon icon={AnimatedBellIcon} size={17} />{notificationCount ? <span className="notification-count">{notificationCount > 9 ? "9+" : notificationCount}</span> : null}</Button>
          <DropdownMenu open={profileOpen} onOpenChange={(nextOpen) => { setProfileOpen(nextOpen); if (!nextOpen) setProfilePane("main"); }}>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="ghost" className="header-profile-trigger ql-dropdown-trigger" aria-label="Profil menüsünü aç"><SelfAvatar name={profile.name} className="profile-avatar" /><span><strong>{profile.name || "Hesabım"}</strong><small>{profile.title || currentWorkspace.name}</small></span><InteractiveAnimatedIcon icon={AnimatedChevronDownIcon} size={14} className="header-profile-chevron" /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="ql-dropdown-content ql-profile-menu" side="bottom" align="end" alignOffset={7} sideOffset={22} collisionPadding={8}>
              <AnimatePresence initial={false} mode="wait">
                {profilePane === "main" ? (
                  <motion.div className="ql-profile-pane" key="profile-main" initial={reducedMotion ? { opacity: 0 } : { opacity: 0, transform: "translateX(-8px)" }} animate={{ opacity: 1, transform: "translateX(0)" }} exit={reducedMotion ? { opacity: 0 } : { opacity: 0, transform: "translateX(-8px)" }} transition={{ duration: reducedMotion ? 0.12 : 0.2, ease: [0.23, 1, 0.32, 1] }}>
                    <DropdownMenuLabel className="ql-profile-identity"><SelfAvatar name={profile.name} size={38} /><span><strong>{profile.name || "Hesabım"}</strong><small>{profile.email || "Profilinizi tamamlayın"}</small></span></DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel className="ql-profile-group-label">Kişisel hesap</DropdownMenuLabel>
                    <DropdownMenuItem onSelect={() => onAccountSection("profile")}><InteractiveAnimatedIcon icon={AnimatedUserRoundIcon} size={17} />Hesap bilgisi</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => onAccountSection("security")}><InteractiveAnimatedIcon icon={AnimatedShieldCheckIcon} size={17} />Güvenlik</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => onAccountSection("support")}><InteractiveAnimatedIcon icon={AnimatedHeadsetIcon} size={17} />Destek taleplerim</DropdownMenuItem>
                    <DropdownMenuSeparator className="ql-profile-section-separator" />
                    <DropdownMenuLabel className="ql-profile-group-label">İşletme</DropdownMenuLabel>
                    <DropdownMenuItem onSelect={(event) => { event.preventDefault(); setProfilePane("workspace"); }}><InteractiveAnimatedIcon icon={AnimatedStoreIcon} size={17} /><span className="ql-profile-item-copy"><span>{currentWorkspace.name}</span><small>{currentWorkspace.role} · işletme değiştir</small></span><InteractiveAnimatedIcon icon={AnimatedChevronRightIcon} size={16} iconClassName="ql-profile-item-chevron" /></DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => onNavigate("settings")}><InteractiveAnimatedIcon icon={AnimatedSettingsIcon} size={17} />Şirket ayarları</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => onProfileSection("billing")}><InteractiveAnimatedIcon icon={AnimatedCreditCardIcon} size={17} />Faturalandırma</DropdownMenuItem>
                    <DropdownMenuSeparator className="ql-profile-section-separator" />
                    <DropdownMenuItem onSelect={() => onAccountSection("notifications")}><InteractiveAnimatedIcon icon={AnimatedBellIcon} size={17} />Bildirim ayarları</DropdownMenuItem>
                    <DropdownMenuItem onSelect={(event) => { event.preventDefault(); setProfilePane("language"); }}><Languages size={17} aria-hidden="true" /><span className="ql-profile-item-copy"><span>Dil</span><small>{activeLanguageLabel}</small></span><InteractiveAnimatedIcon icon={AnimatedChevronRightIcon} size={16} iconClassName="ql-profile-item-chevron" /></DropdownMenuItem>
                    {/* Gerçek menuitemcheckbox: durum aria-checked ile okunur; anahtar yalnız görseldir. Stil için menü ögesi yuvası paylaşılır. */}
                    <DropdownMenuCheckboxItem data-slot="dropdown-menu-item" hideIndicator className="ql-profile-theme-item" checked={darkMode} onCheckedChange={(checked) => onDarkModeChange(checked === true)} onSelect={(event) => event.preventDefault()}><InteractiveAnimatedIcon icon={darkMode ? AnimatedSunIcon : AnimatedMoonIcon} size={17} /><span>Koyu mod</span><span className={`ql-theme-switch ${darkMode ? "is-on" : ""}`} aria-hidden="true"><i /></span></DropdownMenuCheckboxItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onSelect={onLogout}><InteractiveAnimatedIcon icon={AnimatedLogOutIcon} size={17} />Çıkış</DropdownMenuItem>
                  </motion.div>
                ) : profilePane === "workspace" ? (
                  <motion.div className="ql-profile-pane ql-language-pane" key="profile-workspace" initial={reducedMotion ? { opacity: 0 } : { opacity: 0, transform: "translateX(8px)" }} animate={{ opacity: 1, transform: "translateX(0)" }} exit={reducedMotion ? { opacity: 0 } : { opacity: 0, transform: "translateX(8px)" }} transition={{ duration: reducedMotion ? 0.12 : 0.2, ease: [0.23, 1, 0.32, 1] }}>
                    <DropdownMenuItem className="ql-profile-back" onSelect={(event) => { event.preventDefault(); setProfilePane("main"); }}><InteractiveAnimatedIcon icon={AnimatedArrowLeftIcon} size={17} /><strong>İşletme seçimi</strong></DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel><strong>İşletmeleriniz</strong><small>Ayarlar, ekip ve abonelik her işletmenin kendisine aittir.</small></DropdownMenuLabel>
                    <div className="ql-language-scroll">{workspaces.map((workspace) => (
                      <DropdownMenuItem className="ql-workspace-option" key={workspace.id} onSelect={(event) => { event.preventDefault(); writeCurrentWorkspaceId(workspace.id); }}>
                        <span className="ql-workspace-mark" aria-hidden="true">{workspace.name.slice(0, 1)}</span>
                        <span className="ql-profile-item-copy"><span>{workspace.name}</span><small>{workspace.role} · {workspace.scope}</small></span>
                        {workspace.id === currentWorkspaceId ? <InteractiveAnimatedIcon icon={AnimatedCheckIcon} size={17} /> : null}
                      </DropdownMenuItem>
                    ))}</div>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => onAccountSection("workspaces")}><InteractiveAnimatedIcon icon={AnimatedSettingsIcon} size={17} />İşletmeleri yönet</DropdownMenuItem>
                  </motion.div>
                ) : (
                  <motion.div className="ql-profile-pane ql-language-pane" key="profile-language" initial={reducedMotion ? { opacity: 0 } : { opacity: 0, transform: "translateX(8px)" }} animate={{ opacity: 1, transform: "translateX(0)" }} exit={reducedMotion ? { opacity: 0 } : { opacity: 0, transform: "translateX(8px)" }} transition={{ duration: reducedMotion ? 0.12 : 0.2, ease: [0.23, 1, 0.32, 1] }}>
                    <DropdownMenuItem className="ql-profile-back" onSelect={(event) => { event.preventDefault(); setProfilePane("main"); }}><InteractiveAnimatedIcon icon={AnimatedArrowLeftIcon} size={17} /><strong>Dil seçimi</strong></DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel><strong>Arayüz dili</strong><small>Çeviriler hazırlanıyor; seçim tercih olarak kaydedilir.</small></DropdownMenuLabel>
                    <div className="ql-language-scroll">{SUPPORTED_LANGUAGES.map((option) => <DropdownMenuItem className="ql-language-option" key={option.code} onSelect={(event) => { event.preventDefault(); setLanguage(option.code); }}><LanguageFlag code={option.code} showLabel={false} /><span dir="auto">{option.nativeLabel}</span>{language === option.code ? <InteractiveAnimatedIcon icon={AnimatedCheckIcon} size={17} /> : null}</DropdownMenuItem>)}</div>
                  </motion.div>
                )}
              </AnimatePresence>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
      {paletteReady || commandOpen ? <Suspense fallback={<span className="sr-only" role="status">Arama açılıyor…</span>}><WorkspaceCommandPalette open={commandOpen} onOpenChange={setCommandOpen} onNavigate={onNavigate} onNavigateUrl={onNavigateUrl} onSearch={onSearch} onProfileSection={onProfileSection} /></Suspense> : null}
    </>
  );
}


function PageHeading({ page, children, className = "", description }: { page: PageKey; children?: ReactNode; className?: string; description?: ReactNode }) {
  return <PageHeader className={className || undefined} title={pageTitle(page)} description={description ?? pageDescriptions[page]} actions={children ? <div className="page-actions">{children}</div> : undefined} />;
}

const PERIOD_OPTIONS: { value: PeriodKey; label: string }[] = (["1", "7", "30", "365"] as const).map((value) => ({ value, label: PERIOD_LABELS[value] }));

function PeriodDropdown({ value, onChange }: { value: PeriodKey; onChange: (value: PeriodKey) => void }) {
  const guard = usePeriodGuard(value, PERIOD_OPTIONS, onChange);
  return <UnifiedSelect value={guard.value} onValueChange={(next) => onChange(next as PeriodKey)} ariaLabel="Analiz dönemi" className="period-select" options={guard.options} />;
}


/** Bant etiketi seçicideki dönem adını tekrar etmez; aralığın tarihlerini yazar (ör. "21 Eyl – 20 Eki"). */
const periodSpan = (period: PeriodKey) => { const window = periodWindow(Number(period), Date.now()); return periodRangeLabel(window.from, window.to); };
const formatScore = (value: number) => value.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function OverviewTrendChart({ data, period, average }: { data: PeriodDataset["chart"]; period: PeriodKey; average: number }) {
  return <Suspense fallback={<div className={an.chartLoading} role="status" aria-label="Puan trendi yükleniyor" />}><OverviewEChartView data={data} period={period} average={average} /></Suspense>;
}

/* Analizler: üstte okyanus tonlu tek özet bandı (puan, yeni yorum, yanıt oranı yalnız burada), altında beyaz çalışma panelleri.
   Satırdaki paneller eşit yüksekliktedir; şube tablosu tam genişliktedir. */
function StatisticsContent({ period, onNavigate, onOpenTopicReviews, onOpenRisks }: { period: PeriodKey; onNavigate: (page: PageKey) => void; onOpenTopicReviews: (query: string) => void; onOpenRisks: () => void }) {
  const [sentimentFilter, setSentimentFilter] = useState<SentimentKey>("negative");
  const data = periodDatasets[period];
  const reviewChange = data.previousReviews ? Math.round(((data.newReviews - data.previousReviews) / data.previousReviews) * 100) : null;
  // Dönemde yorum yoksa "aynı seviyede" yanıltıcıdır; bant boş dönemi açıkça söyler.
  const emptyPeriod = data.newReviews === 0;
  // Önceki dönemde yorum yoksa değişim okları (→ %0) ve "aynı seviyede" anlamsızdır.
  const hasPrevious = data.previousReviews > 0;
  const headline = emptyPeriod ? "Bu dönemde yeni yorum yok" : !hasPrevious ? `Dönem ortalamanız ${formatScore(data.score)} / 5` : data.trend > 0 ? `Ortalama puanınız ${formatScore(data.trend)} yükseldi` : data.trend < 0 ? `Ortalama puanınız ${formatScore(Math.abs(data.trend))} düştü` : "Ortalama puanınız aynı seviyede";
  const missingIntervals = data.chart.filter((point) => !point.volume).length;
  const volume = data.volumeSeries.length ? data.volumeSeries : [data.newReviews];
  const responses = data.responseSeries.length ? data.responseSeries : [data.response];
  const thisWeekResponse = responses[responses.length - 1] ?? 0;
  const maxVolume = Math.max(1, ...volume);
  const reasons = sentimentReasons(sentimentFilter);
  const branches = branchesByRisk();
  return (
    <div className={an.stack}>
      <AnalyticsBand
        id="analytics-summary-title"
        tone="ocean"
        label="Dönem özeti"
        watermark={<ChartSpline size={190} />}
        eyebrow={<><TrendingUp size={13} aria-hidden="true" />{periodSpan(period)}</>}
        title={headline}
        stamp={emptyPeriod ? "Sağ üstten daha uzun bir dönem seçerek önceki yorumları inceleyebilirsiniz." : !hasPrevious ? "Önceki eş dönemde karşılaştırılacak yorum yok." : "Değişimler önceki eş döneme göredir."}
        actions={<>
          <Button type="button" className={an.primary} onClick={() => onNavigate("reports")}>İtibar raporunu aç<AnimatedArrowRightIcon size={16} duration={0.5} aria-hidden="true" /></Button>
          <Button type="button" variant="ghost" className={an.secondary} onClick={() => onNavigate("reviews")}>Yorumlara git</Button>
        </>}
        tiles={[
          { label: "Ortalama puan", value: emptyPeriod ? null : data.score, decimals: 2, suffix: " / 5", detail: emptyPeriod ? "Dönemde puan yok" : undefined },
          { label: "Yeni yorum", value: data.newReviews, detail: reviewChange === null ? "Önceki dönemde yorum yok" : `${reviewChange > 0 ? "↑" : reviewChange < 0 ? "↓" : "→"} %${Math.abs(reviewChange)}` },
          { label: "Yanıt oranı", value: emptyPeriod ? null : data.response, prefix: "%", detail: data.responseMinutes ? `İlk yanıt ort. ${formatMinutes(data.responseMinutes)}` : undefined },
        ]}
      />

      <div className={an.trendRow}>
        <Panel id="score-trend" title="Puan trendi" description={missingIntervals && !emptyPeriod ? `Kesikli çizgi dönem ortalamasıdır. Yorum gelmeyen ${missingIntervals} aralıkta puan gösterilmez.` : "Noktalar aralık ortalamasını, kesikli çizgi dönem ortalamasını gösterir."}>
          {/* Dönemde puan yoksa boş eksenler çizilmez (denetim #27). */}
          {emptyPeriod ? <p className={an.weeksEmpty}>Bu dönemde puanlı yorum yok. Daha uzun bir dönem seçin.</p> : <div className={an.chart}><OverviewTrendChart data={data.chart} period={period} average={data.score} /></div>}
        </Panel>
        <Panel id="weekly-pulse" title="Son 7 hafta" action={<Button type="button" variant="ghost" onClick={() => onNavigate("settings")}>Yanıt ayarları</Button>}>
          {/* Son 7 haftada yorum yoksa boş sütunlar yerine tek açıklama. */}
          {volume.every((value) => value === 0) ? <p className={an.weeksEmpty}>Son 7 haftada yeni yorum yok. Yorum geldikçe haftalık hacim ve yanıt oranı burada çizilir.</p> : <div className={an.weeks}>
            <section className={an.week} aria-labelledby="weekly-volume-title">
              <div className={an.weekHead}><h3 id="weekly-volume-title">Son 7 gün</h3><strong>{volume.at(-1)?.toLocaleString("tr-TR")} yorum</strong></div>
              <div className={an.columns} role="group" aria-label={`Haftalık yorum sayısı: ${volume.join(", ")}`}>
                {/* Üzerine gelince (veya odakta) sütun koyulaşır ve üstünde o haftanın yorum sayısı yazar. */}
                {volume.map((value, index) => <button type="button" key={index} className={an.column} data-empty={value === 0 || undefined} aria-label={`${volume.length - 1 - index === 0 ? "Bu hafta" : `${volume.length - 1 - index} hafta önce`}: ${value.toLocaleString("tr-TR")} yorum`} style={{ "--h": `${Math.max(4, (value / maxVolume) * 100)}%` } as CSSProperties}><b className={an.columnTip}>{value.toLocaleString("tr-TR")} yorum</b><i style={{ animationDelay: `${index * 40}ms` }} /></button>)}
              </div>
              <div className={an.axis} aria-hidden="true"><span>7 hafta önce</span><span>Bugün</span></div>
            </section>
            <section className={an.week} aria-labelledby="weekly-response-title">
              <div className={an.weekHead}><h3 id="weekly-response-title">Son 7 günün yanıt oranı</h3><strong>{volume.at(-1) ? `%${thisWeekResponse}` : "—"}</strong></div>
              <ResponseSpark values={responses} />
              <div className={an.axis} aria-hidden="true"><span>7 hafta önce</span><span>Bugün</span></div>
            </section>
          </div>}
        </Panel>
      </div>

      <div className={an.pair}>
        <PlatformBreakdown hasPrevious={hasPrevious} />
        <Panel
          id="sentiment-topics"
          title={sentimentHeadings[sentimentFilter]}
          description="Tüm yorumlar (dönemden bağımsız) · konuya tıklayarak yorumları açın."
          action={<SegmentedControl value={sentimentFilter} onValueChange={setSentimentFilter} ariaLabel="Yorum duygu filtresi" className={an.segment} options={[{ value: "positive", label: `Olumlu %${data.positive}` }, { value: "neutral", label: `Nötr %${data.neutral}` }, { value: "negative", label: `Olumsuz %${data.negative}` }]} />}
        >
          {reasons.length ? (
            <ul className={an.topics} aria-live="polite">
              {reasons.map((reason) => {
                const good = sentimentFilter === "positive" ? reason.change >= 0 : reason.change <= 0;
                return (
                  <li key={`${sentimentFilter}-${reason.label}`}>
                    <button type="button" className={an.topicRow} onClick={() => onOpenTopicReviews(reason.label.toLocaleLowerCase("tr-TR"))} aria-label={`${reason.label} konulu yorumları aç`}>
                      <span className={an.topicName}><strong>{reason.label}</strong><small>%{reason.value} pay</small></span>
                      <span className={an.bar} data-tone={sentimentFilter} aria-hidden="true"><i style={{ width: `${Math.min(100, reason.value)}%` }} /></span>
                      {hasPrevious ? <span className={reason.change === 0 ? an.flat : good ? an.up : an.down}>{reason.change > 0 ? "↑" : reason.change < 0 ? "↓" : "→"} %{Math.abs(reason.change)}</span> : null}
                      <AnimatedArrowRightIcon size={15} duration={0.45} aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : <p className={an.empty}>Bu duyguda öne çıkan konu yok.</p>}
        </Panel>
      </div>

      <Panel id="branch-risk" title="Şube özeti" description="Dikkat isteyen şubeler üstte; açık riskleri görmek için satırdan Risk & Kalite’ye geçin." action={<Button type="button" variant="ghost" onClick={() => onNavigate("branches")}>Tüm şubeleri karşılaştır<AnimatedArrowRightIcon size={15} duration={0.5} aria-hidden="true" /></Button>}>
        <DataTable
          label="Şube özeti"
          onRowClick={() => onOpenRisks()}
          columns={[
            { key: "name", label: "Şube", width: "minmax(150px, 1.1fr)" },
            { key: "score", label: "Puan & trend", width: "minmax(110px, 0.8fr)" },
            { key: "issue", label: "Öne çıkan konu", width: "minmax(150px, 1.2fr)", hideOnMobile: true },
            { key: "satisfaction", label: "Memnuniyet", width: "minmax(130px, 1fr)", hideOnMobile: true },
          ]}
          rows={branches.map((branch, index) => ({
            id: branch.name,
            cells: {
              name: <CellTitle leading={<span className={an.initial}>{branch.name.slice(0, 1)}</span>} title={branch.name} />,
              score: <span className={an.scoreCell}><strong>{formatScore(branch.score)}</strong>{hasPrevious ? <span className={branch.trend === 0 ? an.flat : branch.trend > 0 ? an.up : an.down}>{branch.trend > 0 ? "↑" : branch.trend < 0 ? "↓" : "→"} {formatScore(Math.abs(branch.trend))}</span> : null}</span>,
              issue: <span className={an.issue}>{branch.issue}</span>,
              satisfaction: <span className={an.meterCell}><Meter value={branch.response} className={branch.response > 85 ? an.inkTeal : branch.response > 78 ? an.inkAmber : an.inkRose} delay={index * 0.05} label={`4–5 yıldız payı yüzde ${branch.response}`} /><b>%{branch.response}</b></span>,
            },
          }))}
        />
      </Panel>
    </div>
  );
}


/** Analizler: yorumların hangi platformdan geldiği ve platform puanları; ayrıntı Platformlar sayfasında. */
function PlatformBreakdown({ hasPrevious }: { hasPrevious: boolean }) {
  const total = platformStats.reduce((sum, platform) => sum + platform.volume, 0) || 1;
  return (
    <Panel id="platform-breakdown" title="Platform dağılımı" description="Tüm yorumlar (dönemden bağımsız) · kaynaklara göre pay ve ortalama puan." action={<Button variant="ghost" asChild><Link href="/dashboard/analytics/platforms">Platform analizi<AnimatedArrowRightIcon size={15} duration={0.5} aria-hidden="true" /></Link></Button>}>
      <ul className={an.platforms}>
        {platformStats.map((platform) => {
          const brand = brandForName(platform.name);
          const share = Math.round((platform.volume / total) * 100);
          return (
            <li key={platform.name}>
              <span className={an.platformName}>{brand ? <span className={an.logo}><BrandLogo brand={brand} size={18} /></span> : null}<span><strong>{platform.name}</strong><small>{platform.volume.toLocaleString("tr-TR")} yorum</small></span></span>
              <span className={an.share} role="img" aria-label={`Yorumların yüzde ${share}'i`}><i style={{ width: `${share}%` }} /></span>
              <span className={an.shareValue}>%{share}</span>
              <span className={an.score}><strong>{formatScore(platform.score)}</strong>{hasPrevious ? <small className={platform.delta === 0 ? an.flat : platform.delta > 0 ? an.up : an.down}>{platform.delta > 0 ? "↑" : platform.delta < 0 ? "↓" : "→"} {formatScore(Math.abs(platform.delta))}</small> : null}</span>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function ReviewsPage() {
  return <Suspense fallback={<PageSkeleton label="Yorumlar" variant="dashboard" />}><ReviewsCenterView /></Suspense>;
}

function AnalyticsPage({ onNavigate, onOpenTopicReviews, onOpenRisks }: { onNavigate: (page: PageKey) => void; onOpenTopicReviews: (query: string) => void; onOpenRisks: () => void }) {
  // Seçilen dönem oturum boyunca hatırlanır. Bu sayfa yalnız istemcide, veri yüklendikten sonra çizilir
  // (DashboardRoute sunucuda iskelet döner), bu yüzden saklı değer doğrudan başlangıç değeridir.
  const [period, setPeriodState] = useState<PeriodKey>(() => readStoredPeriod() ?? "30");
  const setPeriod = useCallback((next: PeriodKey) => { setPeriodState(next); storePeriod(next); }, []);
  if (!hasReviewData()) {
    return <><PageHeading page="analytics" /><EmptyState icon={<Plug size={20} />} title="Henüz analiz edilecek yorum yok" description="Google İşletme Profili, Booking.com, TripAdvisor, Trustpilot veya Expedia hesabınızı bağladığınızda yorumlar aktarılır; puan trendi, duygu, platform ve şube analizleri burada oluşur." action={<Button type="button" onClick={() => onNavigate("integration")}>Platform bağla</Button>} /></>;
  }
  // Sayfa başlığı ile özet bandı arasında diğer sayfalardaki standart boşluk (Page, 24 px).
  return <Page><PageHeading page="analytics"><PeriodDropdown value={period} onChange={setPeriod} /><Button type="button" variant="outline" onClick={() => downloadCsv(`analiz-${period}-gun`, periodDatasets[period].chart.map((point) => ({ donem: point.label, puan: point.value, yorum: point.volume })))}><Download size={17} />CSV indir</Button></PageHeading><StatisticsContent period={period} onNavigate={onNavigate} onOpenTopicReviews={onOpenTopicReviews} onOpenRisks={onOpenRisks} /></Page>;
}






const pagePaths: Record<PageKey, string> = {
  overview: "/dashboard",
  chat: "/dashboard/chat",
  reviews: "/dashboard/reviews",
  ai: "/dashboard/ai",
  analytics: "/dashboard/analytics",
  reports: "/dashboard/reports",
  branches: "/dashboard/branches",
  integration: "/dashboard/integration",
  team: "/dashboard/team",
  settings: "/dashboard/settings",
  billing: "/dashboard/billing",
  audit: "/dashboard/audit",
};

export type DashboardRouteProps = {
  activePage: PageKey;
  initialReviewId?: number;
  initialBranchName?: string;
  initialSettingsTab?: SettingsTab;
  initialChatPrompt?: string;
  initialWorkspaceView?: string;
};

type DashboardShellContextValue = {
  notify: (toast: Omit<ToastState, "id">) => void;
  navigateToUrl: (url: string) => void;
  selectPage: (page: PageKey) => void;
  openTopicReviews: (query: string) => void;
  openReview: (id: number) => void;
  startChat: (prompt: string) => void;
};

const DashboardShellContext = createContext<DashboardShellContextValue | null>(null);

function useDashboardShell() {
  const context = useContext(DashboardShellContext);
  if (!context) throw new Error("DashboardRoute must be rendered inside DashboardLayoutShell.");
  return context;
}

const noopNotify = (toast: WorkspaceToastInput) => { void toast; };

/**
 * Kabuğun tek ortak geri bildirimi. `notify({ title, message?, tone? })` sağ altta kısa bir kart gösterir
 * (success/info 5 sn sonra kapanır, error kapatılana kadar kalır) ve aynı metni ekran okuyucuya duyurur.
 * Kabuk dışında (ör. bağımsız sayfalar) çağrılırsa sessizce hiçbir şey yapmaz.
 */
export function useWorkspaceToast() {
  const context = useContext(DashboardShellContext);
  return { notify: context?.notify ?? noopNotify };
}

export function DashboardLayoutShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [actionAnnouncement, setActionAnnouncement] = useState("");
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [unreadNotificationIds, setUnreadNotificationIds] = useState<number[]>(() => [...initialUnreadNotificationIds]);
  const liveVersion = useLiveData().version;
  const [seenNotificationIds, setSeenNotificationIds] = useState<number[]>([]);
  // Okundu durumu bu tarayıcıda saklanır; yenilemede kaybolmaz (acil kararlar her yüklemede okunmamış gelir).
  const [readNotificationIds, setReadNotificationIds] = useState<number[]>(readStoredNotificationIds);
  if (liveVersion && initialUnreadNotificationIds.some((id) => !seenNotificationIds.includes(id))) {
    const fresh = initialUnreadNotificationIds.filter((id) => !seenNotificationIds.includes(id));
    const unreadFresh = fresh.filter((id) => urgentNotificationIds.has(id) || !readNotificationIds.includes(id));
    setSeenNotificationIds((current) => [...current, ...fresh]);
    setUnreadNotificationIds((current) => [...current, ...unreadFresh.filter((id) => !current.includes(id))]);
  }
  const [toasts, setToasts] = useState<ToastState[]>([]);
  const [alertAnnouncement, setAlertAnnouncement] = useState("");
  const reducedMotion = useReducedMotion();
  const dismissToast = useCallback((id: number) => setToasts((current) => current.filter((toast) => toast.id !== id)), []);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const pathSegments = pathname.split("/").filter(Boolean);
  const routeKey = pathSegments[1];
  const activePage: PageKey = routeKey === "chat" ? "chat" : workspaceMenus.some((menu) => menu.key === routeKey) ? routeKey as WorkspaceMenuKey : "overview";
  const activeWorkspaceView = activePage === "chat" ? undefined : pathSegments[2];

  const notify = useCallback((next: Omit<ToastState, "id">) => {
    const id = ++toastSequence;
    const tone = next.tone ?? "info";
    const text = next.message ? `${next.title}. ${next.message}` : next.title;
    // Ekran okuyucu duyurusu her zaman bağlı canlı bölgeden yapılır; hata assertive (role=alert) duyurulur.
    if (tone === "error") setAlertAnnouncement(text); else setActionAnnouncement(text);
    setToasts((current) => [...current.slice(-2), { ...next, tone, id }]);
    if (tone !== "error") window.setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), TOAST_DURATION_MS);
  }, []);

  // Panel yalnız oturum açmış tarayıcıya açılır: oturum kapanırsa (çıkış, askıya alma, başka cihazda şifre değişikliği) giriş ekranına dönülür.
  const auth = useAuthStatus();
  useEffect(() => { if (auth === "signed-out") router.replace(`/giris?next=${encodeURIComponent(pathname)}`); }, [auth, pathname, router]);

  useEffect(() => {
    // Paket, AI hakkı ve limitler platform veritabanından gelir; yönetici değişiklikleri odakta yansır.
    void syncSubscription();
    // Hesabım tercihleri sunucudadır: başka cihazda yapılan değişiklik (bildirim tercihleri, sessiz saatler) açılışta önbelleğe alınır.
    void pullProfile().catch(() => undefined);
    const onFocus = () => { void syncSubscription(); };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  useEffect(() => {
    const savedTheme = getStoredQualytiqTheme();
    const frame = window.requestAnimationFrame(() => {
      void applyQualytiqTheme(savedTheme, { animate: false, persist: false, onCommit: setTheme });
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    // Tema başka bir yüzeyden (ör. Qualytiq AI) değiştiğinde başlıktaki anahtar eşitlenir.
    const onThemeChange = (event: Event) => setTheme((event as CustomEvent<{ theme: "light" | "dark" }>).detail.theme);
    document.addEventListener(QUALYTIQ_THEME_CHANGE_EVENT, onThemeChange);
    return () => document.removeEventListener(QUALYTIQ_THEME_CHANGE_EVENT, onThemeChange);
  }, []);

  const changeTheme = useCallback((darkMode: boolean) => {
    const nextTheme = darkMode ? "dark" : "light";
    void applyQualytiqTheme(nextTheme, { onCommit: setTheme });
  }, []);

  const navigateToUrl = useCallback((url: string) => {
    setMenuOpen(false);
    setNotificationOpen(false);
    router.push(url);
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [router]);

  const selectPage = useCallback((page: PageKey) => navigateToUrl(pagePaths[page]), [navigateToUrl]);

  const openTopicReviews = useCallback((query: string) => {
    navigateToUrl(`${pagePaths.reviews}?query=${encodeURIComponent(query)}`);
  }, [navigateToUrl]);

  const searchWorkspace = (query: string) => {
    navigateToUrl(`${pagePaths.reviews}?query=${encodeURIComponent(query)}`);
  };

  const openProfileSection = (section: SettingsTab) => {
    if (section === "billing") {
      navigateToUrl(pagePaths.billing);
      return;
    }
    navigateToUrl(`${pagePaths.settings}?tab=${encodeURIComponent(section)}`);
  };

  const openAccountSection = (section: AccountSectionKey) => {
    navigateToUrl(section === "profile" ? "/account" : `/account/${section}`);
  };

  const openReview = useCallback((id: number) => {
    navigateToUrl(`${pagePaths.ai}?review=${id}`);
  }, [navigateToUrl]);

  /* Qubi paneli: startChat artık sayfa değiştirmez; sohbeti sağdaki panelde verilen soruyla açar. */
  const [qubi, setQubi] = useState<{ open: boolean; prompt: string; key: number }>({ open: false, prompt: "", key: 0 });
  const startChat = useCallback((prompt: string) => {
    setQubi({ open: true, prompt, key: Date.now() });
  }, []);
  const toggleQubi = useCallback(() => setQubi((current) => ({ ...current, open: !current.open, prompt: "" })), []);
  const closeQubi = useCallback(() => setQubi((current) => ({ ...current, open: false })), []);

  const closeNotifications = useCallback(() => setNotificationOpen(false), []);
  const rememberRead = useCallback((ids: readonly number[], read: boolean) => {
    setReadNotificationIds((current) => {
      const next = read ? [...new Set([...current, ...ids])] : current.filter((item) => !ids.includes(item));
      writeStoredNotificationIds(next);
      return next;
    });
  }, []);
  const setNotificationRead = useCallback((id: number, read: boolean) => {
    setUnreadNotificationIds((current) => read ? current.filter((item) => item !== id) : current.includes(id) ? current : [...current, id]);
    rememberRead([id], read);
  }, [rememberRead]);
  const markNotificationsRead = useCallback((ids: readonly number[]) => {
    setUnreadNotificationIds((current) => current.filter((item) => !ids.includes(item)));
    rememberRead(ids, true);
    setActionAnnouncement(`${ids.length} bildirim okundu olarak işaretlendi.`);
  }, [rememberRead]);
  const openNotificationItem = (item: NotificationItem) => {
    setNotificationOpen(false);
    if (item.reviewId) {
      openReview(item.reviewId);
      return;
    }
    navigateToUrl(item.href);
  };

  const shellContext = useMemo<DashboardShellContextValue>(() => ({ notify, navigateToUrl, selectPage, openTopicReviews, openReview, startChat }), [navigateToUrl, notify, openReview, openTopicReviews, selectPage, startChat]);

  return (
    <DashboardShellContext.Provider value={shellContext}>
    {/* Şirket ayarlarında ana menü simge şeridine küçülür; ayar menüsü onun yanına aynı zeminde yaslanır. */}
    <div className={`dashboard-shell theme-${theme}`} data-rail={activePage === "settings" || undefined} data-qubi={(qubi.open && activePage !== "chat") || undefined}>
      <a className="skip-link" href="#main-content">Ana içeriğe geç</a>
      <Sidebar active={activePage} activeView={activeWorkspaceView} open={menuOpen} onSelect={selectPage} onSelectPath={navigateToUrl} onClose={() => setMenuOpen(false)} onHelp={() => navigateToUrl("/help")} onQubi={activePage === "chat" ? () => undefined : toggleQubi} qubiOpen={qubi.open && activePage !== "chat"} />
      <div className="app-workspace">
        <AppHeader onMenu={() => setMenuOpen(true)} onNavigate={selectPage} onNavigateUrl={navigateToUrl} onSearch={searchWorkspace} notificationCount={unreadNotificationIds.length} notificationOpen={notificationOpen} onNotification={() => setNotificationOpen(true)} onProfileSection={openProfileSection} onAccountSection={openAccountSection} onLogout={() => void signOut().then(() => navigateToUrl("/giris"))} darkMode={theme === "dark"} onDarkModeChange={changeTheme} />
        <main id="main-content" tabIndex={-1} className="page-frame" data-page={activePage}><span className="sr-only" role="status" aria-live="polite">{actionAnnouncement}</span><span className="sr-only" role="alert">{alertAnnouncement}</span><PlatformNotices />{children}</main>
      </div>
      <div className={kitStyles.toastRegion}>
        <AnimatePresence initial={false}>
          {toasts.map((toast) => (
            <motion.div key={toast.id} layout={!reducedMotion} initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.98 }} transition={{ duration: reducedMotion ? 0.12 : 0.18, ease: [0.23, 1, 0.32, 1] }}>
              <ToastCard title={toast.title} message={toast.message} tone={toast.tone} onDismiss={() => dismissToast(toast.id)} />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <AnimatePresence>
        {qubi.open && activePage !== "chat" ? (
          <motion.aside
            id="qubi-panel"
            className="qubi-panel"
            aria-label="Qubi"
            initial={reducedMotion ? { opacity: 0 } : { x: "calc(100% + 16px)" }}
            animate={reducedMotion ? { opacity: 1 } : { x: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { x: "calc(100% + 16px)" }}
            transition={{ duration: reducedMotion ? 0.12 : 0.36, ease: [0.32, 0.72, 0, 1] }}
            onKeyDown={(event) => { if (event.key === "Escape") closeQubi(); }}
          >
            <AssistantChat key={qubi.key} variant="panel" initialPrompt={qubi.prompt || undefined} navigate={navigateToUrl} onClose={closeQubi} onExpand={() => { closeQubi(); navigateToUrl(pagePaths.chat); }} />
          </motion.aside>
        ) : null}
      </AnimatePresence>
      <AnimatePresence>{notificationOpen ? <NotificationCenter unreadIds={unreadNotificationIds} onClose={closeNotifications} onSetRead={setNotificationRead} onMarkAllRead={markNotificationsRead} onOpenItem={openNotificationItem} onOpenPreferences={() => { setNotificationOpen(false); openAccountSection("notifications"); }} /> : null}</AnimatePresence>
    </div>
    </DashboardShellContext.Provider>
  );
}

/** Yükleme iskeleti sayfanın gerçek yerleşimini taklit eder: Yorumlar liste, Şirket ayarları menü + form, diğerleri bant + paneller. */
const skeletonLayout = (page: PageKey) => page === "reviews" ? "list" as const : page === "settings" ? "settings" as const : "band" as const;

/** Tüm dashboard sayfalarının ortak veri durumu: iskelet → (hata | sayfa); yenileme hatasında üstte ince uyarı şeridi. */
/** Birleştirilen eski alt sayfa adresleri → yeni yerleri. */
const MERGED_VIEWS: Record<string, string> = {
  "analytics/branches": "/dashboard/branches/compare",
  "analytics/topics": "/dashboard/ai/insights",
  "branches/connections": "/dashboard/integration",
  "branches/assignments": "/dashboard/team",
  "team/permissions": "/dashboard/team",
  "team/roles": "/dashboard/team",
  "team/invitations": "/dashboard/team",
  "integration/logs": "/dashboard/integration",
  "billing/payment-method": "/dashboard/billing/invoices",
};

export function DashboardRoute(props: DashboardRouteProps) {
  const { activePage } = props;
  const live = useLiveData();
  const [errorDismissed, setErrorDismissed] = useState(false);
  if (errorDismissed && !live.error) setErrorDismissed(false);
  // İlk veri gelene kadar iskelet gösterilir; boş durum yanıp sönmez.
  if (!live.loaded && activePage !== "chat") return <PageSkeleton label={workspaceMenus.find((menu) => menu.key === activePage)?.label ?? "Panel"} variant="dashboard" layout={skeletonLayout(activePage)} />;
  const retry = () => { void refreshLiveData(); };
  // Veri hiç alınamadıysa (fetchedAt yalnız başarılı yüklemede dolar) boş durum değil hata durumu gösterilir.
  if (activePage !== "chat" && live.error && !live.fetchedAt) {
    return <><PageHeading page={activePage} /><DataErrorState description="Panel verisine şu an ulaşılamıyor. Bağlantınızı kontrol edip yeniden deneyin; platform bağlantılarınız ve kayıtlarınız etkilenmez." retrying={live.loading} onRetry={retry} /></>;
  }
  // Ağaç yapısı sabit kalır: şerit gelip gidince sayfa yeniden bağlanmaz, durumunu kaybetmez.
  const showBanner = activePage !== "chat" && Boolean(live.error) && !errorDismissed;
  return <>{showBanner ? <DataErrorBanner message="Veriler yenilenemedi; ekrandaki bilgiler son başarılı yüklemeden." retrying={live.loading} onRetry={retry} onDismiss={() => setErrorDismissed(true)} /> : null}<DashboardPage {...props} /></>;
}

function DashboardPage({
  activePage,
  initialReviewId,
  initialBranchName,
  initialSettingsTab = "business",
  initialChatPrompt = "",
  initialWorkspaceView,
}: DashboardRouteProps) {
  const { selectPage, openTopicReviews, navigateToUrl, startChat } = useDashboardShell();
  const { canView } = usePlanAccess();
  // Birleştirilen eski alt sayfalar paket kilidinden önce yeni yerine yönlenir (kilit ekranında eski başlık görünmesin).
  const merged = MERGED_VIEWS[`${activePage}/${initialWorkspaceView ?? ""}`];
  if (merged) return <RouteRedirect to={merged} />;
  if (activePage !== "chat") {
    const viewId = initialWorkspaceView ?? workspaceMenus.find((menu) => menu.key === activePage)?.views[0]?.id ?? "";
    const feature = viewFeature(activePage, viewId);
    // Ayrıntılı denetim kapalı ama yanıt kayıtları açıksa doğrudan yanıt işlemlerine gidilir.
    if (activePage === "audit" && viewId === "activity" && feature && !canView("audit", "activity") && canView("audit", "responses")) return <RouteRedirect to="/dashboard/audit/responses" />;
    if (feature && !canView(activePage, viewId)) return <PlanLockedPage feature={feature} menu={activePage} view={viewId} />;
  }
  if (activePage === "ai") return <Suspense fallback={<PageSkeleton label="AI Merkezi" variant="dashboard" layout="band" />}><AiCenterView key={`${initialWorkspaceView ?? "replies"}-${initialReviewId ?? ""}`} section={aiCenterSections.includes(initialWorkspaceView ?? "") ? initialWorkspaceView as AiSection : "replies"} initialReviewId={initialReviewId} /></Suspense>;
  const skeleton = (label: string) => <PageSkeleton label={label} variant="dashboard" layout={skeletonLayout(activePage)} />;
  switch (activePage) {
    case "overview": return <HomeOverview onAsk={startChat} />;
    case "chat": return <AssistantChat key={initialChatPrompt} initialPrompt={initialChatPrompt} navigate={navigateToUrl} />;
    case "reviews": return <ReviewsPage />;
    case "analytics":
      if (initialWorkspaceView && initialWorkspaceView !== "overview") return <Suspense fallback={skeleton("Analizler")}><AnalyticsViewsView key={initialWorkspaceView} section={initialWorkspaceView as import("./operations/analytics-views").AnalyticsSection} /></Suspense>;
      return <AnalyticsPage onNavigate={selectPage} onOpenTopicReviews={openTopicReviews} onOpenRisks={() => navigateToUrl("/dashboard/ai/risks")} />;
    case "reports": return <Suspense fallback={skeleton("Raporlar")}><ReportsCenterView key={initialWorkspaceView ?? "create"} section={(initialWorkspaceView ?? "create") as import("./operations/reports-center").ReportsSection} /></Suspense>;
    case "branches":
    case "team":
    case "integration": return <Suspense fallback={skeleton("Organizasyon")}><OrganizationCenterView key={`${activePage}-${initialWorkspaceView ?? ""}`} area={activePage} section={initialWorkspaceView} initialBranchName={initialBranchName} /></Suspense>;
    case "billing":
    case "settings":
    case "audit": return <Suspense fallback={skeleton("Yönetim")}><ManagementCenterView key={`${activePage}-${initialWorkspaceView ?? ""}-${initialSettingsTab}`} area={activePage} section={initialWorkspaceView} initialSettingsTab={initialSettingsTab} /></Suspense>;
  }
}
