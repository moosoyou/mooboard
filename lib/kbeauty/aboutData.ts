import { FX_HISTORY_FROM, FX_SYMBOL, MIN_CLOSES_PER_MONTH, SPIKE_GUARD } from "./fx";
import { SMALL_LINE_KRW_MN_PER_MONTH, SMALL_LINE_LABEL } from "./companyRules";
import { CUSTOMS_BANK_FROM, EXPORT_GUARDRAILS, FLAT_YOY, SMALL_BASE_USD, UNWEIGHED_MAX } from "./trade";
import { CODE_SPLITS, DEVICE_LINE, LONG_RUN_FROM } from "./tradeCodes";
import { monthLabel } from "./tradePeriods";
import { BREADTH_WINDOW, BLOCK_SLOTS, MAX_UNIT_VALUE_LINES, MIN_READABLE_SLOTS } from "./tradeBreadth";
import { BARE_TOLERANCE, DURABLE_RESIDENCY, TRANSIENT_RESIDENCY, WINDOW_OK_DAYS } from "./history";
import { FLAT_SLOTS, SHELF_STALE_DAYS, SHELF_WINDOW_DAYS } from "./overview";
import { COMPANY_SHELF_WINDOW_DAYS } from "./companyShelf";
import { INCUMBENCY_DAYS, INCUMBENCY_MIN_SPAN } from "./shelfConcentration";
import { READ_COVERAGE_WARN } from "./signal";
import { MARKETS } from "./marketplaces";
import { NODES } from "./nodes";
import { SILICON2_PERIODS, SILICON2_SOURCE, silicon2Universe } from "./silicon2Ranking";
import { UNIVERSE_REVERIFIED, UNIVERSE_REVIEWED_ON } from "./universe";
import { MIN_HISTORY_DAYS } from "./historyNodes";

/**
 * "About the data" — one entry per source the board reads: what it measures,
 * how often and how late it arrives, and what it cannot say.
 *
 * FACTS ONLY, AND ONLY FACTS THE CODE ALREADY STANDS ON. Every sentence here
 * restates something a module or a route established — the
 * collector schedule, the cache policy, the guardrails the Exports tab prints,
 * the Silicon2 source note. Where a number exists as a constant it is read
 * from the constant (markets, ladders, review dates, the history minimum), and
 * the ones that cannot be — the cron times in vercel.json, the 180-day history
 * window in the server-only store, the 17:00 KST close cutoff — are pinned by
 * lib/kbeauty/__tests__/reference.test.ts, so this text cannot drift from what
 * the code does. No new claims: a limit nobody measured is not written here.
 *
 * The company revenue entry restates the headers and records of
 * companyDrivers.ts and companyFold.ts; the company history entry, those of
 * companyHistory/*.ts and companyHistoryFold.ts (its link classes are the
 * fold's LINK_NOTE, word for word, pinned by the test). Its facts (14 names, the periods, the
 * review date, the filing dates read off the DART receipt numbers) are
 * written as text rather than imported, because the declared dataset is
 * server-side and large; reference.test.ts pins each one to the records.
 */

export type DataSourceId = "amazon" | "customs" | "silicon2" | "yahoo" | "filings" | "revenue" | "history" | "signals";

export interface DataSourceNote {
  id: DataSourceId;
  name: string;
  /** Where on the board it is read. */
  feeds: string;
  measures: string;
  /** Cadence and lag. */
  cadence: string;
  limits: string[];
}

/** The first complete year after exporters had moved to the Oct 2019 sheet-mask line (tradeCodes.CODE_SPLITS). */
const MASK_SETTLED = CODE_SPLITS.find((x) => x.to === "3307904000")?.settledYear;

const listJoin = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** "Beauty and Facial skin care in US, UK, DE, FR, ES and JP; Makeup in JP only" — from NODES. */
function ladderSentence(): string {
  const all = MARKETS.map((m) => m.marketplace);
  const everywhere = NODES.filter((n) => all.every((m) => n.paths[m]));
  const partial = NODES.filter((n) => !all.every((m) => n.paths[m]));
  const name = (label: string) => label.split("·")[0].trim();
  const parts = [`${listJoin(everywhere.map((n) => name(n.label)))} in ${listJoin(all)}`];
  for (const n of partial) {
    const ms = all.filter((m) => n.paths[m]);
    parts.push(`${name(n.label)} in ${listJoin(ms)}${ms.length === 1 ? " only" : ""}`);
  }
  return parts.join("; ");
}

