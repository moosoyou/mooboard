import type { ImportReporter } from "./importSource";
import type { Period } from "./tradePeriods";

/**
 * The import-share view's like-for-like rules, as plain constants — kept apart
 * from the fold (importShare.ts) and its code lists so the Reference drawer can
 * state them without pulling Japan Customs' country list into the board's
 * bundle. The fold and the Reference both read them from here.
 */

/**
 * Each market's first like-for-like month: Japan's series as the files stand,
 * and the EU-27 from the first month after the Brexit transition — not the
 * UK's exit on 31 Jan 2020: its trade with the EU was still collected through
 * Intrastat (by consignment, not origin) until the transition ended on 31 Dec
 * 2020. From Jan 2021 goods from Great Britain are
 * extra-EU imports recorded by origin (Northern Ireland's stay intra-EU).
 *
 * The US from the first month the Census Bureau's API carries (Jan 2010), with
 * no break declared: HS 3304's five six-digit lines are the same in every HS
 * edition since, and neither change in the duty-free de minimis limit shows
 * a step in this series. Such parcels were not in Census trade data (NBER
 * w32607): those of $200 or less until 10 Mar 2016, when TFTEA s. 901 raised
 * the limit to $800 (CBP Dec. 16-13), so parcels of $200–$800 left the data
 * then; and those of $800 or less until the exemption ended (2 May 2025 for
 * China and Hong Kong, 29 Aug 2025 for every other country). No Census
 * statement found says where they are recorded since, so the view states the
 * dates and HS 3304's checks only.
 *
 * 10 Mar 2016, checked on the captured answers: HS 3304's total ran $327mn,
 * $363mn, $335mn, $347mn and $372mn a month in Jan–May 2016 (−0.9% on a year
 * earlier in Mar, +26.4% in Feb, +12.0% in Apr, +17.6% in May); Korea's
 * $21.9mn, $22.4mn, $24.9mn, $24.9mn and $26.0mn (+21.4% on a year earlier in
 * Mar, +40.4% in Apr, +33.6% in May) — no step down. The low-value estimate
 * (9999.95, below; the API's answer of 2026-10-13) was flat: all countries'
 * $1.28–1.54bn a month through 2015–2016 ($1.44bn in Mar 2016, $1.54bn in
 * Mar 2015), Korea's $22–29mn but for Jul 2015's $41mn.
 *
 * 2025, checked on the 2026-10-12 answers: China's HS 3304 imports ran
 * −45% on a year earlier in May 2025; Korea's −18%, +22%, −6% and −5% in
 * Sep–Dec 2025, the total −12%, −1%, −11% and −13%. So the change between
 * the 12 months to Aug 2025 (ending at the 29 Aug 2025 cutoff; China's last
 * four after its own) and to Aug 2026 (wholly after it) is stated, with the
 * dates named in the view's Threshold line and the Reference.
 *
 * And in weight (row C's US windows straddle 29 Aug 2025), checked on the
 * HS10 answers of 2026-10-16: all countries' kilograms (HS 3304's, the
 * Threshold line's "nor its weight") ran +3%, +2%, +1% and +7% on a year
 * earlier in Jan–Apr 2025, −6%, +3%, +4% and +11% in May–Aug 2025, then +4%,
 * +12%, +2% and +10% in Sep–Dec 2025 — no step at 2 May or 29 Aug 2025.
 * Korea's own kilograms (not what that line speaks of) ran −10%, +8%, −8% and
 * 0% in Jan–Apr 2025, +42%, +4%, +22% and +23% in May–Aug and +13%, +48%,
 * +22% and +17% in Sep–Dec 2025 — no step at 29 Aug (Korea's cutoff); its
 * level rose from May 2025 (3.5–4.9mn kg a month in Jan–Apr 2025, 6.0–7.7mn
 * in May–Dec), when only China's and Hong Kong's parcels changed. Its +47%,
 * +77%, +74% and +68% in Jan–Apr 2026 are on that low Jan–Apr 2025 base
 * (rechecked 2026-10-19 from censusFixtureRows). 10 Mar 2016 is before the US
 * weight (US_KG_FROM), so the Threshold line's "no step" is the value's there.
 *
 * But NOT in value per kg, the figure row C prints across 29 Aug 2025 for
 * Korea and for the other origins. Korea's (rechecked 2026-10-19 from
 * censusFixtureRows): $24.7–33.4/kg a month from Jan 2024 to Jul 2025,
 * $20.1–26.2/kg from Aug 2025 to Aug 2026 — on a year earlier +24%, +5%,
 * +18%, −1%, −10%, −6% and +2% in Jan–Jul 2025, then −22%, −27%, −18%, −23%,
 * −19%, −35%, −36%, −34% and −22% in Aug 2025–Apr 2026, easing after (−12%,
 * +4%, −20% and +11% in May–Aug 2026); three of its later months are above
 * its earlier low of $24.7 (Oct 2025 $26.2, Jun 2026 $25.8, Aug 2026 $25.2),
 * so its sentence states the year-on-year falls, never "lower than any month
 * before". And on the same HS10 answers, all origins but Korea's value per kg
 * ran $15.9–19.1/kg a month from Jan 2024 to Jul 2025 ($16.0 in Jul 2025)
 * and $13.3–15.8/kg in every month from Aug 2025 to Aug 2026 ($13.3 in Aug
 * 2025) — on a year earlier +9%, −7%, −1%, −11%, −3%, −3% and −6% in Jan–Jul
 * 2025, then −23%, −11%, −14%, −12% and −22% in Aug–Dec 2025 (rechecked
 * 2026-10-19 from censusFixtureRows). Aug 2025 is mostly before the 29 Aug
 * cutoff, so the parcels need not be the cause; the board cannot tell. So the
 * view's Threshold line, with row C, says what was checked (value at every
 * date, weight at 2025's), and — where the US block has row C, both of whose
 * value-per-kg figures are mostly this shift — names it for Korea and for the
 * other origins in the Reference's words (US_UNIT_VALUE_SHIFT), anchored to
 * the read it was checked on, since each June's revision of the three years
 * before can move it.
 *
 * What is inside the series: the Census Bureau fully compiles imports on
 * shipments over $2,000 ($250 for certain quota items); smaller ones it
 * "rolls up" into the product detail where it can — those are in HS 3304 —
 * and the rest it estimates by country only, under 9999.95.0000 ("estimated
 * imports of low valued transactions"), outside every product
 * (census.gov/foreign-trade/guide/sec2.html, read 2026-10-12). That line, in
 * the API's answers of 2026-10-12 and -13, is no clear witness to either
 * date. China's: $413–443mn a month in Jan–Apr 2025, $657mn in May, $752mn
 * in Jun, $0.8–1.1bn from Jul 2025 — a step at its own cutoff. Every other
 * country's together: $1.56–1.84bn a month in Jan–Aug 2025 (3–14% above a
 * year earlier), $1.82–2.35bn from Sep 2025 (12–21% above in Sep–Dec 2025) —
 * a modest change, not a clear step. Korea's: $37–59mn a month from Jan 2024
 * to Nov 2025 (flat at $50–56mn in Sep–Nov 2025), $69–98mn from Dec 2025 to
 * Aug 2026 — three months after the cutoff. All countries': $2.0–2.2bn a
 * month in Jan–Apr 2025, $2.6–3.4bn from Jul 2025, the rise before 29 Aug
 * mostly China's.
 *
 * Australia from Nov 2005, the month the ABS dates the rise of the Customs
 * threshold under which imports are left out of its statistics, for sea and
 * air cargo, from A$250 to A$1,000 — postal items' was A$1,000 already
 * (AU_THRESHOLD_BEFORE, below) — its quarterly file on the National Freight Data Hub
 * starts with the Sep quarter 2005, a quarter before — with no break declared
 * since: both files code goods in SITC, and basic heading 553.20 is HS 3304 by
 * the UN's HS–SITC correspondence (the files carry no HS code, and their label
 * for it, importSource.NFDH_COMMODITY_TEXT, is worded differently). Before Jul 2020 the history is quarterly only, so it gives
 * calendar years (four quarters each; the first drawn is 2006) and no
 * 12-month window: the windows, and so every change in share,
 * start with the monthly file in Jul 2020. That history is not shown while
 * AU_QUARTERS_SHIPPED is off (below): its calendar years then start in 2021. The two files do not overlap (the
 * quarterly ends with Jun 2020, the monthly starts with Jul 2020), so 2020 is
 * its March and June quarters from the one and Jul–Dec from the other.
 * Checked on the files of 24 Nov 2022 and 7 Jul 2026: Korea's quarterly share
 * of 553.20 ran 4.4–5.1% in 2019, 5.4% and 6.4% in the March and June
 * quarters of 2020 (the June quarter's total down 29% on the March
 * quarter's), then 4.8% and 5.4% in the first two quarters of the monthly
 * file and 5.0–6.0% in 2021 (the bank once May 2021's exact duplicate lines
 * were dropped, 20 Oct 2026; 6.9% in its June quarter with them) — no step
 * at Jul 2020; RKOR keeps its code across
 * the ABS's change of country codes on 1 Jan 2024.
 */
