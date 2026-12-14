"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import type { CountryCode } from "libphonenumber-js/min";
import { AnimatePresence, m } from "motion/react";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { ArrowLeft, ArrowRight, Check, ImagePlus, Store, Trash2, Users } from "../site/icons";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Combobox } from "@/components/ui/combobox";
import { CountrySelect } from "@/components/ui/country-select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PhoneField } from "@/components/ui/phone-field";
import { Textarea } from "@/components/ui/textarea";
import { ChipGroup, UnifiedSelect } from "@/components/ui/controls";
import { getCountry, toInternational } from "@/lib/countries";
import { completeOnboarding } from "@/lib/onboarding-store";
import { signUp } from "@/lib/customer/client";
import { INVITE_PLACEHOLDER, PASSWORD_ERROR, checkPassword, parseInviteCode } from "@/lib/password-policy";
import { BRANCH_COUNTS, GOALS, HEARD_FROM, POSITIONS, REVIEW_PLATFORMS, SECTORS, TEAM_SIZES, WORK_TYPES } from "@/lib/onboarding-options";
import { AuthHead, DASHBOARD_PATH, Divider, EASE_OUT, FormMessage, PasswordInput, PasswordStrength, GoogleButton, Spinner, isEmail, styles, type SocialProvider } from "./auth-kit";

type StepKey = "account" | "security" | "profile" | "about" | "business" | "details" | "contact" | "invite" | "done";
type Path = "create" | "join";

const FLOWS: Record<Path, StepKey[]> = {
  create: ["account", "security", "profile", "about", "business", "details", "contact", "done"],
  join: ["account", "security", "profile", "about", "business", "invite", "done"],
};

const LABELS: Record<StepKey, string> = { account: "Hesap", security: "Güvenlik", profile: "Profil", about: "Hakkınızda", business: "İşletme", details: "Bilgiler", contact: "İletişim", invite: "Davet", done: "Hazır" };
const providerNames: Record<SocialProvider, string> = { google: "Google", linkedin: "LinkedIn", apple: "Apple" };
const TERMS_VERSION = "2026-09";
const LOGO_MAX_BYTES = 1024 * 1024;

const initialForm = {
  firstName: "", lastName: "", email: "", phoneCountry: "TR", phone: "",
  password: "", passwordAgain: "", terms: false, marketing: false, transfer: false,
  workType: "", position: "", workplace: "", teamSize: "", heardFrom: "", goals: [] as string[], platforms: [] as string[],
  bizName: "", legalName: "", sector: "", description: "", website: "", logo: null as string | null,
  bizPhoneCountry: "TR", bizPhone: "", bizEmail: "", country: "TR", city: "", district: "", address: "", branches: "", employees: "", taxNumber: "", googleProfile: "",
  invite: "",
};
type Form = typeof initialForm;

const looksLikeUrl = (value: string) => /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(value.trim());

function Field({ id, label, optional, hint, children }: { id?: string; label: string; optional?: boolean; hint?: string; children: ReactNode }) {
  return (
    <div className={styles.field}>
      <Label htmlFor={id}>{label}{optional ? <span className={styles.optional}>İsteğe bağlı</span> : null}</Label>
      {children}
      {hint ? <p className={styles.hint} id={id ? `${id}-hint` : undefined}>{hint}</p> : null}
    </div>
  );
}


