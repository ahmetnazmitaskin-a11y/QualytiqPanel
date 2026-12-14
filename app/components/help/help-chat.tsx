"use client";

import { useFeature } from "@/lib/customer/client";
import { AnimatePresence, m } from "motion/react";
import { useRouter } from "next/navigation";
import { X } from "../site/icons";
import { Qubi } from "@/components/ui/qubi";
import { lazy, Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { SUPPORT_BOT_ID, SUPPORT_CHAT_STORAGE_KEY } from "@/lib/bots/support-meta";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import styles from "./help.module.css";

/* Qubi destek penceresi (2026-12-06; kapatma yalnız alttaki düğmeden, sohbet başlığında ✕ yok): ana sayfa dışındaki bütün site sayfalarında (SiteShell) sol altta. Panel içindeki
   Qualytiq AI ile aynı sohbet, ayrı destek botu; görünüm site temasında (menekşe başlık bandı, kanvas zemin, beyaz yazma
   kutusu). Sayfanın herhangi bir yerinden `askHelpChat(soru)` ile açılır (arama sonucu, makale kenar çubuğu).
   760 px altında ekranı kaplayan modal olur: odak içeride kalır, arka plan `inert` olur. */

/* Sohbet gövdesi (bot istemcisi, kayıt, örnek veriler) ayrı parçadır: sayfa açılışında indirilmez. Düğmenin üzerine
   gelindiğinde, odaklandığında ya da dokunulduğunda önceden yüklenir; çoğu zaman tıklamadan önce hazırdır. */
const loadAssistantChat = () => import("../assistant/assistant-chat");
const AssistantChat = lazy(() => loadAssistantChat().then((module) => ({ default: module.AssistantChat })));
let chatRequested = false;
function prefetchChat() {
  if (chatRequested) return;
  chatRequested = true;
  void loadAssistantChat();
}

const EVENT = "qualytiq:help-chat";
const EASE = [0.23, 1, 0.32, 1] as const;
const MODAL_QUERY = "(max-width: 760px)";
const FOCUSABLE = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function askHelpChat(prompt?: string) {
  prefetchChat();
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { prompt } }));
}