/**
 * The 10-year view's link classes — what a line's revenue IS, relative to
 * Korea Customs exports. The same words as companyHistoryFold.LINK_NOTE
 * (pinned equal by reference.test.ts): written here, not imported, because
 * the fold's module pulls the Companies records into the browser bundle.
 */
export const HISTORY_LINK_CLASSES: readonly { id: "shipment" | "market" | "proxy" | "none"; text: string }[] = [
  {
    id: "shipment",
    text: "A Korean entity's own revenue that its geographic note books outside Korea, set against Korea's exports to the same places: both are mostly goods leaving Korea, but the line includes sales to the company's own overseas subsidiaries (and whatever services or royalties the filing books there), and the customs figure every other exporter.",
  },
  {
    id: "market",
    text: "The group's revenue in the region, set against Korea's exports into it: the line includes output made abroad, and the customs figure every other Korean exporter.",
  },
  {
    id: "proxy",
    text: "Where the line's sales finally go abroad is not disclosed — most of it goes to Korean brand owners who do the exporting — so it is set against Korea's total cosmetics exports as a stand-in.",
  },
  { id: "none", text: "No export comparison." },
];

/** Lanes the collector reads a day: one per node × marketplace path. */
export const SHELF_LANES = NODES.reduce((n, node) => n + Object.keys(node.paths).length, 0);

/** Days of banked shelf history the History view reads (HISTORY_WINDOW_DAYS in
 *  the server-only store; pinned equal by the test). */
export const SHELF_HISTORY_WINDOW_DAYS = 180;

