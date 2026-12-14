"use client";

import { AnimatePresence, m } from "motion/react";
import { X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { cn } from "@/lib/utils";
import styles from "./dialog.module.css";

/*
 * Ortak pencere ve kaydet çubuğu (müşteri paneli ve Hesabım). Gerçek overlay oldukları için gölge taşırlar;
 * pencerede Escape kapatır, odak içeride kalır, kapanınca açan öğeye döner. Reduced-motion'da yalnız solma.
 */

const FOCUSABLE = "a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex='-1']), iframe";

function trapTab(event: KeyboardEvent, container: HTMLElement | null) {
  if (event.key !== "Tab" || !container) return;
  const items = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((item) => item.offsetParent !== null);
  if (!items.length) return;
  const first = items[0];
  const last = items[items.length - 1];
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
}

function usePortalReady() {
  const [ready, setReady] = useState(false);
  useEffect(() => { const frame = window.requestAnimationFrame(() => setReady(true)); return () => window.cancelAnimationFrame(frame); }, []);
  return ready;
}

export function Dialog({ open, title, description, icon, tone = "default", size = "default", onClose, children, footer, onSubmit }: {
  open: boolean;
  title: string;
  description?: ReactNode;
  icon?: ReactNode;
  tone?: "default" | "danger";
  /** wide: 640 px; xl: 880 px (iki sütunlu ödeme penceresi). */
  size?: "default" | "wide" | "xl";
  onClose: () => void;
  children?: ReactNode;
  footer?: ReactNode;
  /** Verilirse gövde ve alt bilgi bir form olur; Enter ile gönderilir. */
  onSubmit?: () => void;
}) {
  const reducedMotion = useReducedMotion();
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const ready = usePortalReady();
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const returnFocus = document.activeElement as HTMLElement | null;
    const frame = window.requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>("input, textarea, select, button:not([data-dialog-close])")?.focus());
    const onKey = (event: KeyboardEvent) => {
      const stack = document.querySelectorAll("[data-ql-dialog]");
      if (stack.length && stack[stack.length - 1] !== panel.current) return;
      if (event.key === "Escape") {
        // Pencere içindeki açık liste (ülke, seçim kutusu) Esc'yi kendisi kapatır; pencere açık kalır.
        if (event.defaultPrevented || document.querySelector("[data-radix-popper-content-wrapper]")) return;
        event.preventDefault(); closeRef.current(); return;
      }
      trapTab(event, panel.current);
    };
    document.addEventListener("keydown", onKey);
    return () => { window.cancelAnimationFrame(frame); document.removeEventListener("keydown", onKey); returnFocus?.focus?.(); };
  }, [open]);

  if (!ready) return null;
  const body = <>
    {children ? <div className={styles.body}>{children}</div> : null}
    {footer ? <footer className={styles.foot}>{footer}</footer> : null}
  </>;
  return createPortal(
    <AnimatePresence>
      {open ? (
        <div className={styles.layer} key="dialog">
          <m.button type="button" className={styles.scrim} aria-label="Pencereyi kapat" tabIndex={-1} onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} />
          <m.div ref={panel} role="dialog" aria-modal="true" data-ql-dialog aria-labelledby={titleId} className={cn(styles.dialog, tone === "danger" && styles.danger, size === "wide" && styles.wide, size === "xl" && styles.xl)}
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }} transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}>
            <header className={styles.head}>
              {icon ? <span className={styles.icon} aria-hidden="true">{icon}</span> : null}
              <div><h2 id={titleId}>{title}</h2>{description ? <p>{description}</p> : null}</div>
              <Button type="button" variant="ghost" size="icon" onClick={onClose} aria-label="Kapat" data-dialog-close><X size={18} /></Button>
            </header>
            {onSubmit ? <form className={styles.form} noValidate onSubmit={(event) => { event.preventDefault(); onSubmit(); }}>{body}</form> : body}
          </m.div>
        </div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}

/** Kaydedilmemiş değişiklik çubuğu: sayfanın altında ortada belirir; Vazgeç ve Kaydet. */
export function SaveBar({ open, busy = false, message = "Kaydedilmemiş değişiklikleriniz var.", onDiscard, onSave }: { open: boolean; busy?: boolean; message?: string; onDiscard: () => void; onSave: () => void }) {
  const reducedMotion = useReducedMotion();
  const ready = usePortalReady();
  if (!ready) return null;
  return createPortal(
    <AnimatePresence>
      {open ? (
        <m.div key="save-bar" className={styles.saveBar} role="region" aria-label="Kaydedilmemiş değişiklikler"
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 24, x: "-50%" }} animate={{ opacity: 1, y: 0, x: "-50%" }} exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 24, x: "-50%" }} transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}>
          <span className={styles.saveDot} aria-hidden="true" />
          <p role="status" aria-live="polite">{message}</p>
          <div>
            <Button type="button" variant="ghost" onClick={onDiscard} disabled={busy}>Vazgeç</Button>
            <Button type="button" onClick={onSave} disabled={busy}>{busy ? "Kaydediliyor…" : "Kaydet"}</Button>
          </div>
        </m.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
