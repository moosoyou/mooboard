import "server-only";
import { AMOREPACIFIC_HISTORY } from "./amorepacific";
import { COSMAX_HISTORY } from "./cosmax";
import { KOLMAR_HISTORY } from "./kolmar";
import { LGHH_HISTORY } from "./lghh";
import type { CompanyHistoryRecord } from "./types";

/**
 * The declared ten-year histories, in the board's declared order (strongest
 * export links first): server-only, no I/O. Each file is the durable copy of
 * the verified research (2026-10-02), generated once and then owned here;
 * see each file's header. The client-safe list of ids is HISTORY_COMPANIES in
 * companyHistoryFold.ts (a test keeps the two equal).
 */
export const COMPANY_HISTORIES: CompanyHistoryRecord[] = [AMOREPACIFIC_HISTORY, LGHH_HISTORY, COSMAX_HISTORY, KOLMAR_HISTORY];

export function historyRecord(companyId: string): CompanyHistoryRecord | null {
  return COMPANY_HISTORIES.find((r) => r.companyId === companyId) ?? null;
}

export type * from "./types";
