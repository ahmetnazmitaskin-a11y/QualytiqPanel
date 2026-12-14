"use client";
/* eslint-disable @next/next/no-html-link-for-pages -- standalone routes need native href navigation under Vinext. */

import { SelfAvatar } from "@/components/ui/user-avatar";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import {
  Activity,
  AlertTriangle,
  Bell,
  Camera,
  Check,
  ChevronRight,
  CircleCheck,
  Clock3,
  Download,
  FileDown,
  FileText,
  Globe2,
  Headset,
  KeyRound,
  Laptop,
  LayoutDashboard,
  Lock,
  LogOut,
  Pencil,
  Settings2,
  XCircle,
  Mail,
  Minus,
  Moon,
  ShieldCheck,
  Smartphone,
  Store,
  Sun,
  Trash2,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";
import { parsePhoneNumberFromString } from "libphonenumber-js";
import { renderSVG } from "uqr";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, SaveBar } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PhoneField } from "@/components/ui/phone-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Textarea } from "@/components/ui/textarea";
import { LanguageFlag, type LanguageCode } from "@/components/ui/language-flag";
import { SUPPORTED_LANGUAGES, languageName } from "@/lib/languages";
import { TIME_ZONES } from "@/lib/time-zones";
import { toInternational } from "@/lib/countries";
import { UnifiedSelect } from "@/components/ui/controls";
import {
  addAccountActivity,
  createDefaultAccountState,
  readAccountState,
  writeAccountState,
  type AccountDemoState,
  type AccountNotificationCategory,
} from "@/lib/account-store";
import { applyQualytiqTheme, getStoredQualytiqTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { INVITE_PLACEHOLDER, checkPassword, parseInviteCode } from "@/lib/password-policy";
import { changeEmail, changePassword, saveAvatar, createTicket, exportPersonalData, listSessions, pullProfile, pushProfile, regenerateRecoveryCodes, requestAccountDeletion, revokeSessions, syncSubscription, twoFactorDisable, twoFactorEnable, twoFactorSetup, useAuthStatus, useSubscription, type CustomerSession } from "@/lib/customer/client";
import { AccountSkeleton } from "./account-skeleton";
import { SocialMark } from "./auth/auth-kit";
import { SupportTicketsSection } from "./support-tickets";
import { Chip, Switch } from "./workspace-kit";
import styles from "./account.module.css";
import { DEFAULT_WORKSPACES, useCurrentWorkspaceId, useWorkspaces, writeCurrentWorkspaceId } from "@/lib/workspace-store";

/* Hesabım — kişisel hesap. İşletmeye ait ayarlar (ekip, abonelik, şirket politikası) Şirket ayarları'ndadır.
   Kaynak: MDS v3.9 · 2.4 §7 hesap güvenliği, 3.6.8 kullanıcı ve davet, 3.7.6 kişisel bildirim tercihleri,
   2.4 §11 veri saklama; Yasal Doküman Envanteri · isteğe bağlı izinler ve veri sahibi hakları.
   Ayar değişiklikleri önce taslakta tutulur: altta ortada Kaydet çubuğu belirir, kaydetmeden ayrılmak onay ister.
   Şifre, e-posta, işletme talebi, devir ve silme gibi işlemler ayrı pencerede yapılır. */

export const accountSectionKeys = ["profile", "workspaces", "support", "security", "activity", "notifications", "language", "appearance", "privacy"] as const;
export type AccountSectionKey = (typeof accountSectionKeys)[number];

/* Bölüm menüsü panel kenar çubuğuyla aynı dildedir: animasyonsuz, renksiz (gri; seçiliyken mürekkep) ikonlar. */
const accountSections: { id: AccountSectionKey; label: string; description: string; href: string; icon: LucideIcon }[] = [
  { id: "profile", label: "Hesap bilgisi", description: "Adınız, iletişim bilgileriniz, profil fotoğrafınız ve giriş e-postanız.", href: "/account", icon: UserRound },
  { id: "workspaces", label: "İşletmelerim", description: "Çalıştığınız işletmeler, bekleyen davetler ve işletme sahipliği.", href: "/account/workspaces", icon: Users },
  { id: "support", label: "Destek taleplerim", description: "Qualytiq ekibine açtığınız talepler ve yanıtları.", href: "/account/support", icon: Headset },
  { id: "security", label: "Güvenlik", description: "Şifre, iki adımlı doğrulama, bağlı giriş yöntemleri ve açık oturumlar.", href: "/account/security", icon: ShieldCheck },
  { id: "activity", label: "Etkinlik", description: "Bu tarayıcıda yapılan son giriş, güvenlik ve profil işlemleri.", href: "/account/activity", icon: Activity },
  { id: "notifications", label: "Bildirimler", description: "Hangi olayların size hangi kanaldan ulaşacağı, özetler ve sessiz saatler.", href: "/account/notifications", icon: Bell },
  { id: "language", label: "Dil ve bölge", description: "Arayüz diliniz ve saat diliminiz; her cihazda geçerlidir.", href: "/account/language", icon: Globe2 },
  { id: "appearance", label: "Görünüm", description: "Açık veya koyu tema.", href: "/account/appearance", icon: Moon },
  { id: "privacy", label: "Gizlilik ve veriler", description: "İsteğe bağlı izinler, verilerinizin kopyası ve hesabı silme.", href: "/account/privacy", icon: Lock },
];
const sectionFromPath = (pathname: string): AccountSectionKey => accountSections.find((item) => item.href === pathname.replace(/\/$/, ""))?.id ?? "profile";
const sectionFromHref = (href: string) => accountSections.find((item) => item.href === href.replace(/\/$/, ""))?.id;

type OpenSection = (event: ReactMouseEvent<HTMLAnchorElement>, id: AccountSectionKey, href: string) => void;
const SectionNavContext = createContext<OpenSection | null>(null);

/** Bölüm içinden başka bir Hesabım bölümüne bağlantı: menüyle aynı yerinde geçiş (pushState), yeni sekme korunur. */
function SectionLink({ id, children }: { id: AccountSectionKey; children: ReactNode }) {
  const open = useContext(SectionNavContext);
  const href = accountSections.find((item) => item.id === id)?.href ?? "/account";
  return <a href={href} onClick={(event) => open?.(event, id, href)}>{children}</a>;
}

type Workspace = { id: string; name: string; role: "Owner" | "Admin" | "Manager" | "Viewer"; scope: string; current: boolean; members: number; branches: number };
// Liste ve geçerli işletme başlıktaki profil menüsüyle ortaktır (lib/workspace-store).
const initialWorkspaces: Workspace[] = DEFAULT_WORKSPACES.map((workspace) => ({ ...workspace, current: false }));

type Updater = (current: AccountDemoState) => AccountDemoState;
/** Hemen uygulanan işlem (şifre, oturum, talep): kayıtlı duruma ve taslağa birlikte yazılır. */
type Commit = (updater: Updater) => void;
/** Ayar değişikliği: yalnız taslağı değiştirir; Kaydet çubuğuyla kalıcı olur. */
type Edit = (updater: Updater) => void;
type PhoneDraft = { country: string; national: string };
type ProfileErrors = { name?: string; phone?: string };

function splitPhone(phone: string): PhoneDraft {
  const parsed = parsePhoneNumberFromString(phone);
  return parsed?.country ? { country: parsed.country as string, national: parsed.formatNational() } : { country: "TR", national: phone.replace(/^\+90\s*/, "") };
}
const phoneValue = (phone: PhoneDraft) => (phone.national.trim() ? toInternational(phone.national, phone.country as never) : "");

/* Kaydet çubuğunun izlediği alanlar; tema anında uygulanır, e-posta ayrı pencerede değişir. */
const editableSnapshot = (state: AccountDemoState) => JSON.stringify({
  name: state.profile.name, title: state.profile.title, bio: state.profile.bio,
  preferences: { ...state.preferences, theme: null },
  notifications: state.notifications,
  loginAlerts: state.security.loginAlerts,
  consents: { marketing: state.consents.marketing, transfer: state.consents.transfer },
});

export default function AccountPage({ section: initialSection = "profile" }: { section?: AccountSectionKey }) {
  const [section, setSection] = useState<AccountSectionKey>(initialSection);
  const [saved, setSaved] = useState<AccountDemoState>(createDefaultAccountState);
  const [draft, setDraft] = useState<AccountDemoState>(createDefaultAccountState);
  const [phone, setPhone] = useState<PhoneDraft>({ country: "TR", national: "" });
  const [profileErrors, setProfileErrors] = useState<ProfileErrors>({});
  const [darkMode, setDarkMode] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [saveError, setSaveError] = useState("");
  // Hesap durumu tarayıcıdan okunana kadar sayfa iskeleti gösterilir; stilsiz ilk HTML ve boş profil görünmez.
  const [ready, setReady] = useState(false);
  // Hesabım yalnız oturum açmış tarayıcıya açılır; oturum yoksa giriş ekranına dönülür.
  const auth = useAuthStatus();
  useEffect(() => { void syncSubscription(); }, []);
  useEffect(() => { if (auth === "signed-out") window.location.replace(`/giris?next=${encodeURIComponent(window.location.pathname)}`); }, [auth]);

  useEffect(() => {
    const restoredAccount = readAccountState();
    const savedTheme = getStoredQualytiqTheme();
    const synchronizedAccount = restoredAccount.preferences.theme === savedTheme
      ? restoredAccount
      : writeAccountState({ ...restoredAccount, preferences: { ...restoredAccount.preferences, theme: savedTheme } });
    // Zamanlayıcı (rAF değil): sekme arka plandayken de çalışır, yükleme ekranı takılı kalmaz.
    const timer = window.setTimeout(() => { setSaved(synchronizedAccount); setDraft(synchronizedAccount); setPhone(splitPhone(synchronizedAccount.profile.phone)); setReady(true); }, 0);
    void applyQualytiqTheme(savedTheme, { animate: false, persist: false, onCommit: (theme) => setDarkMode(theme === "dark") });
    return () => window.clearTimeout(timer);
  }, []);

  const phoneIntl = phoneValue(phone);
  const dirty = ready && (editableSnapshot(saved) !== editableSnapshot(draft) || phoneIntl !== saved.profile.phone);
  const dirtyRef = useRef(dirty);
  const leaving = useRef(false);
  useEffect(() => { dirtyRef.current = dirty; }, [dirty]);
  // Sunucudaki profil ve tercihler (başka cihazda yapılan değişiklikler) önbelleğin üzerine yazılır; taslak yoksa ekran güncellenir.
  useEffect(() => {
    void pullProfile().then(({ account }) => {
      if (dirtyRef.current) return;
      setSaved(account); setDraft(account); setPhone(splitPhone(account.profile.phone));
    }).catch(() => undefined);
  }, []);

  const commit: Commit = (updater) => {
    // Anında uygulanan değişiklikler (tema gibi) de sunucuya yazılır; ağ hatası yerel tercihi bozmaz.
    setSaved((current) => { const next = writeAccountState(updater(current)); void pushProfile(next).catch(() => undefined); return next; });
    setDraft((current) => updater(current));
  };
  const edit: Edit = (updater) => setDraft((current) => updater(current));

  const discard = () => { setDraft(saved); setPhone(splitPhone(saved.profile.phone)); setProfileErrors({}); };

  const goSection = useCallback((id: AccountSectionKey, href: string) => {
    window.history.pushState(null, "", href);
    setSection(id);
    window.scrollTo({ top: 0 });
  }, []);

  /** Kaydeder; doğrulama hatası varsa profil bölümüne döner, alana odaklanır ve false döner. */
  const save = () => {
    const errors: ProfileErrors = {
      name: draft.profile.name.trim() ? undefined : "Ad soyad boş bırakılamaz.",
      phone: phoneIntl === null ? "Telefon numarası geçerli değil." : undefined,
    };
    setProfileErrors(errors);
    if (errors.name || errors.phone) {
      if (section !== "profile") goSection("profile", "/account");
      window.setTimeout(() => document.getElementById(errors.name ? "account-name" : "account-phone")?.focus(), 60);
      return false;
    }
    const consentsChanged = draft.consents.marketing !== saved.consents.marketing || draft.consents.transfer !== saved.consents.transfer;
    const next: AccountDemoState = {
      ...draft,
      profile: { ...draft.profile, name: draft.profile.name.trim(), phone: phoneIntl ?? "" },
      consents: consentsChanged ? { ...draft.consents, updatedAt: new Date().toISOString() } : draft.consents,
    };
    const written = writeAccountState(addAccountActivity(next, "Hesap ayarları güncellendi", consentsChanged ? "İzinler dahil" : "Hesabım"));
    setSaved(written);
    setDraft(written);
    setPhone(splitPhone(written.profile.phone));
    setSaveError("");
    // Kayıt sunucuya yazılır (lib/customer/profile.ts); başarısızsa taslak geri açılır ve hata gösterilir.
    void pushProfile(written).then((merged) => { setSaved(merged); setDraft(merged); }).catch((failure) => {
      setSaved(saved);
      setSaveError(failure instanceof Error ? failure.message : "Değişiklikler sunucuya kaydedilemedi.");
    });
    return true;
  };

  const sectionRef = useRef(section);
  useEffect(() => { sectionRef.current = section; }, [section]);

  // Kaydetmeden ayrılma: bölüm ve sayfa bağlantıları onay penceresi açar; sekme kapatma/yenileme tarayıcı uyarısı verir.
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => { if (dirtyRef.current && !leaving.current) { event.preventDefault(); event.returnValue = ""; } };
    const onPop = () => {
      const target = window.location.pathname;
      if (dirtyRef.current) {
        window.history.pushState(null, "", accountSections.find((item) => item.id === sectionRef.current)?.href ?? "/account");
        setPendingHref(target);
        return;
      }
      setSection(sectionFromPath(target));
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("popstate", onPop);
    return () => { window.removeEventListener("beforeunload", onBeforeUnload); window.removeEventListener("popstate", onPop); };
  }, []);

  const navigate = (href: string) => {
    const id = sectionFromHref(href);
    if (id) { goSection(id, href); return; }
    leaving.current = true;
    window.location.assign(href);
  };
  const interceptLinks = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (!dirtyRef.current || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = (event.target as HTMLElement).closest<HTMLAnchorElement>("a[href]");
    if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
    const url = new URL(anchor.href, window.location.href);
    if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
    event.preventDefault();
    event.stopPropagation();
    setPendingHref(url.pathname + url.search);
  };

  // Menüden geçiş sayfayı yeniden yüklemez: içerik yerinde değişir, adres ve geçmiş güncellenir (yeni sekme kısayolları korunur).
  const openSection: OpenSection = (event, id, href) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (id === section) return;
    goSection(id, href);
  };

  const setTheme = (theme: "light" | "dark") => {
    if ((theme === "dark") === darkMode) return;
    // Tema önizleme gibidir: anında uygulanır ve saklanır; Kaydet çubuğu açmaz.
    commit((current) => ({ ...current, preferences: { ...current.preferences, theme } }));
    void applyQualytiqTheme(theme, { onCommit: (value) => setDarkMode(value === "dark") });
  };

  const { security } = saved;
  // Puan yalnız bugün yapılabilen adımlardan hesaplanır; iki adımlı doğrulama ve kurtarma kodları "Yakında" olduğu için
  // önerilmez (kullanıcıya yapamayacağı bir adım gösterilmez). Eksik ilk adım adıyla yazılır.
  const securitySteps = [
    { done: security.loginAlerts, todo: "Yeni cihaz uyarısını açın." },
    { done: daysSince(security.passwordChangedAt) < 180, todo: "Şifrenizi yenileyin (180 günden eski)." },
  ];
  const securityScore = securitySteps.filter((step) => step.done).length;
  const securityTotal = securitySteps.length;
  const nextSecurityStep = securitySteps.find((step) => !step.done)?.todo;

  const activeSection = accountSections.find((item) => item.id === section) ?? accountSections[0];
  // Dar ekranda bölüm menüsü yatay kayar; seçili bölüm görünür alana getirilir.
  useEffect(() => { if (ready) document.querySelector<HTMLElement>(`.${styles.sideLinkActive}`)?.scrollIntoView({ block: "nearest", inline: "center" }); }, [section, ready]);

  if (!ready || auth === "signed-out") return <AccountSkeleton />;

  return <SectionNavContext.Provider value={openSection}><div className={cn("account-shell", styles.shell, dirty && styles.shellDirty)} onClickCapture={interceptLinks}>
    {/* Çerçeveli kabuk: panelle aynı menekşe-mürekkep üst bar; içerik yuvarlatılmış kanvas penceresinde. */}
    <header className={styles.bar}>
      <a className={styles.brand} href="/dashboard" aria-label="Qualytiq çalışma alanına git">
        <span className={styles.logo} aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo/primary/svg/primary-white.svg" alt="" width={200} height={200} />
        </span>
      </a>
      <nav className={styles.barNav} aria-label="Hesap ve destek bağlantıları">
        <Button asChild variant="ghost" className={styles.barButton}><a href="/help"><Headset size={17} aria-hidden="true" /><span className={styles.barLabel}>Yardım merkezi</span></a></Button>
        <Button asChild variant="ghost" className={cn(styles.barButton, styles.barPrimary)}><a href="/dashboard"><LayoutDashboard size={17} aria-hidden="true" /><span className={styles.barLabel}>Çalışma alanına dön</span></a></Button>
      </nav>
    </header>

    <div className={styles.window}>
      <aside className={styles.side} aria-label="Hesap bölümleri">
        <p className={styles.sideTitle}>Hesabım</p>
        <nav className={styles.sideNav}>
          {accountSections.map(({ id, label, href, icon: Icon }) => (
            <a href={href} onClick={(event) => openSection(event, id, href)} className={cn(styles.sideLink, section === id && styles.sideLinkActive)} aria-current={section === id ? "page" : undefined} key={id}>
              <span className={styles.sideIcon} aria-hidden="true"><Icon size={17} strokeWidth={1.8} /></span>
              <span>{label}</span>
            </a>
          ))}
        </nav>
        <a href="/account/security" onClick={(event) => openSection(event, "security", "/account/security")} className={cn(styles.scoreCard, securityScore < securityTotal && styles.scoreWarn)}>
          <span className={styles.scoreIcon}>{securityScore < securityTotal ? <AlertTriangle size={16} /> : <ShieldCheck size={16} />}</span>
          <span className={styles.scoreText}>
            <strong>Hesap güvenliği {securityScore}/{securityTotal}</strong>
            <small>{nextSecurityStep ?? "Tüm öneriler tamam."}</small>
            <i className={styles.scoreBar} aria-hidden="true"><b style={{ width: `${(securityScore / securityTotal) * 100}%` }} /></i>
          </span>
        </a>
      </aside>

      <main className={styles.main}>
        {/* Bölüm başlığı (Şirket ayarlarıyla aynı dil): yumuşak menekşe ikon karosu, başlık ve tek cümle. Renkli kimlik bandı kaldırıldı; kimlik Hesap bilgisi kartındadır. */}
        <header className={styles.intro}>
          <h1 id="account-title">{activeSection.label}</h1>
        </header>

        <div className={cn("account-content", styles.content)}>
          {section === "profile" ? <ProfileSection account={draft} edit={edit} commit={commit} phone={phone} setPhone={setPhone} errors={profileErrors} setErrors={setProfileErrors} /> : null}
          {section === "workspaces" ? <WorkspacesSection account={saved} commit={commit} /> : null}
          {section === "support" ? <SupportTicketsSection notify={() => undefined} /> : null}
          {section === "security" ? <SecuritySection account={draft} commit={commit} edit={edit} /> : null}
          {section === "activity" ? <ActivitySection account={saved} /> : null}
          {section === "notifications" ? <NotificationsSection account={draft} edit={edit} /> : null}
          {section === "language" ? <LanguageSection account={draft} edit={edit} /> : null}
          {section === "appearance" ? <AppearanceSection darkMode={darkMode} setTheme={setTheme} /> : null}
          {section === "privacy" ? <PrivacySection account={draft} edit={edit} commit={commit} /> : null}
        </div>
      </main>
    </div>

    <SaveBar open={dirty} message={saveError ? `Kaydedilemedi: ${saveError}` : undefined} onDiscard={() => { setSaveError(""); discard(); }} onSave={() => void save()} />
    <Dialog open={pendingHref !== null} onClose={() => setPendingHref(null)} icon={<AlertTriangle size={20} />} title="Kaydedilmemiş değişiklikler"
      description="Bu sayfadan ayrılırsanız yaptığınız değişiklikler kaybolur."
      footer={<>
        <Button type="button" variant="ghost" onClick={() => setPendingHref(null)}>Sayfada kal</Button>
        <Button type="button" variant="outline" onClick={() => { const href = pendingHref; setPendingHref(null); discard(); if (href) navigate(href); }}>Kaydetmeden çık</Button>
        <Button type="button" onClick={() => { const href = pendingHref; setPendingHref(null); if (save() && href) navigate(href); }}>Kaydet ve devam et</Button>
      </>} />
  </div></SectionNavContext.Provider>;
}

