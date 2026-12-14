import assert from "node:assert/strict";
import test from "node:test";

const profile = await import("../lib/billing/profile.ts");
const fallback = { orgName: "Deneme Otel", ownerName: "Deneme Kullanıcı", ownerEmail: "sahip@ornek.test", orgCity: "Antalya", orgCountry: "Türkiye" };

test("billing profile falls back to business info and owner", () => {
  const result = profile.profileFromSettings({ business: { name: "Kahve Durağı", email: "info@kahve.test", address: "Cadde 1", city: "İzmir", country: "TR" } }, fallback);
  assert.equal(result.kind, "business");
  assert.equal(result.name, "Kahve Durağı");
  assert.equal(result.email, "info@kahve.test");
  assert.equal(result.city, "İzmir");
  assert.equal(result.country, "TR");
  const empty = profile.profileFromSettings({}, fallback);
  assert.equal(empty.city, "Antalya");
  assert.equal(empty.country, "TR");
  assert.equal(empty.email, "sahip@ornek.test");
});

test("Turkish business needs VKN/TCKN and tax office; problems follow form order", () => {
  const base = { kind: "business", name: "Deneme Ltd", taxOffice: "", taxNumber: "", email: "fatura@ornek.test", country: "TR", city: "Ankara", postalCode: "", address: "" };
  const problems = profile.profileProblems(base);
  assert.deepEqual(Object.keys(problems), ["taxNumber", "taxOffice", "address"]);
  assert.match(profile.profileProblems({ ...base, taxNumber: "12345", taxOffice: "Çankaya", address: "Atatürk Blv. 1" }).taxNumber, /10/);
  assert.deepEqual(profile.profileProblems({ ...base, taxNumber: "1234567890", taxOffice: "Çankaya", address: "Atatürk Blv. 1" }), {});
});

test("individual profile needs no tax number; US address needs a postal code", () => {
  const person = { kind: "individual", name: "Ayşe Yılmaz", taxOffice: "", taxNumber: "", email: "ayse@ornek.test", country: "TR", city: "Bursa", postalCode: "", address: "Cadde 2 No 3" };
  assert.deepEqual(profile.profileProblems(person), {});
  assert.ok(profile.profileProblems({ ...person, country: "US" }).postalCode);
});

test("writing a profile keeps unrelated settings and Şirket kimliği keys", () => {
  const settings = { tone: "warm", legal: { mersis: "0123", type: "as" }, business: { address: "Cadde 1", city: "İzmir" } };
  const next = profile.writeProfile(settings, { kind: "business", name: "Deneme AŞ", taxOffice: "Konak", taxNumber: "1234567890", email: "f@ornek.test", country: "TR", city: "İzmir", postalCode: "35000", address: "Cadde 1" });
  assert.equal(next.tone, "warm");
  assert.equal(next.legal.mersis, "0123");
  assert.equal(next.legal.type, "as");
  assert.equal(next.legal.title, "Deneme AŞ");
  assert.equal(next.legal.sameAddress, true);
  assert.deepEqual(next.legal.billing, { country: "TR", city: "İzmir", postalCode: "35000", address: "Cadde 1" });
});

test("country names from older records map to ISO codes", () => {
  assert.equal(profile.countryCode("Türkiye"), "TR");
  assert.equal(profile.countryCode("de"), "DE");
  assert.equal(profile.countryCode("Bilinmeyen Ülke"), "");
});
