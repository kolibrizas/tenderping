import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import { handleIncoming } from "../src/brain.ts";
import { loadConfig } from "../src/config.ts";
import { extractCoverage, parseProfile, rankTenders } from "../src/match.ts";
import { HOT_PATH_TIMEOUT_MS } from "../src/mind.ts";
import { getUser, openDatabase } from "../src/store.ts";
import type { Tender, TenderSource } from "../src/types.ts";

function tender(id: string, title: string, country: string, extra: Partial<Tender> = {}): Tender {
  const bloc = country === "US" || country === "GB" || country === "AU" ? country : "EU";
  return {
    id,
    title,
    buyer: "Buyer " + id,
    description: "",
    valueAmount: 1000,
    valueCurrency: "EUR",
    deadline: "2027-02-01",
    url: "https://example.org/" + id,
    country,
    region: bloc === "EU" ? "" : "nationwide",
    bloc,
    status: "open",
    source: bloc === "EU" ? "ted" : "sam.gov",
    cpv: [],
    naics: [],
    keywords: [],
    publishedAt: "2026-12-12",
    ...extra,
  };
}

const TENDERS: Tender[] = [
  tender("lt-1", "IT systems development for the ministry", "LT", { source: "cvpis", cpv: ["72000000"], keywords: ["it"] }),
  tender("lt-2", "Road cleaning services in Kaunas", "LT", { source: "cvpis", keywords: ["cleaning"] }),
  tender("de-1", "IT systems maintenance in Berlin", "DE", { cpv: ["72000000"], keywords: ["it"] }),
  tender("gb-1", "IT support for the council", "GB", { cpv: ["72000000"], keywords: ["it"] }),
  tender("us-1", "IT support services for the agency", "US", { naics: ["541512"], keywords: ["it"] }),
  tender("au-1", "IT support panel", "AU", { cpv: ["72000000"], keywords: ["it"] }),
];

const source: TenderSource = { name: "test", listOpen: () => TENDERS };

function setup(env: Record<string, string | undefined> = {}) {
  const config = loadConfig();
  config.asOf = "2026-12-13";
  config.scheduler = false;
  const db = openDatabase(":memory:");
  const deps = { db, source, config, env };
  const sender = "+15555550123";
  const say = async (text: string) => {
    const result = await handleIncoming(deps, { sender, text, channel: "linq", chatId: "chat-test" });
    return result.replies.join("\n");
  };
  return { db, say, sender };
}

test("the Lithuania loop from the first real iPhone test is fixed", async () => {
  const { say, db, sender } = setup();
  assert.match(await say("Start"), /What do you do/i);
  const first = await say("It projects Lithuania");
  assert.doesNotMatch(first, /Which countries or regions/);
  assert.match(first, /IT projects/);
  assert.match(first, /Lithuania/);
  assert.match(first, /example\.org\/lt-1/);
  assert.doesNotMatch(first, /example\.org\/(de|gb|us|au)-1/);
  assert.equal(getUser(db, sender)?.status, "active");
});

test("region answer fills the region slot and keeps the trade", async () => {
  const { say, db, sender } = setup();
  await say("START");
  const ask = await say("IT projects");
  assert.match(ask, /Which countries or regions/);
  assert.equal(getUser(db, sender)?.status, "need_region");
  const done = await say("Lithuania");
  assert.match(done, /IT projects/);
  assert.match(done, /example\.org\/lt-1/);
  const profile = getUser(db, sender)?.profile;
  assert.equal(profile?.summary, "IT projects");
  assert.deepEqual(profile?.coverage, [{ country: "LT" }]);
  assert.ok(!profile?.keywords.includes("lithuania"));
});

test("an unknown place re-asks for the region and never replaces the trade", async () => {
  const { say, db, sender } = setup();
  await say("START");
  await say("IT projects");
  const again = await say("Narnia");
  assert.match(again, /Which country or region/);
  assert.equal(getUser(db, sender)?.profile?.summary, "IT projects");
  assert.ok(!getUser(db, sender)?.profile?.keywords.includes("narnia"));
  assert.match(await say("LT"), /example\.org\/lt-1/);
});

test("a place sent first is remembered and the trade completes the profile", async () => {
  const { say } = setup();
  await say("START");
  const ask = await say("Lithuania");
  assert.match(ask, /What kind of work/);
  assert.match(await say("IT projects"), /example\.org\/lt-1/);
});

test("country names, codes and regions resolve to coverage", () => {
  assert.deepEqual(extractCoverage("Lithuania"), [{ country: "LT" }]);
  assert.deepEqual(extractCoverage("we work in LT"), [{ country: "LT" }]);
  assert.deepEqual(extractCoverage("UK"), [{ country: "GB" }]);
  assert.deepEqual(extractCoverage("Texas"), [{ country: "US", region: "Texas" }]);
  assert.deepEqual(extractCoverage("Australia"), [{ country: "AU" }]);
  assert.deepEqual(extractCoverage("EU"), [{ country: "EU" }]);
  assert.deepEqual(extractCoverage("Poland"), [{ country: "PL" }]);
  assert.deepEqual(extractCoverage("it is fine"), []);
  const parsed = parseProfile("It projects Lithuania");
  assert.equal(parsed.summary, "IT projects");
  assert.equal(parsed.needsRegion, false);
  assert.equal(parsed.needsWork, false);
});

test("country coverage returns only that country's tenders, and EU spans TED countries", () => {
  const ranked = (text: string) => rankTenders(TENDERS, parseProfile(text), { asOf: "2026-12-13", limit: 10 }).map((row) => row.id);
  assert.deepEqual(ranked("IT systems Lithuania"), ["lt-1"]);
  assert.deepEqual(ranked("IT support UK"), ["gb-1"]);
  assert.deepEqual(ranked("IT support US"), ["us-1"]);
  assert.deepEqual(ranked("IT support Australia"), ["au-1"]);
  assert.deepEqual(ranked("IT systems EU").sort(), ["de-1", "lt-1"]);
  assert.equal(TENDERS.find((row) => row.id === "lt-1")?.source, "cvpis");
});

test("Nebius gets a 6 second budget, and its trade and place skip the region question", async () => {
  assert.equal(HOT_PATH_TIMEOUT_MS, 6000);
  const mock = http.createServer(async (req, res) => {
    for await (const _chunk of req) void _chunk;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({
      model: "test/open-model",
      usage: { completion_tokens: 20 },
      choices: [{ message: { content: '{"trade":"IT projects","keywords":["it","vilnius"],"cpv":[],"naics":[],"coverage":[{"country":"LT"}],"reply":"Got it, IT projects in Lithuania."}' } }],
    }));
  });
  const port = await new Promise<number>((resolve) => mock.listen(0, "127.0.0.1", () => resolve((mock.address() as { port: number }).port)));
  try {
    const { say, db, sender } = setup({
      NEBIUS_API_KEY: "test-token",
      NEBIUS_MODEL_ID: "test/open-model",
      NEBIUS_BASE_URL: `http://127.0.0.1:${port}/v1`,
    });
    await say("START");
    const reply = await say("we make apps in Vilnius");
    assert.doesNotMatch(reply, /Which countries or regions/);
    assert.match(reply, /example\.org\/lt-1/);
    const profile = getUser(db, sender)?.profile;
    assert.equal(profile?.summary, "IT projects");
    assert.deepEqual(profile?.coverage, [{ country: "LT" }]);
    assert.ok(profile?.keywords.includes("projects") || profile?.keywords.includes("it"));
  } finally {
    mock.close();
  }
});
