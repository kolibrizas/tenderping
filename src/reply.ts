import { coverageLabel } from "./match.ts";
import type { Coverage, Tender } from "./types.ts";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatMoney(amount: number | null, currency: string | null): string {
  if (amount == null) return "value not listed";
  const symbols: Record<string, string> = { USD: "$", GBP: "£", EUR: "€", AUD: "A$" };
  const prefix = symbols[currency || ""] || (currency ? `${currency} ` : "");
  if (amount >= 1_000_000) return `${prefix}${(amount / 1_000_000).toFixed(1)}m`;
  if (amount >= 10_000) return `${prefix}${Math.round(amount / 1000)}k`;
  return `${prefix}${Math.round(amount)}`;
}

export function formatDeadline(deadline: string): string {
  const [year, month, day] = deadline.slice(0, 10).split("-").map(Number);
  if (!year || !month || !day) return `due ${deadline}`;
  return `due ${day} ${MONTHS[month - 1]} ${year}`;
}

export function greeting(): string {
  return "Hi, I'm TenderPing. What do you do, and where do you work?\n\nExample: commercial cleaning, Texas\n\nI'll text open public contracts. STOP pauses anytime.";
}

export function askWork(): string {
  return "What kind of work should I look for, and where?\n\nExample: IT services, UK.";
}

export function askRegion(summary: string): string {
  return `Got it — ${summary}. Which countries or regions do you cover?\n\nExample: Texas, or UK.`;
}

export function askRegionAgain(summary: string): string {
  return `I didn't catch the place for ${summary}. Which country or region? Example: Lithuania, UK, Texas, or EU.`;
}

export function askWorkIn(coverage: Coverage[]): string {
  return `Got it — ${coverageLabel(coverage)}. What kind of work should I look for there?\n\nExample: IT services.`;
}

export function paused(): string {
  return "Paused. I won't text new tenders. Text START when you want them again.";
}

export function helpText(): string {
  return "START sets you up.\nMORE shows the next matches.\nCHANGE updates the search.\nSTOP pauses.\nNOW sends new ones as they appear.\nDAILY 8am sets a morning note.\n\nExample: commercial cleaning, Texas.";
}

export function watching(summary: string, coverage: Coverage[]): string {
  return `I'm watching ${summary} in ${coverageLabel(coverage)}.\n\nMORE for more, CHANGE to edit, STOP to pause.`;
}

export function cadenceNote(cadence: "daily" | "instant", hour: number): string {
  if (cadence === "instant") {
    return "I'll text new matches as they show up. DAILY 8am switches you to a morning note.";
  }
  const label = hour === 0 ? "12am" : hour < 12 ? `${hour}am` : hour === 12 ? "12pm" : `${hour - 12}pm`;
  return `Daily note set for ${label}. NOW switches to instant. STOP pauses.`;
}

export function tenderLine(tender: Tender, index: number): string {
  return `${index}. ${tender.title}\n${tender.buyer} · ${formatMoney(tender.valueAmount, tender.valueCurrency)} · ${formatDeadline(tender.deadline)}\n${tender.url}`;
}

export function matchIntro(summary: string, coverage: Coverage[], count: number): string {
  const where = coverageLabel(coverage);
  if (count === 0) return `No open ${summary} contracts in ${where} right now. I'll keep watching.`;
  const noun = count === 1 ? "match" : "matches";
  return `${count} open ${noun} for ${summary} in ${where}.`;
}

export function matchFooter(exhausted: boolean): string {
  if (exhausted) return "That's all I can see for now. I'll text new ones. NOW for instant, or 8am for a daily time.";
  return "MORE for more. NOW for instant, or 8am for a daily time. STOP pauses.";
}

export function emptyMore(summary: string, coverage: Coverage[]): string {
  return `No further open matches for ${summary} in ${coverageLabel(coverage)}. I'll text you when a new one appears.`;
}

export function packMessages(intro: string, tenders: Tender[], footer: string): string[] {
  const blocks = tenders.map((tender, index) => tenderLine(tender, index + 1));
  const all = [intro, ...blocks, footer].filter(Boolean).join("\n\n");
  if (all.length <= 520) return [all];
  const middle = blocks.join("\n\n");
  return [intro, middle, footer].filter((part) => part.trim().length > 0);
}

export function digestIntro(summary: string, coverage: Coverage[], count: number): string {
  return `New today: ${count} open ${count === 1 ? "match" : "matches"} for ${summary} in ${coverageLabel(coverage)}.`;
}
