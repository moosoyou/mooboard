import type { MarketEvent } from "./history";
import { UNIT_VALUE_NOT_PRICE, WEIGHT_ROW_LABEL } from "./importRules";
import { fellHead, fellItemText, marketDecl, type ImportMarketView } from "./importShare";
import { amazonLines, amazonTurnoverSentence, type AmazonLine } from "./importShelf";
import type { ShelfMarketRead } from "./overview";

/**
 * Korea's share · what each block shows below its hairline: row B (the other
 * origins' shares that fell most), row C (value and weight) and row D (Amazon
 * top 100), decided here, pure, so the component only lays them out and a test
 * can feed it any answer.
 *
 * TOLERANT OF AN OLDER ANSWER. /api/kbeauty/imports is held at the edge for up
 * to a day and a half (IMPORTS_CACHE_CONTROL), so right after a release this
 * code can meet an answer cached before Korea's share — no `fell`, no
 * `text.fellLabel`, `text.fellReadsAs` or `text.longRun` — or before its
 * value-and-weight row — no `weight`. Each such row is then left out, as any
 * row with nothing to say is, and the block's other rows stand; nothing throws
 * (main's Exports tab blanked once on a cached answer without a field the new
 * code read: 640e0f1). A block whose market the page code maps to no Amazon
 * store (one a newer answer adds) has no row D.
 */

/** The shelf read row D needs, as one state: still loading, failed (one line under the header, never once per block), or read. */
export type ShelfRead = { state: "pending" } | { state: "failed" } | { state: "read"; markets: ShelfMarketRead[]; events: MarketEvent[] };

export interface FellRow {
  /** "Shares that fell most" · "Non-EU shares that fell most". */
  label: string;
  /** One line per span; each item is set on one line, never split ("the US 19.8% → 7.9% (−11.9pp)"). */
  spans: { key: string; head: string; items: string[] }[];
  readsAs: string | null;
}

/** Row C as the view sets it: its label, the growth sentence with the unit-value tail after it, then the shares by weight and by value. */
export interface WeightView {
  label: string;
  text: string;
  /** "Value per kg is a unit value, not a price." — dim, after the first sentence, opening the Method. */
  tail: string;
  shares: string;
}

export interface BlockRows {
  /** Row B; null when it is left out. */
  fell: FellRow | null;
  /** Row C; null when it is left out — the fold left it out, or the answer predates it. */
  weight: WeightView | null;
  /** Row D's lines and its one turnover sentence; null when no store has a line. */
  amazon: { lines: AmazonLine[]; turnover: string | null } | null;
}

/** Rows B, C and D for one block; null when none has anything to say (the hairline goes too). */
export function blockRows(m: ImportMarketView, shelf: ShelfRead): BlockRows | null {
  const spans = m.fell ?? [];
  const fell: FellRow | null = spans.length
    ? {
        label: m.text.fellLabel ?? marketDecl(m.reporter)?.fellLabel ?? "Shares that fell most",
        spans: spans.map((f) => ({ key: f.span, head: fellHead(f), items: f.items.map(fellItemText) })),
        readsAs: m.text.fellReadsAs ?? null,
      }
    : null;
  const w = m.weight ?? null;
  const weight: WeightView | null = w && typeof w.text === "string" && typeof w.shares === "string" ? { label: WEIGHT_ROW_LABEL, text: w.text, tail: UNIT_VALUE_NOT_PRICE, shares: w.shares } : null;
  const lines = shelf.state === "read" ? amazonLines(m.reporter, shelf.markets, shelf.events) : [];
  const amazon = lines.length ? { lines, turnover: amazonTurnoverSentence(lines) } : null;
  return fell || weight || amazon ? { fell, weight, amazon } : null;
}

/** The separator before item `i` of `n` in running text: "", ", ", " and " — the view's listJoin, item by item. */
export function listSep(i: number, n: number): string {
  return i === 0 ? "" : i === n - 1 ? " and " : ", ";
}
