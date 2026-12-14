"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useCallback, useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { AnimatePresence, m } from "motion/react";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { ArrowRight, ArrowUp, Check, Copy, History, LoaderCircle, Maximize2, Plus, RotateCcw, ShieldCheck, Sparkles, Square, SquarePen, TriangleAlert, X } from "lucide-react";
import { Qubi } from "@/components/ui/qubi";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { archiveConversation, ASSISTANT_STORAGE_KEY, buildBotContext, describeBotError, executeBotAction, grantAiChatConsent, hasAiChatConsent, needsConfirmation, readConversations, sendBotMessage, splitBotActions, writeConversations, type StoredAssistantMessage, type StoredConversation } from "@/lib/bots/client";
import { isOffTopic, OFF_TOPIC_REPLY } from "@/lib/bots/scope";
import type { BotAction } from "@/lib/bots/types";
import { getBot } from "@/lib/bots/registry";
import { demoReviews } from "@/lib/demo/workspace-demo";
import styles from "./assistant.module.css";

/** Qubi geçmiş menüsünde saklanan en fazla sohbet sayısı (2026-12-11 kullanıcı kararı). */
const HISTORY_LIMIT = 7;

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const EASE = [0.23, 1, 0.32, 1] as const;

/* ---------- Hafif markdown: paragraf, liste, kalın, satır içi kod ---------- */

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("`") && part.endsWith("`")) return <code key={index}>{part.slice(1, -1)}</code>;
    return <Fragment key={index}>{part}</Fragment>;
  });
}

function RichText({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: { text: string; depth: number }[] } | null = null;
  const flush = () => {
    if (!list) return;
    const Tag = list.ordered ? "ol" : "ul";
    blocks.push(<Tag key={`l${blocks.length}`}>{list.items.map((item, index) => <li key={index} data-depth={item.depth || undefined}>{inline(item.text)}</li>)}</Tag>);
    list = null;
  };
  for (const rawLine of text.split("\n")) {
    const line = rawLine.trimEnd();
    const bullet = line.match(/^(\s*)[-*•]\s+(.*)$/);
    const ordered = line.match(/^(\s*)\d+[.)]\s+(.*)$/);
    if (bullet || ordered) {
      const isOrdered = Boolean(ordered);
      if (list && list.ordered !== isOrdered) flush();
      list ??= { ordered: isOrdered, items: [] };
      const match = (bullet ?? ordered)!;
      list.items.push({ text: match[2], depth: match[1].length >= 2 ? 1 : 0 });
      continue;
    }
    flush();
    if (!line.trim()) continue;
    const heading = line.match(/^#{1,4}\s+(.*)$/);
    blocks.push(<p key={`p${blocks.length}`} className={heading ? styles.richHeading : undefined}>{inline(heading ? heading[1] : line)}</p>);
  }
  flush();
  return <div className={styles.rich}>{blocks}</div>;
}


/** Yanıt beklenirken tek nötr durum; sunucunun gerçekte yapmadığı adımlar anlatılmaz. Duyuru tek canlı bölgeden yapılır. */
function ThinkingTicker() {
  return (
    <span className={styles.thinking}>
      {/* İki AI yıldızı: biri ilerler, diğeri arkasından gelir (reduced-motion'da durağan). */}
      <span className={styles.thinkingStars} aria-hidden="true">{[0, 1].map((index) => <svg key={index} viewBox="0 0 24 24" className={styles.thinkingStar}><path d="M12 2c.6 5.4 4.6 9.4 10 10-5.4.6-9.4 4.6-10 10-.6-5.4-4.6-9.4-10-10 5.4-.6 9.4-4.6 10-10Z" /></svg>)}</span>
      <span className={styles.thinkingText}>Yanıt hazırlanıyor…</span>
    </span>
  );
}

