import type { BrainDeps } from "./brain.ts";
import { deliverNewMatches } from "./brain.ts";
import { listAlertUsers, markDigest } from "./store.ts";

export function zonedParts(date: Date, timeZone: string): { date: string; hour: number } {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23",
    }).formatToParts(date);
    const get = (type: string) => parts.find((part) => part.type === type)?.value || "";
    const hour = Number(get("hour"));
    return {
      date: `${get("year")}-${get("month")}-${get("day")}`,
      hour: hour === 24 ? 0 : hour,
    };
  } catch {
    return { date: date.toISOString().slice(0, 10), hour: date.getUTCHours() };
  }
}

export async function runSchedulerTick(deps: BrainDeps, now = new Date()): Promise<number> {
  let sent = 0;
  for (const user of listAlertUsers(deps.db, "daily")) {
    if (!user.profile) continue;
    const zone = zonedParts(now, user.profile.digestTz || "UTC");
    if (zone.hour !== user.profile.digestHour) continue;
    if (user.lastDigestOn === zone.date) continue;
    markDigest(deps.db, user.id, zone.date, now.toISOString());
    const replies = await deliverNewMatches(deps, user, user.watchFrom);
    if (replies.length) sent += 1;
  }
  for (const user of listAlertUsers(deps.db, "instant")) {
    const replies = await deliverNewMatches(deps, user, user.watchFrom);
    if (replies.length) sent += 1;
  }
  return sent;
}

export function startScheduler(deps: BrainDeps): NodeJS.Timeout {
  const timer = setInterval(() => {
    void runSchedulerTick(deps).catch((error) => {
      console.error("digest tick failed", error instanceof Error ? error.name : "error");
    });
  }, 60_000);
  timer.unref();
  return timer;
}