export const IMPORT_FIRST_MONTH = { JP: "2015-01", EU27: "2021-01", US: "2010-01", AU: "2005-11" } as const satisfies Record<ImportReporter, Period>;

/**
 * Australia's threshold, in the Method's Threshold line and the Reference's
 * limits, as the ABS documents it — the rule now (AU_THRESHOLD), and before
 * Nov 2005 (AU_THRESHOLD_BEFORE, printed after it only while the quarterly
 * history, the only figures from before then, is shown: AU_QUARTERS_SHIPPED):
 *  · now: "goods with a value exceeding $1,000 require a full import
 *    declaration" (5489.0 International Merchandise Trade, Australia: Concepts,
 *    Sources and Methods, 2018 edition, released 29 Jun 2018, ¶2.7, read
 *    2026-10-19 — its appendix workbook is of 2 Apr 2026, and its Appendix
 *    6.2 was updated on 3 Sep 2026 for seafood and petroleum codes, not
 *    3304); below it, air and sea cargo clears on a self-assessed clearance
 *    and postal items on none, and neither is in the merchandise trade
 *    statistics — e-commerce and postal or courier goods count only above it
 *    (¶2.24, ¶2.34);
 *  · before: "Prior to November 2005 the LVT was set at $250 for sea and air
 *    cargo and $1,000 for postal items. In November 2005 the LVT for sea and
 *    air cargo was raised to $1,000" (5368.0 Aug 2013, Technical Note, Low
 *    Value Threshold, ¶3, read 2026-10-19); 5489.0's Appendix 2 dates the same
 *    change November 2005.
 * No size is stated. The 5439.0 Jun 2015 Quality Declaration put the records
 * left out at under 1% of import value, but the ABS's own low-value adjustment
 * to balance-of-payments goods debits was A$7,609m in 2012–13 (the same
 * Technical Note, ¶10–11; 88–95% of it consumption goods) — the two do not
 * agree, and the channel left out is the one
 * cosmetics parcels travel by, so the line names that channel instead, in the
 * Japan line's words.
 */
