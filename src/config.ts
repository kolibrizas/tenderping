export interface ColumnMap {
  table: string;
  id: string;
  title: string;
  buyer: string;
  summary: string;
  value: string;
  currency: string;
  deadline: string;
  url: string;
  country: string;
  region: string;
  bloc: string;
  status: string;
  source: string;
  cpv: string;
  naics: string;
  keywords: string;
  published: string;
}

export interface AppConfig {
  port: number;
  appDbPath: string;
  samplePath: string;
  tendersDbPath: string;
  tenderLimit: number;
  columns: ColumnMap;
  linqApiKey: string;
  linqWebhookSecret: string;
  linqPhone: string;
  nebiusApiKey: string;
  nebiusModelId: string;
  nebiusBaseUrl: string;
  msProjectId: string;
  msIngestKey: string;
  cronSecret: string;
  digestTz: string;
  scheduler: boolean;
  trustProxy: boolean;
  brainRatePerMinute: number;
  asOf: string | null;
}

const PLACEHOLDERS = new Set([
  "",
  "your-nebius-api-key",
  "your-active-nebius-model-id",
  "changeme",
]);

function clean(value: string | undefined): string {
  const trimmed = (value || "").trim();
  return PLACEHOLDERS.has(trimmed) ? "" : trimmed;
}

function ident(value: string | undefined, fallback: string): string {
  const raw = (value || "").trim() || fallback;
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(raw)) {
    throw new Error(`Unsafe SQL identifier: ${raw}`);
  }
  return raw;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const port = Number(env.PORT || 3000);
  return {
    port: Number.isFinite(port) && port > 0 ? port : 3000,
    appDbPath: env.APP_DB_PATH || "data/app.db",
    samplePath: env.SAMPLE_TENDERS_PATH || "fixtures/sample-tenders.json",
    tendersDbPath: (env.TENDERS_DB_PATH || "").trim(),
    tenderLimit: Number(env.TENDER_LIMIT || 2000) || 2000,
    columns: {
      table: ident(env.TENDER_TABLE, "tenders"),
      id: ident(env.TENDER_COL_ID, "id"),
      title: ident(env.TENDER_COL_TITLE, "title"),
      buyer: ident(env.TENDER_COL_BUYER, "buyer"),
      summary: ident(env.TENDER_COL_SUMMARY, "summary"),
      value: ident(env.TENDER_COL_VALUE, "value_amount"),
      currency: ident(env.TENDER_COL_CURRENCY, "value_currency"),
      deadline: ident(env.TENDER_COL_DEADLINE, "deadline"),
      url: ident(env.TENDER_COL_URL, "url"),
      country: ident(env.TENDER_COL_COUNTRY, "country"),
      region: ident(env.TENDER_COL_REGION, "region"),
      bloc: ident(env.TENDER_COL_BLOC, "bloc"),
      status: ident(env.TENDER_COL_STATUS, "status"),
      source: ident(env.TENDER_COL_SOURCE, "source"),
      cpv: ident(env.TENDER_COL_CPV, "cpv"),
      naics: ident(env.TENDER_COL_NAICS, "naics"),
      keywords: ident(env.TENDER_COL_KEYWORDS, "keywords"),
      published: ident(env.TENDER_COL_PUBLISHED, "published_at"),
    },
    linqApiKey: clean(env.LINQ_API_KEY),
    linqWebhookSecret: clean(env.LINQ_WEBHOOK_SECRET),
    linqPhone: (env.LINQ_PHONE_NUMBER || "").trim(),
    nebiusApiKey: clean(env.NEBIUS_API_KEY),
    nebiusModelId: clean(env.NEBIUS_MODEL_ID),
    nebiusBaseUrl: (env.NEBIUS_BASE_URL || "").trim(),
    msProjectId: (env.MS_PROJECT_ID || "").trim(),
    msIngestKey: (env.MS_INGEST_KEY || "").trim(),
    cronSecret: (env.CRON_SECRET || "").trim(),
    digestTz: (env.DEFAULT_DIGEST_TZ || "UTC").trim() || "UTC",
    scheduler: env.DIGEST_SCHEDULER !== "0",
    trustProxy: env.TRUST_PROXY === "1",
    brainRatePerMinute: 20,
    asOf: null,
  };
}
