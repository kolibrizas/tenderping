import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import test from "node:test";
import { parseInbound, verifyStandardWebhook } from "../src/webhook.ts";

function secretAndSign(body: string, id: string, timestamp: string): { secret: string; signature: string } {
  const key = randomBytes(16);
  const secret = `whsec_${key.toString("base64")}`;
  const signature = `v1,${createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest("base64")}`;
  return { secret, signature };
}

test("accepts a valid Standard Webhooks signature", () => {
  const body = '{"event_type":"message.received"}';
  const timestamp = "1700000000";
  const { secret, signature } = secretAndSign(body, "msg_1", timestamp);
  const result = verifyStandardWebhook(secret, body, {
    "webhook-id": "msg_1",
    "webhook-timestamp": timestamp,
    "webhook-signature": `v1,bm90aGluZw== ${signature}`,
  }, 1700000000 * 1000);
  assert.equal(result.ok, true);
});

test("rejects a bad signature, a stale timestamp, and missing headers", () => {
  const body = "{}";
  const timestamp = "1700000000";
  const { secret, signature } = secretAndSign(body, "msg_2", timestamp);
  assert.equal(
    verifyStandardWebhook(secret, body, {
      "webhook-id": "msg_2",
      "webhook-timestamp": timestamp,
      "webhook-signature": signature.replace("v1,", "v1,AAAA"),
    }, 1700000000 * 1000).ok,
    false
  );
  assert.equal(
    verifyStandardWebhook(secret, body, {
      "webhook-id": "msg_2",
      "webhook-timestamp": String(1700000000 - 301),
      "webhook-signature": signature,
    }, 1700000000 * 1000).reason,
    "stale timestamp"
  );
  assert.equal(verifyStandardWebhook(secret, body, { "webhook-id": "msg_2" }).reason, "missing header");
});

test("parses the 2026 message.received payload", () => {
  const inbound = parseInbound(
    {
      event_type: "message.received",
      event_id: "evt-1",
      data: {
        direction: "inbound",
        chat: { id: "chat-9" },
        sender_handle: { handle: "+14155550111", is_me: false },
        parts: [{ type: "text", value: "START" }],
      },
    },
    "fallback"
  );
  assert.equal(inbound?.sender, "+14155550111");
  assert.equal(inbound?.chatId, "chat-9");
  assert.equal(inbound?.text, "START");
  assert.equal(inbound?.fromMe, false);
});
