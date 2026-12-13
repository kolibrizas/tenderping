import type { AppConfig } from "./config.ts";

export async function sendLinqText(
  config: Pick<AppConfig, "linqApiKey">,
  chatId: string | null,
  to: string,
  text: string,
  idempotencyKey: string
): Promise<void> {
  if (!config.linqApiKey) return;
  const message = {
    parts: [{ type: "text", value: text }],
    idempotency_key: idempotencyKey.slice(0, 255),
  };
  const url = chatId
    ? `https://api.linqapp.com/api/partner/v3/chats/${encodeURIComponent(chatId)}/messages`
    : "https://api.linqapp.com/api/partner/v3/messages";
  const body = chatId ? { message } : { to: [to], message };
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.linqApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Linq HTTP ${response.status}: ${detail.slice(0, 160)}`);
  }
}
