"use client";

import { useCan, useTeamMembers } from "@/lib/team-store";
import { PERMISSION, roleLabel } from "@/lib/team-permissions";
import { SaveIcon as AnimatedSaveIcon } from "@animateicons/react/lucide";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import {
  AlertTriangle,
  Bell,
  BookOpen,
  CalendarClock,
  Check,
  Clock3,
  ArrowRight,
  Database,
  Globe2,
  Lock,
  LoaderCircle,
  Minus,
  Plus,
  ShieldCheck,
  Sparkles,
  Store,
  Trash2,
  UserRound,
  X,
  type LucideIcon,
  Eye,
} from "lucide-react";
import { useEffect, useRef, useState, type ComponentProps, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { CountrySelect } from "@/components/ui/country-select";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { InteractiveAnimatedIcon } from "@/components/ui/interactive-animated-icon";
import { LanguageFlag } from "@/components/ui/language-flag";
import { PhoneField } from "@/components/ui/phone-field";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Textarea } from "@/components/ui/textarea";
import { MultiSelect, UnifiedSelect, ToggleChip } from "@/components/ui/controls";
import { useReplyPolicy, type ReplyPolicy } from "@/lib/reply-policy";
import { INTENT_LABELS } from "@/lib/reviews/policy";
import { demoReviews } from "@/lib/demo/workspace-demo";
import { createTicket, useSubscription } from "@/lib/customer/client";
import { saveOrgSettings, useLiveData } from "@/lib/live-data";
import { usePlanAccess } from "@/lib/plan-access";
import { worldLanguages } from "@/lib/world-languages";
import { readOnboardingState } from "@/lib/onboarding-store";
import { useCurrentWorkspaceId, useWorkspaces } from "@/lib/workspace-store";
import { branchStats } from "@/lib/demo/operations-demo";
import { SUPPORTED_LANGUAGES, languageName } from "@/lib/languages";
import { TIME_ZONES } from "@/lib/time-zones";
import { NOTIFICATION_CHANNELS, NOTIFICATION_EVENTS, NOTIFICATION_ROLES, NOTIFICATION_ROLE_GROUPS, UNAVAILABLE_CHANNELS } from "@/lib/notification-rules";
import { SECTORS } from "@/lib/onboarding-options";
import { BILLING_CURRENCIES, isBillingCurrency } from "@/lib/org-format";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { cn } from "@/lib/utils";
import { Chip, DataTable, EASE_OUT, EmptyState, Page, Panel, Reveal, SettingRow, Switch } from "../workspace-kit";
import { SectionHeader } from "./shared";
import { ReportSchedulesSection } from "./report-schedules";
import { ChoiceCards } from "./choice-cards";
import styles from "./operations.module.css";

/* Şirket ayarları — Qualytiq MDS v3.9 · 3.6.11 Settings (işletme bilgileri, marka tonu, AI ayarları, bildirim,
   güvenlik, dil, özel talimatlar, merkezi yapılandırma), 3.4.6 Context Engine (bilgi bankası), 3.4.7 Risk Engine,
   3.4.12 AI Memory, 2.3 yasaklı davranışlar, 2.4 güvenlik ve veri saklama, 3.7 bildirim tercihleri.
   Kişisel ayarlar Hesabım'dadır. */

/* Yedi bölüm: ilişkili ayarlar tek sayfada (yasal bilgiler işletme profilinde, yanıt tercihleri marka tonunda, özel talimatlar
   bilgi bankasında); henüz uygulanmayan güvenlik politikası ve webhook bölümleri gösterilmez. Eski sekme adları yönlenir. */
type SectionKey = "business" | "tone" | "ai" | "knowledge" | "localization" | "notifications" | "reports" | "data";
const SECTION_ALIASES: Record<string, SectionKey> = { legal: "business", responses: "tone", instructions: "knowledge", security: "data", api: "data" };

const sections: { key: SectionKey; label: string; group: string; icon: LucideIcon; keywords: string; description: string; owner?: boolean }[] = [
  { key: "business", label: "İşletme profili", group: "İşletme", icon: Store, keywords: "ad logo açıklama kategori sektör iletişim telefon e-posta web adres çalışma saatleri tatil şube unvan vergi mersis kep fatura e-fatura yasal", description: "İşletmenizin kimliği, iletişim bilgileri, çalışma saatleri ve fatura bilgileri. AI yanıtlarında ve raporlarda kullanılır." },
  { key: "tone", label: "Marka tonu ve yanıtlar", group: "Yapay zekâ", icon: Sparkles, keywords: "ton üslup hitap emoji imza ifade uzunluk süre kuyruk dil düşük puan yanıt tercihleri", description: "AI yanıtlarının sesi: ton, yanıt davranışları, imza, yanıt biçimi ve kuyruk hedefleri." },
  { key: "ai", label: "AI kuralları", group: "Yapay zekâ", icon: ShieldCheck, keywords: "mod eşik güven risk yasaklı hafıza memory kota", description: "Taslak üretimi, otomatik yayın, işletme kuralları, kalite ve yasaklı davranışlar." },
  { key: "knowledge", label: "Bilgi bankası ve talimatlar", group: "Yapay zekâ", icon: BookOpen, keywords: "sss menü iade teslimat rezervasyon doküman talimat terminoloji prensip kaçınılacak", description: "AI'ın referans aldığı doğrulanmış bilgi kayıtları ve kuruma özel yönergeler." },
  { key: "localization", label: "Dil ve bölge", group: "Genel", icon: Globe2, keywords: "dil yanıt dili saat dilimi tarih para birimi sayı", description: "Yanıt dilleri, saat dilimi, tarih, saat ve sayı biçimleri." },
  { key: "notifications", label: "Ekip bildirimleri", group: "Genel", icon: Bell, keywords: "bildirim kanal e-posta push sessiz saat rol", description: "Hangi olayın hangi role, hangi kanaldan bildirileceği ve sessiz saatler." },
  { key: "reports", label: "Otomatik raporlar", group: "Genel", icon: CalendarClock, keywords: "rapor otomatik gönderim e-posta aylık alıcı kendim oluştur", description: "Raporları kendiniz mi oluşturacağınızı, otomatik mi hazırlanacağını, e-postayla mı geleceğini seçin. Seçim anında kaydedilir." },
  { key: "data", label: "Veri ve güvenlik", group: "Genel", icon: Database, keywords: "saklama silme dışa aktar kvkk gdpr güvenlik kayıt 2fa parola oturum", description: "Güvenlik kayıtları, yapay zekâ veri kullanımı, dışa aktarma ve işletme silme." },
];

type Toggles = Record<string, boolean>;
type Ctx = {
  toggles: Toggles; setToggle: (key: string, value: boolean) => void; change: () => void; reducedMotion: boolean; policy: ReplyPolicy; setPolicy: (patch: Partial<ReplyPolicy>) => void;
  /** Kayıtlı (sunucudaki) değer veya kaydedilmemiş taslak. */
  value: <T>(key: string, fallback: T) => T;
  setValue: <T>(key: string, next: T | ((current: T) => T), fallback: T) => void;
  orgName: string;
};

/** Ayar sayfalarındaki tarih biçimi: "5 Ara 2026". */
const formatShortDate = (value: Date | string) => { const date = typeof value === "string" ? new Date(value) : value; return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString("tr-TR", { day: "numeric", month: "short", year: "numeric" }); };

const readPath =(source: Record<string, unknown>, path: string): unknown => path.split(".").reduce<unknown>((node, part) => (node && typeof node === "object" ? (node as Record<string, unknown>)[part] : undefined), source);
function writePath(target: Record<string, unknown>, path: string, value: unknown) {
  const parts = path.split(".");
  let node = target;
  for (const part of parts.slice(0, -1)) node = (node[part] = node[part] && typeof node[part] === "object" ? { ...(node[part] as Record<string, unknown>) } : {}) as Record<string, unknown>;
  node[parts.at(-1)!] = value;
}

/** Ayar alanı: değer işletme ayarlarından (sunucu) okunur, değişiklik taslağa yazılır; "Kaydet" ile kalıcı olur. */
function useSetting<T>(ctx: Ctx, key: string, fallback: T): [T, (next: T | ((current: T) => T)) => void] {
  return [ctx.value(key, fallback), (next) => ctx.setValue(key, next, fallback)];
}

