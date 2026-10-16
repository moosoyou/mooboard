import { NO_TURNOVER, spansTurnover, type MarketEvent, type TurnoverLabel } from "./history";
import { turnoverSentence, type TurnoverReading } from "./historyText";
import { IMPORT_AMAZON_STORES } from "./importRules";
import type { ImportReporter } from "./importSource";
import { MARKET_LABEL } from "./marketplaces";
import { MARKET_NAME, SHELF_LOOKBACK_DAYS, SHELF_STALE_DAYS, SHELF_WINDOW_DAYS, shelfDirection, type Direction, type ShelfMarketRead } from "./overview";
import { slots } from "./overviewText";
import { dayMonthLabel } from "./tradePeriods";

/**
 * Korea's share · row D — On Amazon: K-brand slots in Amazon's Beauty top 100
 * for the stores of each market whose import block is shown, from the board's
 * own daily read (the Overview's node and its read, `overview.shelfMarkets`).
 * Pure and client-safe: the shelf read in, one line per store out.
 *
 * A DIFFERENT BASIS FROM THE IMPORT ROWS, said in the row's label: the import
 * rows count goods made in Korea, whatever the brand; these count K-brands,
 * wherever their goods are made, as listings — never sales, never a percent
 * of the shelf, never a sum across stores (the EU-27's three stores are three
 * lines). Nothing here is set against an import figure.
 *
 * WHAT A LINE SAYS: the mean of attributed K-brand slots a day over the days
 * read in the SHELF_WINDOW_DAYS days to the store's newest read day — a floor
 * (≥) while untitled slots remain, and with the number of days read named
 * when it is fewer than SHELF_WINDOW_DAYS (a mean over 3 days says so; a
 * failed day is never a zero) — and, where the Overview's 30-day change passes its
 * gates (`overview.shelfChange`), that change, in the Overview's words and
 * tones. A reading that spans a market-wide turnover, or includes days within
 * 5 weeks after one, is labelled as everywhere else on the board
 * (`history.spansTurnover`, `historyText.turnoverText`): the level's own
 * window, or both windows where the change is shown.
 *
 * LEFT OUT, NOT CAVEATED (fact only): a store with no read; one whose newest
 * read is SHELF_STALE_DAYS or more behind the ladder's newest day (the
 * Companies lanes' stale rule); the change wherever the Overview leaves it
 * blank — which includes a window with fewer than WINDOW_OK_DAYS days read, so
 * a thin week keeps its level, with its days counted, and loses only the
 * change (the spec's rule: Japan, read about every other day, keeps its line).
 * Japan's change opens once its earlier window starts on or after its declared
 * first day on the node (20 Sep 2026).
 */

export { IMPORT_AMAZON_STORES };

/** Row D's label: the basis, said where the row begins. */
export const AMAZON_ROW_LABEL = "On Amazon · K-brands, wherever made (the board's own daily read)";

export interface AmazonLine {
  market: string;
  /** "Amazon Germany". */
  store: string;
  /** "Germany" — how a turnover label names the reading. */
  name: string;
  /** Mean attributed K-brand slots a day over the window; a floor when `floor`. */
  k: number;
  floor: boolean;
  window: { from: string; to: string };
  /** Days read in the window (1 to SHELF_WINDOW_DAYS): the mean is over these, and the line names them when fewer than all. */
  days: number;
  /** The 30-day change, where its gates pass; null otherwise (left out). */
  delta: number | null;
  direction: Direction | null;
  /** What the line's reading spans: both windows where the change is shown, else the level's own. */
  turnovers: TurnoverLabel;
}

/** "5–11 Oct", "29 Sep – 5 Oct": a window in the board's date style. */
export function daySpan(w: { from: string; to: string }): string {
  return w.from.slice(0, 7) === w.to.slice(0, 7) ? `${Number(w.from.slice(8, 10))}–${dayMonthLabel(w.to)}` : `${dayMonthLabel(w.from)} – ${dayMonthLabel(w.to)}`;
}

/** One line per store of `reporter`'s market that passes the gates, in the declared store order. */
export function amazonLines(reporter: ImportReporter, markets: readonly ShelfMarketRead[], events: readonly MarketEvent[] | null | undefined): AmazonLine[] {
  const out: AmazonLine[] = [];
  // A market the page code maps to no store (one a newer answer adds) has no line, rather than a throw.
  for (const market of IMPORT_AMAZON_STORES[reporter] ?? []) {
    const m = markets.find((x) => x.market === market);
    if (!m?.latest || m.lagDays >= SHELF_STALE_DAYS) continue;
    const now = m.change.now;
    // A store read within SHELF_STALE_DAYS has its newest read day inside the window: at least one day, so a mean.
    if (now.k == null || now.days < 1) continue;
    const delta = m.change.why == null ? m.change.delta : null;
    out.push({
      market,
      store: MARKET_LABEL[market] ?? `Amazon ${market}`,
      name: MARKET_NAME[market] ?? market,
      k: now.k,
      floor: (now.bare ?? 0) > 0,
      window: { from: now.from, to: now.to },
      days: now.days,
      delta,
      direction: shelfDirection(delta),
      turnovers: delta != null ? (m.turnovers ?? NO_TURNOVER) : spansTurnover([now], events, market),
    });
  }
  return out;
}

/**
 * The level in its parts, so the view keeps the measure, the window and the
 * days read each on one line: "Amazon Japan, Beauty top 100: ≥12.7 K-brand
 * slots a day", "7-day mean", "9–15 Oct", and "3 of 7 days read" (null when
 * every day was read). The measure is named beside the figure, as the
 * Overview's Top owner cell names its own ("7-day mean"), so this mean is never
 * read as the Overview's latest-day count of the same store.
 */
export function amazonLevelParts(l: AmazonLine): { lead: string; mean: string; when: string; read: string | null } {
  return {
    lead: `${l.store}, Beauty top 100: ${l.floor ? "≥" : ""}${l.k.toFixed(1)} K-brand slots a day`,
    mean: `${SHELF_WINDOW_DAYS}-day mean`,
    when: daySpan(l.window),
    read: l.days < SHELF_WINDOW_DAYS ? `${l.days} of ${SHELF_WINDOW_DAYS} days read` : null,
  };
}

/** "Amazon Germany, Beauty top 100: ≥17.3 K-brand slots a day (7-day mean, 10–16 Oct)" · "… (7-day mean, 9–15 Oct, 3 of 7 days read)" — the change is its own clause (`amazonChange`), toned on the board. */
export function amazonLevel(l: AmazonLine): string {
  const p = amazonLevelParts(l);
  return `${p.lead} (${p.mean}, ${p.when}${p.read ? `, ${p.read}` : ""})`;
}

/** The change clause after the level: the figure ("+2.1", the Overview's form) and its words; null when left out. */
export function amazonChange(l: AmazonLine): { value: string; words: string } | null {
  return l.delta == null ? null : { value: slots(l.delta), words: `vs ${SHELF_LOOKBACK_DAYS} days earlier` };
}

/** The row's one turnover sentence, under its lines: every line shown, the date named once (historyText.turnoverText). */
export function amazonTurnoverSentence(lines: readonly AmazonLine[]): string | null {
  const spans: TurnoverReading[] = lines.map((l) => ({ who: l.name, ...l.turnovers }));
  return turnoverSentence(spans, spans.length, ["the Amazon reading", "the Amazon readings"]);
}
