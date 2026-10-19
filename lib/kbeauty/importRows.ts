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

/** A run of row C's words: `whole` ones are never broken across lines. */
export interface Phrase {
  text: string;
  whole: boolean;
}

/** Row C as the view sets it: its label, the growth sentence with the unit-value tail after it, then the shares by weight and by value. */
export interface WeightView {
  label: string;
  text: string;
  /** "Value per kg is a unit value, not a price." — dim, after the first sentence, opening the Method. */
  tail: string;
  shares: string;
  /** `text` and `shares` cut into phrases (`weightPhrases`): joined, each is its sentence, character for character. */
  textPhrases: Phrase[];
  sharesPhrases: Phrase[];
}

/**
 * Row C's figure groups, each kept on one line as row B keeps each origin's
 * fall and row D each window: a window ("12 months to Aug 2026"), a measure
 * with its growth and the currency it is of ("value in yen +9.2%", "weight
 * +15.1%", "value per kg in yen −5.1%") and anything in parentheses ("(all
 * other origins −6.7%)", "(44.6% by value)"). Korea's value per kg and the
 * comparison after it are two groups, side by side, wrapping only at the
 * space between them: together, the EU-27's ("value per kg in euros −15.7%
 * (all other non-EU origins −13.2%)") would not fit the 288 px a 320 px
 * screen leaves (Geist at text-label's ~12 px: about 5.5 px a character, so
 * about 52 characters). Found in the fold's sentence rather than rebuilt from
 * its numbers, so an answer cached at the edge, whatever its wording — with
 * no currency named, as before it was — is laid out as written.
 */
const WEIGHT_GROUPS = /12 months to [A-Z][a-z]{2} \d{4}|value per kg(?: in [a-z]+)? [+−-]?\d+(?:\.\d+)?%|\([^()]*\)|(?:value(?: in [a-z]+)?|weight) [+−-]?\d+(?:\.\d+)?%/g;

/** A sentence of row C as phrases: its figure groups whole, the words between free to wrap. Joined, the sentence as given. */
export function weightPhrases(text: string): Phrase[] {
  const out: Phrase[] = [];
  let at = 0;
  for (const m of text.matchAll(WEIGHT_GROUPS)) {
    if (m.index > at) out.push({ text: text.slice(at, m.index), whole: false });
    out.push({ text: m[0], whole: true });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at), whole: false });
  return out;
}

export interface BlockRows {
  /** Row B; null when it is left out. */
  fell: FellRow | null;
  /** Row C; null when it is left out — the fold left it out, or the answer predates it. */
  weight: WeightView | null;
  /** Row D's lines and its one turnover sentence; null when no store has a line. */
  amazon: { lines: AmazonLine[]; turnover: string | null } | null;
}

/** Row C for one block, or null: the fold left it out, or the answer predates it (or has it in a shape this code cannot read). */
export function weightView(m: ImportMarketView): WeightView | null {
  const w = m.weight ?? null;
  return w && typeof w.text === "string" && typeof w.shares === "string"
    ? { label: WEIGHT_ROW_LABEL, text: w.text, tail: UNIT_VALUE_NOT_PRICE, shares: w.shares, textPhrases: weightPhrases(w.text), sharesPhrases: weightPhrases(w.shares) }
    : null;
}

/**
 * Whether any block has row C. Only then does the view's Method describe it
 * and say growth rates are shown: with none — before the kg column, or before
 * its weights are read — the Method says what it said before row C, word for
 * word, and describes no row that no block shows.
 */
export function hasWeightRow(markets: readonly ImportMarketView[]): boolean {
  return markets.some((m) => weightView(m) !== null);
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
  const weight = weightView(m);
  const lines = shelf.state === "read" ? amazonLines(m.reporter, shelf.markets, shelf.events) : [];
  const amazon = lines.length ? { lines, turnover: amazonTurnoverSentence(lines) } : null;
  return fell || weight || amazon ? { fell, weight, amazon } : null;
}

/** The separator before item `i` of `n` in running text: "", ", ", " and " — the view's listJoin, item by item. */
export function listSep(i: number, n: number): string {
  return i === 0 ? "" : i === n - 1 ? " and " : ", ";
}
