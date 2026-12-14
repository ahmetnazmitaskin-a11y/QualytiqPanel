import assert from "node:assert/strict";
import test from "node:test";
import { recoveryCodes, verifyTotp } from "../lib/customer/totp.ts";
import { normalizeRecovery, parseHashes } from "../lib/admin/server/two-factor-codes.ts";

// RFC 6238 Ek B, SHA-1 sırrı "12345678901234567890" (base32); 8 haneli vektörlerin son 6 hanesi.
const RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

test("TOTP matches RFC 6238 vectors and tolerates one step of drift", async () => {
  assert.equal(await verifyTotp(RFC_SECRET, "287082", 59_000), true);
  assert.equal(await verifyTotp(RFC_SECRET, "081804", 1_111_111_109_000), true);
  assert.equal(await verifyTotp(RFC_SECRET, "287 082", 59_000), true, "boşluk tolere edilir");
  assert.equal(await verifyTotp(RFC_SECRET, "287082", 59_000 + 30_000), true, "bir adım geç");
  assert.equal(await verifyTotp(RFC_SECRET, "287082", 59_000 + 90_000), false, "üç adım geç reddedilir");
  for (const junk of ["", "12345", "1234567", "abcdef", "28708a"]) assert.equal(await verifyTotp(RFC_SECRET, junk, 59_000), false, junk);
});

test("recovery codes normalize to the generated xxxx-xxxx form", () => {
  const codes = recoveryCodes();
  assert.equal(codes.length, 10);
  assert.equal(new Set(codes).size, 10);
  for (const code of codes) {
    assert.match(code, /^[a-z2-7]{4}-[a-z2-7]{4}$/);
    assert.equal(normalizeRecovery(code), code);
    assert.equal(normalizeRecovery(` ${code.toUpperCase().replace("-", " ")} `), code);
    assert.equal(normalizeRecovery(code.replace("-", "")), code);
  }
  assert.notEqual(normalizeRecovery("abcd-efg").length, 9, "eksik kod 9 karakter olmaz");
  assert.notEqual(normalizeRecovery("123456").length, 9, "TOTP kodu kurtarma kodu sayılmaz");
});

test("stored hash list is read defensively", () => {
  assert.deepEqual(parseHashes(null), []);
  assert.deepEqual(parseHashes(""), []);
  assert.deepEqual(parseHashes("{bozuk"), []);
  assert.deepEqual(parseHashes('{"a":1}'), []);
  assert.deepEqual(parseHashes('["a", 2, null, "b"]'), ["a", "b"]);
});
