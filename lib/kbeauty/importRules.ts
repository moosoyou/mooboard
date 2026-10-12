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
 * edition since, and the end of the duty-free de minimis exemption (parcels
 * of $800 or less; 2 May 2025 for China and Hong Kong, 29 Aug 2025 for every
 * other country) shows no step in this series. Such parcels were not in
 * Census trade data at all before (NBER w32607); since, the rise shows in
 * the low-value estimate below. Checked on the 2026-10-12 answers: China's
 * HS 3304 imports ran −45% on a year earlier in May 2025; Korea's −18%, +22%,
 * −6% and −5% in Sep–Dec 2025, the total −12%, −1%, −11% and −13%. So the
 * change between the 12 months to Aug 2025 (before the cutoff) and to Aug
 * 2026 (after it) is stated, with the cutoff named in the view's Threshold
 * line and the Reference.
 *
 * What is inside the series: the Census Bureau fully compiles imports on
 * shipments over $2,000 ($250 for certain quota items); smaller ones it
 * "rolls up" into the product detail where it can — those are in HS 3304 —
 * and the rest it estimates by country only, under 9999.95.0000 ("estimated
 * imports of low valued transactions"), outside every product
 * (census.gov/foreign-trade/guide/sec2.html, read 2026-10-12). Korea's line
 * there, in the API's answer of 2026-10-12: $37–59mn a month from Jan 2024
 * to Nov 2025, $69–98mn a month from Dec 2025 to Aug 2026; all countries'
 * $2.0–2.2bn a month in Jan–Apr 2025, $2.7–3.4bn from Jul 2025.
 */
export const IMPORT_FIRST_MONTH = { JP: "2015-01", EU27: "2021-01", US: "2010-01" } as const satisfies Record<string, Period>;

/** Declared breaks in the HS classification: no change in share is computed across one, and no line is drawn across one. */
export const IMPORT_BREAKS: readonly Period[] = ["2028-01"];

/**
 * The notice the Census Bureau's API terms require, word for word, wherever
 * its figures are shown: the US block's source line, the view's Method and
 * the Reference. It is never reworded, and nothing beside it implies the
 * Census Bureau endorses the board.
 */
export const CENSUS_NOTICE = "This product uses the Census Bureau Data API but is not endorsed or certified by the Census Bureau.";

/**
 * What HS 3304 is not — the view's line under its header and the Reference's
 * measures print this one sentence, so "make-up and skin-care" is never read
 * as all cosmetics.
 */
export const IMPORT_SCOPE_EXCLUDES =
  "Not counted: perfume (3303), hair care (3305), oral care (3306), bath, shaving, deodorant and other 3307 preparations, and soap and skin washes such as foam cleansers (3401).";
