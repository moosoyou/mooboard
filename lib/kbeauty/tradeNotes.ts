import { BASES, basisCodes, type BasisKey, type BucketKey } from "./tradeCodes";
import { addMonths, type Period } from "./tradePeriods";
import { membersAt, namedPartnersAt, regionByKey, type SeriesKey } from "./tradeRegions";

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

// ─── An entry inside Rest of world ──────────────────────────────────────────

/**
 * A single-month entry filed to a partner the board does not read on its own,
 * so it sits inside Rest of world (World minus every named destination) and
 * inside World. Declared as TRADE_NOTES are — the month, the partner, the
 * lines, a letter and where it was found, never a number — and SHOWN AS
 * PUBLISHED: never adjusted, never left out of a sum, never called an error.
 *
 * ITS WORDS ARE THE BOARD'S OWN CELLS. The board stores no figure for the
 * partner, so the note prints Rest of world's: its value and dollars per
 * kilogram under each line that month, against the range of the same line's
 * dollars per kilogram over the ENTRY_PRIOR_MONTHS before
 * (trade.ts `residualEntries`). Only where it was filed comes from the read
 * that found it.
 *
 * DATA-CONDITIONAL. It is lettered only while the stored month still carries
 * what was found: Rest of world's dollars per kilogram under one of its lines
 * that month at least ENTRY_SIGNATURE times that line's median over the
 * ENTRY_PRIOR_MONTHS before. If Korea Customs restates the month, the letter
 * and the note go by themselves; nothing here needs deleting.
 *
 * Aug 2026 (c): the read of 11 Oct 2026 (data.go.kr 15100475, partner CA)
 * found Canada's 3304991000 at $239/kg and its 3304999000 at $142/kg, against
 * $29–36/kg and $14–36/kg in the eleven months before (a comment only: the
 * board stores no Canada figure and prints none). On the
 * stored cells (2026-10-11) Rest of world's 3304991000 stood at 2.25 times its
 * median — no other month since 2003 passes 1.6 — and its 3304999000 at 1.47
 * (a line whose Rest of world has passed 2 before, in 2003–2008): the
 * signature is read on either line, and the note words both. Those ratios
 * are with Australia inside Rest of world. With Australia a destination of
 * its own (from its tradeRegions `firstRead.named` day) they are 2.45 and
 * 1.64 on the stored cells of 16 Oct 2026; on 3304991000 no other month since
 * 2003 passes 1.9 (Feb 2014, 1.84), and the functional line still passed 2
 * only in 2003–2008.
 *
 * WHERE IT IS LETTERED (tradeNotes.windowLetters, read by each view): every
 * value or change whose window — or, for a change, whose earlier window —
 * holds the month, on a series that holds the entry (entriesOn): World and
 * Rest of world, in a bucket or total holding one of its lines — in the
 * Monthly view, the long run (the year in progress in its lede; once the year
 * is complete, as a and b are: tradeLongRun.entryNotes), the Overview, and
 * Companies' quarter not yet filed — Latest period and the 10-year view's
 * quarter so far (companyEntries.ts). A count of destinations or a direction
 * dot is not lettered, and a share only on the card of a series that holds it
 * (Rest of world's, World's own mix; the long run's category cards holding
 * its lines). A named destination's contribution is pp of World's year-earlier
 * total: lettered in a sentence when that total holds it (Breadth's, the
 * Overview's); a mix view, the year-to-date table and the contribution bars
 * say once which of their figures read a World total that holds it.
 */
export interface ResidualEntry {
  id: string;
  /** Neutral letter, after TRADE_NOTES' in date order. */
  letter: string;
  period: Period;
  /** ISO-2 of the partner it was filed under — in no named destination. */
  partner: string;
  /** The partner's name: the board's regions do not name it. */
  partnerName: string;
  /** The customs lines it was filed under, each read on its own. */
  lines: readonly string[];
  /** Where it was found, as TradeNote.source. */
  source: string;
}

export const RESIDUAL_ENTRIES: readonly ResidualEntry[] = [
  {
    id: "ca-2026-08-3304991000-3304999000",
    letter: "c",
    period: "2026-08",
    partner: "CA",
    partnerName: "Canada",
    lines: ["3304991000", "3304999000"],
    source: "Korea Customs trade statistics via data.go.kr (15100475 item × country, partner CA; 15101609 item × World); found in a check of 11 Oct 2026, figures as the board stores them",
  },
];

/** The months before the entry that its words and its signature read: the year to it. */
export const ENTRY_PRIOR_MONTHS = 11;

