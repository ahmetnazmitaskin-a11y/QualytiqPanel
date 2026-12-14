"use client";

import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, CircleAlert, CircleCheck, Download, X } from "lucide-react";
import Link from "next/link";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { cloneElement, createContext, isValidElement, useCallback, useContext, useEffect, useId, useRef, useState, type CSSProperties, type FocusEvent as ReactFocusEvent, type MouseEvent as ReactMouseEvent, type ReactElement, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { can, type AdminPermission, type AdminRole } from "@/lib/admin/permissions";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { cn } from "@/lib/utils";
import type { GradientTone } from "../site/gradient-card";
import { Chip, Reveal, Ring, Sparkline, type ChipTone, type FeatureTone } from "../workspace-kit";
import styles from "./admin.module.css";

/* ------------------------------------------------------------------ API */

export class AdminApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const ADMIN_UNAUTHORIZED_EVENT = "qualytiq-admin-unauthorized";

/** Sunucu gövdede hata metni göndermediğinde (ör. ara katman 502) duruma göre anlaşılır Türkçe metin. */
function fallbackError(status: number) {
  if (status === 401) return "Oturumunuz sona erdi. Yeniden giriş yapın.";
  if (status === 403) return "Bu işlem için yetkiniz yok.";
  if (status === 404) return "Kayıt bulunamadı; silinmiş olabilir.";
  if (status === 429) return "Çok fazla istek gönderildi. Biraz bekleyip tekrar deneyin.";
  if (status >= 500) return "Sunucuda bir sorun oluştu. Biraz sonra tekrar deneyin.";
  return "İstek tamamlanamadı. Tekrar deneyin.";
}

export async function adminFetch<T>(path: string, options: { method?: "GET" | "POST" | "PATCH" | "DELETE"; body?: unknown } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/admin/${path}`, {
      method: options.method ?? "GET",
      credentials: "same-origin",
      headers: { "content-type": "application/json", "x-qualytiq-admin": "1" },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    /* Tarayıcının ağ hatası iletisi ("Failed to fetch") İngilizcedir ve eylem söylemez. */
    throw new AdminApiError(0, "Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && path !== "auth/session" && path !== "auth/login") window.dispatchEvent(new Event(ADMIN_UNAUTHORIZED_EVENT));
    throw new AdminApiError(response.status, (data as { error?: string }).error ?? fallbackError(response.status));
  }
  return data as T;
}

/** Yol değiştiğinde veya reload çağrıldığında yeniden yükler; önceki veriyi yükleme sırasında korur. */
/* Aynı anda açılan aynı GET isteği tek istekte birleşir (ör. menü rozetleri ve Genel bakış ikisi de "overview" okur).
   Yalnız uçuştaki istek paylaşılır; yanıt gelince kayıt silinir, yeniden yükleme her zaman taze veri alır. */
const inflight = new Map<string, Promise<unknown>>();
function sharedFetch<T>(path: string) {
  const pending = inflight.get(path);
  if (pending) return pending as Promise<T>;
  const request = adminFetch<T>(path).finally(() => inflight.delete(path));
  inflight.set(path, request);
  return request;
}

export function useAdminQuery<T>(path: string | null) {
  const [state, setState] = useState<{ data: T | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: Boolean(path) });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    const frame = window.requestAnimationFrame(() => setState((current) => ({ ...current, loading: true, error: null })));
    /* Yanıt (özellikle anında reddedilen çevrimdışı istek) bu kareden önce gelirse kare sonucu ezip
       bölümü sonsuz iskelette bırakıyordu; sonuç gelince bekleyen kare iptal edilir. */
    sharedFetch<T>(path)
      .then((data) => { window.cancelAnimationFrame(frame); if (!cancelled) setState({ data, error: null, loading: false }); })
      .catch((error: unknown) => { window.cancelAnimationFrame(frame); if (!cancelled) setState((current) => ({ ...current, error: error instanceof Error ? error.message : "Yüklenemedi.", loading: false })); });
    return () => { cancelled = true; window.cancelAnimationFrame(frame); };
  }, [path, version]);
  const reload = useCallback(() => setVersion((value) => value + 1), []);
  return { ...state, reload };
}

/* ------------------------------------------------------------- Bağlam */

/** twoFactorSetupRequired: Owner 2FA'yı zorunlu kıldı ve bu yöneticide kapalı; recoveryCodesLeft: girişte kurtarma kodu kullanıldıysa kalan sayı. */
export type AdminSession = { admin: { id: string; email: string; name: string; role: AdminRole }; permissions: AdminPermission[]; twoFactorSetupRequired?: boolean; recoveryCodesLeft?: number };
type Notice = { id: number; text: string; tone: "success" | "danger" };

const AdminContext = createContext<{ session: AdminSession; can: (permission: AdminPermission) => boolean; notify: (text: string, tone?: Notice["tone"]) => void; navigate: (path: string) => void } | null>(null);

export function AdminProvider({ session, navigate, children }: { session: AdminSession; navigate: (path: string) => void; children: ReactNode }) {
  const [notices, setNotices] = useState<Notice[]>([]);
  const reducedMotion = useReducedMotion();
  const timers = useRef(new Map<number, number>());
  const paused = useRef(false);
  /* Çıkışta (sağlayıcı kalkınca) bekleyen bildirim zamanlayıcıları da temizlenir. */
  useEffect(() => { const pending = timers.current; return () => { pending.forEach((timer) => window.clearTimeout(timer)); pending.clear(); }; }, []);
  const dismiss = useCallback((id: number) => {
    window.clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setNotices((current) => current.filter((notice) => notice.id !== id));
  }, []);
  // Hata bildirimi okunana kadar daha uzun kalır ve elle kapatılabilir.
  const schedule = useCallback((notice: Notice) => {
    window.clearTimeout(timers.current.get(notice.id));
    timers.current.set(notice.id, window.setTimeout(() => dismiss(notice.id), notice.tone === "danger" ? 12000 : 4000));
  }, [dismiss]);
  const notify = useCallback((text: string, tone: Notice["tone"] = "success") => {
    const notice = { id: Date.now() + Math.random(), text, tone };
    // Aynı metin yeniden gelirse yığına eklenmez; eskisi kalkar, yenisi süreyi baştan başlatır.
    setNotices((current) => [...current.filter((item) => !(item.text === text && item.tone === tone)).slice(-2), notice]);
    if (!paused.current) schedule(notice);
  }, [schedule]);
  /* Fare üzerindeyken veya odak bildirimdeyken süre durur (WCAG 2.2.1); ayrılınca tam süre yeniden başlar. */
  const pause = () => { paused.current = true; timers.current.forEach((timer) => window.clearTimeout(timer)); timers.current.clear(); };
  const resume = (event?: ReactFocusEvent<HTMLDivElement>) => {
    if (event && event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    paused.current = false;
    notices.forEach(schedule);
  };
  const value = { session, can: (permission: AdminPermission) => can(session.admin.role, permission), notify, navigate };
  const renderNotice = (notice: Notice) => (
    <motion.div key={notice.id} className={cn(styles.notice, notice.tone === "danger" && styles.noticeDanger)} initial={reducedMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
      <p>{notice.text}</p>
      <button type="button" className={styles.noticeClose} onClick={() => dismiss(notice.id)} aria-label="Bildirimi kapat"><X size={16} aria-hidden="true" /></button>
    </motion.div>
  );
  return (
    <AdminContext.Provider value={value}>
      {children}
      <div className={styles.notices} onMouseEnter={pause} onMouseLeave={() => resume()} onFocus={pause} onBlur={resume}>
        <div className={styles.noticeStack} role="status" aria-live="polite">
          <AnimatePresence initial={false}>{notices.filter((notice) => notice.tone !== "danger").map(renderNotice)}</AnimatePresence>
        </div>
        <div className={styles.noticeStack} role="alert">
          <AnimatePresence initial={false}>{notices.filter((notice) => notice.tone === "danger").map(renderNotice)}</AnimatePresence>
        </div>
      </div>
    </AdminContext.Provider>
  );
}

export function useAdmin() {
  const value = useContext(AdminContext);
  if (!value) throw new Error("useAdmin, AdminProvider içinde kullanılmalı.");
  return value;
}

/** Değiştiren işlemi çalıştırır; başarıda bildirim ve yeniden yükleme, hatada kırmızı bildirim. */
export function useAdminAction() {
  const { notify } = useAdmin();
  const [busy, setBusy] = useState(false);
  /* Düğme `busy` ile devre dışı kalana kadar geçen ilk karede gelen ikinci tıklama ikinci isteği göndermesin. */
  const inFlight = useRef(false);
  const run = useCallback(async <T,>(task: () => Promise<T>, success?: string | ((result: T) => string)) => {
    if (inFlight.current) return null;
    inFlight.current = true;
    setBusy(true);
    try {
      const result = await task();
      const message = typeof success === "function" ? success(result) : success ?? (result as { message?: string })?.message;
      if (message) notify(message);
      return result;
    } catch (error) {
      notify(error instanceof Error ? error.message : "İşlem başarısız.", "danger");
      return null;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }, [notify]);
  return { busy, run };
}

/* ------------------------------------------------------------- Pencere */

/** Açılır menü veya seçim listesi (portal) içindeki tuşlar: Escape yalnız menüyü kapatır, pencere/yan panel kapanmaz. */
const inPopover = (event: KeyboardEvent) => event.target instanceof Element && Boolean(event.target.closest("[data-radix-popper-content-wrapper], [role='menu'], [role='listbox']"));

/** Onay ve form pencereleri: gerçek overlay (gölgeli), Escape kapatır, odak içeride kalır. */
/* Kaydedilmemiş değişiklik koruması: dirty iken Escape, arka plan ve Kapat düğmesi pencereyi hemen kapatmaz;
   önce "Düzenlemeye dön / Değişiklikleri at" satırı çıkar. Alt satırdaki açık "Vazgeç" düğmeleri doğrudan kapatır. */
function useGuardedClose(open: boolean, dirty: boolean, onClose: () => void) {
  const [asking, setAsking] = useState(false);
  const [lastOpen, setLastOpen] = useState(open);
  if (lastOpen !== open) { setLastOpen(open); setAsking(false); }
  const state = useRef({ dirty, asking });
  useEffect(() => { state.current = { dirty, asking }; }, [dirty, asking]);
  const requestClose = useCallback(() => { if (state.current.dirty) setAsking(true); else onClose(); }, [onClose]);
  /** Escape: soru açıksa düzenlemeye döner, değilse kapatmayı ister. */
  const escape = useCallback(() => { if (state.current.asking) setAsking(false); else requestClose(); }, [requestClose]);
  return { asking, keep: () => setAsking(false), requestClose, escape };
}

function DiscardPrompt({ onKeep, onDiscard }: { onKeep: () => void; onDiscard: () => void }) {
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const host = keep.current?.closest<HTMLElement>("[role=dialog]");
    keep.current?.focus();
    // Satır kalkınca (Düzenlemeye dön ya da Escape) odak body'ye düşmesin: pencere hâlâ açıksa ilk alana döner.
    return () => {
      if (!host?.isConnected || (document.activeElement && document.activeElement !== document.body)) return;
      (host.querySelector<HTMLElement>("input:not([disabled]), textarea:not([disabled]), select:not([disabled])") ?? host).focus();
    };
  }, []);
  return (
    <div className={styles.discardPrompt} role="alert">
      <p>Kaydedilmemiş değişiklikler var. Kapatırsanız kaybolur.</p>
      <span className={styles.actionsRow}>
        <Button ref={keep} type="button" variant="outline" onClick={onKeep}>Düzenlemeye dön</Button>
        <Button type="button" variant="destructive" onClick={onDiscard}>Değişiklikleri at</Button>
      </span>
    </div>
  );
}

export function AdminDialog({ open, title, description, onClose, children, footer, size = "md", dirty = false }: { open: boolean; title: string; description?: ReactNode; onClose: () => void; children?: ReactNode; footer?: ReactNode; size?: "md" | "lg"; dirty?: boolean }) {
  const reducedMotion = useReducedMotion();
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const guard = useGuardedClose(open, dirty, onClose);
  const { escape } = guard;
  useEffect(() => {
    if (!open) return;
    const returnFocus = document.activeElement as HTMLElement | null;
    // İlk etkin alan; onay penceresinde alan yoksa alt satırda önce gelen Vazgeç. Pasif öğe seçilirse odak pencere dışında kalırdı.
    const frame = window.requestAnimationFrame(() => (panel.current?.querySelector<HTMLElement>("input:not([disabled]):not([type=hidden]), textarea:not([disabled]), select:not([disabled]), button:not([data-dialog-close]):not([disabled])") ?? panel.current?.querySelector<HTMLElement>("[data-dialog-close]"))?.focus());
    const onKey = (event: KeyboardEvent) => {
      // Üst üste açılan pencerelerde (ör. fatura → onay) klavyeyi yalnız en üstteki yönetir.
      const stack = document.querySelectorAll("[data-admin-dialog]");
      if (stack.length && stack[stack.length - 1] !== panel.current) return;
      if (inPopover(event)) return;
      if (event.key === "Escape") { event.preventDefault(); escape(); return; }
      trapTab(event, panel.current);
    };
    document.addEventListener("keydown", onKey);
    return () => { window.cancelAnimationFrame(frame); document.removeEventListener("keydown", onKey); restoreFocus(returnFocus, returnFocus?.dataset.rowId); };
  }, [open, escape]);
  return (
    <AnimatePresence>
      {open ? (
        <div className={styles.dialogLayer}>
          <motion.button type="button" className={styles.dialogScrim} aria-label="Pencereyi kapat" tabIndex={-1} onClick={guard.requestClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} />
          <motion.div ref={panel} role="dialog" aria-modal="true" data-admin-dialog aria-labelledby={titleId} className={cn(styles.dialog, size === "lg" && styles.dialogLg)} initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }} transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}>
            <header className={styles.dialogHead}>
              <div><h2 id={titleId}>{title}</h2>{description ? <p>{description}</p> : null}</div>
              <Button type="button" variant="ghost" size="icon" onClick={guard.requestClose} aria-label="Kapat" data-dialog-close><X size={18} /></Button>
            </header>
            {children ? <div className={styles.dialogBody}>{guard.asking ? <DiscardPrompt onKeep={() => { guard.keep(); panel.current?.querySelector<HTMLElement>("input, textarea, select")?.focus(); }} onDiscard={onClose} /> : null}{children}</div> : null}
            {footer ? <footer className={styles.dialogFoot}>{footer}</footer> : null}
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>
  );
}

/**
 * Onay penceresi (AdminDialog üzerine): etkisi büyük işlemlerde özet, isteğe bağlı gerekçe ve
 * isteğe bağlı birebir ad yazma onayı ister. Açıldığında alanlar sıfırlanır.
 */
export function AdminConfirm({ open, title, description, confirmLabel, tone = "default", reasonLabel, reasonRequired = true, typeToConfirm, busy = false, onClose, onConfirm, children }: {
  open: boolean; title: string; description?: ReactNode; confirmLabel: string; tone?: "default" | "destructive";
  reasonLabel?: string; reasonRequired?: boolean; typeToConfirm?: string; busy?: boolean; onClose: () => void; onConfirm: (reason: string) => void; children?: ReactNode;
}) {
  const [reason, setReason] = useState("");
  const [typed, setTyped] = useState("");
  const [lastOpen, setLastOpen] = useState(open);
  if (lastOpen !== open) { setLastOpen(open); if (open) { setReason(""); setTyped(""); } }
  const reasonId = useId();
  const typedId = useId();
  const blocked = busy || (Boolean(reasonLabel) && reasonRequired && !reason.trim()) || (typeToConfirm !== undefined && typed.trim() !== typeToConfirm);
  return (
    <AdminDialog open={open} onClose={onClose} title={title} description={description}
      footer={<><Button type="button" variant="outline" onClick={onClose}>Vazgeç</Button><Button type="button" variant={tone === "destructive" ? "destructive" : "default"} disabled={blocked} onClick={() => onConfirm(reason.trim())}>{confirmLabel}</Button></>}>
      {children || reasonLabel || typeToConfirm !== undefined ? (
        <div className={styles.form}>
          {children}
          {reasonLabel ? <Field label={reasonLabel} htmlFor={reasonId}><Textarea id={reasonId} rows={3} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} /></Field> : null}
          {typeToConfirm !== undefined ? <Field label={`Onay için “${typeToConfirm}” yazın`} htmlFor={typedId}><Input id={typedId} value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" spellCheck={false} /></Field> : null}
        </div>
      ) : null}
    </AdminDialog>
  );
}

/** Önce → sonra özet satırları (onay pencerelerinde). Değişmeyen satır soluk yazılır. */
export function ChangeSummary({ rows }: { rows: { label: string; before: ReactNode; after: ReactNode; changed: boolean }[] }) {
  return (
    <dl className={styles.changeList}>
      {rows.map((row) => (
        <div key={row.label} className={cn(!row.changed && styles.changeSame)}>
          <dt>{row.label}</dt>
          <dd>{row.changed ? <><span className={styles.changeBefore}>{row.before}</span><span aria-hidden="true"> → </span><span className="sr-only"> yerine </span><b>{row.after}</b></> : <span>{row.before} <small>(değişmiyor)</small></span>}</dd>
        </div>
      ))}
    </dl>
  );
}

/** KPI tonu veriden gelir: 0 / eşiğin altı nötr, uyarı eşiği "amber", risk eşiği "rose". */
export function kpiTone(value: number | null | undefined, thresholds: { warn?: number; risk?: number } = { warn: 1 }): FeatureTone {
  if (value === null || value === undefined || !Number.isFinite(value)) return "slate";
  if (thresholds.risk !== undefined && value >= thresholds.risk) return "rose";
  if (thresholds.warn !== undefined && value >= thresholds.warn) return "amber";
  return "slate";
}

/** KPI ayrıntı metni; uyarı/risk tonunda metin rengiyle de anlatılır (renk tek başına durum taşımaz). */
export function toneDetail(tone: FeatureTone, text: ReactNode) {
  if (tone === "rose" || tone === "coral") return <span className={styles.danger}>{text}</span>;
  if (tone === "amber") return <span className={styles.warn}>{text}</span>;
  return text;
}

/* ------------------------------------------------------------ Parçalar */

/**
 * Form alanı: etiket + denetim + ipucu/hata. Denetim tek öğeyse ve kimliği htmlFor ile eşleşiyorsa ipucu ve hata
 * aria-describedby ile bağlanır, hata varken aria-invalid, zorunluysa aria-required eklenir. Hata kibarca duyurulur.
 */
export function Field({ label, htmlFor, hint, children, wide, error, required }: { label: string; htmlFor?: string; hint?: ReactNode; children: ReactNode; wide?: boolean; error?: string | null; required?: boolean }) {
  const hintId = htmlFor && hint ? `${htmlFor}-hint` : undefined;
  const errorId = htmlFor ? `${htmlFor}-error` : undefined;
  const describedBy = [hintId, error ? errorId : undefined].filter(Boolean).join(" ") || undefined;
  /* Denetimin kendi verdiği ARIA değerleri ezilmez (ör. giriş formunda üstteki hata için aria-invalid). */
  const own = isValidElement<Record<string, unknown>>(children) ? children.props : {};
  const control = htmlFor && isValidElement<{ id?: string }>(children) && children.props.id === htmlFor
    ? cloneElement(children as ReactElement<Record<string, unknown>>, {
        "aria-describedby": [own["aria-describedby"], describedBy].filter(Boolean).join(" ") || undefined,
        "aria-invalid": error ? true : own["aria-invalid"],
        "aria-required": required || own["aria-required"],
      })
    : children;
  return (
    <div className={cn(styles.field, wide && styles.fieldWide)}>
      {htmlFor ? <label htmlFor={htmlFor} className={styles.fieldLabel}>{label}</label> : <span className={styles.fieldLabel}>{label}</span>}
      {control}
      {hint ? <small id={hintId} className={styles.fieldHint}>{hint}</small> : null}
      <small id={errorId} className={styles.fieldError} aria-live="polite">{error ?? ""}</small>
    </div>
  );
}

export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(total, page * pageSize);
  /* Sayfa değişince listenin başına dönülür: yeni sayfanın ilk satırı görünür ve odak liste başlığına geçer
     (aksi halde son sayfada "Sonraki" devre dışı kalınca odak body'ye düşüyordu). */
  const go = (next: number, event: ReactMouseEvent<HTMLButtonElement>) => {
    const heading = event.currentTarget.closest("section")?.querySelector<HTMLElement>("h2");
    onPage(next);
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  return (
    <nav className={styles.pager} aria-label="Sayfalama">
      <span>{total ? `${from}–${to} / ${total.toLocaleString("tr-TR")}` : "Kayıt yok"}</span>
      {pages > 1 ? (
        <span className={styles.pagerButtons}>
          <Button type="button" variant="outline" onClick={(event) => go(page - 1, event)} disabled={page <= 1} aria-label="Önceki sayfa">Önceki</Button>
          <span aria-live="polite">{page} / {pages}</span>
          <Button type="button" variant="outline" onClick={(event) => go(page + 1, event)} disabled={page >= pages} aria-label="Sonraki sayfa">Sonraki</Button>
        </span>
      ) : null}
    </nav>
  );
}

/** Yükleniyor iskeleti: görsel blok + ekran okuyucu için durum metni (genel div üzerindeki aria-label okunmaz). */
export function Skeleton({ label = "Yükleniyor…", style }: { label?: string; style?: CSSProperties }) {
  return <div className={styles.skeleton} style={style} role="status" aria-busy="true"><span className="sr-only">{label}</span></div>;
}

export function LoadState({ loading, error, onRetry, children, empty }: { loading: boolean; error: string | null; onRetry: () => void; children: ReactNode; empty?: boolean }) {
  if (error) return <div className={styles.loadError} role="alert"><p>{error}</p><Button type="button" variant="outline" onClick={onRetry}>Tekrar dene</Button></div>;
  if (loading && empty) return <Skeleton />;
  return <div className={cn(loading && styles.refreshing)} aria-busy={loading}>{children}</div>;
}

/** Sayfa içi formda kaydedilmemiş değişiklik varken sekme kapatma/yenileme tarayıcı uyarısı verir.
    Bölümler arası gezinme engellenmez; formlar "N kaydedilmemiş değişiklik" göstergesini Kaydet'in yanında taşır. */
export function useUnsavedWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
}

/** Panel içi boş sonuç notu: DataTable'ın `empty` metniyle aynı görünüm ve durum rolü. */
export function EmptyNote({ children }: { children: ReactNode }) {
  return <p className={styles.emptyNote} role="status">{children}</p>;
}

/** CSV dışa aktarım: sunucu dosyayı ek olarak döndürür, sayfa değişmez. */
/** `query`: listenin o anki süzgeç/arama parametreleri; dosya ekranda görüneni (sayfalamasız) içerir. */
export function ExportButton({ resource, query }: { resource: "organizations" | "users" | "invoices" | "audit" | "revenue" | "tickets"; query?: string }) {
  /* İndirme sayfayı değiştirmez; hızlı ikinci tıklama aynı dosyayı iki kez indirmesin diye kısa süre kilitlenir. */
  const [locked, setLocked] = useState(false);
  const lock = useRef(false);
  useEffect(() => {
    if (!locked) return;
    const timer = window.setTimeout(() => { lock.current = false; setLocked(false); }, 3000);
    return () => window.clearTimeout(timer);
  }, [locked]);
  const start = () => {
    if (lock.current) return;
    lock.current = true;
    setLocked(true);
    window.location.assign(`/api/admin/export/${resource}${query ? `?${query}` : ""}`);
  };
  return <Button variant="outline" onClick={start} disabled={locked} aria-busy={locked || undefined}><Download size={16} aria-hidden="true" />{locked ? "Hazırlanıyor…" : "CSV indir"}</Button>;
}

/* ------------------------------------------------------- Biçimlendirme */

export const usd = (cents: number | null | undefined, digits = 2) => `${((cents ?? 0) / 100).toLocaleString("tr-TR", { minimumFractionDigits: digits, maximumFractionDigits: digits })} USD`;
export const microsUsd = (micros: number | null | undefined) => `${((micros ?? 0) / 1_000_000).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`;
export const num = (value: number | null | undefined) => (value ?? 0).toLocaleString("tr-TR");
/** Token sayısı: 1.000 altı olduğu gibi, üstü "12,3 bin" / "1,2 milyon" ("0 bin" yazılmaz). */
export const tokens = (value: number | null | undefined) => {
  const n = value ?? 0;
  if (n < 1000) return num(n);
  if (n < 1_000_000) return `${(n / 1000).toLocaleString("tr-TR", { maximumFractionDigits: n < 10_000 ? 1 : 0 })} bin`;
  return `${(n / 1_000_000).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} milyon`;
};

export function dateTime(value: string | null | undefined, withTime = true) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("tr-TR", withTime ? { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short", year: "numeric" });
}

/** Sunucunun YYYY-AA-GG gün anahtarını kısa etikete çevirir ("7 Ara"); gün UTC kovasıdır, saat dilimi kaydırmaz. */
export function dayLabel(day: string) {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("tr-TR", { day: "numeric", month: "short", timeZone: "UTC" });
}

export function relative(value: string | null | undefined) {
  if (!value) return "—";
  const diff = new Date(value).getTime() - Date.now();
  const abs = Math.abs(diff);
  const format = new Intl.RelativeTimeFormat("tr", { numeric: "auto" });
  if (abs < 3_600_000) return format.format(Math.round(diff / 60_000), "minute");
  if (abs < 86_400_000) return format.format(Math.round(diff / 3_600_000), "hour");
  if (abs < 30 * 86_400_000) {
    // "dün/yarın" doğal; "evvelki gün" gibi seyrek ifadeler yerine "2 gün önce" yazılır.
    const days = Math.round(diff / 86_400_000);
    return Math.abs(days) <= 1 ? format.format(days, "day") : new Intl.RelativeTimeFormat("tr", { numeric: "always" }).format(days, "day");
  }
  return dateTime(value, false);
}

const STATUS_TONES: Record<string, ChipTone> = {
  active: "success", trial: "info", past_due: "warning", suspended: "danger", cancelled: "neutral", deleted: "neutral",
  paid: "success", pending: "warning", failed: "danger", refunded: "neutral", void: "neutral",
  connected: "success", error: "danger", stale: "warning", disabled: "neutral", invited: "info",
  open: "warning", resolved: "success", closed: "neutral",
  received: "info", in_progress: "warning", completed: "success", rejected: "neutral",
  low: "neutral", normal: "info", high: "warning", urgent: "danger",
  info: "info", warning: "warning", critical: "danger",
};

export function StatusChip({ value, label }: { value: string; label: string }) {
  return <Chip tone={STATUS_TONES[value] ?? "neutral"} dot>{label}</Chip>;
}

/* ---------------------------------------------------------------- Sekmeler */

/** Erişilebilir sekme listesi: ok tuşları, Home/End; seçili sekme yüzey zeminle ayrılır. */
export function AdminTabs<T extends string>({ value, onChange, tabs, label }: { value: T; onChange: (value: T) => void; tabs: { value: T; label: string; count?: number }[]; label: string }) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const pillId = useId();
  const reducedMotion = useReducedMotion();
  const move = (index: number) => { const next = (index + tabs.length) % tabs.length; onChange(tabs[next].value); refs.current[next]?.focus(); };
  const listRef = useRef<HTMLDivElement>(null);
  const activeIndex = tabs.findIndex((tab) => tab.value === value);
  // Dar ekranda sekmeler yatay kayar: seçilen sekme yarım görünüyorsa yalnız yatayda görünür alana getirilir.
  useEffect(() => {
    const list = listRef.current;
    const active = refs.current[activeIndex];
    if (!list || !active || list.scrollWidth <= list.clientWidth) return;
    const left = active.offsetLeft - list.offsetLeft;
    if (left < list.scrollLeft) list.scrollLeft = left - 8;
    else if (left + active.offsetWidth > list.scrollLeft + list.clientWidth) list.scrollLeft = left + active.offsetWidth - list.clientWidth + 8;
  }, [activeIndex]);
  return (
    <div ref={listRef} className={styles.tabList} role="tablist" aria-label={label}>
      {tabs.map((tab, index) => {
        const active = tab.value === value;
        return (
          <button key={tab.value} ref={(node) => { refs.current[index] = node; }} type="button" role="tab" aria-selected={active} tabIndex={active ? 0 : -1} className={cn(styles.tab, active && styles.tabActive)} onClick={() => onChange(tab.value)}
            onKeyDown={(event) => { if (event.key === "ArrowRight") { event.preventDefault(); move(index + 1); } if (event.key === "ArrowLeft") { event.preventDefault(); move(index - 1); } if (event.key === "Home") { event.preventDefault(); move(0); } if (event.key === "End") { event.preventDefault(); move(tabs.length - 1); } }}>
            {active ? <motion.span layoutId={`tab-pill-${pillId}`} className={styles.tabPill} transition={reducedMotion ? { duration: 0 } : { type: "spring", bounce: 0.18, duration: 0.42 }} aria-hidden="true" /> : null}
            <span>{tab.label}</span>{tab.count !== undefined ? <span className={styles.tabCount}>{tab.count}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

/* --------------------------------------------------------------- Yan panel */

const FOCUSABLE = "button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex='-1'])";

/** Kap içindeki odaklanabilir öğeler arasında Tab döngüsü kurar. */
export function trapTab(event: KeyboardEvent, container: HTMLElement | null) {
  if (event.key !== "Tab" || !container) return;
  const items = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((item) => item.offsetParent !== null || item === document.activeElement);
  if (!items.length) { event.preventDefault(); container.focus(); return; }
  const first = items[0];
  const last = items[items.length - 1];
  const inside = container.contains(document.activeElement);
  if (event.shiftKey && (document.activeElement === first || !inside)) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && (document.activeElement === last || !inside)) { event.preventDefault(); first.focus(); }
}

/**
 * Panel kapanınca odak tetikleyiciye döner. Adresli panellerde (ör. /admin/organizations/:id) liste kapanışta yeniden çizilir ve
 * eski satır öğesi sayfadan kalkar; o zaman aynı kimlikli yeni satır (data-row-id) birkaç kare beklenip bulunur, yoksa ana içerik odaklanır.
 */
function restoreFocus(target: HTMLElement | null, rowId: string | undefined) {
  if (target?.isConnected) { target.focus(); return; }
  let tries = 0;
  const attempt = () => {
    const row = rowId ? document.querySelector<HTMLElement>(`[data-row-id="${CSS.escape(rowId)}"]`) : null;
    if (row) { row.focus(); return; }
    if (tries++ < 30) { window.requestAnimationFrame(attempt); return; }
    document.getElementById("admin-content")?.focus({ preventScroll: true });
  };
  window.requestAnimationFrame(attempt);
}

/** Sağdan açılan ayrıntı paneli (gerçek overlay): açılınca odak panele taşınır, Tab içeride kalır, Escape kapatır, kapanınca odak geri döner. */
export function AdminDrawer({ open, label, title, subtitle, onClose, children, wide = false, dirty = false }: { open: boolean; label: string; title: ReactNode; subtitle?: ReactNode; onClose: () => void; children: ReactNode; wide?: boolean; dirty?: boolean }) {
  const reducedMotion = useReducedMotion();
  const panel = useRef<HTMLElement>(null);
  const titleId = useId();
  const guard = useGuardedClose(open, dirty, onClose);
  const { escape } = guard;
  useEffect(() => {
    if (!open) return;
    const returnFocus = document.activeElement as HTMLElement | null;
    const frame = window.requestAnimationFrame(() => panel.current?.focus());
    // Üstte bir onay penceresi açıksa klavyeyi o yönetir.
    const dialogOpen = () => Boolean(document.querySelector("[aria-modal='true'][data-admin-dialog]"));
    const onKey = (event: KeyboardEvent) => {
      if (dialogOpen() || inPopover(event)) return;
      if (event.key === "Escape") { event.preventDefault(); escape(); return; }
      trapTab(event, panel.current);
    };
    document.addEventListener("keydown", onKey);
    const rowId = returnFocus?.dataset.rowId;
    return () => { window.cancelAnimationFrame(frame); document.removeEventListener("keydown", onKey); restoreFocus(returnFocus, rowId); };
  }, [open, escape]);
  return (
    <AnimatePresence>
      {open ? (
        <div className={styles.drawerLayer}>
          <motion.button type="button" className={styles.dialogScrim} aria-label={`${label} kapat`} tabIndex={-1} onClick={guard.requestClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
          <motion.aside ref={panel} tabIndex={-1} className={cn(styles.drawer, wide && styles.drawerWide)} role="dialog" aria-modal="true" aria-label={label} aria-describedby={titleId} initial={reducedMotion ? { opacity: 0 } : { opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: 18 }} transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}>
            <header className={styles.drawerHead}>
              <div><h2 id={titleId}>{title}</h2>{subtitle ? <div className={styles.drawerSub}>{subtitle}</div> : null}</div>
              <Button variant="ghost" size="icon" onClick={guard.requestClose} aria-label="Kapat"><X size={18} /></Button>
            </header>
            <div className={styles.drawerBody}>{guard.asking ? <DiscardPrompt onKeep={() => { guard.keep(); panel.current?.focus(); }} onDiscard={onClose} /> : null}{children}</div>
          </motion.aside>
        </div>
      ) : null}
    </AnimatePresence>
  );
}

/* ------------------------------------------------------------- Grafik parçaları */

/** Basit sütun grafiği; negatif değerler kırmızı ve merkez çizgisinin altında. Değerler title ile okunur. */
export function MiniBars({ values, labels, height = 140, tone = "brand", ariaLabel, format = (value: number) => num(value), empty = "Bu dönemde kayıt yok." }: { values: number[]; labels?: string[]; height?: number; tone?: "brand" | "success" | "danger"; ariaLabel: string; format?: (value: number) => string; empty?: string }) {
  const hover = useBarHover(values.length);
  // Seri boş ya da tamamen sıfırsa boş çizim alanı yerine tek cümle gösterilir.
  if (!values.some((value) => value !== 0)) return <p className={styles.chartEmpty} style={{ minHeight: Math.min(height, 96) }}>{empty}</p>;
  const max = Math.max(1, ...values.map((value) => Math.abs(value)));
  const hasNegative = values.some((value) => value < 0);
  const tipLabel = (index: number) => labels?.[index] || `${index + 1}. dönem`;
  return (
    <div className={styles.miniBarsWrap}>
      <div className={styles.miniBars} style={{ height }} role="group" aria-roledescription="grafik" aria-label={`${ariaLabel} · değerler için ok tuşlarını kullanın`} {...hover.container}>
        {values.map((value, index) => (
          <span key={index} className={cn(styles.miniBarSlot, hasNegative && styles.miniBarSlotSplit)} style={{ "--bar-i": Math.min(index, 30) } as CSSProperties} {...hover.slot(index)}>
            <span className={styles.miniBarHalf}>{value >= 0 ? <i className={tone === "success" ? styles.barSuccess : tone === "danger" ? styles.barNegative : undefined} style={{ height: `${(value / max) * 100}%` }} /> : null}</span>
            {hasNegative ? <span className={cn(styles.miniBarHalf, styles.miniBarHalfDown)}>{value < 0 ? <i className={styles.barNegative} style={{ height: `${(Math.abs(value) / max) * 100}%` }} /> : null}</span> : null}
            {hover.active === index ? <BarTip index={index} count={values.length} label={tipLabel(index)} value={format(value)} /> : null}
          </span>
        ))}
        <BarLive text={hover.active !== null ? `${tipLabel(hover.active)}: ${format(values[hover.active])}` : ""} />
      </div>
      {labels ? <div className={styles.barsLegend}>{labels.map((label, index) => <span key={index}>{label}</span>)}</div> : null}
    </div>
  );
}

/**
 * Çubuk grafiklerde değer okuma: fareyle üzerine gelince ya da grafiğe odaklanıp ok tuşları (Home/End) ile etkin çubuk seçilir.
 * İpucu çubuğun üstünde görünür; ekran okuyucuya aynı metin canlı bölgeyle okunur. Escape ipucunu kapatır.
 */
export function useBarHover(count: number) {
  const [active, setActive] = useState<number | null>(null);
  const move = (key: string) => setActive((current) => {
    const base = current ?? count - 1;
    if (key === "Home") return 0;
    if (key === "End") return count - 1;
    return Math.min(count - 1, Math.max(0, base + (key === "ArrowRight" ? 1 : -1)));
  });
  return {
    active,
    container: {
      tabIndex: count ? 0 : -1,
      onPointerLeave: () => setActive(null),
      onBlur: () => setActive(null),
      onKeyDown: (event: { key: string; preventDefault: () => void }) => {
        if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) { event.preventDefault(); move(event.key); }
        else if (event.key === "Escape") setActive(null);
      },
    },
    slot: (index: number) => ({ onPointerEnter: () => setActive(index), "data-active": active === index ? "" : undefined }),
  };
}

/** Etkin çubuğun ipucu: kenardaki çubuklarda grafiğin dışına taşmasın diye o kenara hizalanır. */
export function BarTip({ index, count, label, value, extra }: { index: number; count: number; label: string; value: string; extra?: ReactNode }) {
  const edge = index < 2 ? "start" : index > count - 3 ? "end" : undefined;
  return <span className={styles.barTip} data-edge={edge} aria-hidden="true"><span>{label}</span><b>{value}</b>{extra}</span>;
}

export function BarLive({ text }: { text: string }) {
  return <span className={styles.srOnly} aria-live="polite">{text}</span>;
}

/**
 * Spotlight kartlarındaki küçük eğri, değer ipucuyla: ortak Sparkline (kullanıcı paneliyle paylaşılır) olduğu gibi çizilir, üstüne
 * görünmez dilimler konur; fareyle ya da ok tuşlarıyla seçilen noktada işaret ve ipucu çıkar.
 */
export function HoverSparkline({ points, labels, format = (value: number) => num(value), label, className, fromZero = true }: { points: number[]; labels: string[]; format?: (value: number) => string; label: string; className?: string; fromZero?: boolean }) {
  const hover = useBarHover(points.length);
  const max = Math.max(...points, fromZero ? 1 : -Infinity);
  const min = fromZero ? 0 : Math.min(...points);
  const range = max - min || 1;
  // Sparkline'ın çizim formülüyle aynı (viewBox 120×36, 4 birim kenar boşluğu).
  const at = (index: number) => ({ left: `${points.length > 1 ? (index / (points.length - 1)) * 100 : 50}%`, top: `${((36 - 4 - ((points[index] - min) / range) * 28) / 36) * 100}%` });
  return (
    <div className={cn(styles.hoverSpark, className)} role="group" aria-roledescription="grafik" aria-label={`${label} · değerler için ok tuşlarını kullanın`} {...hover.container}>
      <Sparkline points={points} tone="violet" fromZero={fromZero} />
      <div className={styles.hoverSparkSlots} aria-hidden="true">{points.map((_, index) => <span key={index} {...hover.slot(index)} />)}</div>
      {hover.active !== null ? (
        <span className={styles.hoverSparkPoint} style={at(hover.active)} aria-hidden="true">
          <BarTip index={hover.active} count={points.length} label={labels[hover.active] ?? ""} value={format(points[hover.active])} />
        </span>
      ) : null}
      <BarLive text={hover.active !== null ? `${labels[hover.active] ?? ""}: ${format(points[hover.active])}` : ""} />
    </div>
  );
}

const HEALTH_TONES: Record<string, ChipTone> ={ healthy: "success", watch: "warning", risk: "danger" };
const HEALTH_LABELS: Record<string, string> = { healthy: "Sağlıklı", watch: "İzlenmeli", risk: "Riskli" };

export function HealthBadge({ score, tier }: { score: number; tier: string }) {
  return <span className={styles.healthBadge}><b className={styles.numeric}>{score}</b><Chip tone={HEALTH_TONES[tier] ?? "neutral"} dot>{HEALTH_LABELS[tier] ?? tier}</Chip></span>;
}

/** Etiket girişi: virgül veya Enter ile ekler, çip üzerindeki × ile siler. */
/* Field'in verdiği aria-describedby/invalid/required iç girdiye aktarılır (yoksa ipucu ekran okuyucuya bağlanmıyordu). */
export function TagInput({ value, onChange, id, disabled, ...aria }: { value: string[]; onChange: (tags: string[]) => void; id: string; disabled?: boolean; "aria-describedby"?: string; "aria-invalid"?: boolean; "aria-required"?: boolean }) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const tag = draft.trim().toLocaleLowerCase("tr-TR").replace(/[^a-z0-9çğıöşü-]/g, "");
    if (tag.length >= 2 && !value.includes(tag) && value.length < 8) onChange([...value, tag]);
    setDraft("");
  };
  return (
    <div className={styles.tagInput}>
      {value.map((tag) => <span key={tag} className={styles.tag}>{tag}{disabled ? null : <button type="button" aria-label={`${tag} etiketini kaldır`} onClick={() => onChange(value.filter((item) => item !== tag))}><X size={12} /></button>}</span>)}
      {disabled ? null : <input id={id} {...aria} value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === ",") { event.preventDefault(); add(); } if (event.key === "Backspace" && !draft && value.length) onChange(value.slice(0, -1)); }} onBlur={add} placeholder={value.length ? "" : "vip, pilot…"} aria-label="Etiket ekle" />}
    </div>
  );
}

export const percent = (value: number | null | undefined, digits = 1) => (value === null || value === undefined ? "—" : `%${(value * 100).toLocaleString("tr-TR", { maximumFractionDigits: digits })}`);
export const monthShort = (month: string) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString("tr-TR", { month: "short", timeZone: "UTC" });

/* ------------------------------------------------------------ Vurgu kartları */

/*
 * Sayfanın tek "ana mesajı" için renkli kart (sitedeki GradientCard ile aynı bileşen ve tonlar).
 * Her sayfada en fazla bir sıra (1–3 kart) kullanılır; geri kalan içerik beyaz Panel'de kalır, böylece renk öncelik anlatır.
 * metric: büyük sayı (sayaç animasyonlu) · ring: yüzde halkası (site kanıt kartı dili) · list: durum maddeleri · action: beyaz düğme.
 */
export type SpotlightItem = { key: string; label: ReactNode; value?: ReactNode; href?: string; alert?: boolean };

export function Spotlight({ tone, eyebrow, title, metric, ring, items, action, children, index = 0, className }: {
  tone: GradientTone;
  eyebrow: ReactNode;
  title?: ReactNode;
  metric?: { value: number; decimals?: number; prefix?: string; suffix?: string; caption?: ReactNode };
  /** `score`: 0–100 puan (ör. sağlık skoru) yüzde işaretsiz yazılır. */
  ring?: { value: number; label: ReactNode; sub?: ReactNode; unit?: "percent" | "score" };
  items?: SpotlightItem[];
  action?: { href: string; label: string };
  watermark?: ReactNode;
  children?: ReactNode;
  index?: number;
  className?: string;
}) {
  return (
    <Reveal index={index} className={cn(styles.spotlightCell, className)}>
      {/* Sade beyaz kart (2026-12-11 · 6, kullanıcı kararı): yönetim paneli gradyan ve filigran taşımaz; ton yalnız üst etiketin
          noktasında kalır. tone/watermark imzası korunur, çağıranlar değişmez. */}
      <section className={styles.spotlight} data-tone={tone}>
        <p className={styles.spotlightEyebrow}>{eyebrow}</p>
        {title ? <h3 className={styles.spotlightTitle}>{title}</h3> : null}
        {metric ? (
          <p className={styles.spotlightMetric}>
            <strong><AnimatedNumber value={metric.value} decimals={metric.decimals} prefix={metric.prefix} suffix={metric.suffix} /></strong>
            {metric.caption ? <span>{metric.caption}</span> : null}
          </p>
        ) : null}
        {ring ? (
          <div className={styles.spotlightRing}>
            <Ring value={ring.value} size={96} tone="violet" label={`${ring.unit === "score" ? `${Math.round(ring.value)}/100` : `%${Math.round(ring.value)}`}${typeof ring.label === "string" ? ` ${ring.label}` : ""}`}>
              <b>{ring.unit === "score" ? Math.round(ring.value) : `%${Math.round(ring.value)}`}</b>
            </Ring>
            <span><strong>{ring.label}</strong>{ring.sub ? <small>{ring.sub}</small> : null}</span>
          </div>
        ) : null}
        {children}
        {items?.length ? (
          <ul className={styles.spotlightList}>
            {items.map((item) => {
              const Icon = item.alert ? CircleAlert : CircleCheck;
              const body = <><Icon size={16} aria-hidden="true" /><span>{item.label}</span>{item.value !== undefined ? <b>{item.value}</b> : null}</>;
              return <li key={item.key} data-alert={item.alert || undefined}>{item.href ? <Link href={item.href}>{body}</Link> : <span className={styles.spotlightRow}>{body}</span>}</li>;
            })}
          </ul>
        ) : null}
        {action ? <Button asChild variant="outline" className={styles.spotlightAction}><Link href={action.href}>{action.label}<ArrowRight size={16} aria-hidden="true" /></Link></Button> : null}
      </section>
    </Reveal>
  );
}

/** Vurgu kartlarının sırası: geniş ekranda yan yana (2 veya 3), dar ekranda alt alta. */
export function SpotlightRow({ children, columns = 3 }: { children: ReactNode; columns?: 2 | 3 }) {
  /* Vurgu kartlarının başlığı (site GradientCard) h3'tür; bölümün ilk öğesi olduğunda h1 → h3 atlamasın diye
     ekran okuyucuya bir h2 verilir. Izgaranın dışında durur, nth-child yerleşimini bozmaz. */
  return <section><h2 className="sr-only">Öne çıkanlar</h2><div className={styles.spotlightGrid} data-columns={columns}>{children}</div></section>;
}
