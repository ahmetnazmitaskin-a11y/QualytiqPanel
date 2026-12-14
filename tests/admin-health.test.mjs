import assert from "node:assert/strict";
import test from "node:test";
import { healthScore, ipMatches, isValidIpRule } from "../lib/admin/health.ts";
import { can } from "../lib/admin/permissions.ts";

const healthy = { status: "active", aiUsed: 600, aiQuota: 1000, lastActiveDays: 1, failedInvoices: 0, openTickets: 0, urgentTickets: 0, integrationErrors: 0, integrations: 3, users: 4, usersWithTwoFactor: 4, trialDaysLeft: null };

test("an engaged, paying customer is healthy with no penalties", () => {
  const result = healthScore(healthy);
  assert.equal(result.tier, "healthy");
  assert.ok(result.score >= 90, String(result.score));
  assert.ok(result.factors.every((factor) => factor.impact >= 0));
});

test("payment problems and inactivity push a customer into risk, with reasons", () => {
  const result = healthScore({ ...healthy, status: "past_due", failedInvoices: 2, lastActiveDays: 40, aiUsed: 0, integrationErrors: 2 });
  assert.equal(result.tier, "risk");
  assert.ok(result.score < 50, String(result.score));
  assert.ok(result.factors.length >= 3);
  assert.ok(result.factors.every((factor) => factor.label.length > 0));
});

test("score stays within 0–100 and factors are sorted by impact", () => {
  const result = healthScore({ ...healthy, status: "suspended", failedInvoices: 9, lastActiveDays: 400, aiUsed: 0, urgentTickets: 5, openTickets: 9, integrationErrors: 5, integrations: 0, usersWithTwoFactor: 0, trialDaysLeft: 1 });
  assert.ok(result.score >= 0 && result.score <= 100);
  const negatives = result.factors.filter((factor) => factor.impact < 0).map((factor) => factor.impact);
  assert.deepEqual(negatives, [...negatives].sort((a, b) => a - b));
});

test("IPv4 CIDR matching", () => {
  assert.ok(ipMatches("85.105.12.44", "85.105.12.0/24"));
  assert.ok(!ipMatches("85.105.13.1", "85.105.12.0/24"));
  assert.ok(ipMatches("10.1.2.3", "0.0.0.0/0"));
  assert.ok(ipMatches("203.0.113.9", "203.0.113.9"));
  assert.ok(!ipMatches("203.0.113.9", "203.0.113.10"));
  assert.ok(!ipMatches("not-an-ip", "10.0.0.0/8"));
});

test("IP rule validation rejects malformed rules", () => {
  for (const rule of ["85.105.12.0/24", "1.2.3.4", "2001:db8::1"]) assert.ok(isValidIpRule(rule), rule);
  for (const rule of ["999.1.1.1", "1.2.3", "1.2.3.4/33", "abc", ""]) assert.ok(!isValidIpRule(rule), rule);
});

test("security and comms permissions follow roles", () => {
  assert.ok(can("owner", "security.write"));
  assert.ok(!can("finance", "security.read"));
  assert.ok(!can("viewer", "security.read"));
  assert.ok(can("support", "status.write"));
  assert.ok(!can("support", "comms.write"));
  assert.ok(can("finance", "tasks.write"));
});
