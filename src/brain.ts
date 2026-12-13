import type { AppConfig } from "./config.ts";
import { isPlaceWord, parseProfile, rankTenders, tidySummary, type ParsedProfile } from "./match.ts";
import { consultNebius, type MindResult } from "./mind.ts";
import {
  askRegion,
  askRegionAgain,
  askWork,
  askWorkIn,
  cadenceNote,
  digestIntro,
  emptyMore,
  greeting,
  helpText,
  matchFooter,
  matchIntro,
  packMessages,
  paused,
  watching,
} from "./reply.ts";
import {
  addTurn,
  clearSent,
  ensureUser,
  markSent,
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

function acceptSentence(reply: string | null, draft: string): string {
  if (!reply) return draft;
  if (reply.length < 8 || reply.length > 220) return draft;
  if (/https?:\/\//i.test(reply)) return draft;
  return reply;
}

function listSafe(deps: BrainDeps): Tender[] {
  try {
    return deps.source.listOpen(asOf(deps));
  } catch (error) {
    console.error("tender source failed", error instanceof Error ? error.name : "error");
    return [];
  }
}

async function once(deps: BrainDeps, userText: string, replies: string[]): Promise<BrainResult> {
  const mind = await consultNebius(deps.env || process.env, userText, replies[0] || userText);
  const draft = replies[0] || "";
  const keepFacts = /https?:\/\//i.test(draft);
  let first = keepFacts ? draft : acceptSentence(mind.intent?.reply ?? null, draft);
  if (/paus/i.test(draft) && !/paus/i.test(first)) first = draft;
  const next = [first, ...replies.slice(1)].filter((part) => part.trim());
  return { replies: next, badge: mind.badge };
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

async function route(deps: BrainDeps, user: StoredUser, text: string): Promise<BrainResult> {
  const command = commandOf(text);
  if (!text) return once(deps, "hello", [askWork()]);
  if (command === "HELP") return once(deps, text, [helpText()]);
  if (command === "STOP") {
    setStatus(deps.db, user.id, "stopped");
    return once(deps, text, [paused()]);
  }

  const cadence = parseCadence(text);
  if (user.status === "active" && user.profile && (command === "NOW" || command === "DAILY" || (cadence && command !== "START"))) {
    const next = cadence || (command === "NOW" ? { cadence: "instant" as const } : { cadence: "daily" as const, hour: 8 });
    const hour = next.hour ?? user.profile.digestHour;
    setCadence(deps.db, user.id, next.cadence, hour);
    return once(deps, text, [cadenceNote(next.cadence, hour)]);
  }

  if (command === "MORE") return once(deps, text, more(deps, user));

  const settingUp =
    command === "START" ||
    command === "CHANGE" ||
    user.status === "need_profile" ||
    user.status === "need_region" ||
    user.status === "stopped";
  if (settingUp) return setup(deps, user, text, command);
  if (user.status === "active" && user.profile) return once(deps, text, [watching(user.profile.summary, user.profile.coverage)]);
  return once(deps, text, [greeting()]);
}

function more(deps: BrainDeps, user: StoredUser): string[] {
  if (user.status === "stopped") return [paused()];
  if (!user.profile || user.profile.coverage.length === 0 || (user.profile.keywords.length === 0 && user.profile.cpv.length === 0)) {
    return [askWork()];
  }
  const open = listSafe(deps);
  const exclude = sentIds(deps.db, user.id);
  const hits = rankTenders(open, user.profile, { asOf: asOf(deps), limit: 3, excludeIds: exclude });
  if (!hits.length) return [emptyMore(user.profile.summary, user.profile.coverage)];
  markSent(deps.db, user.id, hits.map((tender) => tender.id));
  const remaining = rankTenders(open, user.profile, {
    asOf: asOf(deps),
    limit: 1,
    excludeIds: [...exclude, ...hits.map((tender) => tender.id)],
  });
  return packMessages(matchIntro(user.profile.summary, user.profile.coverage, hits.length), hits, matchFooter(remaining.length === 0));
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
    return once(deps, text, [greeting()]);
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

  const hint = parsed.needsWork ? askWork() : parsed.needsRegion ? askRegion(parsed.summary) : matchIntro(parsed.summary, parsed.coverage, 3);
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
    const ask = parsed.coverage.length ? askWorkIn(parsed.coverage) : askWork();
    return { replies: [parsed.coverage.length ? ask : acceptSentence(mind.intent?.reply ?? null, ask)], badge: mind.badge };
  }
  if (parsed.needsRegion) {
    saveProfile(deps.db, user.id, profileFrom(parsed, user.profile, deps.config.digestTz), null);
    setStatus(deps.db, user.id, "need_region");
    const ask = fillRegion ? askRegionAgain(parsed.summary) : acceptSentence(mind.intent?.reply ?? null, askRegion(parsed.summary));
    return { replies: [ask], badge: mind.badge };
  }

  const profile = profileFrom(parsed, user.profile, deps.config.digestTz);
  saveProfile(deps.db, user.id, profile, stamp(deps));
  setStatus(deps.db, user.id, "active");
  const hits = rankTenders(listSafe(deps), profile, { asOf: asOf(deps), limit: 3 });
  markSent(deps.db, user.id, hits.map((tender) => tender.id));
  const intro = acceptSentence(mind.intent?.reply ?? null, matchIntro(profile.summary, profile.coverage, hits.length));
  if (!hits.length) return { replies: [intro, matchFooter(true)], badge: mind.badge };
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
  const result = await once(deps, `New matches for ${user.profile.summary}`, replies);
  for (const reply of result.replies) addTurn(deps.db, user.id, "out", reply);
  saveBadge(deps.db, result.badge);
  return result.replies;
}