export const AU_THRESHOLD =
  "Australia leaves out imports valued at A$1,000 or less, which need no full import declaration, such as most cross-border e-commerce parcels; they are in neither Korea's figure nor the total.";

/** The threshold before IMPORT_FIRST_MONTH.AU: a sentence after AU_THRESHOLD, only while a figure from before Jul 2020 is shown (AU_QUARTERS_SHIPPED). */
export const AU_THRESHOLD_BEFORE = "Before Nov 2005 the threshold was A$250 for sea and air cargo and A$1,000 for postal items.";

/**
 * The shift in US value per kg from Aug 2025, Korea's and the other origins'
 * (figures above) — both sides of row C's value-per-kg comparison — one
 * sentence for the view's Threshold line (where the US block has row C) and
 * the Reference, so they cannot drift apart. No apostrophe, so it reads the
 * same in both.
 */
export const US_UNIT_VALUE_SHIFT =
  "As read from the Census Bureau on 16 Oct 2026, the value per kg of US imports from all origins other than Korea was lower in every month from Aug 2025 to Aug 2026 than in any month of 2024 or Jan–Jul 2025, and that of imports from Korea was 18% to 36% below a year earlier in every month from Aug 2025 to Apr 2026, against 10% below to 24% above in Jan–Jul 2025; what moved either is not known.";

