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
];

export interface ParsedProfile {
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
  return dedupeCoverage(found);
}

function stripPlaces(text: string): string {
  let out = text;
  for (const alias of ALIASES) out = out.replace(alias.pattern, " ");
  return out;
}

export function parseProfile(text: string): ParsedProfile {
  const coverage = extractCoverage(text);
  const keywords: string[] = [];
  const cpv: string[] = [];
  const naics: string[] = [];
  const nouns: string[] = [];
  const phrases = TRADES.flatMap((trade) => trade.phrases.map((phrase) => ({ phrase, trade })));
  phrases.sort((a, b) => b.phrase.length - a.phrase.length);
  const consumed = new Set<string>();
  for (const { phrase, trade } of phrases) {
    if (!hasPhrase(text, phrase)) continue;
    if (consumed.has(trade.id)) continue;
    consumed.add(trade.id);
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
  const summary = nouns.length ? nouns.join(" and ") : leftover.slice(0, 4).join(" ") || "your work";
  return {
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
  return haystack.toLowerCase().includes(needle.toLowerCase());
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

export function scoreTender(tender: Tender, profile: Pick<Profile, "keywords" | "cpv" | "naics" | "coverage">): number {
  let score = 0;
  const title = tender.title;
  const body = `${tender.description} ${tender.keywords.join(" ")} ${tender.buyer}`;
  for (const keyword of profile.keywords) {
    if (wordHit(title, keyword)) score += 5;
    else if (wordHit(body, keyword)) score += 2;
  }
  for (const code of profile.cpv) {
    if (tender.cpv.some((item) => item.startsWith(code.slice(0, 5)) || code.startsWith(item.slice(0, 5)))) score += 6;
  }
  for (const code of profile.naics) {
    if (tender.naics.includes(code)) score += 6;
  }
  const exact = profile.coverage.some(
    (item) => item.region && tender.region.toLowerCase() === item.region.toLowerCase()
  );
  if (exact) score += 3;
  return score;
}

export interface RankOptions {
  asOf: string;
  limit: number;
  excludeIds?: string[];
  publishedAfter?: string | null;
}

export function rankTenders(
  tenders: Tender[],
  profile: Pick<Profile, "keywords" | "cpv" | "naics" | "coverage">,
  options: RankOptions
): Tender[] {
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
    });
  return ranked.slice(0, options.limit).map((row) => row.tender);
}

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
  return names[code] || code;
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