/**
 * Months the declared entries inside Rest of world are read over
 * (trade.residualEntries) beyond a read that starts at `readSince`: each
 * entry's month and the ENTRY_PRIOR_MONTHS before it, for World and every
 * named partner (Rest of world is World less all of them) — only where that
 * read does not already reach, and never for an entry past `expected`; null
 * when nothing more is needed. Shared by the companies and company-history
 * routes, whose market reads start later than an entry's year once their
 * comparisons move on.
 */
export function entryReadSpan(readSince: Period, expected: Period): { since: Period; until: Period } | null {
  const due = RESIDUAL_ENTRIES.filter((e) => e.period <= expected);
  if (!due.length) return null;
  const since = due.map((e) => addMonths(e.period, -ENTRY_PRIOR_MONTHS)).sort()[0];
  const until = [...due.map((e) => e.period).sort().slice(-1), addMonths(readSince, -1)].sort()[0];
  return since <= until ? { since, until } : null;
}

/** The signature: Rest of world's $/kg under one of the entry's lines, that month, at least this many times its median over the ENTRY_PRIOR_MONTHS before. */
export const ENTRY_SIGNATURE = 2;

/** An entry as a view reads it — computed on the server, only while it carries its signature. */
export interface EntryMark {
  id: string;
  letter: string;
  period: Period;
  partner: string;
  lines: string[];
  /** Its words, from the cells: "Aug 2026: Rest of world under … ." */
  text: string;
  /** Where it was found (ResidualEntry.source), for a view's Method. */
  source: string;
}

/**
 * Whether an entry sits in a series: its lines include one of the entry's, and
 * its destination holds the partner that month — World holds every partner,
 * Rest of world every partner no named destination counts.
 */
export function entryLands(e: { partner: string; lines: readonly string[]; period: Period }, basis: BasisKey, bucket: BucketKey | "total", dest: SeriesKey): boolean {
  const codes = bucket === "total" ? basisCodes(basis) : (BASES[basis].buckets.find((b) => b.key === bucket)?.codes ?? []);
  if (!e.lines.some((l) => codes.includes(l))) return false;
  if (dest === "WORLD") return true;
  if (dest === "ROW") return !namedPartnersAt(e.period).includes(e.partner);
  return membersAt(regionByKey(dest), e.period).includes(e.partner);
}

/** The entries in a series. */
export function entriesOn<T extends { partner: string; lines: readonly string[]; period: Period }>(entries: readonly T[] | null | undefined, basis: BasisKey, bucket: BucketKey | "total", dest: SeriesKey): T[] {
  return (entries ?? []).filter((e) => entryLands(e, basis, bucket, dest));
}

/**
 * The letters of the entries a market read holds: in one of `months` (those
 * months exactly), on one of `regions`, under one of `buckets`. Sorted, each
 * once. The Companies tab's rule (companyEntries.ts) on a read's own months.
 */
export function readLetters(entries: readonly EntryMark[] | null | undefined, regions: readonly SeriesKey[], buckets: readonly BucketKey[], months: readonly Period[]): string[] {
  const read = new Set(months);
  return [
    ...new Set((entries ?? []).filter((e) => read.has(e.period) && regions.some((k) => buckets.some((b) => entryLands(e, "all", b, k)))).map((e) => e.letter)),
  ].sort();
}

/**
 * The letters of the entries a figure holds: those in the `len` months to
 * `end` — and, for a change on `lag` months earlier, those in its earlier
 * window too, which moves the change as much. Sorted, each once.
 */
export function windowLetters(entries: readonly { letter: string; period: Period }[], end: Period, len: number, lag = 0): string[] {
  const inside = (to: Period) => {
    const from = addMonths(to, -(len - 1));
    return entries.filter((e) => e.period >= from && e.period <= to).map((e) => e.letter);
  };
  return [...new Set([...inside(end), ...(lag ? inside(addMonths(end, -lag)) : [])])].sort();
}

/** The letters in `xs` that `shown` does not already carry — a grid cell's YoY, beneath its value, which carries the cell's letter once (ExportsGrid). */
export function lettersBeyond(xs: readonly string[], shown: readonly string[]): string[] {
  return xs.filter((x) => !shown.includes(x));
}

/**
 * A letter in running text — "+43.3%[c]" — which the components draw as a
 * superscript (EntryMarks.tsx `Marked`) and a tooltip reads as it is. Empty
 * when there is none, so a sentence without an entry is unchanged.
 */
export function markText(letters: readonly string[] | null | undefined): string {
  return letters?.length ? `[${letters.join(",")}]` : "";
}

/** markText's marks, captured: splitting a sentence on it leaves the letters at the odd indices. */
export const MARK_SPLIT = /\[([a-z](?:,[a-z])*)\]/;
