import { FX_HISTORY_FROM, FX_SYMBOL, MIN_CLOSES_PER_MONTH, SPIKE_GUARD } from "./fx";
import { NOT_FULLY_READ_RULE, REGISTER_RULE, SMALL_LINE_KRW_MN_PER_MONTH, SMALL_LINE_LABEL, WEAK_LINK_RULE, dayLabel } from "./companyRules";
import { CUSTOMS_BANK_FROM, EARLIEST_HELD_NOTE, EARLIEST_RELEASE_HELD, EXPORT_GUARDRAILS, FLAT_YOY, RELEASE_CADENCE, REVISION_RULE, REVISION_SCOPE, SMALL_BASE_USD, UNWEIGHED_MAX, releaseLabel } from "./trade";
import { BREADTH_WINDOW, BLOCK_SLOTS, MAX_UNIT_VALUE_LINES, MIN_READABLE_SLOTS, unitValueBasisReason } from "./tradeBreadth";
import { BARE_TOLERANCE, DURABLE_RESIDENCY, TRANSIENT_RESIDENCY, TURNOVER_HORIZON_DAYS, WINDOW_OK_DAYS } from "./history";
import { CROSS_MARKETS, FLAT_SLOTS, SHELF_STALE_DAYS, SHELF_WINDOW_DAYS } from "./overview";
import { COMPANY_SHELF_WINDOW_DAYS } from "./companyShelf";
import { INCUMBENCY_DAYS, INCUMBENCY_MIN_SPAN } from "./shelfConcentration";
import { READ_COVERAGE_WARN } from "./signal";
import { MARKETS, MARKET_LABEL, marketInProse } from "./marketplaces";
import { normalizeAlias } from "./attribution";
import { FLOOR_ROUNDING, K_BRAND_DEFINITION, LISTING_DEFINITION, RANK_DEFINITION, RANK_POINTS_LINE, RATINGS_DEFINITION, SHELF_HISTORY, SHELF_TRACK_RECORD, SLOT_CHANGE_CAVEAT, SLOT_DEFINITION, TRACK_RECORD_LIMIT } from "./amazonTerms";
import { DEPTH, REGULAR_MIN, STAYER_MIN } from "./persistence";
import { SPIKER_NEW_MIN_BANKED, SPIKER_RECENT_READS, SPIKER_TOP, TRACK_WINDOW_DAYS } from "./trackRecord";
import { BREAK_SCOPE, TURNOVER_RULE_CLAUSE } from "./historyText";
import { BATCH_SCHEDULE, NODES } from "./nodes";
import { SILICON2_PERIODS, SILICON2_SOURCE, silicon2Universe } from "./silicon2Ranking";
import { KBEAUTY_COMPANIES, UNIVERSE_CHANGES, UNIVERSE_REVERIFIED, UNIVERSE_REVIEWED_ON } from "./universe";
import { MIN_HISTORY_DAYS, SHELF_HISTORY_WINDOW_DAYS } from "./historyNodes";
import { BASES, BASIS_KEYS, CODE_SPLITS, DEVICE_LINE, LONG_RUN_FROM, lineOf, settledFrom } from "./tradeCodes";
import { HISTORY_READ_TEXT } from "./tradeLongRun";
import { GROWTH_MONTHS, LEVEL_BASIS_FROM, LEVEL_MONTHS, RECORDS_RULE, RUN_MIN_MONTHS, SINCE_MIN_MONTHS } from "./tradeRecords";
import { addMonths, monthLabel } from "./tradePeriods";
import { ENTRY_PRIOR_MONTHS, ENTRY_SIGNATURE, RESIDUAL_ENTRIES } from "./tradeNotes";
import { REGIONS, extraPartnersText } from "./tradeRegions";
import { YTD_ADDED_MOST } from "./tradeCountries";
import { MIN_LADDER_COMPLETENESS, MOVE_THRESHOLD, SALE_QUORUM_MARKETS, TAXONOMY_BREAK_CHURN } from "./shelf";
import { UNIT_VALUE_3M_NOTE } from "./signalsText";
import { HELD_FLAGS } from "./companyHistoryView";
import { COMPANY_RESULTS_3Q26 } from "./companyResults3Q26";
import { actualsReferenceText } from "./companyResultsView";
import { ABS_TOTAL_BAND, AU_MONTHS_FROM, AU_QUARTERS_CHECKED, AU_QUARTERS_OUTSIDE, AU_QUARTERS_OUTSIDE_RATIO, AU_QUARTERS_SHIPPED, AU_TABLE92_CHECKED_THROUGH, AU_THRESHOLD, AU_THRESHOLD_BEFORE, AU_TOTAL_CHECK, AU_WITHHELD_ITEM, CENSUS_NOTICE, FELL_MAX, FELL_MIN_PP, IMPORT_AMAZON_STORES, IMPORT_BREAKS, IMPORT_FIRST_MONTH, IMPORT_SCOPE_EXCLUDES, IMPORT_WITHHELD_MONTHS, NFDH_ATTRIBUTION, UNIT_VALUE_LIMIT, US_KG_FROM, US_UNIT_VALUE_SHIFT, WEIGHT_ROW_LABEL, fellReadsAs } from "./importRules";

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
 *
 * WHAT THE BOARD LEAVES OUT, AND WHY (`leavesOut`, 2026-10-05). The face of the
 * board shows complete facts only: a figure whose inputs are incomplete is left
 * out, with no placeholder, chip or hatch beside it. This is the ONE place each
 * omission is documented, one entry per section, generated from the same
 * constants and rules that decide it — so the list cannot drift from what the
 * board does.
 */

/** The heading of each entry's fourth field. */
export const LEAVES_OUT_HEADING = "What the board leaves out, and why";

export type DataSourceId = "amazon" | "customs" | "imports" | "silicon2" | "yahoo" | "filings" | "revenue" | "history" | "results" | "signals";

export interface DataSourceNote {
  id: DataSourceId;
  name: string;
  /** Where on the board it is read. */
  feeds: string;
  measures: string;
  /** An entry that measures several readings lists them, one bullet each, under its measures sentence. */
  readings?: readonly string[];
  /** Cadence and lag. */
  cadence: string;
  limits: string[];
  /** What the board leaves out of this section's face, and why — generated from the deciding constants. */
  leavesOut: string[];
  /**
   * A line a source's terms require wherever its figures are shown, printed
   * on its own at the end of the entry, word for word (the imports entry: the
   * Census Bureau's notice).
   */
  notice?: string;
}

/** The first complete year after exporters had moved to the Oct 2019 sheet-mask line (tradeCodes.CODE_SPLITS). */
const MASK_SETTLED = CODE_SPLITS.find((x) => x.to === "3307904000")?.settledYear;

/** The breadth count's first month: its first 3-month YoY on the stored customs months (Nov 2017). */
const BREADTH_FROM = addMonths(CUSTOMS_BANK_FROM, 12 + BREADTH_WINDOW - 1);

const listJoin = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/**
 * A single-month entry inside Rest of world (tradeNotes.RESIDUAL_ENTRIES), in
 * the Reference's words: what is lettered, on what the letter depends, and
 * what is not lettered — every number from the declaration and its constants.
 */
function residualEntrySentence(e: (typeof RESIDUAL_ENTRIES)[number]): string {
  // The categories holding one of its lines, on any basis: the long run's category cards, whose own series hold it.
  const cats = [...new Set(BASIS_KEYS.flatMap((k) => BASES[k].buckets.filter((b) => b.codes.some((c) => e.lines.includes(c))).map((b) => `${b.label}'s`)))];
  return (
    `${monthLabel(e.period)} to ${e.partnerName} under ${listJoin([...e.lines])} is a single-month entry inside Rest of world (${e.partnerName} is not a named destination), shown as published. ` +
    `While the stored month carries it, it is lettered ${e.letter} wherever a value or a change on World or Rest of world, in a total or category holding one of those lines, holds that month: in the Monthly view and the long run, on the Overview, and in Companies (Latest period's filed comparison), on a line reading World or Rest of world. Its words give Rest of world's own figures under those lines. ` +
    `The stored month carries it while Rest of world's dollars per kilogram under one of those lines that month is at least ${ENTRY_SIGNATURE} times its median over the ${ENTRY_PRIOR_MONTHS} months before, so if Korea Customs restates the month below that, the letter goes by itself. ` +
    `A count of destinations or a direction is not lettered. A share is lettered only on a card whose own series holds the entry (Rest of world's, and World's own mix in What each market buys; in the long run also ${listJoin(cats)}). ` +
    `A named destination's contribution, in pp of a World total that holds it, carries it in a sentence (Breadth's and the Overview's); each mix view, the year-to-date table and Who added it say once which of their figures read a World total that holds it.`
  );
}

/** "Beauty and Facial skin care in US, UK, DE, FR, ES and JP; Makeup in JP only" — from NODES. */
function ladderSentence(): string {
  const all = MARKETS.map((m) => m.marketplace);
  const everywhere = NODES.filter((n) => all.every((m) => n.paths[m]));
  const partial = NODES.filter((n) => !all.every((m) => n.paths[m]));
  const name = (label: string) => label.split("·")[0].trim();
  // Markets in prose ("the US, the UK, Germany …"), one way through the entry: its turnover bullets, gaps and finding name them so too.
  const parts = [`${listJoin(everywhere.map((n) => name(n.label)))} in ${listJoin(all.map(marketInProse))}`];
  for (const n of partial) {
    const ms = all.filter((m) => n.paths[m]);
    parts.push(`${name(n.label)} in ${listJoin(ms.map(marketInProse))}${ms.length === 1 ? " only" : ""}`);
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
    text: "Where the line's sales finally go is not disclosed — an ODM sells mostly to brand owners, who do any exporting — so it is set against Korea's total cosmetics exports as a stand-in.",
  },
  { id: "none", text: "No export comparison." },
];

/** "07:00 KST (Makeup in JP at 07:20 KST)" — each read time, from the nodes' batches. */
function readTimesSentence(): string {
  const name = (label: string) => label.split("·")[0].trim();
  const later = NODES.filter((n) => n.batch !== "a").map(
    (n) => `${name(n.label)} in ${listJoin(Object.keys(n.paths).map(marketInProse))} at ${BATCH_SCHEDULE[n.batch].kst}`,
  );
  return `${BATCH_SCHEDULE.a.kst}${later.length ? ` (${later.join("; ")})` : ""}`;
}

/** Lanes the collector reads a day: one per node × marketplace path. */
export const SHELF_LANES = NODES.reduce((n, node) => n + Object.keys(node.paths).length, 0);

/** Days of banked shelf history the History view reads — defined in historyNodes.ts. */
export { SHELF_HISTORY_WINDOW_DAYS };

const pctOf = (x: number) => `${Number((x * 100).toFixed(2))}%`;

