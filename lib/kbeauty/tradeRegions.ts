import type { Period } from "./tradePeriods";

/**
 * The destinations the Exports tab reads, declared with dated membership.
 * Client-safe.
 *
 * WHY DECLARED AND DATED, like `ShelfNode.since` in nodes.ts. The API takes ONE
 * partner country per call (cntyCd is required), so a region is a sum of
 * member calls, and a region total is only true when every member was read
 * for that month. Membership is therefore a fact the fold needs per MONTH:
 * a member counts toward a region from its `since` month to its `until` month.
 * A membership change is a DEFINITION BREAK in the region's series, handled
 * exactly like a customs code split: any comparison that spans it (a YoY, a
 * QoQ, a YTD) is withheld, so a country joining a bloc never reads as growth.
 * Rest of world inherits every region's breaks, since it is World minus all
 * of them.
 *
 * The blocs below are held at a FIXED composition across all history on
 * purpose (EU-27 as constituted after the UK left, ASEAN as the ten members
 * before Timor-Leste joined in Oct 2025): a trade series is read for its change, and a composition that
 * moves under it would put a membership event into the growth rate.
 *
 * Partner codes are ISO 3166-1 alpha-2, which is what KCS's cntyCd takes (the
 * docs sample is "US"). The United Kingdom is "GB".
 *
 * Rest of world is World (the item-only endpoint, 15101609) minus every named
 * member — never a sum of unnamed countries, which are not read at all.
 */

export type RegionKey = "US" | "CN" | "JP" | "HK" | "TW" | "ASEAN" | "EU27" | "UK" | "AU" | "ME" | "RUCA";
/** Series keys: the named regions, plus World and Rest of world. */
export type SeriesKey = RegionKey | "WORLD" | "ROW";

export interface RegionMember {
  iso2: string;
  name: string;
  /** First month the country counts toward the region. Omitted = always. */
  since?: Period;
  /** Last month it counts. Omitted = still a member. */
  until?: Period;
}

export interface Region {
  key: RegionKey;
  label: string;
  /** Why the region is drawn this way, where it is not obvious — neutral footnote text. */
  note?: string;
  members: RegionMember[];
  /**
   * A destination named after the initial load: the KST day every one of its
   * months was first read, and the Korea Customs release that served them (by
   * the month it came out in). Its earliest figure for every month older than
   * that release's own month is that release, not the one the other
   * destinations' history was read from (trade.ts EARLIEST_RELEASE_HELD).
   * `named` is the first KST day the board showed it as a destination of its
   * own — the day the change went live, which can be later than the read:
   * before it the region was not on the board, and its countries were inside
   * Rest of world (`regionsOn`). It MUST be the KST day the change deploys
   * (main deploys on push): set it when merging. firstReadNamed.test.ts holds
   * it to the KST day of the --no-ff merge that brings the region into main,
   * and, until that merge is on origin/main, to today.
   */
  firstRead?: { on: string; release: Period; named: string };
}

export const WORLD = "WORLD";

/** "the United States", "the EU-27", but "China", "ASEAN-10" — a destination's name inside a sentence. */
export function theName(label: string): string {
  return /^(United |EU-|Middle )/.test(label) ? `the ${label}` : label;
}

