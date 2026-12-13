export interface Coverage {
  country: string;
  region?: string;
}

export interface Tender {
  id: string;
  title: string;
  buyer: string;
  description: string;
  valueAmount: number | null;
  valueCurrency: string | null;
  deadline: string;
  url: string;
  country: string;
  region: string;
  bloc: "US" | "GB" | "EU" | "AU";
  status: "open" | "closed";
  source: "sam.gov" | "find-a-tender" | "contracts-finder" | "ted" | "cvpis" | "austender";
  cpv: string[];
  naics: string[];
  keywords: string[];
  publishedAt: string;
}

export interface Profile {
  summary: string;
  keywords: string[];
  cpv: string[];
  naics: string[];
  coverage: Coverage[];
  cadence: "daily" | "instant";
  digestHour: number;
  digestTz: string;
}

export interface TenderSource {
  readonly name: string;
  listOpen(asOf: string): Tender[];
}

export interface BadgeSnapshot {
  mode: "live" | "offline";
  label: string;
  model: string | null;
  latencyMs: number | null;
  tokensPerSec: number | null;
}