function daysSince(iso: string) {
  const time = Date.parse(iso);
  return Number.isNaN(time) ? 0 : Math.floor((Date.now() - time) / 86_400_000);
}

function formatDate(iso: string, withTime = false) {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric", ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}) });
}

function SectionShell({ id, title, description, icon, children, action }: { id: string; title: string; description: ReactNode; icon: ReactNode; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="account-section" aria-labelledby={`${id}-title`}>
      <header><span className="account-section-icon" aria-hidden="true">{icon}</span><div><h2 id={`${id}-title`}>{title}</h2><p>{description}</p></div>{action ? <div className="account-section-action">{action}</div> : null}</header>
      <div className="account-section-body">{children}</div>
    </section>
  );
}

/** Hata veya başarıyı eylemin hemen yanında gösterir; hata risk tonunda ve role=alert ile duyurulur. */
function InlineFeedback({ id, error, success }: { id?: string; error?: string; success?: ReactNode }) {
  if (error) return <p id={id} className={styles.fieldError} role="alert"><AlertTriangle size={14} aria-hidden="true" />{error}</p>;
  if (success) return <p id={id} className={styles.successNote} role="status"><CircleCheck size={14} aria-hidden="true" />{success}</p>;
  return null;
}

const failureMessage = (failure: unknown, fallback: string) => failure instanceof Error && failure.message ? failure.message : fallback;
const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);