export const REGIONS: Region[] = [
  { key: "US", label: "United States", members: [{ iso2: "US", name: "United States" }] },
  { key: "CN", label: "China", members: [{ iso2: "CN", name: "China" }] },
  { key: "JP", label: "Japan", members: [{ iso2: "JP", name: "Japan" }] },
  {
    key: "HK",
    label: "Hong Kong",
    note: "Kept separate from China: Hong Kong is largely a re-export hub, so its imports are not Hong Kong demand, and folding it into China would move an unknown share of mainland demand in or out by construction.",
    members: [{ iso2: "HK", name: "Hong Kong" }],
  },
  { key: "TW", label: "Taiwan", members: [{ iso2: "TW", name: "Taiwan" }] },
  {
    key: "ASEAN",
    label: "ASEAN-10",
    note: "The ten members before Timor-Leste joined (26 Oct 2025), held fixed across all history; Timor-Leste stays in Rest of world so the series compares like with like. Singapore is also a regional hub.",
    members: [
      { iso2: "BN", name: "Brunei" },
      { iso2: "KH", name: "Cambodia" },
      { iso2: "ID", name: "Indonesia" },
      { iso2: "LA", name: "Laos" },
      { iso2: "MY", name: "Malaysia" },
      { iso2: "MM", name: "Myanmar" },
      { iso2: "PH", name: "Philippines" },
      { iso2: "SG", name: "Singapore" },
      { iso2: "TH", name: "Thailand" },
      { iso2: "VN", name: "Vietnam" },
    ],
  },
  {
    key: "EU27",
    label: "EU-27",
    note: "The post-2020 membership, held fixed across all history, so the UK is never inside it. The Netherlands and Poland are logistics and fulfilment hubs, so member-country splits misattribute demand; the grid shows only the bloc.",
    members: [
      { iso2: "AT", name: "Austria" },
      { iso2: "BE", name: "Belgium" },
      { iso2: "BG", name: "Bulgaria" },
      { iso2: "HR", name: "Croatia" },
      { iso2: "CY", name: "Cyprus" },
      { iso2: "CZ", name: "Czechia" },
      { iso2: "DK", name: "Denmark" },
      { iso2: "EE", name: "Estonia" },
      { iso2: "FI", name: "Finland" },
      { iso2: "FR", name: "France" },
      { iso2: "DE", name: "Germany" },
      { iso2: "GR", name: "Greece" },
      { iso2: "HU", name: "Hungary" },
      { iso2: "IE", name: "Ireland" },
      { iso2: "IT", name: "Italy" },
      { iso2: "LV", name: "Latvia" },
      { iso2: "LT", name: "Lithuania" },
      { iso2: "LU", name: "Luxembourg" },
      { iso2: "MT", name: "Malta" },
      { iso2: "NL", name: "Netherlands" },
      { iso2: "PL", name: "Poland" },
      { iso2: "PT", name: "Portugal" },
      { iso2: "RO", name: "Romania" },
      { iso2: "SK", name: "Slovakia" },
      { iso2: "SI", name: "Slovenia" },
      { iso2: "ES", name: "Spain" },
      { iso2: "SE", name: "Sweden" },
    ],
  },
  { key: "UK", label: "United Kingdom", members: [{ iso2: "GB", name: "United Kingdom" }] },
  // Read from Jan 2002 on 15 Oct 2026 (kb_trade_run backfills of that day,
  // every cosmetics line and the device line for every month World has) and
  // on the board from `named`, the KST day the change went live (15 Oct's
  // board still held it inside Rest of world): held fixed across all history
  // like every region, so Rest of world leaves it out in every month and no
  // composition break is declared. `named` must be the KST day this change is
  // deployed — change it here, and only here, if the merge is not on 16 Oct
  // (firstReadNamed.test.ts checks it against the merge).
  { key: "AU", label: "Australia", members: [{ iso2: "AU", name: "Australia" }], firstRead: { on: "15 Oct 2026", release: "2026-10", named: "2026-10-16" } },
  {
    key: "ME",
    label: "Middle East",
    note:
      "The six GCC states plus Iraq, Jordan, Lebanon and Israel. The UAE is a re-export hub: its own figure overstates UAE demand and understates its neighbours', which is why the grid shows only the region. Whatever the UAE re-exports beyond the region is still counted here. In Rest of world: Iran and Syria (under sanctions), Yemen, Türkiye (in a customs union with the EU, not a member), and Egypt and North Africa.",
    members: [
      { iso2: "AE", name: "United Arab Emirates" },
      { iso2: "SA", name: "Saudi Arabia" },
      { iso2: "KW", name: "Kuwait" },
      { iso2: "QA", name: "Qatar" },
      { iso2: "BH", name: "Bahrain" },
      { iso2: "OM", name: "Oman" },
      { iso2: "IQ", name: "Iraq" },
      { iso2: "JO", name: "Jordan" },
      { iso2: "LB", name: "Lebanon" },
      { iso2: "IL", name: "Israel" },
    ],
  },
  {
    key: "RUCA",
    label: "Russia & Central Asia",
    note: "Russia and the five Central Asian states, read as one block: since 2022 Kazakhstan and Kyrgyzstan are also routes into Russia, so the country split misattributes demand. Belarus and Armenia, routes too, are in Rest of world.",
    members: [
      { iso2: "RU", name: "Russia" },
      { iso2: "KZ", name: "Kazakhstan" },
      { iso2: "KG", name: "Kyrgyzstan" },
      { iso2: "UZ", name: "Uzbekistan" },
      { iso2: "TJ", name: "Tajikistan" },
      { iso2: "TM", name: "Turkmenistan" },
    ],
  },
];

