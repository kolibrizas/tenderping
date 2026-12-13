import { TRADES } from "./sample-data.ts";
import type { Coverage, Profile, Tender } from "./types.ts";

const STOPWORDS = new Set([
  "services",
  "service",
  "company",
  "business",
  "work",
  "the",
  "and",
  "for",
  "with",
  "our",
  "we",
  "you",
  "your",
  "are",
  "from",
  "that",
  "this",
  "into",
  "across",
  "cover",
  "covering",
  "based",
  "area",
  "region",
  "please",
  "need",
  "want",
  "looking",
]);

interface Alias {
  pattern: RegExp;
  coverage: Coverage;
}

const ALIASES: Alias[] = [
  { pattern: /\b(united kingdom|great britain|britain)\b/i, coverage: { country: "GB" } },
  { pattern: /\buk\b/i, coverage: { country: "GB" } },
  { pattern: /\b(united states of america|united states|u\.s\.a\.|u\.s\.|usa)\b/i, coverage: { country: "US" } },
  { pattern: /\bus\b/i, coverage: { country: "US" } },
  { pattern: /\b(european union|europe)\b/i, coverage: { country: "EU" } },
  { pattern: /\beu\b/i, coverage: { country: "EU" } },
  { pattern: /\baustralia\b/i, coverage: { country: "AU" } },
  { pattern: /\bnew south wales\b|\bnsw\b/i, coverage: { country: "AU", region: "New South Wales" } },
  { pattern: /\bqueensland\b/i, coverage: { country: "AU", region: "Queensland" } },
  { pattern: /\bwestern australia\b/i, coverage: { country: "AU", region: "Western Australia" } },
  { pattern: /\bvictoria\b/i, coverage: { country: "AU", region: "Victoria" } },
  { pattern: /\bnorthern ireland\b/i, coverage: { country: "GB", region: "Northern Ireland" } },
  { pattern: /\bscotland\b/i, coverage: { country: "GB", region: "Scotland" } },
  { pattern: /\bengland\b/i, coverage: { country: "GB", region: "England" } },
  { pattern: /\blondon\b/i, coverage: { country: "GB", region: "London" } },
  { pattern: /\bwales\b/i, coverage: { country: "GB", region: "Wales" } },
  { pattern: /\btexas\b|\btx\b/i, coverage: { country: "US", region: "Texas" } },
  { pattern: /\bcalifornia\b|\bca\b/i, coverage: { country: "US", region: "California" } },
  { pattern: /\bnew york\b/i, coverage: { country: "US", region: "New York" } },
  { pattern: /\bflorida\b/i, coverage: { country: "US", region: "Florida" } },
  { pattern: /\billinois\b/i, coverage: { country: "US", region: "Illinois" } },
  { pattern: /\barizona\b/i, coverage: { country: "US", region: "Arizona" } },
  { pattern: /\bgermany\b/i, coverage: { country: "DE" } },
  { pattern: /\bfrance\b/i, coverage: { country: "FR" } },
  { pattern: /\b(netherlands|holland)\b/i, coverage: { country: "NL" } },
  { pattern: /\bspain\b/i, coverage: { country: "ES" } },
  { pattern: /\bsweden\b/i, coverage: { country: "SE" } },
  { pattern: /\bireland\b/i, coverage: { country: "IE" } },
  { pattern: /\bitaly\b/i, coverage: { country: "IT" } },
  { pattern: /\bdublin\b/i, coverage: { country: "IE" } },
  { pattern: /\b(manchester|birmingham|leeds|bristol|liverpool|sheffield|newcastle)\b/i, coverage: { country: "GB" } },
  { pattern: /\b(glasgow|edinburgh)\b/i, coverage: { country: "GB", region: "Scotland" } },
  { pattern: /\b(houston|dallas|austin|san antonio)\b/i, coverage: { country: "US", region: "Texas" } },
  { pattern: /\b(los angeles|san francisco|san diego)\b/i, coverage: { country: "US", region: "California" } },
  { pattern: /\b(chicago)\b/i, coverage: { country: "US", region: "Illinois" } },
  { pattern: /\b(berlin|munich|hamburg|cologne)\b/i, coverage: { country: "DE" } },
  { pattern: /\b(paris|lyon|marseille)\b/i, coverage: { country: "FR" } },
  { pattern: /\bmadrid|barcelona\b/i, coverage: { country: "ES" } },
  { pattern: /\bamsterdam|rotterdam\b/i, coverage: { country: "NL" } },
  { pattern: /\b(rome|milan)\b/i, coverage: { country: "IT" } },
];

