import assert from "node:assert/strict";
import http from "node:http";
import {
  completeWithNebius,
  getNebiusConfig,
  getOpenAIClientOptions,
  NEBIUS_DEFAULT_BASE_URL,
} from "./nebius.ts";
import {
  formatNebiusBadgeText,
  renderNebiusBadgeHtml,
  toNebiusTelemetryJson,
} from "./badge-helper.ts";

function listen(server: http.Server): Promise<string> {
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (!addr || typeof addr === "string") {
        throw new Error("Unexpected server address");
      }
      resolve(`http://127.0.0.1:${addr.port}`);
    });
  });
}

function close(server: http.Server): Promise<void> {
  return new Promise((resolve) => server.close(() => resolve()));
}

async function run(): Promise<void> {
  assert.equal(NEBIUS_DEFAULT_BASE_URL, "https://api.tokenfactory.nebius.com/v1");

  // 1. Missing NEBIUS_MODEL_ID raises explicit error (never falls back to retired models)
  assert.throws(
    () => getNebiusConfig({ NEBIUS_API_KEY: "test-key" }),
    /Missing NEBIUS_MODEL_ID/
  );

  // 2. OpenAI SDK client options use Token Factory base URL by default
  const sdkOpts = getOpenAIClientOptions({
    NEBIUS_API_KEY: "test-key",
    NEBIUS_MODEL_ID: "meta-llama/Meta-Llama-3.1-8B-Instruct",
  });
  assert.equal(sdkOpts.baseURL, "https://api.tokenfactory.nebius.com/v1");
  assert.equal(sdkOpts.apiKey, "test-key");

  // 3. End-to-end call against local OpenAI-compatible mock server
  let capturedAuth = "";
  let capturedModel = "";
  const mock = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
    const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}") as {
      model?: string;
    };

    if (req.url === "/v1/chat/completions" && req.method === "POST") {
      capturedAuth = String(req.headers.authorization || "");
      capturedModel = String(parsed.model || "");
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          model: parsed.model,
          usage: { completion_tokens: 24 },
          choices: [{ message: { content: "Open weights reply verified." } }],
        })
      );
      return;
    }

    res.statusCode = 404;
    res.end();
  });

  const base = await listen(mock);
  try {
    const result = await completeWithNebius("Say hi", {
      systemPrompt: "Be brief.",
      env: {
        NEBIUS_API_KEY: "test-nebius-token",
        NEBIUS_BASE_URL: `${base}/v1`,
        NEBIUS_MODEL_ID: "meta-llama/Meta-Llama-3.1-8B-Instruct",
      },
    });

    assert.equal(capturedAuth, "Bearer test-nebius-token");
    assert.equal(capturedModel, "meta-llama/Meta-Llama-3.1-8B-Instruct");
    assert.equal(result.text, "Open weights reply verified.");
    assert.equal(result.telemetry.provider, "nebius-token-factory");
    assert.equal(result.telemetry.model, "meta-llama/Meta-Llama-3.1-8B-Instruct");
    assert.ok(result.telemetry.latencyMs >= 1);
    assert.ok((result.telemetry.tokensPerSec ?? 0) > 0);

    const badgeText = formatNebiusBadgeText(result.telemetry);
    assert.match(badgeText, /Nebius Token Factory \| meta-llama\/Meta-Llama-3\.1-8B-Instruct \| \d+ ms/);

    const badgeJson = toNebiusTelemetryJson(result.telemetry);
    assert.equal(badgeJson.model, "meta-llama/Meta-Llama-3.1-8B-Instruct");
    assert.ok(badgeJson.latency_ms >= 1);

    // Passing snake_case JSON from a Next.js Route Handler into formatNebiusBadgeText must never emit "undefined".
    const badgeFromJson = formatNebiusBadgeText(badgeJson);
    assert.doesNotMatch(badgeFromJson, /undefined/);
    assert.match(badgeFromJson, /Nebius Token Factory \| meta-llama\/Meta-Llama-3\.1-8B-Instruct \| \d+ ms/);

    const badgeHtml = renderNebiusBadgeHtml(badgeJson);
    assert.match(badgeHtml, /data-nebius-badge="true"/);
    assert.doesNotMatch(badgeHtml, /undefined/);

    console.log("nebius-open/ts smoke test PASSED");
  } finally {
    await close(mock);
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
