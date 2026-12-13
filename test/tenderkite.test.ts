import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { loadConfig } from "../src/config.ts";
import { TenderKiteSource } from "../src/tenders.ts";

test("placeholder schema reads the sample sqlite", () => {
  const source = new TenderKiteSource("fixtures/sample-tenders.sqlite", loadConfig().columns);
  const rows = source.listOpen("2026-12-13");
  assert.ok(rows.length > 100);
  assert.equal(typeof rows[0]?.title, "string");
  assert.ok(rows.every((row) => row.deadline >= "2026-12-13"));
});

test("a different TenderKite schema names the tables it found", () => {
  const dir = mkdtempSync(join(tmpdir(), "tenderping-"));
  const path = join(dir, "odd.db");
  const db = new DatabaseSync(path);
  db.exec("CREATE TABLE notices (foo TEXT)");
  db.close();
  const source = new TenderKiteSource(path, loadConfig().columns);
  assert.throws(() => source.listOpen("2026-12-13"), /notices/);
});
