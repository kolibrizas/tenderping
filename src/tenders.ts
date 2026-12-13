import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type { ColumnMap } from "./config.ts";
import type { Tender, TenderSource } from "./types.ts";

function asList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value !== "string" || !value.trim()) return [];
  return value.split(/[,|]/).map((part) => part.trim()).filter(Boolean);
}

function asTender(row: Record<string, unknown>): Tender | null {
  if (typeof row.id !== "string" || typeof row.title !== "string") return null;
  const bloc = row.bloc === "US" || row.bloc === "GB" || row.bloc === "EU" || row.bloc === "AU" ? row.bloc : "US";
  const source =
    row.source === "sam.gov" ||
    row.source === "find-a-tender" ||
    row.source === "contracts-finder" ||
    row.source === "ted" ||
    row.source === "cvpis" ||
    row.source === "austender"
      ? row.source
      : "sam.gov";
  return {
    id: row.id,
    title: row.title,
    buyer: typeof row.buyer === "string" ? row.buyer : "Buyer not listed",
    description: typeof row.description === "string" ? row.description : "",
    valueAmount: typeof row.valueAmount === "number" ? row.valueAmount : null,
    valueCurrency: typeof row.valueCurrency === "string" ? row.valueCurrency : null,
    deadline: typeof row.deadline === "string" ? row.deadline : "2099-01-01",
    url: typeof row.url === "string" ? row.url : "",
    country: typeof row.country === "string" ? row.country : "",
    region: typeof row.region === "string" ? row.region : "",
    bloc,
    status: row.status === "closed" ? "closed" : "open",
    source,
    cpv: asList(row.cpv),
    naics: asList(row.naics),
    keywords: asList(row.keywords),
    publishedAt: typeof row.publishedAt === "string" ? row.publishedAt : "1970-01-01T00:00:00.000Z",
  };
}

export class SampleTenderSource implements TenderSource {
  readonly name = "sample";
  private cache: Tender[] | null = null;
  private readonly filePath: string;

  constructor(filePath: string) {
    this.filePath = filePath;
  }

  listOpen(asOf: string): Tender[] {
    if (!this.cache) {
      const parsed = JSON.parse(readFileSync(this.filePath, "utf8")) as unknown;
      if (!Array.isArray(parsed)) throw new Error("Sample tender file is not a list");
      this.cache = parsed.map((row) => asTender(row as Record<string, unknown>)).filter((row): row is Tender => !!row);
    }
    return this.cache.filter((tender) => tender.status === "open" && tender.deadline >= asOf);
  }
}

export class TenderKiteSource implements TenderSource {
  readonly name = "tenderkite";
  private db: DatabaseSync | null = null;
  private readonly filePath: string;
  private readonly columns: ColumnMap;
  private readonly limit: number;
  private cache: { asOf: string; at: number; rows: Tender[] } | null = null;
  private static readonly CACHE_MS = 10 * 60 * 1000;

  constructor(filePath: string, columns: ColumnMap, limit = 2000) {
    this.filePath = filePath;
    this.columns = columns;
    this.limit = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : 2000;
  }

  private connection(): DatabaseSync {
    if (!this.db) this.db = new DatabaseSync(this.filePath, { readOnly: true });
    return this.db;
  }

  listOpen(asOf: string): Tender[] {
    const now = Date.now();
    if (this.cache && this.cache.asOf === asOf && now - this.cache.at < TenderKiteSource.CACHE_MS) return this.cache.rows;
    const rows = this.query(asOf);
    this.cache = { asOf, at: now, rows };
    return rows;
  }

  private query(asOf: string): Tender[] {
    const db = this.connection();
    const c = this.columns;
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>;
    if (!tables.some((table) => table.name === c.table)) {
      const names = tables.map((table) => table.name).join(", ") || "(none)";
      throw new Error(`TenderKite table ${c.table} not found. Tables: ${names}`);
    }
    const info = db.prepare(`PRAGMA table_info(${c.table})`).all() as Array<{ name: string }>;
    const have = new Set(info.map((column) => column.name));
    const required = [c.id, c.title, c.deadline, c.status];
    const missing = required.filter((column) => !have.has(column));
    if (missing.length) {
      throw new Error(`TenderKite schema mismatch. Missing ${missing.join(", ")}. Columns: ${[...have].join(", ")}`);
    }
    const sql = `SELECT * FROM ${c.table} WHERE lower(${c.status}) IN ('open', 'active') AND (${c.deadline} IS NULL OR ${c.deadline} >= ?)${have.has(c.published) ? ` ORDER BY ${c.published} DESC` : ""} LIMIT ${this.limit}`;
    const rows = db.prepare(sql).all(asOf) as Array<Record<string, unknown>>;
    return rows.map((row) => this.mapRow(row)).filter((row): row is Tender => !!row);
  }

  private mapRow(row: Record<string, unknown>): Tender | null {
    const c = this.columns;
    const id = row[c.id];
    const title = row[c.title];
    if (typeof id !== "string" && typeof id !== "number") return null;
    if (typeof title !== "string") return null;
    const amount = row[c.value];
    const blocRaw = String(row[c.bloc] || "");
    const bloc = blocRaw === "US" || blocRaw === "GB" || blocRaw === "EU" || blocRaw === "AU" ? blocRaw : "US";
    const sourceRaw = String(row[c.source] || "");
    const source =
      sourceRaw === "sam.gov" ||
      sourceRaw === "find-a-tender" ||
      sourceRaw === "contracts-finder" ||
      sourceRaw === "ted" ||
      sourceRaw === "cvpis" ||
      sourceRaw === "austender"
        ? sourceRaw
        : "sam.gov";
    return {
      id: String(id),
      title,
      buyer: String(row[c.buyer] || "Buyer not listed"),
      description: String(row[c.summary] || ""),
      valueAmount: typeof amount === "number" ? amount : amount == null || amount === "" ? null : Number(amount),
      valueCurrency: row[c.currency] == null ? null : String(row[c.currency]),
      deadline: String(row[c.deadline] || "2099-01-01").slice(0, 10),
      url: String(row[c.url] || ""),
      country: String(row[c.country] || ""),
      region: String(row[c.region] || ""),
      bloc,
      status: "open",
      source,
      cpv: asList(row[c.cpv]),
      naics: asList(row[c.naics]),
      keywords: asList(row[c.keywords]),
      publishedAt: String(row[c.published] || "1970-01-01T00:00:00.000Z"),
    };
  }
}

export function createTenderSource(options: {
  tendersDbPath: string;
  samplePath: string;
  columns: ColumnMap;
  tenderLimit?: number;
}): TenderSource {
  if (options.tendersDbPath) return new TenderKiteSource(options.tendersDbPath, options.columns, options.tenderLimit);
  return new SampleTenderSource(options.samplePath);
}
