import { nowcastCellOf } from "./companiesView";
import type { CategoryBasis, CompanyDriver } from "./companyDrivers";
import { isCompared, quarterMonths, type CompanyEntry } from "./companyFold";
import type { BucketKey } from "./tradeCodes";
import { addMonths, type Period } from "./tradePeriods";
import type { SeriesKey } from "./tradeRegions";
import { entryLands, type EntryMark } from "./tradeNotes";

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
 * WHERE IT IS LETTERED. The quarter not yet filed — its figure, each line's
 * market, in the row, the card and the driver card — and its figures in the
 * Overview's one-time method line; in the 10-year view, the running quarter
 * so far (companyHistoryFold `running.letters`, the same rule on the line's
 * comparator). A filed comparison holds none today: no record's filed or base
 * period, and no 10-year point's, reaches Aug 2026. The tests fail as soon as
 * one does (the 3Q26 filings), so the filed comparison is lettered by this
 * same rule before it is shown.
 */

/** The letters a market read holds: its regions, its buckets, its months and the same months a year earlier. Sorted, each once. */
export function marketLetters(entries: readonly EntryMark[] | null | undefined, regions: readonly SeriesKey[], buckets: readonly BucketKey[], months: readonly Period[]): string[] {
  const read = new Set([...months, ...months.map((p) => addMonths(p, -12))]);
  return [
    ...new Set(
      (entries ?? []).filter((e) => read.has(e.period) && regions.some((k) => buckets.some((b) => entryLands(e, "all", b, k)))).map((e) => e.letter),
    ),
  ].sort();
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
 * The entries a Companies payload letters anywhere, for the tab's one list:
 * only from the quarters the tab shows (companiesView.nowcastCellOf). A
 * quarter left out — LG H&H's beside its blank filed comparison — letters
 * nothing, so the list never names an entry no figure on the tab holds.
 */
export function companiesEntries(companies: readonly CompanyEntry[], entries: readonly EntryMark[] | null | undefined): EntryMark[] {
  const used = new Set(companies.filter((e) => nowcastCellOf(e) != null).flatMap((e) => nowcastMarks(e, entries)?.value ?? []));
  return (entries ?? []).filter((x) => used.has(x.letter));
}
