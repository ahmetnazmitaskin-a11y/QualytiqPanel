import assert from "node:assert/strict";
import test from "node:test";
import { clampInt, like, selectColumns } from "../lib/admin/server/query-limits.ts";

test("search text is capped before building the LIKE pattern", () => {
  const bytes = (text) => new TextEncoder().encode(text).length;
  assert.equal(like("a".repeat(3000)), `%${"a".repeat(48)}%`);
  for (const input of ["ş".repeat(200), "_".repeat(200), "a_ş%".repeat(50)]) assert.ok(bytes(like(input)) <= 50, input.slice(0, 8));
  assert.equal(like("ş".repeat(200)), `%${"ş".repeat(24)}%`);
  assert.equal(like("_".repeat(200)).endsWith(`${String.fromCharCode(92)}_%`), true, "kaçış bölünmez");
});

test("CSV header columns come from the export SELECT list", () => {
  assert.deepEqual(selectColumns("SELECT i.number, o.name AS organization, i.period FROM invoices i JOIN organizations o ON o.id = i.org_id"), ["number", "organization", "period"]);
  assert.deepEqual(selectColumns("SELECT created_at, admin_email FROM admin_audit_log"), ["created_at", "admin_email"]);
  assert.deepEqual(selectColumns("select a.x as y from t"), ["y"]);
});

test("query numbers are floored, clamped and fall back on junk", () => {
  assert.equal(clampInt("100000", 5, 100, 25), 100);
  assert.equal(clampInt("-3", 1, 1000, 1), 1);
  assert.equal(clampInt("2.7", 1, 1000, 1), 2);
  for (const junk of [null, undefined, "", "  ", "abc", "Infinity", "NaN"]) assert.equal(clampInt(junk, 5, 100, 25), 25, String(junk));
  assert.equal(clampInt("0", 5, 100, 25), 5);
});

test("LIKE pattern escapes wildcards and the escape character", () => {
  const backslash = String.fromCharCode(92);
  assert.equal(like("ab"), "%ab%");
  assert.equal(like("50%_off"), `%50${backslash}%${backslash}_off%`);
  assert.equal(like(`a${backslash}b`), `%a${backslash}${backslash}b%`);
});
