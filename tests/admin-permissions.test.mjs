import assert from "node:assert/strict";
import test from "node:test";
import { ADMIN_PERMISSIONS, ADMIN_ROLES, can, EMAIL_PATTERN, parseUsdToCents, passwordProblem, permissionsFor, rolesWith } from "../lib/admin/permissions.ts";

test("owner has every admin permission and only owner can manage admins", () => {
  assert.deepEqual(permissionsFor("owner").sort(), [...ADMIN_PERMISSIONS].sort());
  for (const role of ADMIN_ROLES) assert.equal(can(role, "admins.write"), role === "owner", role);
});

test("finance edits billing and plans but not organizations or settings", () => {
  assert.ok(can("finance", "billing.write"));
  assert.ok(can("finance", "plans.write"));
  assert.ok(!can("finance", "orgs.write"));
  assert.ok(!can("finance", "settings.write"));
  assert.ok(!can("finance", "admins.read"));
});

test("support can help customers without destructive or billing rights", () => {
  for (const permission of ["tickets.write", "orgs.support", "users.support", "compliance.write"]) assert.ok(can("support", permission), permission);
  for (const permission of ["orgs.write", "orgs.delete", "billing.write", "plans.write", "users.write", "flags.write"]) assert.ok(!can("support", permission), permission);
});

test("viewer can only read", () => {
  assert.ok(permissionsFor("viewer").every((permission) => permission.endsWith(".read")));
  assert.ok(!can("viewer", "admins.read"));
});

test("admin password rule and USD parsing", () => {
  assert.equal(passwordProblem("kisa1"), "Şifre en az 12 karakter olmalı.");
  assert.ok(passwordProblem("sadeceharflerdenoluşan"));
  assert.equal(passwordProblem("uzunVeGüvenli2026"), null);
  assert.equal(parseUsdToCents("39,90"), 3990);
  assert.equal(parseUsdToCents("4.9"), 490);
  assert.equal(parseUsdToCents("12,345"), null);
  assert.equal(parseUsdToCents("-3"), null);
});

test("admin forms and server share one e-mail rule", () => {
  for (const ok of ["ekip@qualytiq.com", "a.b+c@alt.alan.com.tr"]) assert.ok(EMAIL_PATTERN.test(ok), ok);
  for (const bad of ["abc", "a@b", "a@b.c", "a b@c.com", "@qualytiq.com"]) assert.ok(!EMAIL_PATTERN.test(bad), bad);
});

test("AI writes (reply evaluation, cost refresh) need ai.write, not the read permission", () => {
  for (const role of ["owner", "admin", "support"]) assert.ok(can(role, "ai.write"), role);
  for (const role of ["finance", "viewer"]) { assert.ok(!can(role, "ai.write"), role); assert.ok(can(role, "ai.read"), role); }
});

test("read-only notes name the roles that hold a permission", () => {
  assert.equal(rolesWith("admins.write"), "Owner");
  assert.equal(rolesWith("orgs.write"), "Owner veya Admin");
  assert.match(rolesWith("ai.write"), /^Owner, Admin veya Destek$|Destek/);
});
