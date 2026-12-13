import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import http from "node:http";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { createApp } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";
import { openDatabase } from "../src/store.ts";
import { createTenderSource } from "../src/tenders.ts";

function appFor(extra: Partial<ReturnType<typeof loadConfig>> = {}) {
  const config = loadConfig();
  config.asOf = "2026-12-13";
  config.linqPhone = "+15551230000";
  config.scheduler = false;
  config.brainRatePerMinute = 20;
  Object.assign(config, extra);
  const db = openDatabase(":memory:");
  const source = createTenderSource(config);
  return { app: createApp({ config, db, source, syncWebhooks: true }), config, db };
}

test("health, landing, brain, and redacted turns", async () => {
  const { app } = appFor();
  const health = await app.request("/api/health");
  assert.equal(health.status, 200);
  const healthBody = await health.json();
  assert.equal(healthBody.ok, true);
  assert.equal(healthBody.service, "tenderping");
  assert.ok(healthBody.tenders.open > 100);

  const home = await app.request("/");
  assert.equal(home.status, 200);
  const html = await home.text();
  assert.match(html, /href="sms:\+15551230000\?&amp;body=START"/);
  assert.match(html, /offline fallback/);
  assert.doesNotMatch(html, /Nebius Token Factory/);
  assert.match(html, /Privacy/);
  assert.doesNotMatch(html, /sign in|log in|password/i);
  assert.match(html, /data-project="tenderping"|TenderPing/);

  const brain = await app.request("/api/brain", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: "email me at pat@example.com or +14155550100", sessionId: "judge" }),
  });
  assert.equal(brain.status, 200);
  const brainBody = await brain.json();
  assert.equal(brainBody.nebius.mode, "offline");
  assert.equal(brainBody.nebius.label, "offline fallback");
  assert.equal(brainBody.nebius.model, null);
  assert.equal(brainBody.nebius.latencyMs, null);

  const turns = await app.request("/api/turns");
  assert.equal(turns.status, 200);
  const turnsBody = await turns.json();
  const serialized = JSON.stringify(turnsBody);
  assert.match(serialized, /\[email\]/);
  assert.match(serialized, /\[phone\]/);
  assert.doesNotMatch(serialized, /pat@example.com/);
  assert.doesNotMatch(serialized, /\+14155550100/);
});

test("webhook signature is enforced", async () => {
  const key = randomBytes(16);
  const secret = `whsec_${key.toString("base64")}`;
  const { app } = appFor({ linqWebhookSecret: secret });
  const body = JSON.stringify({
    event_type: "message.received",
    event_id: "evt-live",
    data: {
      direction: "inbound",
      chat: { id: "chat-1" },
      sender_handle: { handle: "+14155550199", is_me: false },
      parts: [{ type: "text", value: "START" }],
    },
  });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const bad = await app.request("/webhooks/linq", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "webhook-id": "evt-live",
      "webhook-timestamp": timestamp,
      "webhook-signature": "v1,bm90LXZhbGlk",
    },
    body,
  });
  assert.equal(bad.status, 401);

  const signature = createHmac("sha256", key).update(`evt-live.${timestamp}.${body}`).digest("base64");
  const good = await app.request("/webhooks/linq", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "webhook-id": "evt-live",
      "webhook-timestamp": timestamp,
      "webhook-signature": `v1,${signature}`,
    },
    body,
  });
  assert.equal(good.status, 200);
  const turns = await (await app.request("/api/turns")).json();
  const serialized = JSON.stringify(turns);
  assert.match(serialized, /START/);
  assert.doesNotMatch(serialized, /\+14155550199/);
});

test("live badge uses the mock API response and the model id from env", async () => {
  const model = "test/open-model";
  let capturedModel = "";
  const mock = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}") as { model?: string };
    capturedModel = String(parsed.model || "");
    res.statusCode = 200;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({
      model: parsed.model,
      usage: { completion_tokens: 24 },
      choices: [{ message: { content: '{"keywords":[],"cpv":[],"naics":[],"coverage":[],"reply":"Hi. What do you do, and where?"}' } }],
    }));
  });
  const port = await new Promise<number>((resolve) => {
    mock.listen(0, "127.0.0.1", () => {
      const address = mock.address();
      resolve(typeof address === "object" && address ? address.port : 0);
    });
  });
  const previous = {
    key: process.env.NEBIUS_API_KEY,
    model: process.env.NEBIUS_MODEL_ID,
    base: process.env.NEBIUS_BASE_URL,
  };
  process.env.NEBIUS_API_KEY = "test-nebius-token";
  process.env.NEBIUS_MODEL_ID = model;
  process.env.NEBIUS_BASE_URL = `http://127.0.0.1:${port}/v1`;
  try {
    const { app } = appFor();
    const response = await app.request("/api/brain", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "commercial cleaning, Texas", sessionId: "live-badge" }),
    });
    const body = await response.json();
    assert.equal(capturedModel, model);
    assert.equal(body.nebius.mode, "live");
    assert.equal(body.nebius.model, model);
    assert.ok(body.nebius.latencyMs >= 1);
    assert.equal(body.nebius.tokensPerSec, Number(((24 / body.nebius.latencyMs) * 1000).toFixed(1)));
    const html = await (await app.request("/")).text();
    assert.equal(html.includes(`data-nebius-state="live"`), true);
    assert.equal(html.includes(`>${model}<`), true);
    assert.match(html, /id="nebius-latency"/);
    assert.match(html, new RegExp(`id="nebius-label">${body.nebius.label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
  } finally {
    if (previous.key === undefined) delete process.env.NEBIUS_API_KEY;
    else process.env.NEBIUS_API_KEY = previous.key;
    if (previous.model === undefined) delete process.env.NEBIUS_MODEL_ID;
    else process.env.NEBIUS_MODEL_ID = previous.model;
    if (previous.base === undefined) delete process.env.NEBIUS_BASE_URL;
    else process.env.NEBIUS_BASE_URL = previous.base;
    await new Promise<void>((resolve) => mock.close(() => resolve()));
  }
});

test("env example carries the base URL and the Qwen default, and src does not hardcode it", () => {
  const example = readFileSync(".env.example", "utf8");
  assert.match(example, /^NEBIUS_BASE_URL=https:\/\/api\.tokenfactory\.nebius\.com\/v1$/m);
  assert.match(example, /^NEBIUS_MODEL_ID=Qwen\/Qwen3-30B-A3B-Instruct-2507$/m);
  const sources = readdirSync("src").filter((name) => name.endsWith(".ts"));
  for (const name of sources) {
    const text = readFileSync(`src/${name}`, "utf8");
    assert.equal(text.includes("Qwen/Qwen3-30B-A3B-Instruct-2507"), false, name);
    assert.equal(text.includes("Nemotron"), false, name);
  }
});