export default function CompanySettings({ initialTab }: { initialTab?: string }) {
  const reducedMotion = useReducedMotion();
  const requestedTab = initialTab ? SECTION_ALIASES[initialTab] ?? initialTab : undefined;
  const initial = sections.some((section) => section.key === requestedTab) ? requestedTab as SectionKey : "business";
  const [tab, setTab] = useState<SectionKey>(initial);
  const [query, setQuery] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState<"idle" | "saving" | "saved">("idle");
  const live = useLiveData();
  const canEditSettings = useCan(PERMISSION.settings);
  const stored = live.settings as Record<string, unknown>;
  const { subscription } = usePlanAccess();
  const [toggles, setToggles] = useState<Toggles>(() => ({ ...initialToggles, ...((stored.toggles as Toggles | undefined) ?? {}) }));
  const [draftValues, setDraftValues] = useState<Record<string, unknown>>({});
  const [saveError, setSaveError] = useState("");
  // Yanıt politikası kalıcı depodan okunur; değişiklikler "Kaydet" ile yazılır.
  const storedPolicy = useReplyPolicy();
  const [policyDraft, setPolicyDraft] = useState<ReplyPolicy | null>(null);
  const policy = policyDraft ?? storedPolicy;
  const change = () => { setDirty(true); setSaving("idle"); };
  const setToggle = (key: string, value: boolean) => { setToggles((current) => ({ ...current, [key]: value })); change(); };
  const setPolicy = (patch: Partial<ReplyPolicy>) => { setPolicyDraft({ ...policy, ...patch }); change(); };
  // Ayarlar işletme kaydına (sunucu) yazılır; AI taslakları marka tonu, kurallar ve bilgi kayıtlarını oradan okur.
  const save = async () => {
    setSaving("saving");
    setSaveError("");
    const next: Record<string, unknown> = JSON.parse(JSON.stringify(stored ?? {}));
    for (const [key, value] of Object.entries(draftValues)) writePath(next, key, value);
    // Merkez adresinin ülkesi boşsa Türkiye kaydedilir (ekranda da Türkiye gösterilir).
    const nextBusiness = next.business as Record<string, unknown> | undefined;
    if (nextBusiness && typeof nextBusiness === "object" && !nextBusiness.country) nextBusiness.country = "TR";
    next.toggles = toggles;
    next.policy = { ...((stored.policy as Record<string, unknown> | undefined) ?? {}), ...policy };
    try {
      await saveOrgSettings(next);
      setPolicyDraft(null);
      setDraftValues({});
      setSaving("saved");
      setDirty(false);
    } catch (error) {
      setSaving("idle");
      setSaveError(error instanceof Error ? error.message : "Ayarlar kaydedilemedi.");
    }
  };
  const value = <T,>(key: string, fallback: T): T => (key in draftValues ? draftValues[key] as T : (readPath(stored ?? {}, key) as T | undefined) ?? fallback);
  const setValue = <T,>(key: string, next: T | ((current: T) => T), fallback: T) => {
    setDraftValues((current) => ({ ...current, [key]: typeof next === "function" ? (next as (current: T) => T)(key in current ? current[key] as T : (readPath(stored ?? {}, key) as T | undefined) ?? fallback) : next }));
    change();
  };
  const normalized = query.trim().toLocaleLowerCase("tr-TR");
  const visible = sections.filter((section) => !normalized || `${section.label} ${section.keywords}`.toLocaleLowerCase("tr-TR").includes(normalized));
  const groups = Array.from(new Set(visible.map((section) => section.group)));
  const current = sections.find((section) => section.key === tab) ?? sections[0];
  const ctx: Ctx = { toggles, setToggle, change, reducedMotion, policy, setPolicy, value, setValue, orgName: subscription.orgName || "İşletmeniz" };

  // Kaydedilmemiş değişiklik varken sayfadan ayrılmadan önce tarayıcı uyarısı.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  /* Şube bazında geçersiz kılma kaydetme yolunda henüz yok; işlevsiz kapsam seçicisi gösterilmez. */
  return (
    <Page>

      {/* Solda yapışkan bölüm menüsü (yüksekliği bölüme göre değişmez), sağda içerik. Etkin bölümün adı menüde seçili öğedir. */}
      <div className={styles.settingsLayout}>
        <Reveal index={0} className={styles.sideNavTrack}>
          <div className={cn(styles.sideNav, styles.settingsNavCard)}>
            <SearchField value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Ayarlarda ara" label="Şirket ayarlarında ara" />
            <nav className={styles.sideNavList} aria-label="Ayar bölümleri">
              {groups.map((group) => (
                <div key={group} className={styles.sideNavGroup}>
                  <p>{group}</p>
                  {visible.filter((section) => section.group === group).map((section) => {
                    const Icon = section.icon;
                    const active = section.key === tab;
                    return (
                      <button type="button" key={section.key} className={cn(styles.sideNavItem, active && styles.sideNavActive)} aria-current={active ? "page" : undefined} onClick={() => setTab(section.key)}>
                        <Icon size={17} aria-hidden="true" /><span>{section.label}</span>
                      </button>
                    );
                  })}
                </div>
              ))}
              {!visible.length ? <p className={styles.muted}>Eşleşen ayar yok.</p> : null}
            </nav>
          </div>
        </Reveal>
        {/* Sağ sütun: başlık ve etkin bölüm; menü ana kenar çubuğuna yaslı ayrı bir sütundur. */}
        <div className={styles.settingsRight}>
        <SectionHeader menu="settings" title="Şirket ayarları" actions={<>
          <Button variant="outline" asChild><Link href="/account"><UserRound size={16} aria-hidden="true" />Kişisel hesabım</Link></Button>
        </>} />
          <AnimatePresence mode="wait" initial={false}>
          <motion.div key={tab} className={cn(styles.settingsMain, styles.settingsContentCell)} initial={reducedMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }} transition={{ duration: 0.22, ease: EASE_OUT }}>
            <div className={styles.settingsContent} data-settings-content="">
              <SettingsBody tab={current.key} ctx={ctx} />
            </div>
          </motion.div>
        </AnimatePresence>
        </div>
      </div>

      <div className={styles.saveDock}>
        <AnimatePresence>
          {dirty || saving !== "idle" ? (
            <motion.div className={styles.saveBar} role="status" initial={reducedMotion ? false : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: reducedMotion ? 0 : 12 }} transition={{ duration: 0.24, ease: EASE_OUT }}>
              <span>{saving === "saved" ? <><Check size={16} aria-hidden="true" />Değişiklikler kaydedildi</> : "Kaydedilmemiş değişiklikler var"}</span>
              {saveError ? <span className={styles.saveError} role="alert"><AlertTriangle size={16} aria-hidden="true" />{saveError}</span> : null}
              {saving === "saved" ? <Button variant="ghost" onClick={() => setSaving("idle")}>Kapat</Button> : <span className={styles.buttonRow}><Button variant="ghost" onClick={() => { setDirty(false); setSaveError(""); setToggles({ ...initialToggles, ...((stored.toggles as Toggles | undefined) ?? {}) }); setPolicyDraft(null); setDraftValues({}); }}>Vazgeç</Button><Button onClick={() => void save()} disabled={saving === "saving" || !canEditSettings} title={canEditSettings ? undefined : "Rolünüz şirket ayarlarını değiştirmeye izin vermiyor"}>{saving === "saving" ? <LoaderCircle size={16} className={styles.spin} aria-hidden="true" /> : <InteractiveAnimatedIcon icon={AnimatedSaveIcon} size={16} />}{saving === "saving" ? "Kaydediliyor…" : "Kaydet"}</Button></span>}
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </Page>
  );
}

const initialToggles: Toggles = {
  // Marka tonu davranışları
  thank: true, revisit: true, channel: true, solution: true, emoji: false, useName: true,
  // Yanıt
  criticalFirst: true, signature: true, draftPositive: true, skipEmpty: false,
  // AI
  retry: true, memoryApproved: true, memoryEdits: true, memoryFeedback: false,
  riskInsult: true, riskLegal: true, riskHealth: true, riskThreat: true, riskSpam: true, riskPolicy: true, riskPersonal: true,
  // Dil
  replyInReviewLang: true,
  // Bildirimler
  quietHours: true, dailyDigest: false, weeklyDigest: true, monthlyReport: true, burstAlert: true, dropAlert: true,
  // Güvenlik
  twoFactor: false, upper: true, number: true, symbol: false, deviceAlert: true, suspicious: true, lockout: true, ipLimit: false,
  // Organizasyon
  branchTone: false, branchHours: true, branchSignature: true,
};

function SettingsBody({ tab, ctx }: { tab: SectionKey; ctx: Ctx }) {
  switch (tab) {
    case "tone": return <ToneSection ctx={ctx} after={<ResponsesSection ctx={ctx} />} />;
    case "ai": return <AiSection ctx={ctx} />;
    case "knowledge": return <><KnowledgeSection ctx={ctx} /><InstructionsSection ctx={ctx} /></>;
    case "localization": return <LocalizationSection ctx={ctx} />;
    case "notifications": return <NotificationsSection ctx={ctx} />;
    case "reports": return <ReportSchedulesSection />;
    case "data": return <DataSection />;
    default: return <><BusinessSection ctx={ctx} /><LegalSection ctx={ctx} /></>;
  }
}

function Toggle({ ctx, id, title, description, disabled }: { ctx: Ctx; id: string; title: string; description?: ReactNode; disabled?: boolean }) {
  return <SettingRow title={title} description={description} control={<Switch checked={ctx.toggles[id]} onCheckedChange={(value) => ctx.setToggle(id, value)} label={title} disabled={disabled} />} />;
}

function Field({ id, label, children, wide, hint }: { id?: string; label: string; children: ReactNode; wide?: boolean; hint?: ReactNode }) {
  return <div className={cn(styles.field, wide && styles.fieldWide)}>{id ? <label htmlFor={id} className={styles.fieldLabel}>{label}</label> : <span className={styles.fieldLabel}>{label}</span>}{children}{hint ? <small className={styles.fieldHint}>{hint}</small> : null}</div>;
}


/* Etiket girişi: Enter veya virgülle ekle, çarpıyla kaldır; yazılan ham metin yerelde tutulur, blur'da eklenir. */
function TagInput({ id, label, initial, onTags, tone = "neutral", hint, placeholder = "Yazın ve Enter'a basın" }: { id: string; label: string; initial: string[]; onTags: (tags: string[]) => void; tone?: "neutral" | "success" | "danger"; hint?: ReactNode; placeholder?: string }) {
  const tags = initial;
  const [draft, setDraft] = useState("");
  const add = () => {
    const values = draft.split(/[,\n]/).map((item) => item.trim()).filter((item) => item && !tags.includes(item));
    if (values.length) onTags([...tags, ...Array.from(new Set(values))]);
    setDraft("");
  };
  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" || event.key === ",") { event.preventDefault(); add(); }
    else if (event.key === "Backspace" && !draft && tags.length) onTags(tags.slice(0, -1));
  };
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.fieldLabel}>{label}</label>
      <div className={styles.tagBox}>
        {tags.map((tag) => <span key={tag} className={cn(styles.tag, styles[`tag-${tone}`])}>{tag}<button type="button" aria-label={`${tag} ifadesini kaldır`} onClick={() => onTags(tags.filter((item) => item !== tag))}><X size={12} aria-hidden="true" /></button></span>)}
        <input id={id} value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={onKey} onBlur={add} placeholder={placeholder} aria-describedby={hintId} />
      </div>
      {hint ? <small id={hintId} className={styles.fieldHint}>{hint}</small> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ İşletme */

const DAYS = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
const SERVICES = ["Masada servis", "Paket servis", "Online sipariş", "Rezervasyon", "Kahvaltı", "Etkinlik & catering", "Vegan menü", "Glutensiz seçenek"];

type BusinessInfo = NonNullable<ReturnType<typeof readOnboardingState>>["business"];

/** Kayıt akışında girilen işletme bilgisi (yoksa null); istemcide ilk boyamadan sonra okunur. */
function useBusinessInfo() {
  const [info, setInfo] = useState<{ loaded: boolean; business: BusinessInfo }>({ loaded: false, business: null });
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setInfo({ loaded: true, business: readOnboardingState()?.business ?? null }));
    return () => window.cancelAnimationFrame(frame);
  }, []);
  return info;
}

function BusinessSection({ ctx }: { ctx: Ctx }) {
  const { loaded, business } = useBusinessInfo();
  // Kayıt bu tarayıcıda yapılmadıysa işletme adı sunucudaki işletme kaydından önerilir (alan boş açılmaz).
  const { orgName } = useSubscription();
  const info = business ?? (orgName ? { name: orgName } as NonNullable<BusinessInfo> : null);
  return <BusinessForm key={`${loaded ? "loaded" : "initial"}-${info?.name ?? ""}`} ctx={ctx} business={info} />;
}

type Hours = { day: string; open: boolean; from: string; to: string }[];
type Holiday = { date: string; label: string; closed: boolean; from?: string; to?: string };
const DEFAULT_HOURS: Hours = DAYS.map((day, index) => ({ day, open: true, from: index === 5 || index === 6 ? "09:00" : "08:00", to: index === 5 ? "00:00" : index === 6 ? "22:00" : "23:00" }));

/** Metin alanı: değer işletme ayarı taslağına yazılır ve "Kaydet" ile sunucuya gider. */
function TextSetting({ ctx, path, fallback = "", id, ...props }: { ctx: Ctx; path: string; fallback?: string; id: string } & Omit<ComponentProps<typeof Input>, "value" | "onChange" | "defaultValue" | "id">) {
  const [value, setValue] = useSetting(ctx, path, fallback);
  return <Input id={id} value={value} onChange={(event) => setValue(event.target.value)} {...props} />;
}

