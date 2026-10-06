import { COMPANY_DRIVERS, type CompanyDriver } from "./companyDrivers";

/**
 * Every company record that has LEFT the board, kept exactly as it stood —
 * never overwritten, never edited. Client-safe data, no I/O.
 *
 * WHY. The Companies tab's quarter not yet filed weighs each line by the
 * filed comparison's base period, and those weights come from the record
 * (companyDrivers.ts), not from the customs bank. The bank is append-only and
 * vintaged, so the MARKET side of any past day's reading can be rebuilt
 * exactly (companyFold.nowcastAsOf); the weights can be rebuilt only if the
 * record that was on the board that day still exists. This file is where it
 * goes. Together with the vintaged bank and each record's `firstDisclosure`,
 * it is the whole capture a quarter-by-quarter record will be built from: the
 * reading on the customs data published before the company's first
 * disclosure, beside the figure it then filed. Nothing here is on screen.
 *
 * THE PROCEDURE, at every re-transcription (a company files a new period):
 *  1. Copy the record as it is on the board — unchanged, its own
 *     `firstDisclosure` included — into COMPANY_DRIVERS_ARCHIVE, with `until`,
 *     the last KST day it was on the board (the day before the new record
 *     ships).
 *  2. Only then replace the record in companyDrivers.ts with the new period,
 *     declaring the new period's `firstDisclosure`.
 * An archived record is never edited afterwards, even to correct it: a
 * correction is a new record on the board, and the old one stays what the
 * board showed. The tests hold the archive to this shape (one entry per
 * company and period, older than the company's record on the board, in date
 * order).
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
