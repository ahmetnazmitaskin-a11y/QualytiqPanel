"use client";

import { SESSION_LIMITS, type SessionEvent } from "./consent";

/*
 * Oturum kaydı (yalnız onayla; app/components/site/consent-manager.tsx başlatır). Aynı sekmedeki sayfa geçişleri tek oturumdur
 * (tam sayfa yüklemelerinde de `sessionStorage` ile sürer); 30 dakika hareketsizlik ya da 4 saat sonra yeni oturum açılır.
 * - Yalnız analiz onayı: olay gönderilmez, yalnız özet (süre, sayfa, tıklama, öfke tıklaması, kaydırma derinliği).
 * - Oturum kaydı onayı: imleç (~100 ms), tıklama ve öğenin kısa etiketi, kaydırma, pencere boyutu, sekme görünürlüğü ve odaklanılan
 *   alanın adı. Yazılan metin, form değerleri ve sayfa içeriği hiçbir zaman okunmaz; `data-replay-mask` içindeki öğelerin etiketi de.
 * Olaylar 5 saniyede bir ve sekme gizlenince (keepalive) gönderilir.
 */

const STATE_KEY = "qualytiq.session";
const FLUSH_MS = 5000;
const MOVE_MS = 100;
const SCROLL_MS = 150;

type Stored = { id: string; start: number; last: number; seq: number; pages: number; clicks: number; rage: number; scroll: number; entry: string };

let active: { stop: (discard?: boolean) => void; page: (path: string) => void; replay: boolean } | null = null;

function load(path: string): Stored {
  const now = Date.now();
  try {
    const value = JSON.parse(window.sessionStorage.getItem(STATE_KEY) ?? "null") as Stored | null;
    if (value && typeof value.id === "string" && now - value.last < SESSION_LIMITS.idle && now - value.start < SESSION_LIMITS.duration) return value;
  } catch { /* yeni oturum */ }
  return { id: crypto.randomUUID(), start: now, last: now, seq: 0, pages: 0, clicks: 0, rage: 0, scroll: 0, entry: path };
}

/** Tıklanan ya da odaklanılan öğenin kısa adı: erişilebilir ad, görünen metin ya da alan adı. Değer okunmaz. */
function describe(target: EventTarget | null) {
  if (!(target instanceof Element)) return "";
  // Yalnız etkileşimli öğeler adlandırılır; boş alana tıklamada sayfa metni okunmaz.
  const element = target.closest("a, button, [role='button'], [role='tab'], [role='switch'], [role='menuitem'], summary, label, input, select, textarea");
  if (!element || element.closest("[data-replay-mask]")) return "";
  const aria = element.getAttribute("aria-label");
  if (aria) return aria;
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement) {
    const labelText = element.labels?.[0]?.textContent;
    return labelText || element.getAttribute("placeholder") || element.name || element.type || "Alan";
  }
  const text = (element.textContent ?? "").replace(/\s+/g, " ").trim();
  return text.slice(0, 60);
}