/** Pencere içindeki alan: etiket, alan ve isteğe bağlı ipucu. */
function Field({ id, label, hint, children }: { id: string; label: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return <div><Label htmlFor={id}>{label}</Label>{children}{hint ? <small className="account-field-hint">{hint}</small> : null}</div>;
}

/* ---------------------------------------------------------------- Hesap bilgisi */

/** Bilgi kartı: başlıkta ikon ve başlık, altında isteğe bağlı tek satır açıklama, ardından etiket | değer | eylem satırları. */
function InfoCard({ id, icon, title, description, children }: { id: string; icon: ReactNode; title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <section className="account-info-card" aria-labelledby={`${id}-title`}>
      <header><span aria-hidden="true">{icon}</span><h2 id={`${id}-title`}>{title}</h2></header>
      {description ? <p className="account-info-desc">{description}</p> : null}
      <dl>{children}</dl>
    </section>
  );
}

function InfoRow({ label, value, actions }: { label: ReactNode; value: ReactNode; actions?: ReactNode }) {
  return <div className="account-info-row"><dt>{label}</dt><dd>{value}</dd><div className="account-info-actions">{actions}</div></div>;
}

const EditIcon = ({ label, onClick }: { label: string; onClick: () => void }) => <Button type="button" variant="outline" size="icon" className="account-icon-button" aria-label={label} onClick={onClick}><Pencil size={16} aria-hidden="true" /></Button>;

/** Satır içi düzenleyici: değer hücresinde açılır, Kaydet hemen kalıcıdır; Esc vazgeçer (2026-12-10, kullanıcı kararı: açılır pencere yok). */
function InlineEditor({ onCancel, onSubmit, children, error }: { onCancel: () => void; onSubmit: () => void; children: ReactNode; error?: string }) {
  const form = useRef<HTMLFormElement>(null);
  const cancel = useRef(onCancel);
  useEffect(() => { cancel.current = onCancel; });
  // Açılınca odak ilk alana gider; Esc düzenlemeden çıkar.
  useEffect(() => {
    const node = form.current;
    if (!node) return;
    node.querySelector<HTMLElement>("input, textarea")?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); cancel.current(); } };
    node.addEventListener("keydown", onKey);
    return () => node.removeEventListener("keydown", onKey);
  }, []);
  return (
    <form ref={form} className="account-inline-edit" onSubmit={(event) => { event.preventDefault(); onSubmit(); }}>
      {/* Düğmeler alanın sağında (2026-12-11 · 6, kullanıcı kararı); hata ve sayaç alanın altında. */}
      <div className="account-inline-field">{children}<InlineFeedback error={error} /></div>
      <div className="account-inline-actions"><Button type="button" variant="ghost" size="sm" onClick={onCancel}>Vazgeç</Button><Button type="submit" size="sm">Kaydet</Button></div>
    </form>
  );
}

function InlineField({ label, initial, multiline, maxLength, required, onCancel, onSave }: { label: string; initial: string; multiline?: boolean; maxLength: number; required?: boolean; onCancel: () => void; onSave: (value: string) => void }) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState("");
  const submit = () => { if (required && !value.trim()) { setError(`${label} boş bırakılamaz.`); return; } onSave(value.trim()); };
  return (
    <InlineEditor onCancel={onCancel} onSubmit={submit} error={error}>
      {multiline
        ? <><Textarea aria-label={label} rows={3} maxLength={maxLength} value={value} onChange={(event) => { setValue(event.target.value); setError(""); }} /><small className="account-inline-count">{value.length} / {maxLength}</small></>
        : <Input aria-label={label} maxLength={maxLength} value={value} onChange={(event) => { setValue(event.target.value); setError(""); }} aria-invalid={Boolean(error)} />}
    </InlineEditor>
  );
}

function InlinePhone({ initial, onCancel, onSave }: { initial: PhoneDraft; onCancel: () => void; onSave: (draft: PhoneDraft, intl: string) => void }) {
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState("");
  const submit = () => { const intl = phoneValue(draft); if (intl === null) { setError("Telefon numarası geçerli değil."); return; } onSave(draft, intl); };
  return (
    <InlineEditor onCancel={onCancel} onSubmit={submit} error={error}>
      <PhoneField id="edit-phone" country={draft.country} onCountryChange={(country) => setDraft((current) => ({ ...current, country }))} value={draft.national} onValueChange={(national) => { setDraft((current) => ({ ...current, national })); setError(""); }} />
    </InlineEditor>
  );
}

type ProfileField = "name" | "title" | "bio" | "phone" | null;

function ProfileSection({ account, commit, phone, setPhone }: { account: AccountDemoState; edit: Edit; commit: Commit; phone: PhoneDraft; setPhone: (updater: (current: PhoneDraft) => PhoneDraft) => void; errors: ProfileErrors; setErrors: (updater: (current: ProfileErrors) => ProfileErrors) => void }) {
  const { profile, security } = account;
  const [editing, setEditing] = useState<ProfileField>(null);
  // Her açılışta düzenleyici güncel değerle yeniden kurulur (key).
  const [dialogKey, setDialogKey] = useState(0);
  const [emailOpen, setEmailOpen] = useState(false);
  const [note, setNote] = useState("");
  const twoFactorOn = useSubscription().user?.twoFactor ?? account.preferences.twoFactor;
  const open = (field: ProfileField) => { setDialogKey((value) => value + 1); setNote(""); setEditing(field); };
  const saveField = (field: "name" | "title" | "bio", value: string, label: string) => {
    commit((current) => addAccountActivity({ ...current, profile: { ...current.profile, [field]: value } }, `${label} güncellendi`, "Hesap bilgisi"));
    setEditing(null);
    setNote(`${label} kaydedildi.`);
  };
  const phoneText = profile.phone ? (parsePhoneNumberFromString(profile.phone)?.formatInternational() ?? profile.phone) : "";
  const empty = <span className="account-info-empty">—</span>;

  return <>
    <InfoCard id="profile-details" icon={<UserRound size={20} />} title="Kişisel bilgiler" description="Adınız ve fotoğrafınız ekip üyelerine panelde görünür.">
      <ProfilePhoto name={profile.name} />
      <InfoRow label="Ad soyad" value={editing === "name" ? <InlineField key={dialogKey} label="Ad soyad" initial={profile.name} maxLength={80} required onCancel={() => setEditing(null)} onSave={(value) => saveField("name", value, "Ad soyad")} /> : profile.name || empty} actions={editing === "name" ? null : <EditIcon label="Ad soyadı düzenle" onClick={() => open("name")} />} />
      <InfoRow label="Görev unvanı" value={editing === "title" ? <InlineField key={dialogKey} label="Görev unvanı" initial={profile.title} maxLength={80} onCancel={() => setEditing(null)} onSave={(value) => saveField("title", value, "Görev unvanı")} /> : profile.title || empty} actions={editing === "title" ? null : <EditIcon label="Görev unvanını düzenle" onClick={() => open("title")} />} />
      <InfoRow label="Telefon numarası" value={editing === "phone" ? <InlinePhone key={dialogKey} initial={phone} onCancel={() => setEditing(null)} onSave={(draft, intl) => {
        commit((current) => addAccountActivity({ ...current, profile: { ...current.profile, phone: intl } }, "Telefon numarası güncellendi", "Hesap bilgisi"));
        setPhone(() => draft); setEditing(null); setNote("Telefon numarası kaydedildi.");
      }} /> : phoneText || empty} actions={editing === "phone" ? null : <>
        {profile.phone ? <Button type="button" variant="outline" size="icon" className="account-icon-button" aria-label="Telefon numarasını kaldır" onClick={() => { commit((current) => addAccountActivity({ ...current, profile: { ...current.profile, phone: "" } }, "Telefon numarası kaldırıldı", "Hesap bilgisi")); setPhone(() => ({ country: phone.country, national: "" })); setNote("Telefon numarası kaldırıldı."); }}><Trash2 size={16} aria-hidden="true" /></Button> : null}
        <EditIcon label="Telefon numarasını düzenle" onClick={() => open("phone")} />
      </>} />
      <InfoRow label="Kısa tanıtım" value={editing === "bio" ? <InlineField key={dialogKey} label="Kısa tanıtım" initial={profile.bio} multiline maxLength={160} onCancel={() => setEditing(null)} onSave={(value) => saveField("bio", value, "Kısa tanıtım")} /> : profile.bio ? <span className="account-info-clamp">{profile.bio}</span> : empty} actions={editing === "bio" ? null : <EditIcon label="Kısa tanıtımı düzenle" onClick={() => open("bio")} />} />
    </InfoCard>
    <InlineFeedback success={note || undefined} />

    <InfoCard id="account-settings" icon={<Settings2 size={20} />} title="Hesap ayarları">
      <InfoRow label="E-posta" value={profile.email || empty} actions={<EditIcon label="Giriş e-postasını değiştir" onClick={() => { setDialogKey((value) => value + 1); setNote(""); setEmailOpen(true); }} />} />
      <InfoRow label="Şifre" value={<span className="account-info-muted">Son değiştirme: {formatDate(security.passwordChangedAt)}</span>} actions={<SectionLinkButton id="security" label="Şifreyi Güvenlik bölümünde değiştir" />} />
      <InfoRow label="İki adımlı doğrulama" value={<span className={twoFactorOn ? "account-info-on" : "account-info-off"}>{twoFactorOn ? <CircleCheck size={18} aria-hidden="true" /> : <XCircle size={18} aria-hidden="true" />}{twoFactorOn ? "Açık" : "Kapalı"}</span>} actions={<SectionLinkButton id="security" label="İki adımlı doğrulamayı yönet" />} />
    </InfoCard>

    <EmailDialog key={`email-${dialogKey}`} open={emailOpen} currentEmail={profile.email} twoFactor={twoFactorOn} onClose={() => setEmailOpen(false)} onChanged={(email) => {
      commit((current) => addAccountActivity({ ...current, profile: { ...current.profile, email } }, "Giriş e-postası değiştirildi", email));
      void syncSubscription();
      setEmailOpen(false);
      setNote(`Giriş e-postanız ${email} olarak güncellendi. Bundan sonra bu adresle giriş yapın.`);
    }} />
  </>;
}

