import type { AppConfig } from "./config.ts";
import { coverageLabel, isPlaceWord, parseProfile, rankTenders, tidySummary, type ParsedProfile } from "./match.ts";
import { askNebius, consultNebius, type AskAction, type MindResult } from "./mind.ts";
import {
  askRegion,
  askRegionAgain,
  askWork,
  askWorkIn,
  cadenceNote,
  currentIntro,
  digestIntro,
  EXPIRED_NOTE,
  greeting,
  helpText,
  matchFooter,
  matchIntro,
  nothingOpen,
  packMessages,
  paused,
  restartIntro,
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
import type { Profile, Tender, TenderSource } from "./types.ts";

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

function mergeParsed(parsed: ParsedProfile, intent: MindResult["intent"]): ParsedProfile {
  if (!intent) return parsed;
  const extra = intent.keywords.filter((word) => word.length > 3 && !isPlaceWord(word));
  let summary = parsed.summary;
  const tradeWords: string[] = [];
  const modelTrade = intent.trade;
  if (!parsed.hasTrade && modelTrade) {
    summary = tidySummary(modelTrade.toLowerCase());
    const fromTrade = parseProfile(modelTrade);
    tradeWords.push(...fromTrade.keywords);
    intent = { ...intent, cpv: [...intent.cpv, ...fromTrade.cpv], naics: [...intent.naics, ...fromTrade.naics] };
    for (const word of modelTrade.toLowerCase().split(/[^a-z0-9]+/)) {
      if (word.length > 2 && !isPlaceWord(word)) tradeWords.push(word);
    }
  }
  const keywords = [...new Set([...parsed.keywords, ...tradeWords, ...extra])];
  const cpv = [...new Set([...parsed.cpv, ...intent.cpv])];
  const naics = [...new Set([...parsed.naics, ...intent.naics])];
  const coverage = parsed.coverage.length ? parsed.coverage : intent.coverage;
  return {
    ...parsed,
    summary,
    keywords,
    cpv,
    naics,
    coverage,
    needsRegion: coverage.length === 0,
    needsWork: keywords.length === 0 && cpv.length === 0,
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

  if (command === "MORE") return plain(deps, showMore(deps, user));

  const settingUp =
    command === "START" ||
    command === "CHANGE" ||
    user.status === "need_profile" ||
    user.status === "need_region" ||
    user.status === "stopped";
  if (settingUp) return setup(deps, user, text, command);
  if (user.status === "active" && user.profile) return ask(deps, user, text);
  return plain(deps, [greeting()]);
}

function hasSearch(profile: Profile | null): profile is Profile {
  return !!profile && profile.coverage.length > 0 && (profile.keywords.length > 0 || profile.cpv.length > 0 || profile.naics.length > 0);
}

/** The matches the user was last sent that are still open, in the order they were sent. */
function showCurrent(deps: BrainDeps, user: StoredUser): string[] {
  const profile = user.profile;
  if (!hasSearch(profile)) return [askWork()];
  const open = listSafe(deps);
  const byId = new Map(open.map((tender) => [tender.id, tender]));
  let hits = recentSentIds(deps.db, user.id, 3)
    .map((id) => byId.get(id))
    .filter((tender): tender is Tender => !!tender && tender.deadline >= asOf(deps));
  if (!hits.length) {
    hits = rankTenders(open, profile, { asOf: asOf(deps), limit: 3 });
    markSent(deps.db, user.id, hits.map((tender) => tender.id));
  }
  if (!hits.length) return [nothingOpen(profile.summary, profile.coverage)];
  return packMessages(currentIntro(profile.summary, profile.coverage, hits.length), hits, "MORE for more. STOP pauses.");
}

/** Next three unseen open matches. With none unseen, start again from the top so MORE never dead-ends. */
function showMore(deps: BrainDeps, user: StoredUser): string[] {
  if (user.status === "stopped") return [paused()];
  const profile = user.profile;
  if (!hasSearch(profile)) return [askWork()];
  const open = listSafe(deps);
  const exclude = sentIds(deps.db, user.id);
  let hits = rankTenders(open, profile, { asOf: asOf(deps), limit: 3, excludeIds: exclude });
  let intro = "";
  if (!hits.length) {
    hits = rankTenders(open, profile, { asOf: asOf(deps), limit: 3 });
    if (!hits.length) return [nothingOpen(profile.summary, profile.coverage)];
    clearSent(deps.db, user.id);
    intro = restartIntro(profile.summary, profile.coverage, hits.length);
  } else {
    intro = matchIntro(profile.summary, profile.coverage, hits.length);
  }
  markSent(deps.db, user.id, hits.map((tender) => tender.id));
  const remaining = rankTenders(open, profile, {
    asOf: asOf(deps),
    limit: 1,
    excludeIds: sentIds(deps.db, user.id),
  });
  return packMessages(intro, hits, matchFooter(remaining.length === 0));
}

function guessAction(question: string): AskAction {
  const q = question.toLowerCase();
  if (/\b(more|older|old|earlier|other|another|else|next|further|previous|past|expired|closed)\b/.test(q)) return "show_more";
  if (/\b(these|those|this|that|current|sent|list|show|which|what)\b/.test(q)) return "show_current";
  return "answer";
}

async function ask(deps: BrainDeps, user: StoredUser, text: string): Promise<BrainResult> {
  const profile = user.profile as Profile;
  if (!hasSearch(profile)) return plain(deps, [askWork()]);
  const open = listSafe(deps);
  const unseen = rankTenders(open, profile, { asOf: asOf(deps), limit: 50, excludeIds: sentIds(deps.db, user.id) }).length;
  const mind = await askNebius(deps.env || process.env, text, {
    summary: profile.summary,
    where: coverageLabel(profile.coverage),
    sent: sentIds(deps.db, user.id).length,
    unseen,
  });
  const action: AskAction = mind.action || guessAction(text);
  if (action === "answer") {
    const lead = mind.text ? mind.text.slice(0, 320) : watching(profile.summary, profile.coverage);
    return { replies: [lead], badge: mind.badge };
  }
  // The tenders are listed from the data. The model's own sentence is not used here: it described them wrongly.
  const list = action === "show_more" ? showMore(deps, user) : showCurrent(deps, user);
  const lead = /\b(old|older|earlier|expired|closed|past|previous)\b/i.test(text) ? [EXPIRED_NOTE] : [];
  return { replies: [...lead, ...list], badge: mind.badge };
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
    return plain(deps, [greeting()]);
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
    parsed = mergeParsed(parsed, mind.intent);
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
  saveProfile(deps.db, user.id, profile, stamp(deps));
  setStatus(deps.db, user.id, "active");
  const hits = rankTenders(listSafe(deps), profile, { asOf: asOf(deps), limit: 3 });
  markSent(deps.db, user.id, hits.map((tender) => tender.id));
  const intro = matchIntro(profile.summary, profile.coverage, hits.length);
  if (!hits.length) return { replies: [intro], badge: mind.badge };
  const moreLeft = rankTenders(listSafe(deps), profile, {
    asOf: asOf(deps),
    limit: 1,
    excludeIds: hits.map((tender) => tender.id),
  });
  return { replies: packMessages(intro, hits, matchFooter(moreLeft.length === 0)), badge: mind.badge };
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
