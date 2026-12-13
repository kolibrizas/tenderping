import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import { handleIncoming } from "../src/brain.ts";
import { loadConfig } from "../src/config.ts";
import { getUser, openDatabase } from "../src/store.ts";
import type { Tender, TenderSource } from "../src/types.ts";

function web(id: string, title: string, country = "LT", url = ""): Tender {
  return {
    id,
    title,
    buyer: "Vilnius city municipality",
    description: "",
    valueAmount: null,
    valueCurrency: null,
    deadline: "2026-12-22",
    url: url || `https://ted.europa.eu/en/notice/-/detail/${id}`,
    country,
    region: "",
    bloc: "EU",
    status: "open",
    source: country === "LT" ? "cvpis" : "ted",
    cpv: ["72413000"],
    naics: [],
    keywords: [],
    publishedAt: "2026-12-12",
  };
}

const FIVE: Tender[] = [
  web("w1", "Website redesign for Vilnius municipality"),
  web("w2", "Website hosting and maintenance"),
  web("w3", "Web design and website development services"),
  web("w4", "Municipal websites accessibility audit"),
  web("w5", "New website for the tourism board"),
  web("de1", "Website for a German ministry", "DE"),
];

function setup(tenders: Tender[], env: Record<string, string | undefined> = {}) {
  const config = loadConfig();
  config.asOf = "2026-12-13";
  config.scheduler = false;
  const db = openDatabase(":memory:");
  const source: TenderSource = { name: "test", listOpen: () => tenders };
  const deps = { db, source, config, env };
  const say = async (text: string) => (await handleIncoming(deps, { sender: "+15555550177", text, channel: "linq", chatId: "c" })).replies;
  return { db, say };
}

async function mockNebius(answer: (prompt: string) => string) {
  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as { messages: Array<{ content: string }> };
    const prompt = body.messages[body.messages.length - 1]?.content || "";
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ model: "test/open-model", usage: { completion_tokens: 20 }, choices: [{ message: { content: answer(prompt) } }] }));
  });
  const port = await new Promise<number>((resolve) => server.listen(0, "127.0.0.1", () => resolve((server.address() as { port: number }).port)));
  return {
    env: { NEBIUS_API_KEY: "t", NEBIUS_MODEL_ID: "test/open-model", NEBIUS_BASE_URL: `http://127.0.0.1:${port}/v1` },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

test("the first matches are listed as real items with links, in at most 3 short texts", async () => {
  const { say } = setup(FIVE);
  await say("START");
  const replies = await say("Websites Lithuania");
  const all = replies.join("\n");
  assert.ok(replies.length >= 1 && replies.length <= 3);
  assert.match(all, /5 open matches for websites in Lithuania\. Top 3:/);
  for (const index of [1, 2, 3]) assert.match(all, new RegExp(`${index}/3 `));
  assert.equal((all.match(/https:\/\/ted\.europa\.eu\//g) || []).length, 3);
  assert.match(all, /due 22 Dec 2026/);
  assert.doesNotMatch(all, /example\.org\/de1|detail\/de1/);
  for (const reply of replies) assert.ok(reply.length <= 700, "message too long");
});

test("no matches means an honest empty reply, even if the model claims 3", async () => {
  const mock = await mockNebius(() => '{"trade":"websites","keywords":["websites"],"cpv":[],"naics":[],"coverage":[{"country":"LT"}],"reply":"3 open matches for websites in Lithuania."}');
  try {
    const { say } = setup([{ ...web("x", "Road salt supply"), cpv: ["14400000"] }], mock.env);
    await say("START");
    const all = (await say("Websites Lithuania")).join("\n");
    assert.doesNotMatch(all, /3 open matches/);
    assert.match(all, /No strong matches for websites in Lithuania/);
  } finally {
    await mock.close();
  }
});

test("MORE pages three at a time, then says once that it is all and does not repeat items", async () => {
  const { say } = setup(FIVE);
  await say("START");
  const first = (await say("Websites Lithuania")).join("\n");
  const second = (await say("More")).join("\n");
  assert.match(second, /2 more for websites in Lithuania/);
  const firstIds = first.match(/detail\/(\w+)/g) || [];
  const secondIds = second.match(/detail\/(\w+)/g) || [];
  assert.equal(firstIds.length, 3);
  assert.equal(secondIds.length, 2);
  assert.equal(new Set([...firstIds, ...secondIds]).size, 5);
  const third = (await say("more")).join("\n");
  assert.match(third, /That's all 5 matches for websites in Lithuania/);
  assert.equal((third.match(/detail\/(\w+)/g) || []).length, 0);
  assert.equal((await say("MORE")).join("\n"), third);
});

test("MORE never shows a stale trade from the model", async () => {
  const mock = await mockNebius(() => '{"action":"answer","text":"No new IT projects in Lithuania."}');
  try {
    const { say, db } = setup(FIVE, mock.env);
    await say("START");
    await say("Websites Lithuania");
    const more = (await say("MORE")).join("\n");
    assert.doesNotMatch(more, /IT projects/);
    assert.equal(getUser(db, "+15555550177")?.profile?.summary, "websites");
  } finally {
    await mock.close();
  }
});

test("free-text questions list tenders through the model, with the profile as context", async () => {
  let lastPrompt = "";
  const mock = await mockNebius((prompt) => {
    if (prompt.startsWith("PROFILE:")) {
      lastPrompt = prompt;
      return /old/i.test(prompt)
        ? '{"action":"show_more","text":"I only keep open tenders. Here are more open ones."}'
        : '{"action":"show_current","text":"Those are the 3 matches I sent."}';
    }
    return '{"trade":"websites","keywords":["websites"],"cpv":[],"naics":[],"coverage":[{"country":"LT"}]}';
  });
  try {
    const { say } = setup(FIVE, mock.env);
    await say("START");
    await say("Websites Lithuania");
    const current = await say("So what are these 3?");
    assert.match(lastPrompt, /PROFILE: websites in Lithuania/);
    assert.match(lastPrompt, /MATCHES ALREADY SENT: 3/);
    assert.match(current[0], /Your 3 current matches for websites in Lithuania/);
    assert.equal((current.join("\n").match(/detail\/(\w+)/g) || []).length, 3);
    const older = await say("What about old ones?");
    assert.match(older[0], /only keep open tenders/);
    assert.ok((older.join("\n").match(/detail\/(\w+)/g) || []).length >= 1);
  } finally {
    await mock.close();
  }
});

test("free-text questions still list tenders when Nebius is unavailable", async () => {
  const { say } = setup(FIVE);
  await say("START");
  await say("Websites Lithuania");
  const current = (await say("So what are these 3?")).join("\n");
  assert.equal((current.match(/detail\/(\w+)/g) || []).length, 3);
  assert.doesNotMatch(current, /I'm watching/);
  const older = (await say("What about old ones?")).join("\n");
  assert.match(older, /only keep open tenders/);
  assert.ok((older.match(/detail\/(\w+)/g) || []).length >= 1);
  const longer = (await say("more tenders in Lithuania please")).join("\n");
  assert.match(longer, /That's all 5 matches/);
});