/** Sunucuda `false`; istemcide medya sorgusunu canlı izler (hidrasyon uyuşmazlığı üretmez). */
export function useMediaQuery(query: string) {
  return useSyncExternalStore(
    (listener) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", listener);
      return () => list.removeEventListener("change", listener);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** `keep` dışındaki her şeyi (yukarı doğru kardeşleri) `inert` yapar; geri alma işlevi döner. */
function makeOutsideInert(keep: HTMLElement[]) {
  const changed: HTMLElement[] = [];
  const kept = new Set<Element>();
  keep.forEach((element) => { for (let node: Element | null = element; node; node = node.parentElement) kept.add(node); });
  keep.forEach((element) => {
    for (let node: Element | null = element; node && node !== document.body; node = node.parentElement) {
      const parent: Element | null = node.parentElement;
      if (!parent) break;
      for (const sibling of Array.from(parent.children)) {
        if (kept.has(sibling) || !(sibling instanceof HTMLElement) || sibling.inert || changed.includes(sibling)) continue;
        if (sibling.tagName === "SCRIPT" || sibling.tagName === "STYLE") continue;
        sibling.inert = true;
        changed.push(sibling);
      }
    }
  });
  return () => changed.forEach((element) => { element.inert = false; });
}

export function HelpChat() {
  // /admin › Özellik bayrakları › live_support_chat kapalıysa canlı destek gösterilmez (yardım rehberleri açık kalır).
  const enabled = useFeature("live_support_chat");
  const router = useRouter();
  const reducedMotion = useReducedMotion();
  const modal = useMediaQuery(MODAL_QUERY);
  const [open, setOpen] = useState(false);
  const [externalPrompt, setExternalPrompt] = useState<{ id: number; text: string } | undefined>();
  const [compact, setCompact] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onAsk = (event: Event) => {
      const prompt = (event as CustomEvent<{ prompt?: string }>).detail?.prompt?.trim();
      setOpen(true);
      if (prompt) setExternalPrompt({ id: Date.now(), text: prompt });
    };
    window.addEventListener(EVENT, onAsk);
    return () => window.removeEventListener(EVENT, onAsk);
  }, []);

  // Sayfa alt bilgisi görünürken düğme yalnız ikona küçülür: alt bilgideki "Ücretsiz başlayın" düğmesini örtmez.
  const [footerVisible, setFooterVisible] = useState(false);
  useEffect(() => {
    const footer = document.querySelector("footer, [role=contentinfo]");
    if (!footer || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setFooterVisible(entry.isIntersecting), { rootMargin: "0px 0px -40px 0px" });
    observer.observe(footer);
    return () => observer.disconnect();
  }, []);

  // Dar ekranda aşağı kaydırırken düğme yalnız ikona küçülür (içeriği daha az örter); yukarı kaydırınca etiket geri gelir.
  useEffect(() => {
    if (!modal) return;
    let last = window.scrollY;
    let frame = 0;
    const onScroll = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const y = window.scrollY;
        if (Math.abs(y - last) < 8) return;
        setCompact(y > last && y > 120);
        last = y;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.removeEventListener("scroll", onScroll); window.cancelAnimationFrame(frame); };
  }, [modal]);

  const close = useCallback(() => {
    setOpen(false);
    window.requestAnimationFrame(() => launcherRef.current?.focus());
  }, []);

  // Açılışta odak: metin kutusu → ilk odaklanabilir öğe → panelin kendisi.
  useEffect(() => {
    if (!open) return;
    const focusInside = () => {
      const panel = panelRef.current;
      if (!panel) return;
      const target = panel.querySelector<HTMLElement>("textarea:not([disabled])") ?? panel.querySelector<HTMLElement>(FOCUSABLE) ?? panel;
      target.focus({ preventScroll: true });
    };
    const frame = window.requestAnimationFrame(focusInside);
    // Sohbet içeriği ilk kareden sonra (kayıt okunduktan sonra) yeniden çizilebilir; odak düşerse bir kez daha içeri alınır.
    const observer = new MutationObserver(() => {
      const panel = panelRef.current;
      if (panel && !panel.contains(document.activeElement)) focusInside();
    });
    if (panelRef.current) observer.observe(panelRef.current, { childList: true, subtree: true });
    const stop = window.setTimeout(() => observer.disconnect(), 4000);
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    return () => { window.cancelAnimationFrame(frame); window.clearTimeout(stop); observer.disconnect(); document.removeEventListener("keydown", onKey); };
  }, [close, open]);

  // Dar ekranda modal: arka plan inert, Tab panel ile alttaki Kapat düğmesi arasında döner (düğme panelin üstünde görünür kalır).
  useEffect(() => {
    if (!open || !modal) return;
    const panel = panelRef.current;
    const launcher = launcherRef.current;
    if (!panel) return;
    const restore = makeOutsideInert(launcher ? [panel, launcher] : [panel]);
    const onTab = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const items = [...Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)), ...(launcher ? [launcher] : [])].filter((element) => element.getClientRects().length > 0);
      if (!items.length) { event.preventDefault(); panel.focus(); return; }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === panel)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus(); }
      else if (!items.includes(active as HTMLElement) && active !== panel) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onTab);
    return () => { restore(); document.removeEventListener("keydown", onTab); };
  }, [modal, open]);

  const navigate = useCallback((url: string) => {
    if (url.startsWith("/help")) setOpen(window.matchMedia("(min-width: 761px)").matches);
    router.push(url);
  }, [router]);

  if (!enabled) return null;
  return (
    <>
      <AnimatePresence>
        {open ? (
          <m.div
            ref={panelRef}
            key="panel"
            className={styles.chatPanel}
            role="dialog"
            aria-modal={modal}
            aria-label="Qubi destek"
            tabIndex={-1}
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, transform: "translateY(12px) scale(0.98)" }}
            animate={{ opacity: 1, transform: "translateY(0px) scale(1)" }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, transform: "translateY(10px) scale(0.98)" }}
            transition={{ duration: reducedMotion ? 0.12 : 0.22, ease: EASE }}
          >
            <Suspense fallback={<div className={styles.chatLoading} role="status"><Qubi size={34} /><span>Qubi hazırlanıyor…</span></div>}>
              <AssistantChat variant="widget" botId={SUPPORT_BOT_ID} storageKey={SUPPORT_CHAT_STORAGE_KEY} navigate={navigate} externalPrompt={externalPrompt} />
            </Suspense>
          </m.div>
        ) : null}
      </AnimatePresence>
      <button ref={launcherRef} type="button" className={styles.chatLauncher} data-open={open || undefined} data-compact={(((modal && compact) || footerVisible) && !open) || undefined} onPointerEnter={prefetchChat} onFocus={prefetchChat} onTouchStart={prefetchChat} onClick={() => (open ? close() : setOpen(true))} aria-expanded={open} aria-label={open ? "Qubi desteği kapat" : "Qubi desteği aç"}>
        {/* İki yüz üst üste durur: açılınca "Qubi'ye sor" yukarı kayıp çıkar, "Kapat" alttan gelir (kapanınca tersi). */}
        <span className={styles.launcherTrack} aria-hidden="true">
          <span className={styles.launcherFace} data-face="ask"><span className={styles.launcherIcon}><Qubi size={26} /></span><span className={styles.launcherLabel}>Qubi&apos;ye sor</span></span>
          <span className={styles.launcherFace} data-face="close"><span className={styles.launcherIcon}><X size={18} /></span><span className={styles.launcherLabel}>Kapat</span></span>
        </span>
      </button>
    </>
  );
}

/** Makale ve arama yüzeylerinde sohbeti belirli bir soruyla açan düğme. */
export function AskHelpChatButton({ prompt, children, variant = "outline", className }: { prompt?: string; children: ReactNode; variant?: "outline" | "default" | "ghost" | "secondary"; className?: string }) {
  if (!useFeature("live_support_chat")) return null;
  return <Button type="button" variant={variant} className={className} onPointerEnter={prefetchChat} onFocus={prefetchChat} onClick={() => askHelpChat(prompt)}><Qubi size={20} />{children}</Button>;
}