const COUNTRY_NAMES: Array<[string, string]> = [
  ["lithuania|lietuva|lietuvoje|vilnius|vilniuje|vilniaus|kaunas|kaune|klaipeda|klaipedoje|siauliai", "LT"], ["latvia|riga", "LV"], ["estonia|tallinn", "EE"], ["poland|warsaw|krakow", "PL"],
  ["czech republic|czechia|czech", "CZ"], ["slovakia", "SK"], ["slovenia", "SI"], ["croatia", "HR"],
  ["romania", "RO"], ["bulgaria", "BG"], ["hungary", "HU"], ["greece", "GR"], ["portugal", "PT"],
  ["austria", "AT"], ["belgium", "BE"], ["denmark", "DK"], ["finland", "FI"], ["norway", "NO"],
  ["switzerland", "CH"], ["luxembourg", "LU"], ["malta", "MT"], ["cyprus", "CY"], ["iceland", "IS"],
  ["ukraine", "UA"], ["moldova", "MD"], ["serbia", "RS"], ["turkey|turkiye|t\u00fcrkiye", "TR"],
  ["albania", "AL"], ["north macedonia|macedonia", "MK"], ["montenegro", "ME"], ["liechtenstein", "LI"],
];
for (const [names, code] of COUNTRY_NAMES) {
  ALIASES.push({ pattern: new RegExp(`\\b(${names})\\b`, "i"), coverage: { country: code } });
}

/** Two-letter codes people type in capitals. Ambiguous ones (AT, NO, IS, BE, IT, ME) are left out on purpose. */
const SAFE_CODES = new Set("LT LV EE PL CZ SK SI HR RO BG HU GR PT DK FI LU MT CY DE FR NL ES SE IE CH UA".split(" "));
const CODE_RE = /\b[A-Z]{2}\b/g;

const ACRONYMS = new Set(["it", "ai", "ict", "hvac", "erp", "crm", "saas", "gis", "hr", "cctv", "ngo", "ev", "uk", "us", "eu"]);
const FUNCTION_WORDS = new Set([
  "in", "of", "for", "and", "the", "a", "an", "at", "from", "we", "i", "do", "our", "my", "based", "near", "around",
  "across", "cover", "covering", "work", "works", "working", "company", "business", "please", "need", "want",
  "looking", "to", "with", "on", "mainly", "mostly", "only", "also", "is", "am", "are", "im",
]);

/** Keeps acronyms such as IT, HVAC and ICT uppercase inside a lower-case phrase. */
export function tidySummary(value: string): string {
  return value.replace(/[A-Za-z0-9]+/g, (word) => (ACRONYMS.has(word.toLowerCase()) ? word.toUpperCase() : word));
}

export function isPlaceWord(word: string): boolean {
  return extractCoverage(word).length > 0;
}

