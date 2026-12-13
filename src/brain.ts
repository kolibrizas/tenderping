import type { AppConfig } from "./config.ts";
import { countryName, coverageLabel, extractCoverage, hasCoverage, isPlaceWord, isSmallTalk, isTitleMatch, parseProfile, rankTenders, tidySummary, type ParsedProfile } from "./match.ts";
import { askNebius, consultNebius, judgeRelevance, type AskAction, type MindResult } from "./mind.ts";
import {
  askRegion,
  askRegionAgain,
  askWork,
  askWorkIn,
  cadenceNote,
  currentIntro,
  digestIntro,
  EXPIRED_NOTE,
  allSeen,
  changePrompt,
  clip,
  formatDeadline,
  formatMoney,
  MATCH_CAP,
  moreIntro,
  noCoverage,
  smallTalk,
  stoppedNote,
  tenderLine,
  greeting,
  helpText,
  matchFooter,
  matchIntro,
  nothingOpen,
  packMessages,
  paused,
  watching,
} from "./reply.ts";
import {
  addTurn,
  clearSent,
  ensureUser,
  markSent,
  readBadge,
  recentSentIds,
  saveBadge,
  saveProfile,
  sentIds,
  setCadence,
  setChat,
  setStatus,
  touchWatch,
  type AppDb,
  type StoredUser,
} from "./store.ts";
import type { BadgeSnapshot, Profile, Tender, TenderSource } from "./types.ts";

export interface BrainResult {
  replies: string[];
  badge: MindResult["badge"];
}

export interface BrainDeps {
  db: AppDb;
  source: TenderSource;
  config: AppConfig;
  env?: Record<string, string | undefined>;
  now?: () => Date;
}

function asOf(deps: BrainDeps): string {
  if (deps.config.asOf) return deps.config.asOf;
  return (deps.now ? deps.now() : new Date()).toISOString().slice(0, 10);
}

function stamp(deps: BrainDeps): string {
  return (deps.now ? deps.now() : new Date()).toISOString();
}

function commandOf(text: string): string {
  const first = text.trim().split(/\s+/)[0]?.replace(/[^a-z]/gi, "").toUpperCase() || "";
  if (first === "DAUGIAU") return "MORE";
  return ["START", "STOP", "MORE", "CHANGE", "HELP", "DAILY", "NOW"].includes(first) ? first : "";
}

function restAfter(text: string, command: string): string {
  return text.replace(new RegExp(`^\\s*${command}\\b[:\\s-]*`, "i"), "").trim();
}

