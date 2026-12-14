"use client";

import { SettingsIcon as AnimatedSettingsIcon } from "@animateicons/react/lucide";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { InteractiveAnimatedIcon } from "@/components/ui/interactive-animated-icon";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { notificationItems, notificationPriorityMeta, type NotificationGroup, type NotificationItem } from "@/lib/demo/notifications-demo";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { cn } from "@/lib/utils";
import styles from "./notification-center.module.css";

const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const GROUP_ORDER: readonly NotificationGroup[] = ["Bugün", "Dün", "Bu hafta"];

/*
 * Bildirim merkezi (MDS 3.7.4): zilin altından, profil menüsüyle aynı hizada (üst çubuğun altı, sağdan 18 px)
 * açılan popover panel. Tek seçici (Tümü / Okunmamış), günlere göre liste; satırda tür ikonu, başlık, kısa mesaj
 * ve zaman. Risk rengi yalnız acil/kritik bildirimde kullanılır ve her zaman "Kritik"/"Acil" metniyle gelir.
 * Satıra dokunmak kaydı açar ve okundu yapar. Açılış 180 ms, kapanış 150 ms; reduced-motion'da yalnız solma.
 */
export function NotificationCenter({ unreadIds, onClose, onSetRead, onMarkAllRead, onOpenItem, onOpenPreferences }: {
  unreadIds: readonly number[];
  onClose: () => void;
  onSetRead: (id: number, read: boolean) => void;
  onMarkAllRead: (ids: readonly number[]) => void;
  onOpenItem: (item: NotificationItem) => void;
  onOpenPreferences: () => void;
}) {
  const reducedMotion = useReducedMotion();
  const [view, setView] = useState<"all" | "unread">("all");
  const panel = useRef<HTMLElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const unreadSet = useMemo(() => new Set(unreadIds), [unreadIds]);

  const visible = notificationItems.filter((item) => view === "all" || unreadSet.has(item.id));
  const groups = GROUP_ORDER.map((group) => ({ group, items: visible.filter((item) => item.group === group) })).filter((entry) => entry.items.length);
  const unreadCount = unreadIds.length;

  useEffect(() => {
    const returnFocus = document.activeElement as HTMLElement | null;
    const frame = window.requestAnimationFrame(() => closeButton.current?.focus());
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab" || !panel.current) return;
      const focusable = Array.from(panel.current.querySelectorAll<HTMLElement>('button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'));
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKeyDown);
      returnFocus?.focus();
    };
  }, [onClose]);

  const listTransition = reducedMotion ? { duration: 0 } : { duration: 0.2, ease: EASE_OUT };
  const enter = { duration: reducedMotion ? 0.12 : 0.18, ease: EASE_OUT };
  const leave = { duration: reducedMotion ? 0.1 : 0.15, ease: EASE_OUT };

  return (
    <div className={styles.layer}>
      <motion.button type="button" className={styles.scrim} aria-label="Bildirim merkezini kapat" tabIndex={-1} onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={enter} />
      <motion.aside
        ref={panel}
        id="notification-center"
        className={styles.panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="notification-title"
        initial={reducedMotion ? { opacity: 0 } : { opacity: 0, transform: "translateY(-6px) scale(0.97)" }}
        animate={{ opacity: 1, transform: "translateY(0px) scale(1)", transition: enter }}
        exit={reducedMotion ? { opacity: 0, transition: leave } : { opacity: 0, transform: "translateY(-4px) scale(0.98)", transition: leave }}
      >
        <header className={styles.head}>
          <div className={styles.title}>
            <h2 id="notification-title">Bildirimler</h2>
            {unreadCount ? <span className={styles.count}>{unreadCount} yeni</span> : null}
          </div>
          <div className={styles.headActions}>
            <Button type="button" variant="ghost" size="icon" onClick={onOpenPreferences} aria-label="Bildirim tercihleri"><InteractiveAnimatedIcon icon={AnimatedSettingsIcon} size={18} /></Button>
            <Button ref={closeButton} type="button" variant="ghost" size="icon" onClick={onClose} aria-label="Bildirim merkezini kapat"><X size={18} aria-hidden="true" /></Button>
          </div>
        </header>

        <div className={styles.controls}>
          <SegmentedControl value={view} onValueChange={setView} ariaLabel="Gösterilen bildirimler" className={styles.viewSegment} options={[{ value: "all", label: "Tümü" }, { value: "unread", label: "Okunmamış" }]} />
          {unreadCount ? <Button type="button" variant="link" className={styles.markAll} onClick={() => onMarkAllRead(unreadIds)}>Tümünü okundu yap</Button> : null}
        </div>

        <div className={styles.list} aria-live="polite">
          {groups.length ? groups.map(({ group, items }) => (
            <section key={group} className={styles.group} aria-label={group}>
              <h3>{group}</h3>
              <ul>
                <AnimatePresence initial={false}>
                  {items.map((item) => {
                    const unread = unreadSet.has(item.id);
                    const urgent = item.priority === "critical" || item.priority === "emergency";
                    return (
                      <motion.li key={item.id} layout={!reducedMotion} initial={reducedMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={listTransition} className={cn(styles.item, unread && styles.itemUnread)}>
                        <button type="button" className={styles.itemMain} onClick={() => { onSetRead(item.id, true); onOpenItem(item); }}>
                          <span className={styles.itemBody}>
                            <strong>{urgent && !item.title.startsWith(notificationPriorityMeta[item.priority].label) ? <em className={styles.urgentTag}>{notificationPriorityMeta[item.priority].label}</em> : null}{item.title}</strong>
                            <span className={styles.itemMessage}>{item.message}</span>
                            <small>{item.time}{item.branch ? ` · ${item.branch}` : ""}</small>
                          </span>
                          {unread ? <span className="sr-only">Okunmamış.</span> : null}
                        </button>
                        {unread ? (
                          <button type="button" className={styles.readToggle} onClick={() => onSetRead(item.id, true)} aria-label={`${item.title}: okundu olarak işaretle`} title="Okundu olarak işaretle">
                            <i aria-hidden="true" />
                          </button>
                        ) : null}
                      </motion.li>
                    );
                  })}
                </AnimatePresence>
              </ul>
            </section>
          )) : (
            <div className={styles.empty} role="status">
              {view === "unread" ? (
                <>
                  <strong>Okunmamış bildirim yok</strong>
                  <p>Geçmiş bildirimler Tümü görünümünde.</p>
                  <Button type="button" variant="outline" onClick={() => setView("all")}>Tümünü göster</Button>
                </>
              ) : (
                <>
                  <strong>Bildirim yok</strong>
                  <p>Son 7 gündeki yorum olayları burada listelenir.</p>
                </>
              )}
            </div>
          )}
        </div>
      </motion.aside>
    </div>
  );
}