export interface ParsedProfile {
  hasTrade: boolean;
  summary: string;
  keywords: string[];
  cpv: string[];
  naics: string[];
  coverage: Coverage[];
  needsRegion: boolean;
  needsWork: boolean;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasPhrase(text: string, phrase: string): boolean {
  return new RegExp(`\\b${escapeRegExp(phrase)}\\b`, "i").test(text);
}

function dedupeCoverage(list: Coverage[]): Coverage[] {
  const seen = new Set<string>();
  const unique: Coverage[] = [];
  for (const item of list) {
    const key = `${item.country}:${item.region || ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }
  const specific = new Set(unique.filter((item) => item.region).map((item) => item.country));
  return unique.filter((item) => item.region || !specific.has(item.country));
}

export function extractCoverage(text: string): Coverage[] {
  const found: Coverage[] = [];
  for (const alias of ALIASES) {
    if (alias.pattern.test(text)) found.push({ ...alias.coverage });
  }
  for (const code of text.match(CODE_RE) || []) {
    if (SAFE_CODES.has(code)) found.push({ country: code });
  }
  return dedupeCoverage(found);
}

function stripPlaces(text: string): string {
  let out = text;
  for (const alias of ALIASES) out = out.replace(alias.pattern, " ");
  return out.replace(CODE_RE, (code) => (SAFE_CODES.has(code) ? " " : code));
}

const PLACE_WORDS = [
  "australia", "queensland", "california", "florida", "illinois", "arizona", "germany", "france", "netherlands",
  "spain", "sweden", "ireland", "italy", "scotland", "england", "wales", "london", "britain", "kingdom",
];
let vocabulary: string[] | null = null;

function vocab(): string[] {
  if (vocabulary) return vocabulary;
  const words = new Set<string>(PLACE_WORDS);
  for (const trade of TRADES) {
    for (const entry of [...trade.phrases, ...trade.keywords]) {
      for (const word of entry.toLowerCase().split(/[^a-z]+/)) if (word.length >= 6) words.add(word);
    }
  }
  for (const [names] of COUNTRY_NAMES) {
    for (const name of names.split("|")) if (/^[a-z]{6,}$/.test(name)) words.add(name);
  }
  vocabulary = [...words];
  return vocabulary;
}

function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length];
}

/** Fixes one-letter typos in words that are close to a known trade, keyword or place ("constrution" to "construction"). */
export function fixTypos(text: string): string {
  const known = vocab();
  return text.replace(/[A-Za-z]{6,}/g, (word) => {
    const lower = word.toLowerCase();
    if (known.includes(lower)) return word;
    const max = lower.length >= 9 ? 2 : 1;
    let best = "";
    let bestDistance = max + 1;
    for (const candidate of known) {
      const gap = distance(lower, candidate, max);
      if (gap < bestDistance) {
        best = candidate;
        bestDistance = gap;
      }
    }
    return best && bestDistance <= max ? best : word;
  });
}

const SMALL_TALK = /^(hi|hello|hey|hiya|yo|sveiki|labas|thanks|thank you|thx|ty|ok|okay|k|cool|great|nice|good|got it|sure|yes|no|yep|nope|lol)\W*$/i;

/** Greetings, thanks and messages with no letters at all (emoji, punctuation). They carry no search. */
export function isSmallTalk(text: string): boolean {
  const trimmed = text.trim();
  return SMALL_TALK.test(trimmed) || !/[\p{L}\p{N}]/u.test(trimmed);
}

const FOREIGN = new Set(["valymo paslaugos", "valymo", "valymas", "reinigung", "nettoyage", "svetainės", "svetainių", "svetainė", "tinklalapis", "statybos darbai", "statybos", "statyba", "apsaugos paslaugos", "apsauga", "sicherheitsdienst"]);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, (ch) => "\\" + ch);
}

export function parseProfile(rawText: string): ParsedProfile {
  const text = fixTypos(rawText);
  const coverage = extractCoverage(text);
  const keywords: string[] = [];
  const cpv: string[] = [];
  const naics: string[] = [];
  const nouns: string[] = [];
  const phrases = TRADES.flatMap((trade) => trade.phrases.map((phrase) => ({ phrase, trade })));
  phrases.sort((a, b) => b.phrase.length - a.phrase.length);
  const consumed = new Set<string>();
  let foreign = false;
  let rest = text;
  for (const { phrase, trade } of phrases) {
    if (!hasPhrase(rest, phrase)) continue;
    // A longer phrase uses its words up, so "IT consultancy" is not also "consultancy".
    rest = rest.split(new RegExp(escapeRegex(phrase), "ig")).join(" ");
    if (consumed.has(trade.id)) continue;
    consumed.add(trade.id);
    if (!/^[a-z -]+$/.test(phrase) || FOREIGN.has(phrase)) foreign = true;
    nouns.push(trade.noun.toLowerCase());
    for (const keyword of trade.keywords) keywords.push(keyword);
    cpv.push(...trade.cpv);
    naics.push(...trade.naics);
  }
  const leftover = stripPlaces(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length > 3 && !STOPWORDS.has(word));
  for (const word of leftover) {
    if (!keywords.includes(word)) keywords.push(word);
  }
  const words = stripPlaces(text)
    .replace(/[^A-Za-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((word) => word && !FUNCTION_WORDS.has(word.toLowerCase()));
  const ownPhrase = words.join(" ").toLowerCase();
  const summary = tidySummary(
    nouns.length === 1 && !foreign && words.length >= 1 && words.length <= 4
      ? ownPhrase
      : nouns.length
        ? nouns.join(" and ")
        : leftover.slice(0, 4).join(" ") || "your work"
  );
  return {
    hasTrade: nouns.length > 0,
    summary,
    keywords: [...new Set(keywords)].slice(0, 12),
    cpv: [...new Set(cpv)],
    naics: [...new Set(naics)],
    coverage,
    needsRegion: coverage.length === 0,
    needsWork: keywords.length === 0 && cpv.length === 0,
  };
}

function wordHit(haystack: string, needle: string): boolean {
  if (needle.length <= 3) return new RegExp(`\\b${escapeRegExp(needle)}\\b`, "i").test(haystack);
  const lower = needle.toLowerCase();
  const stem = lower.length > 4 && /[^s]s$/.test(lower) ? lower.slice(0, -1) : lower;
  return haystack.toLowerCase().includes(stem);
}

function covers(tender: Tender, coverage: Coverage): boolean {
  if (coverage.country === "EU") return tender.bloc === "EU";
  if (coverage.country === "US" || coverage.country === "GB" || coverage.country === "AU") {
    if (tender.bloc !== coverage.country) return false;
    if (!coverage.region) return true;
    const region = tender.region.toLowerCase();
    return region === "nationwide" || region === coverage.region.toLowerCase();
  }
  if (tender.country !== coverage.country) return false;
  if (!coverage.region) return true;
  const region = tender.region.toLowerCase();
  return region === "nationwide" || region === coverage.region.toLowerCase();
}

function cpvPrefix(code: string): string {
  return code.replace(/0+$/, "");
}

export interface ScoreParts {
  /** Evidence the notice is about the trade: keyword in title or description, a narrow CPV code, a NAICS code. */
  relevance: number;
  /** Extras that only break ties: broad CPV families, taxonomy labels, an exact region. Never qualify on their own. */
  bonus: number;
  /** A profile keyword appears in the title itself. */
  titleHit: boolean;
}

type ProfileSignals = Pick<Profile, "keywords" | "cpv" | "naics" | "coverage">;

export function scoreParts(tender: Tender, profile: ProfileSignals): ScoreParts {
  let relevance = 0;
  let bonus = 0;
  let titleHit = false;
  const labels = tender.keywords.join(" ");
  for (const keyword of profile.keywords) {
    if (wordHit(tender.title, keyword)) {
      relevance += 5;
      titleHit = true;
    } else if (keyword.length > 3 && wordHit(tender.description, keyword)) relevance += 2;
    else if (keyword.length > 3 && wordHit(labels, keyword)) bonus += 1;
  }
  for (const code of profile.cpv) {
    const prefix = cpvPrefix(code);
    if (!prefix || !tender.cpv.some((item) => item.startsWith(prefix))) continue;
    if (prefix.length >= 5) {
      relevance += 6;
      titleHit = true;
    }
    else bonus += 1;
  }
  for (const code of profile.naics) {
    if (tender.naics.includes(code)) {
      relevance += 6;
      titleHit = true;
    }
  }
  const exact = profile.coverage.some((item) => item.region && tender.region.toLowerCase() === item.region.toLowerCase());
  if (exact) bonus += 3;
  const named = profile.coverage.some(
    (item) => item.region && wordHit(`${tender.title} ${tender.buyer} ${tender.description}`, item.region)
  );
  if (named) bonus += 8;
  return { relevance, bonus, titleHit };
}

export function scoreTender(tender: Tender, profile: ProfileSignals): number {
  const parts = scoreParts(tender, profile);
  return parts.relevance > 0 ? parts.relevance + parts.bonus : 0;
}

export function isTitleMatch(tender: Tender, profile: ProfileSignals): boolean {
  return scoreParts(tender, profile).titleHit;
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function titleTokens(value: string): Set<string> {
  return new Set(normalize(value).split(" ").filter((word) => word.length > 2));
}

function similarity(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const word of a) if (b.has(word)) shared += 1;
  return shared / (a.size + b.size - shared);
}

/**
 * The same notice published more than once. Merged when the title is identical and long enough to be specific,
 * or when the buyer is the same and the title is nearly identical. Keeps the newest notice, then the earlier deadline.
 */
export function dedupeTenders(list: Tender[]): Tender[] {
  const out: Tender[] = [];
  const tokens: Array<Set<string>> = [];
  const byTitle = new Map<string, number>();
  const byBuyer = new Map<string, number[]>();
  for (const tender of list) {
    const title = normalize(tender.title).slice(0, 120);
    const buyer = normalize(tender.buyer).slice(0, 40);
    const own = titleTokens(tender.title);
    let at = byTitle.get(`${title}|${buyer}`);
    if (at === undefined && title.length >= 45) at = byTitle.get(`${title}|*`);
    if (at === undefined) {
      for (const index of byBuyer.get(buyer) || []) {
        if (similarity(own, tokens[index]) >= 0.85) {
          at = index;
          break;
        }
      }
    }
    if (at === undefined) {
      const index = out.length;
      out.push(tender);
      tokens.push(own);
      byTitle.set(`${title}|${buyer}`, index);
      if (title.length >= 45) byTitle.set(`${title}|*`, index);
      byBuyer.set(buyer, [...(byBuyer.get(buyer) || []), index]);
      continue;
    }
    const kept = out[at];
    const newer = tender.publishedAt > kept.publishedAt || (tender.publishedAt === kept.publishedAt && tender.deadline < kept.deadline);
    if (newer) out[at] = tender;
  }
  return out;
}

/** Whether the data holds any tender at all for these places. Tells "nothing matched" from "we don't cover that". */
export function hasCoverage(tenders: Tender[], coverage: Coverage[]): boolean {
  return coverage.length === 0 || tenders.some((tender) => coverage.some((item) => covers(tender, item)));
}

export interface RankOptions {
  asOf: string;
  limit: number;
  excludeIds?: string[];
  publishedAfter?: string | null;
}

export function rankTenders(tenders: Tender[], profile: ProfileSignals, options: RankOptions): Tender[] {
  const exclude = new Set(options.excludeIds || []);
  const ranked = tenders
    .filter((tender) => tender.status === "open" && tender.deadline >= options.asOf)
    .filter((tender) => !exclude.has(tender.id))
    .filter((tender) => profile.coverage.length === 0 || profile.coverage.some((item) => covers(tender, item)))
    .filter((tender) => !options.publishedAfter || tender.publishedAt > options.publishedAfter)
    .map((tender) => ({ tender, score: scoreTender(tender, profile) }))
    .filter((row) => row.score > 0)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.tender.deadline !== b.tender.deadline) return a.tender.deadline < b.tender.deadline ? -1 : 1;
      return (b.tender.valueAmount || 0) - (a.tender.valueAmount || 0);
    })
    .map((row) => row.tender);
  return dedupeTenders(ranked.slice(0, Math.max(options.limit * 5, 150))).slice(0, options.limit);
}

const NAME_BY_CODE: Record<string, string> = Object.fromEntries(
  COUNTRY_NAMES.map(([names, code]) => {
    const first = names.split("|")[0].replace(/\\u00fc/g, "ü");
    return [code, first.replace(/\b\w/g, (ch) => ch.toUpperCase())];
  })
);

export function countryName(code: string): string {
  const names: Record<string, string> = {
    US: "the US",
    GB: "the UK",
    EU: "the EU",
    AU: "Australia",
    DE: "Germany",
    FR: "France",
    NL: "the Netherlands",
    ES: "Spain",
    SE: "Sweden",
    IE: "Ireland",
    IT: "Italy",
  };
  return names[code] || NAME_BY_CODE[code] || code;
}

export function coverageLabel(coverage: Coverage[]): string {
  if (!coverage.length) return "your area";
  return coverage.map((item) => item.region || countryName(item.country)).join(", ");
}

const COUNTRY_OK = /^(US|GB|AU|EU|[A-Z]{2})$/;

export function sanitizeCoverage(value: unknown): Coverage[] {
  if (!Array.isArray(value)) return [];
  const list: Coverage[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const row = item as { country?: unknown; region?: unknown };
    if (typeof row.country !== "string" || !COUNTRY_OK.test(row.country)) continue;
    const region =
      typeof row.region === "string" && /^[A-Za-z][A-Za-z .'-]{1,40}$/.test(row.region.trim())
        ? row.region.trim()
        : undefined;
    list.push(region ? { country: row.country, region } : { country: row.country });
  }
  return dedupeCoverage(list).slice(0, 6);
}

export function sanitizeCodes(value: unknown, pattern: RegExp): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    if (typeof item === "string" && pattern.test(item)) out.push(item);
  }
  return [...new Set(out)].slice(0, 6);
}

export function sanitizeKeywords(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const word = item.trim().toLowerCase();
    if (word.length < 2 || word.length > 32) continue;
    if (!/^[a-z0-9][a-z0-9 -]*$/.test(word)) continue;
    out.push(word);
  }
  return [...new Set(out)].slice(0, 12);
}