export const REST_OF_WORLD = {
  key: "ROW" as const,
  label: "Rest of world",
  note: "World minus every named destination. Shown only when World and every country of the named destinations were read for the month.",
};

export const WORLD_SERIES = { key: "WORLD" as const, label: "World" };

export const REGION_KEYS: RegionKey[] = REGIONS.map((r) => r.key);
export const SERIES_KEYS: SeriesKey[] = ["WORLD", ...REGION_KEYS, "ROW"];

/**
 * The regions on the board at the end of KST day `day`: every region, less
 * one named after it (`firstRead.named` later than `day`), whose countries
 * were then inside Rest of world. A past day's reading is rebuilt on these
 * (companyFold `nowcastAsOf`): the store holds no cell of such a region from
 * before its first read, so requiring it would leave that day with no board
 * month, and folding it out of Rest of world would not be what the board read
 * — nor on the day it was read but not yet shown.
 */
export function regionsOn(day: string, regions: Region[] = REGIONS): Region[] {
  return regions.filter((r) => !r.firstRead || r.firstRead.named <= day);
}

export function regionByKey(key: RegionKey): Region {
  const r = REGIONS.find((x) => x.key === key);
  if (!r) throw new Error(`unknown region: ${key}`);
  return r;
}

function activeAt(m: RegionMember, period: Period): boolean {
  return (!m.since || period >= m.since) && (!m.until || period <= m.until);
}

/** The ISO-2 codes that count toward `region` in `period`. */
export function membersAt(region: Region, period: Period): string[] {
  return region.members.filter((m) => activeAt(m, period)).map((m) => m.iso2);
}

/** Months at which the region's membership changes — a member's `since`, and
 *  the month after its `until`. */
export function compositionChanges(region: Region): Period[] {
  const out = new Set<Period>();
  for (const m of region.members) {
    if (m.since) out.add(m.since);
    if (m.until) out.add(nextMonth(m.until));
  }
  return [...out].sort();
}

