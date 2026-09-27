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

export interface ShelfNode {
  /** Stable key stored in kb_slot.node / kb_run.node. */
  key: string;
  label: string;
  /** marketplace → path under /gp/bestsellers/ on that site. */
  paths: Record<string, string>;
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
  },
];

export function nodeByKey(key: string): ShelfNode | undefined {
  return NODES.find((n) => n.key === key);
}

/** The declared date `marketplace` joined `nodeKey`, if it joined late. */
export function collectedSince(nodeKey: string, marketplace: string): string | undefined {
  return nodeByKey(nodeKey)?.since?.[marketplace];
}
