import assert from "node:assert/strict";
import test from "node:test";

/* Tanıtım sitesi: sayfalar sunucuda çizilir, ana sayfa önce ürünü gösterir, eski giriş bağlantıları /giris'e yönlenir. */

async function fetchPage(path) {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-site`);
  const { default: worker } = await import(workerUrl.href);
  return worker.fetch(
    new Request(`http://localhost${path}`, { headers: { accept: "text/html" }, redirect: "manual" }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

/* Sekiz katman paneli (EngineStack, id="motor") 2026-12-04'te ana sayfadan geçici olarak kaldırıldı; geri açılırsa testi de geri ekleyin. */
test("home page shows the reply flow, the feature grid, the risk gate and no problem section", async () => {
  const response = await fetchPage("/");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<title>Qualytiq — Yorum yönetimi ve Qualytiq AI yanıt motoru<\/title>/);
  assert.match(html, /Her yorum tek kuyrukta\./);
  assert.match(html, /Her yanıt sizin sesinizle\./);
  assert.match(html, /id="nasil"/);
  assert.match(html, /Yorum gelir\./);
  assert.match(html, /Yanıt hazır\./);
  assert.match(html, /Karar sizin\./);
  assert.match(html, /Tek panel. Gereken her şey./);
  assert.match(html, /Riskli yorum kapıdan geçmez/);
  assert.doesNotMatch(html, /Yorumlar birikir/);
  assert.doesNotMatch(html, /Switched to client rendering/);
});

test("legacy /?next= links go to the login page", async () => {
  const response = await fetchPage("/?next=%2Fdashboard");
  assert.ok([302, 303, 307, 308].includes(response.status), `status ${response.status}`);
  assert.equal(new URL(response.headers.get("location"), "http://localhost").pathname + new URL(response.headers.get("location"), "http://localhost").search, "/giris?next=%2Fdashboard");
});

const PAGES = {
  "/qualytiq-ai": /Yanıtsız yorumlar birikir/,
  "/yanit-standardi": /Standardın \d+ bölümü/,
  "/guvenlik": /Ölçtüğümüz kadarını söyleriz/,
  "/ozellikler": /Tek yorum kuyruğu/,
  "/analiz-ve-raporlar": /PDF raporlar/,
  "/entegrasyonlar": /Beş platform, tek kuyruk/,
  "/sektorler": /Tüm işletmeler/,
  "/sektorler/tum-isletmeler": /İşletmenizi bulun/,
  "/sektorler/otel": /Otel için yorum yönetimi/,
  "/sektorler/kafe": /Kafe için yorum yönetimi/,
  "/fiyatlandirma": /Paketler yan yana/,
  "/sss": /Aklınıza takılan her şey/,
  "/hakkimizda": /Nasıl çalışırız/,
  "/iletisim": /Konuşalım/,
};

for (const [path, marker] of Object.entries(PAGES)) {
  test(`server-renders ${path}`, async () => {
    const response = await fetchPage(path);
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, marker);
    assert.match(html, /<link rel="canonical"/);
    assert.doesNotMatch(html, /Switched to client rendering/);
  });
}

test("qualytiq-ai page embeds the live demo", async () => {
  const html = await (await fetchPage("/qualytiq-ai")).text();
  assert.match(html, /id="dene"/);
  assert.match(html, /Motora gönder/);
});

test("sitemap lists the marketing pages", async () => {
  const response = await fetchPage("/sitemap.xml");
  assert.equal(response.status, 200);
  const xml = await response.text();
  for (const path of Object.keys(PAGES)) assert.match(xml, new RegExp(`${path}</loc>`));
});
