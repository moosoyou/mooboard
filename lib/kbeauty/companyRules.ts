import { expectedLatest, quarterKey } from "./tradePeriods";

/**
 * The two thresholds the Companies fold decides with and the Companies tab
 * prints, in a module of their own so a client component can print them
 * without importing the fold — which would pull the declared revenue records
 * (companyDrivers.ts) into the browser bundle. companyFold.ts re-exports both;
 * the text that states them interpolates these constants, so changing one
 * cannot leave the sentence behind.
 */

/**
 * Small-base guard for a company line: no growth rate when the prior period
 * averages under ₩1bn a month (₩6bn a half, ₩3bn a quarter) — about the same
 * bar as the export grid's $1mn a month. VT's Europe line grew from ₩1.8bn to
 * ₩11.9bn in a half: "+571%" would be the loudest number on the page and
 * mean the least. The values are still shown, and the line still counts in
 * the mix — its CONTRIBUTION (its increment over the whole compared base) is
 * a fair number even where its own rate is not.
 */
export const SMALL_LINE_KRW_MN_PER_MONTH = 1_000;

/** The small-base bar as printed: "₩1bn". */
export const SMALL_LINE_LABEL = `₩${(SMALL_LINE_KRW_MN_PER_MONTH / 1_000).toLocaleString("en-US", { maximumFractionDigits: 2 })}bn`;

/** The current-weight mix is mentioned only when it differs from the base-weight mix by more than this (pp). */
export const MIX_NOTE_PP = 5;

/**
 * The Companies tab's two rules for what is NOT compared, in the words its
 * Method list and the Reference's "What the board leaves out" share (one
 * source, so the two never drift).
 */
export const NOT_FULLY_READ_RULE = "A line whose markets are not fully read is not shown, and nor is the company's market comparison.";
export const REGISTER_RULE = "A line touched by a declared acquisition, disposal or exit in its window is not compared (the 10-year register).";
/** Rule 4 of the fact-only board: a weak comparison is dropped, not caveated. */
export const WEAK_LINK_RULE =
  "A revenue line only weakly linked to Korean exports — mostly local production, or domestic duty-free sales booked as overseas — is not compared (mapping none), rather than compared under a caveat; its reason is on the company's profile.";

// ─── The quarter not yet filed ──────────────────────────────────────────────

/**
 * The day the Companies tab's quarter not yet filed moved to the filed
 * comparison's own base-period mix (before it: the latest disclosed mix). It
 * dates the method note below and keys the Overview's one-time "What
 * changed" line (overview.ts `snapshotOf`). SET IT TO THE DAY THE CHANGE SHIPS,
 * in the commit that ships it.
 */
export const QUARTER_METHOD_FROM = "2026-10-07";

/**
 * The board month on QUARTER_METHOD_FROM ("2026-08"), and its quarter
 * ("2026-Q3"). The one-time "What changed" line states before → after
 * figures only while the board month is still that month: the old rule was
 * retired with Aug on the board, so its reading of any later month (Jul–Sep,
 * once Sep is read) is one no reader ever saw, and the line states the method
 * alone (overviewText.ts `quarterMethodLine`).
 */
export const QUARTER_METHOD_MONTH = expectedLatest(new Date(`${QUARTER_METHOD_FROM}T12:00:00+09:00`));
export const QUARTER_METHOD_QUARTER = quarterKey(QUARTER_METHOD_MONTH);

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-10-13" → "13 Oct 2026". */
export const dayLabel = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTH_NAMES[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

/** The dated method note: the Companies Method list and the Reference's revenue entry print it as is. */
export const QUARTER_METHOD_NOTE = `From ${dayLabel(QUARTER_METHOD_FROM)}, the quarter not yet filed weighs each line by the same base period as the filed comparison beside it; before, by the latest disclosed mix.`;

/**
 * Its limit, in the same two places. The cell is weighed by the base period of
 * the filing on the card (2Q25, H1 2025); the filing of the quarter itself
 * brings its own base period (3Q25 for a 3Q26 filing), so the filed market
 * figure can differ from the cell even at all three months — no restatement
 * needed. The closing negation is fixed wording (a test asserts it).
 */
export const QUARTER_LIMIT =
  "The quarter not yet filed is market growth for the months published, weighed by the base period of the filed comparison beside it (one compared line: its comparator alone). When the company files that quarter, the filed comparison is weighed by that filing's own base period, so its market figure can differ from this one even at all 3 months. A market reading, not a revenue estimate.";
