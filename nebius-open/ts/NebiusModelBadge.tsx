import { formatNebiusBadgeText, type NebiusTelemetryInput } from "./badge-helper";

export interface NebiusModelBadgeProps {
  telemetry: NebiusTelemetryInput | null | undefined;
  className?: string;
}

/**
 * Tiny drop-in React badge showing real Nebius Token Factory model + latency proof.
 * Accepts either camelCase NebiusTelemetry or snake_case JSON from toNebiusTelemetryJson().
 */
export function NebiusModelBadge({ telemetry, className }: NebiusModelBadgeProps) {
  if (!telemetry) {
    return null;
  }

  return (
    <span
      data-nebius-badge="true"
      className={className}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "6px",
        padding: "4px 10px",
        borderRadius: "999px",
        border: "1px solid #d0d5dd",
        backgroundColor: "#f8fafc",
        color: "#111318",
        fontSize: "12px",
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
      }}
    >
      {formatNebiusBadgeText(telemetry)}
    </span>
  );
}
