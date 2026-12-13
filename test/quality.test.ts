import assert from "node:assert/strict";
import test from "node:test";
import { handleIncoming } from "../src/brain.ts";
import { loadConfig } from "../src/config.ts";
import { dedupeTenders, fixTypos, isSmallTalk, parseProfile } from "../src/match.ts";
import { openDatabase } from "../src/store.ts";
import type { Tender, TenderSource } from "../src/types.ts";

function tender(id: string, title: string, over: Partial<Tender> = {}): Tender {
  return {
    id,
    title,
    buyer: "City council",
    description: "",
    valueAmount: null,
    valueCurrency: null,
    deadline: "2026-12-22",
    url: `https://example.com/${id}`,
    country: "GB",
    region: "nationwide",
    bloc: "GB",
    status: "open",
    source: "find-a-tender",
    cpv: [],
    naics: [],
    keywords: [],
    publishedAt: "2026-12-10",
    ...over,
  };
}

function chat(tenders: Tender[]) {
  const config = loadConfig();
  config.asOf = "2026-12-13";
  config.scheduler = false;
  const db = openDatabase(":memory:");
  const source: TenderSource = { name: "q", listOpen: () => tenders };
  const deps = { db, source, config, env: {} as Record<string, string | undefined> };
  return async (text: string) => (await handleIncoming(deps, { sender: "web:quality", text, channel: "web" })).replies.join("\n");
}

const CLEANING = [
  tender("c1", "Building Cleaning contract for Twyford Academies Trust", { buyer: "Twyford Trust", valueAmount: 900000, valueCurrency: "GBP" }),
  tender("c2", "Window Cleaning Services for Durham County Council premises", { buyer: "Durham", valueAmount: 50, valueCurrency: "GBP" }),
  tender("c3", "Kitchen extractor fan servicing", { buyer: "Saxon", description: "includes cleaning of ducts" }),
];

test("typos in trade and place words are repaired", () => {
  assert.equal(fixTypos("constrution texas"), "construction texas");
  assert.equal(parseProfile("constrution texas").hasTrade, true);
  assert.equal(fixTypos("cleaning"), "cleaning");
});

test("greetings, thanks and emoji carry no search", () => {
  for (const text of ["hi", "Thanks!", "ok", "😀", "???"]) assert.equal(isSmallTalk(text), true, text);
  assert.equal(isSmallTalk("cleaning UK"), false);
});

test("near-identical notices are merged even when the buyer differs", () => {
  const long = "CA18695 - Birmingham Metropolitan College Tender for Cleaning Services Contract";
  const merged = dedupeTenders([tender("a", long, { buyer: "ADB (UK) LIMITED" }), tender("b", long, { buyer: "BMet College" })]);
  assert.equal(merged.length, 1);
  assert.equal(dedupeTenders([tender("a", "Cleaning services"), tender("b", "Cleaning services", { buyer: "Other" })]).length, 2);
});

test("Lithuanian words and cities are understood", () => {
  const parsed = parseProfile("valymo paslaugos Vilniuje");
  assert.equal(parsed.hasTrade, true);
  assert.deepEqual(parsed.coverage, [{ country: "LT" }]);
});

test("value, deadline and number questions are answered from the data", async () => {
  const say = chat(CLEANING);
  await say("START");
  const first = await say("commercial cleaning UK");
  assert.match(first, /3 open matches/);
  assert.match(first, /Twyford/);
  assert.match(await say("how much are these worth?"), /1\/3 £900k/);
  assert.match(await say("what's the deadline on #2?"), /2\/3 due 22 Dec 2026/);
  assert.match(await say("tell me about #9"), /numbered 1 to 3/);
  assert.doesNotMatch(first, /£50/);
});

test("greetings do not restart or re-list, and a paused user is told so", async () => {
  const say = chat(CLEANING);
  await say("START");
  await say("commercial cleaning UK");
  assert.match(await say("thanks"), /I'm watching/);
  await say("STOP");
  assert.match(await say("hello?"), /paused/);
});

test("a country with no data says so instead of 'no matches'", async () => {
  const say = chat(CLEANING);
  await say("START");
  assert.match(await say("IT services Australia"), /don't carry tenders for Australia/);
});

test("a new search typed mid-chat switches the search", async () => {
  const say = chat([...CLEANING, tender("k1", "Road construction works", { country: "US", bloc: "US" })]);
  await say("START");
  await say("commercial cleaning UK");
  assert.match(await say("construction Texas"), /1 strong match for construction in Texas/);
});
