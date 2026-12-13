import { handleIncoming } from "../src/brain.ts";
import { loadConfig } from "../src/config.ts";
import { openDatabase } from "../src/store.ts";
import { createTenderSource } from "../src/tenders.ts";

const personas: Record<string, string[]> = {
  "1 Maria, UK cleaning, questions": ["start", "commercial cleaning UK", "how much are these worth?", "what's the deadline on #2?", "any in London?", "more", "more", "more", "what about old ones?"],
  "2 Jake, typos, Texas construction": ["Hi", "constrution texas", "construction in texas", "MORE"],
  "3 Ola, vague trade": ["START", "I fix roofs", "Texas", "more"],
  "4 Place first, Lithuania": ["START", "Lithuania", "IT services", "any in Vilnius?", "CHANGE", "websites Lithuania"],
  "5 Lithuanian input": ["START", "valymo paslaugos Vilniuje", "daugiau", "MORE"],
  "6 AU, CHANGE": ["START", "IT services Australia", "what are these?", "CHANGE", "plumbing Queensland", "STOP", "hello?", "START", "catering France"],
  "7 EU security Germany, repeated MORE": ["start", "security guards in Germany", "more", "more", "more", "more"],
  "8 Gibberish and emoji": ["asdfgh", "😀", "???", "hi", "help", "START", "😀 cleaning 🧹 in UK", "thanks!", "ok"],
  "13 Long sentence, Dublin": ["I run a small IT consultancy in Dublin and want public sector work", "tell me about #1", "what's the deadline on #5?", "Germany", "construction Texas", "what does this service do?"],
  "14 Mixed: lowercase place first": ["start", "london", "office cleaning", "is #2 still open?", "stop", "more", "start roofing in france"],
  "9 Sample: IT services Lithuania": ["START", "IT services Lithuania", "MORE"],
  "10 Sample: commercial cleaning UK": ["START", "commercial cleaning UK"],
  "11 Sample: construction Texas": ["START", "construction Texas"],
  "12 Sample: Websites Lithuania": ["START", "Websites Lithuania", "More"],
};
const only = process.argv[2];
const config = loadConfig();
config.scheduler = false;
const source = createTenderSource(config);
for (const [name, steps] of Object.entries(personas)) {
  if (only && !name.startsWith(only)) continue;
  const db = openDatabase(":memory:");
  const deps = { db, source, config, env: process.env as Record<string, string | undefined> };
  console.log("\n######## " + name);
  for (const text of steps) {
    const started = Date.now();
    const result = await handleIncoming(deps, { sender: "web:test-" + name.split(" ")[0], text, channel: "web" });
    console.log("YOU: " + text + "   [" + (Date.now() - started) + "ms]");
    for (const reply of result.replies) console.log("  BOT> " + reply.replace(/\n/g, "\n       "));
  }
}
