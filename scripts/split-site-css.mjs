/*
 * Site için hafif kök stil üretir (2026-12-06, performans).
 *
 * Sorun: kök layout panelin bütün stil dosyalarını (globals.css ~500 KB + theme-alignment, shell-frame, sidebar) her
 * rotaya yüklüyordu; tanıtım sitesi bunların çok küçük bir kısmını kullanır.
 *
 * Çözüm: bu betik panel stillerinden yalnız sitenin kullandığı kuralları `app/site-base.css` dosyasına çıkarır:
 *   - içe aktarmalar (tailwind, tw-animate, shadcn) ve tema tanımları (@theme, @custom-variant, @property, @font-face),
 *   - sınıf içermeyen seçiciler (:root, html, body, öğe ve öznitelik seçicileri: tokenlar ve temel stiller),
 *   - bütün sınıfları site kaynaklarında (site/yardım/giriş/yasal/asistan bileşenleri, components/ui, site sayfaları)
 *     geçen seçiciler,
 *   - bu kuralların ya da site CSS modüllerinin kullandığı @keyframes.
 * Kural sırası korunur. Panel rotaları (dashboard, account, admin) kendi layout'larında tam panel stillerini yükler;
 * tam dosya site-base'den sonra geldiği için panelde kaskad birebir aynıdır.
 *
 * Panel stillerini değiştirdikten sonra yeniden üretin: `node scripts/split-site-css.mjs` (build öncesi `prebuild` ile
 * otomatik çalışır).
 */
import fs from "node:fs";
import path from "node:path";
import postcss from "postcss";

const root = process.cwd();
const SOURCES = ["app/globals.css", "app/theme-alignment.css", "app/shell-frame.css", "app/sidebar.css"];
const PANEL_ONLY_IMPORTS = [/react-cmdk/];
const SITE_CODE_DIRS = [
  "app/components/site", "app/components/help", "app/components/auth", "app/components/legal", "app/components/assistant",
  "components/ui", "app/ozellikler", "app/qualytiq-ai", "app/analiz-ve-raporlar", "app/entegrasyonlar", "app/guvenlik",
  "app/yanit-standardi", "app/fiyatlandirma", "app/hakkimizda", "app/iletisim", "app/sss", "app/help", "app/status",
  "app/legal", "app/sektorler", "app/giris", "app/signup", "app/forgot-password", "app/reset-password", "app/access",
];
const SITE_CODE_FILES = ["app/page.tsx", "app/layout.tsx", "app/not-found.tsx", "lib/theme.ts"];
const SITE_CSS_DIRS = ["app/components/site", "app/components/help", "app/components/auth", "app/components/legal", "app/components/assistant", "components/ui"];

const walk = (dir, exts) => !fs.existsSync(dir) ? [] : fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const full = path.join(dir, entry.name);
  if (entry.isDirectory()) return walk(full, exts);
  return exts.some((ext) => full.endsWith(ext)) ? [full] : [];
});

