import type { MarketCalendar } from "./history";

/**
 * Which browse nodes the History view offers — thin ladders are held back
 * until they have enough banked days to say anything.
 *
 * WHY. The Japan makeup ladder had two banked days on 2026-09-27 (Amazon
 * Japan mostly answers the collector with its automated-access check). Offered
 * beside a ladder with two months behind it, it rendered the same scorecard,
 * the same ribbons and the same "present 2 of 2 days" — numbers that look like
 * findings and are only a start. The reader asked for "only what is derived
 * from the data we have"; a two-day ledger is not yet that.
 *
 * THE MINIMUM, AND WHY IT IS 14. Every trend the History view prints — the
 * backdrop strip's last-7-vs-prior-7, the scorecard's "did it move", the
 * tenure card's "best rank, 7 vs 7" — is `compareWindows` in history.ts, and
 * it returns nothing under fourteen observed days on a market (two seven-day
 * windows). Below that the view can draw presence and nothing comparative, so
 * fourteen is the first day the view is the view. The test pins this constant
 * to `compareWindows`' own threshold, so the two cannot drift apart.
 *
 * WHAT IS COUNTED. Observed days — ladders that passed validation — on the
 * node's best-read market, because a comparison is made per market: one market
 * with fourteen readable days is enough for that market's comparisons to
 * print, whatever its neighbours have. Failed and unread days do not count.
 *
 * WHAT IS NOT HIDDEN. A node whose read FAILED stays offered: a failure is not
 * thin data, and the panel names the failure rather than letting the node
 * vanish. A market inside an offered node is never hidden either — Japan on
 * the Beauty ladder keeps its strip and its amber "N of M days read" flag:
 * data-quality flags stay wherever data is shown. And a hidden node is named
 * in a line under the selector with its day count, so holding it back is
 * never silent.
 */
export const MIN_HISTORY_DAYS = 14;

/** Observed (validated) days on the node's best-read market. */
export function bankedDays(calendar: Record<string, MarketCalendar> | undefined): number {
  let best = 0;
  for (const c of Object.values(calendar ?? {})) best = Math.max(best, c.observed.length);
  return best;
}

/** What the panel knows about one node's read. */
export type NodeRead = { state: "pending" } | { state: "error" } | { state: "ok"; days: number };

export type OfferStatus = "shown" | "thin" | "pending";

export interface NodeOffer {
  key: string;
  label: string;
  /** Banked days, when the read succeeded. */
  days: number | null;
  status: OfferStatus;
}

export interface HistoryNodeOffers {
  /** Every node, in declared order. */
  all: NodeOffer[];
  /** In the selector. */
  shown: NodeOffer[];
  /** Held back: read, and under the minimum. Named under the selector. */
  thin: NodeOffer[];
  /** Not read yet — neither offered nor called thin until it is. */
  pending: NodeOffer[];
}

/** Sort each node by what its read says, keeping the declared node order. */
export function historyNodeOffers(
  nodes: readonly { key: string; label: string }[],
  reads: Record<string, NodeRead | undefined>,
  min: number = MIN_HISTORY_DAYS,
): HistoryNodeOffers {
  const all: NodeOffer[] = nodes.map((n) => {
    const r = reads[n.key];
    if (!r || r.state === "pending") return { key: n.key, label: n.label, days: null, status: "pending" };
    // A failed read is offered: the panel names the failure.
    if (r.state === "error") return { key: n.key, label: n.label, days: null, status: "shown" };
    return { key: n.key, label: n.label, days: r.days, status: r.days >= min ? "shown" : "thin" };
  });
  return {
    all,
    shown: all.filter((n) => n.status === "shown"),
    thin: all.filter((n) => n.status === "thin"),
    pending: all.filter((n) => n.status === "pending"),
  };
}

/**
 * The node to render: the reader's pick while it is still offered, otherwise
 * the first offered node in declared order (the Beauty ladder). Null while an
 * EARLIER node is still being read — otherwise a later node that happened to
 * answer first would open, and the view would jump to the first node the
 * moment it arrived. Null too when nothing is offered at all.
 */
export function pickNode(selected: string | null, offers: HistoryNodeOffers): string | null {
  if (selected && offers.shown.some((n) => n.key === selected)) return selected;
  for (const n of offers.all) {
    if (n.status === "pending") return null;
    if (n.status === "shown") return n.key;
  }
  return null;
}

/** The line under the selector naming what is held back, or null. */
export function thinNodesNote(thin: NodeOffer[], min: number = MIN_HISTORY_DAYS): string | null {
  if (!thin.length) return null;
  const parts = thin.map((n) => `${n.label.split("·")[0].trim()} (${n.days} banked day${n.days === 1 ? "" : "s"})`);
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
  return `Not offered yet: ${list}. A ladder joins this view once one of its markets has ${min} banked days — the fewest its 7-vs-7 comparisons need.`;
}