/** Declared breaks in the HS classification: no change in share is computed across one, and no line is drawn across one. */
export const IMPORT_BREAKS: readonly Period[] = ["2028-01"];

/**
 * Months an importer published with part of HS 3304 withheld for every
 * origin: the month, and any quarter, calendar year or 12-month window that
 * holds it, is incomplete, so the fold leaves it out (importShare.monthsOf,
 * quartersOf) — never drawn short, never a change to or from it. The
 * Reference says so once (aboutData, pinned in reference.test.ts).
 *
 * Australia, May 2017. The ABS's list of import items under confidentiality
 * restrictions (5368.0, Table 92, "Historical Imports Restrictions", Aug 2026
 * release) holds one HS 3304 item: HTISC 3304990023 — SITC Rev 4 55320, the
 * line for beauty and skin-care preparations other than lip, eye, nail and
 * powder ones — "No Commodity Details", in effect from 1 May 2017 and ceased
 * 1 May 2017: its May 2017 imports left 553.20 for every country. The
 * quarterly file shows the hole: 553.20's Apr–Jun 2017 quarter is A$183.6mn
 * FOB, against A$242.5mn and A$278.1mn in the quarters either side and
 * A$214.5mn and A$270.4mn a year before and after (file of 24 Nov 2022) —
 * the only such dip in 2015–2019. The concordance check of 16 Oct 2026 put
 * the missing value at about A$54mn (some 5% of 2017, 22% of that quarter;
 * Korea's part about A$2.35mn); no size is printed. Australia's months start
 * in Jul 2020, so it is reached through its quarter: 2017 Q2, and with it
 * calendar 2017, is not drawn; 2016 and 2018 are, with no change in share
 * between them.
 *
 * TABLE 92 IS CHECKED BY HAND, BEFORE A NEW MONTH IS SHOWN. No code reads it:
 * an item restricted later would leave 553.20 for the months it covers, and
 * the ingest's total check against the ABS's API (importSource.nfdhTotalCheck)
 * cannot see it, since the API's SITC 553 total leaves it out too (its May
 * 2017 total is A$106.7mn, against A$161.5mn and A$160.0mn in Apr and Jun).
 * The weekly cron stores a new monthly file as soon as it passes its checks,
 * so the fold shows no Australian month after AU_TABLE92_CHECKED_THROUGH
 * (below). Only those months wait: a month on or before it that a newer file
 * restates is shown with its new values as soon as that file is stored, since
 * the list was checked for that month (a restriction the ABS later backdated
 * into it would be found at the next check, not before; the Reference says
 * restated months are shown when stored). The months stored past it wait,
 * unseen, until the maintainer opens
 * the newest release's 5368.0 Table 92 (…/international-trade-goods/<mon-yyyy>/
 * 5368092.xlsx, from the ABS's latest release page), looks for any HTISC
 * 3304… item whose restriction overlaps a month the file holds, adds its
 * months here if one is found, and raises AU_TABLE92_CHECKED_THROUGH to the
 * file's newest month (README, the Australian ingest's runbook; the run row's
 * note names the months waiting). Checked on the Aug 2026 release
 * (2026-10-16): 3304990023 only.
 */
export const IMPORT_WITHHELD_MONTHS: Readonly<Partial<Record<ImportReporter, readonly Period[]>>> = { AU: ["2017-05"] };

/** The HS 3304 item behind each withheld month (IMPORT_WITHHELD_MONTHS), for the Reference's line: subheading 3304.99's only statistical code (5489.0 Appendix 6.2 maps the five HTISC 3304 codes, one per subheading, to 55320). */
export const AU_WITHHELD_ITEM = "3304990023";

/**
 * The newest Australian month checked against the ABS's confidentiality list
 * (5368.0 Table 92; see IMPORT_WITHHELD_MONTHS): the fold shows no month after
 * it (importShare.monthsOf), so a month the cron stored is shown only after
 * that check — never a month with an item silently withheld. Apr 2026, the
 * newest month of the NFDH file of 7 Jul 2026, checked on the Aug 2026
 * release's Table 92 (2026-10-16). Raised by hand, after the check, with each
 * new file; the Reference names it (aboutData, pinned in reference.test.ts).
 */
