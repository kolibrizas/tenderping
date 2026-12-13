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

function clip(value: string, max: number): string {
  const clean = value.replace(/\s+/g, " ").trim();
  return clean.length <= max ? clean : clean.slice(0, max - 1).trimEnd() + "…";
}

/** One tender as a short text block: "1/3 Title", then buyer, value and deadline, then its source link. */
export function tenderLine(tender: Tender, index: number, total = 0): string {
  const label = total > 0 ? `${index}/${total}` : `${index}.`;
  const facts = [clip(tender.buyer, 48)];
  if (tender.valueAmount != null) facts.push(formatMoney(tender.valueAmount, tender.valueCurrency));
  facts.push(formatDeadline(tender.deadline));
  const lines = [`${label} ${clip(tender.title, 100)}`, facts.join(" · ")];
  if (tender.url) lines.push(tender.url);
  return lines.join("\n");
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

const MESSAGE_BUDGET = 480;

/** Packs the intro, the tender blocks and the footer into 1 to 3 iMessage-friendly texts. */
export function packMessages(intro: string, tenders: Tender[], footer: string): string[] {
  const blocks = [intro, ...tenders.map((tender, index) => tenderLine(tender, index + 1, tenders.length)), footer].filter(
    (part) => part && part.trim().length > 0
  );
  const messages: string[] = [];
  let current = "";
  for (const block of blocks) {
    if (current && current.length + 2 + block.length > MESSAGE_BUDGET) {
      messages.push(current);
      current = block;
    } else {
      current = current ? current + "\n\n" + block : block;
    }
  }
  if (current) messages.push(current);
  while (messages.length > 3) {
    const last = messages.pop() as string;
    messages[messages.length - 1] += "\n\n" + last;
  }
  return messages;
}

export function digestIntro(summary: string, coverage: Coverage[], count: number): string {
  return `New today: ${count} open ${count === 1 ? "match" : "matches"} for ${summary} in ${coverageLabel(coverage)}.`;
}

export function currentIntro(summary: string, coverage: Coverage[], count: number): string {
  return `Your ${count === 1 ? "current match" : `${count} current matches`} for ${summary} in ${coverageLabel(coverage)}:`;
}

export function restartIntro(summary: string, coverage: Coverage[], count: number): string {
  return `That's every open match I have for ${summary} in ${coverageLabel(coverage)}. Here are the top ${count} again:`;
}

export function nothingOpen(summary: string, coverage: Coverage[]): string {
  return `No open ${summary} contracts in ${coverageLabel(coverage)} right now. I'll text you when one appears.`;
}

export const EXPIRED_NOTE = "I only keep open tenders, so closed ones drop off. MORE shows further open matches.";
