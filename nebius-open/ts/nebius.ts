// Server-only: call from a Next.js Route Handler, Server Action, or backend service.
// Never import this file inside a "use client" component or expose NEBIUS_API_KEY in browser code.
export const NEBIUS_DEFAULT_BASE_URL = "https://api.tokenfactory.nebius.com/v1";
const DEFAULT_TIMEOUT_MS = 12000;
const PLACEHOLDER_VALUES = new Set([
  "your-nebius-api-key",
  "your-active-nebius-model-id",
]);

export interface NebiusConfig {
  apiKey: string;
  baseURL: string;
  model: string;
}

export interface NebiusTelemetry {
  provider: "nebius-token-factory";
  model: string;
  latencyMs: number;
  completionTokens: number | null;
  tokensPerSec: number | null;
}

export interface NebiusCompletionResult {
  text: string;
  telemetry: NebiusTelemetry;
}

export interface NebiusCompletionOptions {
  systemPrompt?: string;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  env?: Record<string, string | undefined>;
}

/**
 * Resolves Nebius Token Factory settings from environment variables.
 * Throws a clear error if NEBIUS_API_KEY or NEBIUS_MODEL_ID is missing.
 */
export function getNebiusConfig(
  env: Record<string, string | undefined> = process.env
): NebiusConfig {
  const rawKey = (env.NEBIUS_API_KEY || "").trim();
  const apiKey = PLACEHOLDER_VALUES.has(rawKey) ? "" : rawKey;
  const baseURL = (env.NEBIUS_BASE_URL || NEBIUS_DEFAULT_BASE_URL)
    .trim()
    .replace(/\/+$/, "");
  const rawModel = (env.NEBIUS_MODEL_ID || env.NEBIUS_MODEL || "").trim();
  const model = PLACEHOLDER_VALUES.has(rawModel) ? "" : rawModel;

  if (!apiKey) {
    throw new Error("Missing NEBIUS_API_KEY in environment.");
  }
  if (!model) {
    throw new Error(
      "Missing NEBIUS_MODEL_ID in environment. Pick an active model from the Nebius Token Factory catalog."
    );
  }

  return { apiKey, baseURL, model };
}

/**
 * Returns options ready to pass straight into `new OpenAI(getOpenAIClientOptions())`.
 */
export function getOpenAIClientOptions(
  env: Record<string, string | undefined> = process.env
): { apiKey: string; baseURL: string } {
  const cfg = getNebiusConfig(env);
  return {
    apiKey: cfg.apiKey,
    baseURL: cfg.baseURL,
  };
}

/**
 * Calls Nebius Token Factory /chat/completions with a hard timeout and returns
 * both the generated text and live runtime telemetry for your UI badge.
 */
export async function completeWithNebius(
  prompt: string,
  options: NebiusCompletionOptions = {}
): Promise<NebiusCompletionResult> {
  const cfg = getNebiusConfig(options.env);
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = performance.now();

  const messages: Array<{ role: "system" | "user"; content: string }> = [];
  if (options.systemPrompt) {
    messages.push({ role: "system", content: options.systemPrompt });
  }
  messages.push({ role: "user", content: prompt });

  try {
    const response = await fetch(`${cfg.baseURL}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        temperature: options.temperature ?? 0.3,
        max_tokens: options.maxTokens ?? 400,
        messages,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      throw new Error(`Nebius HTTP ${response.status}: ${body.slice(0, 200)}`);
    }

    const data = (await response.json()) as {
      model?: string;
      usage?: { completion_tokens?: number };
      choices?: Array<{ message?: { content?: string } }>;
    };

    const latencyMs = Math.max(1, Math.round(performance.now() - started));
    const text = data.choices?.[0]?.message?.content?.trim() || "";
    const completionTokens =
      typeof data.usage?.completion_tokens === "number"
        ? data.usage.completion_tokens
        : null;
    const tokensPerSec =
      completionTokens && completionTokens > 0
        ? Number(((completionTokens / latencyMs) * 1000).toFixed(1))
        : null;

    return {
      text,
      telemetry: {
        provider: "nebius-token-factory",
        model: data.model || cfg.model,
        latencyMs,
        completionTokens,
        tokensPerSec,
      },
    };
  } finally {
    clearTimeout(timer);
  }
}