export const AU_TABLE92_CHECKED_THROUGH: Period = "2026-04";

/** Each market's newest month the fold may show: Australia's AU_TABLE92_CHECKED_THROUGH; no limit for the others. */
export const IMPORT_SHOWN_THROUGH: Readonly<Partial<Record<ImportReporter, Period>>> = { AU: AU_TABLE92_CHECKED_THROUGH };

/**
 * The band an NFDH file's SITC 553 FOB sum must fall in, as a ratio to the
 * ABS's own total (its Data API, MERCH_IMP), for every month (and every
 * quarter against its three months): [0.99, 1.01]
 * (importSource.nfdhTotalCheck). The file of 7 Jul 2026, its exact duplicates
 * dropped, read 0.9937–0.9997 in its 70 months (the research of 16 Oct 2026,
 * and the ingest's dry run of 20 Oct against the API's answer that day); with
 * them, May 2021 read 1.507. Never widened to let a file through: a month
 * outside it stops the file (layout_changed) until it is looked at. Here, not
 * in importSource, so the Method and the Reference can state it.
 */
export const ABS_TOTAL_BAND = [0.99, 1.01] as const;

/** The band in words, as the Method and the Reference print it: "1%". */
const BAND_PCT = `${Math.round((ABS_TOTAL_BAND[1] - 1) * 100)}%`;

/**
 * The total check, in one sentence for the Method's Australian paragraph and
 * the Reference's measures: what is checked, against what, how closely, and that
 * the API's figures are not shown. The monthly file's only: the quarterly file,
 * whose rows were stored on 19 Oct, fails the check and is not shown
 * (AU_QUARTERS_SHIPPED). No apostrophe but in possessives, which the panel
 * turns typographic.
 */
export const AU_TOTAL_CHECK = `Before Australia's monthly file is stored, each month's total in it for SITC group 553, which holds 553.20, is checked against the ABS's own total for the group (from its Data API, which goes no finer) to within ${BAND_PCT}; the API's figures are not shown.`;

/** Australia's first month (the NFDH monthly file's, importSource.NFDH_MONTHLY_FROM): its 12-month windows start here, and, while its quarterly history is not shown, its calendar years with the first whole year after it. */
export const AU_MONTHS_FROM: Period = "2020-07";

/**
 * AUSTRALIA'S QUARTERLY HISTORY (Jul 2005 – Jun 2020, kb_import_qtr) IS NOT
 * SHOWN while this is false. The spec (§11, step 3b) ships it only if its
 * total check passes ABS_TOTAL_BAND, "otherwise ship step 3 alone with years
 * from 2021". Measured on 20 Oct 2026 (the file of 24 Nov 2022, no exact
 * duplicate line, against the API's answer that day): 0.9890 (2007-Q3) to
 * 0.9994 (2019-Q4), AU_QUARTERS_OUTSIDE below 0.99 — all 0.9890–0.9895. So:
 *  · the read route reads no quarter and passes the fold none, and Australia's
 *    block stands on its months alone: its calendar years from 2021, the
 *    first whole year of its months, and its long-run share and the shares
 *    that fell over it from 2021 too;
 *  · the backfill reads the quarterly file only when asked for it by name
 *    (--only au --part quarterly, which still refuses it on the band); the
 *    rows stored on 19 Oct stay in kb_import_qtr, unread;
 *  · the Method and the Reference say the history is not shown, and why.
 * Turning it on needs the owner's yes to a band of the quarterly file's own
 * (spec §6.3: "stop and report; don't widen silently"); the fold, the route
 * and the texts already hold the history's path (reference.test.ts pins both).
 */
export const AU_QUARTERS_SHIPPED: boolean = false;

