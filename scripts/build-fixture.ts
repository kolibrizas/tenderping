import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { buildSampleTenders } from "../src/sample-data.ts";

const tenders = buildSampleTenders();
if (tenders.length !== 200) {
  console.error(`expected 200 tenders, got ${tenders.length}`);
  process.exit(1);
}

mkdirSync("fixtures", { recursive: true });
writeFileSync("fixtures/sample-tenders.json", `${JSON.stringify(tenders, null, 2)}\n`);

const sqlitePath = "fixtures/sample-tenders.sqlite";
rmSync(sqlitePath, { force: true });
const db = new DatabaseSync(sqlitePath);
db.exec(`
  CREATE TABLE tenders (
    id TEXT PRIMARY KEY,
    title TEXT,
    buyer TEXT,
    summary TEXT,
    value_amount REAL,
    value_currency TEXT,
    deadline TEXT,
    url TEXT,
    country TEXT,
    region TEXT,
    bloc TEXT,
    status TEXT,
    source TEXT,
    cpv TEXT,
    naics TEXT,
    keywords TEXT,
    published_at TEXT
  );
`);
const insert = db.prepare(
  `INSERT INTO tenders (
    id, title, buyer, summary, value_amount, value_currency, deadline, url,
    country, region, bloc, status, source, cpv, naics, keywords, published_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
);
for (const tender of tenders) {
  insert.run(
    tender.id,
    tender.title,
    tender.buyer,
    tender.description,
    tender.valueAmount,
    tender.valueCurrency,
    tender.deadline,
    tender.url,
    tender.country,
    tender.region,
    tender.bloc,
    tender.status,
    tender.source,
    tender.cpv.join(","),
    tender.naics.join(","),
    tender.keywords.join(","),
    tender.publishedAt
  );
}
db.close();
console.log(`wrote ${tenders.length} sample tenders`);
