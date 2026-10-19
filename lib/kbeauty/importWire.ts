import { IMPORT_MARKETS, type ImportMarketView, type ImportPayload } from "./importShare";
import type { ImportReporter } from "./importSource";

/**
 * Korea's share · the answer as /api/kbeauty/imports serves it, and as the
 * page reads it back — one step apart from `ImportPayload`, the fold's own
 * shape, so that page code of any release since Korea's share first shipped
 * can read the answer of any other.
 *
 * WHY. The page maps every block in `markets` through its OWN list of markets
 * (importShare.IMPORT_MARKETS). Main's code since step 1 (bf92c37) reads that
 * list's entry unguarded — importChart.chartLabel takes
 * `marketDecl(reporter).figureOf` — so a block for a market its list does not
 * hold throws while the chart draws, and with no error boundary the whole page
 * fails. That code meets a newer answer whenever a tab opened before a release
 * opens the view after it (the dashboard switches views without a reload,
 * and the request is made only when the view opens), and after a rollback for
 * as long as the edge holds the newer answer (IMPORTS_CACHE_CONTROL: six hours,
 * and a day more while it revalidates).
 *
 * SO: `markets` carries only the markets every page since step 1 declares
 * (`WIRE_FIRST_MARKETS`: Japan, the EU-27, the US), and any market added since
 * (Australia) travels in `addedMarkets`, a field older code never reads — it
 * simply shows the three blocks it knows. This code joins them back
 * (`fromWire`), in the declared order, and keeps only the markets it declares
 * itself, so a block a still newer answer adds is left out here too, never
 * thrown on. An answer cached before this release has no `addedMarkets` and
 * reads as its three blocks (no Australian block until the edge refreshes).
 */

/** The markets main's page code has declared since Korea's share first shipped (bf92c37) — the only ones `markets` may carry. */
export const WIRE_FIRST_MARKETS: readonly ImportReporter[] = ["JP", "EU27", "US"];

/** The answer on the wire: the fold's payload with its markets in two fields. */
export interface ImportWire extends Omit<ImportPayload, "markets"> {
  /** Blocks for `WIRE_FIRST_MARKETS` only, in the declared order: what every page since step 1 maps. */
  markets: ImportMarketView[];
  /** Blocks for markets added since (Australia), in the declared order; absent when there is none — and on any answer cached before it. */
  addedMarkets?: ImportMarketView[];
}

/** The payload as the route serves it: the first markets in `markets`, the rest in `addedMarkets`. */
export function toWire(p: ImportPayload): ImportWire {
  const first = p.markets.filter((m) => WIRE_FIRST_MARKETS.includes(m.reporter));
  const added = p.markets.filter((m) => !WIRE_FIRST_MARKETS.includes(m.reporter));
  return { ...p, markets: first, ...(added.length ? { addedMarkets: added } : {}) };
}

/**
 * The answer as the page reads it, from this release's answer or any older
 * one: both fields joined, each market once, in the declared order, and only
 * the markets this code declares (IMPORT_MARKETS) — a block it cannot describe
 * is left out, never drawn half-known.
 */
export function fromWire(w: ImportWire | ImportPayload): ImportPayload {
  const { addedMarkets, ...rest } = w as ImportWire;
  const all = [...(rest.markets ?? []), ...(addedMarkets ?? [])];
  const markets = IMPORT_MARKETS.flatMap((d) => {
    const m = all.find((v) => v?.reporter === d.reporter);
    return m ? [m] : [];
  });
  return { ...rest, markets };
}