/** The quarters of Australia's history outside ABS_TOTAL_BAND on the check of 20 Oct 2026 (the backfill's `--only au --part quarterly --dry`), of AU_QUARTERS_CHECKED, and their ratios' range to the API's total. */
export const AU_QUARTERS_OUTSIDE = ["2006-Q3", "2007-Q3", "2009-Q1", "2009-Q2", "2009-Q3"] as const;
export const AU_QUARTERS_CHECKED = 60;
export const AU_QUARTERS_OUTSIDE_RATIO = [0.989, 0.9895] as const;

/**
 * The notice the Census Bureau's API terms require, word for word, wherever
 * its figures are shown: the US block's source line, the view's Method and
 * the Reference. It is never reworded, and nothing beside it implies the
 * Census Bureau endorses the board.
 */
export const CENSUS_NOTICE = "This product uses the Census Bureau Data API but is not endorsed or certified by the Census Bureau.";

/**
 * Australia's attribution, wherever its figures are shown: the Australian
 * block's source line, the view's Method and the Reference. The ABS's
 * conditions ask for "Based on Australian Bureau of Statistics data" on
 * material it has been changed or aggregated into — the board sums rows and
 * computes shares — and the dataset's page on the National Freight Data Hub
 * (importSource.NFDH_DATASET_URL, read 2026-10-19) gives its Licence as
 * "Creative Commons Attribution 3.0 Australia" and its Source organisation as
 * the ABS. The files are published there, not on the ABS's website, so the
 * licence is the one that page names, not the ABS website's CC BY 4.0.
 * "Published on", not "republished by": the ABS does not release these
 * figures (SITC 553.20 by country) itself — its API stops at SITC 553 — and
 * the dataset's author and maintainer are the ABS, so who sets the file's
 * timing is not known (spec §2.7's own wording).
 */
export const NFDH_ATTRIBUTION =
  "Based on Australian Bureau of Statistics data (International Merchandise Trade), as published on the National Freight Data Hub, Department of Infrastructure; CC BY 3.0 AU.";

/**
 * The Amazon stores each import block's Amazon top 100 row reads (importShelf.ts):
 * the market's own stores — the EU-27's three, each on its own line, never
 * summed. Amazon UK stays on the Shelf tab: the UK has no import block.
 */
export const IMPORT_AMAZON_STORES: Readonly<Record<ImportReporter, readonly string[]>> = {
  JP: ["JP"],
  EU27: ["DE", "FR", "ES"],
  US: ["US"],
  // The board reads no Amazon Australia store, so Australia's block has no Amazon top 100 row.
  AU: [],
};

/**
 * Shares that fell (importShare.ts, row B): at most this many origins per
 * span — more only where a printed tie falls at the cut — and only a fall of
 * FELL_MIN_PP or more in the printed shares.
 */
export const FELL_MAX = 3;
export const FELL_MIN_PP = 0.1;

/**
 * Row B's one Reads-as sentence, and the Reference's limit: what a falling
 * share is — an origin's imports growing more slowly, or falling more, than
 * every other origin's together, the same test Korea's own falling share is
 * read by — and what it is not. Never "Korea took share from": a share says
 * nothing about where any buyer switched.
 */
export function fellReadsAs(otherImports: string): string {
  return `A falling share means that origin's imports grew more slowly, or fell more, than ${otherImports}; it does not show where buyers switched.`;
}

/**
 * Value and weight (importShare.ts, row C): weight is the kilograms each
 * importer publishes beside the value, from the same file or call — Japan's
 * Quantity2 (KG) in the e-Stat files, Comext's QUANTITY_IN_100KG, and the
 * Census Bureau's GEN_QY1_MO (KG), which its API serves only at HS10. The US
 * series has weight from Jan 2020: the API answers 0 kg, still reading KG,
 * for every month before (checked on the research's HS10 answer for 2015 and
 * on Korea's own series for 2016–2024, read 2026-10-15 — the other countries'
 * 2016–2019 months were not read), so those months are stored with no weight,
 * never 0. Why: from 1 Jan 2020 the US tariff schedule's unit of quantity for
 * all seven ten-digit lines under 3304 (3304.10.00.00 to 3304.99.50.00)
 * changed from "X" (none) to kg — CBP OPA publication 0866-0319, "TFTEA
 * Harmonized Tariff Schedule Unit of Quantity Change: New Units of Quantity
 * for Duty-Free Statistical Suffixes", effective 01/01/2020, page 1 of 33
 * (read 2026-10-16, a downloaded copy of the PDF). The Reference names it.
 */
