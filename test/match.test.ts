import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parseProfile, rankTenders } from "../src/match.ts";
import type { Tender } from "../src/types.ts";

const tenders = JSON.parse(readFileSync("fixtures/sample-tenders.json", "utf8")) as Tender[];

test("sample fixture has about 200 plausible notices", () => {
  assert.equal(tenders.length, 200);
  const sources = new Set(tenders.map((tender) => tender.source));
  assert.ok(sources.has("sam.gov"));
  assert.ok(sources.has("find-a-tender") || sources.has("contracts-finder"));
  assert.ok(sources.has("ted"));
  assert.ok(sources.has("austender"));
});

test("commercial cleaning in Texas ranks cleaning notices and skips IT", () => {
  const profile = parseProfile("commercial cleaning, Texas");
  assert.equal(profile.needsRegion, false);
  assert.ok(profile.keywords.includes("cleaning"));
  const hits = rankTenders(tenders, profile, { asOf: "2026-12-13", limit: 3 });
  assert.ok(hits.length >= 1);
  assert.ok(hits.every((tender) => tender.bloc === "US"));
  assert.ok(hits.every((tender) => tender.region === "Texas" || tender.region === "Nationwide"));
  assert.ok(hits.every((tender) => tender.keywords.includes("cleaning")));
  assert.ok(hits.every((tender) => tender.deadline >= "2026-12-13"));
});

test("IT services without a place asks for a region, then UK matches", () => {
  const partial = parseProfile("IT services");
  assert.equal(partial.needsRegion, true);
  const uk = parseProfile("UK");
  assert.equal(uk.coverage[0]?.country, "GB");
  const profile = { ...partial, coverage: uk.coverage, needsRegion: false };
  const hits = rankTenders(tenders, profile, { asOf: "2026-12-13", limit: 3 });
  assert.ok(hits.every((tender) => tender.bloc === "GB"));
  assert.ok(hits.every((tender) => tender.keywords.includes("it") || tender.cpv.some((code) => code.startsWith("72000"))));
});
