/*
 * Telefon/ülke seçicisindeki bayrakları country-flag-icons paketinden public/flags altına kopyalar.
 * Yalnız libphonenumber-js'in tanıdığı ülkeler kopyalanır. Paket güncellenince yeniden çalıştırın:
 *   node scripts/copy-flags.mjs
 */
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { getCountries } from "libphonenumber-js/min";

const source = new URL("../node_modules/country-flag-icons/3x2/", import.meta.url);
const target = new URL("../public/flags/", import.meta.url);
mkdirSync(target, { recursive: true });

let copied = 0;
const missing = [];
for (const code of getCountries()) {
  const file = new URL(`${code}.svg`, source);
  if (!existsSync(file)) { missing.push(code); continue; }
  copyFileSync(file, new URL(`${code}.svg`, target));
  copied += 1;
}
console.log(`${copied} bayrak kopyalandı${missing.length ? `; eksik: ${missing.join(", ")}` : ""}.`);
