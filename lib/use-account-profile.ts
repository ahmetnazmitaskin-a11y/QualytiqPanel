"use client";

import { useEffect, useState } from "react";
import { createDefaultAccountState, readAccountState, type AccountDemoState } from "./account-store";

/*
 * Kayıtlı kullanıcının profilini (kayıt akışında girilen ad, unvan, e-posta) arayüze taşır.
 * İlk render sunucuyla aynı varsayılanı kullanır (hydration güvenli), ardından tarayıcı deposundan okunur.
 */
export function useAccountProfile(): AccountDemoState["profile"] {
  const [profile, setProfile] = useState(() => createDefaultAccountState().profile);
  useEffect(() => {
    const sync = () => setProfile(readAccountState().profile);
    const frame = window.requestAnimationFrame(sync);
    window.addEventListener("storage", sync);
    window.addEventListener("focus", sync);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("storage", sync);
      window.removeEventListener("focus", sync);
    };
  }, []);
  return profile;
}

/** Günün saatine göre selamlama; sunucu saatiyle uyuşmazlık olmaması için mount sonrası hesaplanır. */
export function useGreeting() {
  const [greeting, setGreeting] = useState("Merhaba");
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const hour = new Date().getHours();
      // 00–05 arası "Günaydın" yerine "İyi geceler" (denetim: gece 01:30 selamı).
      setGreeting(hour < 5 ? "İyi geceler" : hour < 12 ? "Günaydın" : hour < 18 ? "Merhaba" : "İyi akşamlar");
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);
  return greeting;
}
