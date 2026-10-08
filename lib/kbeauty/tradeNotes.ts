import type { Period } from "./tradePeriods";

/**
 * Single-month entries in the Korea Customs record that the long-run view
 * letters, so a reader sees where one month carries a year — shown AS
 * PUBLISHED, never adjusted, smoothed or called an error. Client-safe.
 *
 * WHAT IS DECLARED HERE, AND WHAT IS NOT. Only where the entry is: the month,
 * the partner and the HS line, a letter, and where it was found. No number:
 * every figure the note prints — the month's value and dollars per kilogram,
 * and the range of the rest of that year under the same line — is computed
 * from the banked cells when the route builds the payload
 * (tradeLongRun.ts `buildLongRunPayload`), so the repo holds no trade value
 * and a restated month restates the note.
 *
 * Both were found in the research pull of 2026-10-05 (World and China,
 * data.go.kr 15101609 and 15100475) and confirmed by an independent re-read:
 * each is a single month far outside the same line's other months to the same
 * partner, large enough to move its year's World total visibly. Nothing here
 * says why; the board does not know.
 */
export interface TradeNote {
  id: string;
  /** Neutral letter in the chart's flag lane: a, b, … in date order. */
  letter: string;
  period: Period;
  /** ISO-2 of the partner the entry was filed under. */
  partner: string;
  hs10: string;
  /**
   * Where the entry was found — the datasets, and the research read that
   * found it. Not when the printed figures were read: those are the board's
   * own cells (the Method's Revisions sentence dates them).
   */
  source: string;
}

export const TRADE_NOTES: readonly TradeNote[] = [
  {
    id: "cn-2004-12-3305100000",
    letter: "a",
    period: "2004-12",
    partner: "CN",
    hs10: "3305100000",
    source: "Korea Customs trade statistics via data.go.kr (15100475 item × country, 15101609 item × World); found in a research read of 5 Oct 2026, figures as the board stores them",
  },
  {
    id: "cn-2010-12-3304999000",
    letter: "b",
    period: "2010-12",
    partner: "CN",
    hs10: "3304999000",
    source: "Korea Customs trade statistics via data.go.kr (15100475 item × country, 15101609 item × World); found in a research read of 5 Oct 2026, figures as the board stores them",
  },
];