/** Kayıt akışı. Kabuğu AuthScreen verir; `onStep` adımları soldaki panele bildirir, `onLogin` aynı sayfada girişe döner. */
export function SignupFlow({ onLogin, onStep }: { onLogin?: () => void; onStep?: (labels: string[], index: number) => void } = {}) {
  const router = useRouter();
  const reducedMotion = useReducedMotion();
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Bot tuzağı değeri: alan ilk adımdadır, kayıt son adımda gönderilir; adım değişince alan kalksa da değer saklanır.
  const trapValue = useRef("");
  const logoInput = useRef<HTMLInputElement>(null);
  const [path, setPath] = useState<Path>("create");
  const [stepKey, setStepKey] = useState<StepKey>("account");
  const [direction, setDirection] = useState(1);
  const [error, setError] = useState("");
  // Sosyal kayıt (OAuth) açılana kadar her hesap e-posta + şifreyle açılır.
  const [via, setVia] = useState<SocialProvider | null>(null);
  const [googleNote, setGoogleNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<Form>(initialForm);
  // Fiyat sayfasından seçilen paket (?plan=growth&cycle=yearly): kayıt bitince doğrudan ödemeye geçilebilir.
  const [chosenPlan, setChosenPlan] = useState<{ id: string; name: string; cycle: "monthly" | "yearly" } | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get("plan") ?? "";
    const names: Record<string, string> = { starter: "Starter", growth: "Growth", pro: "Pro" };
    if (names[id]) window.requestAnimationFrame(() => setChosenPlan({ id, name: names[id], cycle: params.get("cycle") === "monthly" ? "monthly" : "yearly" }));
  }, []);

  // Google ile kayıt dönüşü: hesap yoksa ad ve e-posta URL parçasında (#g=…) gelir ve form doldurulur; hata kodu ?google=… ile gelir.
  useEffect(() => {
    const raw = new URLSearchParams(window.location.hash.slice(1)).get("g");
    const result = new URLSearchParams(window.location.search).get("google");
    if (!raw && !result) return;
    window.history.replaceState(null, "", window.location.pathname);
    let prefill: { email?: string; firstName?: string; lastName?: string } | null = null;
    try { prefill = raw ? JSON.parse(decodeURIComponent(escape(atob(raw)))) : null; } catch { prefill = null; }
    window.requestAnimationFrame(() => {
      if (prefill?.email) {
        setForm((current) => ({ ...current, email: String(prefill?.email ?? ""), firstName: String(prefill?.firstName ?? "").slice(0, 40), lastName: String(prefill?.lastName ?? "").slice(0, 40) }));
        setVia("google");
        setGoogleNote("Bu Google hesabıyla kayıtlı bir Qualytiq hesabı yok. Bilgileriniz dolduruldu; kaydı tamamlayın.");
      } else if (result === "cancelled") setGoogleNote("Google ile kayıt iptal edildi.");
      else if (result) setGoogleNote("Google ile devam edilemedi. Formu doldurarak kayıt olabilirsiniz.");
    });
  }, []);

  const flow = FLOWS[path];
  const index = flow.indexOf(stepKey);
  const update = <K extends keyof Form>(key: K, value: Form[K]) => { setForm((current) => ({ ...current, [key]: value })); setError(""); };
  const go = (next: StepKey) => {
    setDirection(flow.indexOf(next) >= index ? 1 : -1);
    setError("");
    setStepKey(next);
  };
  const back = () => go(flow[Math.max(0, index - 1)]);
  useEffect(() => { onStep?.(flow.map((key) => LABELS[key]), index); }, [flow, index, onStep]);

  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return; }
    const frame = window.requestAnimationFrame(() => headingRef.current?.focus({ preventScroll: true }));
    return () => window.cancelAnimationFrame(frame);
  }, [stepKey]);

  const validate = (): string => {
    switch (stepKey) {
      case "account":
        if (!form.firstName.trim() || !form.lastName.trim()) return "Adınızı ve soyadınızı girin.";
        if (!isEmail(form.email)) return "Geçerli bir e-posta adresi girin.";
        if (form.phone.trim() && !toInternational(form.phone, form.phoneCountry as CountryCode)) return "Telefon numarası seçilen ülke için geçerli görünmüyor; boş da bırakabilirsiniz.";
        return "";
      case "security":
        if (!via) {
          if (!checkPassword(form.password).valid) return PASSWORD_ERROR;
          if (form.password !== form.passwordAgain) return "Şifreler eşleşmiyor.";
        }
        if (!form.terms) return "Devam etmek için Kullanım Koşulları'nı kabul edin.";
        return "";
      case "profile":
        if (!form.workType) return "Nasıl çalıştığınızı seçin.";
        if (!form.position.trim()) return "Pozisyonunuzu seçin veya yazın.";
        if ((form.workType === "employee" || form.workType === "agency") && !form.workplace.trim()) return "Çalıştığınız şirketin adını girin.";
        if (!form.teamSize) return "Ekip büyüklüğünü seçin.";
        return "";
      case "about":
        // Tanışma soruları isteğe bağlıdır: deneme kaydını uzatmasın (yanıtlar ilk paneli kişiselleştirmek için kullanılır).
        return "";
      case "details":
        if (!form.bizName.trim()) return "İşletme adını girin.";
        if (!form.sector.trim()) return "Sektörü seçin; listede yoksa yazabilirsiniz.";
        if (form.website.trim() && !looksLikeUrl(form.website)) return "Web sitesi adresini kontrol edin (ör. sirketiniz.com).";
        return "";
      case "contact":
        // Sıra formdaki alan sırasıdır: ilk hata ilk eksik alanı gösterir.
        if (!form.country || !form.city.trim()) return "Ülkeyi seçin ve şehri yazın.";
        if (!toInternational(form.bizPhone, form.bizPhoneCountry as CountryCode)) return "Geçerli bir işletme telefonu girin.";
        if (!isEmail(form.bizEmail)) return "Geçerli bir işletme e-postası girin.";
        if (!form.address.trim()) return "Açık adresi girin.";
        if (!form.branches) return "Lokasyon sayısını seçin.";
        return "";
      case "invite":
        return parseInviteCode(form.invite) ? "" : "Yöneticinizin paylaştığı davet bağlantısını veya kodunu olduğu gibi yapıştırın.";
      default:
        return "";
    }
  };

  const finish = () => {
    completeOnboarding({
      version: 1,
      account: { firstName: form.firstName.trim(), lastName: form.lastName.trim(), email: form.email.trim(), phone: toInternational(form.phone, form.phoneCountry as CountryCode) ?? "", via },
      profile: { position: form.position.trim(), workType: WORK_TYPES.find((type) => type.value === form.workType)?.label ?? form.workType, workplace: form.workplace.trim(), teamSize: form.teamSize, heardFrom: form.heardFrom.trim(), goals: form.goals },
      consents: { terms: form.terms, marketing: form.marketing, transfer: form.transfer, acceptedAt: new Date().toISOString(), termsVersion: TERMS_VERSION },
      business: path === "create" ? {
        name: form.bizName.trim(), legalName: form.legalName.trim(), sector: form.sector.trim(), description: form.description.trim(), website: form.website.trim(), logo: form.logo,
        phone: toInternational(form.bizPhone, form.bizPhoneCountry as CountryCode) ?? form.bizPhone, email: form.bizEmail.trim(), country: getCountry(form.country)?.name ?? form.country, city: form.city.trim(), district: form.district.trim(), address: form.address.trim(),
        branches: form.branches, employees: form.teamSize, taxNumber: form.taxNumber.trim(), googleProfile: form.googleProfile.trim(),
      } : null,
      invite: path === "join" ? parseInviteCode(form.invite) : null,
      completedAt: new Date().toISOString(),
    });
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const problem = validate();
    if (problem) { setError(problem); return; }
    const next = flow[index + 1];
    if (next === "done") {
      // Hesap sunucuda açılır: yeni işletme + Owner ya da davet koduyla mevcut işletmeye katılım. Bu tarayıcı oturum açmış olur.
      setBusy(true);
      try {
        await signUp({
          email: form.email.trim(), password: form.password, name: `${form.firstName.trim()} ${form.lastName.trim()}`.trim(),
          invite: path === "join" ? parseInviteCode(form.invite) : null,
          // Davet kampanyası: /signup?ref=KOD bağlantısıyla gelen yeni işletme davet edene bağlanır.
          ref: path === "create" ? new URLSearchParams(window.location.search).get("ref") ?? undefined : undefined,
          // İşletme ve profil bilgisi sunucuya yazılır (Şirket ayarları ve fatura bilgileri buradan dolar; başka cihazda da görünür).
          business: path === "create" ? {
            name: form.bizName.trim(), sector: form.sector.trim(), city: form.city.trim(), country: getCountry(form.country)?.name ?? form.country, countryCode: form.country, branches: form.branches,
            legalName: form.legalName.trim(), description: form.description.trim(), website: form.website.trim(), phone: toInternational(form.bizPhone, form.bizPhoneCountry as CountryCode) ?? form.bizPhone,
            email: form.bizEmail.trim(), district: form.district.trim(), address: form.address.trim(), employees: form.teamSize, taxNumber: form.taxNumber.trim(), googleProfile: form.googleProfile.trim(),
            // Büyük logo isteği sınırı aşmasın: küçük logo kayıtta gider, büyüğü Şirket ayarlarından yüklenir.
            logo: form.logo && form.logo.length < 60_000 ? form.logo : "",
          } : null,
          profile: { position: form.position.trim(), workType: form.workType, workplace: form.workplace.trim(), teamSize: form.teamSize, heardFrom: form.heardFrom.trim(), goals: form.goals, platforms: form.platforms, phone: toInternational(form.phone, form.phoneCountry as CountryCode) ?? "" },
          // İzinler sunucuda sürümle kaydedilir (consent_records); pazarlama izni e-posta kampanyalarının ön koşuludur.
          consents: { terms: form.terms, marketing: form.marketing, transfer: form.transfer },
          // Bot tuzağı: görünmez alanın değeri (insan kullanıcıda boş); doluysa sunucu kaydı reddeder.
          website: trapValue.current,
        });
        finish();
        go("done");
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : "Hesap oluşturulamadı.");
      } finally {
        setBusy(false);
      }
      return;
    }
    go(next);
  };

  const choose = (next: Path) => {
    setPath(next);
    setDirection(1);
    setError("");
    setStepKey(next === "create" ? "details" : "invite");
  };

  const onLogo = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!/^image\/(png|jpe?g|webp|svg\+xml)$/.test(file.type)) { setError("Logo PNG, JPG, WebP veya SVG olmalı."); return; }
    if (file.size > LOGO_MAX_BYTES) { setError("Logo en fazla 1 MB olabilir."); return; }
    const reader = new FileReader();
    reader.onload = () => update("logo", typeof reader.result === "string" ? reader.result : null);
    reader.readAsDataURL(file);
  };

  const workNeedsPlace = form.workType === "employee" || form.workType === "agency";
  const offset = reducedMotion ? 0 : 24;
  const headers: Record<StepKey, { title: string; description: string }> = {
    account: { title: "Hesabınızı oluşturun", description: "Birkaç adımda Qualytiq'e başlayın." },
    security: via ? { title: "Koşullar ve izinler", description: `${providerNames[via]} hesabınız bağlandı. Son olarak koşulları onaylayın.` } : { title: "Hesabınızı güvenceye alın", description: `${form.email || "Hesabınız"} için güçlü bir şifre seçin.` },
    profile: { title: "Sizi tanıyalım", description: "Deneyimi rolünüze ve çalışma şeklinize göre ayarlayalım." },
    about: { title: "Neyi başarmak istiyorsunuz?", description: "İlk panelinizi hedeflerinize göre hazırlayacağız." },
    business: { title: "İşletmenizi seçin", description: "Yeni bir işletme oluşturun ya da ekibinize katılın." },
    details: { title: "İşletme bilgileri", description: "Logonuz ve temel bilgiler yanıtlarda ve raporlarda kullanılır." },
    contact: { title: "İletişim ve konum", description: "Şube ve rapor ayarları bu bilgilere göre hazırlanır." },
    invite: { title: "Ekibinize katılın", description: "Yöneticinizin paylaştığı davet kodunu girin." },
    done: { title: "Her şey hazır", description: "Hesabınız oluşturuldu; panelinize geçebilirsiniz." },
  };
  const header = headers[stepKey];

  const actions = (primary: ReactNode) => (
    <div className={styles.actions}>
      <Button type="button" variant="outline" onClick={back} disabled={busy}><ArrowLeft size={18} />Geri</Button>
      <Button type="submit" disabled={busy}>{busy ? <><Spinner />Hazırlanıyor</> : primary}</Button>
    </div>
  );

  return (
    <>
      <div className={styles.stepper}>
        <div className={styles.stepperTop}><span>Adım {index + 1} / {flow.length}</span><strong>{LABELS[stepKey]}</strong></div>
        <div className={styles.segments} role="progressbar" aria-label="Kayıt ilerlemesi" aria-valuemin={1} aria-valuemax={flow.length} aria-valuenow={index + 1} aria-valuetext={`${LABELS[stepKey]}, adım ${index + 1} / ${flow.length}`}>
          {flow.map((key, position) => <span key={key} data-state={position === index ? "current" : position < index ? "done" : "todo"} />)}
        </div>
      </div>
      <div className={`${styles.cardBody} ${styles.stepViewport}`}>
        <AnimatePresence mode="wait" initial={false} custom={direction}>
          <m.div
            key={stepKey}
            custom={direction}
            variants={{
              enter: (dir: number) => ({ opacity: 0, transform: `translateX(${dir * offset}px)` }),
              center: { opacity: 1, transform: "translateX(0px)" },
              exit: (dir: number) => ({ opacity: 0, transform: `translateX(${dir * -offset * 0.7}px)` }),
            }}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ duration: reducedMotion ? 0 : 0.24, ease: EASE_OUT }}
          >
            {stepKey === "done" ? (
              <m.span className={styles.doneMark} initial={reducedMotion ? false : { opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={reducedMotion ? { duration: 0 } : { type: "spring", duration: 0.45, bounce: 0.3, delay: 0.08 }} aria-hidden="true">
                <Check size={30} weight="bold" />
              </m.span>
            ) : null}
            <AuthHead headingRef={headingRef} title={header.title} description={header.description} align={stepKey === "done" ? "center" : "start"} />

            {stepKey === "account" ? (
              <div className={styles.stack}>
                <form className={styles.stack} onSubmit={(event) => void submit(event)} noValidate>
                  {/* Bot tuzağı: ekranda ve ekran okuyucuda yok, sekmeyle odaklanmaz; otomatik doldurma da kapalı. */}
                  <Input name="website" type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" defaultValue="" onChange={(event) => { trapValue.current = event.target.value; }} style={{ position: "absolute", left: "-10000px", width: 1, height: 1, opacity: 0 }} />
                  <div className={styles.two}>
                    <Field id="su-first" label="Ad"><Input id="su-first" value={form.firstName} onChange={(event) => update("firstName", event.target.value)} autoComplete="given-name" /></Field>
                    <Field id="su-last" label="Soyad"><Input id="su-last" value={form.lastName} onChange={(event) => update("lastName", event.target.value)} autoComplete="family-name" /></Field>
                  </div>
                  <Field id="su-email" label="İş e-postası"><Input id="su-email" type="email" value={form.email} onChange={(event) => update("email", event.target.value)} autoComplete="email" placeholder="ad@sirketiniz.com" /></Field>
                  <Field id="su-phone" label="Cep telefonu" optional hint="Hesap güvenliği ve kritik uyarılar için; pazarlama amacıyla kullanılmaz.">
                    <PhoneField id="su-phone" country={form.phoneCountry} onCountryChange={(code) => update("phoneCountry", code)} value={form.phone} onValueChange={(value) => update("phone", value)} placeholder={form.phoneCountry === "TR" ? "532 000 00 00" : "Telefon numarası"} describedBy="su-phone-hint" />
                  </Field>
                  {error ? <FormMessage>{error}</FormMessage> : null}
                  <Button className={styles.primary} type="submit">Devam <ArrowRight size={18} /></Button>
                </form>
                <p className={styles.switch}>Zaten hesabınız var mı? <Link href="/giris" onClick={(event) => { if (onLogin) { event.preventDefault(); onLogin(); } }}>Giriş yapın</Link></p>
                <Divider>veya</Divider>
                <GoogleButton verb="kayıt ol" mode="signup" />
                {googleNote ? <FormMessage tone="info">{googleNote}</FormMessage> : null}
              </div>
            ) : null}

            {stepKey === "security" ? (
              <form className={styles.stack} onSubmit={(event) => void submit(event)} noValidate>
                {!via ? (
                  <>
                    <Field id="su-pass" label="Şifre">
                      <PasswordInput id="su-pass" value={form.password} onChange={(value) => update("password", value)} autoComplete="new-password" describedBy="su-pass-strength" />
                      <PasswordStrength id="su-pass-strength" value={form.password} />
                    </Field>
                    <Field id="su-pass-again" label="Şifre tekrar"><PasswordInput id="su-pass-again" value={form.passwordAgain} onChange={(value) => update("passwordAgain", value)} autoComplete="new-password" /></Field>
                  </>
                ) : null}
                <div className={styles.consents}>
                  <div className={styles.check}>
                    <Checkbox id="su-terms" checked={form.terms} onCheckedChange={(checked) => update("terms", checked === true)} aria-labelledby="su-terms-label" />
                    <span id="su-terms-label"><Link href="/legal/kullanim-kosullari" target="_blank">Kullanım Koşulları</Link>&apos;nı ve <Link href="/legal/kabul-edilebilir-kullanim" target="_blank">Kabul Edilebilir Kullanım Politikası</Link>&apos;nı okudum, kabul ediyorum. 18 yaşından büyüğüm. <em>Zorunlu</em></span>
                  </div>
                  <p className={styles.consentInfo}>Kişisel verileriniz <Link href="/legal/kvkk-aydinlatma-metni" target="_blank">KVKK Aydınlatma Metni</Link> ve <Link href="/legal/gizlilik-politikasi" target="_blank">Gizlilik Politikası</Link> kapsamında işlenir.</p>
                  <div className={styles.check}>
                    <Checkbox id="su-marketing" checked={form.marketing} onCheckedChange={(checked) => update("marketing", checked === true)} aria-labelledby="su-marketing-label" />
                    <span id="su-marketing-label">Kampanya ve ürün duyurularını e-posta/SMS ile almak istiyorum (<Link href="/legal/acik-riza-pazarlama" target="_blank">Açık Rıza Metni</Link>). <em>İsteğe bağlı</em></span>
                  </div>
                  <div className={styles.check}>
                    <Checkbox id="su-transfer" checked={form.transfer} onCheckedChange={(checked) => update("transfer", checked === true)} aria-labelledby="su-transfer-label" />
                    <span id="su-transfer-label">Yapay zekâ ve barındırma hizmetleri için verilerimin yurt dışına aktarılmasına rıza veriyorum (<Link href="/legal/acik-riza-yurt-disi-aktarim" target="_blank">Açık Rıza Metni</Link>). <em>İsteğe bağlı</em></span>
                  </div>
                </div>
                {error ? <FormMessage>{error}</FormMessage> : null}
                {actions(<>Devam <ArrowRight size={18} /></>)}
              </form>
            ) : null}

            {stepKey === "profile" ? (
              <form className={styles.stack} onSubmit={(event) => void submit(event)} noValidate>
                <div className={styles.field}>
                  <span className={styles.groupLabel} id="su-work-label">Nasıl çalışıyorsunuz?</span>
                  <div className={styles.workGrid} role="radiogroup" aria-labelledby="su-work-label">
                    {WORK_TYPES.map((type) => (
                      <Button key={type.value} type="button" variant="outline" role="radio" aria-checked={form.workType === type.value} aria-label={`${type.label}: ${type.hint}`} className={styles.workItem} onClick={() => update("workType", type.value)}>
                        <strong>{type.label}</strong><small>{type.hint}</small>
                      </Button>
                    ))}
                  </div>
                </div>
                <Field id="su-position" label="Pozisyonunuz" hint="Listede yoksa kendiniz yazabilirsiniz.">
                  <Combobox id="su-position" value={form.position} onValueChange={(value) => update("position", value)} options={POSITIONS} allowCustom placeholder="Ör. Operasyon müdürü" aria-describedby="su-position-hint" />
                </Field>
                {workNeedsPlace ? (
                  <Field id="su-workplace" label={form.workType === "agency" ? "Ajans / şirket adı" : "Çalıştığınız şirket"}>
                    <Input id="su-workplace" value={form.workplace} onChange={(event) => update("workplace", event.target.value)} autoComplete="organization" />
                  </Field>
                ) : null}
                <Field label="Ekibiniz kaç kişi?">
                  <UnifiedSelect value={form.teamSize} onValueChange={(value) => update("teamSize", value)} ariaLabel="Ekip büyüklüğü seç" placeholder="Seçin" options={TEAM_SIZES} className={styles.select} />
                </Field>
                {error ? <FormMessage>{error}</FormMessage> : null}
                {actions(<>Devam <ArrowRight size={18} /></>)}
              </form>
            ) : null}

            {stepKey === "about" ? (
              <form className={styles.stack} onSubmit={(event) => void submit(event)} noValidate>
                <Field id="su-heard" label="Qualytiq'i nereden duydunuz?" optional hint="Listede yoksa yazabilirsiniz.">
                  <Combobox id="su-heard" value={form.heardFrom} onValueChange={(value) => update("heardFrom", value)} options={HEARD_FROM} allowCustom aria-describedby="su-heard-hint" />
                </Field>
                <div className={styles.field}>
                  <span className={styles.groupLabel}>Hedefleriniz <small>İsteğe bağlı · birden fazla seçebilirsiniz</small></span>
                  <ChipGroup label="Hedefler" options={GOALS.map((goal) => ({ value: goal, label: goal }))} value={form.goals} onChange={(goals) => update("goals", goals)} showCheck />
                </div>
                <div className={styles.field}>
                  <span className={styles.groupLabel}>Yorum aldığınız platformlar <small>İsteğe bağlı</small></span>
                  <ChipGroup label="Platformlar" options={REVIEW_PLATFORMS.map((platform) => ({ value: platform, label: platform }))} value={form.platforms} onChange={(platforms) => update("platforms", platforms)} showCheck />
                </div>
                {error ? <FormMessage>{error}</FormMessage> : null}
                {actions(<>Devam <ArrowRight size={18} /></>)}
              </form>
            ) : null}

            {stepKey === "business" ? (
              <div className={styles.stack}>
                <div className={styles.choice}>
                  <Button type="button" variant="outline" className={styles.choiceItem} onClick={() => choose("create")} aria-label="Yeni işletme oluştur: şubeleri, ekibi ve aboneliği siz yönetirsiniz">
                    <span><Store size={20} /></span><strong>Yeni işletme oluştur</strong><small>Şubeleri, ekibi ve aboneliği siz yönetirsiniz.</small>
                  </Button>
                  <Button type="button" variant="outline" className={styles.choiceItem} onClick={() => choose("join")} aria-label="Mevcut işletmeye katıl: yöneticinizin davet koduyla">
                    <span><Users size={20} /></span><strong>Mevcut işletmeye katıl</strong><small>Yöneticinizin gönderdiği davet koduyla katılın.</small>
                  </Button>
                </div>
                <Button type="button" variant="ghost" onClick={back}><ArrowLeft size={18} />Geri</Button>
              </div>
            ) : null}

            {stepKey === "details" ? (
              <form className={styles.stack} onSubmit={(event) => void submit(event)} noValidate>
                <div className={styles.logoRow}>
                  <span className={styles.logoPreview}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- yerel önizleme (data URL) */}
                    {form.logo ? <img src={form.logo} alt="Yüklenen işletme logosu önizlemesi" /> : <ImagePlus size={22} aria-hidden="true" />}
                  </span>
                  <div>
                    <strong>İşletme logosu</strong>
                    <p className={styles.hint}>PNG, JPG, WebP veya SVG · en fazla 1 MB · kare önerilir</p>
                    <div className={styles.logoActions}>
                      <Button type="button" variant="outline" onClick={() => logoInput.current?.click()}>{form.logo ? "Değiştir" : "Logo yükle"}</Button>
                      {form.logo ? <Button type="button" variant="ghost" onClick={() => update("logo", null)}><Trash2 size={16} />Kaldır</Button> : null}
                    </div>
                    <Input ref={logoInput} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={onLogo} />
                  </div>
                </div>
                <div className={styles.two}>
                  <Field id="su-biz" label="İşletme / marka adı"><Input id="su-biz" value={form.bizName} onChange={(event) => update("bizName", event.target.value)} autoComplete="organization" placeholder="Ör. Kahve Durağı" /></Field>
                  <Field id="su-legal" label="Ticari unvan" optional><Input id="su-legal" value={form.legalName} onChange={(event) => update("legalName", event.target.value)} placeholder="Ör. Durak Gıda Ltd. Şti." /></Field>
                </div>
                <Field id="su-sector" label="Sektör" hint="Arayın ya da listede yoksa kendi sektörünüzü yazın.">
                  <Combobox id="su-sector" value={form.sector} onValueChange={(value) => update("sector", value)} options={SECTORS} allowCustom placeholder="Ör. Kafe, diş kliniği, butik otel…" aria-describedby="su-sector-hint" />
                </Field>
                <Field id="su-desc" label="Kısa açıklama" optional hint={`${form.description.length}/240 · AI yanıtlarının tonunu ayarlamak için kullanılır.`}>
                  <Textarea id="su-desc" rows={3} maxLength={240} value={form.description} onChange={(event) => update("description", event.target.value)} placeholder="Ne sunuyorsunuz, müşterileriniz kimler?" aria-describedby="su-desc-hint" />
                </Field>
                <Field id="su-web" label="Web sitesi" optional><Input id="su-web" type="url" inputMode="url" value={form.website} onChange={(event) => update("website", event.target.value)} placeholder="sirketiniz.com" autoComplete="url" /></Field>
                {error ? <FormMessage>{error}</FormMessage> : null}
                {actions(<>Devam <ArrowRight size={18} /></>)}
              </form>
            ) : null}

            {stepKey === "contact" ? (
              <form className={styles.stack} onSubmit={(event) => void submit(event)} noValidate>
                <div className={styles.two}>
                  <Field label="Ülke"><CountrySelect id="su-country" value={form.country} onValueChange={(code) => setForm((current) => ({ ...current, country: code, bizPhoneCountry: current.bizPhone ? current.bizPhoneCountry : code }))} aria-label="İşletmenin bulunduğu ülke" /></Field>
                  <Field id="su-city" label="Şehir"><Input id="su-city" value={form.city} onChange={(event) => update("city", event.target.value)} autoComplete="address-level2" placeholder="Ör. İstanbul" /></Field>
                </div>
                <Field id="su-bphone" label="İşletme telefonu">
                  <PhoneField id="su-bphone" country={form.bizPhoneCountry} onCountryChange={(code) => update("bizPhoneCountry", code)} value={form.bizPhone} onValueChange={(value) => update("bizPhone", value)} placeholder={form.bizPhoneCountry === "TR" ? "212 000 00 00" : "Telefon numarası"} />
                </Field>
                <Field id="su-bemail" label="İşletme e-postası"><Input id="su-bemail" type="email" value={form.bizEmail} onChange={(event) => update("bizEmail", event.target.value)} placeholder="info@sirketiniz.com" autoComplete="email" /></Field>
                <div className={styles.two}>
                  <Field id="su-district" label="İlçe" optional><Input id="su-district" value={form.district} onChange={(event) => update("district", event.target.value)} autoComplete="address-level3" /></Field>
                  <Field id="su-tax" label="Vergi no" optional><Input id="su-tax" inputMode="numeric" value={form.taxNumber} onChange={(event) => update("taxNumber", event.target.value)} /></Field>
                </div>
                <Field id="su-address" label="Açık adres"><Textarea id="su-address" rows={2} value={form.address} onChange={(event) => update("address", event.target.value)} autoComplete="street-address" placeholder="Mahalle, cadde, no" /></Field>
                {/* Ekip büyüklüğü Profil adımında soruluyor; burada yalnız lokasyon sayısı kalır (aynı soru iki kez sorulmaz). */}
                <Field label="Lokasyon sayısı"><UnifiedSelect value={form.branches} onValueChange={(value) => update("branches", value)} ariaLabel="Lokasyon sayısı seç" placeholder="Seçin" options={BRANCH_COUNTS} className={styles.select} /></Field>
                <Field id="su-gbp" label="Google İşletme Profili bağlantısı" optional hint="Yorumları içe aktarmayı hızlandırır; sonra da bağlayabilirsiniz.">
                  <Input id="su-gbp" type="url" value={form.googleProfile} onChange={(event) => update("googleProfile", event.target.value)} placeholder="https://maps.app.goo.gl/…" aria-describedby="su-gbp-hint" />
                </Field>
                {error ? <FormMessage>{error}</FormMessage> : null}
                {actions(<>İşletmeyi oluştur <ArrowRight size={18} /></>)}
              </form>
            ) : null}

            {stepKey === "invite" ? (
              <form className={styles.stack} onSubmit={(event) => void submit(event)} noValidate>
                <Field id="su-invite" label="Davet bağlantısı veya kodu" hint="Yöneticinizin Ekip › Davetler'den paylaştığı bağlantıyı olduğu gibi yapıştırın; kod, bağlantının sonundaki bölümdür.">
                  <Input id="su-invite" value={form.invite} onChange={(event) => update("invite", event.target.value)} autoComplete="off" spellCheck={false} placeholder={INVITE_PLACEHOLDER} aria-describedby="su-invite-hint" />
                </Field>
                {error ? <FormMessage>{error}</FormMessage> : null}
                {actions(<>İşletmeye katıl <ArrowRight size={18} /></>)}
              </form>
            ) : null}

            {stepKey === "done" ? (
              <div className={styles.done}>
                <dl className={styles.summary}>
                  {path === "create" && form.logo ? (
                    <div className={styles.summaryLogo}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- yerel önizleme (data URL) */}
                      <img src={form.logo} alt={`${form.bizName} logosu`} />
                    </div>
                  ) : null}
                  <div><dt>Hesap</dt><dd>{`${form.firstName} ${form.lastName}`.trim()}</dd></div>
                  <div><dt>Pozisyon</dt><dd>{form.position}</dd></div>
                  <div><dt>İşletme</dt><dd>{path === "create" ? form.bizName : "Davetle katılım"}</dd></div>
                  {path === "create" ? <div><dt>Sektör</dt><dd>{form.sector}</dd></div> : null}
                  {path === "create" ? <div><dt>Konum</dt><dd>{[form.district, form.city, getCountry(form.country)?.name].filter(Boolean).join(", ")}</dd></div> : null}
                  <div><dt>Rol</dt><dd>{path === "create" ? "Owner (işletme sahibi)" : "Davetteki rol"}</dd></div>
                </dl>
                {chosenPlan && path === "create" ? (
                  <>
                    <Button className={styles.primary} type="button" onClick={() => router.push(`/dashboard/billing?target=${chosenPlan.id}&cycle=${chosenPlan.cycle}#subscription`)}>{chosenPlan.name} paketini satın al <ArrowRight size={18} /></Button>
                    <Button type="button" variant="ghost" onClick={() => router.push(DASHBOARD_PATH)}>Önce 14 gün ücretsiz deneyeceğim</Button>
                  </>
                ) : <Button className={styles.primary} type="button" onClick={() => router.push(DASHBOARD_PATH)}>Panele git <ArrowRight size={18} /></Button>}
              </div>
            ) : null}
          </m.div>
        </AnimatePresence>
      </div>
    </>
  );
}
