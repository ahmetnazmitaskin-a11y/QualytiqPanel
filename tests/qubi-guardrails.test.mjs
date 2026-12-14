import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("Qubi never applies account changes without the user's approval", () => {
  const client = read("lib/bots/client.ts");
  assert.match(client, /CONFIRM_TOOLS = new Set\(\["set_theme", "update_profile", "update_preferences"\]\)/);
  const chat = read("app/components/assistant/assistant-chat.tsx");
  // Onay gerektiren eylem otomatik çalışmaz; yalnız decideAction(…, true) uygular.
  assert.match(chat, /needsConfirmation\(action\) \? null : executeBotAction/);
  assert.match(chat, /const decideAction = /);
  assert.match(chat, />Onayla<\/Button>/);
  // Yeniden açılışta bekleyen onaylar uygulanmaz.
  assert.match(chat, /action\.pending \? \{ \.\.\.action, pending: undefined, declined: true/);
});

test("Qubi stays on topic", () => {
  const scope = read("lib/bots/scope.ts");
  assert.match(scope, /export function isOffTopic/);
  assert.match(scope, /PRODUCT_WORDS/);
  assert.match(read("app/components/assistant/assistant-chat.tsx"), /if \(isOffTopic\(prompt\)\)/);
  assert.match(read("lib/bots/qualytiq-assistant.ts"), /Kapsam: Yalnız Qualytiq/);
  assert.match(read("lib/bots/support-assistant.ts"), /Yalnız Qualytiq ile ilgili sorulara cevap ver/);
});

test("Qubi has risk, review detail and platform read tools", () => {
  const tools = read("lib/bots/tools.ts");
  for (const name of ["get_risk_signals", "get_review_detail", "get_platforms"]) assert.match(tools, new RegExp(`name: "${name}"`), name);
});
