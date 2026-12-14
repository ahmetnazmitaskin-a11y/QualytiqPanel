/*
 * Open Graph kapaklarını üretir (plan 5.3): `app/og/[slug]` sayfalarının 1200 × 630 ekran görüntüsünü başsız Edge/Chrome ile
 * alır, sharp ile sıkıştırıp `public/og/<slug>.png` dosyasına yazar.
 *   1) Sunucuyu başlatın (npm run build && npm run start, ya da dev)  2) npm run og  [-- --base http://localhost:3000]
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";

const base = process.argv.includes("--base") ? process.argv[process.argv.indexOf("--base") + 1] : "http://localhost:3000";
const source = fs.readFileSync("lib/site/og.ts", "utf8");
const block = source.slice(source.indexOf("OG_CARDS"), source.indexOf("};", source.indexOf("OG_CARDS")));
const slugs = [...block.matchAll(/^\s+"?([a-z-]+)"?:\s*\{/gm)].map((match) => match[1]);
const browsers = [
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
];
const browser = browsers.find((candidate) => fs.existsSync(candidate));
if (!browser) throw new Error("Başsız tarayıcı bulunamadı (Edge ya da Chrome).");
fs.mkdirSync("public/og", { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "qualytiq-og-"));
for (const slug of slugs) {
  const raw = path.join(tmp, `${slug}.png`);
  execFileSync(browser, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1", "--window-size=1200,630", `--user-data-dir=${path.join(tmp, "profile")}`, "--virtual-time-budget=4000", `--screenshot=${raw}`, `${base}/og/${slug}`], { stdio: "ignore" });
  const out = `public/og/${slug}.png`;
  await sharp(raw).resize(1200, 630).png({ compressionLevel: 9, palette: true, quality: 90, effort: 10 }).toFile(out);
  console.log(`${out}: ${Math.round(fs.statSync(out).size / 1024)} KB`);
}
fs.rmSync(tmp, { recursive: true, force: true });
