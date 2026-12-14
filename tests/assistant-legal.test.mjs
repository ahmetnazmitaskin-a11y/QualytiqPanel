import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

async function renderPath(pathname) {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}-${pathname}`);
  const { default: worker } = await import(workerUrl.href);
  return worker.fetch(
    new Request(`http://localhost${pathname}`, { headers: { accept: "text/html" } }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

test("bot runtime runs the tool loop, collects client actions and sums token usage", async () => {
  const { runBot } = await import("../lib/bots/runtime.ts");
  const calls = [];
  const replies = [
    { model: "gpt-6-luna", output: [
      { type: "reasoning", id: "rs_1", encrypted_content: "x", summary: [] },
      { type: "function_call", call_id: "a", name: "lookup", arguments: "{\"q\":\"x\"}" },
      { type: "function_call", call_id: "b", name: "go", arguments: "{\"page\":\"reviews\"}" },
    ], usage: { input_tokens: 100, output_tokens: 10, total_tokens: 110, input_tokens_details: { cached_tokens: 40 } } },
    { model: "gpt-6-luna", output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: "Tamam." }] }], usage: { input_tokens: 150, output_tokens: 5, total_tokens: 155 } },
  ];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    calls.push(JSON.parse(init.body));
    return new Response(JSON.stringify(replies[calls.length - 1]), { status: 200 });
  };
  try {
    const bot = {
      id: "t", name: "T", description: "", model: "gpt-6-luna", maxHistory: 2, maxOutputTokens: 100, maxToolRounds: 2,
      reasoningEffort: "minimal", verbosity: "low", systemPrompt: () => "sys", requiresTool: () => true, suggestions: [],
      tools: [
        { kind: "server", name: "lookup", description: "", parameters: { type: "object", properties: {} }, run: (args) => ({ found: args.q }) },
        { kind: "client", name: "go", description: "", parameters: { type: "object", properties: {} }, validate: () => null, summarize: (args) => `git ${args.page}` },
      ],
    };
    const context = { page: "/", profile: { name: "A", title: "", email: "", phone: "" }, preferences: { language: "tr", theme: "light", weeklyReport: false, riskAlerts: false, twoFactor: false }, business: null };
    const messages = [{ role: "user", content: "eski" }, { role: "assistant", content: "cevap" }, { role: "user", content: "yorumları göster" }];
    const result = await runBot({ bot, apiKey: "test", messages, context });

    assert.equal(result.ok, true);
    assert.equal(result.reply, "Tamam.");
    assert.deepEqual(result.actions, [{ tool: "go", args: { page: "reviews" }, summary: "git reviews" }]);
    assert.equal(result.usage.totalTokens, 265);
    assert.equal(result.usage.cachedTokens, 40);
    assert.equal(result.usage.rounds, 2);
    assert.deepEqual(result.usage.toolCalls, ["lookup", "go"]);
    assert.equal(calls[0].tool_choice, "required", "veri niyetinde ilk tur araç zorunlu");
    assert.equal(calls[0].reasoning.effort, "minimal");
    assert.equal(calls[0].instructions, "sys");
    assert.equal(calls[0].input.length, 2, "son maxHistory (2) mesaj; sistem istemi instructions'ta");
    assert.ok(calls[1].input.some((item) => item.type === "reasoning"), "akıl yürütme öğesi sonraki tura taşınır");
    assert.ok(calls[1].input.some((item) => item.type === "function_call_output" && item.output.includes("found")));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("OpenAI key stays server-side and out of git", () => {
  const client = read("../lib/bots/client.ts") + read("../app/components/assistant/assistant-chat.tsx");
  assert.doesNotMatch(client, /OPENAI_API_KEY|sk-proj-|api\.openai\.com/);
  assert.match(read("../app/api/assistant/route.ts"), /readSecret\("OPENAI_API_KEY"\)/);
  assert.match(read("../.gitignore"), /^\.env\*$/m);
});

test("signup links point to existing legal documents", () => {
  const documents = read("../lib/legal/documents.ts");
  const signup = read("../app/components/auth/signup-flow.tsx") + read("../app/components/auth/auth-kit.tsx");
  const slugs = [...signup.matchAll(/href="\/legal\/([a-z-]+)"/g)].map((match) => match[1]);
  assert.ok(slugs.length >= 6);
  for (const slug of new Set(slugs)) assert.match(documents, new RegExp(`slug: "${slug}"`), slug);
  assert.match(signup, /options=\{SECTORS\} allowCustom/);
});

test("server-renders legal pages and the detailed signup", async () => {
  const legal = await renderPath("/legal/kullanim-kosullari");
  assert.equal(legal.status, 200);
  const html = await legal.text();
  assert.match(html, /Kullanım Koşulları/);
  assert.match(html, /Taslak metin/);

  const index = await (await renderPath("/legal")).text();
  assert.match(index, /KVKK Aydınlatma Metni/);

  const signup = await (await renderPath("/signup")).text();
  assert.match(signup, /Cep telefonu/);
  assert.match(signup, /Adım 1 \/ 8|Adım <!-- -->1<!-- --> \/ <!-- -->8/);
});

test("country list covers every dial code with a Turkish name and a flag file", async () => {
  const { existsSync } = await import("node:fs");
  const { getCountryList, getCountry, toInternational, formatNational } = await import("../lib/countries.ts");
  const countries = getCountryList();
  assert.ok(countries.length >= 240);
  assert.deepEqual({ ...getCountry("TR") }, { code: "TR", name: "Türkiye", dial: "+90" });
  assert.equal(getCountry("DE").name, "Almanya");
  for (const country of countries) assert.ok(existsSync(new URL(`../public/flags/${country.code}.svg`, import.meta.url)), country.code);
  assert.equal(formatNational("5321112233", "TR"), "532 111 22 33");
  assert.equal(toInternational("532 111 22 33", "TR"), "+90 532 111 22 33");
  assert.equal(toInternational("532", "TR"), null);
  const signup = read("../app/components/auth/signup-flow.tsx");
  assert.match(signup, /<PhoneField/);
  assert.match(signup, /<CountrySelect/);
  assert.doesNotMatch(signup, /TR_CITIES|COUNTRIES/);
});

test("help center articles are linked, categorised and server-rendered", async () => {
  const { HELP_ARTICLES, HELP_CATEGORIES, POPULAR_HELP } = await import("../lib/help/articles.ts");
  const slugs = new Set(HELP_ARTICLES.map((article) => article.slug));
  assert.ok(HELP_ARTICLES.length >= 25);
  for (const category of HELP_CATEGORIES) assert.ok(HELP_ARTICLES.some((article) => article.category === category.id), category.id);
  for (const article of HELP_ARTICLES) for (const slug of article.related ?? []) assert.ok(slugs.has(slug), `${article.slug} -> ${slug}`);
  for (const slug of POPULAR_HELP) assert.ok(slugs.has(slug), slug);
  // MDS 5.24 ilk içerik seti
  for (const slug of ["google-business-profile-baglama", "baglanti-sorunlari", "marka-tonu-ayarlama", "yanitlar-otomatik-mi-yayinlaniyor", "paket-degistirme", "abonelik-iptali", "veriler-nerede-saklaniyor"]) assert.ok(slugs.has(slug), slug);

  const hub = await (await renderPath("/help")).text();
  assert.match(hub, /aria-label="Konular"/);
  assert.match(hub, /href="\/help\/google-business-profile-baglama"/);
  const article = await renderPath("/help/paketler-ve-limitler");
  assert.equal(article.status, 200);
  assert.match(await article.text(), /19,90 USD/);
});

test("assistant strips unsolicited trailing offers but keeps greetings", () => {
  const source = read("../lib/bots/qualytiq-assistant.ts");
  assert.match(source, /postProcess:/);
  assert.match(source, /trimTrailingOffers/);
  assert.doesNotMatch(source, /sonda tek, kısa ve somut bir sonraki adım öner/);
});