export function startSessionRecorder(path: string, replay: boolean) {
  if (active && active.replay === replay) { active.page(path); return active.stop; }
  active?.stop();
  const state = load(path);
  const buffer: SessionEvent[] = [];
  const t = () => Date.now() - state.start;
  const clicks: { at: number; x: number; y: number }[] = [];
  let lastMove = 0;
  let lastScroll = 0;
  let dirty = true;
  let currentPath = "";

  const save = () => { try { window.sessionStorage.setItem(STATE_KEY, JSON.stringify(state)); } catch { /* yalnız bellek */ } };
  const push = (event: SessionEvent) => { if (replay) buffer.push(event); dirty = true; state.last = Date.now(); if (buffer.length >= 400) flush(); };
  const depth = () => {
    const height = document.documentElement.scrollHeight;
    if (height > 0) state.scroll = Math.max(state.scroll, Math.min(100, Math.round(((window.scrollY + window.innerHeight) / height) * 100)));
  };

  function flush(keepalive = false) {
    if (!dirty && !buffer.length) return;
    // 400 olay ≈ 15-35 KB: keepalive isteklerinin 64 KB sınırının altında kalır.
    const events = buffer.splice(0, 400);
    const params = new URLSearchParams(window.location.search);
    const body = JSON.stringify({
      id: state.id, seq: state.seq, path: currentPath, replay, events,
      meta: { entry: state.entry, locale: document.documentElement.lang.slice(0, 2), w: window.innerWidth, h: window.innerHeight, referrer: document.referrer, utm: params.get("utm_source") ?? "" },
      stats: { duration: Date.now() - state.start, pages: state.pages, clicks: state.clicks, rage: state.rage, scroll: state.scroll },
    });
    if (events.length) state.seq += 1;
    dirty = false;
    save();
    fetch("/api/public/session", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive, cache: "no-store" }).catch(() => {});
  }

  const page = (next: string) => {
    if (next === currentPath) return;
    currentPath = next;
    state.pages += 1;
    push([t(), "p", next, window.innerWidth, window.innerHeight]);
    push([t(), "s", Math.round(window.scrollY), document.documentElement.scrollHeight]);
    depth();
  };

  const onMove = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    const now = Date.now();
    if (now - lastMove < MOVE_MS) return;
    lastMove = now;
    push([t(), "m", Math.round(event.clientX), Math.round(event.clientY)]);
  };
  const onClick = (event: MouseEvent) => {
    const now = Date.now();
    const x = Math.round(event.clientX), y = Math.round(event.clientY);
    state.clicks += 1;
    push([t(), "c", x, y, describe(event.target)]);
    clicks.push({ at: now, x, y });
    while (clicks.length && now - clicks[0].at > 1000) clicks.shift();
    // Öfke tıklaması: aynı noktaya (30 px) 1 sn içinde 3. tıklama; seri başına bir kez sayılır.
    const near = clicks.filter((click) => Math.abs(click.x - x) < 30 && Math.abs(click.y - y) < 30);
    if (near.length === 3) { state.rage += 1; push([t(), "x", x, y]); }
  };
  const onScroll = () => {
    const now = Date.now();
    if (now - lastScroll < SCROLL_MS) return;
    lastScroll = now;
    depth();
    push([t(), "s", Math.round(window.scrollY), document.documentElement.scrollHeight]);
  };
  let resizeTimer = 0;
  const onResize = () => { window.clearTimeout(resizeTimer); resizeTimer = window.setTimeout(() => push([t(), "r", window.innerWidth, window.innerHeight]), 300); };
  const onVisibility = () => { push([t(), "v", document.hidden ? 0 : 1]); if (document.hidden) flush(true); };
  const onFocus = (event: FocusEvent) => {
    const target = event.target;
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) push([t(), "f", describe(target)]);
  };
  const onHide = () => flush(true);

  window.addEventListener("pointermove", onMove, { passive: true });
  window.addEventListener("click", onClick, { capture: true, passive: true });
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onResize);
  document.addEventListener("visibilitychange", onVisibility);
  document.addEventListener("focusin", onFocus);
  window.addEventListener("pagehide", onHide);
  const timer = window.setInterval(() => flush(), FLUSH_MS);
  page(path);

  /** discard: onay geri alındı, bekleyen olaylar gönderilmez. */
  const stop = (discard = false) => {
    if (discard) buffer.length = 0; else flush(true);
    window.clearInterval(timer);
    window.clearTimeout(resizeTimer);
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("click", onClick, { capture: true });
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("resize", onResize);
    document.removeEventListener("visibilitychange", onVisibility);
    document.removeEventListener("focusin", onFocus);
    window.removeEventListener("pagehide", onHide);
    if (active?.stop === stop) active = null;
  };
  active = { stop, page, replay };
  return stop;
}

export function stopSessionRecorder(discard = false) { active?.stop(discard); }
