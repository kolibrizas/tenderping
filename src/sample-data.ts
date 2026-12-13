import type { Tender } from "./types.ts";

export interface Trade {
  id: string;
  phrases: string[];
  keywords: string[];
  cpv: string[];
  naics: string[];
  noun: string;
}

export const TRADES: Trade[] = [
  {
    id: "cleaning",
    phrases: ["commercial cleaning", "office cleaning", "janitorial", "custodial", "cleaning", "valymo paslaugos", "valymo", "valymas", "reinigung", "nettoyage"],
    // Stems in other languages (Lithuanian, German, French, Spanish, Polish) catch notices whose title is not English.
    keywords: ["cleaning", "janitorial", "custodial", "valym", "švaros", "reinigung", "nettoyage", "limpieza", "sprzątani"],
    cpv: ["90910000", "90911000", "90919000"],
    naics: ["561720"],
    noun: "Commercial cleaning",
  },
  {
    id: "it",
    phrases: ["it services", "it support", "managed it", "cyber security", "cybersecurity", "software", "ict", "helpdesk", "it projects", "it project", "it consulting", "it consultancy", "it consultant", "it consultants", "it solutions", "it systems", "it work", "it tenders", "it contracts", "information technology", "software development"],
    keywords: ["software", "cyber", "ict", "helpdesk", "it", "information system", "information technology", "informacin", "programin", "kompiuter"],
    cpv: ["72000000"],
    naics: ["541512"],
    noun: "IT services",
  },
  {
    id: "web",
    phrases: ["websites", "website", "web design", "web site", "web development", "web portal", "web app", "svetainės", "svetainių", "svetainė", "tinklalapis"],
    keywords: ["website", "web site", "web design", "web portal", "web development", "web page", "svetain", "tinklalap"],
    cpv: ["72413000", "72415000", "72420000", "72212224"],
    naics: ["541511", "518210"],
    noun: "Websites",
  },
  {
    id: "construction",
    phrases: ["construction", "building works", "refurbishment", "fit out", "fit-out", "statybos darbai", "statybos", "statyba"],
    keywords: ["construction", "refurbishment", "building works", "statyb", "bauarbeiten", "travaux de construction"],
    cpv: ["45000000"],
    naics: ["236220", "236210", "237310", "237110", "236118"],
    noun: "Building works",
  },
  {
    id: "security",
    phrases: ["security guarding", "manned guarding", "security services", "security", "apsaugos paslaugos", "apsauga", "sicherheitsdienst"],
    keywords: ["security", "guarding", "apsaug"],
    cpv: ["79710000"],
    naics: ["561612"],
    noun: "Security guarding",
  },
  {
    id: "medical",
    phrases: ["medical supplies", "medical equipment", "clinical supplies", "healthcare supplies"],
    keywords: ["medical", "clinical", "healthcare", "medicin"],
    cpv: ["33100000"],
    naics: ["339112"],
    noun: "Medical supplies",
  },
  {
    id: "landscaping",
    phrases: ["landscaping", "grounds maintenance", "gardening", "horticulture"],
    keywords: ["landscaping", "grounds maintenance", "horticulture", "želdyn"],
    cpv: ["77310000"],
    naics: ["561730"],
    noun: "Grounds maintenance",
  },
  {
    id: "transport",
    phrases: ["freight", "haulage", "courier", "transport services", "transport"],
    keywords: ["freight", "haulage", "transport"],
    cpv: ["60000000"],
    naics: ["484110"],
    noun: "Freight services",
  },
  {
    id: "catering",
    phrases: ["catering", "school meals", "canteen", "food service"],
    keywords: ["catering", "canteen", "meals"],
    cpv: ["55520000"],
    naics: ["722310"],
    noun: "Catering",
  },
  {
    id: "electrical",
    phrases: ["electrical installation", "electrical maintenance", "electrical", "electrician"],
    keywords: ["electrical", "electrician"],
    cpv: ["45310000"],
    naics: ["238210"],
    noun: "Electrical maintenance",
  },
  {
    id: "consulting",
    phrases: ["management consulting", "consultancy", "advisory services", "consulting"],
    keywords: ["consulting", "advisory"],
    cpv: ["79400000"],
    naics: ["541611"],
    noun: "Management consulting",
  },
];