// Site kaynaklarında geçen bütün kelime benzeri parçalar: className dizgileri, cn() çağrıları, şablon dizgileri.
const codeFiles = SITE_CODE_DIRS.flatMap((dir) => walk(dir, [".tsx", ".ts"])).concat(SITE_CODE_FILES.filter((file) => fs.existsSync(file)));
const tokens = new Set(["dark", "light"]);
for (const file of codeFiles) {
  const source = fs.readFileSync(file, "utf8");
  for (const literal of source.matchAll(/(["'`])((?:(?!\1)[^\\\n]|\\.)*)\1/g)) {
    for (const word of literal[2].split(/[^A-Za-z0-9_-]+/)) if (word) tokens.add(word);
  }
}
const siteCss = SITE_CSS_DIRS.flatMap((dir) => walk(dir, [".css"])).map((file) => fs.readFileSync(file, "utf8")).join("\n");

/**
 * `:is()`, `:where()`, `:not()`, `:has()` gibi parantezli kısımların içini atar. İçerideki bilinmeyen bir sınıf seçiciyi geçersiz
 * kılmaz (`:is(small, .caption)` yine `small` ile eşleşir); karar dıştaki sınıflarla verilir. Bu yaklaşım her zaman fazlasını
 * tutar: sitede eşleşemeyecek bir kural kalabilir, ama eşleşebilecek hiçbir kural atılmaz.
 */
function stripFunctional(selector) {
  let out = "";
  let depth = 0;
  for (const char of selector.replace(/\\./g, "").replace(/\[[^\]]*\]/g, "[]")) {
    if (char === "(") depth += 1;
    else if (char === ")") depth = Math.max(0, depth - 1);
    else if (depth === 0) out += char;
  }
  return out;
}
const isSiteSelector = (selector) => [...stripFunctional(selector).matchAll(/[.#](-?[A-Za-z_][\w-]*)/g)].every((match) => tokens.has(match[1]));

const out = postcss.root();
const keyframes = [];
let kept = 0;
let dropped = 0;

/** Bir düğümün site kopyasını döndürür (yoksa null). */
function filterNode(node) {
  if (node.type === "comment") return null;
  if (node.type === "decl") return node.clone();
  if (node.type === "rule") {
    // Virgülle ayrılmış her seçici ayrı değerlendirilir (postcss `selectors` :is() içindeki virgülleri bölmez).
    const selectors = node.selectors.filter(isSiteSelector);
    if (!selectors.length) { dropped += 1; return null; }
    kept += 1;
    const clone = node.clone();
    clone.selectors = selectors;
    return clone;
  }
  if (node.type === "atrule") {
    const name = node.name.toLowerCase();
    if (name === "import") return PANEL_ONLY_IMPORTS.some((pattern) => pattern.test(node.params)) ? null : node.clone();
    if (["custom-variant", "theme", "property", "font-face", "plugin", "source", "utility", "variant"].includes(name)) return node.clone();
    if (name.endsWith("keyframes")) { keyframes.push(node); return null; }
    if (!node.nodes) return node.clone();
    const clone = node.clone({ nodes: [] });
    for (const child of node.nodes) {
      const filtered = filterNode(child);
      if (filtered) clone.append(filtered);
    }
    return clone.nodes.length ? clone : null;
  }
  return null;
}

for (const file of SOURCES) {
  const ast = postcss.parse(fs.readFileSync(file, "utf8"), { from: file });
  out.append(postcss.comment({ text: ` ---- ${file} (site alt kümesi) ---- ` }));
  for (const node of ast.nodes) {
    const filtered = filterNode(node);
    if (filtered) out.append(filtered);
  }
}

// Kullanılan anahtar kareler (site-base kuralları ya da site CSS modülleri adlarını anıyorsa).
const baseText = out.toString();
const usedKeyframes = keyframes.filter((rule) => new RegExp(`\\b${rule.params.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(baseText + siteCss));
const seen = new Set();
for (const rule of usedKeyframes) {
  const key = rule.params.trim();
  if (seen.has(key)) continue;
  seen.add(key);
  out.append(rule.clone());
}

// @import kuralları dosyanın başında olmalı.
const imports = out.nodes.filter((node) => node.type === "atrule" && node.name === "import");
for (const node of imports) node.remove();
const header = `/* ÜRETİLMİŞ DOSYA — elle düzenlemeyin. Kaynak: ${SOURCES.join(", ")}. Üretici: scripts/split-site-css.mjs */\n`;
const css = header + imports.map((node) => node.toString() + ";").join("\n") + "\n" + out.toString() + "\n";
fs.writeFileSync("app/site-base.css", css);

const before = SOURCES.reduce((sum, file) => sum + fs.statSync(file).size, 0);
console.log(`site-base.css: ${Math.round(css.length / 1024)} KB (kaynak ${Math.round(before / 1024)} KB) · kural ${kept} kaldı / ${dropped} çıkarıldı · keyframes ${seen.size}/${keyframes.length} · token ${tokens.size}`);