function nextMonth(p: Period): Period {
  const [y, m] = p.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

/** Every named country counted in `period`, across all regions. */
export function namedPartnersAt(period: Period, regions: Region[] = REGIONS): string[] {
  return regions.flatMap((r) => membersAt(r, period));
}

/** Every country any region has ever counted. */
export const NAMED_PARTNERS: string[] = [...new Set(REGIONS.flatMap((r) => r.members.map((m) => m.iso2)))];

/**
 * Countries read one by one for By country, the market map and the Overview
 * lines drawn from them, NOTHING else: in no region, so they stay inside Rest
 * of world (World minus the regions'
 * members) exactly as before they were read, and they never hold the board
 * month (`boardMonth` waits only for the regions' members). Switzerland,
 * Norway, Türkiye, New Zealand, India and Mongolia were first read on
 * 2026-10-15 (the bank's first_seen), each backfilled from 2016-09.
 * (Australia, read the same day, is a destination of its own: see REGIONS.)
 */
export const EXTRA_PARTNERS: RegionMember[] = [
  { iso2: "CH", name: "Switzerland" },
  { iso2: "NO", name: "Norway" },
  { iso2: "TR", name: "Türkiye" },
  { iso2: "NZ", name: "New Zealand" },
  { iso2: "IN", name: "India" },
  { iso2: "MN", name: "Mongolia" },
];

/**
 * "Switzerland, …, India and Mongolia are" — for "of the countries inside Rest
 * of world, only … read one by one": the market map's note (INSIDE_ROW) and
 * the Reference's market-map line, from EXTRA_PARTNERS so they cannot drift
 * from what is read; null when there are none.
 */
export function extraPartnersText(): string | null {
  const names = EXTRA_PARTNERS.map((m) => m.name);
  if (!names.length) return null;
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `${list} ${names.length === 1 ? "is" : "are"}`;
}

/** Every country the cron and the backfill read: the regions' members, then the extras. */
export const READ_PARTNERS: string[] = [...new Set([...NAMED_PARTNERS, ...EXTRA_PARTNERS.map((m) => m.iso2)])];

const NAME_BY_ISO = new Map([...REGIONS.flatMap((r) => r.members), ...EXTRA_PARTNERS].map((m) => [m.iso2, m.name] as const));

/**
 * BY COUNTRY: markets read country by country, each in groups. A group lists
 * its `topN` largest members by YTD value one by one and sums the rest; a
 * group of more than one country closes on its own total. `split` divides the
 * group into its hubs and the rest. Shares and contributions are of the
 * market's total — every country listed under it.
 *
 * `hubs` marks a country the board's own region notes name as a logistics,
 * fulfilment or re-export hub: its figure is where goods were declared to,
 * not where they are sold. Nothing is marked a hub without a source for it.
 */
export interface CountryGroup {
  key: string;
  label: string;
  members: string[];
  topN?: number;
  split?: boolean;
}

export interface CountryMarket {
  key: "europe" | "apac";
  label: string;
  /** What the market's total counts, for its row. */
  totalLabel: string;
  groups: CountryGroup[];
  hubs: string[];
  hubNote: string;
  note?: string;
}

const members = (key: RegionKey) => REGIONS.find((r) => r.key === key)!.members.map((m) => m.iso2);

export const COUNTRY_MARKETS: CountryMarket[] = [
  {
    key: "europe",
    label: "Europe",
    totalLabel: "Europe, as listed",
    groups: [
      { key: "EU27", label: "EU-27", members: members("EU27"), topN: 12, split: true },
      { key: "EU_OUT", label: "Europe outside the EU", members: ["GB", "CH", "NO", "TR"] },
    ],
    hubs: ["NL", "PL"],
    hubNote:
      "Netherlands and Poland: logistics and fulfilment hubs. Korea Customs records the country goods are declared to, so stock shipped to a warehouse there counts there, wherever in Europe it is sold.",
    note: "Switzerland, Norway and Türkiye are read one by one but are not destinations: wherever destinations are shown, they are inside Rest of world.",
  },
  {
    key: "apac",
    label: "Asia-Pacific",
    totalLabel: "Asia-Pacific, as listed",
    groups: [
      { key: "NEA", label: "North-east Asia", members: ["CN", "JP", "HK", "TW", "MN"] },
      { key: "ASEAN", label: "ASEAN-10", members: members("ASEAN") },
      { key: "SA", label: "South Asia", members: ["IN"] },
      { key: "OC", label: "Oceania", members: ["AU", "NZ"] },
    ],
    hubs: ["HK", "SG"],
    hubNote:
      "Hong Kong and Singapore: re-export and regional hubs. Korea Customs records the country goods are declared to, so what is re-exported from there counts there, wherever it is sold.",
    note: "Mongolia, India and New Zealand are read one by one but are not destinations: wherever destinations are shown, they are inside Rest of world. Australia is a destination of its own. Russia and Central Asia are read as one block (see its note).",
  },
];

/** Every country any By country market lists, in market order. */
export const COUNTRY_TABLE_PARTNERS: string[] = [...new Set(COUNTRY_MARKETS.flatMap((m) => m.groups.flatMap((g) => g.members)))];

/** Every country the board reads, the By country markets' first: the countries the payload carries one by one. */
export const COUNTRY_CUBE_PARTNERS: string[] = [...new Set([...COUNTRY_TABLE_PARTNERS, ...READ_PARTNERS])];

/**
 * Countries whose figure is not their own demand, as the region notes say:
 * a HUB (logistics, fulfilment or re-export — the Netherlands, Poland, Hong
 * Kong, Singapore, the UAE) or a ROUTE (Kazakhstan and Kyrgyzstan, also
 * routes into Russia since 2022). Korea Customs records the country goods are
 * declared to. Nothing is flagged without such a note behind it.
 */
export const DECLARED_NOT_DEMAND: Record<string, "hub" | "route"> = { NL: "hub", PL: "hub", HK: "hub", SG: "hub", AE: "hub", KZ: "route", KG: "route" };

/** Where a country sits on the board: its bloc, or the By country group that lists it. */
export function countryGroupLabel(iso2: string): string {
  const r = REGIONS.find((x) => x.members.length > 1 && x.members.some((m) => m.iso2 === iso2));
  if (r) return r.label;
  for (const m of COUNTRY_MARKETS) for (const g of m.groups) if (g.members.includes(iso2) && g.members.length > 1) return g.label;
  const solo = REGIONS.find((x) => x.members.length === 1 && x.members[0].iso2 === iso2);
  if (solo) return "Destination of its own";
  for (const m of COUNTRY_MARKETS) for (const g of m.groups) if (g.members.includes(iso2)) return g.label;
  return "";
}

export function partnerName(iso2: string): string {
  if (iso2 === WORLD) return "World";
  return NAME_BY_ISO.get(iso2) ?? iso2;
}

export function seriesLabel(key: SeriesKey): string {
  if (key === "WORLD") return WORLD_SERIES.label;
  if (key === "ROW") return REST_OF_WORLD.label;
  return regionByKey(key).label;
}
