import { nowcastCellOf } from "./companiesView";
import type { CategoryBasis, CompanyDriver } from "./companyDrivers";
import { isCompared, quarterMonths, type CompanyEntry, type FiledMarks } from "./companyFold";
import type { BucketKey } from "./tradeCodes";
import { addMonths, type Period } from "./tradePeriods";
import type { SeriesKey } from "./tradeRegions";
import { readLetters, type EntryMark } from "./tradeNotes";

/**
 * Companies' readings of Korea Customs exports that hold a lettered entry
 * inside Rest of world (tradeNotes.RESIDUAL_ENTRIES — the payload's
 * `entries`, worked out from the same cells as the market context, present
 * only while the stored month still carries it). Client-safe and pure.
 *
 * A market reading holds an entry when one of its regions holds the entry's
 * partner (World, or Rest of world — the partner is in no named destination),
 * one of its compared categories holds one of the entry's lines, and its
 * months or the same months a year earlier hold the entry's month: the
 * Exports tab's rule (tradeNotes.windowLetters), on the company's own lines.
 *
 * WHERE IT IS LETTERED.
 *  · The quarter not yet filed — its figure, each line's market, in the row,
 *    the card and the driver card — and its figures in the Overview's
 *    one-time method line (`nowcastMarks`).
 *  · The filed comparison (since the 3Q26 records, 21 Nov 2026: their months
 *    hold Aug 2026) — the fold's own `marks` (companyFold `FiledMarks`,
 *    worked out when the payload is built, on the record's compared lines,
 *    its compared categories, and the current and base periods' months
 *    exactly): each compared line's market, outgrowth and contribution; the
 *    market at its mix and the outgrowth wherever the row, card, identity,
 *    lines table and sentence print them; the labelled context comparison by
 *    its own categories; and the Overview's figures read from it (the tile's
 *    outgrowth per name, the results-day line, "now compared"). The
 *    company's own figures (revenue, its growth) are never lettered: they are
 *    not customs reads.
 *  · In the 10-year view, the running quarter so far (companyHistoryFold
 *    `running.letters`, the same rule on the line's comparator). No 10-year
 *    point on a line reading World or Rest of world reaches Aug 2026 yet:
 *    Amorepacific's and LG H&H's registers run through 3Q26 on named
 *    destinations only, and Cosmax's and Kolmar Korea's, whose lines read
 *    World, stay through 2Q26. The tests fail as soon as such a point is
 *    added, so that view's filed comparisons are lettered first.
 * Each view lists the entries its figures letter once (`companiesEntries`),
 * in the entry's own words; a figure is never changed or withheld for it.
 */

/** The letters a market read holds: its regions, its buckets, its months and the same months a year earlier. Sorted, each once. */
export function marketLetters(entries: readonly EntryMark[] | null | undefined, regions: readonly SeriesKey[], buckets: readonly BucketKey[], months: readonly Period[]): string[] {
  return readLetters(entries, regions, buckets, [...months, ...months.map((p) => addMonths(p, -12))]);
}

/** The letters a reading holds: its regions, its compared categories, its months and the same months a year earlier. Sorted, each once. */
export function readingLetters(entries: readonly EntryMark[] | null | undefined, regions: readonly SeriesKey[], cats: CategoryBasis, months: readonly Period[]): string[] {
  return marketLetters(entries, regions, [...new Set(cats.groups.filter((g) => g.compared && g.buckets.length).flatMap((g) => g.buckets))], months);
}

export interface NowcastMarks {
  /** The quarter's figure: every line's letters. */
  value: string[];
  /** Each line's market, by line id. */
  lines: Record<string, string[]>;
}

/** The quarter not yet filed's letters — null when it holds none, so every figure reads as before. */
export function nowcastMarks(e: Pick<CompanyEntry, "nowcast" | "record">, entries: readonly EntryMark[] | null | undefined): NowcastMarks | null {
  const n = e.nowcast;
  if (!n || !entries?.length) return null;
  const lines = Object.fromEntries(n.lines.map((l) => [l.id, readingLetters(entries, l.regions.map((r) => r.key), e.record.categories, n.monthsIn)]));
  const value = [...new Set(Object.values(lines).flat())].sort();
  return value.length ? { value, lines } : null;
}

/**
 * The same quarter under the rule before the method change (CompanyEntry
 * `quarterBefore`, companyFold.quarterBeforeMethod): the filed comparison's
 * compared lines, on the board month's quarter through the board month.
 */
export function quarterBeforeLetters(record: CompanyDriver, quarter: string, boardMonth: Period, entries: readonly EntryMark[] | null | undefined): string[] {
  const months = quarterMonths(quarter).filter((p) => p <= boardMonth);
  return readingLetters(entries, [...new Set(record.lines.filter(isCompared).flatMap((l) => l.regions))], record.categories, months);
}

/**
 * The filed comparison's letters (companyFold `FiledMarks`) — null when it
 * holds none, or for a payload cached before the field existed, so every
 * figure reads as before. Only where the comparison compares a line: a
 * comparison left blank letters nothing.
 */
export function filedMarks(e: Pick<CompanyEntry, "fold">): FiledMarks | null {
  return e.fold.mix?.comparedLines ? (e.fold.marks ?? null) : null;
}

/** The letters a filed comparison prints anywhere: its compared lines (and so its mix), and its context comparison where that is shown. */
export function filedLetters(e: Pick<CompanyEntry, "fold">): string[] {
  const m = filedMarks(e);
  if (!m) return [];
  // The context comparison's letters count only where its box is shown (CompaniesPanel: both figures present).
  const sec = e.fold.secondary?.mix;
  const secShown = sec?.marketGrowth != null && sec.outgrowthPp != null;
  return [...new Set([...m.value, ...(secShown ? m.secondary : [])])].sort();
}

/**
 * The entries a Companies payload letters anywhere, for the tab's one list:
 * from the filed comparisons that compare a line, and only from the quarters
 * the tab shows (companiesView.nowcastCellOf). A quarter left out — LG H&H's
 * beside its blank filed comparison — letters nothing, so the list never
 * names an entry no figure on the tab holds.
 */
export function companiesEntries(companies: readonly CompanyEntry[], entries: readonly EntryMark[] | null | undefined): EntryMark[] {
  const used = new Set([
    ...companies.filter((e) => nowcastCellOf(e) != null).flatMap((e) => nowcastMarks(e, entries)?.value ?? []),
    ...companies.flatMap((e) => (entries?.length ? filedLetters(e) : [])),
  ]);
  return (entries ?? []).filter((x) => used.has(x.letter));
}