interface Place {
  country: string;
  region: string;
  bloc: Tender["bloc"];
  source: Tender["source"];
  currency: string;
  buyers: string[];
}

const PLACES: Place[] = [
  {
    country: "US",
    region: "Texas",
    bloc: "US",
    source: "sam.gov",
    currency: "USD",
    buyers: [
      "Harris County Facilities",
      "City of Austin Purchasing",
      "Texas Facilities Commission",
      "Dallas ISD Procurement",
      "City of Houston General Services",
      "Travis County Purchasing",
    ],
  },
  {
    country: "US",
    region: "California",
    bloc: "US",
    source: "sam.gov",
    currency: "USD",
    buyers: ["City of San Jose Finance", "Los Angeles County ISD", "California Department of General Services"],
  },
  {
    country: "US",
    region: "New York",
    bloc: "US",
    source: "sam.gov",
    currency: "USD",
    buyers: ["NYC DCAS", "New York State OGS"],
  },
  {
    country: "US",
    region: "Florida",
    bloc: "US",
    source: "sam.gov",
    currency: "USD",
    buyers: ["City of Tampa Purchasing", "Miami-Dade Internal Services"],
  },
  {
    country: "US",
    region: "Illinois",
    bloc: "US",
    source: "sam.gov",
    currency: "USD",
    buyers: ["City of Chicago Procurement", "Cook County Purchasing"],
  },
  {
    country: "US",
    region: "Nationwide",
    bloc: "US",
    source: "sam.gov",
    currency: "USD",
    buyers: ["U.S. General Services Administration", "Department of Veterans Affairs"],
  },
  {
    country: "GB",
    region: "England",
    bloc: "GB",
    source: "find-a-tender",
    currency: "GBP",
    buyers: ["Ministry of Justice Estates", "NHS England Commercial"],
  },
  {
    country: "GB",
    region: "Scotland",
    bloc: "GB",
    source: "contracts-finder",
    currency: "GBP",
    buyers: ["Scottish Government Procurement", "NHS Lothian"],
  },
  {
    country: "GB",
    region: "London",
    bloc: "GB",
    source: "find-a-tender",
    currency: "GBP",
    buyers: ["Transport for London", "London Borough of Camden"],
  },
  {
    country: "GB",
    region: "Wales",
    bloc: "GB",
    source: "contracts-finder",
    currency: "GBP",
    buyers: ["Welsh Government Commercial", "Cardiff Council"],
  },
  {
    country: "GB",
    region: "Northern Ireland",
    bloc: "GB",
    source: "find-a-tender",
    currency: "GBP",
    buyers: ["Construction and Procurement Delivery"],
  },
  {
    country: "GB",
    region: "Nationwide",
    bloc: "GB",
    source: "contracts-finder",
    currency: "GBP",
    buyers: ["Crown Commercial Service"],
  },
  {
    country: "DE",
    region: "Nationwide",
    bloc: "EU",
    source: "ted",
    currency: "EUR",
    buyers: ["Bundesamt für Bauwesen", "Stadt Hamburg"],
  },
  {
    country: "FR",
    region: "Nationwide",
    bloc: "EU",
    source: "ted",
    currency: "EUR",
    buyers: ["UGAP", "Ville de Lyon"],
  },
  {
    country: "NL",
    region: "Nationwide",
    bloc: "EU",
    source: "ted",
    currency: "EUR",
    buyers: ["Rijkswaterstaat", "Gemeente Rotterdam"],
  },
  {
    country: "ES",
    region: "Nationwide",
    bloc: "EU",
    source: "ted",
    currency: "EUR",
    buyers: ["Ayuntamiento de Madrid", "Generalitat de Catalunya"],
  },
  {
    country: "SE",
    region: "Nationwide",
    bloc: "EU",
    source: "ted",
    currency: "EUR",
    buyers: ["Kammarkollegiet", "Stockholms stad"],
  },
  {
    country: "IE",
    region: "Nationwide",
    bloc: "EU",
    source: "ted",
    currency: "EUR",
    buyers: ["Office of Government Procurement"],
  },
  {
    country: "AU",
    region: "New South Wales",
    bloc: "AU",
    source: "austender",
    currency: "AUD",
    buyers: ["NSW Procurement", "Transport for NSW"],
  },
  {
    country: "AU",
    region: "Victoria",
    bloc: "AU",
    source: "austender",
    currency: "AUD",
    buyers: ["Victorian Government Purchasing", "City of Melbourne"],
  },
  {
    country: "AU",
    region: "Queensland",
    bloc: "AU",
    source: "austender",
    currency: "AUD",
    buyers: ["Queensland Government Procurement"],
  },
];

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function isoDate(year: number, month: number, day: number): string {
  return `${year}-${pad(month)}-${pad(day)}`;
}