/** Başka bir Hesabım bölümüne giden satır eylemi (ok düğmesi). */
function SectionLinkButton({ id, label }: { id: AccountSectionKey; label: string }) {
  const open = useContext(SectionNavContext);
  const href = accountSections.find((item) => item.id === id)?.href ?? "/account";
  return <Button asChild variant="outline" size="icon" className="account-icon-button"><a href={href} aria-label={label} onClick={(event) => open?.(event, id, href)}><ChevronRight size={16} aria-hidden="true" /></a></Button>;
}

/** Görüntüyü ortadan kare kırpar ve 256 px JPEG data URL'sine küçültür (sunucuya ~20–40 KB gider). */
async function toAvatarDataUrl(file: File) {
  if (!file.type.startsWith("image/")) throw new Error("Lütfen bir görsel dosyası seçin (JPEG, PNG veya WebP).");
  if (file.size > 10 * 1024 * 1024) throw new Error("Görsel en fazla 10 MB olabilir.");
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = 256; canvas.height = 256;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Görsel işlenemedi.");
  context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 256, 256);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.86);
}

/** Profil fotoğrafı: varsayılan baş harflerdir; yüklenen fotoğraf sunucuda saklanır ve panelin her yerinde görünür. */
function ProfilePhoto({ name }: { name: string }) {
  const avatar = useSubscription().user?.avatar ?? null;
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const upload = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true); setError("");
    try { await saveAvatar(await toAvatarDataUrl(file)); } catch (failure) { setError(failureMessage(failure, "Fotoğraf yüklenemedi.")); } finally { setBusy(false); if (input.current) input.current.value = ""; }
  };
  const remove = async () => {
    setBusy(true); setError("");
    try { await saveAvatar(null); } catch (failure) { setError(failureMessage(failure, "Fotoğraf kaldırılamadı.")); } finally { setBusy(false); }
  };
  return (
    <InfoRow label="Profil fotoğrafı" value={<span className={styles.photoValue}><SelfAvatar name={name} className={styles.photoPreview} /><small className="account-field-hint">JPEG, PNG veya WebP · kare kırpılır</small><InlineFeedback error={error} /></span>} actions={<>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" id="profile-photo-input" onChange={(event) => void upload(event.target.files?.[0])} />
      {avatar ? <Button type="button" variant="outline" size="icon" className="account-icon-button" aria-label="Fotoğrafı kaldır" onClick={() => void remove()} disabled={busy}><Trash2 size={16} aria-hidden="true" /></Button> : null}
      <Button type="button" variant="outline" size="icon" className="account-icon-button" aria-label={avatar ? "Fotoğrafı değiştir" : "Fotoğraf yükle"} onClick={() => input.current?.click()} disabled={busy} aria-busy={busy || undefined}><Camera size={16} aria-hidden="true" /></Button>
    </>} />
  );
}

