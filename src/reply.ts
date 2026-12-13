import { coverageLabel } from "./match.ts";
import type { Coverage, Tender } from "./types.ts";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Matches collected per search. A search that reaches it has more behind it than the number shows. */
export const MATCH_CAP = 30;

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

export function changePrompt(): string {
  return "Sure. What kind of work, and where?\n\nExample: commercial cleaning, Texas";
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

export function clip(value: string, max: number): string {
  const clean = value.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return (space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:–-]+$/, "") + "…";
}

/** One tender as a short text block: "1/3 Title", then buyer, value and deadline, then its source link. */
export function tenderLine(tender: Tender, index: number, total = 0): string {
  const label = total > 0 ? `${index}/${total}` : `${index}.`;
  const facts = [clip(tender.buyer, 48)];
  if (tender.valueAmount != null && tender.valueAmount > 100 && tender.valueCurrency) facts.push(formatMoney(tender.valueAmount, tender.valueCurrency));
  facts.push(formatDeadline(tender.deadline));
  const lines = [`${label} ${clip(tender.title, 96)}`, facts.join(" · ")];
  if (tender.url) lines.push(tender.url);
  return lines.join("\n");
}

export function matchIntro(summary: string, coverage: Coverage[], shown: number, total = shown): string {
  const where = coverageLabel(coverage);
  if (total === 0) return nothingOpen(summary, coverage);
  if (total >= MATCH_CAP) return `Lots of open matches for ${summary} in ${where}. The top ${shown}:`;
  if (total > shown) return `${total} open matches for ${summary} in ${where}. Top ${shown}:`;
  if (total < 3) return `${total} strong ${total === 1 ? "match" : "matches"} for ${summary} in ${where}:`;
  return `${total} open matches for ${summary} in ${where}:`;
}

export function moreIntro(summary: string, coverage: Coverage[], shown: number): string {
  return `${shown} more for ${summary} in ${coverageLabel(coverage)}:`;
}

/** What follows a page of matches. `remaining` is how many unseen matches are left, `total` how many there are. */
export function matchFooter(remaining: number, total: number): string {
  if (remaining > 0) return `MORE for the next ${Math.min(3, remaining)}. NOW for instant, or 8am for a daily time. STOP pauses.`;
  if (total >= MATCH_CAP) return `That's the top ${total} for now. CHANGE to narrow it, like adding a region. I'll text you new ones.`;
  if (total < 3) return `That's all the strong matches I found. CHANGE to try a wider search, like "IT services". I'll text you new ones.`;
  return `That's all ${total}. I'll text you new ones. NOW for instant, or 8am for a daily time. CHANGE to widen your search.`;
}

export function allSeen(summary: string, coverage: Coverage[], total: number): string {
  if (total >= MATCH_CAP) return `That's the top ${total} matches for ${summary} in ${coverageLabel(coverage)}. I'll text you when a new one appears. CHANGE to narrow your search.`;
  const base = `That's all ${total} ${total === 1 ? "match" : "matches"} for ${summary} in ${coverageLabel(coverage)}. I'll text you when a new one appears. CHANGE to widen your search`;
  return total < 3 ? `${base}, like "IT services".` : `${base}.`;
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
  return `No strong matches for ${summary} in ${coverageLabel(coverage)} right now. I'll text you when one appears. CHANGE to try a wider search, like "IT services".`;
}

export const EXPIRED_NOTE = "I only keep open tenders, so closed ones drop off. MORE shows further open matches.";

export function noCoverage(coverage: Coverage[]): string {
  return `I don't carry tenders for ${coverageLabel(coverage)} yet. I cover the US, the UK and EU countries. CHANGE to pick one of those.`;
}

export function stoppedNote(): string {
  return "You're paused. Text START to get tenders again.";
}

export function smallTalk(summary: string, coverage: Coverage[]): string {
  return `I'm watching ${summary} in ${coverageLabel(coverage)}. MORE shows the next matches, CHANGE edits the search, STOP pauses.`;
}
