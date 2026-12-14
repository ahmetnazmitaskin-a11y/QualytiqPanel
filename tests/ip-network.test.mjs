import assert from "node:assert/strict";
import test from "node:test";
import { networkKey } from "../lib/security/ip.ts";

test("IPv4 addresses are kept as they are", () => {
  assert.equal(networkKey("203.0.113.7"), "203.0.113.7");
  assert.equal(networkKey("::ffff:203.0.113.7"), "203.0.113.7");
});

test("addresses in one IPv6 /64 share a key", () => {
  const a = networkKey("2001:db8:1:2:aaaa:bbbb:cccc:dddd");
  assert.equal(a, "2001:db8:1:2::/64");
  assert.equal(networkKey("2001:0db8:0001:0002::1"), a);
  assert.equal(networkKey("[2001:db8:1:2::ffff]"), a);
  assert.notEqual(networkKey("2001:db8:1:3::1"), a);
});

test("compressed forms expand before grouping", () => {
  assert.equal(networkKey("2001:db8::1"), "2001:db8:0:0::/64");
  assert.equal(networkKey("::1"), "0:0:0:0::/64");
});

test("unrecognised values are returned unchanged", () => {
  assert.equal(networkKey("local"), "local");
  assert.equal(networkKey("1::2::3"), "1::2::3");
  assert.equal(networkKey("2001:db8:zz::1"), "2001:db8:zz::1");
});
