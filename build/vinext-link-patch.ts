import type { Plugin } from "vite";

/*
 * vinext 1.0.0-beta.2 + rolldown 1.0.1 üretim derlemesinde `next/link`, tıklamada `await import("./navigation.js")`
 * içinden `navigateClientSide`'ı ad ile okur; istemci parçasında bu dışa aktarım bulunmadığı için tıklama
 * `preventDefault` sonrası "is not a function" hatası verip hiçbir yere gitmiyordu (logo, başlık, alt bilgi, panel).
 * Aynı nedenle önceden yükleme `getPrefetchInterceptionContext` hatası basıyordu (2026-12-06).
 *
 * Bu eklenti yalnız vinext'in link shim'ini dönüştürür: fonksiyon yoksa sayfa normal tarayıcı gezintisiyle açılır,
 * önceden yükleme sessizce atlanır. Bağlantıların kendi onClick/preventDefault davranışına dokunmaz.
 * vinext düzeltildiğinde (dönüşüm hedefi bulunamazsa uyarı basılır) eklenti silinebilir.
 */
const TARGETS: [string, string][] = [
  [
    `const { navigateClientSide } = await import("./navigation.js");`,
    `const navigateClientSide = (await import("./navigation.js")).navigateClientSide ?? ((href, mode) => { if (mode === "replace") window.location.replace(href); else window.location.assign(href); return new Promise(() => {}); });`,
  ],
  [
    `const interceptionContext = getPrefetchInterceptionContext(fullHref);`,
    `if (typeof getPrefetchInterceptionContext !== "function") return;\n\t\t\t\tconst interceptionContext = getPrefetchInterceptionContext(fullHref);`,
  ],
];

export function vinextLinkPatch(): Plugin {
  return {
    name: "qualytiq:vinext-link-patch",
    enforce: "pre",
    transform(code, id) {
      if (!/vinext[\/]dist[\/]shims[\/]link\.js$/.test(id.split("?")[0])) return null;
      let next = code;
      for (const [from, to] of TARGETS) {
        if (next.includes(from)) next = next.replace(from, to);
        else this.warn(`vinext link yaması uygulanamadı (vinext güncellenmiş olabilir): ${from.slice(0, 60)}`);
      }
      return next === code ? null : { code: next, map: null };
    },
  };
}