/** The sources themselves; ABOUT_THE_DATA (end of file) adds the readings derived from them. */
const SOURCE_NOTES: readonly DataSourceNote[] = [
  {
    id: "amazon",
    name: "Amazon best-seller ladders",
    feeds: "Shelf — Today, Movement and History; the Overview's Shelf and Brands tiles and its cross-check",
    measures:
      `The order of Amazon's best-seller Top 100 on ${SHELF_LANES} ladders: ${ladderSentence()}. ` +
      "Each listing's title is matched to a brand in the universe map on whole words — punctuation and accents normalised, Japanese katakana names included, the longest matching brand name winning — then to the company that owns it and the ticker that carries it.",
    cadence:
      "Read once a day at 07:00 KST; the board's reads are cached for 15 minutes, and a copy up to an hour older may be shown while it refreshes. " +
      `History reads a window of the last ${SHELF_HISTORY_WINDOW_DAYS} calendar days of banked reads. A day that failed to read stays a gap — never filled in.`,
    limits: [
      "A rank orders a listing's recent unit sales against the others on one marketplace at the moment of the read — not revenue, a unit count or market share.",
      "Amazon renders full detail for about 60 of the 100 slots on each read; the rest arrive bare (rank and ASIN, no title). A bare slot takes its title from an earlier read of the same ASIN where there is one; a slot never seen with a title stays uncounted, so brand counts are floors, and the Overview says how many untitled slots are left.",
      "Only Amazon is read. Olive Young, duty-free and China are not, so a company absent from a ladder may simply sell elsewhere — each company's channel materiality is a declared judgement, shown on its profile.",
      `Amazon Japan often answers the collector with its automated-access check. Those days show as failed, not empty, and a ladder joins the History view only once one of its markets has ${MIN_HISTORY_DAYS} banked days.`,
      "A wrong attribution is worse than none: a name too short or too common to match safely is left unattributed, so attribution undercounts rather than credits the wrong ticker.",
    ],
  },
  {
    id: "customs",
    name: "Korea Customs exports",
    feeds: `Exports — Monthly and the long run; Companies (market growth at each company's mix); the Overview's Exports and Companies tiles and its cross-check`,
    measures:
      "Korean cosmetics exports by destination and HS line, in FOB US dollars and net kilograms — Korea Customs Service trade statistics via data.go.kr (item × country, dataset 15100475; item × World, 15101609). " +
      "Cosmetics are the 33 HSK10 lines of KCII's export basket; home beauty devices (8543702020) are kept on a panel of their own. " +
      `The long run reads the same lines in complete calendar years, from ${monthLabel(LONG_RUN_FROM)} at the earliest, in US dollars only; its switch names the first year of the unbroken run of complete years the bank holds ("Since {year}").`,
    cadence:
      "Monthly. Confirmed figures are released around the 15th of the following month; the board checks daily from the 15th to the 28th at about 10:10 KST. " +
      "The 13 most recent months are re-read each cycle, and a revision is kept as a new vintage.",
    limits: [
      ...EXPORT_GUARDRAILS,
      "A destination is withheld for a month when any of its member countries is unread — while the history load is incomplete, some months show as withheld rather than as a smaller number.",
      "No seasonal adjustment; a month moved by Seollal or Chuseok is flagged.",
      `The long run never starts before ${monthLabel(LONG_RUN_FROM)}, the month the skin-washing line 3401300000 was created from part of a heading outside the basket: before it the All cosmetics and MFDS totals are a different basket, so nothing is drawn across the change. The API itself reaches back to Jan 1995.`,
      `The long run draws one unbroken run of complete calendar years; the year in progress is compared only with the same months a year earlier. A year, a share or a growth period that cannot be computed on one settled definition is not drawn — a line not yet created (sheet masks before Oct 2019, home beauty devices before ${monthLabel(DEVICE_LINE.since ?? LONG_RUN_FROM)}), a definition change inside it (Other cosmetics in 2019, when sheet masks got their own line), a split exporters were still moving to (Sheet masks' and Other cosmetics' shares and growth rates start in ${MASK_SETTLED}, the first complete year after the move), a member not read, or a start year under $${(12 * SMALL_BASE_USD) / 1e6}mn — and the view's Method lists each one.`,
      "Two single-month entries to China — Dec 2004 under shampoo and Dec 2010 under the functional line — are shown as published and lettered a and b, with their figures, wherever the long run reaches their years; nothing is adjusted or excluded.",
      "Home beauty devices are not chained to their pre-2007 code (8543891020, the same title): no Korea Customs ten-digit link table between the two was found.",
      "Not counted: a few small rows Korea Customs filed under six-digit codes only, in Jul–Dec 2016, which are in no ten-digit line. 3307902000 (scented sachets, never in the basket) was deleted in Jan 2022; by the code structure such goods can only fall in 3307909000 from then, and no break is declared for it.",
      "Months older than the 13 re-read each cycle are as Korea Customs served them when the history was loaded; whether it restates months that old is not known. The long run marks no revision: for a year loaded with the history, the first banked read is that load, not a first print.",
    ],
  },
  {
    id: "silicon2",
    name: "Silicon2 brand ranking",
    feeds: "Shelf — Distributor ranking",
    measures:
      `The "${SILICON2_SOURCE.title}" table from the investor-relations deck of ${SILICON2_SOURCE.company} (${SILICON2_SOURCE.ticker}), a listed K-beauty export distributor: ` +
      `brands ranked by their weight in its own distribution book — ${silicon2Universe().length} brands, ${SILICON2_PERIODS[0]} to ${SILICON2_PERIODS[SILICON2_PERIODS.length - 1]}.`,
    cadence:
      "Transcribed by hand from each results deck; the latest column is from the 2Q26 results deck of 2026-08-13. Each new deck replaces its current-period column; earlier columns are kept.",
    limits: [
      "One distributor's book — not an Amazon rank and not market share. A brand can lead here and be absent from every Amazon ladder, and the other way round.",
      "Ranks only, no values: a move of one place says nothing about how large the change was.",
      "Movement is derived from consecutive ranks, never copied from the slide's arrows.",
    ],
  },
  {
    id: "yahoo",
    name: "Yahoo Finance prices",
    feeds: "Companies (each share price against its own index, and USD/KRW for every company figure); the Overview's Stocks and Companies tiles; the day's change on the Reference map",
    measures:
      "Daily closes of the listed K-beauty names on KRX and of the KOSPI (^KS11) and KOSDAQ (^KQ11) indices, from Yahoo's keyless chart endpoint. The map's day-change figures for Korean tickers are Yahoo quotes. " +
      `USD/KRW (${FX_SYMBOL}): the mean of its daily closes over a filing period's months converts every company revenue figure from KRW to USD.`,
    cadence:
      "A close counts as final from 17:00 KST, and reads are cached until then (at most six hours); an older copy, labelled with its own close date, may show while it refreshes. The provider sometimes posts a day's bar late; the read then stands at the previous close and says so. " +
      "Quotes on the map refresh every minute while it is open and may be delayed.",
    limits: [
      "Split-adjusted, not dividend-adjusted, because KOSPI and KOSDAQ are price indices.",
      "A day with no bar from the provider carries the last close, and is named where it changes a read.",
      "A move beyond KRX's ±30% daily limit is treated as a data break (an unadjusted corporate action), not a return.",
      `USD/KRW is a market close, not the Bank of Korea's fixing. A period's average is withheld until the period has ended, and when any of its months has fewer than ${MIN_CLOSES_PER_MONTH} closes; a close more than ${Math.round(SPIKE_GUARD * 100)}% from its month's median is dropped as a bad tick, and the company card says so.`,
    ],
  },
  {
    id: "filings",
    name: "Company filings (DART) and IR materials",
    feeds: "The universe map behind every company, brand and ticker on the board — Reference profiles and the map search",
    measures:
      "Who owns each brand and whose results it lands in: ownership eras, stakes and consolidation, parent chains, listings and listing plans, and ODM, distributor and equity-stake links scoped to the brands they were disclosed for. " +
      "Read from DART filings, audit reports and IR materials; each record links its source.",
    cadence:
      `Curated, not fetched. Full review ${UNIVERSE_REVIEWED_ON}; ${UNIVERSE_REVERIFIED.reread} rows re-read against primary filings and ${UNIVERSE_REVERIFIED.spotChecked} more corrected on ${UNIVERSE_REVERIFIED.on}. ` +
      "Every company carries a review-by date. A filing describes a period that has already closed, so a change of control can reach the map after it happens.",
    limits: [
      "Curated: a record is only as current as its review date; past it, its confidence is shown downgraded.",
      "A relation that was reported but not disclosed is marked so, and is never shown with the weight of a disclosed one.",
      "Channel materiality — how much of a company the Amazon shelf can see — is a declared judgement, not a measurement.",
    ],
  },
  {
    id: "revenue",
    name: "Company revenue by region",
    feeds: "Companies; the Overview's Companies tile",
    measures:
      "Revenue by the regions each of the 14 core listed names discloses, against the same months a year earlier: H1 2026 against H1 2025, except APR and CLIO, which disclose regions by quarter (2Q26 against 2Q25). " +
      "Transcribed line by line from DART filings (mostly half-year report notes) and IR decks, in each company's own taxonomy (customer location, selling entity, shipping destination or management accounting); each record links its sources. " +
      "Each line is mapped to the Korea Customs export regions it sells into, or to none (domestic sales, overseas plants), and compared in the company's own customs categories; an ODM's Korea entity is compared with total cosmetics exports to the World, and Cosmecca's Englewood Lab Korea with exports to the United States. " +
      "Amounts are KRW as filed, converted to USD at each period's average USD/KRW.",
    cadence:
      "Curated, not fetched: transcribed from the filings, then re-derived independently from the same filings in a second pass on 2026-10-01; every record links its sources. " +
      "Half-yearly for most names, quarterly for APR and CLIO. The H1 2026 half-year reports used here were filed on DART on 11–14 August 2026, about six weeks after the half ended; a record stands until the next filing is read. " +
      "In between, the quarter-so-far market reading moves with each month of exports. Every export figure is kept as a dated vintage, so the market side of a past day's reading can be rebuilt exactly; its weights come from the revenue record, so the whole reading is reproduced only with the record as it stood that day. That comparison against reported results is not yet shown on the board.",
    limits: [
      "Compared revenue is the lines with an export comparator — for an ODM its Korea entity — not total revenue; the filing's total is shown beside it.",
      "A line spanning several export regions in undisclosed proportions is compared with their sum, whose own country mix stands in for the company's (flagged composite); a line whose sales' final destinations are not disclosed (an ODM's Korea entity) is compared with a stand-in (proxy).",
      "Some amounts are derived — by subtraction, or from rounded shares for VT — rather than printed, and several regional splits are IR-deck or management figures, unaudited; each line and record says which.",
      "iFamily SC discloses no regional split, so it has no market comparison; an ODM's overseas plants make and sell locally and are listed without one.",
      "Exports are Korea-reported shipments, not the company's sales: they include other companies' goods and miss output made abroad.",
      "A comparison whose destinations were not all read for every month, or whose USD/KRW average is missing, is withheld and named, never estimated. The quarter-so-far figure is a market reading at the latest disclosed mix, not a revenue estimate.",
    ],
  },
  {
    id: "history",
    name: "Company history (the 10-year view)",
    feeds: "Companies › 10-year view — Amorepacific, LG H&H, Cosmax and Kolmar Korea; their profiles' Long-run disclosure",
    measures:
      "Revenue by region as each of the four files it, quarter by quarter from as early as 2014, on every basis it discloses — one basis per chart, never spliced: the parent company's separate (별도) note, the consolidated DART note, the IR deck's regions (Amorepacific, from 1Q23), and LG H&H's consolidated note before IFRS 15 as a run of its own. " +
      "Second to fourth quarters are derived from cumulative figures where only those are printed; every point is tagged printed, derived or restated and links its filing. " +
      "Each compared line is set against Korea Customs exports (all cosmetics, FOB USD) to the regions it maps to, over the same three months a year apart — or, in the trailing measure, the four quarters to a quarter against the four before; the company's USD growth less the market's is the difference, in pp. " +
      "Each line has a link class — shipment, market, proxy or none — which says what its revenue is next to the customs figure (below).",
    cadence:
      "Curated, not fetched: transcribed from the quarterly, half-year and annual reports and checked against the same filings by an independent second pass, whose corrections win; figures last re-derived on 2026-10-03 (Cosmax's on 2026-10-02). Each new quarter is added after its filing. " +
      `The market side moves with each month of the customs bank; a comparison needs the bank to cover both windows, so on the bank as it stands the first quarter compared is 4Q17 (Kolmar Korea's, 3Q18). The comparison reads the bank from ${monthLabel(CUSTOMS_BANK_FROM)} only, the span it was reviewed for, even where the bank holds earlier months.`,
    limits: [
      ...HISTORY_LINK_CLASSES.filter((c) => c.id !== "none").map((c) => `${c.id[0].toUpperCase()}${c.id.slice(1)} link: ${c.text}`),
      "The like-for-like rule: a quarter's comparison is withheld when a declared event on the line — an acquisition, a disposal, a licence that ended, a merger, a restatement — falls after the start of the year-earlier quarter and by the end of the quarter (an event dated only to a month, a quarter or a year is taken as all of it); when either quarter lies in a declared quality window or is a held figure (two prints that disagree, a derived quarter that cannot be read as sales, a quarter mixing two allocations); " +
        `or when the year-earlier quarter is under the small-base bar (${SMALL_LINE_LABEL} a month, ₩${(SMALL_LINE_KRW_MN_PER_MONTH * 3) / 1000}bn a quarter). The trailing measure applies the rule to all eight of its quarters.`,
      "A withheld quarter is a gap on the chart. Nothing is adjusted, netted out or estimated: the event's disclosed size is printed beside it, and the as-filed rate stays in the table. A quarter withheld only for its small year-earlier base is a gap with a neutral tick, counted apart: no rate, but not a break.",
      "A market is withheld when any member month of either window was not read, and the comparison with it; a quarter whose windows start before the customs bank is outside the span and not counted — whether or not the bank could be read.",
      `USD at each quarter's own average USD/KRW (${FX_SYMBOL} daily closes from ${FX_HISTORY_FROM}, under the rules of the price entry: at least ${MIN_CLOSES_PER_MONTH} closes a month, a close more than ${Math.round(SPIKE_GUARD * 100)}% from its month's median dropped). A quarter whose average is withheld keeps its KRW rate and loses the USD one; a trailing year sums quarterly USD.`,
      "None of the four discloses a category split by region, so every market is all cosmetics; of their geographic notes, only LG H&H's states that regions follow customer location.",
      "An ODM's lines (Cosmax, Kolmar Korea) are set against exports to the World only: where their customers export is not disclosed, so no single-region comparison is ever drawn.",
      "The counts on each card — like-for-like quarters, and how many of them the line was above its market — are plain counts: no ranking, correlation, regression or blended figure.",
    ],
  },
];