/** The Exports section's omissions, from the constants that decide them. */
const EXPORTS_LEAVES_OUT: string[] = (() => {
  // The countries inside Rest of world on the market map, as its note names them (ExportsMarketMap INSIDE_ROW).
  const extras = extraPartnersText();
  const out: string[] = [
    "The newest month on the board is the board month — the newest in which World and every named partner is read for every cosmetics line and the device line. A month whose partners are not all read yet is not on the board; an older month with a partner not read is a plain gap, never a zero.",
    `A change on a base averaging under $${SMALL_BASE_USD / 1e6}mn a month is left blank; the value stays.`,
  ];
  for (const split of CODE_SPLITS) {
    // Every basis' buckets holding one side: the 2002 skin-washing line is in Other cosmetics (MFDS) too.
    const buckets = [
      ...new Set(BASIS_KEYS.flatMap((k) => BASES[k].buckets.filter((b) => b.codes.includes(split.from) !== b.codes.includes(split.to)).map((b) => b.label))),
    ];
    // A split exporters took years to move to is compared only once the earlier window starts on the settled line (settledFrom).
    const settled = settledFrom(split.period);
    const first = addMonths(settled, BREADTH_WINDOW - 1 + 12);
    const change =
      settled > split.period
        ? `a change whose window reaches it and whose earlier window starts before ${monthLabel(settled)}, while exporters were still moving to the new line,`
        : "a change spanning it";
    // "ex3402.20 (outside the basket)" is customs shorthand for PART of a subheading (six digits; a heading is four): said in words.
    const source = split.from.replace(/^ex(\S+) \((.*)\)$/, "part of subheading $1, $2");
    // The breadth count reaches back only to its first 3-month YoY on the stored months: a gap before that is on no view.
    const breadth = first > BREADTH_FROM ? `, and their breadth count has no month from ${monthLabel(split.period)} to ${monthLabel(addMonths(first, -1))}` : "";
    out.push(
      `${lineOf(split.to)?.titleEn ?? split.to} got a customs line of its own in ${monthLabel(split.period)} (from ${source}): ${change} is not compared for ${listJoin(buckets)}${breadth}.`,
    );
  }
  out.push(
    `A month with fewer than ${MIN_READABLE_SLOTS} destination slots readable, or with a destination not read, has no breadth reading (a gap in the count); the destinations' highest and lowest 3-month YoY are named only when every destination has one.`,
    "The contributions card is left out when any destination cannot be drawn: folded into the residual, Rest of world would stop being Rest of world.",
    `Dollars per kilogram is left out when more than ${pctOf(UNWEIGHED_MAX)} of either window's value was shipped with no weight, or where none is reported; a destination without a kilogram split has no row in Volume and unit value.`,
    `${unitValueBasisReason("hs3304")} ${unitValueBasisReason("mfds").replace(/^[^.]*\.\s*/, "")} Volume and unit value is left out on those bases.`,
    `The tab's values are US dollars: a $ per kg pooled over more than ${MAX_UNIT_VALUE_LINES} customs lines moves mostly with product mix, so none is printed — not in the headline (the month's volume is in tonnes), not in a chart's readout.`,
    UNIT_VALUE_3M_NOTE,
    "Quarterly and annual charts show closed periods only: the one in progress is not drawn; the quarter to date states its months.",
    "The device panel's top destinations are left out when any named country was not read for a month of the twelve.",
    "Year to date by destination, By country and the market map sum the monthly rows: a destination, country or group with a month not read in a window shows nothing for that window, and Rest of world nothing with it; a summed row (Other EU-27, a group, a market's total) shows nothing when any of its countries is not read.",
    `The market map leaves off a country without a complete 24 months, and one whose 12 months to a year earlier averaged under the small-base bar (named under the plot); ${extras ? `of the countries inside Rest of world, only ${extras} read one by one, so no other is on it` : "countries inside Rest of world are counted only in its total, so none is on it"}.`,
    "What each market buys shows no index for a destination with a month not read in either 12-month window, and no year-earlier arrow for a category the destination took none of a year earlier.",
    REVISION_RULE,
    REVISION_SCOPE,
    "Exports' amber R marks material customs revisions only; the grey R in Companies › 10-year view (Show the numbers) marks a figure as printed in a later report's comparative column.",
    `The long run draws one unbroken run of complete calendar years; the year in progress is compared only with the same months a year earlier. A year, a share or a growth period is not drawn when it cannot be computed on the series' current definition after it settled — a line not yet created (sheet masks before Oct 2019, home beauty devices before ${monthLabel(DEVICE_LINE.since ?? LONG_RUN_FROM)}), a definition change inside it (Other cosmetics in 2019, when sheet masks got their own line), years before such a change (until Oct 2019 Other cosmetics also held fabric sheet masks) or a split exporters were still moving to (Sheet masks' and Other cosmetics' shares and growth rates start in ${MASK_SETTLED}, the first complete year after the move) — or when a member was not read, or, for a growth period, when the start year is under $${(12 * SMALL_BASE_USD) / 1e6}mn; the view's Method lists each one.`,
  );
  return out;
})();

/** Brands whose parent is not established (the map's unresolved bucket). */
function unestablishedBrands(): string[] {
  return KBEAUTY_COMPANIES.filter((c) => c.confidence === "unresolved").flatMap((c) => c.brands.map((b) => b.brand));
}

/** Read-throughs reported but not disclosed, or with no scope, by company. */
function undisclosedReadThroughs(): string {
  const names = KBEAUTY_COMPANIES.filter((c) => (c.readThrough ?? []).some((rt) => !rt.disclosed || !(rt.brands?.length || rt.skus?.length))).map((c) => c.nameEn);
  return names.length ? `on ${listJoin(names)}` : "none at present";
}

/**
 * The Silicon2 table's step from its last full year to its first quarter, from
 * the periods (as silicon2Ranking's SILICON2_FIRST_QUARTER and
 * SILICON2_LAST_YEAR, which the table's header reads).
 */
function silicon2Step(): string {
  const quarter = SILICON2_PERIODS.find((p) => p.includes("Q"))!;
  const year = SILICON2_PERIODS[SILICON2_PERIODS.indexOf(quarter) - 1];
  return `The columns are full years to ${year}, then quarters, so a move into ${quarter} sets a quarter's rank against ${year}'s.`;
}

/** "Japan on Beauty from 20 Sep 2026" — each market that joined a ladder late, dated as the entry dates its days. */
function lateMarkets(): string {
  const parts = NODES.flatMap((n) => Object.entries(n.since ?? {}).map(([m, d]) => `${marketInProse(m)} on ${n.label.split("·")[0].trim()} from ${dayLabel(d)}`));
  return parts.length ? listJoin(parts) : "none";
}

/** "Amazon UK, Germany, France and Spain" — the board's own marketplace labels. */
function amazonList(ms: string[]): string {
  return `Amazon ${listJoin(ms.map((m) => (MARKET_LABEL[m] ?? m).replace(/^Amazon /, "")))}`;
}

/**
 * "LG H&H's Physiogel rights cover Asia-Pacific and North America (as filed)
 * …" — one sentence per brand whose rights are split by territory, from the
 * `BrandOwnership.rights` the matcher reads. It says what the filing
 * establishes and how the board counts, and no more: who holds the brand
 * outside the territory is not the board's claim to make (a parallel-imported
 * Korean pack on amazon.de would still be LG H&H's product), only that a
 * listing there is not counted.
 */
export function territorySentences(): string[] {
  const all = MARKETS.map((m) => m.marketplace);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const c of KBEAUTY_COMPANIES) {
    for (const b of c.brands) {
      if (!b.rights || seen.has(b.brand)) continue;
      seen.add(b.brand);
      const inside = all.filter((m) => b.rights!.markets.includes(m));
      const outside = all.filter((m) => !b.rights!.markets.includes(m));
      out.push(
        `${c.nameEn}'s ${b.brand} rights cover ${b.rights.territory} (as filed), so a ${b.brand} listing counts as a K-brand slot on ${amazonList(inside)} only` +
          (outside.length ? `; on ${amazonList(outside)} it is not counted.` : "."),
      );
    }
  }
  return out;
}

const LATIN = /[a-z]/i;
/** The script a non-Latin name is written in, as the reader knows it. */
const scriptOf = (n: string) => (/[가-힣]/.test(n) ? "Korean" : /[ァ-ヺ]/.test(n) ? "Japanese" : "Latin");

/**
 * The names the matcher is denied (`BrandOwnership.neverMatch`), and how each
 * of those brands is still read — from the map itself, the way `aliasesFrom`
 * reads it.
 *
 * Stated flatly: a denied name is never matched, anywhere — not "where
 * ordinary copy writes it", which reads as a judgment made title by title.
 * The second sentence says what each brand is left with, because a list of
 * denials alone lets a reader assume the brands are still counted: one left
 * with only its Korean name is not counted on a listing titled in Latin
 * script, and some are read only through their product lines. English body
 * copy: a Korean or Japanese denied name is named by its script, not printed
 * (the English-labels rule).
 */
export function deniedNamesSentence(): string {
  const listed: string[] = [];
  const asOther: string[] = [];
  const byLines: { brand: string; example: string }[] = [];
  const byName: string[] = [];
  const scriptOnly = new Map<string, string[]>();
  const silent: string[] = [];
  const seen = new Set<string>();
  for (const c of KBEAUTY_COMPANIES) {
    for (const b of c.brands) {
      const denied = b.neverMatch ?? [];
      if (!denied.length || seen.has(b.brand)) continue;
      seen.add(b.brand);
      const own = normalizeAlias(b.brand);
      const banned = new Set(denied.map(normalizeAlias));

      // What is denied: Latin names as the brand writes them; a Korean or
      // Japanese one by its script.
      const scripts = [...new Set(denied.filter((n) => !LATIN.test(n)).map(scriptOf))];
      const latinDenied = denied.filter((n) => LATIN.test(n));
      for (const n of latinDenied) {
        if (normalizeAlias(n) !== own) listed.push(`${b.brand}'s ${n}`);
        else listed.push(scripts.length ? `${n} (in Latin and ${listJoin(scripts)})` : n);
      }
      if (!latinDenied.length) for (const sc of scripts) listed.push(`${b.brand}'s ${sc} name`);

      // What is left to read it by.
      const readable = [b.brand, b.brandKo, b.brandJa, ...(b.aliases ?? [])].filter(
        (x): x is string => !!x && !banned.has(normalizeAlias(x)),
      );
      const latin = readable.filter((n) => LATIN.test(n));
      const lines = latin.filter((n) => normalizeAlias(n).startsWith(`${own} `));
      const others = latin.filter((n) => !lines.includes(n));
      if (!readable.length) silent.push(b.brand);
      else if (!banned.has(own)) byName.push(b.brand);
      else if (others.length) asOther.push(`${b.brand} is read as ${listJoin(others)}`);
      else if (lines.length) byLines.push({ brand: b.brand, example: lines[0] });
      else {
        const key = listJoin([...new Set(readable.map(scriptOf))]).replace(/ and ([^ ]+)$/, " or $1");
        scriptOnly.set(key, [...(scriptOnly.get(key) ?? []), b.brand]);
      }
    }
  }
  const one = (xs: unknown[]) => xs.length === 1;
  const latinReads = [...asOther];
  if (byLines.length) {
    const who = byLines.map((x) => x.brand);
    latinReads.push(
      `${listJoin(who)} ${one(who) ? "is" : "are"} read only by ${one(who) ? "its" : "their"} product lines (e.g. ${byLines.map((x) => x.example).join(", ")})`,
    );
  }
  if (byName.length) latinReads.push(`${listJoin(byName)} ${one(byName) ? "is" : "are"} read by ${one(byName) ? "its" : "their"} brand ${one(byName) ? "name" : "names"}`);
  const parts: string[] = [];
  if (latinReads.length) parts.push(`In Latin script, ${listJoin(latinReads)}`);
  for (const [script, who] of scriptOnly) {
    parts.push(
      `${listJoin(who)} ${one(who) ? "is" : "are"} read only by ${one(who) ? "its" : "their"} ${script} ${one(who) ? "name" : "names"}, so a listing that names ${one(who) ? "it" : "them"} in Latin script alone is not counted`,
    );
  }
  if (silent.length) {
    parts.push(`${listJoin(silent)} ${one(silent) ? "has" : "have"} no name left to match, so ${one(silent) ? "it is" : "they are"} never counted`);
  }
  return (
    `These names are never matched, because ordinary copy or another company's product can write them too: ${listJoin(listed)}.` +
    (parts.length ? ` ${parts.join("; ")}.` : "")
  );
}

