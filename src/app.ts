import { createHash, timingSafeEqual } from "node:crypto";
import { getConnInfo } from "@hono/node-server/conninfo";
import { Hono } from "hono";
import type { Context } from "hono";
import type { AppConfig } from "./config.ts";
import { handleIncoming, type BrainDeps } from "./brain.ts";
import { renderLanding } from "./landing.ts";
import { sendLinqText } from "./linq.ts";
import { parseProfile, rankTenders } from "./match.ts";
import { redact } from "./redact.ts";
import { runSchedulerTick } from "./scheduler.ts";
import { readBadge, recentTurns, rememberEvent, type AppDb } from "./store.ts";
import { reportLinqUser } from "./telemetry.ts";
import type { TenderSource } from "./types.ts";
import { parseInbound, verifyStandardWebhook } from "./webhook.ts";

export interface AppOptions extends BrainDeps {
  syncWebhooks?: boolean;
}

const buckets = new Map<string, { count: number; reset: number }>();

function allow(ip: string, limit: number): boolean {
  const now = Date.now();
  const row = buckets.get(ip);
  if (!row || row.reset < now) {
    buckets.set(ip, { count: 1, reset: now + 60_000 });
    return true;
  }
  row.count += 1;
  return row.count <= limit;
}

function clientIp(c: Context, trustProxy: boolean): string {
  if (trustProxy) {
    const forwarded = c.req.header("x-forwarded-for");
    if (forwarded) return forwarded.split(",")[0]?.trim() || "local";
  }
  try {
    return getConnInfo(c).remote.address || "local";
  } catch {
    return "local";
  }
}

function sameSecret(given: string, expected: string): boolean {
  const left = Buffer.from(given);
  const right = Buffer.from(expected);
  if (left.length !== right.length || right.length === 0) return false;
  return timingSafeEqual(left, right);
}

function today(config: AppConfig): string {
  return config.asOf || new Date().toISOString().slice(0, 10);
}

async function replyOnLinq(config: AppConfig, chatId: string | null, to: string, replies: string[], eventId: string): Promise<void> {
  for (let i = 0; i < replies.length; i++) {
    await sendLinqText(config, chatId, to, replies[i] || "", `${eventId}:${i}`);
  }
}

export function createApp(options: AppOptions): Hono {
  const app = new Hono();
  const deps: BrainDeps = options;

  app.get("/", (c) => {
    let sample = [] as ReturnType<TenderSource["listOpen"]>;
    try {
      const asOf = today(options.config);
      sample = rankTenders(options.source.listOpen(asOf), parseProfile("commercial cleaning, Texas"), { asOf, limit: 2 });
    } catch {
      sample = [];
    }
    return c.html(
      renderLanding({
        phone: options.config.linqPhone,
        projectId: options.config.msProjectId,
        badge: readBadge(options.db),
        sample,
      })
    );
  });

  app.get("/api/health", (c) => {
    let open = 0;
    let tenderError: string | null = null;
    try {
      open = options.source.listOpen(today(options.config)).length;
    } catch {
      tenderError = "unavailable";
    }
    const llm = options.config.nebiusApiKey && options.config.nebiusModelId ? "nebius" : "fallback";
    return c.json({
      ok: true,
      service: "tenderping",
      tenders: { source: options.source.name, open, error: tenderError },
      llm,
      webhook: options.config.linqWebhookSecret ? "configured" : "unconfigured",
      telemetry: options.config.msProjectId && options.config.msIngestKey ? "enabled" : "disabled",
      time: new Date().toISOString(),
    });
  });

  app.get("/api/badge", (c) => c.json(readBadge(options.db)));

  app.get("/api/turns", (c) => {
    const turns = recentTurns(options.db, 5).map((turn) => ({
      id: turn.id,
      direction: turn.direction,
      text: redact(turn.text),
      at: turn.at,
    }));
    return c.json({ turns });
  });

  app.post("/api/brain", async (c) => {
    const ip = clientIp(c, options.config.trustProxy);
    if (!allow(ip, options.config.brainRatePerMinute)) {
      return c.json({ error: "slow down" }, 429);
    }
    let body: { message?: unknown; sessionId?: unknown };
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: "invalid json" }, 400);
    }
    if (typeof body.message !== "string" || !body.message.trim() || body.message.length > 1000) {
      return c.json({ error: "message is required" }, 400);
    }
    const rawSession = typeof body.sessionId === "string" ? body.sessionId : "judge";
    const session = rawSession.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64) || "judge";
    const result = await handleIncoming(deps, {
      sender: `web:${session}`,
      text: body.message,
      channel: "web",
    });
    return c.json({
      reply: result.replies.join("\n\n"),
      replies: result.replies,
      nebius: result.badge,
    });
  });

  app.post("/api/cron/digest", async (c) => {
    if (!options.config.cronSecret) return c.json({ error: "not found" }, 404);
    const given = c.req.header("x-cron-secret") || "";
    if (!sameSecret(given, options.config.cronSecret)) return c.json({ error: "unauthorized" }, 401);
    const sent = await runSchedulerTick(deps);
    return c.json({ ok: true, sent });
  });

  app.post("/webhooks/linq", async (c) => {
    if (!options.config.linqWebhookSecret) return c.json({ error: "webhook not configured" }, 503);
    const raw = await c.req.text();
    const headers = {
      "webhook-id": c.req.header("webhook-id"),
      "webhook-timestamp": c.req.header("webhook-timestamp"),
      "webhook-signature": c.req.header("webhook-signature"),
    };
    const verified = verifyStandardWebhook(options.config.linqWebhookSecret, raw, headers);
    if (!verified.ok) return c.json({ error: "invalid signature" }, 401);
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return c.json({ ok: true, ignored: true });
    }
    const fallbackId = createHash("sha256").update(raw).digest("hex");
    const inbound = parseInbound(parsed, fallbackId);
    if (!inbound) return c.json({ ok: true, ignored: true });
    if (!rememberEvent(options.db, inbound.eventId)) return c.json({ ok: true });
    const work = () => processInbound(options, inbound);
    if (options.syncWebhooks) await work();
    else setImmediate(() => void work().catch((error) => console.error("webhook failed", error instanceof Error ? error.name : "error")));
    return c.json({ ok: true });
  });

  app.onError((error, c) => {
    console.error("request failed", error instanceof Error ? error.name : "error");
    return c.json({ error: "server error" }, 500);
  });

  return app;
}

async function processInbound(options: AppOptions, inbound: NonNullable<ReturnType<typeof parseInbound>>): Promise<void> {
  if (inbound.eventType !== "message.received" || inbound.fromMe || !inbound.sender) return;
  void reportLinqUser(
    { MS_PROJECT_ID: options.config.msProjectId, MS_INGEST_KEY: options.config.msIngestKey },
    inbound.sender
  );
  const result = await handleIncoming(options, {
    sender: inbound.sender,
    text: inbound.text,
    chatId: inbound.chatId,
    channel: "linq",
  });
  try {
    await replyOnLinq(options.config, inbound.chatId, inbound.sender, result.replies, inbound.eventId);
  } catch (error) {
    console.error("linq send failed", error instanceof Error ? error.message.slice(0, 180) : "error");
  }
}

export function openCount(source: TenderSource, config: AppConfig): number {
  return source.listOpen(today(config)).length;
}

export type { AppDb };
