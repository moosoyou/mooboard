import type { Period } from "./tradePeriods";

/**
 * Shapes shared by the trade store, the fold, the routes and the client.
 * Client-safe: types only.
 */

/** One cell's latest vintage, as the store serves it. */
export interface TradeCell {
  /** ISO-2, or "WORLD". */
  partner: string;
  hs10: string;
  period: Period;
  /** FOB US dollars, latest vintage. */
  value: number;
  /** Net kilograms, latest vintage. */
  qty: number;
  /** Value as first banked (the earliest vintage this store holds — for a
   *  backfilled month, the backfill's read, not KCS's first release); equal to
   *  `value` for a cell never revised since. */
  first: number;
  /** How many vintages the cell has; 1 = never revised. */
  vintages: number;
}

/**
 * One banked VINTAGE of a cell, as kb_trade_obs holds it: the value Korea
 * Customs served for (partner, line, month) when it was read on `firstSeen`.
 * The store is append-only, so the vintages a cell had by any date are a
 * permanent record of what the board could have known then — the companies
 * nowcast's track record is rebuilt from them (companyFold.ts `nowcastAsOf`),
 * with no table of its own.
 */
export interface TradeVintage {
  partner: string;
  hs10: string;
  period: Period;
  value: number;
  qty: number;
  /** The KST day this vintage was read, "YYYY-MM-DD". */
  firstSeen: string;
}

/**
 *  ok              every due call answered
 *  partial         some calls failed or were left for the next run (named)
 *  error           nothing could be read (the publication probe failed, the key
 *                  was refused, every call failed) or nothing could be banked
 *  not_configured  no DATA_GO_KR_SERVICE_KEY — the honest state until the key
 *                  exists, recorded so the board can say so
 *  up_to_date      the newest published month was already banked; nothing due
 */
export type TradeRunStatus = "ok" | "partial" | "error" | "not_configured" | "up_to_date";

export interface TradeRunRow {
  ranAt: string;
  status: TradeRunStatus;
  /** The month that should have been published when the run started. */
  expectedPeriod: Period | null;
  /** The newest month the run found published (the publication probe). */
  newestPeriod: Period | null;
  requested: number;
  ok: number;
  failed: number;
  /** Each failed query, named: "US:3304991000:2025-09..2026-08 (timeout)". */
  failedKeys: string[];
  inserted: number;
  note: string | null;
}
