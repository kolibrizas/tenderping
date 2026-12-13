// @ts-nocheck — upstream drop-in; Node strip-types runs it as written.
import type { NebiusTelemetry } from "./nebius";

export interface NebiusTelemetryJson {
  provider: "nebius-token-factory";
  model: string;
  latency_ms: number;
  tokens_per_sec: number | null;
  badge_text?: string;
}

export type NebiusTelemetryInput = NebiusTelemetry | NebiusTelemetryJson;

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function normalizeTelemetry(telemetry: NebiusTelemetryInput): {
  provider: "nebius-token-factory";
  model: string;
  latencyMs: number;
  tokensPerSec: number | null;
} {
  const latencyMs =
    "latencyMs" in telemetry && typeof telemetry.latencyMs === "number"
      ? telemetry.latencyMs
      : "latency_ms" in telemetry && typeof telemetry.latency_ms === "number"
        ? telemetry.latency_ms
        : 0;
  const tokensPerSec =
    "tokensPerSec" in telemetry && typeof telemetry.tokensPerSec === "number"
      ? telemetry.tokensPerSec
      : "tokens_per_sec" in telemetry && typeof telemetry.tokens_per_sec === "number"
        ? telemetry.tokens_per_sec
        : null;

  return {
    provider: telemetry.provider || "nebius-token-factory",
    model: telemetry.model || "unconfigured",
    latencyMs,
    tokensPerSec,
  };
}

export function formatNebiusBadgeText(telemetry: NebiusTelemetryInput): string {
  const norm = normalizeTelemetry(telemetry);
  const parts = [norm.model, `${norm.latencyMs} ms`];
  if (typeof norm.tokensPerSec === "number") {
    parts.push(`${norm.tokensPerSec} tok/s`);
  }
  return `Nebius Token Factory | ${parts.join(" | ")}`;
}

export function toNebiusTelemetryJson(telemetry: NebiusTelemetryInput): Required<NebiusTelemetryJson> {
  const norm = normalizeTelemetry(telemetry);
  return {
    provider: norm.provider,
    model: norm.model,
    latency_ms: norm.latencyMs,
    tokens_per_sec: norm.tokensPerSec,
    badge_text: formatNebiusBadgeText(norm),
  };
}

export function renderNebiusBadgeHtml(telemetry: NebiusTelemetryInput): string {
  const label = escapeHtml(formatNebiusBadgeText(telemetry));
  return `<span data-nebius-badge="true" style="display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;border:1px solid #d0d5dd;background:#f8fafc;color:#111318;font:12px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;">${label}</span>`;
}
