import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import test from "node:test";

process.env.APP_SECRET = "test-secret-0123456789abcdef0123456789abcdef";
const runtime = await import("../lib/admin/server/runtime.ts");

const encoder = new TextEncoder();
const hex = (buffer) => Buffer.from(buffer).toString("hex");
const b64url = (bytes) => Buffer.from(bytes).toString("base64url");

test("passwords use versioned PBKDF2-SHA512 and verify", async () => {
  const { hash, salt } = await runtime.hashPassword("Doğru-Şifre-2026");
  assert.match(hash, /^pbkdf2-sha512\$100000\$[a-f0-9]{128}$/);
  assert.equal(salt.length, 32);
  assert.equal(await runtime.verifyPassword("Doğru-Şifre-2026", salt, hash), true);
  assert.equal(await runtime.verifyPassword("yanlis", salt, hash), false);
  assert.equal(runtime.needsRehash(hash), false);
});

test("legacy PBKDF2-SHA256 hashes still verify and are flagged for rehash", async () => {
  const salt = "legacysalt";
  const key = await webcrypto.subtle.importKey("raw", encoder.encode("eski-sifre"), "PBKDF2", false, ["deriveBits"]);
  const legacy = hex(await webcrypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: encoder.encode(salt), iterations: 100_000 }, key, 256));
  assert.equal(await runtime.verifyPassword("eski-sifre", salt, legacy), true);
  assert.equal(await runtime.verifyPassword("baska", salt, legacy), false);
  assert.equal(runtime.needsRehash(legacy), true);
});

test("tampered iteration counts are rejected", async () => {
  const { hash, salt } = await runtime.hashPassword("x-Password-1");
  assert.equal(await runtime.verifyPassword("x-Password-1", salt, hash.replace("$100000$", "$1$")), false);
});

test("secrets are sealed as v2 AES-GCM and round-trip", async () => {
  const sealed = await runtime.encryptSecret({ token: "abc", n: 1 });
  assert.match(sealed, /^v2\.[\w-]+\.[\w-]+$/);
  assert.deepEqual(await runtime.decryptSecret(sealed), { token: "abc", n: 1 });
  const [v, iv, data] = sealed.split(".");
  const flipped = data.slice(0, -2) + (data.at(-2) === "A" ? "B" : "A") + data.at(-1);
  assert.equal(await runtime.decryptSecret(`${v}.${iv}.${flipped}`), null);
  assert.notEqual(await runtime.encryptSecret("same"), await runtime.encryptSecret("same"));
});

test("legacy v1 sealed values remain readable", async () => {
  const material = await webcrypto.subtle.digest("SHA-256", encoder.encode(`encrypt:${process.env.APP_SECRET}`));
  const key = await webcrypto.subtle.importKey("raw", material, "AES-GCM", false, ["encrypt"]);
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const data = await webcrypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(JSON.stringify("eski-belirteç")));
  assert.equal(await runtime.decryptSecret(`v1.${b64url(iv)}.${b64url(new Uint8Array(data))}`), "eski-belirteç");
});

test("signed payloads verify, expire and reject tampering", async () => {
  const token = await runtime.signPayload({ orgId: "org_1" }, 60_000);
  assert.equal((await runtime.verifyPayload(token)).orgId, "org_1");
  const [body, signature] = token.split(".");
  const forged = b64url(encoder.encode(JSON.stringify({ orgId: "org_2", exp: Date.now() + 60_000 })));
  assert.equal(await runtime.verifyPayload(`${forged}.${signature}`), null);
  assert.equal(await runtime.verifyPayload(`${body}.x${signature.slice(1)}`), null);
  assert.equal(await runtime.verifyPayload(await runtime.signPayload({ a: 1 }, -1)), null);
});
