import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("company settings reach the reply engine and the queue", () => {
  const engine = read("lib/reviews/engine/index.ts");
  for (const key of ["\"thank\"", "\"useName\"", "\"revisit\"", "\"channel\""]) assert.match(engine, new RegExp(`behaviour\\(${key}`), key);
  assert.match(engine, /settings\.responses\?\.length/);
  assert.match(engine, /businessFacts\(settings\)/);
  for (const field of ["hours", "holidays", "services", "phone"]) assert.match(engine, new RegExp(`business\\.${field}`), field);
  assert.match(engine, /tone\.solutionText/);
  const pipeline = read("lib/reviews/pipeline.ts");
  assert.match(pipeline, /ORDER BY \$\{await queueOrder\(d1, orgId\)\}/);
  assert.match(pipeline, /criticalFirst/);
});

test("team notification settings drive the notification center", () => {
  const live = read("lib/live-data.ts");
  assert.match(live, /notificationAllowed\(rules, event, role\)/);
  assert.match(live, /responses\.lowScore/);
  assert.match(live, /responses\.target/);
  assert.match(live, /inQuietHours\(/);
  assert.match(live, /quotaAlert/);
  const settings = read("app/components/operations/company-settings.tsx");
  assert.match(settings, /from "@\/lib\/notification-rules"/);
  assert.doesNotMatch(settings, /localization\.weekStart/);
});

test("roles are enforced on every customer write endpoint", () => {
  const api = read("lib/reviews/customer-api.ts");
  assert.match(api, /await requirePermission\(d1, identity, needed\)/);
  for (const action of ["publish", "draft", "\"draft-save\"", "reject", "\"cancel-auto\""]) assert.match(api, new RegExp(`${action}: PERMISSION\\.`), action);
  assert.match(read("lib/reviews/reports.ts"), /requirePermission\(ctx\.d1, ctx\.identity, PERMISSION\.reports\)/);
  const team = read("lib/customer/team.ts");
  assert.match(team, /can\(role, PERMISSION\.team, customRoles\)/);
  // Özel roller kaldırıldı; hazır rol izinlerini yalnız Owner değiştirir ve yalnız hazır roller atanabilir.
  assert.doesNotMatch(team, /path\[1\] === "roles"/);
  assert.match(team, /path\[1\] === "role-permissions"[\s\S]*actorRole !== "Owner"/);
  // Ayar kaydı özel rolleri değiştiremez.
  assert.match(read("lib/reviews/server.ts"), /next\.customRoles = previous\.customRoles/);
  assert.doesNotMatch(read("lib/team-store.ts"), /localStorage\.setItem\(ROLES_KEY/);
});

test("AI insights and report summary use OpenRouter when configured", () => {
  const ai = read("lib/ai/server.ts");
  assert.match(ai, /readSecret\("OPENROUTER_API_KEY"\)/);
  assert.match(ai, /openRouterKey \? OPENROUTER_URL : OPENAI_URL/);
});

test("Qubi answers period questions and help matches the real connection flow", () => {
  assert.match(read("lib/bots/tools.ts"), /name: "get_period_stats"/);
  const help = read("lib/help/articles.ts");
  assert.doesNotMatch(help, /güvenli OAuth yetkilendirmesi/);
  assert.doesNotMatch(help, /Yeniden yetkilendir'i seçin/);
  // Doğrudan bağlantı (OAuth) ve anahtar tanımlı değilken talep akışı birlikte anlatılır (integration-page ile aynı).
  assert.match(help, /Google ile devam edin/);
  assert.match(help, /destek ekibi bağlantıyı kurar/);
});
