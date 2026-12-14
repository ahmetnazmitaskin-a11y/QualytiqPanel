"use client";

import { lazy, type ComponentType } from "react";

/*
 * Kod parçası yüklenemezse (ağ kesintisi, yeni sürüm sonrası eski parça adı, tarayıcı önbellek hatası) sayfa iskelette
 * takılı kalmasın: istek bir kez yeniden denenir, yine olmazsa sayfa bir kez yenilenir. Yenileme 30 sn içinde tekrarlanmaz;
 * ikinci hata sınır bileşenine (hata sayfası) iletilir.
 */

const RELOAD_KEY = "qualytiq:chunk-reload";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- React.lazy ile aynı imza
export function lazyRetry<T extends ComponentType<any>>(factory: () => Promise<{ default: T }>) {
  return lazy(async () => {
    try {
      return await factory();
    } catch (error) {
      await new Promise((resolve) => setTimeout(resolve, 600));
      try {
        return await factory();
      } catch {
        if (typeof window !== "undefined") {
          let last = 0;
          try { last = Number(window.sessionStorage.getItem(RELOAD_KEY) ?? 0); } catch { /* depolama kapalı */ }
          if (Date.now() - last > 30_000) {
            try { window.sessionStorage.setItem(RELOAD_KEY, String(Date.now())); } catch { /* depolama kapalı */ }
            window.location.reload();
            return new Promise<never>(() => {});
          }
        }
        throw error;
      }
    }
  });
}