/**
 * The market-wide turnover rule (history.ts rule 2, `spansTurnover`), stated
 * once, among the Amazon entry's Limits (it leaves nothing out, so it is not
 * under the leaves-out heading), as four bullets: what one is and where it is
 * dated; that it is labelled, never excluded (adjusted for nowhere,
 * withholding nothing by itself, while the gates below still apply) and read
 * in two halves, where the dashed rule marks it; which figures carry the
 * label — spanning it, or including days within TURNOVER_HORIZON_DAYS after
 * it, pairs of days too, never one read's snapshot — and that how long its
 * effect lasts is not inferred; then Japan, out of the rule by its own scope
 * (no cause named: the reads show the turnover, not its cause). What the reads
 * to 21 Oct 2026 showed around 8 Oct is a bullet of its own
 * (TURNOVER_8_OCT_FINDING).
 */
export const MARKET_WIDE_TURNOVER_RULE: readonly string[] = [
  // The rule's clause is the History card's own (historyText.TURNOVER_RULE_CLAUSE): one sentence in both places.
  `A market-wide turnover is a read on which ${TURNOVER_RULE_CLAUSE} (the reads show the turnover, not its cause); each is dated on its own card in ${SHELF_HISTORY}.`,
  `A turnover is labelled, never excluded: nothing is adjusted for it, it withholds nothing by itself, moves are shown as recorded, including a market whose own pair of reads holds the turnover, and no run is cut; the gates below still apply (a turnover can bring in untitled slots). ` +
    `A figure whose days span a turnover is read in two halves, before the turnover and from it: the backdrop strips and the Longevity by listing rows in ${SHELF_HISTORY} mark the day with a dashed rule, and the turnover's card gives each market's K-brand slots on the read before and on the day. ` +
    // The Track record's other counts are not split: say so here, the halves rule's one statement (still no "market-wide").
    // "Read across the turnover", not "count all 30 days": a spiker's newness test reads the lane's whole bank, not 30 days.
    `The Track record does so for its K-brand figures (in two halves at one turnover, and one more part for each further turnover), and every read still counts in its K-brand figure for all ${TRACK_WINDOW_DAYS} days; its classes, spikers, overlap and order are not split: they are read across the turnover, under the lane's label.`,
  "A figure in any Western market carries the turnover's label, read that day or not, when the turnover's date falls within the days it covers: from the first day of its earlier window to the last of its later one, or, for a pair of days (the Shelf lede, the Brands tile and What changed's line for it, a market's own pair in Today and Movement), after the first day and by the second. " +
    "When the turnover is a figure's first day, the label says the figure starts on it, with no day before it; for a comparison, that its earlier window opens on it. " +
    `A figure whose days all fall after the latest turnover is labelled too while they include a day within ${TURNOVER_HORIZON_DAYS} days (${TURNOVER_HORIZON_DAYS / 7} weeks) of it, whether or not the lists have returned to their earlier levels: a change, a pair of days, or a 7- or 30-day level, never one read's snapshot. How long a turnover's effect lasts is not inferred.`,
  `Japan is never counted toward a market-wide turnover or labelled by one (the rule reads the ${SALE_QUORUM_MARKETS.length} Western markets); a turnover in Japan past ${pctOf(TAXONOMY_BREAK_CHURN)} is a reshuffle (below).`,
];

/**
 * What the reads to 21 Oct 2026 showed around the 8 Oct turnover (framing
 * point 4), dated so it cannot drift as reads accumulate, and said only where
 * the comparison passes the gates the board applies to its own changes
 * (AMAZON_LEAVES_OUT[0]: at least WINDOW_OK_DAYS days read in each window, no
 * reshuffle between them, mean untitled slots a day within BARE_TOLERANCE).
 * Measured on the banked reads (/api/kbeauty/history, 22 Oct 2026): mean
 * K-brand slots a read, 22 Sep–7 Oct → 8–14 Oct → 15–21 Oct, [days read],
 * (untitled slots a day) —
 *   Beauty            US 15.3 → 29.1 → 16.0 [16/7/7] (4.4/2.9/2.4)
 *                     UK 11.0 → 26.8 → 13.5 [16/4/2] (2.8/4.3/3.0)
 *                     DE 16.5 → 23.4 → 16.5 [15/5/2] (2.1/1.8/6.0)
 *                     FR 17.1 → 25.0 → 16.3 [15/2/3] (1.2/2.5/4.0)
 *                     ES 21.4 → 35.3 → 23.1 [16/7/7] (3.8/1.0/2.1)
 *   Facial skin care  US 31.2 → 43.6 → 34.6 [16/7/7] (6.9/6.0/5.9)
 *                     UK 31.3 → 39.8 → 33.3 [16/5/3] (5.3/4.8/6.0)
 *                     DE 36.7 → 42.2 → 40.0 [14/5/2] (5.1/6.0/5.0)
 *                     ES 33.9 → 43.0 → 37.6 [15/7/7] (6.5/5.0/3.1)
 * France was not compared on either list for the gate's reason, its days
 * read: 2 in the week from 8 Oct on Beauty (8 and 12 Oct), 3 on Facial skin
 * care (11, 12 and 14 Oct); France's Facial skin care list was read on 6 Oct
 * and then 11 Oct, so the 8 Oct turnover counted four markets on that list.
 * "Lower" compares the week after with the week from 8 Oct only, never with
 * a level before it ("again" read as one): Spain's Beauty rise is not
 * compared, and Spain's Facial skin care untitled slots differ by 3.4 a day
 * between 22 Sep–7 Oct and 15–21 Oct, so no return to an earlier level is
 * claimed. Each comparison carries its own read counts: one trailing "each
 * read on all 7 days of both weeks" (to 2026-10-22) could be taken to cover
 * the UK and Germany, read on 4 or 5 days of the week from 8 Oct.
 */
export const TURNOVER_8_OCT_FINDING =
  "In the reads to 21 Oct 2026, K-brand slots ran higher in the week from the turnover of 8 Oct than over 22 Sep–7 Oct in the US, the UK and Germany on both lists (the UK and Germany read on 4 or 5 of that week's 7 days) and in Spain on Facial skin care; " +
  "and lower in the week after (15–21 Oct) than in the week from 8 Oct in the US and Spain on both lists (each read on all 7 days of both weeks). " +
  "The rest is not compared, by the gates below: France's week from 8 Oct rests on 2 reads on Beauty and 3 on Facial skin care, Spain's Beauty untitled slots went from 3.8 a day to 1.0 between 22 Sep–7 Oct and the week from 8 Oct, and in the week after, the UK, Germany and France were read on 2 or 3 days. " +
  "On Facial skin care the 8 Oct turnover counted four markets: France was not read that day.";

/** The Amazon and Shelf omissions, from the constants that decide them. */
const AMAZON_LEAVES_OUT: string[] = [
  `A change between two windows is shown only where each ${SHELF_WINDOW_DAYS}-day window has at least ${WINDOW_OK_DAYS} days read (${MIN_HISTORY_DAYS} in each ${COMPANY_SHELF_WINDOW_DAYS}-day window of On Amazon), the list was not reshuffled between them (a reshuffle, below), and the two windows' mean untitled slots a day differ by less than ${BARE_TOLERANCE}; otherwise the cell is blank. A change of less than ${FLAT_SLOTS} slot either way is flat.`,
  `A top owner is named, on the Overview and in Who holds the K-beauty shelf, only where its ${SHELF_WINDOW_DAYS}-day window has at least ${WINDOW_OK_DAYS} days read; on fewer the cell is blank.`,
  `A list with fewer than ${MIN_HISTORY_DAYS} banked days is not offered in History; a lane with fewer than ${MIN_HISTORY_DAYS} days read is not shown in Who holds the K-beauty shelf or On Amazon, and a block with none is left out. Inside a list History offers, each market is read from its own first day, so a market read on fewer days appears there over the days it was read.`,
  `No coverage chip is printed: a mean is shown whenever it passes the gates above, even when the days read are under ${pctOf(READ_COVERAGE_WARN)} of the days collected; it is a mean over the days read, never over days filled in, and On Amazon's sentence names the days it was read on. A market whose newest read is older than the others' prints its own date.`,
  `A read with fewer than ${pctOf(MIN_LADDER_COMPLETENESS)} of its slots is rejected: that market is left out of the day's views. ` +
    `When more than ${pctOf(TAXONOMY_BREAK_CHURN)} of a list's listings turned over since a market's read before, ${BREAK_SCOPE} (a reshuffled list, or days not read in between), the list is shown but its movement (up, down, new, dropped) is not compared, History cuts runs there, and a change whose windows span that day is left out. ` +
    `A rank move under ${MOVE_THRESHOLD} places is flat.`,
  `A market that joined a list late is read from its first day (${lateMarkets()}): the days before are not on its strip.`,
  "Day-over-day reads (the Shelf lede, Movement's ALL, the Overview's Brands tile) pool only the markets read on both days of the newest pair; a market on another pair of days is read under its own chip, with its own dates. A market with no usable prior read is left out of them.",
  "A top listing's share is shown in History only as an upper bound (≤), where it outranked every untitled slot on every day; On Amazon names a share among titled listings as such.",
  // Quoted as the column heads it (ShelfConcentration, and Derived signals' leaves-out).
  `'First seen ≥${INCUMBENCY_DAYS} days ago' is counted from a listing's first read, however few reads it was on the list after. The first read can be no earlier than the first banked day, so a listing already on that day may have been on the list earlier; the column opens once a market has ${INCUMBENCY_MIN_SPAN} days of collection.`,
  `Brands whose parent is not established show no owner, chip, ticker, rail or lane: ${listJoin(unestablishedBrands()) || "none"}.`,
  "Owners with no attributed slot on any day of the window are not rows: an untitled slot or a title the map does not match may still hold their listings.",
  ...territorySentences(),
  deniedNamesSentence(),
];

/**
 * The US related-party line (the imports entry's limits), transcribed from the
 * Census Bureau's related-party trade file rp_naics6_2021_to_2025.csv (latest
 * report 2025, released 7 Jul 2026;
 * https://www.census.gov/foreign-trade/Press-Release/related_party/index.html),
 * NAICS 325620 "Perfumes, makeups and other toiletries", 2025, Imports (for
 * consumption, at customs value), in whole dollars — read 2026-10-16. "All
 * countries" is the sum of every country row: the file has no World row and no
 * regional aggregates. Related is the importer's own R/N flag on each entry
 * (19 USC 1401a(g)(1): among other ties, 5% or more of the voting shares);
 * entries without a flag are "not reported" and stay in the total, so a
 * related share is a floor (Korea's not reported: $397,359 in 2025). Only the
 * three shares are printed, never a value and never a reading of them.
 *
 * `mix`: each named origin's 2025 imports for consumption at customs value by
 * HS heading (Census API imports/hs, CON_VAL_YR at 2025-12, COMM_LVL HS4, read
 * 2026-10-16: Korea CTY_CODE 5800, France 4279) — what each "about" in the
 * line is computed from, so the two origins set side by side are each given
 * their own product mix. HS 3303–3307 sum to 100.35% of Korea's NAICS 325620
 * and 100.21% of France's, so the concordance holds. Next refresh: the 2026
 * report, about July 2027.
 */
export const US_RELATED_PARTY = {
  year: 2025,
  naics: "325620",
  korea: { total: 2_004_142_160, related: 130_580_402 },
  france: { total: 3_536_677_933, related: 1_931_143_118 },
  all: { total: 15_609_999_808, related: 5_855_652_148 },
  mix: {
    korea: { hs3304: 1_798_710_386 },
    france: { hs3304: 992_530_909, hs3303: 2_463_759_516 },
  },
} as const;

/** "6.5%" — a related share to one decimal. */
const sharePct = (x: { total: number; related: number }) => `${(Math.round((x.related / x.total) * 1000) / 10).toFixed(1)}%`;

/** "90" — a part of an origin's NAICS total to the nearest ten percent, the precision "about" carries. */
const aboutPct = (part: number, total: number) => Math.round((part / total) * 10) * 10;

