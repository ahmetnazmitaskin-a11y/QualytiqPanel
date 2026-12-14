"use client";

import { useSyncExternalStore } from "react";
import { CONSENT_KEY, CONSENT_VERSION, type ConsentDecision, type ConsentState } from "./consent";

/*
 * Çerez onayı (tarayıcı). Karar `qualytiq.consent` anahtarında durur; sürüm değişirse bant yeniden sorulur. Rastgele tarayıcı
 * kimliği (`qualytiq.consent.id`) yalnız bandın gösterilme ve karar sayılarını eşleştirmek içindir; kişiyle eşleşmez.
 * Bant, oynatma çerçevesinde (/admin › Oturum kayıtları) hiç görünmez ve hiçbir şey kaydedilmez.
 */

const ID_KEY = "qualytiq.consent.id";
const SHOWN_KEY = "qualytiq.consent.shown";
export const CONSENT_OPEN_EVENT = "qualytiq:consent-open";

let cached: ConsentState | null | undefined;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

function read(): ConsentState | null {
  try {
    const value = JSON.parse(window.localStorage.getItem(CONSENT_KEY) ?? "null") as ConsentState | null;
    return value && value.v === CONSENT_VERSION && typeof value.id === "string" ? value : null;
  } catch {
    return null;
  }
}

const snapshot = () => (cached === undefined ? (cached = read()) : cached);

/** Karar: `undefined` sunucuda / ilk çizimde, `null` henüz karar yok, aksi hâlde kayıtlı karar. */
export function useConsent() {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, snapshot, () => undefined);
}

function browserId() {
  try {
    const existing = window.localStorage.getItem(ID_KEY);
    if (existing && /^[a-z0-9-]{16,40}$/.test(existing)) return existing;
    const id = crypto.randomUUID();
    window.localStorage.setItem(ID_KEY, id);
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

function post(body: Record<string, unknown>) {
  fetch("/api/public/consent", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, locale: document.documentElement.lang.slice(0, 2), path: window.location.pathname }), keepalive: true, cache: "no-store" }).catch(() => {});
}

/** Bant bu sekmede ilk kez göründü (yanıt oranı için). */
export function reportConsentShown() {
  try {
    if (window.sessionStorage.getItem(SHOWN_KEY)) return;
    window.sessionStorage.setItem(SHOWN_KEY, "1");
  } catch { /* depolama kapalı: yine de bir kez gönderilir */ }
  post({ id: browserId(), decision: "shown" });
}

export function saveConsent(decision: Exclude<ConsentDecision, "shown">, choice: { analytics: boolean; replay: boolean }) {
  const analytics = decision === "all" || (decision === "custom" && choice.analytics);
  const replay = decision === "all" || (decision === "custom" && choice.replay);
  const state: ConsentState = { v: CONSENT_VERSION, id: browserId(), analytics, replay, at: new Date().toISOString() };
  try { window.localStorage.setItem(CONSENT_KEY, JSON.stringify(state)); } catch { /* yalnız bu sayfa */ }
  cached = state;
  notify();
  post({ id: state.id, decision: decision === "custom" && analytics && replay ? "all" : decision === "custom" && !analytics && !replay ? "none" : decision, analytics, replay });
}

/** Altbilgideki "Çerez tercihleri" bağlantısı: tercih penceresini açar. */
export const openConsentPreferences = () => window.dispatchEvent(new Event(CONSENT_OPEN_EVENT));

/** /admin › Oturum kayıtları oynatıcısının çerçevesi: sayım, bant, Qubi ve kayıt kapalıdır. */
export function isReplayFrame() {
  if (typeof window === "undefined") return false;
  try {
    return window.self !== window.top || new URLSearchParams(window.location.search).has("__replay");
  } catch {
    return true;
  }
}