function EmailDialog({ open, currentEmail, twoFactor, onClose, onChanged }: { open: boolean; currentEmail: string; twoFactor: boolean; onClose: () => void; onChanged: (email: string) => void }) {
  const [code, setCode] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    const next = email.trim().toLocaleLowerCase("en-US");
    if (!isEmail(next)) { setError("Geçerli bir e-posta adresi girin."); return; }
    if (next === currentEmail.toLocaleLowerCase("en-US")) { setError("Yeni adres mevcut adresinizle aynı."); return; }
    if (!password) { setError("Mevcut şifrenizi girin."); return; }
    if (twoFactor && !code.trim()) { setError("Doğrulayıcı uygulamadaki kodu veya bir kurtarma kodunu girin."); return; }
    setBusy(true);
    setError("");
    try {
      const result = await changeEmail(next, password, code.trim());
      onChanged(result.email);
    } catch (failure) {
      setError(failureMessage(failure, "E-posta değiştirilemedi. Lütfen tekrar deneyin."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onClose={onClose} onSubmit={() => void submit()} icon={<Mail size={20} />} title="Giriş e-postasını değiştir"
      description={<>Şu anki adresiniz <strong>{currentEmail}</strong>. Yeni adres giriş ve hesap bildirimleri için kullanılır.</>}
      footer={<><Button type="button" variant="ghost" onClick={onClose}>Vazgeç</Button><Button type="submit" disabled={busy}>{busy ? "Değiştiriliyor…" : "E-postayı değiştir"}</Button></>}>
      <Field id="email-new" label="Yeni e-posta"><Input id="email-new" type="email" autoComplete="email" value={email} onChange={(event) => { setEmail(event.target.value); setError(""); }} placeholder="ad@sirketiniz.com" /></Field>
      <Field id="email-password" label="Mevcut şifre" hint="Kimliğinizi doğrulamak için gerekir."><Input id="email-password" type="password" autoComplete="current-password" value={password} onChange={(event) => { setPassword(event.target.value); setError(""); }} /></Field>
      {twoFactor ? <Field id="email-code" label="Doğrulama kodu veya kurtarma kodu" hint="İki adımlı doğrulama açık olduğu için gerekir."><Input id="email-code" inputMode="text" autoComplete="one-time-code" maxLength={12} value={code} onChange={(event) => { setCode(event.target.value); setError(""); }} placeholder="123456" /></Field> : null}
      <InlineFeedback error={error} />
    </Dialog>
  );
}

/* ---------------------------------------------------------------- İşletmelerim */

const SECTORS = ["Yeme & içme", "Konaklama", "Perakende", "Sağlık & güzellik", "Hizmet"].map((value) => ({ value, label: value }));

function WorkspacesSection({ account, commit }: { account: AccountDemoState; commit: Commit }) {
  const [workspaceState] = useState(initialWorkspaces);
  const currentWorkspaceId = useCurrentWorkspaceId();
  const [primary] = useWorkspaces();
  const workspaces = workspaceState.map((workspace) => ({ ...workspace, name: workspace.id === primary.id ? primary.name : workspace.name, current: workspace.id === currentWorkspaceId }));
  const [panel, setPanel] = useState<"none" | "create" | "join">("none");
  const [name, setName] = useState("");
  const [sector, setSector] = useState("Yeme & içme");
  const [inviteCode, setInviteCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const [requestNote, setRequestNote] = useState("");
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferEmail, setTransferEmail] = useState("");
  const [transferError, setTransferError] = useState("");
  const [transferBusy, setTransferBusy] = useState(false);
  const [transferNote, setTransferNote] = useState("");
  const owned = workspaces.find((workspace) => workspace.role === "Owner" && workspace.current);

  const openPanel = (next: "create" | "join") => { setPanel(next); setFormError(""); setRequestNote(""); setName(""); setInviteCode(""); };

  /* Yeni işletme ve davet koduyla katılım sunucuda henüz kendiliğinden yapılamaz;
     istek destek talebi olarak iletilir ve ekip işlemi tamamlar. Sahte kayıt eklenmez. */
  const requestWorkspace = async () => {
    const joining = panel === "join";
    if (joining ? !parseInviteCode(inviteCode) : !name.trim()) {
      setFormError(joining ? "Yöneticinizin paylaştığı davet bağlantısını veya kodunu olduğu gibi yapıştırın." : "İşletme adını yazın.");
      document.getElementById(joining ? "workspace-invite" : "workspace-name")?.focus();
      return;
    }
    setBusy(true);
    setFormError("");
    try {
      await createTicket(joining
        ? { subject: "Davet koduyla işletmeye katılma", category: "account", priority: "normal", body: `Davet kodu: ${parseInviteCode(inviteCode)}` }
        : { subject: `Yeni işletme oluşturma: ${name.trim()}`, category: "account", priority: "normal", body: `İşletme adı: ${name.trim()}\nSektör: ${sector}` });
      commit((current) => addAccountActivity(current, joining ? "İşletmeye katılma talebi iletildi" : "Yeni işletme talebi iletildi", joining ? "Davet kodu" : name.trim()));
      setRequestNote(joining ? "Katılma talebiniz alındı. İşlem tamamlanınca işletme bu listede görünür." : `${name.trim()} için oluşturma talebiniz alındı. İşletme hazır olduğunda bu listede görünür.`);
      setPanel("none");
    } catch (failure) {
      setFormError(failureMessage(failure, "Talep gönderilemedi. Lütfen tekrar deneyin."));
    } finally {
      setBusy(false);
    }
  };

  /* Sahiplik devri sunucuda henüz kendiliğinden yapılamaz; devir talebi destek ekibine iletilir. */
  const requestTransfer = async () => {
    const email = transferEmail.trim().toLocaleLowerCase("tr-TR");
    if (!isEmail(email) || email === account.profile.email.toLocaleLowerCase("tr-TR")) {
      setTransferError("Farklı ve geçerli bir iş e-postası girin.");
      document.getElementById("transfer-email")?.focus();
      return;
    }
    setTransferBusy(true);
    setTransferError("");
    try {
      await createTicket({ subject: `Sahiplik devri: ${owned?.name ?? "işletme"}`, category: "account", priority: "normal", body: `${owned?.name ?? "İşletme"} sahipliğinin ${email} adresine devredilmesini talep ediyorum.` });
      commit((current) => addAccountActivity(current, "Sahiplik devri talebi iletildi", email));
      setTransferNote(`Devir talebiniz alındı. Ekip ${email} ile doğrulama yapana kadar sahip sizsiniz.`);
      setTransferOpen(false);
      setTransferEmail("");
    } catch (failure) {
      setTransferError(failureMessage(failure, "Talep gönderilemedi. Lütfen tekrar deneyin."));
    } finally {
      setTransferBusy(false);
    }
  };

  return <>
    <SectionShell id="workspaces" title="Çalıştığınız işletmeler" description="Kişisel hesabınız birden fazla işletmede çalışabilir. İşletme ayarları, ekip ve abonelik her işletmenin kendisine aittir." icon={<Users size={19} />}>
      <div className="account-workspace-list">{workspaces.map((workspace) => (
        <div className="account-workspace-row" key={workspace.id}>
          <span className="account-org-mark">{workspace.name.slice(0, 1)}</span>
          <div><strong>{workspace.name}</strong><p>{workspace.role} · {workspace.scope} · {workspace.members} üye · {workspace.branches} şube</p></div>
          {workspace.current ? <span className="account-current-badge">Geçerli işletme</span> : <Button type="button" variant="outline" onClick={() => writeCurrentWorkspaceId(workspace.id)}>Geçiş yap</Button>}
          {workspace.current ? <Button asChild variant="ghost"><a href="/dashboard/settings">Şirket ayarları <ChevronRight size={16} aria-hidden="true" /></a></Button>
            : workspace.role === "Owner" ? <span /> : <Button type="button" variant="ghost" disabled title="İşletmeden ayrılma yakında; şimdilik işletme yöneticinizden sizi çıkarmasını isteyin."><LogOut size={16} aria-hidden="true" />Ayrıl · Yakında</Button>}
        </div>
      ))}</div>
      <div className="account-workspace-actions"><Button type="button" variant="outline" onClick={() => openPanel("create")}><Store size={17} aria-hidden="true" />Yeni işletme talebi</Button><Button type="button" variant="outline" onClick={() => openPanel("join")}><KeyRound size={17} aria-hidden="true" />Davet koduyla katılma talebi</Button></div>
      <InlineFeedback success={requestNote ? <>{requestNote} Durumu <SectionLink id="support">Destek taleplerim</SectionLink>’den izleyebilirsiniz.</> : undefined} />
    </SectionShell>

    <Dialog open={panel !== "none"} onClose={() => setPanel("none")} onSubmit={() => void requestWorkspace()}
      icon={panel === "join" ? <KeyRound size={20} /> : <Store size={20} />}
      title={panel === "join" ? "Davet koduyla katıl" : "Yeni işletme talebi"}
      description={panel === "join" ? "Katılım talep olarak iletilir; rolünüz ve şube kapsamınız daveti gönderen yönetici tarafından belirlenir." : "Talebiniz destek ekibine iletilir. İşletme hazırlanınca sahibi siz olursunuz ve Free Trial ile başlar."}
      footer={<><Button type="button" variant="ghost" onClick={() => setPanel("none")}>Vazgeç</Button><Button type="submit" disabled={busy}>{busy ? "Gönderiliyor…" : "Talebi gönder"}</Button></>}>
      {panel === "join"
        ? <Field id="workspace-invite" label="Davet kodu veya bağlantısı" hint="Yöneticinizin paylaştığı bağlantıyı veya sonundaki kodu olduğu gibi yapıştırın."><Input id="workspace-invite" value={inviteCode} onChange={(event) => { setInviteCode(event.target.value); setFormError(""); }} placeholder={INVITE_PLACEHOLDER} autoComplete="off" spellCheck={false} aria-invalid={Boolean(formError)} /></Field>
        : <>
          <Field id="workspace-name" label="İşletme adı"><Input id="workspace-name" value={name} onChange={(event) => { setName(event.target.value); setFormError(""); }} placeholder="Örn. Kadıköy Kahve Evi" aria-invalid={Boolean(formError)} /></Field>
          <div><Label>Sektör</Label><UnifiedSelect value={sector} onValueChange={setSector} ariaLabel="Sektör" options={SECTORS} className={styles.fullSelect} /></div>
        </>}
      <InlineFeedback error={formError} />
    </Dialog>

    <SectionShell id="invitations" title="Bekleyen davetler" description="Size gönderilen davetler süreli ve yalnız ilgili işletme için geçerlidir." icon={<Mail size={19} />}>
      {/* Davetler hesaba listelenmez; yöneticinin paylaştığı tek kullanımlık bağlantıyla açılır. Uydurma davet satırı gösterilmez. */}
      <p className={styles.empty}>Davetler, yöneticinizin paylaştığı bağlantıyla açılır. Bağlantınız varsa açın ya da yukarıdan davet koduyla katılma talebi gönderin.</p>
    </SectionShell>

    {owned ? <SectionShell id="ownership" title="İşletme sahipliği" description={`${owned.name} işletmesinin sahibisiniz. Sahip; abonelik, faturalandırma ve işletmeyi silme yetkisine sahip tek kişidir.`} icon={<KeyRound size={19} />}>
      <div className="account-setting-list"><div><span><Users size={18} /></span><div><strong>Sahipliği devret</strong><p>Devir talep olarak destek ekibine iletilir; tamamlandığında rolünüz Admin olur.</p></div><Button type="button" variant="outline" onClick={() => { setTransferOpen(true); setTransferError(""); setTransferNote(""); }}>Devir talebi</Button></div></div>
      <InlineFeedback success={transferNote ? <>{transferNote} Durumu <SectionLink id="support">Destek taleplerim</SectionLink>’den izleyebilirsiniz.</> : undefined} />
    </SectionShell> : null}
    <Dialog open={transferOpen} onClose={() => setTransferOpen(false)} onSubmit={() => void requestTransfer()} icon={<Users size={20} />} title="Sahipliği devret"
      description={`${owned?.name ?? "İşletme"} sahipliği, ekip yeni sahibin kimliğini doğruladıktan sonra devredilir. O zamana kadar sahip sizsiniz.`}
      footer={<><Button type="button" variant="ghost" onClick={() => setTransferOpen(false)}>Vazgeç</Button><Button type="submit" disabled={transferBusy}>{transferBusy ? "Gönderiliyor…" : "Devir talebini gönder"}</Button></>}>
      <Field id="transfer-email" label="Yeni sahibin iş e-postası" hint="Kişi işletmede ekip üyesi olmalıdır."><Input id="transfer-email" type="email" value={transferEmail} onChange={(event) => { setTransferEmail(event.target.value); setTransferError(""); }} placeholder="yeni.sahip@sirket.com" aria-invalid={Boolean(transferError)} /></Field>
      <InlineFeedback error={transferError} />
    </Dialog>
  </>;
}

/* ---------------------------------------------------------------- Güvenlik */

const PROVIDERS = [
  { key: "google", label: "Google" },
  { key: "linkedin", label: "LinkedIn" },
  { key: "apple", label: "Apple" },
] as const;

function PasswordDialog({ open, onClose, onChanged }: { open: boolean; onClose: () => void; onChanged: () => void }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [nextPassword, setNextPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const strength = checkPassword(nextPassword);
  // Şifresi hiç olmayan hesap (eski kayıt/giriş bağlantısı) mevcut şifre olmadan şifre belirler.
  const hasPassword = useSubscription().user?.hasPassword !== false;
  const mismatch = confirmPassword.length > 0 && confirmPassword !== nextPassword;
  const canSave = (currentPassword.length > 0 || !hasPassword) && strength.valid && nextPassword === confirmPassword && nextPassword !== currentPassword && !saving;
  const submit = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      await changePassword(currentPassword, nextPassword);
      void syncSubscription();
      onChanged();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Şifre güncellenemedi.");
    } finally {
      setSaving(false);
    }
  };
  return (
    <Dialog open={open} onClose={onClose} onSubmit={() => void submit()} icon={<KeyRound size={20} />} title={hasPassword ? "Şifreyi değiştir" : "Şifre belirle"}
      description="Şifre değişince bu tarayıcı dışındaki oturumlar kapanır."
      footer={<><Button type="button" variant="ghost" onClick={onClose}>Vazgeç</Button><Button type="submit" disabled={!canSave}>{saving ? "Güncelleniyor…" : "Şifreyi güncelle"}</Button></>}>
      {hasPassword ? <Field id="pw-current" label="Mevcut şifre"><Input id="pw-current" type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => { setCurrentPassword(event.target.value); setError(""); }} /></Field> : null}
      <Field id="pw-new" label="Yeni şifre"><Input id="pw-new" type="password" autoComplete="new-password" value={nextPassword} onChange={(event) => setNextPassword(event.target.value)} aria-describedby="pw-rules" /></Field>
      <div className={styles.strength} aria-hidden="true">{strength.rules.map((rule, index) => <i key={rule.id} className={index < strength.passed ? styles[`strength${strength.passed}`] : undefined} />)}</div>
      <ul id="pw-rules" className={styles.rules}>{strength.rules.map((rule) => <li key={rule.id} className={rule.ok ? styles.ruleOk : undefined}>{rule.ok ? <Check size={13} aria-hidden="true" /> : <Minus size={13} aria-hidden="true" />}<span className="sr-only">{rule.ok ? "Karşılandı: " : "Eksik: "}</span>{rule.label}</li>)}</ul>
      <Field id="pw-confirm" label="Yeni şifre (tekrar)"><Input id="pw-confirm" type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} aria-invalid={mismatch} /></Field>
      <InlineFeedback error={mismatch ? "Yeni şifreler eşleşmiyor." : error} />
    </Dialog>
  );
}

/** Kurtarma kodları: bir kez gösterilir; kopyalanır veya metin dosyası olarak indirilir. */
function RecoveryCodes({ codes }: { codes: string[] }) {
  const [copied, setCopied] = useState(false);
  const download = () => {
    const url = URL.createObjectURL(new Blob([`Qualytiq kurtarma kodları\n${codes.join("\n")}\n`], { type: "text/plain" }));
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = "qualytiq-kurtarma-kodlari.txt"; anchor.click();
    URL.revokeObjectURL(url);
  };
  return <div className={styles.recovery}>
    <p>Telefonunuza erişemezseniz bu kodlardan biriyle giriş yaparsınız. Her kod bir kez kullanılır; güvenli bir yerde saklayın, bu ekran kapanınca tekrar gösterilmez.</p>
    <ul aria-label="Kurtarma kodları">{codes.map((code) => <li key={code} className="mono">{code}</li>)}</ul>
    <div className={styles.recoveryActions}>
      <Button type="button" variant="outline" onClick={() => void navigator.clipboard.writeText(codes.join("\n")).then(() => setCopied(true))}>{copied ? <Check size={16} aria-hidden="true" /> : null}{copied ? "Kopyalandı" : "Kopyala"}</Button>
      <Button type="button" variant="outline" onClick={download}><Download size={16} aria-hidden="true" />İndir</Button>
    </div>
  </div>;
}

