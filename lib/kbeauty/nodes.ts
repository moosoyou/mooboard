/**
 * The Amazon browse nodes the shelf is read from — client-safe, like
 * `marketplaces.ts`, so the UI can name a node without importing the collector.
 *
 * WHY MORE THAN ONE NODE. The all-of-Beauty Top-100 is a threshold most
 * K-beauty skincare lines never clear: over the first 55 banked days only 3 of
 * the 20 listed companies in the universe map charted there at all, and
 * Amorepacific's entire brand set summed to two COSRX listings in Germany. That
 * is node depth, not demand. Facial skin care is where the category actually
 * competes — a one-day probe with this same parser read 32% K-brand titles on
 * the US face node and 48% on the Spanish one, against ~15% on the root.
 *
 * Node ids are marketplace-specific (Amazon's browse tree is per site), so each
 * node carries a path per marketplace. A marketplace missing from `paths` is
 * simply not collected for that node, and the board says so — a node may
 * deliberately cover only some markets where the others hold nothing worth
 * reading, as the makeup ladder does.
 *
 * Both nodes are banked side by side; the root ladder keeps every existing
 * history and view unchanged.
 */

/**
 * Which daily run reads a node. Two runs, twenty minutes apart, each its own
 * function invocation with its own run budget:
 *
 *   a — 07:00 KST, the ladders every existing view reads (Beauty and Facial
 *       skin care, all six marketplaces). This series is the one to protect.
 *   b — 07:20 KST, everything else: Japan's Makeup ladder, moved here so the
 *       07:00 run's admission gate can never be the thing that skips it now
 *       that a lane's two pages are read one after the other.
 *
 * A list the 07:20 run ADDS to the day is not asked in a marketplace Amazon
 * refused at 07:00 that day — its bot check, or an HTTP 403, 429 or 503
 * (`crossBatchSkip`, shelfBatch.ts).
 * A board ladder never is: Japan's Makeup ladder is read at 07:20 whatever the
 * 07:00 run met, exactly as it was read inside that run, right after the same
 * Japanese lanes, before it moved. Nor does the rule apply inside the 07:00
 * run: of the 22 lanes read later the same morning in a market that had just
 * served a bot check (2026-09-20 to 10-06; Japan, Germany, France), 8 banked
 * fine, so one blocked lane is not proof the next one will be.
 */
export type CollectionBatch = "a" | "b";

/** When each batch's cron fires. Pinned to vercel.json by the tests:
 *  22:00 and 22:20 UTC are 07:00 and 07:20 in Seoul (no daylight saving). */
export const BATCH_SCHEDULE: Record<CollectionBatch, { path: string; cron: string; kst: string }> = {
  a: { path: "/api/cron/kbeauty-shelf", cron: "0 22 * * *", kst: "07:00 KST" },
  b: { path: "/api/cron/kbeauty-shelf?batch=b", cron: "20 22 * * *", kst: "07:20 KST" },
};

export interface ShelfNode {
  /** Stable key stored in kb_slot.node / kb_run.node. */
  key: string;
  label: string;
  /** marketplace → path under /gp/bestsellers/ on that site. */
  paths: Record<string, string>;
  /** The daily run that reads this node — see CollectionBatch. */
  batch: CollectionBatch;
  /**
   * marketplace → the date it began being collected on THIS node, for a market
   * that joined after the node itself began. Omitted = collected from the
   * node's first banked day.
   *
   * DECLARED, NOT INFERRED. The history panel draws days before this date as
   * "not yet collected" rather than "not read", and leaves them out of the
   * market's coverage. That was first inferred from the first observed-or-failed
   * day in the calendar, and review showed why that is the wrong direction to
   * err in: a genuinely FAILED early day whose run row is missing (truncated
   * reads, a store error, the pre-migration schema) is indistinguishable from
   * a day nobody collected, so inference hid real failures and flattered the
   * market's coverage. A declared date can only err the other way — forget to
   * add one and the early days show as unread, which over-warns.
   */
  since?: Record<string, string>;
}

export const ROOT_NODE_KEY = "beauty";

export const NODES: ShelfNode[] = [
  {
    key: ROOT_NODE_KEY,
    label: "Beauty · Top 100",
    paths: { US: "beauty", UK: "beauty", DE: "beauty", FR: "beauty", ES: "beauty", JP: "beauty" },
    batch: "a",
    // The other five go back to 2026-07-26; Japan was added on 2026-09-20.
    since: { JP: "2026-09-20" },
  },
  {
    key: "beauty/face",
    label: "Facial skin care · Top 100",
    // Discovered from each site's own best-seller navigation on 2026-09-19:
    // Skin Care → Face / Gesicht / Visage / Cara. Japan added 2026-09-20: its
    // tree is ビューティー → スキンケア・ボディケア → スキンケア・基礎化粧品,
    // the nearest equivalent of "facial skin care" and the densest Korean
    // ladder measured on that site.
    paths: {
      US: "beauty/11060711",
      UK: "beauty/118466031",
      DE: "beauty/161310031",
      FR: "beauty/2953181031",
      ES: "beauty/6397954031",
      JP: "beauty/170040011",
    },
    batch: "a",
  },
  {
    key: "beauty/makeup",
    label: "Makeup · Top 100",
    // JAPAN ONLY, and that is the finding rather than an omission. A one-day
    // probe of the makeup ladder read 0% Korean titles in the US and 0% in
    // Spain, against 13% in Japan — where it surfaced rom&nd (iFamily SC
    // 114840.KQ) and TIRTIR, neither of which had ever charted anywhere on this
    // board. Colour cosmetics is a market where Korean brands win in Asia and
    // not in the West, so a Western makeup lane would spend a hundred requests
    // a day to bank nothing. Adding the other marketplaces is a decision to
    // revisit with evidence, not an oversight.
    paths: { JP: "beauty/170191011" },
    // Read at 07:20, first in that run. It used to be the LAST lane of the
    // 07:00 run — the one an admission gate starves first — and reading a
    // lane's pages one after the other lengthens that run. The move is for
    // timing alone: it is still read on a morning Japan's 07:00 lanes were
    // bot-checked, as it always was (see `crossBatchSkip`).
    batch: "b",
  },
];

export function nodeByKey(key: string): ShelfNode | undefined {
  return NODES.find((n) => n.key === key);
}

/** True for a ladder the board reads — one of NODES. The 07:20 run's
 *  refusal rule never skips one (see `crossBatchSkip`). */
export function isBoardLadder(key: string): boolean {
  return NODES.some((n) => n.key === key);
}

/** The nodes one daily run reads, in declared order. */
export function nodesInBatch(batch: CollectionBatch): ShelfNode[] {
  return NODES.filter((n) => n.batch === batch);
}

/** "07:00 KST" — when the node's ladder is read each day. */
export function readTimeOf(nodeKey: string): string {
  return BATCH_SCHEDULE[nodeByKey(nodeKey)?.batch ?? "a"].kst;
}

/** The declared date `marketplace` joined `nodeKey`, if it joined late. */
export function collectedSince(nodeKey: string, marketplace: string): string | undefined {
  return nodeByKey(nodeKey)?.since?.[marketplace];
}
