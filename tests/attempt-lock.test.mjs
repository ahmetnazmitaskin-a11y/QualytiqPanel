import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { ATTEMPT_WINDOW_MS, markAttemptPassed, reserveAttempt } from "../lib/security/attempt-lock.ts";

function memoryDb() {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE admin_login_attempts (id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL, success INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL)");
  return {
    raw: db,
    prepare: (sql) => ({ bind: (...values) => ({ run: async () => { const r = db.prepare(sql).run(...values); return { meta: { changes: r.changes, last_row_id: Number(r.lastInsertRowid) } }; } }) }),
  };
}

test("a key locks after the limit of unverified attempts", async () => {
  const d1 = memoryDb();
  for (let i = 0; i < 3; i += 1) assert.ok(await reserveAttempt(d1, "customer:a@example.test", 3));
  assert.equal(await reserveAttempt(d1, "customer:a@example.test", 3), null);
  assert.ok(await reserveAttempt(d1, "customer:b@example.test", 3), "other keys stay open");
});

test("verified attempts stop counting toward the lock", async () => {
  const d1 = memoryDb();
  for (let i = 0; i < 5; i += 1) {
    const id = await reserveAttempt(d1, "2fa:1", 2);
    assert.ok(id);
    await markAttemptPassed(d1, id);
  }
  assert.ok(await reserveAttempt(d1, "2fa:1", 2));
});

test("parallel attempts cannot exceed the limit", async () => {
  const d1 = memoryDb();
  const results = await Promise.all(Array.from({ length: 20 }, () => reserveAttempt(d1, "reset:x", 5)));
  assert.equal(results.filter(Boolean).length, 5);
});

test("failures older than the window no longer lock", async () => {
  const d1 = memoryDb();
  const past = Date.now() - ATTEMPT_WINDOW_MS - 1000;
  for (let i = 0; i < 3; i += 1) await reserveAttempt(d1, "k", 3, past);
  assert.ok(await reserveAttempt(d1, "k", 3));
});
