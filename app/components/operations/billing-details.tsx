"use client";

import { AlertTriangle, LoaderCircle } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { CountrySelect } from "@/components/ui/country-select";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { saveBillingProfile, type BillingProfile, type BillingProfileState } from "@/lib/billing/client";
import { PROFILE_ORDER, profileProblems } from "@/lib/billing/profile";
import { cn } from "@/lib/utils";
import styles from "./operations.module.css";

type Problems = BillingProfileState["problems"];

/**
 * Fatura bilgileri formu (Paket seç ve Ödeme yöntemi ekranlarında aynı bileşen). Kayıt Şirket ayarları › Şirket kimliği ile aynı
 * alanlara yazılır; Paddle ödeme penceresi bu bilgilerle önceden dolu açılır ve fatura bu bilgilerle kesilir.
 */
export function BillingDetailsForm({ initial, problems: initialProblems = {}, submitLabel = "Fatura bilgilerini kaydet", onSaved, onCancel }: {
  initial: BillingProfile;
  problems?: Problems;
  submitLabel?: string;
  onSaved: (state: BillingProfileState) => void;
  onCancel?: () => void;
}) {
  const [form, setForm] = useState<BillingProfile>(initial);
  const [problems, setProblems] = useState<Problems>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const business = form.kind === "business";
  const turkey = form.country === "TR";
  const set = <K extends keyof BillingProfile>(key: K, value: BillingProfile[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setProblems((current) => { const next = { ...current }; delete next[key]; return next; });
  };
  // Eksikler yalnız kullanıcı göndermeye çalıştıktan sonra gösterilir (açılışta kırmızı form olmasın).
  const visible: Problems = problems;
  void initialProblems;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    // Sunucuyla aynı kurallar önce istemcide: bütün eksikler alanların altında görünür, odak ilk eksik alana gider.
    const found = profileProblems(form);
    const first = PROFILE_ORDER.find((key) => found[key]);
    if (first) {
      setProblems(found);
      window.requestAnimationFrame(() => document.getElementById(`bill-${first}`)?.focus());
      return;
    }
    setBusy(true);
    try {
      const state = await saveBillingProfile(form);
      setProblems({});
      onSaved(state);
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : "Fatura bilgileri kaydedilemedi.";
      setError(message);
    } finally {
      setBusy(false);
    }
  };

  const fieldError = (key: keyof BillingProfile) => (visible[key] ? <span id={`bill-${key}-error`} className={styles.fieldError} role="alert">{visible[key]}</span> : null);
  const aria = (key: keyof BillingProfile) => ({ "aria-invalid": visible[key] ? true : undefined, "aria-describedby": visible[key] ? `bill-${key}-error` : undefined });

  return (
    <form className={styles.detailStack} onSubmit={(event) => void submit(event)} noValidate aria-label="Fatura bilgileri">
      <SegmentedControl value={form.kind} onValueChange={(value) => set("kind", value as BillingProfile["kind"])} ariaLabel="Fatura türü" options={[{ value: "business", label: "Kurumsal" }, { value: "individual", label: "Bireysel" }]} className={styles.compactSegment} />
      <div className={styles.formGrid}>
        <div className={cn(styles.field, styles.fieldWide)}>
          <label className={styles.fieldLabel} htmlFor="bill-name">{business ? "Ticari unvan" : "Ad soyad"}</label>
          <Input id="bill-name" value={form.name} onChange={(event) => set("name", event.target.value)} autoComplete={business ? "organization" : "name"} maxLength={120} {...aria("name")} />
          {fieldError("name")}
        </div>
        {business || turkey ? (
          <div className={styles.field}>
            <label className={styles.fieldLabel} htmlFor="bill-taxNumber">{business ? (turkey ? "VKN / TCKN" : "Vergi numarası (VAT)") : "TCKN (isteğe bağlı)"}</label>
            <Input id="bill-taxNumber" value={form.taxNumber} onChange={(event) => set("taxNumber", event.target.value)} inputMode={turkey ? "numeric" : "text"} maxLength={20} {...aria("taxNumber")} />
            {fieldError("taxNumber")}
          </div>
        ) : null}
        {business && turkey ? (
          <div className={styles.field}>
            <label className={styles.fieldLabel} htmlFor="bill-taxOffice">Vergi dairesi</label>
            <Input id="bill-taxOffice" value={form.taxOffice} onChange={(event) => set("taxOffice", event.target.value)} maxLength={80} {...aria("taxOffice")} />
            {fieldError("taxOffice")}
          </div>
        ) : null}
        <div className={cn(styles.field, styles.fieldWide)}>
          <label className={styles.fieldLabel} htmlFor="bill-email">Fatura e-postası</label>
          <Input id="bill-email" type="email" value={form.email} onChange={(event) => set("email", event.target.value)} autoComplete="email" maxLength={120} {...aria("email")} />
          {fieldError("email")}
        </div>
        <div className={styles.field}>
          <span className={styles.fieldLabel} id="bill-country-label">Ülke</span>
          <CountrySelect id="bill-country" value={form.country} onValueChange={(code) => set("country", code)} aria-label="Fatura adresinin ülkesi" invalid={Boolean(visible.country)} />
          {fieldError("country")}
        </div>
        <div className={styles.field}>
          <label className={styles.fieldLabel} htmlFor="bill-city">Şehir</label>
          <Input id="bill-city" value={form.city} onChange={(event) => set("city", event.target.value)} autoComplete="address-level2" maxLength={60} {...aria("city")} />
          {fieldError("city")}
        </div>
        <div className={cn(styles.field, styles.fieldWide)}>
          <label className={styles.fieldLabel} htmlFor="bill-address">Fatura adresi</label>
          <Input id="bill-address" value={form.address} onChange={(event) => set("address", event.target.value)} autoComplete="street-address" placeholder="Mahalle, cadde, no, ilçe" maxLength={200} {...aria("address")} />
          {fieldError("address")}
        </div>
        <div className={styles.field}>
          <label className={styles.fieldLabel} htmlFor="bill-postalCode">Posta kodu{turkey ? " (isteğe bağlı)" : ""}</label>
          <Input id="bill-postalCode" value={form.postalCode} onChange={(event) => set("postalCode", event.target.value)} autoComplete="postal-code" maxLength={12} {...aria("postalCode")} />
          {fieldError("postalCode")}
        </div>
      </div>
      {error && !Object.keys(problems).length ? <p className={styles.saveError} role="alert"><AlertTriangle size={14} aria-hidden="true" />{error}</p> : null}
      <div className={styles.buttonRow}>
        <Button type="submit" disabled={busy}>{busy ? <LoaderCircle size={16} className={styles.spin} aria-hidden="true" /> : null}{submitLabel}</Button>
        {onCancel ? <Button type="button" variant="ghost" onClick={onCancel}>Vazgeç</Button> : null}
      </div>
    </form>
  );
}

/** Kayıtlı fatura bilgisinin kısa özeti (ödeme öncesi kontrol). */
export function billingSummary(profile: BillingProfile) {
  return [
    { label: profile.kind === "business" ? "Ticari unvan" : "Ad soyad", value: profile.name },
    ...(profile.taxNumber ? [{ label: profile.kind === "business" ? "Vergi no" : "TCKN", value: profile.taxOffice ? `${profile.taxNumber} · ${profile.taxOffice}` : profile.taxNumber }] : []),
    { label: "Adres", value: [profile.address, profile.postalCode, profile.city, profile.country].filter(Boolean).join(", ") },
    { label: "Fatura e-postası", value: profile.email },
  ];
}