/**
 * The related-party fact line: three shares, their basis, and what the line is
 * not. It leads with the measure and names each share's own denominator — the
 * imports FROM that origin — so no figure reads as an origin's share of all
 * related-party imports (Korea's would be 2.2%, not 6.5%). Korea and France
 * each get their product mix inside NAICS 325620 (France's is mostly perfume),
 * as facts, with no reading of either.
 */
export function relatedPartySentence(r: typeof US_RELATED_PARTY = US_RELATED_PARTY): string {
  const ko = aboutPct(r.mix.korea.hs3304, r.korea.total);
  const fr = aboutPct(r.mix.france.hs3304, r.france.total);
  const frPerfume = aboutPct(r.mix.france.hs3303, r.france.total);
  return (
    `The share of each origin's US imports traded between related parties (related through, among other ties, 5% or more of the voting shares, as importers flag each entry), from the Census Bureau's related-party trade data: ` +
    `perfumes, make-up and toiletries (NAICS ${r.naics}, imports for consumption at customs value), ${r.year}: ${sharePct(r.korea)} of imports from Korea, ${sharePct(r.france)} of those from France and ${sharePct(r.all)} of those from all countries. ` +
    `Annual; shares computed by Mooboard. On the same customs-value basis, HS 3304 is about ${ko}% of Korea's NAICS ${r.naics} and about ${fr}% of France's, where perfume (HS 3303) is about ${frPerfume}%; NAICS ${r.naics} is not the HS 3304 series above and is never combined with it.`
  );
}

/**
 * Australia's year with part of HS 3304 withheld, from the constant that leaves it out (importRules.IMPORT_WITHHELD_MONTHS):
 * the month, its quarter and its year, each named from the one month.
 */
export function auWithheldSentence(months: readonly string[] = IMPORT_WITHHELD_MONTHS.AU ?? []): string | null {
  if (months.length !== 1) return null;
  const m = months[0];
  const year = m.slice(0, 4);
  const q = Math.ceil(Number(m.slice(5, 7)) / 3);
  const quarter = ["January–March", "April–June", "July–September", "October–December"][q - 1];
  return (
    `Australia's ${year}: for ${monthLabel(m)} the ABS withheld subheading 3304.99 (HTISC ${AU_WITHHELD_ITEM}, its only statistical code: beauty, skin-care and sun preparations other than lip, eye, nail and powder ones) from SITC 553.20 for every country, under its confidentiality rules, ` +
    `so its ${quarter} quarter, and the year, are incomplete: ${year} is not drawn, and no change in share is shown to or from it.`
  );
}

/**
 * Australia's history while it is not shown (importRules.AU_QUARTERS_SHIPPED): why, from the constants — the quarters outside the
 * total check's band and how far, and the month the ABS withheld an HS 3304 item (IMPORT_WITHHELD_MONTHS) — and where its years
 * start instead: the first whole calendar year of its months.
 */
export function auHistorySentence(): string {
  const [lo, hi] = AU_QUARTERS_OUTSIDE_RATIO;
  const below = (r: number) => `${((1 - r) * 100).toFixed(2)}%`;
  const years = [...new Set(AU_QUARTERS_OUTSIDE.map((q) => q.slice(0, 4)))];
  const first = Number(AU_MONTHS_FROM.slice(5, 7)) === 1 ? Number(AU_MONTHS_FROM.slice(0, 4)) : Number(AU_MONTHS_FROM.slice(0, 4)) + 1;
  const withheld = IMPORT_WITHHELD_MONTHS.AU ?? [];
  const hole = withheld.length
    ? `, and for ${listJoin(withheld.map((m) => monthLabel(m)))} the ABS withheld subheading 3304.99 (HTISC ${AU_WITHHELD_ITEM}, its only statistical code) from SITC 553.20 for every country, under its confidentiality rules`
    : "";
  return (
    `Australia before ${first}: its history is the ABS's quarterly file (Jul 2005 – Jun 2020), which is not shown. Checked against the ABS's own totals for SITC group 553 (its Data API), ${AU_QUARTERS_OUTSIDE.length} of its ${AU_QUARTERS_CHECKED} quarters, in ${years[0]}–${years[years.length - 1]}, fall ${below(hi)} to ${below(lo)} below them, outside the ${Math.round((ABS_TOTAL_BAND[1] - 1) * 100)}% each month of the monthly file must meet${hole}. ` +
    `So Australia's calendar years, its long-run share and the shares that fell over it start in ${first}, the first whole year of its months; its 12-month windows, from ${monthLabel(AU_MONTHS_FROM)}.`
  );
}

/** Australia's like-for-like start, for the measures: its threshold's last change while its quarters are shown, else its first month. */
function auLikeForLike(): string {
  return AU_QUARTERS_SHIPPED
    ? `Australia from ${monthLabel(IMPORT_FIRST_MONTH.AU)}, when its threshold for sea and air cargo, under which imports are left out, rose to A$1,000, as postal items' already was, its 12-month windows from ${monthLabel(AU_MONTHS_FROM)}, where its months start`
    : `Australia from ${monthLabel(AU_MONTHS_FROM)}, where its months start`;
}

/** The Amazon stores the import blocks read, in words: "Japan's store for Japan; Germany's, France's and Spain's for the EU-27; the US's for the US". */
function importStoresSentence(): string {
  const owner = (m: string) => `${m === "US" ? "the US" : MARKET_LABEL[m].replace(/^Amazon /, "")}'s`;
  const of = { JP: "Japan", EU27: "the EU-27", US: "the US", AU: "Australia" } as const;
  // A market whose store the board does not read (Australia) is named in leavesOut, not here.
  return (Object.keys(IMPORT_AMAZON_STORES) as (keyof typeof IMPORT_AMAZON_STORES)[])
    .filter((r) => IMPORT_AMAZON_STORES[r].length > 0)
    .map((r) => `${listJoin(IMPORT_AMAZON_STORES[r].map(owner))} ${IMPORT_AMAZON_STORES[r].length > 1 ? "stores" : "store"} for ${of[r]}`)
    .join("; ");
}

/** The 3Q26 actuals entry's words, with each company named as the Companies tab names it. */
const RESULTS_TEXT = actualsReferenceText((id) => KBEAUTY_COMPANIES.find((c) => c.id === id)?.nameEn ?? id);

