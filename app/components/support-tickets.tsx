"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ChevronDown, LifeBuoy, LoaderCircle, MessageSquareText, Plus, RotateCcw, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { UnifiedSelect } from "@/components/ui/controls";
import {
  TICKET_CATEGORIES, TICKET_PRIORITIES, TICKET_STATUS_LABELS,
  createTicket, listTickets, replyTicket, setTicketStatus,
  type CustomerTicket, type TicketPriority,
} from "@/lib/customer/client";
import { cn } from "@/lib/utils";
import { useAccountProfile } from "@/lib/use-account-profile";
import styles from "./support-tickets.module.css";

/*
 * Hesabım > Destek taleplerim. Talepler platform veritabanına yazılır ve /admin → Destek talepleri'ne düşer;
 * ekibin yanıtları burada aynı konuşmada görünür. Yöneticilerin iç notları müşteriye gösterilmez.
 */

const formatDateTime = (iso: string) => new Date(iso).toLocaleString("tr-TR", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const categoryLabel = (value: string) => TICKET_CATEGORIES.find((item) => item.value === value)?.label ?? "Diğer";

export function SupportTicketsSection({ notify }: { notify: (message: string) => void }) {
  const [tickets, setTickets] = useState<CustomerTicket[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [retrying, setRetrying] = useState(false);
  const [composing, setComposing] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setTickets(await listTickets());
      setLoadError("");
    } catch (error) {
      // Hata boş liste sayılmaz: "Henüz talebiniz yok" yerine hata ve "Tekrar dene" gösterilir.
      setLoadError(error instanceof Error ? error.message : "Talepler yüklenemedi.");
    }
  }, []);
  const retry = async () => { setRetrying(true); await refresh(); setRetrying(false); };

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => { void refresh(); });
    const onFocus = () => { void refresh(); };
    window.addEventListener("focus", onFocus);
    return () => { window.cancelAnimationFrame(frame); window.removeEventListener("focus", onFocus); };
  }, [refresh]);

  const openCount = tickets?.filter((ticket) => ticket.status === "open" || ticket.status === "pending").length ?? 0;

  return (
    <section className="account-section" aria-labelledby="support-title">
      <header>
        <span className="account-section-icon" aria-hidden="true"><LifeBuoy size={19} /></span>
        <div><h2 id="support-title">Talepler</h2><p>{tickets === null ? "Ekibimizin yanıtları bu sayfada, ilgili talebin konuşmasında görünür." : `${openCount} açık talep · ekibimizin yanıtları bu sayfada, ilgili talebin konuşmasında görünür.`}</p></div>
        <div className="account-section-action"><Button type="button" onClick={() => setComposing((value) => !value)} aria-expanded={composing}><Plus size={16} aria-hidden="true" />{composing ? "Vazgeç" : "Yeni talep"}</Button></div>
      </header>
      <div className="account-section-body">

      {composing ? <NewTicketForm onCreated={(id) => { setComposing(false); setOpenId(id); notify("Talebiniz destek ekibine iletildi."); void refresh(); }} /> : null}
      {loadError ? (
        <div className={styles.loadError} role="alert">
          <p className={styles.error}>{loadError}</p>
          <Button type="button" variant="outline" onClick={() => void retry()} disabled={retrying}>{retrying ? <LoaderCircle size={16} className={styles.spin} aria-hidden="true" /> : <RotateCcw size={15} aria-hidden="true" />}Tekrar dene</Button>
        </div>
      ) : null}

      {tickets === null ? (loadError ? null : <p className={styles.muted} role="status"><LoaderCircle size={16} className={styles.spin} aria-hidden="true" />Talepler yükleniyor…</p>)
        : tickets.length === 0 ? (
          <div className={styles.empty}>
            <span><LifeBuoy size={20} aria-hidden="true" /></span>
            <strong>Henüz destek talebiniz yok</strong>
            <p>Hesap, abonelik, bağlantı veya AI yanıtlarıyla ilgili bir sorununuz olduğunda talep açın; durumunu buradan izleyin.</p>
            {composing ? null : <Button type="button" variant="outline" onClick={() => setComposing(true)}>Talep oluştur</Button>}
          </div>
        ) : (
          <ul className={styles.list}>
            {tickets.map((ticket) => (
              <TicketItem key={ticket.id} ticket={ticket} open={openId === ticket.id} onToggle={() => setOpenId(openId === ticket.id ? null : ticket.id)} onChanged={(message) => { notify(message); void refresh(); }} />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function NewTicketForm({ onCreated }: { onCreated: (id: string) => void }) {
  const profile = useAccountProfile();
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState<string>("account");
  const [priority, setPriority] = useState<TicketPriority>("normal");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (subject.trim().length < 4) { setError("Konu en az 4 karakter olmalı."); return; }
    if (body.trim().length < 10) { setError("Sorunu en az 10 karakterle açıklayın."); return; }
    if (!profile.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError("Size ulaşabileceğimiz e-posta adresini yazın."); return; }
    setBusy(true);
    setError("");
    try {
      const { id } = await createTicket({ subject: subject.trim(), category, priority, body: body.trim(), email: profile.email ? undefined : email.trim() });
      onCreated(id);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Talep gönderilemedi.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      {profile.email ? null : <div className={styles.field}><Label htmlFor="ticket-email">İletişim e-postası</Label><Input id="ticket-email" type="email" autoComplete="email" value={email} maxLength={160} onChange={(event) => setEmail(event.target.value)} placeholder="ornek@isletme.com" /></div>}
      <div className={styles.field}><Label htmlFor="ticket-subject">Konu</Label><Input id="ticket-subject" value={subject} maxLength={140} onChange={(event) => setSubject(event.target.value)} placeholder="Ör. Google bağlantısı yorum çekmiyor" /></div>
      <div className={styles.row}>
        <div className={styles.field}><Label>Kategori</Label><UnifiedSelect value={category} onValueChange={setCategory} ariaLabel="Kategori" options={TICKET_CATEGORIES.map((item) => ({ value: item.value, label: item.label }))} /></div>
        <div className={styles.field}><Label>Öncelik</Label><UnifiedSelect value={priority} onValueChange={(value) => setPriority(value as TicketPriority)} ariaLabel="Öncelik" options={TICKET_PRIORITIES} /></div>
      </div>
      <div className={styles.field}><Label htmlFor="ticket-body">Açıklama</Label><Textarea id="ticket-body" rows={5} maxLength={5000} value={body} onChange={(event) => setBody(event.target.value)} placeholder="Ne oldu, hangi sayfadaydınız, ne bekliyordunuz?" /></div>
      {error ? <p className={styles.error} role="alert">{error}</p> : null}
      <div className={styles.actions}><Button type="submit" disabled={busy}>{busy ? <LoaderCircle size={16} className={styles.spin} aria-hidden="true" /> : <Send size={16} aria-hidden="true" />}Talebi gönder</Button></div>
    </form>
  );
}

function TicketItem({ ticket, open, onToggle, onChanged }: { ticket: CustomerTicket; open: boolean; onToggle: () => void; onChanged: (message: string) => void }) {
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const closed = ticket.status === "resolved" || ticket.status === "closed";
  const answered = ticket.messages.at(-1)?.author_type === "admin";

  const run = async (action: () => Promise<unknown>, message: string) => {
    setBusy(true);
    setError("");
    try { await action(); onChanged(message); } catch (failure) { setError(failure instanceof Error ? failure.message : "İşlem tamamlanamadı."); } finally { setBusy(false); }
  };

  return (
    <li className={cn(styles.ticket, open && styles.ticketOpen)}>
      <button type="button" className={styles.ticketHead} onClick={onToggle} aria-expanded={open}>
        <span className={styles.ticketIcon}><MessageSquareText size={16} aria-hidden="true" /></span>
        <span className={styles.ticketTitle}><strong>#{ticket.number} · {ticket.subject}</strong><small>{categoryLabel(ticket.category)} · son güncelleme {formatDateTime(ticket.updated_at)}</small></span>
        <span className={cn(styles.status, styles[`status-${ticket.status}`])}>{answered && !closed ? "Yanıt geldi" : TICKET_STATUS_LABELS[ticket.status]}</span>
        <ChevronDown size={16} className={styles.chevron} aria-hidden="true" />
      </button>
      {open ? (
        <div className={styles.thread}>
          <ol className={styles.messages}>
            {ticket.messages.map((message) => (
              <li key={message.id} className={message.author_type === "admin" ? styles.fromTeam : styles.fromMe}>
                <header><strong>{message.author_type === "admin" ? `${message.author} · Qualytiq Destek` : "Siz"}</strong><time>{formatDateTime(message.created_at)}</time></header>
                <p>{message.body}</p>
              </li>
            ))}
          </ol>
          {closed ? (
            <div className={styles.actions}><span className={styles.muted}>Bu talep çözüldü olarak kapatıldı.</span><Button type="button" variant="outline" disabled={busy} onClick={() => void run(() => setTicketStatus(ticket.id, "open"), "Talep yeniden açıldı.")}><RotateCcw size={15} aria-hidden="true" />Yeniden aç</Button></div>
          ) : (
            <form className={styles.replyForm} onSubmit={(event) => { event.preventDefault(); if (reply.trim().length < 2) return; void run(async () => { await replyTicket(ticket.id, reply.trim()); setReply(""); }, "Mesajınız gönderildi."); }}>
              <Label htmlFor={`reply-${ticket.id}`} className="sr-only">Yanıtınız</Label>
              <Textarea id={`reply-${ticket.id}`} rows={3} maxLength={5000} value={reply} onChange={(event) => setReply(event.target.value)} placeholder="Ek bilgi veya yanıtınızı yazın" />
              <div className={styles.actions}>
                <Button type="button" variant="ghost" disabled={busy} onClick={() => void run(() => setTicketStatus(ticket.id, "resolved"), "Talep çözüldü olarak kapatıldı.")}>Sorunum çözüldü</Button>
                <Button type="submit" disabled={busy || reply.trim().length < 2}>{busy ? <LoaderCircle size={16} className={styles.spin} aria-hidden="true" /> : <Send size={15} aria-hidden="true" />}Gönder</Button>
              </div>
            </form>
          )}
          {error ? <p className={styles.error} role="alert">{error}</p> : null}
        </div>
      ) : null}
    </li>
  );
}
