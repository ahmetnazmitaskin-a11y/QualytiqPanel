import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

async function render() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request("http://localhost/giris", { headers: { accept: "text/html" } }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

test("server-renders the Qualytiq login experience", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<html[^>]*lang="tr"/i);
  assert.match(html, /<title>Giriş yap — Qualytiq<\/title>/i);
  assert.match(html, /Tekrar hoş geldiniz/);
  for (const provider of ["Google", "LinkedIn", "Apple"]) assert.match(html, new RegExp(`${provider} ile giriş yap`));
  assert.match(html, /href="\/forgot-password"/);
  assert.match(html, /href="\/signup"/);
  assert.doesNotMatch(html, /Demo verileriyle/);
  assert.match(html, /data-slot="card"/);
  assert.match(html, /data-slot="button"/);
  assert.match(html, /data-slot="input"/);
  assert.match(html, /data-slot="label"/);
  assert.match(html, /data-slot="separator"/);
  assert.doesNotMatch(html, /codex-preview|Your site is taking shape|react-loading-skeleton/i);
});

test("auth screens use shared primitives without raw controls", () => {
  const source = ["auth-kit", "login-screen", "signup-flow", "password-recovery"]
    .map((name) => readFileSync(new URL(`../app/components/auth/${name}.tsx`, import.meta.url), "utf8"))
    .join("\n");
  assert.doesNotMatch(source, /<(?:button|input|select|textarea)\b/);
  for (const primitive of ["Button", "Checkbox", "Input", "Label", "UnifiedSelect"]) {
    assert.match(source, new RegExp(`<${primitive}\\b`));
  }
  for (const route of ["signup", "forgot-password", "reset-password"]) {
    assert.match(readFileSync(new URL(`../app/${route}/page.tsx`, import.meta.url), "utf8"), /export default function/);
  }
});

test("overview uses a three-card area trend and separates topics from the intervention queue", () => {
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  const chart = readFileSync(new URL("../app/components/overview-echart.tsx", import.meta.url), "utf8");
  assert.match(css, /\.qov-main-column\s*\{[^}]*display:\s*grid/s);
  assert.match(css, /\.qov-trend-grid\s*\{[^}]*display:\s*grid/s);
  assert.match(css, /\.qov-trend-primary/);
  assert.match(css, /\.qov-trend-mini/);
  assert.doesNotMatch(css, /\.qov-echart\s*\{[^}]*height:\s*590px/s);
  assert.doesNotMatch(chart, /MarkPointComponent|dataZoom/);
  assert.match(chart, /LineChart/);
  assert.match(chart, /areaStyle/);
  assert.doesNotMatch(chart, /BarChart/);
});

test("typography is centralized into brand and UI role tokens", () => {
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  const layout = readFileSync(new URL("../app/layout.tsx", import.meta.url), "utf8");
  const chart = readFileSync(new URL("../app/components/overview-echart.tsx", import.meta.url), "utf8");

  assert.match(css, /--font-brand:\s*"DM Sans Variable"/);
  assert.match(css, /--font-ui:\s*"DM Sans Variable"/);
  assert.match(css, /--font-micro:\s*var\(--font-ui\)/);
  for (const role of ["display-xl", "display", "h1", "h2", "h3", "h4", "body-lg", "body", "small", "label", "caption"]) {
    assert.match(css, new RegExp(`--type-${role}:`));
  }
  for (const [weight, value] of [["regular", 400], ["medium", 500], ["semibold", 600], ["bold", 700]]) {
    assert.match(css, new RegExp(`--weight-${weight}:\\s*${value}`));
  }
  for (const size of [12, 13, 14, 16, 18, 20, 24, 30, 32]) {
    assert.match(css, new RegExp(`--type-${size}:\\s*${size}px`));
  }
  assert.doesNotMatch(layout, /GeistSans/);
  assert.match(layout, /@fontsource-variable\/dm-sans/);
  assert.doesNotMatch(layout, /@fontsource-variable\/(?:plus-jakarta-sans|inter)/);
  assert.match(chart, /getComputedStyle\(document\.body\)\.fontFamily/);
});

test("shared UI primitives own standard page controls and number animation", () => {
  const pages = {
    branches: readFileSync(new URL("../app/components/operations/organization-center.tsx", import.meta.url), "utf8"),
    reports: readFileSync(new URL("../app/components/operations/reports-center.tsx", import.meta.url), "utf8"),
    dashboard: readFileSync(new URL("../app/components/dashboard-app.tsx", import.meta.url), "utf8"),
    reviews: readFileSync(new URL("../app/components/reviews-center.tsx", import.meta.url), "utf8"),
  };

  for (const [name, source] of Object.entries(pages)) {
    assert.doesNotMatch(source, /from ["']@number-flow\/react["']/, `${name} must delegate number motion to AnimatedNumber`);
  }

  // Raporlar arşivi 2026-12-08'de sade listeye geçti (özet şeridi ve tablo yok); diğer ortak bileşenler zorunlu kalır.
  const required = { branches: ["Button", "SectionHeader", "SearchField", "StatStrip|SummaryBand", "Panel", "DataTable"], reports: ["Button", "SectionHeader", "SearchField", "Panel", "EmptyState"] };
  for (const name of ["branches", "reports"]) {
    const source = pages[name];
    // Özet şeridi: eski StatStrip ya da onun yerini alan ortak gradyan bant (SummaryBand).
    for (const primitive of required[name]) {
      assert.match(source, new RegExp(`\\b(?:${primitive})\\b`), `${name} must use ${primitive}`);
    }
    assert.doesNotMatch(source, /function\s+(?:Branch|Report)Number\b/);
  }

  for (const primitive of ["BulkActionBar", "Button", "PageHeader", "SearchField", "Panel"]) {
    assert.match(pages.reviews, new RegExp(`\\b${primitive}\\b`), `reviews must use ${primitive}`);
  }
  assert.match(pages.reviews, /<nav[^>]*aria-label="Yorum durumları"/);
  assert.doesNotMatch(pages.reviews, /<Textarea|<textarea|review-drawer/);
  assert.doesNotMatch(pages.dashboard, /function ReviewQueuePage/);
});

test("all product categories are routed pages with loading skeletons", () => {
  const routes = ["chat", "reviews", "ai", "analytics", "reports", "branches", "integration", "team", "settings"];
  const overview = readFileSync(new URL("../app/dashboard/page.tsx", import.meta.url), "utf8");
  const rootLoading = readFileSync(new URL("../app/dashboard/loading.tsx", import.meta.url), "utf8");
  assert.match(overview, /activePage="overview"/);
  assert.match(rootLoading, /DashboardPageSkeleton/);
  for (const route of routes) {
    const page = readFileSync(new URL(`../app/dashboard/${route}/page.tsx`, import.meta.url), "utf8");
    const loading = readFileSync(new URL(`../app/dashboard/${route}/loading.tsx`, import.meta.url), "utf8");
    assert.match(page, /DashboardRoute/);
    assert.match(loading, /default/);
  }
  for (const route of ["account", "help"]) {
    const page = readFileSync(new URL(`../app/${route}/page.tsx`, import.meta.url), "utf8");
    const loading = readFileSync(new URL(`../app/${route}/loading.tsx`, import.meta.url), "utf8");
    assert.match(page, /metadata/);
    // Hesabım kendi yerleşimini taklit eden iskeleti, Yardım merkezi ortak sayfa iskeletini kullanır (DESIGN.md).
    assert.match(loading, /AccountSkeleton|PageSkeleton/);
  }
});