const pctOf = (x: number) => `${Number((x * 100).toFixed(2))}%`;

/**
 * Release 2's "Derived signals" entry — every definition, threshold and guard
 * behind Breadth and concentration, Volume and unit value, Who holds the
 * K-beauty shelf, On Amazon · last 30 days and Concentration, READ FROM THE
 * CONSTANTS that decide them, so the memo cannot drift from the code.
 *
 * Listed last in ABOUT_THE_DATA, after the sources it reads; each section's
 * "How this is counted →" link opens the drawer at this entry
 * (`open_about` in reference.ts).
 */
export const DERIVED_SIGNALS: DataSourceNote = {
  id: "signals",
  name: "Derived signals",
  feeds:
    "Exports — Breadth and concentration, Volume and unit value; Shelf · History — Who holds the K-beauty shelf; Companies — Concentration and On Amazon · last 30 days; the Overview's Exports and Shelf tiles",
  measures:
    `Readings of the data above, recomputed at every read; nothing new is fetched. ` +
    `Breadth: of the ${BLOCK_SLOTS.length} destination slots (the declared blocs and Rest of world), how many rose — ${BREADTH_WINDOW}-month YoY above +${pctOf(FLAT_YOY)} — out of those read in full, comparable and above the small-base bar ($${SMALL_BASE_USD / 1e6}mn a month); below −${pctOf(FLAT_YOY)} is down, in between flat. ` +
    "Contributions: each bloc's change over the window in percentage points of World's year-earlier window, plus one residual slot (World minus every bloc drawn), so the bars add up to World's growth exactly. " +
    `Volume and unit value: on the All cosmetics basis, in buckets of at most ${MAX_UNIT_VALUE_LINES} customs lines only (Skincare, Functional & sun care, Sheet masks), value YoY split exactly as (1 + kilograms YoY) × (1 + dollars per kilogram YoY). ` +
    `Who holds the K-beauty shelf: per market and ladder, the median K-brands, owners and owners buyable today a read day over the ${SHELF_WINDOW_DAYS} days to the newest read day, the owner with the most attributed K-brand slot-days and its share, and how many listings on the latest ladder first charted ${INCUMBENCY_DAYS} or more days earlier. ` +
    `On Amazon · last ${COMPANY_SHELF_WINDOW_DAYS} days: a company's share of attributed K-brand slot-days per lane, counting only owners consolidated into its own ticker; listings durable at ${pctOf(DURABLE_RESIDENCY)} residency or more and on the newest day, transient at ${pctOf(TRANSIENT_RESIDENCY)} or less; the top listing's share of rank-weighted slot-days (weight 101 − rank). ` +
    "Concentration: the largest customer (or the top three or five) and the largest disclosed region line, as filed for one period pair.",
  cadence:
    "Exports readings change when Korea Customs prints, around the 15th; shelf readings with each daily read at 07:00 KST; concentration with each half-year filing.",
  limits: [
    `An unread destination is never counted as falling: a bloc with any member unread in either window leaves the count and is named. With fewer than ${MIN_READABLE_SLOTS} slots readable the count prints and no sentence reads it.`,
    `The largest contributing bloc is named only when World rose more than ${pctOf(FLAT_YOY)} and every bloc was read; Rest of world, a residual of many countries, is never named as the largest, however large its bar — when its bar is at least as long as the named bloc's, the sentence gives its pp beside it.`,
    `Dollars per kilogram is withheld when more than ${pctOf(UNWEIGHED_MAX)} of either window's value was shipped with no weight, and where there is no weight at all; never read for Makeup, Other cosmetics or the total, whose $ per kg is mostly product mix.`,
    `A shelf lane is read with at least ${MIN_HISTORY_DAYS} days in its window; coverage under ${pctOf(READ_COVERAGE_WARN)} of the days collected, and a newest read ${SHELF_STALE_DAYS} or more days behind the ladder's, are marked in amber.`,
    `A change between two windows needs at least ${WINDOW_OK_DAYS} days read in each ${SHELF_WINDOW_DAYS}-day window (${MIN_HISTORY_DAYS} in each ${COMPANY_SHELF_WINDOW_DAYS}-day one), no reshuffle between them and bare-slot means within ${BARE_TOLERANCE} slots; within ${FLAT_SLOTS} slot either way it is flat.`,
    `Who holds the K-beauty shelf reads calendar windows — the ${SHELF_WINDOW_DAYS} days to the newest read day against the ${SHELF_WINDOW_DAYS} before, as the Overview does — so a day not read shortens a window rather than reaching further back; the owner scorecard beside it compares the last ${SHELF_WINDOW_DAYS} read days, so the two can cover different days. Each prints its days read.`,
    "Shelf counts are floors while any slot is untitled; equity-accounted owners are named and never counted; the top listing's share is an upper bound ('≤') only when it outranked every untitled slot on every day.",
    `'Charted ${INCUMBENCY_DAYS} days or more' opens once a ladder has ${INCUMBENCY_MIN_SPAN} days of collection on that market.`,
    "Customer shares are as filed: 'none at 10% or more' only where the note says so, otherwise 'not recorded'; a percentage derived from a ₩ amount uses the same filing's revenue on the same basis.",
    "Nothing is summed into a single figure, ranked or estimated: each reading stands on its own.",
  ],
};

/** Every entry the drawer's "About the data" lists, in its order: the sources, then the readings derived from them. */
export const ABOUT_THE_DATA: readonly DataSourceNote[] = [...SOURCE_NOTES, DERIVED_SIGNALS];
