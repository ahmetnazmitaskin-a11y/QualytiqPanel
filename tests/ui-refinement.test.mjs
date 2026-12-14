import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

test("dark review interaction surfaces have semantic dark values", () => {
  // Koyu tema nötr siyahtır (DESIGN.md): üzerine gelme yüzeyi nötr gri, seçili yüzey hafif mavi-gri.
  assert.match(css, /html\[data-theme="dark"\],\s*html\.dark\s*\{[^}]*--surface-hover:\s*#232323;[^}]*--surface-selected:\s*#293448;/s);
});

test("Analytics inherits theme surfaces, dividers and selected colors", () => {
  const tokens = css.match(/\.page-frame\[data-page="analytics"\]\s*\{[^}]*--qov-accent:[^}]*\}/s)?.[0];
  assert.ok(tokens);
  for (const role of ["surface", "surface-tonal", "line", "line-soft", "accent-strong", "accent-soft"]) {
    assert.match(tokens, new RegExp(`--qov-${role}:\\s*var\\(--`));
  }
});

test("AI reply actions wrap at their available panel width", () => {
  assert.match(css, /\.draft-actions\s*\{[^}]*flex-wrap:\s*wrap;/s);
});

test("AI success distribution and status aliases resolve to existing theme tokens", () => {
  assert.match(css, /--success-ink:\s*var\(--success-text\);/);
  assert.match(css, /--success-soft:\s*var\(--success-bg\);/);
});

test("review route selection is revealed without scrolling the document", () => {
  const source = readFileSync(new URL("../app/components/reviews-center.tsx", import.meta.url), "utf8");
  assert.match(source, /ref=\{statusTabsRef\}/);
  assert.match(source, /querySelector<HTMLElement>\('\[aria-current="page"\]'\)/);
  // Durum sekmeleri aynı sayfada filtreler: rota değişmez, adres replaceState ile güncellenir.
  assert.match(source, /window\.history\.replaceState/);
  assert.doesNotMatch(source, /href=\{tab\.path\}/);
  assert.match(source, /navigation\.scrollTo\(\{ left: navigation\.scrollLeft \+ delta, behavior: "instant" \}\)/);
  assert.match(source, /\}, \[status\]\)/);
  // Belge kaydırması yalnız dar ekranda seçilen yorumun ayrıntısına yapılır; sekme seçimi belgeyi kaydırmaz.
  assert.doesNotMatch(source, /current\??\.scrollIntoView/);
});