/** The sources themselves; ABOUT_THE_DATA (end of file) adds the readings derived from them. */
const SOURCE_NOTES: readonly DataSourceNote[] = [
  {
    id: "amazon",
    name: "Amazon Best Sellers lists",
    feeds:
      `Shelf — Today, Movement, Track record and History; Companies — On Amazon · last ${COMPANY_SHELF_WINDOW_DAYS} days; the Overview's Shelf and Brands tiles and its exports-and-shelf rows; Exports — Korea's share (its Amazon top 100 rows); ` +
      "Reference profiles (the lists and markets where a company's own brands held an attributed slot, over the days read)",
    measures:
      `The order of Amazon's Best Sellers top 100 on ${NODES.length} lists, read in ${SHELF_LANES} lanes (a lane is one market on one list): ${ladderSentence()}. ` +
      "Each listing's title is matched to a brand in the universe map on whole words — punctuation and accents normalised, Japanese katakana names included, the longest matching brand name winning — then to the company that owns it and the ticker that carries it. " +
      `${K_BRAND_DEFINITION} ${FLOOR_ROUNDING}`,
    cadence:
      `Read once a day at ${readTimesSentence()}; the board's reads are cached for 15 minutes, and a copy up to an hour older may be shown while it refreshes; ${SHELF_TRACK_RECORD}'s answer is cached for up to 6 hours at a time (at least 15 minutes), so a new morning's reads show from about 07:30 KST, and a copy up to a day older may be shown while it refreshes; the view prints the dates its figures rest on. ` +
      `History reads a window of the last ${SHELF_HISTORY_WINDOW_DAYS} calendar days of banked reads. A day that failed to read is a gap — never filled in.`,
    limits: [
      RANK_DEFINITION,
      SLOT_DEFINITION,
      // "Untitled" is kept for a slot still without a title AFTER this borrowing (the Measures rule, the coverage line). kb_slot banks rank and
      // ASIN only, and every banked day is hydrated from the CURRENT kb_asin cache, keyed (asin, marketplace), which putCapture upserts with the
      // latest title read (shelfStore.supabase putCapture, getHistory, getLatestPair): a later read can title an earlier day's slot, and a
      // retitled listing re-attributes every day it held a slot (kb_asin_obs keeps the earlier titles; the board does not read them back).
      "Amazon renders full detail for about 60 of the 100 slots on each read; the rest arrive without a title (rank and ASIN only). The board banks each slot's rank and ASIN, and gives it the newest title it holds for the same ASIN on the same marketplace: every banked day is attributed with those titles, so a past day's count can change. It rises when a later read titles one of its slots, and when Amazon retitles a listing, one of its slots can fall out of the count or pass to another brand. One never seen with a title stays untitled.",
      LISTING_DEFINITION,
      RATINGS_DEFINITION,
      "Only Amazon is read. Olive Young, duty-free and China are not, so a company absent from a list may simply sell elsewhere — each company's channel materiality is a declared judgement, shown on its profile.",
      // Cadence says what a failed day is ("a gap — never filled in"): pointed to, not said twice.
      // The UK clause is dated, as the 8 Oct finding beside it is: "lately" had nothing to be read against; and it names its list, as
      // the two lists' counts differ. The 30 days 22 Sep–21 Oct 2026, read on (History's own read days, 22 Oct 2026):
      //   Beauty:            the UK 22 (all 16 to 7 Oct, then 6 of 14), Germany 22, France 20, Japan 13, the US and Spain 30;
      //   Facial skin care:  the UK 24 (all 16 to 7 Oct, then 8 of 14), Germany 21, France 20, Japan 10, the US 30, Spain 29.
      // Germany stays among the "often": it was refused at least as often as the UK on both lists (8 days and 9, against 8 and 6).
      // The pointer to Cadence is its own clause: two parentheses side by side read as one aside.
      "Amazon sometimes answers the collector with its automated-access check, or with a short or empty page — most often in Japan, often in France and Germany, and in the UK too, read on 22 of the 30 days to 21 Oct 2026 on Beauty (24 on Facial skin care); the gaps are under Cadence and lag.",
      ...MARKET_WIDE_TURNOVER_RULE,
      TURNOVER_8_OCT_FINDING,
    ],
    leavesOut: AMAZON_LEAVES_OUT,
  },
  {
    id: "customs",
    name: "Korea Customs exports",
    feeds: "Exports — Monthly and the long run; Companies (each company's market growth, at its mix or its one comparator); the Overview's Exports and Companies tiles and its exports-and-shelf rows",
    measures:
      "Korean cosmetics exports by destination and HS line, in FOB US dollars and net kilograms — Korea Customs Service trade statistics via data.go.kr (item × country, dataset 15100475; item × World, 15101609). " +
      "Cosmetics are the 33 HSK10 lines of the export basket of the Korea Cosmetic Industry Institute (KCII); home beauty devices (8543702020) are kept on a panel of their own. " +
      `The long run reads the same lines in complete calendar years, from ${monthLabel(LONG_RUN_FROM)} at the earliest, in US dollars only; its switch names the first year it draws once the board has read it, on any Exports view.`,
    cadence: `Monthly. ${RELEASE_CADENCE} The board checks daily from the 15th to the 28th at about 10:10 KST. ${EARLIEST_HELD_NOTE}`,
    limits: [
      ...EXPORT_GUARDRAILS,
      "No seasonal adjustment; a month moved by Seollal or Chuseok is flagged (calendar-shifted).",
      `The long run never starts before ${monthLabel(LONG_RUN_FROM)}, the month the skin-washing line 3401300000 was created from part of a subheading outside the basket: before it the totals on the All cosmetics and Ministry of Food and Drug Safety (MFDS) bases are a different basket, so nothing is drawn across the change. The API itself reaches back to Jan 1995.`,
      // Checked 2026-10-09 against the published yearly totals (kept out of the
      // repo, never displayed): the Korea Cosmetic Association's 2001–2019
      // tables list 28–30 lines with none of the board's four soap lines, and
      // soap is 90–101% of each year's gap; MFDS's 2022 release prints the same
      // figures for 2017–2019. The board's 2020–2025 totals sit $0.05–0.38mn
      // above MFDS's — a totals match only: MFDS publishes no code list, so
      // "the same lines" is an inference and is worded as one. Words only — no
      // published figure is restated here.
      "Before 2020 the yearly cosmetics export totals most often cited — the Korea Cosmetic Association's, the same figures MFDS published for 2017–2019 — count fewer customs lines than the board's All cosmetics and MFDS basis totals — chiefly, they leave out bar and other soap (3401.11, 3401.19, 3401.20) — so they run below those totals. From 2020 MFDS's published totals agree with the board's to within $1mn a year, which suggests they count the same lines (MFDS does not publish its code list).",
      "Two single-month entries to China — Dec 2004 under shampoo and Dec 2010 under the functional line — are shown as published and lettered a and b, with their figures, wherever the long run reaches their years on a basis that holds the line, and on the next year's YoY, whose base holds them; each mix view says once which years' shares are of a World total that holds one. Nothing is adjusted, and the charts exclude nothing — the record line skips the windows that hold them (Derived signals).",
      ...RESIDUAL_ENTRIES.map(residualEntrySentence),
      "Home beauty devices are not chained to their pre-2007 code (8543891020, the same title): no Korea Customs ten-digit link table between the two was found.",
      "Not counted: a few small rows Korea Customs filed under six-digit codes only, in Jul–Dec 2016, which are in no ten-digit line. 3307902000 (scented sachets, never in the basket) was deleted in Jan 2022; by the code structure such goods can only fall in 3307909000 from then, and no break is declared for it.",
      `Months older than the 13 re-read at each monthly release stay as Korea Customs served them when the board last read them (${HISTORY_READ_TEXT}), and whether Korea Customs restates months that old is not known. The long run marks no revision: for every month before ${monthLabel(addMonths(EARLIEST_RELEASE_HELD, -1))}${REGIONS.filter((r) => r.firstRead).map((r) => ` (${r.label}'s, before ${monthLabel(addMonths(r.firstRead!.release, -1))})`).join("")}, the earliest figure the board holds is the first release the board read it from (${releaseLabel(EARLIEST_RELEASE_HELD)}${REGIONS.filter((r) => r.firstRead).map((r) => `; ${r.label}'s, ${releaseLabel(r.firstRead!.release)}`).join("")}), not a first print.`,
    ],
    leavesOut: EXPORTS_LEAVES_OUT,
  },
  {
    id: "imports",
    name: "Importers' trade statistics — Japan, the EU-27, the US and Australia",
    feeds: "Exports — Korea's share",
    measures:
      "Korea's share of each importer's own imports of HS 3304 (make-up and skin-care preparations, including sunscreens and nail preparations), by value, computed inside that importer's statistics: " +
      "Japan's Ministry of Finance trade statistics (imports by country of origin, all origins; the e-Stat files, in yen), Eurostat Comext DS-045409 (EU-27 imports from outside the EU by country of origin, in euros; EU members are not in the count) " +
      "and the US Census Bureau's international trade data (general imports — every arrival from abroad, bonded warehouses and foreign-trade zones included — by country of origin, or of shipment where the origin cannot be determined, all origins, at CIF value, in dollars; read through the Census Bureau Data API). " +
      // The files carry no HS code: the match is the UN's HS–SITC correspondence (553.20 ↔ HS 3304) and the ABS's concordance (5489.0 Appendix 6.2),
      // not the files' wording — their label for 553.20 (importSource.NFDH_COMMODITY_TEXT, which the parser checks on every monthly row; the quarterly
      // file has no label) differs from HS 3304's heading. The quarters only while they are shown (importRules.AU_QUARTERS_SHIPPED).
      `Australia's: the Australian Bureau of Statistics' international merchandise trade as published on the National Freight Data Hub (Department of Infrastructure) — imports by country of origin, all origins, at FOB value, in Australian dollars — monthly from ${monthLabel(AU_MONTHS_FROM)}${AU_QUARTERS_SHIPPED ? ", and by calendar quarter from Jul 2005 to Jun 2020, the quarters giving calendar years only" : ""}; coded in SITC, not HS: basic heading 553.20, which the UN's HS–SITC correspondence and the ABS's own concordance match to HS 3304 exactly — all five of its subheadings, and nothing else (the files the board reads carry no HS code, and their own label for 553.20 is worded differently from HS 3304's heading). ` +
      `${AU_TOTAL_CHECK} ` +
      `${NFDH_ATTRIBUTION} ` +
      `${IMPORT_SCOPE_EXCLUDES} ` +
      `Over the latest full 12 published months and by calendar year, with Korea's rank among countries of origin; a change in share only between like-for-like windows (Japan from ${monthLabel(IMPORT_FIRST_MONTH.JP)}, where the stored series starts; the EU-27 from ${monthLabel(IMPORT_FIRST_MONTH.EU27)}, the first month after the Brexit transition, from which goods from Great Britain are declared at EU customs and recorded by country of origin like any non-member's; the US from ${monthLabel(IMPORT_FIRST_MONTH.US)}, the first month the Census Bureau's API carries; ${auLikeForLike()}). ` +
      "Long-run share: Korea's share and rank in the first and the newest calendar year drawn, with each year's change on the year before in the chart's readout. " +
      `Shares that fell most: the other origins whose printed share fell most over the same two years as the long-run share and over the latest 12 months against a year earlier — up to ${FELL_MAX}, more only where a printed tie falls at the cut, none under ${FELL_MIN_PP.toFixed(1)}pp — from the same windows and printed shares as Korea's. ` +
      `${WEIGHT_ROW_LABEL}: imports from Korea over the latest 12 months against the same months a year earlier — the growth of their value, of their weight and of their value per kg, the same value-per-kg growth for all other origins in that importer's count combined (its total less Korea; for the EU-27, imports from outside the EU less Korea's), and Korea's share by weight beside its share by value. Each value and value-per-kg growth rate is of the importer's own yen, euros or dollars, as the row names, and is never converted. ` +
      "Weight is the kilograms each importer publishes beside the value: for Japan from the same e-Stat files, for the EU-27 from the same Comext call (quantity in hundreds of kilograms), and for the US from a second call to the Census Bureau's API, by ten-digit line summed to HS 3304, whose values must add up to the first call's month by month, or that month has no weight. " +
      `Amazon top 100: K-brand slots in the board's own read of the Amazon Best Sellers Beauty top 100 (Amazon Best Sellers lists) — ${importStoresSentence()} — each store on its own line: the mean over the days read in the ${SHELF_WINDOW_DAYS} days to its newest read day, with their number when fewer.`,
    cadence:
      "Monthly. Japan's file for a month appears on e-Stat near the end of the following month; Comext publishes around the middle of the month, about six weeks after the month ends; the Census Bureau publishes a month on its monthly trade release day, about five weeks after the month ends. " +
      "Japan's newest month is provisional until its detailed release a month later, which replaces it. The US revises its months once a year: each June the Census Bureau recompiles the three years before. " +
      // Only what is on record: the NFDH dataset lists the file's frequency as monthly; the imports file the board read is of 7 Jul 2026 (to Apr 2026); the
      // exports file was replaced on 15 Oct. Nothing on record says when the next imports file comes, so no interval and no lateness is said. What a
      // re-statement does is said once, in "The board checks weekly" below. A new month waits for the Table 92 check (importRules.AU_TABLE92_CHECKED_THROUGH; the
      // leaves-out line below). The quarters only while they are shown.
      "Australia's monthly file is listed as monthly, and a new file may restate earlier months; a new month is shown once checked against the ABS's list of items withheld for confidentiality. " +
      (AU_QUARTERS_SHIPPED ? "Its quarterly history (Jul 2005 – Jun 2020) is a file frozen since 2022, not replaced when the ABS revises. " : "") +
      "The board checks weekly, on the 1st, 8th, 15th and 22nd at 21:00 KST (Australia's file at 21:30 KST, downloaded only when it has changed); a re-statement replaces the stored value. Its reads are cached for six hours, and a copy up to a day older may be shown while it refreshes.",
    limits: [
      "A share of imports, not of the market: Japan's imports leave out goods made in Japan, the EU-27's leave out goods made in any EU member, US imports leave out goods made in the US, and Australia's leave out goods made in Australia, but for the few it re-imports.",
      "Goods made in Korea, whatever the brand: Korean-made goods for foreign brands count; K-brands made abroad do not.",
      "Each importer's customs assign the code: some Korean sheet masks sit in 3304 in EU data and in 3307 in Korea's, so this is not the Korean exports HS 3304 basis, and it is not reconciled with Korea's export figures.",
      // Checked 2026-10-09 against Japan Customs' own trade statistics search
      // (the check's scripts and files kept out of the repo; these figures
      // never displayed): on 3303+3304+3305+3307 France led in 2021 (¥65.1bn
      // against Korea's ¥62.6bn; its perfume alone ¥14.2bn, Korea's ¥0.1bn)
      // and Korea in 2022 (¥78.5bn against ¥77.7bn) — the association's own
      // 2022 totals are a few lines narrower. On 3304 alone Korea led in 2021
      // (31.2% against France's 28.3%). Words only — no published figure is
      // restated here.
      "Widely cited figures for Japan's cosmetics imports — the Cosmetic Importers Association of Japan's — also count perfume and hair care: on that wider set France, on the strength of its perfume, was still ahead in 2021, so those totals put Korea first only from 2022. On HS 3304 alone Korea was already first in 2021.",
      // Japan Customs' basic circular on trade statistics (21-2(1)): small-value
      // goods are those whose value per statistical-code line of the declaration
      // is ¥200,000 or less — per line, not per article (nearly every cosmetic
      // article is under ¥200,000, and the data plainly counts them).
      "Japan leaves out goods of ¥200,000 or less per line of a customs declaration (one statistical code), such as most cross-border e-commerce parcels; they are in neither Korea's figure nor the total.",
      // The Census Bureau's Guide to Foreign Trade Statistics (sec2, read
      // 2026-10-12): imports are fully compiled on shipments over $2,000 ($250
      // for certain quota items); smaller ones are rolled up into the product
      // detail where they can be — those are in HS 3304 — and the rest are
      // estimated per country under 9999.95.0000, in no product. Korea's
      // 9999.95 line, the dates and the HS 3304 checks: importRules.IMPORT_FIRST_MONTH.
      "The US records goods by product for shipments over $2,000 and some smaller ones; the rest the Census Bureau estimates by country only, so they are in neither Korea's figure nor the total.",
      // De minimis (Section 321) parcels were not in Census trade data before
      // the exemption ended (NBER w32607). The limit was $200 until TFTEA s. 901
      // raised it to $800 from 10 Mar 2016 (CBP Dec. 16-13), so parcels of
      // $200–$800 left the data then: inside the run from Jan 2010, named with
      // the same check. Only the dates and HS 3304's checks are stated: no
      // Census statement says where the parcels are recorded since 2025, and
      // the low-value estimate is no clear witness — China's rose from May
      // 2025, the other countries' only modestly, Korea's not until Dec 2025;
      // in 2016 it was flat (figures: importRules.IMPORT_FIRST_MONTH). HS 3304
      // did not step at any of the dates, so the changes across them are
      // stated, and the dates named.
      // The step checked in value at every date and in weight at 2025's (no US weight before 2020) — never in value per kg,
      // which for the other origins did shift from Aug 2025, so the line says so, in the view's words (figures: importRules.IMPORT_FIRST_MONTH).
      `US trade statistics did not include duty-free parcels (of $200 or less until 10 Mar 2016, of $800 or less from then) before 29 Aug 2025 (2 May 2025 for China and Hong Kong); HS 3304's value shows no step at any of these dates, nor its weight at the two in 2025. ${US_UNIT_VALUE_SHIFT}`,
      // ABS 5489.0 Concepts, Sources and Methods, 2018 edition, ¶2.7 (read 2026-10-19), and 5368.0 Aug 2013, Technical Note, Low Value
      // Threshold, ¶3 (importRules.AU_THRESHOLD); before Nov 2005 only while a figure from before Jul 2020 is shown (AU_QUARTERS_SHIPPED).
      AU_QUARTERS_SHIPPED ? `${AU_THRESHOLD} ${AU_THRESHOLD_BEFORE}` : AU_THRESHOLD,
      // No line for the ABS's confidentiality restrictions here: a month with an HS 3304 item restricted is not shown (the
      // Table 92 line in leavesOut). NFDH catalogue: "some of the statistics for certain commodities are restricted in order to
      // prevent their identification" — moved under commodity 98888 (country NCD, ports 999/999999 elsewhere). Checked
      // 2026-10-19: no 553.20 row in either file carries NCD or a confidential port.
      "Australia's figures are SITC 553.20, not an HS line: the files the board reads carry no HS code, so the match to HS 3304 is the UN's HS–SITC correspondence, and the ABS's own coding of goods to it.",
      `A declared code change stops every comparison across it: ${IMPORT_BREAKS.map((b) => `HS 2028 from ${monthLabel(b)}`).join(", ")}, until its lines are checked.`,
      // No block's own denominator (Japan's and the US's "all other origins", the EU-27's "all other non-EU origins"): the one sentence covers all three.
      fellReadsAs("the other imports in that importer's total"),
      UNIT_VALUE_LIMIT,
      // The Census Bureau's API answers 0 kg, still reading KG, for every month before Jan 2020; why, from CBP (importRules.US_KG_FROM).
      // Census also serves shipping weights (AIR_WGT_MO, VES_WGT_MO) for every month, but only for goods arriving by air or vessel.
      `The US weight is its quantity in kilograms, the tariff schedule's unit of quantity, published from ${monthLabel(US_KG_FROM)}, when the schedule gave HS 3304's lines that unit where they had none (CBP publication 0866-0319); the API reports zero before then. The Census Bureau's shipping weights, recorded only for goods arriving by air or vessel, are not used.`,
      `Amazon rows count K-brands, wherever their goods are made — not the goods made in Korea that the import rows count; each store is read on its own, and its slots are listings, not units, revenue or market share. ${SLOT_CHANGE_CAVEAT}`,
      relatedPartySentence(),
    ],
    leavesOut: [
      // HMRC holds each import's country of origin (a declaration field) but publishes by dispatch: the monthly statistics,
      // the interactive tables, the bulk files and the API; its one origin release (2024, chapter level) was ad hoc.
      "The United Kingdom: HMRC's trade statistics credit imports to the country they were dispatched from, not where they were made, so Korean-made goods sent on from EU warehouses count as EU trade, and a UK figure by dispatch is not Korea's share of goods made in Korea.",
      "Hong Kong: a re-export hub.",
      "China: its customs publishes no source by product and country of origin that the board can read automatically within its terms.",
      // The test the board applies to every source (importSource.ts): a public
      // file or API answer, never an interactive page. Checked 2026-10-12/13:
      // Taiwan's open data (data.gov.tw) has no set by HS line and country of
      // origin together — the Ministry of Finance's are one partner's imports
      // by main commodity groups (28543, 28544, 28558), the Customs
      // Administration's on opendata.customs.gov.tw monthly totals (6053) and
      // yearly values by section; data.customs.gov.tw, named in an old
      // catalogue entry, does not resolve (NXDOMAIN), and the Ministry's
      // OpenAPI (openapi.mof.gov.tw) could not be read (its TLS certificate
      // had expired) — so the line says "has been found", not "only". The
      // detail is in the Customs Administration's web query
      // (portal.sw.nat.gov.tw/APGA/GA30E). The ASEAN members each publish
      // their own (Indonesia's BPS through a keyed API, for one).
      "Taiwan: no public file or API with its imports by product and country of origin together has been found; that detail is in an interactive web query, and this view reads public files and APIs, never a query page.",
      "ASEAN: its members each publish their own trade statistics; none is read.",
      `A market without a full 12 published months has no block; a change in share across a declared break, or before a market's first like-for-like month, is not shown; a calendar year with a month not published${AU_QUARTERS_SHIPPED ? ", or for Australia before Jul 2020 a quarter," : ""} is not drawn, and a market with no complete calendar year has no chart.`,
      "Ranks are among countries of origin only: Japan's special areas (For Order, Unknown, bonded manufacturing), the EU's special codes (stores and provisions, high seas, countries not specified) and Australia's re-imports and unknown-country codes count in the total but are never ranked or named. The Census Bureau's country groupings (the EU, the OECD, the continents and others) are not read.",
      // Australia's history (importRules.AU_QUARTERS_SHIPPED): not shown, and why — the total check and the 2017 hole in one line; or, once
      // shown, what the fold does with it (importShare: calendarYearShares, gainedOnYearBefore, the long run) and the 2017 hole on its own.
      ...(AU_QUARTERS_SHIPPED
        ? [
            "Australia before Jul 2020: its history is by calendar quarter, so it gives calendar years only, from 2006 (2005, a half year, is not drawn). Its 12-month windows, and so the change in share beside its headline figure, start with its months in Jul 2020; its calendar years, with each one's change on the year before in the chart's readout, and its long-run share and the shares that fell over it, run from 2006.",
            // ABS Table 92 (importRules.IMPORT_WITHHELD_MONTHS): one month, so one year, left out.
            ...[auWithheldSentence()].filter((s): s is string => s !== null),
          ]
        : [auHistorySentence()]),
      // The Table 92 check comes before a new month is shown (importRules.AU_TABLE92_CHECKED_THROUGH, importShare.monthsOf); a month
      // with an HS 3304 item restricted is not shown at all (IMPORT_WITHHELD_MONTHS) — whatever the restriction withholds, the item's
      // code or its country. Only months after the one checked wait: a restated earlier month is shown when its file is stored.
      `Australia's newest months, until checked: a month in which the ABS withheld an HS 3304 item for confidentiality is not shown, since an item withheld leaves SITC 553.20, or its country, for the months it covers, and neither the file nor the check against the ABS's own total shows the gap; so a new month is shown only once the ABS's list of such items (5368.0, Table 92) has been checked for it, so far through ${monthLabel(AU_TABLE92_CHECKED_THROUGH)}. An earlier month that a newer file restates is shown with its new values as soon as the file is stored.`,
      "EU members one by one: goods from outside the EU are credited to the member where they clear customs, which need not be where they are sold, so a single member's figures do not show what it buys; the EU-27 is shown as one unit.",
      // Japan's production statistics (METI's monthly survey of chemical products, on e-Stat): the research of 2026-10-16
      // put a 2025 supply share near 17% with biases both ways it could not size (the survey's coverage of small makers,
      // selling prices at the producer's door against CIF and FOB trade values, face washes outside HS 3304); METI's own
      // pages could not be read to confirm its definitions. The staff threshold (30 or more) is from a prefecture's survey
      // guide and the valuation (selling price, consumption tax included) from e-Stat's definitions, so the line names
      // neither number; the tax itself can be taken out, so the line names the gaps that cannot. No figure is kept or shown.
      "A share of Japan's total supply (production plus imports, less exports): METI's monthly production survey for cosmetics covers only makers above a staff threshold and values sales at producer prices, tax included, while trade is valued at the border; the board has no source that sizes either gap, so the ratio cannot be pinned down.",
      // Pinned to Cosmax's declaration (companyHistory/cosmax.ts: the export line ends at 2Q25) by reference.test.ts.
      "Korean ODMs' direct exports as one national figure: Cosmax has not disclosed its parent company's split of sales in Korea and abroad after 2Q25, so a total would be incomplete; Cosmax's (to 2Q25) and Kolmar Korea's own sales abroad are in Companies' 10-year view.",
      "A share of retail sales ('penetration'): no official statistic measures it, and the board does not estimate one.",
      `Amazon top 100: a store with no read, or one whose newest read is ${SHELF_STALE_DAYS} days or more behind the list's newest day, has no line; its 30-day change is left out wherever the Overview leaves it blank, as when either week has fewer than ${WINDOW_OK_DAYS} of its ${SHELF_WINDOW_DAYS} days read (Amazon Best Sellers lists). Amazon UK has no line: the UK has no import block.`,
      // Pinned to the fold's rule (importShare.weightRow) and US_KG_FROM by reference.test.ts.
      `${WEIGHT_ROW_LABEL}: a market's row is left out unless Korea's change in share is shown and every month of both 12-month windows has a weight for Korea and for the total — so for the US it starts with the 12 months to ${monthLabel(addMonths(US_KG_FROM, 23))}.`,
      // The files' weight (tonnes) and quantity (kg) columns: many rows with a value weigh 0, and quantity is "Not Recorded" in most (importSource.nfdhParser).
      `${WEIGHT_ROW_LABEL} for Australia: its files carry a weight, but an incomplete one — many rows with a value weigh nothing and most give no quantity — so none is read, and its block has no such row.`,
      "Amazon top 100 for Australia: the board reads no Amazon Australia store, so its block has no Amazon line.",
      "A value or a value per kg in yen, euros or dollars: the value-and-weight row gives growth rates and shares only, since a level set beside another origin's or another market's would compare different products, and between markets different currencies and rules for recording trade.",
    ],
    notice: CENSUS_NOTICE,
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
      "One distributor's book — not an Amazon rank and not market share. A brand can lead here and be absent from every Amazon list, and the other way round.",
      "Ranks only, no values: a move of one place says nothing about how large the change was.",
      `Movement is derived from consecutive ranks, never copied from the slide's arrows. ${silicon2Step()}`,
    ],
    leavesOut: [
      "A brand whose parent is not established keeps its rank but has no owner, ticker or rail, and no company row.",
      `A read-through (an ODM, a distributor or a stake) that was reported but not disclosed, or whose scope is not disclosed, is not shown: ${undisclosedReadThroughs()}.`,
    ],
  },
  {
    id: "yahoo",
    name: "Yahoo Finance prices",
    feeds: "Companies (each share price against its own index, and USD/KRW for every company figure); the Overview's Stocks and Companies tiles; the day's change on the Reference map",
    measures:
      "Daily closes of the listed K-beauty names on KRX and of the KOSPI (^KS11) and KOSDAQ (^KQ11) indices, from Yahoo's keyless chart endpoint. The map's day-change figures are Yahoo quotes for Korean tickers, and Finnhub's for its one US ticker (The Estée Lauder Companies, EL; Yahoo's where Finnhub has none). " +
      `USD/KRW (${FX_SYMBOL}): the mean of its daily closes over a filing period's months converts every company revenue figure from KRW to USD.`,
    cadence:
      "A close counts as final from 17:00 KST, and reads are cached until then (at most six hours); an older copy, labelled with its own close date, may show while it refreshes. The provider sometimes posts a day's bar late; the read then stands at the previous close and says so. " +
      "Quotes on the map refresh every minute while it is open and may be delayed.",
    limits: [
      "Split-adjusted, not dividend-adjusted, because KOSPI and KOSDAQ are price indices.",
      "A day with no bar from the provider carries the last close.",
      "A move beyond KRX's ±30% daily limit is treated as a data break (an unadjusted corporate action), not a return.",
      `USD/KRW is a market close, not the Bank of Korea's fixing. A close more than ${Math.round(SPIKE_GUARD * 100)}% from its month's median is dropped as a bad tick, and the company card says so.`,
    ],
    leavesOut: [
      `A period's USD/KRW average is left out until the period has ended, and when any of its months has fewer than ${MIN_CLOSES_PER_MONTH} closes; a company's USD figures and its USD/KRW line are then left out, and its KRW figures stay.`,
      "A share-price period that spans a move beyond ±30%, and every period of a stock whose last close is carried (no bar for several sessions), are left out; the 1Y line is drawn from the day after a break.",
      "An index that was not read has no row and no 'against' figure. The K-beauty equal-weight line is shown only when every member was read.",
      "A listed ticker whose quote was not read prints no day change on the map.",
      "Survivorship: a member delisted inside the window leaves the basket at its last rebalance, and a member whose provider had no close at listing joins at the next rebalance — applied by rule, not flagged.",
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
      `Curated, not fetched. Full review ${UNIVERSE_REVIEWED_ON}; ${UNIVERSE_REVERIFIED.reread} rows re-read against primary filings and ${UNIVERSE_REVERIFIED.spotChecked} more corrected on ${UNIVERSE_REVERIFIED.on}` +
      `${UNIVERSE_CHANGES.map((x) => `; on ${x.on}, ${x.what}`).join("")}. ` +
      "Every company carries a review-by date. A filing describes a period that has already closed, so a change of control can reach the map after it happens.",
    limits: [
      "Curated: a record is only as current as its review date; past it, its confidence is shown downgraded.",
      "A relation that was reported but not disclosed is marked so, and is never shown with the weight of a disclosed one.",
      "Channel materiality — how much of a company's business runs through Amazon — is a declared judgement, not a measurement.",
    ],
    leavesOut: [
      "A relation that was reported but not disclosed is shown only here, in the Reference, never on the board's face.",
      `A company whose Amazon channel has not been assessed shows no channel row, and so no shelf line, on its profile (${KBEAUTY_COMPANIES.filter((c) => (c.channelMateriality ?? "unassessed") === "unassessed" && c.confidence !== "unresolved").length} companies).`,
    ],
  },
  {
    id: "revenue",
    name: "Company revenue by region",
    feeds: "Companies; the Overview's Companies tile",
    measures:
      "Revenue by the regions each of the 14 core listed names discloses, against the same months a year earlier: 3Q26 against 3Q25 for d'Alba, CLIO, iFamily SC, Manyo, Silicon2, Amorepacific, LG H&H, Cosmax, Kolmar Korea, Cosmecca, C&C International and Genic; 2Q26 against 2Q25 for APR, which discloses regions by quarter; H1 2026 against H1 2025 for VT, which discloses regions only for the half-year. " +
      "Transcribed line by line from DART filings (half-year and quarterly report notes) and IR decks, in each company's own taxonomy (customer location, selling entity, shipping destination or management accounting); each record links its sources. " +
      "Each line is mapped to the Korea Customs export regions it sells into, or to none (domestic sales, overseas plants), and compared in the company's own customs categories; an ODM's Korea entity is compared with total cosmetics exports to the World, and Cosmecca's Englewood Lab Korea with exports to the United States. " +
      "Amounts are KRW as filed, converted to USD at each period's average USD/KRW.",
    cadence:
      "Curated, not fetched: transcribed from the filings, then re-derived independently from the same filings in a second pass on 2026-10-01; the 3Q26 records (d'Alba, CLIO, iFamily SC, Manyo, Silicon2, Amorepacific, LG H&H, Cosmax, Kolmar Korea, Cosmecca, C&C International, Genic) were tied to each income statement and re-derived on 2026-11-21; every record links its sources. " +
      "A quarter where a company discloses its regions for it — printed for three months (CLIO's and Amorepacific's decks, Manyo's and Genic's notes, the parents of Cosmax, Kolmar Korea and C&C International), or nine months less the half-year on the lines both reports name (Silicon2, d'Alba, LG H&H, Cosmax, Kolmar Korea, Cosmecca, C&C International, iFamily SC) — otherwise, or until that quarter's filing is transcribed, the half-year. The H1 2026 half-year reports were filed on DART on 11–14 August 2026 and the 3Q26 quarterly reports on 13–16 November 2026, about six weeks after each period ended; a record stands until the next filing is read. " +
      "Every revenue record is archived unchanged when a new filing replaces it, and each keeps the date of the company's first disclosure of its period.",
    limits: [
      "Compared revenue is the lines with an export comparator — for an ODM its Korea entity — not total revenue; the filing's total is shown beside it.",
      "A line spanning several export regions in undisclosed proportions is compared with their sum, whose own country mix stands in for the company's (flagged composite); a line whose sales' final destinations are not disclosed (an ODM's Korea entity) is compared with a stand-in (proxy).",
      "Some amounts are derived — by subtraction, or from rounded shares for VT — rather than printed, and several regional splits are IR-deck or management figures, unaudited; each line and record says which.",
      "Each of the identity's three figures (compared revenue growth, market growth, outgrowth) is rounded on its own, so as printed they add up only to within 0.1.",
      "iFamily SC discloses no regional split, so it has no market comparison; an ODM's overseas plants make and sell locally and are listed without one.",
      "Exports are Korea-reported shipments, not the company's sales: they include other companies' goods and miss output made abroad.",
    ],
    leavesOut: [
      NOT_FULLY_READ_RULE,
      REGISTER_RULE + " The rule is computed from the dates, so it lifts once the window no longer holds the event; each company's profile lists its lines not compared, with the reason.",
      WEAK_LINK_RULE,
      `A line under ${SMALL_LINE_LABEL} a month (₩${(SMALL_LINE_KRW_MN_PER_MONTH * 6) / 1000}bn a half) in the prior period has no growth rate — its cell is blank — and still counts in the mix.`,
      "A company with no compared line in its filed comparison (iFamily SC, which discloses no regional split) shows its total revenue only there and is not in the Overview's count of companies compared.",
      "No reading of a quarter a company has not filed: every figure is of a filed period, and the export months after it are not set against any company.",
      "A sentence keeps only its complete clauses; the identity line and the totals row only when all three terms are complete.",
      "Periods not moved to 3Q26: APR's 3Q26 deck, in Korean and in English, gives its regions as rounded shares, not amounts, and its 3Q26 quarterly report has no regional split, so APR stays on 2Q26; VT discloses regions only for the half-year, so it stays on H1 2026. Every other company is on 3Q26.",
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
      "Curated, not fetched: transcribed from the quarterly, half-year and annual reports and checked against the same filings by an independent second pass, whose corrections win; figures last re-derived on 2026-10-03 (Cosmax's on 2026-10-02); Amorepacific's and LG H&H's 3Q26 quarters added on 2026-11-21, from their 3Q26 reports (and Amorepacific's 3Q26 deck). Each new quarter is added after its filing. " +
      "The market side moves with each new month of Korea Customs figures; a comparison needs both its windows among the months the board stores, so the first quarter compared is now 4Q17 (Kolmar Korea's, 3Q18). " +
      `The comparison reads Korea Customs figures from ${monthLabel(CUSTOMS_BANK_FROM)} only, the span it was reviewed for, even where the board stores earlier months.`,
    limits: [
      ...HISTORY_LINK_CLASSES.filter((c) => c.id !== "none").map((c) => `${c.id[0].toUpperCase()}${c.id.slice(1)} link: ${c.text}`),
      "The like-for-like rule: a quarter is not compared when a declared event on the line — an acquisition, a disposal, a licence that ended, a merger, a restatement — falls after the start of the year-earlier quarter and by the end of the quarter (an event dated only to a month, a quarter or a year is taken as all of it); when either quarter lies in a declared quality window or is a held figure (two prints that disagree, a derived quarter that cannot be read as sales, a quarter mixing two allocations); " +
        `or when the year-earlier quarter is under the small-base bar (${SMALL_LINE_LABEL} a month, ₩${(SMALL_LINE_KRW_MN_PER_MONTH * 3) / 1000}bn a quarter). The trailing measure applies the rule to all eight of its quarters.`,
      "A quarter not compared is a gap on the chart, with no tick and no rate in the table. Nothing is adjusted, netted out or estimated: the event's disclosed size is printed in the break list.",
      "A quarter whose windows start before the first customs month the board stores is outside the span and not counted — whether or not the customs figures could be read.",
      `USD at each quarter's own average USD/KRW (${FX_SYMBOL} daily closes from ${FX_HISTORY_FROM}, under the rules of the price entry: at least ${MIN_CLOSES_PER_MONTH} closes a month, a close more than ${Math.round(SPIKE_GUARD * 100)}% from its month's median dropped); a trailing year sums quarterly USD.`,
      "None of the four discloses a category split by region, so every market is all cosmetics; of their geographic notes, only LG H&H's states that regions follow customer location.",
      "An ODM's lines (Cosmax, Kolmar Korea) are set against exports to the World only: where their customers export is not disclosed, so no single-region comparison is ever drawn.",
      "The counts on each card — quarters compared, and how many of them the line was above its market — are plain counts: no ranking, correlation, regression or blended figure.",
    ],
    leavesOut: [
      "A quarter that a declared event's window touches (the like-for-like rule above), or that lies in a declared quality window, is a plain gap: no tick, no rate in the table, no stat box.",
      `A held figure (${HELD_FLAGS.map((f) => f.replace(/_/g, " ")).join(", ")}) is left out of the table, and so is a quarter with no figure disclosed.`,
      `A quarter whose year-earlier figure is under the small-base bar (${SMALL_LINE_LABEL} a month) keeps its figures but has no rate.`,
      "A quarter whose export months are not all read has no market rate; a quarter the company has not filed is not shown.",
      "A quarter whose USD/KRW average is missing has no USD rate (KRW stays).",
      "The stat boxes and the default readout read the newest COMPARED quarter, however old; a line with none has no boxes, and a basis with no charted line is not offered.",
      "Which lines are not compared, and why, is each company's Long-run disclosure; so are the notes about what the card does not show.",
      "Cosmax's and Kolmar Korea's 3Q26 quarters are not added yet: their lines are set against exports to the World, whose August 2026 holds a lettered customs entry, and the 10-year view does not yet letter a filed quarter. They stay through 2Q26 until it does.",
    ],
  },
  {
    id: "results",
    name: "Company results, 3Q26",
    feeds: "Companies — the 3Q26 actuals column (a block on each card below lg) and each driver card",
    measures: RESULTS_TEXT.measures,
    cadence:
      "Curated, not fetched: read from the 3Q26 quarterly reports filed on DART on 13–16 November 2026 and checked figure by figure against each income statement on 21 November 2026; each company's block links its report, and every figure keeps the report's receipt number.",
    limits: [
      "Three months, consolidated: not the nine months to September that the same reports also print, and not the parent company alone.",
      "Each company's revenue here is the total its regional record compares where that record is 3Q26 (a test ties the two); the regional columns keep each record's own period — APR 2Q26, VT H1 2026 — labelled beside it.",
      ...RESULTS_TEXT.notes,
    ],
    leavesOut: [
      `A figure that cannot be read from a filing is left out and named here; for 3Q26 every figure of all ${COMPANY_RESULTS_3Q26.length} names is read.`,
      "No quarter a company has not yet filed: 4Q26 appears only once it is filed.",
    ],
  },
];



/**
 * Shelf · Track record in the Reference (Derived signals): what it measures,
 * and the three measures of steadiness set side by side — every figure read
 * from the constant that decides it (trackRecord.ts, persistence.ts,
 * history.ts, companyShelf.ts). The listing, the rank, the floor and the K-slot
 * caveat are stated once elsewhere (the Amazon entry, the floor limit below),
 * so they are pointed to, not restated.
 */
export const TRACK_RECORD_READINGS: readonly string[] = [
  `Track record: per list and market, the latest read set beside the ${TRACK_WINDOW_DAYS} calendar days of reads ending on it (a day not read is a gap, never an absence; each lane names the reads its ${TRACK_WINDOW_DAYS} days rest on). ` +
    "Presence is the share of those reads on which a listing held a slot in the top 100; top-10 days, the reads on which it ranked 1–10; median rank, over the reads it was present (the mean of the two middle ranks when their number is even). " +
    `Rank points: each read gives a listing ${DEPTH + 1} − its rank, and 0 when absent; the track record orders listings by their average over the reads, then by presence, then by best rank, and "track record #n" is a listing's position in that order. ` +
    // The two K-brand shares' denominators (trackRecord.ts foldLane): every listing in the lane, K-brand or not, untitled included.
    `A K-brand's share of rank points is its listings' rank points as a share of all listings' rank points in that market's list over the same reads, K-brand or not. ${RANK_POINTS_LINE} ` +
    `Stayer: present on ${pctOf(STAYER_MIN)} or more of the reads; regular, ${pctOf(REGULAR_MIN)} to under ${pctOf(STAYER_MIN)}; occasional, under ${pctOf(REGULAR_MIN)}; a K-brand's class counts the reads with any of its listings in the top 100. ` +
    `Spiker: in the latest top ${SPIKER_TOP} and either occasional or first held a slot within the lane's last ${SPIKER_RECENT_READS} reads (that test only where the lane has at least ${SPIKER_NEW_MIN_BANKED} reads banked). ` +
    "The share of top-10 slots held by K-brands is K-brand top-10 slot-days as a share of all top-10 slot-days over the reads counted, untitled ones included. " +
    "Listings are counted as the Amazon entry defines them; an ASIN repeated on one read counts once, at its best rank.",
  `Three measures of how consistently listings hold a slot, kept apart by name: stayer, regular and occasional (Track record) count the last ${TRACK_WINDOW_DAYS} days of reads of one market's list, every listing alike; ` +
    // History counts a day credited to another owner as absent (history.ts: residency = days ÷ every read); Companies leaves it out
    // (companyShelf.ts: present ÷ eligible reads) — each clause names its own, so "where…" cannot be read as covering both.
    `durable (≥ ${pctOf(DURABLE_RESIDENCY)} and on the latest read) and transient (≤ ${pctOf(TRANSIENT_RESIDENCY)}) count a company's credited listings, over a window of up to ${SHELF_HISTORY_WINDOW_DAYS} days of reads in History, where days credited to another owner count as absent, and over the last ${COMPANY_SHELF_WINDOW_DAYS} days in Companies, where they are left out. ` +
    "A listing can be durable in History and not a stayer in the Track record.",
];

/** What the Track record leaves out (Derived signals' leavesOut), from the constants that decide it (trackRecord.laneGate, kParts). */
export const TRACK_RECORD_LEAVES_OUT: readonly string[] = [
  // Which lanes it leaves out on a given day is not restated here: why Japan is read least is the Amazon entry's one dated
  // limit (the automated-access check), and a second, undated wording of it would drift. The break is scoped in the Amazon
  // entry's own words (BREAK_SCOPE): a market-wide turnover across the same pair holds no lane, it is labelled.
  `Track record: a lane (one market on one list) is not shown when its ${TRACK_WINDOW_DAYS} days hold fewer than ${MIN_HISTORY_DAYS} reads, when its latest read is ${SHELF_STALE_DAYS} or more days behind the board's newest read, or when its ${TRACK_WINDOW_DAYS} days include a reshuffle or a gap across which more than ${pctOf(TAXONOMY_BREAK_CHURN)} of the list changed ${BREAK_SCOPE} (the reads cannot vouch for continuity, as in History and Companies); a list with no lane shown is not offered.`,
  `Track record: a K-brand figure is shown for one half only where that half has at least ${WINDOW_OK_DAYS} reads, and halves are set beside the figure for all ${TRACK_WINDOW_DAYS} days only where the columns set side by side differ in mean untitled slots a read (in the top 10 for the share of top-10 slots, in the top 100 otherwise) by less than ${BARE_TOLERANCE}; otherwise that row shows the figure for all ${TRACK_WINDOW_DAYS} days alone, which counts every read. ` +
    "A market's list split at other dates than the rest of the glance shows its halves in its own K-brand card only.",
];

/**
 * Derived signals' one floor line, scoped to what is a floor. A floor undercounts K-brands: untitled slots, brands
 * outside the map and matcher misses never count as one. So K-brand and owner counts are floors, and so are the Track
 * record's two K-brand shares, whose denominator is every listing (all top-10 slots, all rank points). Not every shelf
 * figure is: the Track record's counts of listings (its glance columns after Reads, trackRecord.ts foldLane) count every
 * listing, untitled included, and print bare; and an owner's share of attributed K-brand slot-days (Who holds, On
 * Amazon) is a ratio of two floors, printed bare. The unscoped "Shelf counts, and the shares built from them" covered
 * both (to 2026-10-23).
 */
export const SHELF_FLOORS_LIMIT =
  "Shelf counts of K-brands, of their owners and of K-brand listings and slots are always floors, marked ≥, as are the Track record's K-brand shares (of all listings' top-10 slots or rank points): untitled slots, brands outside the map and titles the matcher misses are never counted as K-brands; equity-accounted owners are named and never counted. " +
  "The Track record's counts of listings — top-10 overlap, stayers, spikers, occasional and top-10 listings — count every listing, untitled included, and are not floors.";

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
    "Exports — Breadth and concentration, Volume and unit value, the record line under the Monthly lede (with each destination's in its Total tooltip and the panel it opens) and the long run's United States vs China; Shelf · History — Who holds the K-beauty shelf; Shelf · Track record; Companies — Concentration and On Amazon · last 30 days; the Overview's Exports and Shelf tiles",
  measures: "Readings of the data above, recomputed at every read; nothing new is fetched.",
  // One bullet a reading: as one paragraph the seven ran to about 600 words, hard to scan on a phone.
  readings: [
    `Breadth: of the ${BLOCK_SLOTS.length} destination slots (the declared destinations and Rest of world), how many rose — ${BREADTH_WINDOW}-month YoY above +${pctOf(FLAT_YOY)} — out of those read in full, comparable and above the small-base bar ($${SMALL_BASE_USD / 1e6}mn a month); below −${pctOf(FLAT_YOY)} is down, in between flat.`,
    "Contributions: each destination's change over the window in percentage points of World's year-earlier window, plus one residual slot (World minus every destination drawn), so the bars add up to World's growth exactly.",
    `Volume and unit value: on the All cosmetics basis, in buckets of at most ${MAX_UNIT_VALUE_LINES} customs lines only (Skincare, Functional & sun care, Sheet masks), value YoY split exactly as (1 + kilograms YoY) × (1 + dollars per kilogram YoY).`,
    RECORDS_RULE,
    `Who holds the K-beauty shelf: per market and list, the median K-brands, owners and owners you can buy on a read day over the ${SHELF_WINDOW_DAYS} days to the newest read day, the owner with the most attributed K-brand slot-days and its share, and how many of the latest read's K-brand listings were first seen ${INCUMBENCY_DAYS} or more days earlier.`,
    `On Amazon · last ${COMPANY_SHELF_WINDOW_DAYS} days: a company's share of attributed K-brand slot-days per lane, counting only owners consolidated into its own ticker; listings durable at ${pctOf(DURABLE_RESIDENCY)} residency or more (on the list on that share of the window's days read, not counting days it was credited to another owner) and on the newest day, transient at ${pctOf(TRANSIENT_RESIDENCY)} or less; the top listing's share of rank-weighted slot-days (weight 101 − rank).`,
    "Concentration: the largest customer (or the top three or five) and the largest disclosed region line, as filed for one period pair.",
    ...TRACK_RECORD_READINGS,
  ],
  cadence:
    "Exports readings change when Korea Customs prints, around the 15th; shelf readings with each daily read at 07:00 KST; concentration with each half-year filing.",
  limits: [
    `The named destination contributing most is named only when World rose more than ${pctOf(FLAT_YOY)} and every destination was drawn; Rest of world, a residual of many countries, is never the one named, however large its bar; when it added at least as much as the named destination (to 0.1pp), the sentence gives its pp beside it.`,
    `The Overview's year to date gives up to ${YTD_ADDED_MOST} named destinations that added most to World's growth, in pp of World's year-earlier total; Rest of world, a residual, is never one of them — its pp follows in brackets when it added and would rank among them: at least as much as the last one given (to 0.1pp), or fewer than ${YTD_ADDED_MOST} given.`,
    `Two kinds of window, each named where it is shown. Calendar windows of ${SHELF_WINDOW_DAYS} days — the reads in the ${SHELF_WINDOW_DAYS} days to a date — are read by the Overview, Korea's share and Who holds the K-beauty shelf (the ${SHELF_WINDOW_DAYS} days to the newest read day against the ${SHELF_WINDOW_DAYS} days before them), so a day not read shortens a window rather than reaching further back. Read-count windows of ${SHELF_WINDOW_DAYS} reads — the last ${SHELF_WINDOW_DAYS} reads against the ${SHELF_WINDOW_DAYS} before them, which can cover more than ${SHELF_WINDOW_DAYS} days where a day was not read — are read by the History strips (means), the owner scorecard and the owner cards (medians), so the two kinds can cover different days, and each prints its dates.`,
    SHELF_FLOORS_LIMIT,
    "Customer shares are as filed: 'none at 10% or more' only where the note says so; a percentage derived from a ₩ amount uses the same filing's revenue on the same basis.",
    TRACK_RECORD_LIMIT,
    "Nothing is combined into a composite figure or estimated: each reading stands on its own, and a record sets a reading only against its own series' history.",
  ],
  leavesOut: [
    `Exports and the Amazon shelf, by market: a row appears only where both facts are complete — the region's 3-month YoY and a 30-day change for every Amazon market in the row. ${CROSS_MARKETS.length} markets are read (${listJoin(CROSS_MARKETS.map((m) => m.label))}); China has no row, because it has no Amazon marketplace.`,
    `Breadth: a destination on a small base (under $${SMALL_BASE_USD / 1e6}mn a month) or across a definition change, or with an earlier window that starts before the change settled (Korea Customs exports), is not compared, so "compared" is the count's denominator; a month with a destination not read, or fewer than ${MIN_READABLE_SLOTS} readable, has no reading.`,
    "A customer line with nothing recorded, and a region line for a company with no regional split, are left out of Concentration.",
    ...TRACK_RECORD_LEAVES_OUT,
    `A Who-holds change, and its prior tick, only where the windows pass the gates; 'First seen ≥${INCUMBENCY_DAYS} days ago' is blank while a market is too newly collected, and the column is left out when every market is.`,
    `The record line: a ${LEVEL_MONTHS}-month total has no clause when its window is skipped (calendar-shifted, say), or when it is not a record, its highest window starts before ${monthLabel(LEVEL_BASIS_FROM)}, and the latest window at least as high is under ${SINCE_MIN_MONTHS} months back or also starts before ${monthLabel(LEVEL_BASIS_FROM)}; a ${GROWTH_MONTHS}-month YoY is left out — only its run, if any, is named — when its window is skipped (calendar-shifted, say), or when it is neither above nor below every earlier one and the latest windows at least as high and at least as low are both under ${SINCE_MIN_MONTHS} months back; a run under ${RUN_MIN_MONTHS} months is not named; the count of destinations at a record is left out unless every destination's ${LEVEL_MONTHS}-month total to the newest month counts. The line is shown on the All cosmetics basis only, only when its readings end at the Monthly view's month, and not while its read is loading or has failed; a destination's line — in its Total tooltip and in the panel a picked Total opens — sits only under a grid window ending at that month. The largest destination is left out when the newest window is not read for every named destination, or when its run reaches back to the first window read (the one to ${monthLabel(addMonths(LEVEL_BASIS_FROM, LEVEL_MONTHS - 1))}) or the window just before it is not read — there is then no window it began in; it is shown only under United States vs China, on All cosmetics, and only when the largest is one of the two.`,
  ],
};

/** Every entry the drawer's "About the data" lists, in its order: the sources, then the readings derived from them. */
export const ABOUT_THE_DATA: readonly DataSourceNote[] = [...SOURCE_NOTES, DERIVED_SIGNALS];