/** İki adımlı doğrulama: şifre → QR/anahtar → 6 haneli kod → kurtarma kodları (lib/customer/profile.ts). */
function TwoFactorDialog({ mode, open, onClose, onDone }: { mode: "enable" | "disable" | "recovery"; open: boolean; onClose: () => void; onDone: (enabled: boolean) => void }) {
  const [step, setStep] = useState<"password" | "scan" | "codes">("password");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [codes, setCodes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const hasPassword = useSubscription().user?.hasPassword !== false;
  const run = async (task: () => Promise<void>) => {
    setBusy(true); setError("");
    try { await task(); } catch (failure) { setError(failureMessage(failure, "İşlem tamamlanamadı.")); } finally { setBusy(false); }
  };
  const submit = () => void run(async () => {
    if (step === "password") {
      if (mode === "disable") { await twoFactorDisable(password, code.trim()); onDone(false); return; }
      if (mode === "recovery") { setCodes((await regenerateRecoveryCodes(password, code.trim())).recoveryCodes); setStep("codes"); return; }
      setSetup(await twoFactorSetup(password)); setStep("scan"); return;
    }
    if (step === "scan") { setCodes((await twoFactorEnable(code.trim())).recoveryCodes); setStep("codes"); return; }
    onDone(mode !== "disable");
  });
  const qr = setup ? renderSVG(setup.uri, { border: 1, pixelSize: 6, ecc: "M" }) : "";
  const title = mode === "disable" ? "İki adımlı doğrulamayı kapat" : mode === "recovery" ? "Yeni kurtarma kodları" : "İki adımlı doğrulamayı aç";
  const primary = step === "codes" ? "Tamam" : step === "scan" ? "Doğrula ve aç" : mode === "disable" ? "Kapat" : "Devam";
  const canSubmit = !busy && (step === "codes" || (step === "scan" ? code.replace(/\s+/g, "").length === 6 : (password.length > 0 || !hasPassword) && ((mode !== "disable" && mode !== "recovery") || code.trim().length >= 6)));
  return (
    <Dialog open={open} tone={mode === "disable" ? "danger" : undefined} onClose={onClose} onSubmit={submit} icon={<Smartphone size={20} />} title={title}
      description={step === "scan" ? "Google Authenticator, Microsoft Authenticator veya 1Password gibi bir uygulamayla QR kodu tarayın, ardından uygulamanın gösterdiği 6 haneli kodu girin." : step === "codes" ? "İki adımlı doğrulama açık. Bundan sonra girişte uygulamadaki kod istenir." : mode === "disable" || mode === "recovery" ? "Devam etmek için şifrenizi ve doğrulayıcı uygulamadaki güncel kodu girin." : "Devam etmek için şifrenizi girin."}
      footer={<>{step !== "codes" ? <Button type="button" variant="ghost" onClick={onClose}>Vazgeç</Button> : null}<Button type="submit" variant={mode === "disable" ? "destructive" : "default"} disabled={!canSubmit}>{busy ? "Bekleyin…" : primary}</Button></>}>
      {step === "password" && hasPassword ? <Field id="tfa-password" label="Şifre"><Input id="tfa-password" type="password" autoComplete="current-password" value={password} onChange={(event) => { setPassword(event.target.value); setError(""); }} /></Field> : null}
      {/* Kapatma şifreyle birlikte doğrulayıcı kodu veya bir kurtarma kodu ister. */}
      {step === "password" && (mode === "disable" || mode === "recovery") ? <Field id="tfa-disable-code" label="Doğrulama kodu veya kurtarma kodu"><Input id="tfa-disable-code" inputMode="text" autoComplete="one-time-code" maxLength={12} value={code} onChange={(event) => { setCode(event.target.value); setError(""); }} placeholder="123456" /></Field> : null}
      {step === "scan" && setup ? <>
        {/* QR yalnız bu pencerede, tarayıcıda üretilir; sır sunucuda şifreli saklanır. */}
        <div className={styles.qr} role="img" aria-label="Doğrulayıcı uygulama için QR kod" dangerouslySetInnerHTML={{ __html: qr }} />
        <p className={styles.inlineHint}>QR okutamıyorsanız anahtarı elle girin: <span className="mono">{setup.secret.replace(/(.{4})/g, "$1 ").trim()}</span></p>
        <Field id="tfa-code" label="Doğrulama kodu"><Input id="tfa-code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} onChange={(event) => { setCode(event.target.value); setError(""); }} placeholder="123456" /></Field>
      </> : null}
      {step === "codes" ? <RecoveryCodes codes={codes} /> : null}
      <InlineFeedback error={error} />
    </Dialog>
  );
}

function SecuritySection({ account, commit, edit }: { account: AccountDemoState; commit: Commit; edit: Edit }) {
  const { security } = account;
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwordKey, setPasswordKey] = useState(0);
  const [passwordNote, setPasswordNote] = useState("");
  const [sessions, setSessions] = useState<CustomerSession[] | null>(null);
  const [sessionsError, setSessionsError] = useState("");
  const [revokeError, setRevokeError] = useState("");
  const [revoking, setRevoking] = useState<string | null>(null);
  const loadSessions = () => listSessions()
    .then((result) => { setSessions(result.sessions); setSessionsError(""); })
    .catch((failure: unknown) => setSessionsError(failureMessage(failure, "Oturumlar yüklenemedi.")));
  useEffect(() => { void loadSessions(); }, []);
  const revoke = async (id?: string) => {
    setRevoking(id ?? "others");
    setRevokeError("");
    try {
      await revokeSessions(id);
      commit((current) => addAccountActivity(current, id ? "Oturum sonlandırıldı" : "Diğer oturumlar sonlandırıldı", "Güvenlik · Bu cihaz"));
    } catch (failure) {
      setRevokeError(failureMessage(failure, "Oturum sonlandırılamadı. Lütfen tekrar deneyin."));
    } finally {
      setRevoking(null);
      void loadSessions();
    }
  };
  const passwordAge = daysSince(security.passwordChangedAt);
  const twoFactorOn = useSubscription().user?.twoFactor ?? account.preferences.twoFactor;
  const [factorOpen, setFactorOpen] = useState(false);
  const [factorMode, setFactorMode] = useState<"enable" | "disable" | "recovery">("enable");
  const [factorKey, setFactorKey] = useState(0);
  const [factorNote, setFactorNote] = useState("");
  const openFactor = (mode: "enable" | "disable" | "recovery") => { setFactorMode(mode); setFactorKey((value) => value + 1); setFactorNote(""); setFactorOpen(true); };

  return <>
    <SectionShell id="security" title="Giriş ve doğrulama" description="Şifrenizi ve giriş uyarılarını yönetin." icon={<ShieldCheck size={19} />}>
      <div className="account-setting-list">
        <div><span><KeyRound size={18} /></span><div><strong>Şifre</strong><p>Son değiştirme: {formatDate(security.passwordChangedAt)}{passwordAge >= 180 ? " · yenilemeniz önerilir" : ""}</p></div><Button type="button" variant="outline" onClick={() => { setPasswordKey((value) => value + 1); setPasswordOpen(true); setPasswordNote(""); }}>Şifreyi değiştir</Button></div>
        <div><span><Smartphone size={18} /></span><div><strong>İki adımlı doğrulama</strong><p>{twoFactorOn ? "Açık · girişte doğrulayıcı uygulamadaki kod istenir." : "Girişte şifrenin yanında doğrulayıcı uygulamadaki 6 haneli kod istenir."}</p></div>
          {twoFactorOn
            ? <div className={styles.inlineActions}><Button type="button" variant="ghost" onClick={() => openFactor("recovery")}>Kurtarma kodları</Button><Button type="button" variant="outline" onClick={() => openFactor("disable")}>Kapat</Button></div>
            : <Button type="button" variant="outline" onClick={() => openFactor("enable")}>Aç</Button>}
        </div>
        <div><span><Bell size={18} /></span><div><strong>Yeni cihaz girişinde e-posta</strong><p>Hesabınıza daha önce kullanılmamış bir tarayıcıdan giriş yapılınca e-posta gönderilir.</p></div><Switch checked={security.loginAlerts} label="Yeni cihaz girişinde e-posta" onCheckedChange={() => edit((current) => ({ ...current, security: { ...current.security, loginAlerts: !current.security.loginAlerts } }))} /></div>
      </div>
      <InlineFeedback success={passwordNote || factorNote || undefined} />
    </SectionShell>
    <TwoFactorDialog key={`factor-${factorKey}`} mode={factorMode} open={factorOpen} onClose={() => setFactorOpen(false)} onDone={(enabled) => {
      setFactorOpen(false);
      setFactorNote(factorMode === "recovery" ? "Yeni kurtarma kodları oluşturuldu; eski kodlar artık geçersiz." : enabled ? "İki adımlı doğrulama açıldı." : "İki adımlı doğrulama kapatıldı.");
      commit((current) => ({ ...current, preferences: { ...current.preferences, twoFactor: enabled } }));
      void syncSubscription();
    }} />
    <PasswordDialog key={`password-${passwordKey}`} open={passwordOpen} onClose={() => setPasswordOpen(false)} onChanged={() => {
      commit((current) => addAccountActivity({ ...current, security: { ...current.security, passwordChangedAt: new Date().toISOString() } }, "Şifre güncellendi", "Güvenlik · Bu cihaz"));
      setPasswordOpen(false);
      setPasswordNote("Şifreniz güncellendi. Diğer cihazlardaki oturumlar kapatıldı.");
    }} />

    <SectionShell id="linked" title="Bağlı giriş yöntemleri" description="Kayıtta kullandığınız sosyal girişleri yönetin. Şifreniz her zaman bir giriş yöntemi olarak kalır." icon={<Globe2 size={19} />}>
      <div className="account-setting-list">{PROVIDERS.map((provider) => (
        <div key={provider.key}><span className={styles.providerMark}><SocialMark provider={provider.key} /></span><div><strong>{provider.label}</strong><p>{provider.key === "google" ? "Etkin · Google hesabınızın e-postası bu hesabın e-postasıyla aynıysa giriş ekranında Google ile giriş yapabilirsiniz" : "Yakında · şimdilik e-posta ve şifreyle giriş yapılır"}</p></div>{provider.key === "google" ? <Chip tone="success" dot>Etkin</Chip> : <Button type="button" variant="outline" disabled>Bağla</Button>}</div>
      ))}</div>
      <p className={styles.inlineHint}><CircleCheck size={14} aria-hidden="true" />Etkin giriş yöntemleri: e-posta ve şifre, Google.</p>
    </SectionShell>

    <SectionShell id="sessions" title="Açık oturumlar" description="Hesabınıza bağlı tarayıcılar. Tanımadığınız oturumu sonlandırın; şifre değişince diğer oturumlar otomatik kapanır." icon={<Laptop size={19} />} action={<Button type="button" variant="outline" disabled={!sessions || sessions.every((session) => session.current) || revoking !== null} onClick={() => void revoke()}>{revoking === "others" ? "Kapatılıyor…" : "Diğerlerini kapat"}</Button>}>
      <div className="account-session-list">{sessions?.length ? sessions.map((session) => <article key={session.id}><span><Laptop size={18} /></span><div><strong>{session.current ? "Bu tarayıcı" : "Tarayıcı oturumu"}</strong><p>{session.method} · açılış {formatDate(session.createdAt)} · son etkinlik {formatDate(session.lastSeenAt)}</p></div>{session.current ? <span className="account-safe-label"><i /> Bu cihaz</span> : <Button type="button" variant="ghost" disabled={revoking !== null} onClick={() => void revoke(session.id)}>{revoking === session.id ? "Sonlandırılıyor…" : "Sonlandır"}</Button>}</article>) : sessionsError ? null : sessions ? <p className={styles.empty}>Açık oturum bulunamadı.</p> : <p className={styles.inlineHint} role="status">Oturumlar yükleniyor…</p>}</div>
      <InlineFeedback error={revokeError || sessionsError} />
      {sessionsError ? <Button type="button" variant="outline" onClick={() => void loadSessions()}>Tekrar dene</Button> : null}
    </SectionShell>
  </>;
}

/* ---------------------------------------------------------------- Etkinlik */