/** Ekran okuyucu duyurusu için yanıtın kısa hali (tam metin görünür akışta). */
const announceText = (text: string) => (text.length > 280 ? `${text.slice(0, 277)}…` : text);

/*
 * Qualytiq AI sohbeti. variant="page": panel içindeki tam sayfa; variant="widget": yardım merkezindeki
 * canlı destek penceresi (ayrı geçmiş, ayrı bot). Davranış ve üslup iki yüzeyde aynıdır.
 */
const noopSubscribe = () => () => undefined;

export function AssistantChat({ initialPrompt, navigate, botId, variant = "page", storageKey = ASSISTANT_STORAGE_KEY, externalPrompt, onClose, onExpand }: {
  initialPrompt?: string;
  navigate: (url: string) => void;
  botId?: string;
  /** panel: kenar çubuğundaki Qubi düğmesiyle sağdan açılan sohbet (2026-12-11). */
  variant?: "page" | "widget" | "inline" | "panel";
  storageKey?: string;
  /** Dışarıdan gönderilecek soru (ör. yardım aramasındaki "Qualytiq AI'a sor"); id değiştikçe gönderilir. */
  externalPrompt?: { id: number; text: string };
  onClose?: () => void;
  /** Panel başlığındaki "tam ekran" düğmesi: sohbeti /dashboard/chat sayfasında açar. */
  onExpand?: () => void;
}) {
  // İstemcide bot kimliği sabit listeden gelir; tanımsızsa varsayılan asistan.
  const BOT = getBot(botId) ?? getBot(undefined)!;
  // inline: ana sayfada sayfa değiştirmeden açılan sohbet; pencere düzeni widget ile aynıdır.
  const widget = variant === "widget" || variant === "inline";
  const inline = variant === "inline";
  const panel = variant === "panel";
  const pathname = usePathname() ?? "/dashboard/chat";
  const reducedMotion = useReducedMotion();
  const [history, setHistory] = useState<StoredConversation[]>([]);
  const [conversation, setConversation] = useState<StoredConversation | null>(null);
  const [firstName, setFirstName] = useState("");
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [copied, setCopied] = useState<{ id: string; ok: boolean } | null>(null);
  // Tek gizli canlı bölge: yalnız son yanıtı, bekleme başlangıcını ve eylem sonuçlarını duyurur.
  const [announcement, setAnnouncement] = useState("");
  // Hesap verisini değiştiren eylemlerin geri alma işlevleri (yalnız bu oturumda; saklanmaz).
  const undoRef = useRef(new Map<string, () => string>());
  // Onay bekleyen eylemler (tema, profil, tercih): yalnız kullanıcı "Onayla"ya basınca uygulanır; saklanmaz.
  const pendingRef = useRef(new Map<string, BotAction>());
  const conversationRef = useRef<StoredConversation | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const threadEnd = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const initialSent = useRef(false);
  // İzin: null = henüz okunmadı, false = izin ekranı gösterilir. İzin verilmeden gelen soru kuyrukta bekler.
  const [consented, setConsented] = useState<boolean | null>(null);
  const [queuedPrompt, setQueuedPrompt] = useState("");
  const [noticeChecked, setNoticeChecked] = useState(false);
  const [transferChecked, setTransferChecked] = useState(false);

  const messages = conversation?.messages ?? [];

  /* Yalnız mevcut sohbet saklanır; "Yeni sohbet" onu temizler. */
  const persist = useCallback((updater: (current: StoredConversation | null) => StoredConversation | null) => {
    const next = updater(conversationRef.current);
    conversationRef.current = next;
    // Son 7 sohbet saklanır: güncel sohbet başa alınır, diğerleri sırayla kalır (Qubi geçmiş menüsü).
    const others = readConversations(storageKey).filter((item) => item.id !== next?.id && item.messages.length);
    const list = (next?.messages.length ? [next, ...others] : others).slice(0, HISTORY_LIMIT);
    writeConversations(list, storageKey);
    setHistory(list);
    setConversation(next);
  }, [storageKey]);

  const patchMessages = useCallback((update: (messages: StoredAssistantMessage[]) => StoredAssistantMessage[]) => {
    persist((current) => current ? { ...current, updatedAt: new Date().toISOString(), messages: update(current.messages) } : current);
  }, [persist]);

  const send = useCallback(async (text: string) => {
    const prompt = text.trim();
    if (!prompt || pending) return;
    const now = new Date().toISOString();
    const userMessage: StoredAssistantMessage = { id: newId(), role: "user", content: prompt, createdAt: now };
    const history = [...(conversationRef.current?.messages ?? []), userMessage];
    persist((current) => ({ id: current?.id ?? newId(), title: current?.title ?? prompt.slice(0, 42), updatedAt: now, messages: history }));
    setDraft("");
    if (isOffTopic(prompt)) {
      const refusal: StoredAssistantMessage = { id: newId(), role: "assistant", content: OFF_TOPIC_REPLY, createdAt: new Date().toISOString() };
      persist((current) => current ? { ...current, updatedAt: refusal.createdAt, messages: [...current.messages, refusal] } : current);
      setAnnouncement(OFF_TOPIC_REPLY);
      return;
    }
    setPending(true);
    setAnnouncement("Yanıt hazırlanıyor");

    const controller = new AbortController();
    abortRef.current = controller;
    let reply: StoredAssistantMessage;
    try {
      const payload = history.filter((message) => !message.error).map(({ role, content }) => ({ role, content }));
      const result = await sendBotMessage(BOT.id, payload, buildBotContext(pathname), controller.signal);
      if (result.ok) {
        const { links, actions } = splitBotActions(result.actions);
        // Hesabı değiştiren eylemler onay bekler; yalnız sayfa açma gibi veri değiştirmeyenler hemen uygulanır.
        reply = { id: newId(), role: "assistant", content: result.reply, createdAt: new Date().toISOString(), usage: result.usage, links, actions: actions.map((action) => ({ summary: action.summary, result: "", pending: needsConfirmation(action) || undefined })) };
        const replyId = reply.id;
        actions.forEach((action, index) => { if (needsConfirmation(action)) pendingRef.current.set(`${replyId}:${index}`, action); });
        if (actions.some((action) => !needsConfirmation(action))) {
          // Eylemler yanıt kaydedildikten sonra uygulanır; sayfa değişse de sohbet korunur.
          window.setTimeout(() => {
            const results = actions.map((action) => (needsConfirmation(action) ? null : executeBotAction(action, { navigate })));
            patchMessages((items) => items.map((message) => message.id === replyId ? { ...message, actions: message.actions?.map((entry, index) => results[index] ? { ...entry, result: results[index]!.result } : entry) } : message));
            const summary = results.map((outcome) => outcome?.result).filter(Boolean).join(". ");
            if (summary) setAnnouncement(summary);
          }, reducedMotion ? 0 : 450);
        }
      } else {
        const failure = describeBotError(result.code);
        reply = { id: newId(), role: "assistant", content: failure.message, createdAt: new Date().toISOString(), error: true, retryable: failure.retryable };
      }
    } catch (error) {
      const aborted = error instanceof DOMException && error.name === "AbortError";
      reply = { id: newId(), role: "assistant", content: aborted ? "Yanıtı durdurdum." : "Şu an bağlanamıyorum. İnternet bağlantınızı kontrol edip tekrar deneyin.", createdAt: new Date().toISOString(), error: true, retryable: true };
    }
    patchMessages((items) => [...items, reply]);
    setAnnouncement(announceText(reply.content));
    setPending(false);
    abortRef.current = null;
    window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
  }, [BOT.id, navigate, pathname, patchMessages, pending, persist, reducedMotion]);

  const sendRef = useRef(send);
  useEffect(() => { sendRef.current = send; }, [send]);

  /* Dışarıdan gelen soru (ana sayfa, yardım araması) izin varsa gönderilir, yoksa izin sonrası için bekletilir. */
  const ask = useCallback((text: string) => {
    if (hasAiChatConsent()) void sendRef.current(text);
    else setQueuedPrompt(text);
  }, []);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const savedList = readConversations(storageKey);
      setHistory(savedList.slice(0, HISTORY_LIMIT));
      // Panel her açılışta yeni sohbetle başlar; eski sohbetler üstteki geçmiş menüsünden seçilir.
      const saved = panel ? null : savedList[0] ?? null;
      // Geri alma işlevleri yalnız eylemin uygulandığı oturumda vardır; yeniden açılışta düğme gösterilmez.
      const stored = saved ? { ...saved, messages: saved.messages.map((message) => message.actions?.some((action) => action.undoable || action.pending) ? { ...message, actions: message.actions.map((action) => action.pending ? { ...action, pending: undefined, declined: true, result: "Onaylanmadı · uygulanmadı" } : { ...action, undoable: undefined }) } : message) } : null;
      setConsented(hasAiChatConsent());
      setFirstName(buildBotContext(pathname).profile.name.split(" ")[0] ?? "");
      if (initialPrompt && !initialSent.current) {
        // Ana sayfadan gelen her soru yeni sohbet açar: önceki sohbet görünümden kalkar, arşivde saklanır.
        initialSent.current = true;
        archiveConversation(stored, storageKey);
        conversationRef.current = null;
        setConversation(null);
        ask(initialPrompt);
        // Yenilemede aynı soru yeniden gönderilmesin: adres çubuğundaki soru parametresi temizlenir.
        if (window.location.search.includes("prompt=")) window.history.replaceState(window.history.state, "", window.location.pathname);
        return;
      }
      conversationRef.current = stored;
      setConversation(stored);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [ask, initialPrompt, pathname, storageKey, panel]);

  const lastExternal = useRef(0);
  useEffect(() => {
    if (!externalPrompt || externalPrompt.id === lastExternal.current) return;
    lastExternal.current = externalPrompt.id;
    const frame = window.requestAnimationFrame(() => ask(externalPrompt.text));
    return () => window.cancelAnimationFrame(frame);
  }, [ask, externalPrompt]);

  const acceptConsent = () => {
    grantAiChatConsent();
    setConsented(true);
    const queued = queuedPrompt;
    setQueuedPrompt("");
    if (queued) void send(queued);
    else window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
  };

  useEffect(() => {
    // Pencere modunda yalnız mesaj listesi kayar; sayfanın kendisi yerinde kalır.
    const thread = threadEnd.current?.parentElement;
    if ((widget || panel) && thread) { thread.scrollTo({ top: thread.scrollHeight, behavior: reducedMotion ? "auto" : "smooth" }); return; }
    threadEnd.current?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "end" });
  }, [messages.length, pending, reducedMotion, widget, panel]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const submit = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); void send(draft); };
  // Yeni sohbet önceki konuşmayı silmez: görünümden kaldırıp arşive alır.
  const newChat = () => { abortRef.current?.abort(); archiveConversation(conversationRef.current, storageKey); persist(() => null); setDraft(""); inputRef.current?.focus(); };
  const openPast = (id: string) => {
    const picked = readConversations(storageKey).find((item) => item.id === id);
    if (!picked) return;
    abortRef.current?.abort();
    // Geri alma ve onay bekleyen eylemler yalnız uygulandıkları oturumda geçerlidir.
    const restored = { ...picked, messages: picked.messages.map((message) => message.actions?.some((action) => action.undoable || action.pending) ? { ...message, actions: message.actions.map((action) => action.pending ? { ...action, pending: undefined, declined: true, result: "Onaylanmadı · uygulanmadı" } : { ...action, undoable: undefined }) } : message) };
    conversationRef.current = restored;
    setConversation(restored);
    setDraft("");
  };
  const retry = () => {
    const lastUser = [...messages].reverse().find((message) => message.role === "user");
    if (!lastUser) return;
    patchMessages((items) => items.filter((message) => !message.error && message.id !== lastUser.id));
    void send(lastUser.content);
  };
  const copy = async (message: StoredAssistantMessage) => {
    let ok = true;
    try { await navigator.clipboard.writeText(message.content); } catch { ok = false; }
    setCopied({ id: message.id, ok });
    setAnnouncement(ok ? "Yanıt kopyalandı" : "Yanıt kopyalanamadı");
    window.setTimeout(() => setCopied((current) => (current?.id === message.id ? null : current)), ok ? 1400 : 2400);
  };
  // Onay bekleyen eylem: Onayla uygular (geri alınabilir), Vazgeç hiçbir şey değiştirmez.
  const decideAction = (messageId: string, index: number, approve: boolean) => {
    const key = `${messageId}:${index}`;
    const action = pendingRef.current.get(key);
    pendingRef.current.delete(key);
    if (!action || !approve) {
      const result = "Vazgeçildi · değişiklik yapılmadı";
      patchMessages((items) => items.map((message) => message.id === messageId ? { ...message, actions: message.actions?.map((entry, entryIndex) => entryIndex === index ? { ...entry, pending: undefined, declined: true, result } : entry) } : message));
      setAnnouncement(result);
      return;
    }
    const outcome = executeBotAction(action, { navigate });
    if (outcome.undo) undoRef.current.set(key, outcome.undo);
    patchMessages((items) => items.map((message) => message.id === messageId ? { ...message, actions: message.actions?.map((entry, entryIndex) => entryIndex === index ? { ...entry, pending: undefined, result: outcome.result, undoable: Boolean(outcome.undo) || undefined } : entry) } : message));
    setAnnouncement(outcome.result);
  };
  // Hesap verisini değiştiren eylemi geri alır; sonuç satırı ve duyuru güncellenir.
  const undoAction = (messageId: string, index: number) => {
    const key = `${messageId}:${index}`;
    const undo = undoRef.current.get(key);
    if (!undo) return;
    undoRef.current.delete(key);
    const result = undo();
    patchMessages((items) => items.map((message) => message.id === messageId ? { ...message, actions: message.actions?.map((action, actionIndex) => actionIndex === index ? { ...action, result, undoable: undefined, undone: true } : action) } : message));
    setAnnouncement(result);
  };

  const enter = reducedMotion ? false : { opacity: 0, transform: "translateY(6px)" };
  const empty = !messages.length;
  // Öneriler yorum verisine göre seçilir; sunucuda veri yoktur. İlk boyama sunucuyla aynı kalır, seçim yüklemeden sonra yapılır (denetim #4).
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const needsConsent = consented === false;

  return (
    <section className={styles.page} data-empty={empty || undefined} data-variant={panel ? "panel" : widget ? "widget" : variant} data-inline={inline || undefined} aria-labelledby="assistant-title">
      {panel ? (
        <header className={styles.panelHeader}>
          <div className={styles.pill}>
            <Button type="button" variant="ghost" size="icon" onClick={newChat} disabled={empty || needsConsent} aria-label="Yeni sohbet" data-tooltip="Yeni sohbet"><Plus size={17} /></Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="ghost" size="icon" disabled={needsConsent || !history.length} aria-label="Önceki sohbetler" data-tooltip="Önceki sohbetler"><History size={16} /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className={styles.historyMenu}>
                <DropdownMenuLabel className={styles.historyLabel}>Son {HISTORY_LIMIT} sohbet</DropdownMenuLabel>
                {history.map((item) => (
                  <DropdownMenuItem key={item.id} onSelect={() => openPast(item.id)} className={styles.historyItem} data-current={item.id === conversation?.id || undefined}>
                    <span>{item.title || "Sohbet"}</span>
                    <small>{new Date(item.updatedAt).toLocaleDateString("tr-TR", { day: "numeric", month: "short" })}</small>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <div className={styles.panelIdentity}>
            <span className={styles.panelMark} aria-hidden="true"><Qubi size={28} /></span>
            <span className={styles.panelName}>Qubi</span>
          </div>
          <div className={styles.pill}>
            {onExpand ? <Button type="button" variant="ghost" size="icon" onClick={onExpand} aria-label="Sohbeti tam ekranda aç"><Maximize2 size={17} /></Button> : null}
            {onClose ? <Button type="button" variant="ghost" size="icon" onClick={onClose} aria-label="Qubi panelini kapat"><X size={18} /></Button> : null}
          </div>
        </header>
      ) : <header className={styles.header}>
        {widget && !inline ? <div className={styles.identity}>
          <span className={styles.botMark} aria-hidden="true"><Qubi size={30} /></span>
          <div className={styles.identityText}>
            <p className={styles.identityName}>Qubi</p>
            <span className={styles.live}>Otomatik yanıt · bir kişiye ulaşmak için alttaki “Ekibe yazın”</span>
          </div>
        </div> : <span className={styles.headerSpacer} />}
        <div className={styles.headerActions}>
          {!empty && !needsConsent ? <Button type="button" variant="ghost" size={widget ? "icon" : "default"} onClick={newChat} aria-label="Yeni sohbet"><SquarePen size={16} />{widget ? null : "Yeni sohbet"}</Button> : null}
          {onClose ? <Button type="button" variant="ghost" size="icon" onClick={onClose} aria-label={inline ? "Sohbeti kapat" : "Destek sohbetini kapat"}><X size={18} /></Button> : null}
        </div>
      </header>}

      {!empty ? (widget || panel ? <h2 id="assistant-title" className="sr-only">{inline || panel ? "Qubi sohbeti" : "Qubi destek sohbeti"}</h2> : <h1 id="assistant-title" className="sr-only">Qubi sohbeti</h1>) : null}
      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">{announcement}</p>
      <div className={styles.thread} aria-busy={pending}>
        {needsConsent ? (
          <m.div className={styles.consent} initial={enter} animate={{ opacity: 1, transform: "translateY(0px)" }} transition={{ duration: 0.32, ease: EASE }} role="group" aria-labelledby="assistant-consent-title">
            <span className={styles.consentIcon} aria-hidden="true"><ShieldCheck size={20} /></span>
            <h2 id="assistant-consent-title">Sohbete başlamadan önce</h2>
            <p>Qubi yanıt üretmek için mesajlarınızı yurt dışındaki yapay zekâ sağlayıcısına (OpenAI) iletir. Devam etmek için iki onay gerekir; rızanızı Hesabım &gt; Gizlilik ve veriler&apos;den geri alabilirsiniz.</p>
            {queuedPrompt ? <p className={styles.consentQueued}>Sorunuz onaydan sonra gönderilecek: “{queuedPrompt}”</p> : null}
            <div className={styles.consentRow}><Checkbox id={`${variant}-ai-consent-notice`} checked={noticeChecked} onCheckedChange={(value) => setNoticeChecked(value === true)} /><label htmlFor={`${variant}-ai-consent-notice`}><Link href="/legal/yapay-zeka-seffaflik" target="_blank">Yapay Zekâ Kullanım ve Şeffaflık Bildirimi</Link>&apos;ni okudum; yanıtların hata içerebileceğini ve yayından önce insan onayı gerektiğini biliyorum.</label></div>
            <div className={styles.consentRow}><Checkbox id={`${variant}-ai-consent-transfer`} checked={transferChecked} onCheckedChange={(value) => setTransferChecked(value === true)} /><label htmlFor={`${variant}-ai-consent-transfer`}>Mesajlarımın yanıt üretimi için yurt dışına aktarılmasına <Link href="/legal/acik-riza-yurt-disi-aktarim" target="_blank">Açık Rıza Metni</Link> kapsamında izin veriyorum.</label></div>
            <Button type="button" onClick={acceptConsent} disabled={!noticeChecked || !transferChecked}><Check size={16} aria-hidden="true" />Onayla ve sohbete başla</Button>
          </m.div>
        ) : empty ? (
          <m.div className={styles.welcome} initial={enter} animate={{ opacity: 1, transform: "translateY(0px)" }} transition={{ duration: 0.32, ease: EASE }}>
            {/* Boş sohbet (2026-12-14): ortada büyük Qubi, altında selam; öneriler yazma alanının üstünde yatay şerittir. */}
            {widget ? null : <Qubi size={panel ? 88 : 104} className={styles.welcomeQubi} />}
            {panel ? <h2 id="assistant-title">{firstName ? `Merhaba ${firstName}, nasıl yardımcı olabilirim?` : "Merhaba, nasıl yardımcı olabilirim?"}</h2> : widget ? <h2 id="assistant-title">{firstName ? `Merhaba ${firstName}, size nasıl yardımcı olabilirim?` : "Merhaba, size nasıl yardımcı olabilirim?"}</h2> : <h1 id="assistant-title">{firstName ? `Merhaba ${firstName}, nasıl yardımcı olabilirim?` : "Merhaba, nasıl yardımcı olabilirim?"}</h1>}
            <p>{widget && !panel ? "Qualytiq'in kullanımı, paketler, entegrasyonlar ve sorun giderme hakkında sorun. Bu sohbet hesabınızdaki yorum ve verilere erişmez." : "Yorumlarınız, şubeleriniz veya hesabınızla ilgili bir şey sorun ya da bir işi bana bırakın."}</p>
          </m.div>
        ) : null}
        <AnimatePresence initial={false}>
          {messages.map((message) => (
            <m.article key={message.id} className={styles.message} data-role={message.role} data-error={message.error || undefined} initial={enter} animate={{ opacity: 1, transform: "translateY(0px)" }} transition={{ duration: 0.22, ease: EASE }}>
              <span className="sr-only">{message.role === "user" ? "Siz:" : "Qubi:"}</span>
              {message.role === "assistant" ? <span className={styles.avatar} aria-hidden="true">{message.error ? <TriangleAlert size={14} /> : <Sparkles size={14} />}</span> : null}
              <div className={styles.bubbleWrap}>
                <div className={styles.bubble}>{message.role === "assistant" ? <RichText text={message.content} /> : <p>{message.content}</p>}</div>
                {message.links?.length ? (
                  <div className={styles.links} aria-label="Önerilen sayfalar">
                    {message.links.map((link) => <Button key={link.href} type="button" variant="outline" onClick={() => navigate(link.href)}>{link.label}<ArrowRight size={15} aria-hidden="true" /></Button>)}
                  </div>
                ) : null}
                {message.actions?.length ? (
                  <ul className={styles.actions} aria-label="İşlemler">
                    {message.actions.map((action, index) => (
                      action.pending ? (
                        <li key={index} className={styles.actionConfirm}>
                          <span className={styles.actionAsk}><ShieldCheck size={14} aria-hidden="true" />{action.summary.replace(/^Onayınıza sunuldu:\s*/u, "")}</span>
                          <span className={styles.actionButtons}>
                            <Button type="button" onClick={() => decideAction(message.id, index, true)}>Onayla</Button>
                            <Button type="button" variant="ghost" onClick={() => decideAction(message.id, index, false)}>Vazgeç</Button>
                          </span>
                        </li>
                      ) : (
                        <li key={index} data-done={(Boolean(action.result) && !action.declined) || undefined} data-declined={action.declined || undefined}>
                          <span className={styles.actionResult}>{action.declined ? <X size={13} aria-hidden="true" /> : action.result ? (action.undone ? <RotateCcw size={13} aria-hidden="true" /> : <Check size={13} aria-hidden="true" />) : <LoaderCircle size={13} className={styles.spin} aria-hidden="true" />}{action.result || action.summary}</span>
                          {action.undoable ? <Button type="button" variant="ghost" className={styles.undo} onClick={() => undoAction(message.id, index)}>Geri al</Button> : null}
                        </li>
                      )
                    ))}
                  </ul>
                ) : null}
                {message.role === "assistant" ? (
                  <div className={styles.meta}>
                    {message.error ? (message.retryable !== false ? <Button type="button" variant="ghost" onClick={retry} disabled={pending}><RotateCcw size={14} aria-hidden="true" />Tekrar dene</Button> : null) : (
                      copied?.id === message.id
                        ? <Button type="button" variant="ghost" className={styles.copy} onClick={() => void copy(message)} data-failed={!copied.ok || undefined}>{copied.ok ? <Check size={14} aria-hidden="true" /> : <TriangleAlert size={14} aria-hidden="true" />}{copied.ok ? "Kopyalandı" : "Kopyalanamadı"}</Button>
                        : <Button type="button" variant="ghost" size="icon" className={styles.copy} onClick={() => void copy(message)} aria-label="Yanıtı kopyala"><Copy size={14} aria-hidden="true" /></Button>
                    )}
                  </div>
                ) : null}
              </div>
            </m.article>
          ))}
        </AnimatePresence>

        {pending ? (
          <div className={styles.message} data-role="assistant">
            <span className={styles.avatar} aria-hidden="true"><Sparkles size={14} /></span>
            <ThinkingTicker />
          </div>
        ) : null}
        <div ref={threadEnd} />
      </div>

      {needsConsent ? null : <div className={styles.dock}>
        {empty && !widget ? (
          <div className={styles.suggestionRail} role="group" aria-label="Önerilen sorular">
            {(hydrated && !demoReviews.length && BOT.setupSuggestions ? BOT.setupSuggestions : BOT.suggestions).map((suggestion) => (
              <button key={suggestion} type="button" className={styles.suggestionChip} onClick={() => void send(suggestion)} disabled={pending}>{suggestion}</button>
            ))}
          </div>
        ) : null}
        {empty && widget ? (
          <div className={styles.suggestions}>
            {(hydrated && !demoReviews.length && BOT.setupSuggestions ? BOT.setupSuggestions : BOT.suggestions).slice(0, 3).map((suggestion) => <Button key={suggestion} type="button" variant="outline" onClick={() => void send(suggestion)} disabled={pending}>{suggestion}</Button>)}
          </div>
        ) : null}
        <form className={styles.composer} onSubmit={submit}>
          <Sparkles size={17} className={styles.composerIcon} aria-hidden="true" />
          <Textarea
            ref={inputRef}
            rows={1}
            value={draft}
            maxLength={2000}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }}
            placeholder={widget ? "Sorunuzu yazın…" : "Qubi'ye yazın…"}
            aria-label={widget ? "Destek sorunuzu yazın" : "Qubi'ye mesaj yaz"}
          />
          {pending ? (
            <Button type="button" variant="outline" size="icon" onClick={() => abortRef.current?.abort()} aria-label="Yanıtı durdur"><Square size={14} /></Button>
          ) : (
            <Button type="submit" size="icon" disabled={!draft.trim()} aria-label="Mesajı gönder"><ArrowUp size={18} /></Button>
          )}
        </form>
        <p className={styles.disclaimer}>Qubi hata yapabilir. Mesajlar OpenAI&apos;a iletilir · <Link href="/legal/yapay-zeka-seffaflik">AI şeffaflık</Link>{widget ? <> · <a href="mailto:destek@qualytiq.com">Ekibe yazın</a></> : null}</p>
      </div>}
    </section>
  );
}
