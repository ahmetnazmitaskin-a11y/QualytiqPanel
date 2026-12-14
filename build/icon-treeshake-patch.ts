import type { Plugin } from "vite";

/**
 * `@animateicons/react/lucide` ağaç sallama yaması (2026-12-06, performans).
 *
 * Paket 509 ikonu küçültülmüş tek bir dosyada (~830 KB) yayımlıyor. Her ikon `var X=forwardRef(...)` ile tanımlanıp hemen
 * ardından `X.displayName="..."` ataması alıyor. Paketleyici bu iki kalıbı yan etkili sayar: `forwardRef` çağrısında
 * `#__PURE__` işareti yok, `displayName` ataması da bir nesneyi değiştiriyor. Sonuçta yalnız birkaç ikon kullanan bir
 * sayfa bile 509 ikonun hepsini indiriyordu.
 *
 * Yama `forwardRef` çağrılarını saf olarak işaretler ve `displayName` atamalarını kaldırır (yalnız React DevTools'taki
 * görünen adı etkiler). Böylece paketleyici kullanılmayan ikonları atabilir. Paket sürümü değişip kalıp kaybolursa
 * build bir uyarı yazar ve dosyaya dokunmaz.
 */
export function iconTreeshakePatch(): Plugin {
  return {
    name: "qualytiq:icon-treeshake-patch",
    enforce: "pre",
    transform(code, id) {
      if (!/@animateicons[\\/]react[\\/]dist[\\/](lucide|huge)\.js$/.test(id.split("?")[0])) return null;
      const before = code.length;
      let pure = 0;
      let names = 0;
      const next = code
        .replace(/=forwardRef\(/g, () => { pure += 1; return "=/*#__PURE__*/forwardRef("; })
        .replace(/;[A-Za-z_$][\w$]*\.displayName="[^"]*";/g, () => { names += 1; return ";"; });
      if (!pure || !names) {
        this.warn(`@animateicons ağaç sallama yaması uygulanamadı (forwardRef: ${pure}, displayName: ${names}); paket sürümünü kontrol edin.`);
        return null;
      }
      return { code: next, map: null, meta: { before } };
    },
  };
}