type ActivityKind = "login" | "security" | "account";
function activityKind(title: string): ActivityKind {
  const value = title.toLocaleLowerCase("tr-TR");
  if (/giriş|oturum/.test(value)) return "login";
  if (/şifre|doğrulama|kurtarma|güvenlik|bağlan|cihaz/.test(value)) return "security";
  return "account";
}
const kindLabel: Record<ActivityKind, string> = { login: "Giriş", security: "Güvenlik", account: "Hesap" };

function ActivitySection({ account }: { account: AccountDemoState }) {
  const [filter, setFilter] = useState<"all" | ActivityKind>("all");
  const items = account.activities.filter((item) => filter === "all" || activityKind(item.title) === filter);
  const map = new Map<string, typeof items>();
  for (const item of items) map.set(formatDate(item.createdAt), [...(map.get(formatDate(item.createdAt)) ?? []), item]);
  const groups = Array.from(map.entries());
  return (
    <SectionShell id="activity" title="Son işlemler" description="Bu tarayıcıda yapılan son giriş, güvenlik ve profil işlemleri; kayıtlar yalnız bu tarayıcıda tutulur. İşletme genelindeki kayıtlar Denetim kayıtları'ndadır." icon={<Activity size={19} />}>
      <SegmentedControl value={filter} onValueChange={setFilter} ariaLabel="Etkinlik türü" className={styles.filterSegment} options={[{ value: "all", label: "Tümü" }, { value: "login", label: "Giriş" }, { value: "security", label: "Güvenlik" }, { value: "account", label: "Hesap" }]} />
      {groups.length ? groups.map(([day, list]) => (
        <div key={day} className={styles.activityGroup}>
          <h3>{day}</h3>
          <div className="account-setting-list">{list.map((item) => <div key={item.id}><span>{activityKind(item.title) === "login" ? <Laptop size={18} /> : activityKind(item.title) === "security" ? <ShieldCheck size={18} /> : <UserRound size={18} />}</span><div><strong>{item.title}</strong><p>{item.detail} · {new Date(item.createdAt).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}</p></div><span className={styles.kindTag}>{kindLabel[activityKind(item.title)]}</span></div>)}</div>
        </div>
      )) : <p className={styles.empty}>Bu türde etkinlik yok.</p>}
      <p className={styles.inlineHint}><AlertTriangle size={14} aria-hidden="true" />Tanımadığınız bir işlem mi var? <SectionLink id="security">Şifrenizi değiştirin ve diğer oturumları kapatın.</SectionLink></p>
    </SectionShell>
  );
}

/* ---------------------------------------------------------------- Bildirimler */

const NOTIFY_ROWS: { key: AccountNotificationCategory; label: string; description: string; locked?: boolean }[] = [
  { key: "reviews", label: "Yorumlar ve riskler", description: "Yeni, düşük puanlı ve riskli yorumlar" },
  { key: "ai", label: "AI yanıtları", description: "Hazır, reddedilen veya onay bekleyen taslaklar" },
  { key: "publishing", label: "Yanıt yayını", description: "Yayınlanan ve yayınlanamayan yanıtlar" },
  { key: "integration", label: "Entegrasyonlar", description: "Bağlantı ve senkronizasyon hataları" },
  { key: "billing", label: "Abonelik", description: "Kullanım limiti, ödeme ve yenileme (Owner)" },
  { key: "team", label: "Ekip", description: "Davetler ve rol değişiklikleri" },
  { key: "reports", label: "Raporlar", description: "Hazırlanan ve paylaşılan raporlar" },
  { key: "security", label: "Güvenlik", description: "Yeni cihaz, başarısız giriş · uygulama içi kapatılamaz", locked: true },
];
const CHANNELS = ["Uygulama içi", "E-posta", "Push"] as const;
// Push gönderimi henüz bağlı değil: sütun "Yakında" etiketiyle kapalıdır.
const PUSH_CHANNEL = 2;

function NotificationsSection({ account, edit }: { account: AccountDemoState; edit: Edit }) {
  const { notifications } = account;
  const [permission, setPermission] = useState<string>("default");
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setPermission(typeof Notification === "undefined" ? "unsupported" : Notification.permission));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const flip = (key: AccountNotificationCategory, channel: number) => {
    if ((key === "security" && channel === 0) || channel === PUSH_CHANNEL) return;
    edit((current) => {
      const row = [...current.notifications.channels[key]] as [boolean, boolean, boolean];
      row[channel] = !row[channel];
      const next = { ...current, notifications: { ...current.notifications, channels: { ...current.notifications.channels, [key]: row } } };
      return key === "reviews" && channel === 1 ? { ...next, preferences: { ...next.preferences, riskAlerts: row[1] } } : next;
    });
  };
  const setQuiet = (patch: Partial<AccountDemoState["notifications"]["quietHours"]>) => edit((current) => ({ ...current, notifications: { ...current.notifications, quietHours: { ...current.notifications.quietHours, ...patch } } }));

  return <>
    <SectionShell id="notifications" title="Kişisel bildirimler" description={<>Hangi olayların size hangi kanaldan ulaşacağını seçin. Ekip varsayılanları <a href="/dashboard/settings?tab=notifications">Şirket ayarları</a>’ndadır; burada yalnız kendiniz için daraltırsınız. Tercihleriniz şimdilik yalnız bu tarayıcıda saklanır.</>} icon={<Bell size={19} />}>
      <div className={styles.matrixScroll}>
        <table className={styles.matrix}>
          <caption className="sr-only">Kişisel bildirim kanalları</caption>
          <thead><tr><th scope="col">Olay</th>{CHANNELS.map((channel, index) => <th scope="col" key={channel}>{channel}{index === PUSH_CHANNEL ? <small className={styles.soon}>Yakında</small> : null}</th>)}</tr></thead>
          <tbody>{NOTIFY_ROWS.map((row) => (
            <tr key={row.key}>
              <th scope="row"><strong>{row.label}</strong><small>{row.description}</small></th>
              {CHANNELS.map((channel, index) => {
                const push = index === PUSH_CHANNEL;
                const on = !push && notifications.channels[row.key][index];
                const locked = (row.locked && index === 0) || push;
                return <td key={channel}><Checkbox checked={on} disabled={locked} aria-label={`${row.label} · ${channel}${push ? " (yakında)" : ""}`} onCheckedChange={() => flip(row.key, index)} /></td>;
              })}
            </tr>
          ))}</tbody>
        </table>
      </div>
      <div className="account-setting-list">
        <div><span><Smartphone size={18} /></span><div><strong>Tarayıcı push izni</strong><p>{permission === "granted" ? "İzin verildi · bu tarayıcı" : permission === "denied" ? "Engellendi · tarayıcı ayarlarından açın" : permission === "unsupported" ? "Bu tarayıcı push bildirimlerini desteklemiyor" : "Push kanalı açıldığında bu tarayıcıdan izin istenir"}</p></div>{permission === "default" ? <Button type="button" variant="outline" disabled>İzin ver</Button> : <span className={styles.kindTag}>{permission === "granted" ? "Açık" : permission === "denied" ? "Engelli" : "Yok"}</span>}</div>
      </div>
    </SectionShell>

    <SectionShell id="digest" title="Özet ve sessiz saatler" description="Toplu özetler e-postayla gelir; sessiz saatlerde kritik olmayan bildirimler ertelenir." icon={<Clock3 size={19} />}>
      <div className="account-setting-list">
        <div><span><Mail size={18} /></span><div><strong>İtibar özeti e-postası</strong><p>{notifications.digest === "daily" ? "Her sabah son 24 saatin özeti" : notifications.digest === "weekly" ? "Her pazartesi haftanın özeti" : "Özet gönderilmez"}</p></div><SegmentedControl value={notifications.digest} onValueChange={(digest) => edit((current) => ({ ...current, notifications: { ...current.notifications, digest }, preferences: { ...current.preferences, weeklyReport: digest === "weekly" } }))} ariaLabel="Özet sıklığı" className={styles.methodSegment} options={[{ value: "off", label: "Kapalı" }, { value: "daily", label: "Günlük" }, { value: "weekly", label: "Haftalık" }]} /></div>
        <div><span><Moon size={18} /></span><div><strong>Sessiz saatler</strong><p>Kritik ve acil güvenlik uyarıları bu aralıkta da iletilir.</p></div><Switch checked={notifications.quietHours.enabled} label="Sessiz saatler" onCheckedChange={() => setQuiet({ enabled: !notifications.quietHours.enabled })} /></div>
      </div>
      {notifications.quietHours.enabled ? <div className={styles.timeRow}><Label htmlFor="quiet-from">Başlangıç</Label><Input id="quiet-from" type="time" value={notifications.quietHours.from} onChange={(event) => setQuiet({ from: event.target.value })} /><Label htmlFor="quiet-to">Bitiş</Label><Input id="quiet-to" type="time" value={notifications.quietHours.to} onChange={(event) => setQuiet({ to: event.target.value })} /><small className="account-field-hint">Saat dilimi: {account.preferences.timeZone}</small></div> : null}
    </SectionShell>
  </>;
}

/* ---------------------------------------------------------------- Dil ve bölge */

function LanguageSection({ account, edit }: { account: AccountDemoState; edit: Edit }) {
  const { preferences } = account;
  const setPreference = (patch: Partial<AccountDemoState["preferences"]>) => edit((current) => ({ ...current, preferences: { ...current.preferences, ...patch } }));
  const today = new Date();
  const [dd, mm, yyyy] = [String(today.getDate()).padStart(2, "0"), String(today.getMonth() + 1).padStart(2, "0"), String(today.getFullYear())];
  const sampleDate = preferences.dateFormat === "dd.mm.yyyy" ? `${dd}.${mm}.${yyyy}` : preferences.dateFormat === "mm/dd/yyyy" ? `${mm}/${dd}/${yyyy}` : `${yyyy}-${mm}-${dd}`;
  const sampleTime = preferences.timeFormat === "24" ? "17:05" : "5:05 PM";
  return (
    <SectionShell id="language" title="Dil, saat ve tarih" description="Tercihleriniz hesabınızda saklanır ve her cihazda geçerlidir. Saat diliminiz sessiz saatlerde ve e-posta bildirimlerinde kullanılır. Arayüz metinleri şimdilik Türkçedir; dil seçiminiz çeviriler yayımlandığında uygulanır." icon={<Globe2 size={19} />}>
      {/* Dört seçici aynı kutu dilindedir: solda simge (bayrak / saat / takvim), ortada değer. */}
      <div className="settings-field-grid">
        <div className="settings-field"><span>Arayüz dili</span><UnifiedSelect className={styles.fullSelect} value={preferences.language} onValueChange={(value) => setPreference({ language: value as LanguageCode })} ariaLabel="Arayüz dili" options={SUPPORTED_LANGUAGES.map((language) => ({ value: language.code, label: languageName(language), icon: <LanguageFlag code={language.code} showLabel={false} /> }))} /><small className="account-field-hint">Arayüz çevirileri hazırlanıyor; seçiminiz tercih olarak kaydedilir.</small></div>
        <div className="settings-field"><span>Saat dilimi</span><UnifiedSelect className={styles.fullSelect} value={preferences.timeZone} onValueChange={(value) => setPreference({ timeZone: value })} ariaLabel="Saat dilimi" options={TIME_ZONES.map((zone) => ({ ...zone, icon: <Clock3 size={16} /> }))} /><small className="account-field-hint">Bildirim ve rapor saatleri bu dilime göre gösterilir.</small></div>
        <div className="settings-field"><span>Tarih biçimi</span><UnifiedSelect className={styles.fullSelect} value={preferences.dateFormat} onValueChange={(value) => setPreference({ dateFormat: value as AccountDemoState["preferences"]["dateFormat"] })} ariaLabel="Tarih biçimi" options={[{ value: "dd.mm.yyyy", label: "GG.AA.YYYY" }, { value: "mm/dd/yyyy", label: "AA/GG/YYYY" }, { value: "yyyy-mm-dd", label: "YYYY-AA-GG" }].map((option) => ({ ...option, icon: <FileText size={16} /> }))} /><small className="account-field-hint">Örnek: {sampleDate}</small></div>
        <div className="settings-field"><span>Saat biçimi</span><SegmentedControl value={preferences.timeFormat} onValueChange={(value) => setPreference({ timeFormat: value })} ariaLabel="Saat biçimi" options={[{ value: "24", label: "24 saat" }, { value: "12", label: "12 saat" }]} /><small className="account-field-hint">Örnek: {sampleTime}</small></div>
      </div>
    </SectionShell>
  );
}

