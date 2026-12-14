/*
 * Site fotoğraflarını yeniden kodlar (2026-12-06, performans).
 *
 * Büyük fotoğraflar (hero, sektör, hikâye) WebP q74 / effort 6 ile yeniden kodlanır ve en fazla MAX genişliğe indirilir;
 * dar alanlarda (menü kartı, hikâye kartı) kullanılmak üzere 800 px genişliğinde `-800.webp` kopyası üretilir. Kaynak
 * dosyalar git'te olduğu için işlem geri alınabilir. Yeni bir büyük fotoğraf eklendiğinde: `node scripts/optimize-site-images.mjs`.
 * Zaten küçük olan dosyalar (≤ 120 KB ve ≤ MAX genişlik) atlanır; betik tekrar çalıştırıldığında kaliteyi düşürmez.
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const FILES = [
  ["public/site/hero-restoran.webp", 1600],
  ["public/site/sectors/zincir.webp", 1200],
  ["public/site/sectors/restoran.webp", 1200],
  ["public/site/sectors/otel.webp", 1200],
  ["public/site/sectors/klinik.webp", 1200],
  ["public/site/sectors/kafe.webp", 1200],
  ["public/site/sectors/e-ticaret.webp", 1200],
  ["public/site/stories/kurumsal.webp", 1200],
];
const WEBP = { quality: 74, effort: 6, smartSubsample: true };

for (const [file, max] of FILES) {
  if (!fs.existsSync(file)) continue;
  const input = fs.readFileSync(file);
  const meta = await sharp(input).metadata();
  const small = file.replace(/\.webp$/, "-800.webp");
  const before = input.length;
  if (before > 120 * 1024 || (meta.width ?? 0) > max) {
    const output = await sharp(input).resize({ width: Math.min(max, meta.width ?? max), withoutEnlargement: true }).webp(WEBP).toBuffer();
    if (output.length < before) fs.writeFileSync(file, output);
  }
  if (!fs.existsSync(small)) fs.writeFileSync(small, await sharp(input).resize({ width: 800, withoutEnlargement: true }).webp(WEBP).toBuffer());
  console.log(`${path.basename(file)}: ${Math.round(before / 1024)} KB → ${Math.round(fs.statSync(file).size / 1024)} KB · 800 px: ${Math.round(fs.statSync(small).size / 1024)} KB`);
}