export function parseCadence(text: string): { cadence: "daily" | "instant"; hour?: number } | null {
  const normalized = text.trim().toLowerCase().replace(/\s+/g, " ").replace(/^daily at /, "daily ");
  if (/^(now|asap|instant|immediately|right away)$/.test(normalized)) return { cadence: "instant" };
  if (normalized === "daily") return { cadence: "daily", hour: 8 };
  const match = normalized.match(/^(?:daily\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
  if (!match) return null;
  let hour = Number(match[1]);
  const suffix = match[3];
  if (suffix === "pm" && hour < 12) hour += 12;
  if (suffix === "am" && hour === 12) hour = 0;
  if (hour > 23) return null;
  return { cadence: "daily", hour };
}

function profileFrom(parsed: ParsedProfile, previous: Profile | null, tz: string): Profile {
  return {
    summary: parsed.summary,
    keywords: parsed.keywords,
    cpv: parsed.cpv,
    naics: parsed.naics,
    coverage: parsed.coverage,
    cadence: previous?.cadence || "daily",
    digestHour: previous?.digestHour ?? 8,
    digestTz: previous?.digestTz || tz,
  };
}

/** Words written with a capital inside the sentence are usually places. Their stems must not become search words. */
function placeStems(userText: string): Set<string> {
  const stems = new Set<string>();
  const words = userText.split(/\s+/).slice(1);
  for (const word of words) {
    const clean = word.replace(/[^\p{L}]/gu, "");
    if (clean.length >= 4 && /^\p{Lu}/u.test(clean)) stems.add(clean.toLowerCase().slice(0, 5));
  }
  return stems;
}

function mergeParsed(parsed: ParsedProfile, intent: MindResult["intent"], userText: string): ParsedProfile {
  if (!intent) return parsed;
  let summary = parsed.summary;
  let keywords = [...parsed.keywords];
  let cpv = [...parsed.cpv];
  let naics = [...parsed.naics];
  if (!parsed.hasTrade) {
    // The parser knows no trade in this text. Trust the model only for a real trade, and never for places or greetings.
    const stems = placeStems(userText);
    const modelTrade = intent.trade;
    if (modelTrade) {
      const fromTrade = parseProfile(modelTrade);
      summary = tidySummary(modelTrade.toLowerCase());
      const extra = [...fromTrade.keywords];
      for (const word of [...modelTrade.toLowerCase().split(/[^a-z0-9]+/), ...intent.keywords]) {
        const clean = word.trim().toLowerCase();
        if (clean.length > 3 && !isPlaceWord(clean) && !stems.has(clean.slice(0, 5))) extra.push(clean);
      }
      keywords = [...new Set(extra)];
      cpv = fromTrade.cpv;
      naics = fromTrade.naics;
    } else {
      keywords = [];
      cpv = [];
      naics = [];
    }
  }
  const coverage = parsed.coverage.length ? parsed.coverage : intent.coverage;
  return {
    ...parsed,
    summary,
    keywords,
    cpv,
    naics,
    coverage,
    needsRegion: coverage.length === 0,
    needsWork: keywords.length === 0 && cpv.length === 0 && naics.length === 0,
  };
}

function listSafe(deps: BrainDeps): Tender[] {
  try {
    return deps.source.listOpen(asOf(deps));
  } catch (error) {
    console.error("tender source failed", error instanceof Error ? error.name : "error");
    return [];
  }
}

/**
 * Deterministic reply. The model never rewrites command replies: it once invented a trade ("IT projects")
 * and a count ("3 open matches") that the data did not back. The last live badge is kept as is.
 */
function plain(deps: BrainDeps, replies: string[]): BrainResult {
  return { replies: replies.filter((part) => part.trim()), badge: readBadge(deps.db) };
}

export async function handleIncoming(
  deps: BrainDeps,
  input: { sender: string; text: string; chatId?: string | null; channel?: "linq" | "web" }
): Promise<BrainResult> {
  const sender = input.sender.trim();
  const text = input.text.trim();
  const phone = input.channel === "web" ? null : sender;
  const user = ensureUser(deps.db, sender, phone, deps.config.digestTz);
  if (input.chatId) setChat(deps.db, user.id, input.chatId);
  addTurn(deps.db, user.id, "in", text || "(empty)");
  const result = await route(deps, user, text);
  for (const reply of result.replies) addTurn(deps.db, user.id, "out", reply);
  saveBadge(deps.db, result.badge);
  return result;
}

const ONE_SHOT = new Set(["HELP", "STOP", "MORE", "NOW", "DAILY"]);

/** A command only counts when the whole message is short, so "more tenders in Poland?" is a question, not MORE. */
function commandFor(text: string): string {
  const command = commandOf(text);
  if (!command) return "";
  if (command === "START" || command === "CHANGE") return command;
  return ONE_SHOT.has(command) && text.trim().split(/\s+/).length <= 3 ? command : "";
}

async function route(deps: BrainDeps, user: StoredUser, text: string): Promise<BrainResult> {
  const command = commandFor(text);
  if (!text) return plain(deps, [askWork()]);
  if (command === "HELP") return plain(deps, [helpText()]);
  if (command === "STOP") {
    setStatus(deps.db, user.id, "stopped");
    return plain(deps, [paused()]);
  }

  const cadence = parseCadence(text);
  if (user.status === "active" && user.profile && (command === "NOW" || command === "DAILY" || (cadence && command !== "START"))) {
    const next = cadence || (command === "NOW" ? { cadence: "instant" as const } : { cadence: "daily" as const, hour: 8 });
    const hour = next.hour ?? user.profile.digestHour;
    setCadence(deps.db, user.id, next.cadence, hour);
    return plain(deps, [cadenceNote(next.cadence, hour)]);
  }

  if (command === "MORE" && user.status === "need_region" && user.profile) return plain(deps, [askRegionAgain(user.profile.summary)]);
  if (command === "MORE") {
    const more = await showMore(deps, user);
    return { replies: more.replies, badge: more.badge || readBadge(deps.db) };
  }

  const restart = command === "START" || command === "CHANGE";
  if (!restart && user.status === "stopped") return plain(deps, [stoppedNote()]);
  if (!restart && isSmallTalk(text)) {
    if (user.status === "active" && user.profile) return plain(deps, [smallTalk(user.profile.summary, user.profile.coverage)]);
    if (user.status === "need_region" && user.profile) return plain(deps, [askRegionAgain(user.profile.summary)]);
    return plain(deps, [/\p{L}/u.test(text) ? greeting() : askWork()]);
  }

  const settingUp = restart || user.status === "need_profile" || user.status === "need_region" || user.status === "stopped";
  if (settingUp) return setup(deps, user, text, command);
  if (user.status === "active" && user.profile) return ask(deps, user, text);
  return plain(deps, [greeting()]);
}

function hasSearch(profile: Profile | null): profile is Profile {
  return !!profile && profile.coverage.length > 0 && (profile.keywords.length > 0 || profile.cpv.length > 0 || profile.naics.length > 0);
}

const strongCache = new WeakMap<object, Map<string, { at: number; list: Tender[] }>>();
const STRONG_TTL_MS = 10 * 60 * 1000;

/**
 * Every open tender that is actually about the user's work, best first, duplicates merged.
 * Candidates come from the keyword and code scoring. Ones that matched only in the description or by code
 * get a second opinion from Nebius; if it is slow or down they stay, because they already passed the scoring.
 */
async function strongMatches(deps: BrainDeps, profile: Profile): Promise<{ list: Tender[]; badge: BadgeSnapshot | null }> {
  const key = [asOf(deps), profile.summary, profile.keywords.join(","), profile.cpv.join(","), profile.naics.join(","), JSON.stringify(profile.coverage)].join("|");
  let bucket = strongCache.get(deps.source);
  if (!bucket) {
    bucket = new Map();
    strongCache.set(deps.source, bucket);
  }
  const cached = bucket.get(key);
  if (cached && Date.now() - cached.at < STRONG_TTL_MS) return { list: cached.list, badge: null };
  const ranked = rankTenders(listSafe(deps), profile, { asOf: asOf(deps), limit: MATCH_CAP });
  const titled = ranked.filter((tender) => isTitleMatch(tender, profile));
  const weak = ranked.filter((tender) => !isTitleMatch(tender, profile));
  let list = ranked;
  let badge: BadgeSnapshot | null = null;
  // With plenty of notices that name the work in the title, ones that only mention it in passing are noise.
  if (titled.length >= 8) list = titled;
  else if (weak.length > 0) {
    const verdict = await judgeRelevance(
      deps.env || process.env,
      profile.summary,
      coverageLabel(profile.coverage),
      weak.map((tender) => ({ title: tender.title, buyer: tender.buyer }))
    );
    if (verdict.badge.mode === "live") badge = verdict.badge;
    if (verdict.keep) {
      const kept = new Set(verdict.keep.map((position) => weak[position - 1].id));
      list = ranked.filter((tender) => isTitleMatch(tender, profile) || kept.has(tender.id));
    }
  }
  bucket.set(key, { at: Date.now(), list });
  return { list, badge };
}

interface Listing {
  replies: string[];
  badge: BadgeSnapshot | null;
}

/** The matches the user was last sent that are still open, in the order they were sent. */
async function showCurrent(deps: BrainDeps, user: StoredUser): Promise<Listing> {
  const profile = user.profile;
  if (!hasSearch(profile)) return { replies: [askWork()], badge: null };
  const strong = await strongMatches(deps, profile);
  const byId = new Map(listSafe(deps).map((tender) => [tender.id, tender]));
  let hits = recentSentIds(deps.db, user.id, 3)
    .map((id) => byId.get(id))
    .filter((tender): tender is Tender => !!tender && tender.deadline >= asOf(deps));
  if (!hits.length) {
    hits = strong.list.slice(0, 3);
    markSent(deps.db, user.id, hits.map((tender) => tender.id));
  }
  if (!hits.length) return { replies: [emptyReply(deps, profile)], badge: strong.badge };
  return { replies: packMessages(currentIntro(profile.summary, profile.coverage, hits.length), hits, "MORE for more. STOP pauses."), badge: strong.badge };
}

/** The next three unseen strong matches. With none left it says so once and does not repeat old items. */
async function showMore(deps: BrainDeps, user: StoredUser): Promise<Listing> {
  if (user.status === "stopped") return { replies: [paused()], badge: null };
  const profile = user.profile;
  if (!hasSearch(profile)) return { replies: [askWork()], badge: null };
  const strong = await strongMatches(deps, profile);
  const total = strong.list.length;
  if (total === 0) return { replies: [emptyReply(deps, profile)], badge: strong.badge };
  const sent = new Set(sentIds(deps.db, user.id));
  const unseen = strong.list.filter((tender) => !sent.has(tender.id));
  if (!unseen.length) return { replies: [allSeen(profile.summary, profile.coverage, total)], badge: strong.badge };
  const hits = unseen.slice(0, 3);
  markSent(deps.db, user.id, hits.map((tender) => tender.id));
  return {
    replies: packMessages(moreIntro(profile.summary, profile.coverage, hits.length), hits, matchFooter(unseen.length - hits.length, total)),
    badge: strong.badge,
  };
}

function guessAction(question: string): AskAction {
  const q = question.toLowerCase();
  if (/\b(more|older|old|earlier|other|another|else|next|further|previous|past|expired|closed)\b/.test(q)) return "show_more";
  if (/\b(these|those|this|that|current|sent|list|show|which)\b/.test(q)) return "show_current";
  return "answer";
}

/** The matches from the last batch the user was sent that are still open, in the order they were numbered. */
function currentBatch(deps: BrainDeps, user: StoredUser): Tender[] {
  const byId = new Map(listSafe(deps).map((tender) => [tender.id, tender]));
  return recentSentIds(deps.db, user.id, 3)
    .map((id) => byId.get(id))
    .filter((tender): tender is Tender => !!tender);
}

function ordinalIn(text: string): number | null {
  const named: Record<string, number> = { first: 1, second: 2, third: 3, "1st": 1, "2nd": 2, "3rd": 3 };
  const word = text.toLowerCase().match(/\b(first|second|third|1st|2nd|3rd)\b/);
  if (word) return named[word[1]];
  const digit = text.match(/#\s*(\d+)|\b(?:number|no\.?|item|match|tender|result|option|nr\.?)\s*#?\s*(\d+)/i);
  const found = digit ? digit[1] || digit[2] : null;
  return found ? Number(found) : null;
}

function valueText(tender: Tender): string {
  return tender.valueAmount != null && tender.valueAmount > 100 && tender.valueCurrency ? formatMoney(tender.valueAmount, tender.valueCurrency) : "value not listed";
}

/** Questions the data answers exactly. Returns null when the question needs the model. */
async function answerFromData(deps: BrainDeps, user: StoredUser, profile: Profile, text: string): Promise<Listing | null> {
  const batch = currentBatch(deps, user);
  const n = ordinalIn(text);
  const asksValue = /\b(worth|value|valued|cost|costs|budget|price|how much)\b/i.test(text);
  const asksDeadline = /\b(deadline|deadlines|due|closes?|closing|expires?|when)\b/i.test(text);
  if (batch.length && (asksValue || asksDeadline || n !== null)) {
    if (n !== null && (n < 1 || n > batch.length)) {
      return { replies: [`I have ${batch.length} current ${batch.length === 1 ? "match" : "matches"}, numbered 1 to ${batch.length}. MORE shows the next ones.`], badge: null };
    }
    const picks = n !== null ? [n] : batch.map((_, index) => index + 1);
    if (asksValue) {
      const lines = picks.map((i) => `${i}/${batch.length} ${valueText(batch[i - 1])} · ${clip(batch[i - 1].title, 60)}`);
      return { replies: [lines.join("\n")], badge: null };
    }
    if (asksDeadline) {
      const lines = picks.map((i) => `${i}/${batch.length} ${formatDeadline(batch[i - 1].deadline)} · ${clip(batch[i - 1].title, 60)}`);
      return { replies: [lines.join("\n")], badge: null };
    }
    const tender = batch[(n as number) - 1];
    const parts = [tenderLine(tender, n as number, batch.length)];
    const about = tender.description.replace(/\s+/g, " ").trim();
    if (about) parts.push(clip(about, 240));
    return { replies: [parts.join("\n\n")], badge: null };
  }
  const where = text.match(/^(?:any(?:thing)?|are there any|is there any|are there|do you have any|got any|have you got any)\b.*?\b(?:in|near|around|at)\s+(\p{L}[\p{L} .'-]{2,30}?)\s*[?!.]*$/iu);
  if (where) {
    const place = where[1].trim();
    const named = extractCoverage(place);
    const sameArea = named.some((item) => profile.coverage.some((own) => own.country === item.country || own.country === "EU"));
    if (named.length > 0 && !sameArea) {
      return { replies: [`That's a different area. Text CHANGE, then something like "${profile.summary} in ${place}".`], badge: null };
    }
    const stem = place.toLowerCase().slice(0, 5);
    const strong = await strongMatches(deps, profile);
    const found = strong.list.filter((tender) => `${tender.title} ${tender.buyer} ${tender.description}`.toLowerCase().includes(stem));
    if (!found.length) {
      return {
        replies: [`None of my ${strong.list.length} ${profile.summary} matches mention ${place}. Most notices only give a country, so I can't filter by city. MORE shows the rest.`],
        badge: strong.badge,
      };
    }
    const shown = found.slice(0, 3);
    return { replies: packMessages(`${found.length} for ${profile.summary} mentioning ${place}:`, shown, "MORE for more. STOP pauses."), badge: strong.badge };
  }
  return null;
}

async function ask(deps: BrainDeps, user: StoredUser, text: string): Promise<BrainResult> {
  const profile = user.profile as Profile;
  if (!hasSearch(profile)) return plain(deps, [askWork()]);
  const trimmed = text.trim();
  const words = trimmed.split(/\s+/).length;
  const isQuestion = /\?\s*$/.test(trimmed) || /^(what|how|why|when|where|who|which|can|could|do|does|is|are|any|show|tell|list|got|have)\b/i.test(trimmed);
  if (!isQuestion && guessAction(trimmed) === "answer") {
    const parsed = parseProfile(trimmed);
    // "construction Texas" mid-chat is a new search. A bare place keeps the work and moves the area.
    if (parsed.coverage.length && words >= 2 && (parsed.hasTrade || parsed.keywords.length > 0)) return setup(deps, user, text, "CHANGE");
    if (parsed.coverage.length && !parsed.hasTrade && words <= 3) {
      return deliverFirst(deps, user, { ...profile, coverage: parsed.coverage }, readBadge(deps.db));
    }
  }
  if (!hasCoverage(listSafe(deps), profile.coverage)) return plain(deps, [noCoverage(profile.coverage)]);
  const exact = await answerFromData(deps, user, profile, trimmed);
  if (exact) return { replies: exact.replies, badge: exact.badge || readBadge(deps.db) };

  const sentSet = new Set(sentIds(deps.db, user.id));
  const strong = await strongMatches(deps, profile);
  const unseen = strong.list.filter((tender) => !sentSet.has(tender.id)).length;
  const items = currentBatch(deps, user).map(
    (tender, index) => `${index + 1}. ${clip(tender.title, 100)} | ${clip(tender.buyer, 40)} | ${valueText(tender)} | due ${tender.deadline}`
  );
  const mind = await askNebius(deps.env || process.env, text, {
    summary: profile.summary,
    where: coverageLabel(profile.coverage),
    sent: sentSet.size,
    unseen,
    items,
  });
  const action: AskAction = mind.action || guessAction(text);
  if (action === "answer") {
    const lead = mind.text ? mind.text.slice(0, 320) : watching(profile.summary, profile.coverage);
    return { replies: [lead], badge: mind.badge };
  }
  // The tenders are listed from the data. The model's own sentence is not used here: it described them wrongly.
  const listing = action === "show_more" ? await showMore(deps, user) : await showCurrent(deps, user);
  const lead = /\b(old|older|earlier|expired|closed|past|previous)\b/i.test(text) ? [EXPIRED_NOTE] : [];
  return { replies: [...lead, ...listing.replies], badge: mind.badge };
}

function emptyProfile(user: StoredUser, tz: string, coverage: Profile["coverage"] = []): Profile {
  return {
    summary: "",
    keywords: [],
    cpv: [],
    naics: [],
    coverage,
    cadence: user.profile?.cadence || "daily",
    digestHour: user.profile?.digestHour ?? 8,
    digestTz: user.profile?.digestTz || tz,
  };
}

async function setup(deps: BrainDeps, user: StoredUser, text: string, command: string): Promise<BrainResult> {
  const restart = command === "START" || command === "CHANGE";
  const body = restart ? restAfter(text, command) : text;
  if (restart) clearSent(deps.db, user.id);
  if (restart && !body) {
    saveProfile(deps.db, user.id, emptyProfile(user, deps.config.digestTz), null);
    setStatus(deps.db, user.id, "need_profile");
    return plain(deps, [command === "CHANGE" ? changePrompt() : greeting()]);
  }

  let parsed = parseProfile(body);
  const saved = user.profile;
  // Slot filling: once a question has been asked, the next answer fills that slot and never overwrites the other one.
  const savedWork = !!saved && (saved.keywords.length > 0 || saved.cpv.length > 0 || saved.naics.length > 0);
  const fillRegion = !restart && user.status === "need_region" && savedWork && !parsed.hasTrade;
  if (fillRegion && saved) {
    parsed = {
      hasTrade: true,
      summary: saved.summary,
      keywords: saved.keywords,
      cpv: saved.cpv,
      naics: saved.naics,
      coverage: parsed.coverage,
      needsRegion: parsed.coverage.length === 0,
      needsWork: false,
    };
  } else if (!restart && user.status === "need_profile" && saved && saved.coverage.length > 0 && parsed.coverage.length === 0) {
    parsed = { ...parsed, coverage: saved.coverage, needsRegion: false };
  }

  const hint = parsed.needsWork ? askWork() : parsed.needsRegion ? askRegion(parsed.summary) : "";
  const mind = await consultNebius(deps.env || process.env, body, hint);
  if (fillRegion) {
    const coverage = parsed.coverage.length ? parsed.coverage : mind.intent?.coverage || [];
    parsed = { ...parsed, coverage, needsRegion: coverage.length === 0 };
  } else {
    parsed = mergeParsed(parsed, mind.intent, body);
  }

  if (parsed.needsWork) {
    saveProfile(deps.db, user.id, emptyProfile(user, deps.config.digestTz, parsed.coverage), null);
    setStatus(deps.db, user.id, "need_profile");
    const askText = parsed.coverage.length ? askWorkIn(parsed.coverage) : askWork();
    return { replies: [askText], badge: mind.badge };
  }
  if (parsed.needsRegion) {
    saveProfile(deps.db, user.id, profileFrom(parsed, user.profile, deps.config.digestTz), null);
    setStatus(deps.db, user.id, "need_region");
    return { replies: [fillRegion ? askRegionAgain(parsed.summary) : askRegion(parsed.summary)], badge: mind.badge };
  }

  const profile = profileFrom(parsed, user.profile, deps.config.digestTz);
  return deliverFirst(deps, user, profile, mind.badge);
}

/** Saves a finished search, marks it active and sends the first matches. */
async function deliverFirst(deps: BrainDeps, user: StoredUser, profile: Profile, fallbackBadge: BadgeSnapshot): Promise<BrainResult> {
  clearSent(deps.db, user.id);
  saveProfile(deps.db, user.id, profile, stamp(deps));
  setStatus(deps.db, user.id, "active");
  const strong = await strongMatches(deps, profile);
  const total = strong.list.length;
  const hits = strong.list.slice(0, 3);
  markSent(deps.db, user.id, hits.map((tender) => tender.id));
  const badge = strong.badge || fallbackBadge;
  if (!total) return { replies: [emptyReply(deps, profile)], badge };
  return {
    replies: packMessages(matchIntro(profile.summary, profile.coverage, hits.length, total), hits, stateNote(profile) + matchFooter(total - hits.length, total)),
    badge,
  };
}

/** US notices carry no state, so a state search is US-wide with the notices that name the state first. */
function stateNote(profile: Profile): string {
  const place = profile.coverage.find((item) => (item.country === "US" || item.country === "GB") && item.region);
  if (!place) return "";
  const kind = place.country === "US" ? "state" : "place";
  return `Notices rarely name a ${kind}, so this covers all of ${countryName(place.country)}, with ${place.region} ones first.\n`;
}

function emptyReply(deps: BrainDeps, profile: Profile): string {
  return hasCoverage(listSafe(deps), profile.coverage) ? nothingOpen(profile.summary, profile.coverage) : noCoverage(profile.coverage);
}

export async function deliverNewMatches(deps: BrainDeps, user: StoredUser, publishedAfter: string | null): Promise<string[]> {
  if (!user.profile || !user.phone) return [];
  const hits = rankTenders(listSafe(deps), user.profile, {
    asOf: asOf(deps),
    limit: 3,
    excludeIds: sentIds(deps.db, user.id),
    publishedAfter,
  });
  if (!hits.length) return [];
  markSent(deps.db, user.id, hits.map((tender) => tender.id));
  touchWatch(deps.db, user.id, stamp(deps));
  const replies = packMessages(
    digestIntro(user.profile.summary, user.profile.coverage, hits.length),
    hits,
    "MORE for more. STOP pauses."
  );
  for (const reply of replies) addTurn(deps.db, user.id, "out", reply);
  return replies;
}
