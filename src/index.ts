import { serve } from "@hono/node-server";
import { pathToFileURL } from "node:url";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { startScheduler } from "./scheduler.ts";
import { openDatabase } from "./store.ts";
import { createTenderSource } from "./tenders.ts";

function main(): void {
  const config = loadConfig();
  const db = openDatabase(config.appDbPath);
  const source = createTenderSource(config);
  const app = createApp({ config, db, source });
  serve({ fetch: app.fetch, port: config.port, hostname: "0.0.0.0" }, (info) => {
    console.log(`TenderPing listening on ${info.port}`);
  });
  if (config.scheduler) startScheduler({ config, db, source });
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) main();
