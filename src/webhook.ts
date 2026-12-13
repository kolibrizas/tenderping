import { createHmac, timingSafeEqual } from "node:crypto";

const MAX_SKEW_SECONDS = 300;

export type HeaderMap = Record<string, string | string[] | undefined>;

export interface VerifyResult {
  ok: boolean;
  reason?: string;
}

function header(headers: HeaderMap, name: string): string {
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target) {
      if (Array.isArray(value)) return value[0] || "";
      return value || "";
    }
  }
  return "";
}

function decodeBase64(value: string): Buffer | null {
  if (!value) return null;
  const buf = Buffer.from(value, "base64");
  if (!buf.length) return null;
  return buf;
}

function safeEqual(a: Buffer, b: Buffer): boolean {
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Standard Webhooks verification used by Linq.
 * Signed content is `{webhook-id}.{webhook-timestamp}.{rawBody}`.
 * Rejects timestamps more than 300 seconds from now.
 */
export function verifyStandardWebhook(
  secret: string,
  rawBody: string,
  headers: HeaderMap,
  nowMs: number = Date.now()
): VerifyResult {
  const msgId = header(headers, "webhook-id");
  const timestamp = header(headers, "webhook-timestamp");
  const signature = header(headers, "webhook-signature");
  if (!msgId || !timestamp || !signature) {
    return { ok: false, reason: "missing header" };
  }
  if (!/^\d{1,13}$/.test(timestamp)) {
    return { ok: false, reason: "bad timestamp" };
  }
  const ts = Number(timestamp);
  const nowSec = Math.floor(nowMs / 1000);
  if (Math.abs(nowSec - ts) > MAX_SKEW_SECONDS) {
    return { ok: false, reason: "stale timestamp" };
  }
  if (!secret) return { ok: false, reason: "missing secret" };

  const secretStr = secret.startsWith("whsec_") ? secret.slice(6) : secret;
  const key = decodeBase64(secretStr);
  if (!key) return { ok: false, reason: "bad secret" };

  const signed = `${msgId}.${timestamp}.${rawBody}`;
  const expected = createHmac("sha256", key).update(signed).digest();

  const ok = signature.split(" ").some((part) => {
    if (!part.startsWith("v1,")) return false;
    const given = decodeBase64(part.slice(3));
    if (!given) return false;
    return safeEqual(expected, given);
  });
  return ok ? { ok: true } : { ok: false, reason: "bad signature" };
}

export interface InboundText {
  eventId: string;
  eventType: string;
  sender: string;
  chatId: string | null;
  text: string;
  fromMe: boolean;
}

function textFromParts(parts: unknown): string {
  if (!Array.isArray(parts)) return "";
  const lines: string[] = [];
  for (const part of parts) {
    if (!part || typeof part !== "object") continue;
    const row = part as { type?: unknown; value?: unknown };
    if (row.type === "text" && typeof row.value === "string") lines.push(row.value);
  }
  return lines.join("\n").trim();
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object") return null;
  return value as Record<string, unknown>;
}

export function parseInbound(event: unknown, fallbackId: string): InboundText | null {
  const root = asRecord(event);
  if (!root) return null;
  const eventType = typeof root.event_type === "string" ? root.event_type : "";
  const eventId = typeof root.event_id === "string" && root.event_id ? root.event_id : fallbackId;
  if (eventType !== "message.received") {
    return { eventId, eventType, sender: "", chatId: null, text: "", fromMe: true };
  }
  const data = asRecord(root.data);
  if (!data) return null;

  if (data.sender_handle || data.direction || data.chat) {
    const handle = asRecord(data.sender_handle);
    const chat = asRecord(data.chat);
    const sender = typeof handle?.handle === "string" ? handle.handle : "";
    const chatId = typeof chat?.id === "string" ? chat.id : null;
    const fromMe = data.direction === "outbound" || handle?.is_me === true;
    return {
      eventId,
      eventType,
      sender,
      chatId,
      text: textFromParts(data.parts),
      fromMe,
    };
  }

  const fromHandle = asRecord(data.from_handle);
  const message = asRecord(data.message);
  const sender =
    typeof data.from === "string"
      ? data.from
      : typeof fromHandle?.handle === "string"
        ? fromHandle.handle
        : "";
  const chatId = typeof data.chat_id === "string" ? data.chat_id : null;
  return {
    eventId,
    eventType,
    sender,
    chatId,
    text: textFromParts(message?.parts),
    fromMe: data.is_from_me === true || fromHandle?.is_me === true,
  };
}
