import assert from "node:assert/strict";
import test from "node:test";
import { hashLinqSender, reportLinqUser } from "../src/telemetry.ts";

test("linq sender hash matches the Merry Shipmas format and hides the phone", () => {
  const hashed = hashLinqSender("tenderping", "ingest-secret", "+14155550100");
  assert.match(hashed, /^u_[0-9a-f]{24}$/);
  assert.equal(hashed.includes("415555"), false);
  assert.equal(hashLinqSender("tenderping", "ingest-secret", "+14155550100"), hashed);
});

test("missing telemetry env does not call the network", async () => {
  let called = false;
  const fetchImpl: typeof fetch = async () => {
    called = true;
    return new Response("ok");
  };
  const sent = await reportLinqUser({}, "+14155550100", fetchImpl);
  assert.equal(sent, false);
  assert.equal(called, false);
});

test("matches the official Merry Shipmas Linq snippet exactly", async () => {
  const { createHmac } = await import("node:crypto");
  const key = "msk_unit_test_key";
  const sender = "+15555550100";
  const expected = "u_" + createHmac("sha256", key).update(`tenderping:linq:${sender}`).digest("hex").slice(0, 24);
  assert.equal(hashLinqSender("tenderping", key, sender), expected);
  let seen: { url: string; init: RequestInit } | null = null;
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    seen = { url: String(url), init: init || {} };
    return new Response("ok", { status: 200 });
  }) as typeof fetch;
  const ok = await reportLinqUser({ MS_PROJECT_ID: "tenderping", MS_INGEST_KEY: key }, " " + sender + " ", fetchImpl);
  assert.equal(ok, true);
  assert.ok(seen);
  const call = seen as { url: string; init: RequestInit };
  assert.equal(call.url, "https://app.merryshipmas.com/api/v1/public/users");
  assert.equal(call.init.method, "POST");
  assert.deepEqual(call.init.headers, { "Content-Type": "application/json", "X-MS-Ingest-Key": key });
  assert.deepEqual(JSON.parse(String(call.init.body)), { project_id: "tenderping", channel: "linq", hashed_person_id: expected });
  assert.equal(call.init.redirect, "error");
  assert.ok(call.init.signal instanceof AbortSignal);
});
