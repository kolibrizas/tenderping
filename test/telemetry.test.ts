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
