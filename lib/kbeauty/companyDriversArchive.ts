import { COMPANY_DRIVERS, type CompanyDriver } from "./companyDrivers";

/**
 * Every company record that has LEFT the board, kept exactly as it stood —
 * never overwritten, never edited. Client-safe data, no I/O.
 *
 * WHY. The Companies tab's quarter not yet filed weighs each line by the
 * filed comparison's base period, and those weights come from the record
 * (companyDrivers.ts), not from the customs bank. The bank is append-only and
 * vintaged, so the MARKET side of a past day's reading is rebuilt exactly from
 * it (companyFold.nowcastAsOf); the lines and weights only if the record that
 * was on the board that day still exists — this file — and the register as it
 * stood that day (each event added later carries `declared`;
 * companyFold.registerAsOf). Together with each record's `firstDisclosure`,
 * that is what a quarter-by-quarter record will be built from: the reading on
 * the customs data published before the company's first disclosure, beside
 * the figure it then filed. A day before QUARTER_METHOD_FROM is rebuilt under
 * the current method, not the one then on the board. Nothing here is on
 * screen.
 *
 * THE PROCEDURE, at every re-transcription (a company files a new period):
 *  1. Copy the record as it is on the board — unchanged, its own
 *     `firstDisclosure` included — into COMPANY_DRIVERS_ARCHIVE, with `until`,
 *     the last KST day it was on the board (the day before the new record
 *     ships). Write it as a LITERAL (paste the JSON of the record as it
 *     stands), never by referring to or spreading the live constants it was
 *     built from (CUSTOMERS, the category objects, the bucket lists …): a
 *     later edit to those would move the archived weights silently.
 *  2. Save the same JSON as lib/kbeauty/__tests__/data/archive/
 *     <companyId>-<period label, spaces as hyphens>.json ("apr-2Q26.json",
 *     "vt-H1-2026.json"); the tests hold each archived entry equal to its
 *     file, so an edit anywhere that moves an archived record fails them.
 *  3. Only then replace the record in companyDrivers.ts with the new period,
 *     declaring the new period's `firstDisclosure`.
 * An archived record is never edited afterwards, even to correct it: a
 * correction is a new record on the board, and the old one stays what the
 * board showed. The tests hold the archive to this shape (one entry per
 * company and period, older than the company's record on the board, in date
 * order, each equal to its committed JSON).
 */
export interface ArchivedDriver {
  record: CompanyDriver;
  /** The last KST day this record was on the board, "2026-11-10". */
  until: string;
}

/** Empty until the first re-transcription (3Q26 filings, from about 6 Nov 2026). Oldest first per company. */
export const COMPANY_DRIVERS_ARCHIVE: readonly ArchivedDriver[] = [];

/**
 * The record that was on the board at the end of KST day `date`: the oldest
 * archived record of the company still on the board that day, else the record
 * on the board now. Before the first archived record there is nothing older
 * to return, so the oldest one known answers.
 */
export function recordOnBoard(
  companyId: string,
  date: string,
  current: readonly CompanyDriver[] = COMPANY_DRIVERS,
  archive: readonly ArchivedDriver[] = COMPANY_DRIVERS_ARCHIVE,
): CompanyDriver | null {
  const past = archive.filter((a) => a.record.companyId === companyId).sort((a, b) => (a.until < b.until ? -1 : a.until > b.until ? 1 : 0));
  const hit = past.find((a) => date <= a.until);
  return hit?.record ?? current.find((d) => d.companyId === companyId) ?? null;
}
