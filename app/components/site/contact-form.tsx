"use client";
/* eslint-disable @next/next/no-html-link-for-pages -- Yasal metin ve kayıt düz bağlantıdır. */

import { useState, type FormEvent } from "react";
import { CircleCheck, LoaderCircle, Send } from "./icons";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { UnifiedSelect } from "@/components/ui/controls";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSiteConfig } from "@/lib/site/site-config";
import pages from "./pages.module.css";

/* İletişim formu: POST /api/public/contact (lib/site/leads.ts). `?konu=enterprise|entegrasyon|satis|ortaklik|diger` konuyu önceden seçer. */

const TOPICS = [
  { value: "sales", label: "Satış ve paketler" },
  { value: "enterprise", label: "Enterprise teklifi" },
  { value: "integration", label: "Entegrasyon talebi" },
  { value: "partnership", label: "İş ortaklığı" },
  { value: "other", label: "Diğer" },
];
const BRANCHES = ["1", "2–5", "6–20", "21–100", "100+"].map((value) => ({ value, label: value === "1" ? "Tek işletme" : `${value} şube` }));
const QUERY_TOPIC: Record<string, string> = { enterprise: "enterprise", entegrasyon: "integration", satis: "sales", ortaklik: "partnership", diger: "other" };

export function ContactForm({ initialTopic }: { initialTopic?: string }) {
  const [form, setForm] = useState({ name: "", email: "", company: "", phone: "", topic: QUERY_TOPIC[initialTopic ?? ""] ?? "sales", branches: "1", message: "", website: "" });
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const revealDone = (node: HTMLDivElement | null) => {
    if (!node) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    node.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    node.focus({ preventScroll: true });
  };
  // /admin › Site › Site ayarları formu kapatabilir; o zaman doğrudan e-posta önerilir.
  const { contact } = useSiteConfig();

  const set = (key: keyof typeof form) => (value: string) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/public/contact", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...form, consent }) });
      const data = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) { setError(data.error ?? "Mesajınız gönderilemedi."); return; }
      setDone(true);
    } catch {
      setError("Bağlantı kurulamadı. Tekrar deneyin.");
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      // Form yerini teşekkür kartına bırakınca kart görünür alana getirilir ve odak ona taşınır (alt kısımda gönderen boş kart görmesin).
      <div className={pages.formDone} role="status" tabIndex={-1} ref={revealDone}>
        <CircleCheck size={28} aria-hidden="true" />
        <h2>Mesajınız bize ulaştı</h2>
        <p>Teşekkürler {form.name.split(" ")[0]}. Talebiniz ekibimize iletildi; {form.email} adresine e-postayla dönüş yapacağız.</p>
        <p>Beklerken ürünü kendiniz deneyebilirsiniz: <a href="/signup">14 gün ücretsiz başlayın</a>.</p>
      </div>
    );
  }

  if (!contact) {
    return (
      <div className={pages.formDone} role="status">
        <Send size={28} aria-hidden="true" />
        <h2>Form şu an kapalı</h2>
        <p>Bize doğrudan <a href="mailto:destek@qualytiq.com">destek@qualytiq.com</a> adresinden yazabilirsiniz; aynı ekibe ulaşır.</p>
      </div>
    );
  }

  return (
    <form className={pages.form} onSubmit={(event) => void submit(event)} noValidate={false} aria-label="İletişim formu">
      <div className={pages.formRow}>
        <div className={pages.field}><label htmlFor="lead-name">Ad soyad</label><Input id="lead-name" required minLength={2} maxLength={120} autoComplete="name" value={form.name} onChange={(event) => set("name")(event.target.value)} /></div>
        <div className={pages.field}><label htmlFor="lead-email">İş e-postası</label><Input id="lead-email" type="email" required maxLength={160} autoComplete="email" value={form.email} onChange={(event) => set("email")(event.target.value)} /></div>
      </div>
      <div className={pages.formRow}>
        <div className={pages.field}><label htmlFor="lead-company">Şirket <small>(isteğe bağlı)</small></label><Input id="lead-company" maxLength={160} autoComplete="organization" value={form.company} onChange={(event) => set("company")(event.target.value)} /></div>
        <div className={pages.field}><label htmlFor="lead-phone">Telefon <small>(isteğe bağlı)</small></label><Input id="lead-phone" type="tel" maxLength={40} autoComplete="tel" value={form.phone} onChange={(event) => set("phone")(event.target.value)} /></div>
      </div>
      <div className={pages.formRow}>
        <div className={pages.field}><span className={pages.fieldLabel}>Konu</span><UnifiedSelect ariaLabel="Konu" value={form.topic} onValueChange={set("topic")} options={TOPICS} /></div>
        <div className={pages.field}><span className={pages.fieldLabel}>İşletme sayısı</span><UnifiedSelect ariaLabel="İşletme sayısı" value={form.branches} onValueChange={set("branches")} options={BRANCHES} /></div>
      </div>
      <div className={pages.field}>
        <label htmlFor="lead-message">Mesajınız</label>
        <Textarea id="lead-message" required minLength={10} maxLength={4000} rows={6} value={form.message} onChange={(event) => set("message")(event.target.value)} placeholder="Hangi platformları kullanıyorsunuz, ayda kaç yorum alıyorsunuz, neye ihtiyacınız var?" />
      </div>
      <div className={pages.honeypot} aria-hidden="true">
        <label htmlFor="lead-website">Web sitesi</label>
        <input id="lead-website" tabIndex={-1} autoComplete="off" value={form.website} onChange={(event) => set("website")(event.target.value)} />
      </div>
      <div className={pages.consent}>
        <Checkbox id="lead-consent" checked={consent} onCheckedChange={(value) => setConsent(value === true)} />
        <label htmlFor="lead-consent">Talebime dönüş yapılması için iletişim bilgilerimin işlenmesine ilişkin <a href="/legal/kvkk-aydinlatma-metni">aydınlatma metnini</a> okudum.</label>
      </div>
      {error ? <p className={pages.formError} role="alert">{error}</p> : null}
      <Button type="submit" disabled={busy || !consent}>{busy ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : <Send size={16} aria-hidden="true" />}{busy ? "Gönderiliyor" : "Gönder"}</Button>
      <p className={pages.formNote}>Bilgileriniz yalnız talebinize dönmek için kullanılır; pazarlama listesine eklenmez.</p>
    </form>
  );
}
