import assert from "node:assert/strict";
import test from "node:test";
import { readTextLimited } from "../lib/security/body.ts";

const streamed = (text) => new Request("https://example.test/api", {
  method: "POST", duplex: "half",
  body: new ReadableStream({ start(controller) { for (const part of text.match(/.{1,100}/gs) ?? []) controller.enqueue(new TextEncoder().encode(part)); controller.close(); } }),
});

test("a body without content-length is cut off at the limit", async () => {
  const request = streamed("x".repeat(5000));
  assert.equal(request.headers.get("content-length"), null);
  assert.equal(await readTextLimited(request, 1000), null);
});

test("bodies within the limit are read whole, multi-byte text included", async () => {
  assert.equal(await readTextLimited(streamed("çğüşöı".repeat(20)), 1000), "çğüşöı".repeat(20));
});

