import { loadConfig } from "../src/config.ts";
import { handleIncoming } from "../src/brain.ts";
import { openDatabase } from "../src/store.ts";
import { createTenderSource } from "../src/tenders.ts";

delete process.env.NEBIUS_API_KEY;
delete process.env.NEBIUS_MODEL_ID;
delete process.env.LINQ_API_KEY;

const steps = ["START", "commercial cleaning, Texas", "MORE", "STOP"];
const config = loadConfig();
config.asOf = "2026-12-13";
config.scheduler = false;
const db = openDatabase(":memory:");
const source = createTenderSource(config);
const sender = "+15555550100";

const transcript: string[] = [];
for (const text of steps) {
  const result = await handleIncoming(
    { db, source, config, env: {} },
    { sender, text, channel: "linq", chatId: "chat-sim" }
  );
  transcript.push(`YOU: ${text}`);
  for (const reply of result.replies) transcript.push(`TENDERPING: ${reply}`);
  if (result.badge.label !== "offline fallback") {
    console.error(transcript.join("\n"));
    console.error("expected offline fallback with no Nebius key");
    process.exit(1);
  }
}

const joined = transcript.join("\n");
const profileReply = transcript.find((line) => line.startsWith("TENDERPING:") && /sam\.gov|find-tender|ted\.europa|tenders\.gov\.au/.test(line)) || "";
const failures: string[] = [];
if (!/what do you do/i.test(joined)) failures.push("START did not ask what they do");
if (!profileReply) failures.push("onboarding did not return a tender link");
if (!/cleaning|janitorial/i.test(profileReply)) failures.push("matches were not cleaning work");
if (/IT support for/i.test(profileReply)) failures.push("cleaning search returned an IT title");
const moreIndex = transcript.findIndex((line) => line === "YOU: MORE");
const moreReply = transcript.slice(moreIndex + 1).find((line) => line.startsWith("TENDERPING:")) || "";
if (!moreReply || moreReply === profileReply) failures.push("MORE did not return a new message");
if (!/paus/i.test(joined.split("YOU: STOP").pop() || "")) failures.push("STOP did not pause");

console.log(transcript.join("\n\n"));
if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("\nsimulation ok");
