import { formatNebiusBadgeText } from "../nebius-open/ts/badge-helper.ts";
import { completeWithNebius, getNebiusConfig, type NebiusTelemetry } from "../nebius-open/ts/nebius.ts";
import { sanitizeCodes, sanitizeCoverage, sanitizeKeywords } from "./match.ts";
import type { BadgeSnapshot, Coverage } from "./types.ts";

export const OFFLINE_LABEL = "offline fallback";

/** Linq wants a reply inside 15s. Give Nebius 6s, then fall back to the deterministic parser. */
export const HOT_PATH_TIMEOUT_MS = 6000;

export interface ModelIntent {
  keywords: string[];
  cpv: string[];
  naics: string[];
  coverage: Coverage[];
  trade: string | null;
  reply: string | null;
}

export interface MindResult {
  badge: BadgeSnapshot;
  intent: ModelIntent | null;
}

export function offlineBadge(): BadgeSnapshot {
  return { mode: "offline", label: OFFLINE_LABEL, model: null, latencyMs: null, tokensPerSec: null };
}

export function liveBadge(telemetry: NebiusTelemetry): BadgeSnapshot {
  return {
    mode: "live",
    label: formatNebiusBadgeText(telemetry),
    model: telemetry.model,
    latencyMs: telemetry.latencyMs,
    tokensPerSec: telemetry.tokensPerSec,
  };
}

export function nebiusReady(env: Record<string, string | undefined>): boolean {
  try {
    getNebiusConfig(env);
    return true;
  } catch {
    return false;
  }
}

function parseIntent(text: string): ModelIntent | null {
  const trimmed = text
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(trimmed.slice(start, end + 1)) as {
      keywords?: unknown;
      cpv?: unknown;
      naics?: unknown;
      coverage?: unknown;
      trade?: unknown;
      reply?: unknown;
    };
    const reply = typeof parsed.reply === "string" ? parsed.reply.trim().slice(0, 400) : null;
    const trade =
      typeof parsed.trade === "string" && /^[A-Za-z0-9][A-Za-z0-9 &/-]{1,39}$/.test(parsed.trade.trim()) ? parsed.trade.trim() : null;
    return {
      trade,
      keywords: sanitizeKeywords(parsed.keywords),
      cpv: sanitizeCodes(parsed.cpv, /^\d{8}$/),
      naics: sanitizeCodes(parsed.naics, /^\d{6}$/),
      coverage: sanitizeCoverage(parsed.coverage),
      reply: reply || null,
    };
  } catch {
    return null;
  }
}

const SYSTEM =
  "JSON only. keys: trade, keywords, cpv, naics, coverage[{country,region}], reply. trade is the work in 1-4 words, keep acronyms uppercase (IT, HVAC). Put a place in coverage, never in trade or keywords. 'It projects Lithuania' -> trade 'IT projects', coverage [{country:'LT'}]. country is US, GB, AU, EU, or the ISO code. reply under 140 chars, no URLs, no prices.";

/**
 * One Nebius call on the hot path: intent extraction and the reply sentence together.
 * Model id and base URL come from the environment via the starter client.
 */
export async function consultNebius(
  env: Record<string, string | undefined>,
  userText: string,
  draft: string
): Promise<MindResult> {
  if (!nebiusReady(env)) return { badge: offlineBadge(), intent: null };
  const prompt = `TEXT:${userText.slice(0, 180)}\nDRAFT:${draft.slice(0, 100)}`;
  try {
    const result = await completeWithNebius(prompt, {
      systemPrompt: SYSTEM,
      temperature: 0.1,
      maxTokens: 120,
      timeoutMs: HOT_PATH_TIMEOUT_MS,
      env,
    });
    return { badge: liveBadge(result.telemetry), intent: parseIntent(result.text) };
  } catch {
    return { badge: offlineBadge(), intent: null };
  }
}