/** Kuruluş yılı: yalnız rakam (en fazla 4), 1800 ile bu yıl arasında; daha önce kaydedilmiş geçersiz değer silinmeden işaretlenir. */
function FoundedYearField({ ctx }: { ctx: Ctx }) {
  const [value, setValue] = useSetting(ctx, "business.founded", "");
  const year = Number(value);
  const invalid = value !== "" && (!/^\d{4}$/.test(value) || year < 1800 || year > new Date().getFullYear());
  return (
    <Field id="biz-founded" label="Kuruluş yılı" hint={invalid ? <span role="alert">1800 ile {new Date().getFullYear()} arasında 4 haneli bir yıl yazın.</span> : undefined}>
      <Input id="biz-founded" value={value} onChange={(event) => setValue(event.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" maxLength={4} placeholder="Ör. 2019" aria-invalid={invalid || undefined} />
    </Field>
  );
}

function BusinessForm({ ctx, business }: { ctx: Ctx; business: BusinessInfo }) {
  const [sector, setSector] = useSetting(ctx, "business.sector", business?.sector ?? "");
  const [services, setServices] = useSetting<string[]>(ctx, "business.services", []);
  const [description, setDescription] = useSetting(ctx, "business.description", business?.description ?? "");
  const [phoneCountry, setPhoneCountry] = useSetting(ctx, "business.phoneCountry", "TR");
  const [phone, setPhone] = useSetting(ctx, "business.phone", business?.phone?.replace(/^\+90\s?/, "") ?? "");
  const [storedCountry, setCountry] = useSetting(ctx, "business.country", business?.country || "TR");
  // Boş kayıtlı ülke "Ülke seçin" göstermez: varsayılan Türkiye'dir (kaydederken de TR yazılır).
  const country = storedCountry || "TR";
  const [address, setAddress] = useSetting(ctx, "business.address", business?.address ?? "");
  const [hours, setHours] = useSetting<Hours>(ctx, "business.hours", DEFAULT_HOURS);
  const [holidays, setHolidays] = useSetting<Holiday[]>(ctx, "business.holidays", []);
  const setDay = (index: number, patch: Partial<Hours[number]>) => setHours((current) => current.map((item, i) => i === index ? { ...item, ...patch } : item));
  // Logo işletme ayarlarında (sunucu) saklanır: tarayıcıda en fazla 256 px'e küçültülür, şeffaflık korunur (PNG). Kayıtta seçilen logo öneri olarak gelir.
  const [logo, setLogo] = useSetting<string>(ctx, "business.logo", business?.logo ?? "");
  const logoInput = useRef<HTMLInputElement>(null);
  const [logoError, setLogoError] = useState("");
  const pickLogo = async (file: File | undefined) => {
    setLogoError("");
    if (!file) return;
    try {
      if (!file.type.startsWith("image/")) throw new Error("Lütfen bir görsel dosyası seçin (PNG, JPEG, WebP veya SVG).");
      if (file.size > 5 * 1024 * 1024) throw new Error("Görsel en fazla 5 MB olabilir.");
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, 256 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      setLogo(canvas.toDataURL("image/png"));
    } catch (failure) {
      setLogoError(failure instanceof Error ? failure.message : "Logo işlenemedi.");
    } finally {
      if (logoInput.current) logoInput.current.value = "";
    }
  };
  return <>
    <Panel id="settings-identity" title="Kimlik" description="Yorum platformlarında ve AI yanıtlarının bağlamında kullanılır.">
      <div className={styles.logoRow}>
        <span className={cn(styles.logoBox, styles["mx-logo"])} aria-hidden="true">{logo ? (
          // Küçültülmüş data URL önizlemesi; next/image optimizasyonu uygulanmaz.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo} alt="" />
        ) : ctx.orgName.slice(0, 1) || "Q"}</span>
        {/* Logo karesinin sağında tek blok: düğmeler aynı satırda, altında yardımcı metin. */}
        <div className={styles.logoMeta}>
          <span className={styles.logoActions}>
            <input ref={logoInput} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden onChange={(event) => void pickLogo(event.target.files?.[0])} />
            <Button type="button" variant="outline" onClick={() => logoInput.current?.click()} aria-describedby="biz-logo-hint">{logo ? "Logoyu değiştir" : "Logo yükle"}</Button>
            {logo ? <Button type="button" variant="ghost" onClick={() => setLogo("")}>Kaldır</Button> : null}
          </span>
          <small id="biz-logo-hint">{logo ? "Raporların kapağında ve PDF'lerde kullanılır. Değişiklik Kaydet ile saklanır." : "PNG, JPEG, WebP veya SVG, en fazla 5 MB. Yüklemezseniz raporlarda işletme adının baş harfi kullanılır."}</small>
        </div>
      </div>
      {logoError ? <p className={styles.saveError} role="alert"><AlertTriangle size={14} aria-hidden="true" />{logoError}</p> : null}
      <div className={styles.formGrid}>
        <Field id="biz-name" label="İşletme adı"><TextSetting ctx={ctx} path="business.name" fallback={business?.name ?? ""} id="biz-name" /></Field>
        <Field id="biz-brand" label="Görünen marka adı" hint="Yanıt imzasında ve raporlarda görünür"><TextSetting ctx={ctx} path="business.brand" fallback={business?.name ?? ""} id="biz-brand" /></Field>
        <Field id="biz-sector" label="Faaliyet kategorisi" hint="AI, yorumu sektör bağlamında yorumlar"><Combobox id="biz-sector" value={sector} onValueChange={setSector} options={SECTORS} allowCustom /></Field>
        <FoundedYearField ctx={ctx} />
        <Field id="biz-description" label="Kısa açıklama" wide hint={`${description.length} / 300 karakter`}><Textarea id="biz-description" rows={3} maxLength={300} value={description} onChange={(event) => setDescription(event.target.value)} /></Field>
      </div>
      <div className={styles.chipGroup} role="group" aria-label="Sunulan hizmetler">
        <span className={styles.fieldLabel}>Sunulan hizmetler</span>
        <div>{SERVICES.map((service) => <ToggleChip key={service} onClick={() => setServices((current) => current.includes(service) ? current.filter((item) => item !== service) : [...current, service])} active={services.includes(service)} showCheck>{service}</ToggleChip>)}</div>
      </div>
    </Panel>

    <Panel id="settings-contact" title="İletişim" description="Doğrulanmış iletişim bilgileri; AI yalnız gerektiğinde yanıta ekler.">
      <div className={styles.formGrid}>
        <Field id="biz-phone" label="Telefon"><PhoneField id="biz-phone" country={phoneCountry} onCountryChange={setPhoneCountry} value={phone} onValueChange={setPhone} /></Field>
        <Field id="biz-email" label="Genel e-posta"><TextSetting ctx={ctx} path="business.email" fallback={business?.email ?? ""} id="biz-email" type="email" /></Field>
        <Field id="biz-support-email" label="Müşteri destek e-postası" hint="Olumsuz yorum yanıtlarında yönlendirme için"><TextSetting ctx={ctx} path="business.supportEmail" id="biz-support-email" type="email" placeholder="destek@işletmeniz.com" /></Field>
        <Field id="biz-web" label="Web sitesi"><TextSetting ctx={ctx} path="business.website" fallback={business?.website ?? ""} id="biz-web" type="url" placeholder="https://" /></Field>
        <Field id="biz-reservation" label="Rezervasyon bağlantısı" wide><TextSetting ctx={ctx} path="business.reservationUrl" id="biz-reservation" type="url" placeholder="https://" /></Field>
      </div>
    </Panel>

    <Panel id="settings-address" title="Merkez adresi">
      <div className={styles.formGrid}>
        <Field id="biz-country" label="Ülke"><CountrySelect id="biz-country" value={country} onValueChange={setCountry} aria-label="Ülke" /></Field>
        <Field id="biz-city" label="Şehir"><TextSetting ctx={ctx} path="business.city" fallback={business?.city ?? ""} id="biz-city" /></Field>
        <Field id="biz-district" label="İlçe"><TextSetting ctx={ctx} path="business.district" fallback={business?.district ?? ""} id="biz-district" /></Field>
        <Field id="biz-postal" label="Posta kodu"><TextSetting ctx={ctx} path="business.postalCode" id="biz-postal" inputMode="numeric" /></Field>
        <Field id="biz-address" label="Açık adres" wide><Textarea id="biz-address" rows={2} value={address} onChange={(event) => setAddress(event.target.value)} /></Field>
      </div>
    </Panel>

    <Panel id="settings-hours" title="Çalışma saatleri" description="AI, “kaçta açılıyorsunuz?” gibi sorularda bu saatleri referans alır.">
      <div className={styles.settingsInlineAction}>
        <Button variant="outline" onClick={() => setHours((current) => current.map((item, index) => index < 5 ? { ...item, open: current[0].open, from: current[0].from, to: current[0].to } : item))}>Pazartesiyi hafta içine uygula</Button>
      </div>
      <ul className={styles.hoursList}>
        {hours.map((item, index) => (
          <li key={item.day}>
            <strong>{item.day}</strong>
            <Switch checked={item.open} onCheckedChange={(value) => setDay(index, { open: value })} label={`${item.day} açık`} />
            {item.open ? <span className={styles.timeRange}><Input type="time" aria-label={`${item.day} açılış`} value={item.from} onChange={(event) => setDay(index, { from: event.target.value })} /><Minus size={14} aria-hidden="true" /><Input type="time" aria-label={`${item.day} kapanış`} value={item.to} onChange={(event) => setDay(index, { to: event.target.value })} /></span> : <span className={styles.muted}>Kapalı</span>}
          </li>
        ))}
      </ul>
      {/* Özel günler: adı ve tarihi düzenlenir; kapalı ya da kısa gün (açılış–kapanış saatiyle). AI bu günlerde saat sorularına buna göre yanıt verir. */}
      <div className={styles.detailStack}>
        <span className={styles.fieldLabel}>Özel günler</span>
        {holidays.length ? <ul className={styles.holidayList}>
          {holidays.map((holiday, index) => {
            const update = (patch: Partial<Holiday>) => setHolidays((current) => current.map((item, i) => i === index ? { ...item, ...patch } : item));
            return (
              <li key={`holiday-${index}`}>
                <Input aria-label="Özel gün adı" value={holiday.label} onChange={(event) => update({ label: event.target.value })} placeholder="Örn. Ramazan Bayramı" />
                <Input type="date" aria-label={`${holiday.label || "Özel gün"} tarihi`} value={holiday.date} onChange={(event) => update({ date: event.target.value })} />
                <SegmentedControl value={holiday.closed ? "closed" : "short"} onValueChange={(value) => { update({ closed: value === "closed" }); ctx.change(); }} ariaLabel={`${holiday.label || "Özel gün"} durumu`} className={styles.miniSegment} options={[{ value: "closed", label: "Kapalı" }, { value: "short", label: "Kısa gün" }]} />
                {holiday.closed ? <span className={styles.muted}>Gün boyu kapalı</span> : <span className={styles.timeRange}><Input type="time" aria-label="Açılış" value={holiday.from ?? "10:00"} onChange={(event) => update({ from: event.target.value })} /><Minus size={14} aria-hidden="true" /><Input type="time" aria-label="Kapanış" value={holiday.to ?? "16:00"} onChange={(event) => update({ to: event.target.value })} /></span>}
                <Button variant="ghost" size="icon" aria-label={`${holiday.label || "Özel gün"} kaydını sil`} onClick={() => setHolidays((current) => current.filter((_, i) => i !== index))}><Trash2 size={16} aria-hidden="true" /></Button>
              </li>
            );
          })}
        </ul> : <p className={styles.muted}>Bayram, yılbaşı gibi farklı saatlerde çalıştığınız günleri ekleyin.</p>}
        <Button variant="outline" onClick={() => setHolidays((current) => [...current, { date: new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10), label: "", closed: true }])} disabled={holidays.length >= 12}><Plus size={16} aria-hidden="true" />Özel gün ekle</Button>
      </div>
    </Panel>

    <Panel id="settings-org" title="Organizasyon ve şubeler" description="Merkezi standartlar ile şube esnekliği arasındaki denge">
      <div className={styles.settingsLinkRow}>
        <p>{branchStats.length ? `${branchStats.length.toLocaleString("tr-TR")} şube` : "Henüz şube yok"}</p>
        <Button variant="link" asChild><Link href="/dashboard/branches">Şubeleri yönet<ArrowRight size={16} aria-hidden="true" /></Link></Button>
      </div>
    </Panel>
  </>;
}

/* Fatura bilgilerinin tek kaynağı Abonelik › Faturalar ve ödeme'dir (lib/billing/profile.ts, aynı legal.* anahtarları);
   burada yalnız o formda olmayan yasal kimlik alanları düzenlenir. Kayıtlı legal.* değerleri silinmez. */
function LegalSection({ ctx }: { ctx: Ctx }) {
  const [type, setType] = useSetting(ctx, "legal.type", "ltd");
  return (
    <Panel id="settings-legal" title="Şirket kimliği" description="Sözleşmelerde ve resmî yazışmalarda kullanılır.">
      <div className={styles.formGrid}>
        <Field label="Şirket türü"><UnifiedSelect value={type} onValueChange={setType} ariaLabel="Şirket türü" options={[{ value: "sole", label: "Şahıs şirketi" }, { value: "ltd", label: "Limited şirket" }, { value: "as", label: "Anonim şirket" }, { value: "other", label: "Diğer" }]} /></Field>
        <Field id="legal-mersis" label="MERSİS no"><TextSetting ctx={ctx} path="legal.mersis" id="legal-mersis" inputMode="numeric" /></Field>
        <Field id="legal-registry" label="Ticaret sicil no"><TextSetting ctx={ctx} path="legal.registry" id="legal-registry" /></Field>
        <Field id="legal-kep" label="KEP adresi"><TextSetting ctx={ctx} path="legal.kep" id="legal-kep" type="email" /></Field>
      </div>
      <div className={cn(styles.settingsLinkRow, styles.settingsLinkRowDivided)}>
        <p>Fatura bilgileri (ticari unvan, vergi numarası, fatura e-postası ve adresi) Faturalar ve ödeme sayfasında düzenlenir.</p>
        <Button variant="link" asChild><Link href="/dashboard/billing/invoices">Faturalar ve ödeme<ArrowRight size={16} aria-hidden="true" /></Link></Button>
      </div>
    </Panel>
  );
}

/* ------------------------------------------------------------------ Marka tonu */

type SignatureStyle = "brand" | "brandBranch" | "person" | "custom";
const SIGNATURE_STYLES: { value: SignatureStyle; label: string }[] = [
  { value: "brandBranch", label: "Marka ve şube" },
  { value: "brand", label: "Yalnız marka" },
  { value: "person", label: "Kişi adıyla" },
  { value: "custom", label: "Kendi metnim" },
];
/** Seçilen imza biçimini yanıt motorunun şablonuna çevirir ({marka}, {şube} motor tarafında doldurulur). */
function signatureTemplate(style: SignatureStyle, name: string, text: string) {
  if (style === "brand") return "{marka} ekibi";
  if (style === "person") return name.trim() ? `${name.trim()} · {marka}` : "{marka} ekibi";
  if (style === "custom") return text.trim() || "{marka} ekibi";
  return "{marka} {şube} ekibi";
}

const TONES: { value: string; label: string; description: string }[] = [
  { value: "formal", label: "Resmî", description: "Saygılı, mesafeli, kurallara uygun" },
  { value: "professional", label: "Profesyonel", description: "Net, güven veren, iş odaklı" },
  { value: "friendly", label: "Samimi", description: "Yakın, doğal, günlük dil" },
  { value: "warm", label: "Sıcak", description: "İçten, teşekkürü öne çıkaran" },
  { value: "minimal", label: "Minimal", description: "Kısa, sade, gereksiz söz yok" },
  { value: "premium", label: "Premium", description: "Özenli, rafine, ayrıcalıklı" },
  { value: "dynamic", label: "Dinamik", description: "Enerjik, pozitif, akıcı" },
  { value: "corporate", label: "Kurumsal", description: "Marka dilinde, tutarlı" },
];

function ToneSection({ ctx, after }: { ctx: Ctx; after?: ReactNode }) {
  const [tone, setTone] = useSetting(ctx, "tone.style", "warm");
  const [address, setAddress] = useSetting(ctx, "tone.address", "siz");
  const [, setSignature] = useSetting(ctx, "tone.signature", "{marka} {şube} ekibi");
  // İmza kullanıcıdan şablon değişkeni istemeden seçilir; yanıt motoru için {marka}/{şube} şablonu buradan üretilir.
  const [signatureStyle, setSignatureStyle] = useSetting<SignatureStyle>(ctx, "tone.signatureStyle", "brandBranch");
  const [signatureName, setSignatureName] = useSetting(ctx, "tone.signatureName", "");
  const [signatureText, setSignatureText] = useSetting(ctx, "tone.signatureText", "");
  const [solutionText, setSolutionText] = useSetting(ctx, "tone.solutionText", "");
  const applySignature = (style: SignatureStyle, name: string, text: string) => setSignature(signatureTemplate(style, name, text));
  // İmza örnekleri gerçek işletme verisinden: marka = görünen marka adı, yoksa işletme adı; kişi örneği oturumdaki kullanıcının adı.
  const [brandSetting] = useSetting(ctx, "business.brand", "");
  const [businessName] = useSetting(ctx, "business.name", "");
  const brand = brandSetting.trim() || businessName.trim() || ctx.orgName;
  const branchName = branchStats[0]?.name ?? "Merkez";
  const userName = useTeamMembers().find((member) => member.you)?.name?.trim() ?? "";
  const fillSignature = (template: string) => template.replace("{marka}", brand).replace("{şube}", branchName).trim();
  const signatureExample = (style: SignatureStyle) => style === "custom" && !signatureText.trim() ? "İmza metninizi aşağıya yazın" : fillSignature(signatureTemplate(style, signatureName || userName, signatureText));
  const [sampleOpen, setSampleOpen] = useState(true);
  const t = ctx.toggles;
  const name = t.useName ? (address === "siz" ? "Ayşe Hanım" : "Ayşe") : "";
  const hello = tone === "formal" || tone === "corporate" ? `Sayın ${name || "misafirimiz"},` : tone === "minimal" ? `${name || "Merhaba"},` : `Merhaba${name ? ` ${name}` : ""},`;
  const thanks = t.thank ? (address === "siz" ? " Değerlendirmeniz için teşekkür ederiz." : " Yorumun için teşekkürler.") : "";
  const body = tone === "minimal" ? " Konuyu ekibimizle hemen ele alıyoruz." : address === "siz" ? " Yaşadığınız aksaklık için özür dileriz; konuyu ekibimizle hemen ele alıyoruz." : " Yaşadığın aksaklık için özür dileriz; konuyu ekibimizle hemen ele alıyoruz.";
  const solution = t.solution ? ` ${solutionText.trim() || (address === "siz" ? "Detayları paylaşırsanız size doğrudan yardımcı olmak isteriz." : "Detayları paylaşırsan doğrudan yardımcı olalım.")}` : "";
  const channel = t.channel ? (address === "siz" ? " Bize destek e-postamızdan ulaşabilirsiniz." : " Bize destek e-postamızdan ulaşabilirsin.") : "";
  const revisit = t.revisit ? (address === "siz" ? " Sizi yeniden ağırlamak isteriz." : " Seni yeniden bekleriz.") : "";
  const emoji = t.emoji ? " 🌿" : "";
  // Yanıt biçimi › uzunluk örneğe yansır: kısa tek cümle, uzun ek bir güvence cümlesi.
  const [length] = useSetting(ctx, "responses.length", "auto");
  const extra = length === "long" ? (address === "siz" ? " Geri bildiriminizi servis ekibimizle paylaştık; yoğun saatlerde bekleme süresini kısaltmak için düzenleme yapıyoruz." : " Geri bildirimini servis ekibimizle paylaştık; yoğun saatlerde bekleme süresini kısaltmak için düzenleme yapıyoruz.") : "";
  const sampleBody = length === "short" ? (thanks.trim() || body.trim()) + emoji : (thanks + body + solution + extra + channel + revisit).trim() + emoji;
  const sign = t.signature === false ? "" : fillSignature(signatureTemplate(signatureStyle, signatureName, signatureText));
  /* Canlı örnek (2026-12-11 · 6, kullanıcı kararı): açılır pencere değil; bölümün en üstünde, kaydırırken üstte kalan kart.
     Ayarlar değiştikçe güncellenir; tek dokunuşla tek satıra küçülür. */
  return <>
    <ToneSampleCard ctx={ctx} open={sampleOpen} onToggle={() => setSampleOpen((value) => !value)} brand={brand} toneLabel={TONES.find((item) => item.value === tone)?.label ?? ""} address={address} hello={hello} body={sampleBody} lengthLabel={{ auto: "Otomatik uzunluk", short: "Kısa", medium: "Orta", long: "Uzun" }[length] ?? ""} sign={sign} />
    <Panel id="settings-tone" title="Ton" description="AI yanıt yazarken bu tonu kullanır; her taslak bu tona uyum açısından denetlenir.">
      <ChoiceCards value={tone} onValueChange={setTone} options={TONES} ariaLabel="Marka tonu" />
      <div className={styles.formGrid}>
        <Field label="Hitap şekli"><SegmentedControl value={address} onValueChange={(value) => { setAddress(value); ctx.change(); }} ariaLabel="Hitap şekli" options={[{ value: "siz", label: "Siz" }, { value: "sen", label: "Sen" }]} /></Field>
      </div>
    </Panel>
    <Panel id="settings-behaviors" title="Yanıt davranışları">
      <Toggle ctx={ctx} id="thank" title="Teşekkür et" />
      <Toggle ctx={ctx} id="useName" title="Müşteriye adıyla hitap et" />
      <Toggle ctx={ctx} id="solution" title="Çözüm odaklı yaklaşım" description="Olumsuz yorumlarda somut adım ve iletişim önerir." />
      <AnimatePresence initial={false}>
        {t.solution ? <motion.div key="solution" className={styles.collapse} initial={ctx.reducedMotion ? false : { opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={ctx.reducedMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, height: 0 }}>
          <Field id="tone-solution" label="Önerilecek çözüm" hint={`Olumsuz yorumlarda AI bu çözümü önerir · ${solutionText.length} / 300`}><Textarea id="tone-solution" rows={2} maxLength={300} value={solutionText} onChange={(event) => setSolutionText(event.target.value)} placeholder="Örn. Destek e-postamızdan bize yazın; sorununuzu 24 saat içinde çözelim." /></Field>
        </motion.div> : null}
      </AnimatePresence>
      <Toggle ctx={ctx} id="channel" title="İletişim kanalını belirt" description="Destek e-postası İşletme profilinden alınır." />
      <Toggle ctx={ctx} id="revisit" title="Tekrar ziyarete davet et" />
      <Toggle ctx={ctx} id="emoji" title="Emoji kullan" description="Yalnız olumlu yorumlarda ve en fazla bir tane." />
    </Panel>
    <Panel id="settings-signature" title="İmza" description="Yanıtın sonuna eklenecek imzayı seçin.">
      <Toggle ctx={ctx} id="signature" title="Yanıtlara imza ekle" />
      {t.signature === false ? null : <>
        <ChoiceCards value={signatureStyle} onValueChange={(value) => { const style = value as SignatureStyle; setSignatureStyle(style); applySignature(style, signatureName, signatureText); }} options={SIGNATURE_STYLES.map((item) => ({ value: item.value, label: item.label, description: signatureExample(item.value) }))} ariaLabel="İmza biçimi" />
        {signatureStyle === "person" ? <Field id="tone-signature-name" label="Ad ve unvan" hint={signatureName.trim() ? undefined : userName ? `Boş bırakırsanız örnekte adınız (${userName}) görünür; yanıtlarda marka imzası kullanılır.` : undefined}><Input id="tone-signature-name" value={signatureName} onChange={(event) => { setSignatureName(event.target.value); applySignature(signatureStyle, event.target.value, signatureText); }} placeholder={userName ? `Örn. ${userName}, İşletme Müdürü` : "Ad Soyad, unvan"} /></Field> : null}
        {signatureStyle === "custom" ? <Field id="tone-signature-text" label="İmza metni"><Input id="tone-signature-text" value={signatureText} onChange={(event) => { setSignatureText(event.target.value); applySignature(signatureStyle, signatureName, event.target.value); }} placeholder={`Örn. ${brand} ekibi`} maxLength={80} /></Field> : null}
      </>}
    </Panel>
    {after}
  </>;
}

/** Canlı örnek: bölümün başında, kaydırırken üstte kalan kart. Solda örnek müşteri yorumu, sağda bu ayarlarla yazılacak işletme
    yanıtı; ayar değiştikçe anında güncellenir. Küçültülünce yalnız başlık satırı kalır. */
function ToneSampleCard({ ctx, open, onToggle, brand, toneLabel, lengthLabel, address, hello, body, sign }: { ctx: Ctx; open: boolean; onToggle: () => void; brand: string; toneLabel: string; lengthLabel: string; address: string; hello: string; body: string; sign: string }) {
  return (
    <section className={styles.sampleDock} aria-label="Canlı örnek">
      <header className={styles.sampleDockHead}>
        <span className={styles.sampleDockTitle}><Eye size={15} aria-hidden="true" />Canlı örnek</span>
        <small>{toneLabel} · {address === "siz" ? "Siz" : "Sen"} diliyle · {lengthLabel}</small>
        <Button type="button" variant="ghost" className={styles.sampleDockToggle} onClick={onToggle} aria-expanded={open} aria-controls="tone-sample-body">{open ? "Küçült" : "Göster"}</Button>
      </header>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div key="body" id="tone-sample-body" className={styles.collapse} initial={ctx.reducedMotion ? false : { opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={ctx.reducedMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, height: 0 }} transition={{ duration: ctx.reducedMotion ? 0 : 0.22, ease: EASE_OUT }}>
            <div className={styles.sampleDockBody}>
              <div className={styles.sampleDockReview}>
                <strong>Ayşe Y. <span className={styles.sampleStars} aria-label="5 üzerinden 2 yıldız">★★<i>★★★</i></span></strong>
                <p>Siparişimiz 40 dakikada geldi, servis çok yavaştı.</p>
              </div>
              <div className={styles.sampleDockReply} aria-live="polite">
                <small>{brand} yanıtı</small>
                <p>{hello} {body}</p>
                {sign ? <p className={styles.sampleSign}>— {sign}</p> : null}
              </div>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </section>
  );
}

/* ------------------------------------------------------------------ Yanıt tercihleri */

function ResponsesSection({ ctx }: { ctx: Ctx }) {
  const [length, setLength] = useSetting(ctx, "responses.length", "auto");
  const [target, setTarget] = useSetting(ctx, "responses.target", "90");
  const [order, setOrder] = useSetting(ctx, "responses.order", "critical");
  const [lowScore, setLowScore] = useSetting(ctx, "responses.lowScore", "2");
  return <>
    <Panel id="settings-responses" title="Yanıt biçimi">
      <Field label="Yanıt uzunluğu" hint="Otomatik: yanıt uzunluğu yorumun kapsamına göre ayarlanır."><SegmentedControl value={length} onValueChange={(value) => { setLength(value); ctx.change(); }} ariaLabel="Yanıt uzunluğu" options={[{ value: "auto", label: "Otomatik" }, { value: "short", label: "Kısa" }, { value: "medium", label: "Orta" }, { value: "long", label: "Uzun" }]} /></Field>
      <SettingRow title="Yanıt dili" description={<>Yorumun dilinde yanıt verilir; ayrıntı Dil ve bölge bölümündedir.<span className={styles.settingsMetaNote}>Şu an: yorumun dili</span></>} control={null} />
    </Panel>
    <Panel id="settings-queue" title="Kuyruk ve hedefler">
      <SettingRow title="Hedef ilk yanıt süresi" description="Bu süreden uzun bekleyen yorum için “Yanıt süresi hedefi aşıldı” bildirimi üretilir." control={<UnifiedSelect value={target} onValueChange={(value) => { setTarget(value); ctx.change(); }} ariaLabel="Hedef yanıt süresi" options={[{ value: "60", label: "60 dk" }, { value: "90", label: "90 dk" }, { value: "240", label: "4 saat" }, { value: "1440", label: "24 saat" }]} />} />
      <SettingRow title="Kuyruk sıralaması" description="AI hattı yorumları bu sırayla işler." control={<UnifiedSelect value={order} onValueChange={(value) => { setOrder(value); ctx.change(); }} ariaLabel="Kuyruk sıralaması" options={[{ value: "critical", label: "Önce kritik" }, { value: "oldest", label: "En eski önce" }, { value: "newest", label: "En yeni önce" }, { value: "rating", label: "En düşük puan önce" }]} />} />
      <SettingRow title="Düşük puan tanımı" description="Bu puan ve altı “düşük puan” bildirimi üretir." control={<UnifiedSelect value={lowScore} onValueChange={(value) => { setLowScore(value); ctx.change(); }} ariaLabel="Düşük puan eşiği" options={[{ value: "1", label: "1 yıldız" }, { value: "2", label: "2 yıldız ve altı" }, { value: "3", label: "3 yıldız ve altı" }]} />} />
      <Toggle ctx={ctx} id="criticalFirst" title="Kritik yorumları kuyruğun başına al" />
    </Panel>
  </>;
}

/* ------------------------------------------------------------------ AI kuralları
 * Qualytiq AI Yanıt Karar Politikası: ayarlar kararı yalnız SIKILAŞTIRIR (AUTO → DRAFT_ONLY → BLOCKED). BLOCKED kuralları,
 * risk matrisi ve yasaklı davranışlar hiçbir ayar veya paketle kapatılamaz; burada yalnız bilgi olarak gösterilir. */

const AUTO_CATEGORIES = [
  { value: "thanks", label: "Teşekkür" },
  { value: "general_satisfaction", label: "Genel memnuniyet" },
  { value: "question", label: "Bilgi bankasıyla cevaplanan soru" },
];
const DISABLE_OPTIONS = ["complaint_staff", "money_claim", "complaint_service", "complaint_product", "mild_hygiene_quality", "reservation_issue", "competitor_mention", "exposure_threat", "question", "suggestion"] as const;
const FORBIDDEN = ["Vaat, tazminat, indirim veya iade", "Para tutarı veya yüzde", "Hukuki veya tıbbi bilgi", "Bilgi bankasında olmayan bilgi", "Kişisel veri veya personel adı", "Bağlantı veya rakip adı", "Kusur kabulü", "Müşteriyi suçlamak veya tartışmak"];

function AiSection({ ctx }: { ctx: Ctx }) {
  const [mode, setMode] = useSetting(ctx, "ai.mode", "auto");
  const [quota, setQuota] = useSetting(ctx, "ai.quotaAlert", "80");
  const [enabled, setEnabled] = useSetting<boolean>(ctx, "autoReply.enabled", false);
  const [consentAt, setConsentAt] = useSetting<string | null>(ctx, "autoReply.consentAt", null);
  const [categories, setCategories] = useSetting<string[]>(ctx, "autoReply.categories", ["thanks", "general_satisfaction"]);
  const [minStars, setMinStars] = useSetting<number>(ctx, "autoReply.minStars", 4);
  const [undo, setUndo] = useSetting<number>(ctx, "autoReply.undoMinutes", 15);
  const [scope, setScope] = useSetting<string>(ctx, "autoReply.scope", "broad");
  const [disabled, setDisabled] = useSetting<string[]>(ctx, "aiDisabledCategories", []);
  const [ratingOnlyLow, setRatingOnlyLow] = useSetting<string>(ctx, "ratingOnlyLow", "draft");
  const [legalText, setLegalText] = useSetting<string>(ctx, "fixedTexts.legal", "");
  const [competitors, setCompetitors] = useSetting<string[]>(ctx, "competitors", []);
  const [required, setRequired] = useSetting<string[]>(ctx, "phrases.required", []);
  const [consentChecked, setConsentChecked] = useState(false);
  const { plan } = usePlanAccess();
  const planAllows = ["growth", "pro", "enterprise"].includes(plan);
  // Öğrenme dönemi (D15/A10): onaylanmış AI yanıtı sayısı (otomatik yayınlar hariç).
  const approved = demoReviews.filter((review) => (review.replySource === "ai" || review.replySource === "ai_edited") && review.pipelineNote !== "Otomatik yayımlandı").length;
  const toggleIn = (list: string[], value: string) => (list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);
  const turnOn = () => { if (!consentChecked && !consentAt) return; setConsentAt(consentAt ?? new Date().toISOString()); setEnabled(true); };
  return <>
    <Panel id="settings-ai-mode" title="Taslak üretimi" description="AI’ın yanıt taslağını ne zaman hazırlayacağını seçin. Yayın kararı aşağıdaki Otomatik yayın ayarındadır.">
      <ChoiceCards value={mode} onValueChange={setMode} ariaLabel="AI çalışma modu" options={[{ value: "auto", label: "Otomatik taslak", description: "Yeni yorumlar için taslak hemen hazırlanır" }, { value: "suggest", label: "Yalnız öneri", description: "Taslak, kullanıcı istediğinde üretilir" }, { value: "manual", label: "Manuel", description: "AI yanıt üretmez; sınıflandırma ve risk analizi sürer" }]} />
    </Panel>

    <Panel id="settings-ai-publish" title="Otomatik yayın" description="Kapalıyken her yanıt bir kişinin onayıyla yayımlanır. Açıkken yalnız güvenli ve kritik olmayan yanıtlar, geri alma süresinden sonra kendiliğinden yayımlanır.">
      {!planAllows ? <p className={styles.note}><Lock size={14} aria-hidden="true" />Otomatik yayın Growth ve üzeri paketlerde açılır. Free Trial ve Starter’da her yanıt insan onayıyla yayımlanır.</p> : null}
      <SettingRow title="Otomatik yayın" description={enabled ? `Açık${consentAt ? ` · rıza ${formatShortDate(consentAt)}` : ""}. Tek tıkla durdurabilirsiniz.` : "Kapalı: her yanıt yayından önce bir kişi tarafından onaylanır."}
        control={<Switch checked={enabled} onCheckedChange={(value) => { if (!value) setEnabled(false); else turnOn(); }} label="Otomatik yayın" disabled={!planAllows || (!enabled && !consentChecked && !consentAt)} />} />
      {!enabled && planAllows && !consentAt ? (
        <div className={styles.consent}>
          <Checkbox id="auto-reply-consent" checked={consentChecked} onCheckedChange={(value) => setConsentChecked(value === true)} />
          <label htmlFor="auto-reply-consent">Seçtiğim kapsamda, güvenlik ve kalite denetiminden geçen yanıtların geri alma süresinden sonra onayım olmadan işletmem adına yayımlanmasına <strong>açık rıza veriyorum</strong>. Rıza kaydı tarih ve kullanıcıyla saklanır.</label>
        </div>
      ) : null}
      <SettingRow title="Kapsam" description={scope === "positive"
        ? "Yalnız olumlu: seçilen kategorideki 4–5 yıldızlı yorumlar otomatik yanıtlanır; her olumsuz yorum onaya düşer."
        : "Kritik olmayan bütün yorumlar: olumsuz, karışık, para/iade talebi, personel ve hafif kalite şikâyetleri de otomatik yanıtlanır. Dava, sağlık zararı, tehdit, kişisel veri, cevabı bilinmeyen soru, medya/şikâyet tehdidi ve düşük güvenli yorumlar her zaman onaya veya engele gider."}
        control={<SegmentedControl value={scope === "positive" ? "positive" : "broad"} onValueChange={setScope} ariaLabel="Otomatik yanıt kapsamı" options={[{ value: "broad", label: "Kritik olmayan bütün yorumlar" }, { value: "positive", label: "Yalnız olumlu" }]} />} />
      {scope === "positive" ? <>
        <Field label="Otomatik yayın kategorileri" hint="Yalnız bu niyetteki yorumlar otomatik yayına aday olur. Şikâyet türleri eklenemez.">
          <div className={styles.chipRow}>{AUTO_CATEGORIES.map((item) => <ToggleChip key={item.value} showCheck active={categories.includes(item.value)} onClick={() => setCategories(toggleIn(categories, item.value))}>{item.label}</ToggleChip>)}</div>
        </Field>
        <SettingRow title="Yıldız" description="Bu kapsamda 1–3 yıldız otomatiğe açılmaz; 5 yıldıza daraltabilirsiniz." control={<SegmentedControl value={String(minStars === 5 ? 5 : 4)} onValueChange={(value) => setMinStars(Number(value))} ariaLabel="Otomatik yayın için en düşük yıldız" options={[{ value: "4", label: "4–5 yıldız" }, { value: "5", label: "Yalnız 5" }]} />} />
      </> : null}
      <SettingRow title="Geri alma süresi" description="Yanıt bu süre “yayınlanacak” durumunda bekler; süre dolmadan iptal edebilirsiniz. Yayından hemen önce yorum yeniden doğrulanır." control={<UnifiedSelect value={String(undo)} onValueChange={(value) => setUndo(Number(value))} ariaLabel="Geri alma süresi" options={["0", "5", "10", "15", "30", "45", "60"].map((value) => ({ value, label: value === "0" ? "Hemen" : `${value} dk` }))} />} />
      <div className={cn(styles.policyFacts, styles["mx-facts"])}>
        <span><strong>{Math.min(approved, 20)} / 20</strong> onaylanmış AI yanıtı (öğrenme dönemi{approved >= 20 ? " tamamlandı" : "; bitene kadar olumlu yorumlar dahil her şey onaya düşer"})</span>
        <span>Yalnız güvenli ve kritik olmayan yanıtlar otomatik yayınlanır.</span>
      </div>
      {/* Teknik eşikler varsayılan olarak gizli; merak eden açar (denetim #21). */}
      <details className={styles.policyDetails}>
        <summary>Nasıl karar veriliyor?</summary>
        <p>Kritik risk yok; AI güveni en az %85, dil güveni en az %90, kalite puanı en az %80 ve güvenlik denetiminden geçti; son 30 günde düzenleme oranı %20’nin altında; şube kriz modunda değil; şube başına saatte en fazla 10 otomatik yanıt.{scope === "positive" ? " Bu kapsamda ayrıca duygu ve puan tutarlı olmalı." : ""}</p>
      </details>
    </Panel>

    <Panel id="settings-ai-rules" title="İşletme kuralları" description="Bu kurallar kararı yalnız daha sıkı yapar.">
      <Field label="AI’ın kapalı olduğu kategoriler" hint="Seçilen niyetteki yorumlara AI taslak yazmaz; yalnız etiketler.">
        <div className={styles.chipRow}>{DISABLE_OPTIONS.map((value) => <ToggleChip key={value} showCheck active={disabled.includes(value)} onClick={() => setDisabled(toggleIn(disabled, value))}>{INTENT_LABELS[value]}</ToggleChip>)}</div>
      </Field>
      <SettingRow title="Eski yorumlar" description="Bu süreden eski yorumlar otomatik işlenmez; isterseniz AI Yanıtlar'da elle taslak isteyebilirsiniz." control={<UnifiedSelect value={String(ctx.policy.maxAgeDays)} onValueChange={(value) => ctx.setPolicy({ maxAgeDays: Number(value) })} ariaLabel="Yorum yaş sınırı" options={[{ value: "90", label: "90 gün" }, { value: "180", label: "180 gün" }, { value: "365", label: "365 gün" }, { value: "730", label: "2 yıl" }]} />} />
      <SettingRow title="Metinsiz düşük puan (1–3 yıldız)" description={ratingOnlyLow === "auto"
        ? enabled ? "Kısa, genel bir davet yanıtı risk yoksa onaysız yayımlanır (geri alma süresi geçerli)." : "Otomatik yayın için yukarıdan Otomatik yayın’ı açın; kapalıyken taslak onaya düşer."
        : ratingOnlyLow === "skip" ? "Bu yorumlara yanıt üretilmez; isterseniz AI Yanıtlar’dan elle taslak isteyebilirsiniz." : "Varsayılan: kısa, genel bir davet taslağı hazırlanır ve onayınıza düşer."}
        control={<UnifiedSelect value={ratingOnlyLow} onValueChange={setRatingOnlyLow} ariaLabel="Metinsiz düşük puan" options={[{ value: "draft", label: "Taslak hazırla" }, { value: "auto", label: "Otomatik yayınla", disabled: !planAllows }, { value: "skip", label: "Yanıt verme" }]} />} />
      <Field id="ai-legal-text" label="Hukuki süreç için sabit metin" hint="Aktif dava veya ihtar içeren yorumlarda AI taslak yazmaz; bu önceden onaylı metni tek tıkla kullanırsınız. AI bu metni değiştiremez.">
        <Textarea id="ai-legal-text" rows={3} maxLength={1500} value={legalText} onChange={(event) => setLegalText(event.target.value)} placeholder="Örn. Konu hukuki süreçte olduğundan bu platformda yorum yapamıyoruz; süreç resmî kanallardan yürütülmektedir." />
      </Field>
      <TagInput id="ai-competitors" label="Rakip adları" initial={competitors} onTags={setCompetitors} hint="Yanıtta geçerse çıktı filtresi yakalar. Enter veya virgülle ekleyin." placeholder="Örn. Örnek Kafe" />
      <TagInput id="ai-required" label="Zorunlu ifadeler" initial={required} onTags={setRequired} tone="success" hint="Her yanıtta geçmesi gereken ifadeler (en fazla 10). Yasaklı davranışlar aşağıda kilitlidir." />
    </Panel>

    <Panel id="settings-ai-quality" title="Kalite ve kota">
      <SettingRow title="Kalite denetimi" description={<>Her taslak güvenlik ve kalite denetiminden geçer; eşik altıysa geri bildirimle bir kez yeniden üretilir. İkinci deneme de geçmezse taslak gösterilmez ve yorum manuel incelemeye düşer.<span className={styles.settingsMetaNote}><Lock size={12} aria-hidden="true" />Her zaman açık</span></>} control={null} />
      <SettingRow title="AI kota uyarısı" description="Aylık AI yanıt hakkının bu oranında yöneticiler bilgilendirilir. Kota yalnız taslak üretilen yorumlarda düşer." control={<UnifiedSelect value={quota} onValueChange={(value) => { setQuota(value); }} ariaLabel="AI kota uyarısı" options={[{ value: "70", label: "%70" }, { value: "80", label: "%80" }, { value: "90", label: "%90" }]} />} />
    </Panel>

    <Panel id="settings-ai-forbidden" title="Yasaklı davranışlar" description="Sistem seviyesinde engellenir; kural tabanlı çıktı filtresi her yanıtta çalışır ve kapatılamaz.">
      <p className={styles.settingsMetaNote}><Lock size={12} aria-hidden="true" />Kilitli · bu liste değiştirilemez</p>
      <div className={styles.chipRow}>{FORBIDDEN.map((item) => <Chip key={item} tone="danger"><X size={12} aria-hidden="true" />{item}</Chip>)}</div>
    </Panel>
  </>;
}

/* ------------------------------------------------------------------ Bilgi bankası */

const KB_TYPES = ["SSS", "Hizmet açıklaması", "Teslimat politikası", "İade süreci", "Rezervasyon kuralı", "Menü / katalog"];

function KnowledgeSection({ ctx }: { ctx: Ctx }) {
  const [entries, setEntries] = useSetting<{ id: string; type: string; title: string; detail: string; updated: string; uses: number }[]>(ctx, "knowledge", []);
  const [detail, setDetail] = useState("");
  const [adding, setAdding] = useState(false);
  const [type, setType] = useState(KB_TYPES[0]);
  const [title, setTitle] = useState("");
  const add = () => { if (!title.trim()) return; setEntries((current) => [{ id: `kb${Date.now()}`, type, title: title.trim(), detail: detail.trim(), updated: formatShortDate(new Date()), uses: 0 }, ...current]); setTitle(""); setDetail(""); setAdding(false); };
  return <>
    <Panel id="settings-kb" title="Doğrulanmış bilgi kayıtları" description="AI, doğrulanmamış bilgi üretmek yerine yalnız gerektiğinde bu kayıtları referans alır." action={<Button onClick={() => setAdding((value) => !value)} aria-expanded={adding}><Plus size={16} aria-hidden="true" />{adding ? "Vazgeç" : "Kayıt ekle"}</Button>}>
      <AnimatePresence initial={false}>
        {adding ? (
          <motion.div key="add" className={styles.collapse} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}>
            <div className={styles.kbForm}>
              <Field label="Tür"><UnifiedSelect value={type} onValueChange={setType} ariaLabel="Kayıt türü" options={KB_TYPES.map((value) => ({ value, label: value }))} /></Field>
              <Field id="kb-title" label="Başlık"><Input id="kb-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Örn. Otopark var mı?" /></Field>
              <Field id="kb-body" label="İçerik" wide><Textarea id="kb-body" rows={3} maxLength={600} value={detail} onChange={(event) => setDetail(event.target.value)} placeholder="Müşteriye iletilebilecek doğrulanmış bilgi" /></Field>
              <Button onClick={add} disabled={!title.trim()}>Kaydet</Button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
      {entries.length ? null : adding ? null : <EmptyState icon={<Plus size={22} />} title="Henüz kayıt yok" description="Otopark, çalışma saatleri, iade koşulu gibi AI'ın doğru bilmesini istediğiniz bilgileri ekleyin." />}
      {entries.length ? <DataTable label="Bilgi kayıtları" columns={[{ key: "title", label: "Kayıt", width: "minmax(200px, 1.6fr)" }, { key: "type", label: "Tür", width: "minmax(120px, 1fr)", hideOnMobile: true }, { key: "uses", label: "Kullanım", width: "90px", align: "end" }, { key: "del", label: <span className="sr-only">Sil</span>, width: "56px", align: "end" }]}
        rows={entries.map((entry) => ({ id: entry.id, cells: { title: <span className={styles.rowLabel}><strong>{entry.title}</strong><small>Güncellendi {entry.updated}</small></span>, type: <Chip tone="neutral">{entry.type}</Chip>, uses: <span className={styles.muted}>{entry.uses} yanıt</span>, del: <Button variant="ghost" size="icon" aria-label={`${entry.title} kaydını sil`} onClick={() => { setEntries((current) => current.filter((item) => item.id !== entry.id)); ctx.change(); }}><Trash2 size={16} aria-hidden="true" /></Button> } }))} /> : null}
    </Panel>
  </>;
}

function InstructionsSection({ ctx }: { ctx: Ctx }) {
  const fields = [
    { id: "highlight", label: "Vurgulanacak konular", placeholder: "Örn. Taze ve mevsimsel ürün kullandığımızı belirt." },
    { id: "avoid", label: "Kaçınılacak konular ve ifadeler", placeholder: "Örn. Fiyat indirimi veya tazminat vaadi verme." },
    { id: "terms", label: "Sektöre özgü terminoloji", placeholder: "Örn. “Şef menüsü” ifadesini bu biçimde yaz." },
    { id: "principles", label: "Müşteri iletişim prensipleri", placeholder: "Örn. Olumsuz yorumda önce özür, sonra somut adım." },
  ];
  return <Panel id="settings-instructions" title="Kuruma özel yönergeler" description="AI bu talimatları yalnız ilgili yorumlarda dikkate alır. Yasaklı davranışları ve güvenlik kurallarını değiştirmez.">
    <div className={styles.formStack}>
      {fields.map((field) => <InstructionField key={field.id} ctx={ctx} {...field} />)}
    </div>
  </Panel>;
}

function InstructionField({ ctx, id, label, placeholder }: { ctx: Ctx; id: string; label: string; placeholder: string }) {
  const [text, setText] = useSetting(ctx, `instructions.${id}`, "");
  return <Field id={`ins-${id}`} label={label} hint={`${text.length} / 500`}><Textarea id={`ins-${id}`} rows={3} maxLength={500} value={text} placeholder={placeholder} onChange={(event) => setText(event.target.value)} /></Field>;
}

/* ------------------------------------------------------------------ Dil ve bölge */

function LocalizationSection({ ctx }: { ctx: Ctx }) {
  const [uiLanguage, setUiLanguage] = useSetting(ctx, "localization.uiLanguage", "tr");
  const languages = worldLanguages();
  const { policy } = ctx;
  const [dateFormat, setDateFormat] = useSetting(ctx, "localization.dateFormat", "dd.mm.yyyy");
  const [timeFormat, setTimeFormat] = useSetting(ctx, "localization.timeFormat", "24");
  const [timeZone, setTimeZone] = useSetting(ctx, "localization.timeZone", "Europe/Istanbul");
  // Fatura para birimi: Paddle'ın desteklediği bütün birimler; tanınmayan eski kayıt USD gösterilir.
  const [storedCurrency, setCurrency] = useSetting(ctx, "localization.currency", "USD");
  const currency = isBillingCurrency(storedCurrency) ? storedCurrency : "USD";
  const [numberFormat, setNumberFormat] = useSetting(ctx, "localization.numberFormat", "tr");
  const dateSample = dateFormat === "dd.mm.yyyy" ? "30.09.2026" : dateFormat === "mm/dd/yyyy" ? "09/30/2026" : "2026-09-30";
  const timeSample = timeFormat === "24" ? "17:05" : "5:05 PM";
  const numberSample = numberFormat === "tr" ? "1.234,56" : "1,234.56";
  return <>
    <Panel id="settings-languages" title="Diller" description={`Arayüz dili ${SUPPORTED_LANGUAGES.length} dilden seçilir; AI yanıtları desteklenen ${languages.length} dilde verilir.`}>
      <div className={styles.formGrid}>
        <Field label="Organizasyon arayüz dili" hint="Yeni kullanıcıların varsayılanı; herkes Hesabım'dan değiştirebilir."><UnifiedSelect className={styles.fullSelect} value={uiLanguage} onValueChange={(value) => { setUiLanguage(value); ctx.change(); }} ariaLabel="Arayüz dili" options={SUPPORTED_LANGUAGES.map((language) => ({ value: language.code, label: languageName(language), icon: <LanguageFlag code={language.code} showLabel={false} /> }))} /></Field>
        <Field label="AI varsayılan yanıt dili" hint="Dili belirlenemeyen yorumlarda ve “yorumun dilinde yanıtla” kapalıyken kullanılır."><UnifiedSelect className={styles.fullSelect} value={policy.defaultLanguage} onValueChange={(value) => ctx.setPolicy({ defaultLanguage: value, languages: policy.languages.includes(value) ? policy.languages : [...policy.languages, value] })} ariaLabel="Varsayılan yanıt dili" options={languages.filter((language) => policy.languages.includes(language.code)).map((language) => ({ value: language.code, label: language.label }))} /></Field>
      </div>
      <SettingRow title="Yorumun dilinde yanıtla" description="Karışık dilli yorumlarda baskın dil esas alınır. Kapalıysa her yanıt varsayılan dilde verilir." control={<Switch checked={policy.replyInReviewLanguage} onCheckedChange={(value) => ctx.setPolicy({ replyInReviewLanguage: value })} label="Yorumun dilinde yanıtla" />} />
      <Field label={`Yanıt verilecek diller · ${policy.languages.length} / ${languages.length}`} hint="Listede olmayan dildeki yorumlar manuel yanıt kuyruğuna düşer. Varsayılan yanıt dili kaldırılamaz.">
        <MultiSelect value={policy.languages} onValueChange={(value) => ctx.setPolicy({ languages: value })} options={languages.map((language) => ({ value: language.code, label: language.label, hint: language.native !== language.label ? language.native : undefined }))} locked={[policy.defaultLanguage]} ariaLabel="Yanıt verilecek diller" noun="dil" placeholder="Dil seçin" searchPlaceholder="Dil ara (ör. Almanca)" />
      </Field>
    </Panel>
    <Panel id="settings-region" title="Bölge ve biçimler" description="Raporlar (önizleme ve PDF) tarih, saat ve sayıları bu biçimlerle ve bu saat dilimiyle yazar.">
      <div className={styles.formGrid}>
        <Field label="Saat dilimi"><UnifiedSelect className={styles.fullSelect} value={timeZone} onValueChange={(value) => { setTimeZone(value); ctx.change(); }} ariaLabel="Saat dilimi" options={TIME_ZONES.map((zone) => ({ ...zone, icon: <Clock3 size={16} /> }))} /></Field>
        <Field label="Tarih biçimi" hint={`Örnek: ${dateSample}`}><UnifiedSelect className={styles.fullSelect} value={dateFormat} onValueChange={(value) => { setDateFormat(value); ctx.change(); }} ariaLabel="Tarih biçimi" options={[{ value: "dd.mm.yyyy", label: "GG.AA.YYYY" }, { value: "mm/dd/yyyy", label: "AA/GG/YYYY" }, { value: "yyyy-mm-dd", label: "YYYY-AA-GG" }]} /></Field>
        <Field label="Saat biçimi" hint={`Örnek: ${timeSample}`}><SegmentedControl value={timeFormat} onValueChange={(value) => { setTimeFormat(value); ctx.change(); }} ariaLabel="Saat biçimi" options={[{ value: "24", label: "24 saat" }, { value: "12", label: "12 saat" }]} /></Field>
        <Field label="Sayı biçimi" hint={`Örnek: ${numberSample}`}><SegmentedControl value={numberFormat} onValueChange={(value) => { setNumberFormat(value); ctx.change(); }} ariaLabel="Sayı biçimi" options={[{ value: "tr", label: "1.234,56" }, { value: "en", label: "1,234.56" }]} /></Field>
        <Field label="Fatura para birimi tercihi" hint={`Paddle'ın desteklediği ${BILLING_CURRENCIES.length} birimden seçin; ödeme taleplerine eklenir, liste fiyatları USD’dir`}><UnifiedSelect className={styles.fullSelect} value={currency} onValueChange={(value) => { setCurrency(value); ctx.change(); }} ariaLabel="Fatura para birimi" options={BILLING_CURRENCIES.map((item) => ({ value: item.code, label: `${item.label} (${item.code})` }))} /></Field>
      </div>
    </Panel>
  </>;
}

/* ------------------------------------------------------------------ Bildirimler */

/* Olaylar ve rol grupları bildirim merkeziyle ortaktır (lib/notification-rules.ts): burada kapatılan olay panelde gösterilmez. */
const AVAILABLE_CHANNELS = NOTIFICATION_CHANNELS.map((channel, index) => ({ channel, index })).filter((item) => !UNAVAILABLE_CHANNELS.has(item.index));
const EVENTS = NOTIFICATION_EVENTS;
const priorityTone = { Bilgi: "info", Uyarı: "warning", Kritik: "danger" } as const;
const ROLES = NOTIFICATION_ROLES;
const ROLE_GROUPS = NOTIFICATION_ROLE_GROUPS;

function NotificationsSection({ ctx }: { ctx: Ctx }) {
  const [matrix, setMatrix] = useSetting(ctx, "notifications.channels", EVENTS.map((event) => [...event.defaults]));
  const [roles, setRoles] = useSetting(ctx, "notifications.roleGroups", ROLE_GROUPS.map((group) => [...group.defaults]));
  const [quietFrom, setQuietFrom] = useSetting(ctx, "notifications.quietFrom", "22:00");
  const [quietTo, setQuietTo] = useSetting(ctx, "notifications.quietTo", "08:00");
  const flip = (row: number, col: number) => { if (UNAVAILABLE_CHANNELS.has(col)) return; setMatrix((current) => current.map((cells, r) => r === row ? cells.map((value, c) => c === col ? !value : value) : cells)); ctx.change(); };
  const flipRole = (row: number, col: number) => { setRoles((current) => current.map((cells, r) => r === row ? cells.map((value, c) => c === col ? !value : value) : cells)); ctx.change(); };
  return <>
    <Panel id="settings-notify-matrix" title="Ekip varsayılanı" description={<>Tüm ekip için olay ve kanal varsayılanı; kapatılan olay bildirim merkezinde gösterilmez. Kişiler kendileri için <Link href="/account/notifications">Hesabım › Bildirimler</Link>’de daraltabilir.</>}>
      <div className={styles.compareScroll}>
        {/* Henüz açılmayan kanal (push) sütun olarak gösterilmez; kayıtlı matris sütunları (indeksler) korunur. */}
        <div className={cn(styles.matrix, styles.notifyMatrix)} role="table" aria-label="Bildirim kanalları" style={{ "--notify-cols": AVAILABLE_CHANNELS.length } as CSSProperties}>
          <div role="row" className={styles.matrixHead}><span role="columnheader">Olay</span>{AVAILABLE_CHANNELS.map(({ channel }) => <span role="columnheader" key={channel}>{channel}</span>)}</div>
          {EVENTS.map((event, r) => (
            <div role="row" key={event.id} className={styles.matrixRow}>
              <span role="rowheader" className={styles.notifyLabel}>{event.label}<span className={styles.notifySeverity} data-tone={priorityTone[event.priority]}><i aria-hidden="true" />{event.priority}</span></span>
              {AVAILABLE_CHANNELS.map(({ channel, index: c }) => <span role="cell" key={channel}><Checkbox checked={matrix[r][c]} onCheckedChange={() => flip(r, c)} aria-label={`${event.label} · ${channel}`} /></span>)}
            </div>
          ))}
        </div>
      </div>
      <p className={styles.settingsMeta}>Anlık bildirim (push) yakında.</p>
    </Panel>
    <Panel id="settings-notify-roles" title="Rol bazlı alıcılar" description="Aynı olay için her rol farklı bildirim alabilir.">
      <div className={styles.compareScroll}>
        <div className={styles.matrix} role="table" aria-label="Rol bazlı bildirim alıcıları">
          <div role="row" className={styles.matrixHead}><span role="columnheader">Bildirim grubu</span>{ROLES.map((role) => <span role="columnheader" key={role}>{roleLabel(role)}</span>)}</div>
          {ROLE_GROUPS.map((group, r) => (
            <div role="row" key={group.label} className={styles.matrixRow}>
              <span role="rowheader">{group.label}</span>
              {ROLES.map((role, c) => { const on = roles[r][c]; return <span role="cell" key={role}><Checkbox checked={on} onCheckedChange={() => flipRole(r, c)} aria-label={`${group.label} · ${roleLabel(role)}`} /></span>; })}
            </div>
          ))}
        </div>
      </div>
    </Panel>
    <Panel id="settings-notify-quiet" title="Sessiz saatler" description="Kritik olmayan bildirimler bu aralıkta ertelenir.">
      <Toggle ctx={ctx} id="quietHours" title="Sessiz saatleri uygula" />
      <AnimatePresence initial={false}>
        {ctx.toggles.quietHours ? <motion.div key="quiet" className={styles.collapse} initial={ctx.reducedMotion ? false : { opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={ctx.reducedMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, height: 0 }}>
          <SettingRow title="Aralık" control={<span className={styles.timeRange}><Input type="time" aria-label="Sessiz saat başlangıcı" value={quietFrom} onChange={(event) => { setQuietFrom(event.target.value); ctx.change(); }} /><Minus size={14} aria-hidden="true" /><Input type="time" aria-label="Sessiz saat bitişi" value={quietTo} onChange={(event) => { setQuietTo(event.target.value); ctx.change(); }} /></span>} />
        </motion.div> : null}
      </AnimatePresence>
      <p className={styles.note}><AlertTriangle size={14} aria-hidden="true" />Sessiz saatlerde kritik olmayan bildirimler okunmamış sayılmaz ve zil rozetini artırmaz; kritik ve acil olanlar her zaman gelir.</p>
    </Panel>
  </>;
}

/* ------------------------------------------------------------------ Güvenlik */

/* ------------------------------------------------------------------ Veri ve gizlilik */

function DataSection() {
  const [exportState, setExportState] = useState<"idle" | "done">("idle");
  const [confirmText, setConfirmText] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteState, setDeleteState] = useState<"idle" | "busy" | "done">("idle");
  const [deleteError, setDeleteError] = useState("");
  // Bu tarayıcıdaki tüm işletme verisi (ayarlar, raporlar, ekip, roller, sohbetler) tek JSON arşivinde iner.
  const exportData = () => {
    const data: Record<string, unknown> = {};
    try {
      for (let index = 0; index < window.localStorage.length; index += 1) {
        const key = window.localStorage.key(index);
        if (!key?.startsWith("qualytiq:") || key === "qualytiq:client:v1") continue;
        const raw = window.localStorage.getItem(key);
        try { data[key] = raw ? JSON.parse(raw) : null; } catch { data[key] = raw; }
      }
    } catch { /* depolama kapalı */ }
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), business: companyName, data }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `qualytiq-veri-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setExportState("done");
  };
  // Silme geri alınamaz; kimlik doğrulaması ve yasal saklama kontrolü için destek ekibine talep olarak iletilir.
  const requestDelete = async () => {
    setDeleteState("busy");
    setDeleteError("");
    try {
      await createTicket({ subject: `İşletme silme talebi: ${companyName}`, category: "account", priority: "high", body: `${companyName} işletmesinin ve verilerinin kalıcı olarak silinmesini talep ediyorum. Fatura kayıtları yasal süre boyunca saklanır.` });
      setDeleteState("done");
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : "Talep gönderilemedi.");
      setDeleteState("idle");
    }
  };
  const workspaces = useWorkspaces();
  const currentId = useCurrentWorkspaceId();
  const current = workspaces.find((item) => item.id === currentId) ?? workspaces[0];
  const companyName = current.name;
  return <>
    <Panel id="settings-security" title="Güvenlik" description="Ekibin güvenlik kayıtları ve kişisel güvenlik ayarlarınız.">
      <div className={styles.detailStack}>
        <p className={styles.settingsMeta}>Giriş, 2FA ve rol olayları değiştirilemez kayıtlarda 12 ay saklanır. Kendi şifreniz, iki adımlı doğrulama ve oturumlarınız Hesabım › Güvenlik’tedir.</p>
        <div className={styles.buttonRow}><Button variant="outline" asChild><Link href="/dashboard/audit/security">Güvenlik kayıtları</Link></Button><Button variant="outline" asChild><Link href="/account/security">Hesabım › Güvenlik</Link></Button></div>
      </div>
    </Panel>
    <Panel id="settings-ai-data" title="Yapay zekâ ve veri kullanımı">
      <ul className={cn(styles.actionList, styles["mx-actions"])}>
        <li><ShieldCheck size={16} aria-hidden="true" /><span>Verileriniz yalnız işletmenize hizmet vermek için kullanılır; başka işletmenin yanıtlarını geliştirmek için kullanılmaz.</span></li>
        <li><Lock size={16} aria-hidden="true" /><span>Kritik veriler şifrelenir; tüm bağlantılar TLS üzerinden kurulur.</span></li>
        <li><Globe2 size={16} aria-hidden="true" /><span>Başlıca referanslar: KVKK, GDPR, Google API Services User Data Policy.</span></li>
      </ul>
    </Panel>
    <Panel id="settings-export" title="Verileri dışa aktar" description="Bu tarayıcıdaki işletme verilerini tek JSON arşivi olarak indirin.">
      <div className={styles.detailStack}>
      <p className={styles.settingsMeta}>Arşiv yerel tercihleri, rapor ve sohbet önbelleğini içerir. Sunucudaki yorum ve yanıt arşivinin tam kopyası için destek talebi oluşturun; CSV/Excel dışa aktarımları Raporlar › Rapor arşivi’ndedir.</p>
      <div className={styles.buttonRow}>
        <Button variant="outline" onClick={exportData}><Database size={16} aria-hidden="true" />Tarayıcı verilerini indir (JSON)</Button>
        {exportState === "done" ? <span className={styles.successLine} role="status"><Check size={16} aria-hidden="true" />Arşiv indirildi</span> : null}
      </div>
      </div>
    </Panel>
    <Panel id="settings-danger" title="İşletmeyi sil" className={styles.settingsDanger} description="Geri alınamaz; talep destek ekibine iletilir.">
      <p className={styles.settingsMeta}>Yalnız Owner. Talep onaylanınca veriler canlı sistemden kaldırılır, yedeklerden en geç 35 günde düşer. Fatura kayıtları yasal süre boyunca saklanır.</p>
      {deleteState === "done" ? <p className={styles.successLine} role="status"><Check size={16} aria-hidden="true" />Silme talebiniz alındı. Kimlik doğrulaması için sizinle iletişime geçeceğiz; durumu Hesabım &gt; Destek taleplerim’den izleyebilirsiniz.</p> : deleteOpen ? (
        <div className={styles.detailStack}>
          <Field id="delete-confirm" label={`Onaylamak için “${companyName}” yazın`}><Input id="delete-confirm" value={confirmText} onChange={(event) => setConfirmText(event.target.value)} autoComplete="off" /></Field>
          <div className={styles.buttonRow}><Button variant="ghost" onClick={() => { setDeleteOpen(false); setConfirmText(""); }}>Vazgeç</Button><Button variant="destructive" disabled={confirmText !== companyName || deleteState === "busy"} onClick={() => void requestDelete()}><Trash2 size={16} aria-hidden="true" />{deleteState === "busy" ? "Gönderiliyor…" : "Silme talebi gönder"}</Button></div>
          {deleteError ? <p className={styles.saveError} role="alert"><AlertTriangle size={14} aria-hidden="true" />{deleteError}</p> : null}
        </div>
      ) : (
        <div className={styles.buttonRow}><Button variant="destructive" onClick={() => setDeleteOpen(true)}>İşletme silme talebi</Button><Button variant="ghost" asChild><Link href="/account/workspaces">Sahipliği devret</Link></Button></div>
      )}
    </Panel>
  </>;
}