export const US_KG_FROM: Period = "2020-01";

/** Row C's label: its two measures, never "price" (the row's change in value per kg is a unit value). */
export const WEIGHT_ROW_LABEL = "Value and weight";

/** Row C's dim tail, after its first sentence, and the Method's: what value per kg is, in the fewest words. */
export const UNIT_VALUE_NOT_PRICE = "Value per kg is a unit value, not a price.";

/**
 * The Reference's limit on value per kg — what moves it, and what row C sets
 * beside what. Korea's value under HS 3304.99 ("other"), as shares of its HS
 * 3304 value — the Reference prints 2025's, a whole year that stays true as
 * the windows move:
 *  · the US, two lines — 3304.99.10 (petroleum jelly put up for retail sale)
 *    and the residual 3304.99.50: together 78.8% in 2024, 77.9% in 2025 and
 *    82.0% in Jan–Aug 2026, 3304.99.50 alone 74.2%, 75.0% and 75.2%, on the
 *    board's own CIF answers at HS10 (2026-10-16); on customs value (GEN_VAL,
 *    the research's answers of 2026-10-15) 78.6%, 77.7% and 81.9%, and 73.9%,
 *    74.9% and 75.2%;
 *  · the EU, its one line 33049900: 87.1% in 2024, 88.5% in 2025 and 92.6% in
 *    Jan–Jul 2026 (Comext CN8, the research's answer of 2026-10-15); rechecked
 *    on Comext's answer of 2026-10-19 (last update 16/10/26), KR, VALUE_IN_EUROS:
 *    €942,600,033 of €1,066,520,021 in 2025 = 88.38%, printed 88% (and
 *    €592,369,912 of €681,136,086 in 2024 = 86.97%);
 *  · Japan, two lines (330499010, 330499090): 69.1% in 2024, 70.3% in 2025 and
 *    76.9% in Jan–Aug 2026, the e-Stat files — no single line holds most of it
 *    (38.7% in 2025 for the larger).
 * (The research's "74%" and "87–88%" — quantities.md §4 — are the BASE periods
 * of its comparisons, 2024 and Jan–Jul 2025, not 2025 and 2026.) A change of
 * mix between the US's lines moved Korea's unit value there by 5.5 points in a
 * year; within one line it cannot be seen at all.
 *
 * What row C compares: Korea's change in value per kg beside that of all
 * other origins in the importer's count combined (for the EU-27, imports from
 * outside the EU less Korea's) — two changes, one market, the same windows — and
 * its share by weight beside its share by value, which shows only whether its
 * goods carry more or less value per kg than the market's imports as a whole.
 * Never a level, one named origin, or another market. Why no level is said
 * once, in the Reference's leaves-out line, not here.
 * The three importers with the row value at CIF, so freight and insurance are
 * inside every value, and each in its own currency, so exchange rates move it
 * too; Australia values at FOB, and has no row, so the CIF clause names them.
 */
export const UNIT_VALUE_LIMIT =
  "Value per kg is a unit value, not a price: it moves with the mix of products inside HS 3304 as well as with prices, freight and exchange rates (Japan's, the EU-27's and the US's values are CIF), and most of Korea's value sits under HS 3304.99, 'other' (in 2025: the EU 88%, in one line; the US 78%, in two, 75% in its residual line alone; Japan 70%, in two), so a change of mix inside a line cannot be seen. Korea's change is set only beside that of all other origins in the importer's count combined, in the same market over the same months — never beside one named origin or another market — and its share by weight beside its share by value says only whether its goods carry more or less value per kg than that market's imports as a whole, themselves a mix of different products.";

/**
 * What HS 3304 is not — the view's line under its header and the Reference's
 * measures print this one sentence, so "make-up and skin-care" is never read
 * as all cosmetics.
 */
export const IMPORT_SCOPE_EXCLUDES =
  "Not counted: perfume (3303), hair care (3305), oral care (3306), bath, shaving, deodorant and other 3307 preparations, and soap and skin washes such as foam cleansers (3401).";