function makeTender(n: number, trade: Trade, place: Place, variant: number): Tender {
  const buyer = place.buyers[variant % place.buyers.length] || place.buyers[0];
  const id = `sample-${String(n + 1).padStart(3, "0")}`;
  const closed = n % 13 === 0 && !(trade.id === "cleaning" && place.region === "Texas");
  const source: Tender["source"] =
    place.bloc === "GB" ? (n % 2 === 0 ? "find-a-tender" : "contracts-finder") : place.source;
  const url =
    source === "sam.gov"
      ? `https://sam.gov/opp/${id}/view`
      : source === "find-a-tender"
        ? `https://www.find-tender.service.gov.uk/Notice/${id}`
        : source === "contracts-finder"
          ? `https://www.contractsfinder.service.gov.uk/notice/${id}`
          : source === "ted"
            ? `https://ted.europa.eu/en/notice/${id}`
            : `https://www.tenders.gov.au/atm/${id}`;
  const bases = [48000, 125000, 260000, 740000, 1500000];
  const valueAmount = n % 7 === 0 ? null : (bases[n % bases.length] || 90000) + n * 250;
  const pubMonth = n % 2 === 0 ? 11 : 12;
  const pubDay = 1 + (n % 27);
  return {
    id,
    title: `${trade.noun} for ${buyer}`,
    buyer,
    description: `${buyer} is buying ${trade.noun.toLowerCase()} in ${place.region}. Keywords: ${trade.keywords.join(", ")}. Sample notice for TenderPing, not a live filing.`,
    valueAmount,
    valueCurrency: valueAmount == null ? null : place.currency,
    deadline: closed ? "2026-09-01" : isoDate(2027, 1 + (n % 6), 8 + (n % 18)),
    url,
    country: place.country,
    region: place.region,
    bloc: place.bloc,
    status: closed ? "closed" : "open",
    source,
    cpv: [...trade.cpv],
    naics: [...trade.naics],
    keywords: [...trade.keywords],
    publishedAt: `${isoDate(2026, pubMonth, pubDay)}T09:00:00.000Z`,
  };
}

export function buildSampleTenders(): Tender[] {
  const cleaning = TRADES[0];
  const texas = PLACES.find((place) => place.region === "Texas");
  if (!cleaning || !texas) return [];
  const out: Tender[] = [];
  for (let i = 0; i < 6; i++) out.push(makeTender(out.length, cleaning, texas, i));
  for (const trade of TRADES) {
    for (const place of PLACES) {
      if (trade.id === "cleaning" && place.region === "Texas") continue;
      if (out.length >= 200) return out;
      out.push(makeTender(out.length, trade, place, 0));
    }
  }
  return out.slice(0, 200);
}