/* ---------------------------------------------------------------- Görünüm */

function AppearanceSection({ darkMode, setTheme }: { darkMode: boolean; setTheme: (theme: "light" | "dark") => void }) {
  return (
    <SectionShell id="appearance" title="Tema" description="Arayüz temasını çalışma ortamınıza göre seçin. Seçim anında uygulanır ve bu tarayıcıda saklanır; hareket azaltma tercihi işletim sisteminizden okunur." icon={<Moon size={19} />}>
      <div className={styles.themeGrid} role="radiogroup" aria-label="Tema">
        {([{ value: "light", label: "Açık", icon: <Sun size={16} aria-hidden="true" /> }, { value: "dark", label: "Koyu", icon: <Moon size={16} aria-hidden="true" /> }] as const).map((option) => {
          const active = (option.value === "dark") === darkMode;
          return (
            <button type="button" role="radio" aria-checked={active} key={option.value} className={cn(styles.themeCard, active && styles.themeCardOn)} onClick={() => setTheme(option.value)}>
              <span className={cn(styles.themePreview, option.value === "dark" ? styles.previewDark : styles.previewLight)} aria-hidden="true"><i /><i /><i /></span>
              <span className={styles.themeLabel}>{option.icon}{option.label}{active ? <Check size={15} aria-hidden="true" className={styles.themeCheck} /> : null}</span>
            </button>
          );
        })}
      </div>
    </SectionShell>
  );
}

/* ---------------------------------------------------------------- Gizlilik ve veriler */

const LEGAL_LINKS = [
  { href: "/legal/kvkk-aydinlatma-metni", label: "KVKK Aydınlatma Metni" },
  { href: "/legal/gizlilik-politikasi", label: "Gizlilik Politikası" },
  { href: "/legal/kullanim-kosullari", label: "Kullanım Koşulları" },
  { href: "/legal/cerez-politikasi", label: "Çerez Politikası" },
];

function PrivacySection({ account, edit, commit }: { account: AccountDemoState; edit: Edit; commit: Commit }) {
  const { profile, consents } = account;
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const confirmationMatches = Boolean(profile.email.trim()) && deleteConfirmation.trim().toLocaleLowerCase("tr-TR") === profile.email.trim().toLocaleLowerCase("tr-TR");

  const setConsent = (key: "marketing" | "transfer") => edit((current) => ({ ...current, consents: { ...current.consents, [key]: !current.consents[key] } }));

  const [exportError, setExportError] = useState("");
  // Sunucudaki kişisel veriler (profil, tercihler, izin geçmişi, oturumlar, talepler) indirilir; istek KVKK kaydına yazılır.
  const exportAccount = async () => {
    setExportError("");
    let server: Record<string, unknown>;
    try { server = await exportPersonalData(); } catch (failure) { setExportError(failureMessage(failure, "Veriler hazırlanamadı.")); return; }
    const payload = JSON.stringify(server, null, 2);
    const url = URL.createObjectURL(new Blob([payload], { type: "application/json" }));
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = "qualytiq-hesap-verileri.json"; anchor.click();
    URL.revokeObjectURL(url);
    commit((current) => addAccountActivity(current, "Hesap verileri dışa aktarıldı", "JSON"));
  };

  /* Hesap silme KVKK veri sahibi talebi olarak kaydedilir (/admin › KVKK ve rızalar, 30 gün içinde); hesap talep işlenene kadar açık kalır. */
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [deleteRequested, setDeleteRequested] = useState(false);
  const deleteAccount = async () => {
    if (!confirmationMatches) { setDeleteError("Silme talebi için mevcut iş e-postanızı eksiksiz yazın."); return; }
    setDeleteBusy(true);
    setDeleteError("");
    try {
      await requestAccountDeletion(`${profile.email} hesabının kapatılmasını ve kişisel verilerimin silinmesini talep ediyorum.`);
      commit((current) => addAccountActivity(current, "Hesap silme talebi iletildi", "Gizlilik"));
      setDeleteRequested(true);
      setDeleteOpen(false);
      setDeleteConfirmation("");
    } catch (failure) {
      setDeleteError(failureMessage(failure, "Talep gönderilemedi. Lütfen tekrar deneyin."));
    } finally {
      setDeleteBusy(false);
    }
  };

  return <>
    <SectionShell id="consents" title="İzinler" description={`İsteğe bağlı izinlerinizi dilediğiniz zaman verebilir veya geri alabilirsiniz; hizmet kullanımınızı etkilemez.${consents.updatedAt ? ` Son değişiklik: ${formatDate(consents.updatedAt)}.` : ""}`} icon={<CircleCheck size={19} />}>
      <div className="account-setting-list">
        <div><span><Mail size={18} /></span><div><strong>Pazarlama iletişimi</strong><p>Ürün yenilikleri, kampanya ve etkinlik e-postaları. <a href="/legal/acik-riza-pazarlama">Açık rıza metni</a></p></div><Switch checked={consents.marketing} label="Pazarlama iletişimi izni" onCheckedChange={() => setConsent("marketing")} /></div>
        <div><span><Globe2 size={18} /></span><div><strong>Yurt dışına veri aktarımı</strong><p>Yurt dışındaki hizmet sağlayıcılarla veri işlenmesi. <a href="/legal/acik-riza-yurt-disi-aktarim">Açık rıza metni</a></p></div><Switch checked={consents.transfer} label="Yurt dışına veri aktarımı izni" onCheckedChange={() => setConsent("transfer")} /></div>
      </div>
    </SectionShell>

    <SectionShell id="data-rights" title="Verileriniz" description="Kişisel verilerinizin bir kopyasını alabilir, veri sahibi başvurusu yapabilir ve yasal metinleri inceleyebilirsiniz." icon={<FileDown size={19} />}>
      <div className="account-setting-list">
        <div><span><FileDown size={18} /></span><div><strong>Verilerimi indir</strong><p>Sunucudaki profiliniz, tercihleriniz, izin geçmişiniz, oturumlarınız ve destek talepleriniz JSON olarak.</p></div><Button type="button" variant="outline" onClick={() => void exportAccount()}><Download size={16} />İndir</Button></div>
        <div><span><FileText size={18} /></span><div><strong>Veri sahibi başvurusu</strong><p>KVKK kapsamındaki haklarınız için başvuru formu.</p></div><Button asChild variant="ghost"><a href="/legal/veri-sahibi-basvuru">Formu aç <ChevronRight size={16} aria-hidden="true" /></a></Button></div>
      </div>
      <InlineFeedback error={exportError} />
      <ul className={styles.legalLinks}>{LEGAL_LINKS.map((link) => <li key={link.href}><a href={link.href}><FileText size={14} aria-hidden="true" />{link.label}</a></li>)}</ul>
    </SectionShell>

    <SectionShell id="delete" title="Hesabı sil" description="Hesap silme KVKK veri sahibi talebi olarak kaydedilir ve en geç 30 gün içinde sonuçlandırılır; hesabınız o zamana kadar açık kalır. Sahibi olduğunuz işletme varsa önce sahipliği devretmeniz gerekir." icon={<Trash2 size={19} />}>
      <div className="account-setting-list"><div className="is-danger"><span><Trash2 size={18} /></span><div><strong>Hesabımı sil</strong><p>Talebiniz kaydedilir; ekip kimliğinizi doğruladıktan sonra hesabınızı kapatır ve sonucu e-postayla bildirir.</p></div><Button type="button" variant="destructive" onClick={() => { setDeleteOpen(true); setDeleteError(""); setDeleteConfirmation(""); }} disabled={deleteRequested}>{deleteRequested ? "Talep iletildi" : "Silme talebi"}</Button></div></div>
      <InlineFeedback success={deleteRequested ? "Silme talebiniz kaydedildi; en geç 30 gün içinde sonuçlandırılıp e-postayla bildirilecek." : undefined} />
    </SectionShell>
    <Dialog open={deleteOpen} tone="danger" onClose={() => setDeleteOpen(false)} onSubmit={() => void deleteAccount()} icon={<Trash2 size={20} />} title="Hesabı silme talebi"
      description="Talep onaylandığında hesabınız ve profil verileriniz kaldırılır."
      footer={<><Button type="button" variant="ghost" onClick={() => setDeleteOpen(false)}>Vazgeç</Button><Button type="submit" variant="destructive" disabled={!confirmationMatches || deleteBusy}>{deleteBusy ? "Gönderiliyor…" : "Silme talebini gönder"}</Button></>}>
      <ul className={styles.retention}>
        <li><Clock3 size={14} aria-hidden="true" />Hesap ve profil verileri canlı sistemden kaldırılır, 30 gün içinde kalıcı silinir.</li>
        <li><Clock3 size={14} aria-hidden="true" />Yedeklerden en geç 35 günlük rotasyon döngüsünde düşer.</li>
        <li><FileText size={14} aria-hidden="true" />Fatura ve ödeme kayıtları yasal zorunluluk nedeniyle 10 yıl saklanır.</li>
      </ul>
      <Field id="delete-account-confirmation" label={<>Onaylamak için <strong>{profile.email}</strong> yazın</>}><Input id="delete-account-confirmation" value={deleteConfirmation} onChange={(event) => { setDeleteConfirmation(event.target.value); setDeleteError(""); }} autoComplete="off" aria-invalid={Boolean(deleteError)} /></Field>
      <InlineFeedback error={deleteError} />
    </Dialog>
  </>;
}
