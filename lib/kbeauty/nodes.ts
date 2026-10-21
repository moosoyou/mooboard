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
 *
 * TWO KINDS OF LIST. `NODES` are the BROAD lists (Beauty, Facial skin care,
 * Makeup): top 100, two pages, and the only lists any view on the board reads.
 * `CATEGORY_LISTS` are Amazon's category best-seller lists under Facial skin
 * care (face sun care, serums, treatments & masks, moisturisers): top 50, page
 * 1 only, read at 07:20, banked from their own first day — and kept OFF the
 * board (`reviewed: false`) until the Categories view is built on their real
 * data and their first week of brand matches has been reviewed. The collector
 * reads `COLLECTED_NODES`, both kinds; nothing else should.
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

/** Ranks one best-seller page carries — the unit `expectedSlots` counts in. */
export const RANKS_PER_PAGE = 50;

export interface ShelfNode {
  /** Stable key stored in kb_slot.node / kb_run.node. */
  key: string;
  label: string;
  /** marketplace → path under /gp/bestsellers/ on that site. */
  paths: Record<string, string>;
  /** The daily run that reads this node — see CollectionBatch. */
  batch: CollectionBatch;
  /** "broad": a list the board reads (top 100). "category": one of Amazon's
   *  category lists under Facial skin care, collected but not yet shown. */
  kind: "broad" | "category";
  /** Ranks a read of this node must carry to be banked — 100 (two pages) for
   *  a broad list, 50 (page 1 only) for a category list. `validateCapture`
   *  measures a read against it, at collection and again at read time. */
  expectedSlots: number;
  /** Category lists: the scope shown to users ("Face sun care"). One scope
   *  can sit under different names on different sites — see `siteLabel`. */
  category?: string;
  /** Category lists: marketplace → Amazon's own name for the list there, as
   *  its best-seller sidebar (or, where the sidebar is ambiguous, its page
   *  address) gives it. */
  siteLabel?: Record<string, string>;
  /** Category lists: false keeps the list off every view until its first
   *  week of brand matches has been reviewed. Broad lists are always shown. */
  reviewed?: boolean;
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
    label: "Beauty · top 100",
    paths: { US: "beauty", UK: "beauty", DE: "beauty", FR: "beauty", ES: "beauty", JP: "beauty" },
    batch: "a",
    kind: "broad",
    expectedSlots: 100,
    // The other five go back to 2026-07-26; Japan was added on 2026-09-20.
    since: { JP: "2026-09-20" },
  },
  {
    key: "beauty/face",
    label: "Facial skin care · top 100",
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
    kind: "broad",
    expectedSlots: 100,
  },
  {
    key: "beauty/makeup",
    label: "Makeup · top 100",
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
    kind: "broad",
    expectedSlots: 100,
  },
];

/**
 * The first day the category lists are collected: the first 07:20 KST run
 * after they ship (2026-10-10: shipped 9 October, after clean 07:00 runs on 8
 * and 9 October). Declared, like every `since`: the collector does not read a list
 * on a day before its `since`, so the date is also the start of its 14-day
 * clock. A list added later gets its own date.
 *
 * SET IT IN THE MERGE COMMIT. If the ship slips past this day, move it to the
 * first 07:20 run after the merge, in the merge commit itself. Otherwise the
 * days between have no run row and count as unread, and that is not only
 * untrue: the Categories view leaves out a row under 80% coverage, so a ship
 * on 14 October would put every list at 11 of 14 days read (79%) and hold all
 * of them out of the first view, for no reason in the data.
 */
export const CATEGORY_LISTS_FROM = "2026-10-10";

const sinceFor = (markets: string[]) => Object.fromEntries(markets.map((m) => [m, CATEGORY_LISTS_FROM]));

/**
 * Amazon's category best-seller lists, page 1 only (top 50; the top 30 carry
 * titles).
 *
 * EVERY ID IS CONFIRMED FROM BANKED PAGES, never from a live request. Each is a
 * child link in the best-seller sidebar of the Facial skin care page the
 * collector already reads in that market (the link's ref names that node as
 * its parent: zg_bs_nav_beauty_3_<face node>), with the same name on the pages
 * banked on 2026-09-20, the last days of September and 2026-10-06 (see
 * `__tests__/categoryLists.test.ts`, which re-reads the banked sidebars).
 *
 * Left out on purpose: France's two children both named "Visage" (2953226031,
 * 2953229031 — the sidebar cannot say which is sun care), and every list whose
 * ID no banked page shows (US sunscreens, lip care, skin-care devices, the US
 * and UK serum lists): each joins with its own `since` once its ID is
 * confirmed. Amazon has no derma list; derma lines are wherever Amazon files
 * them.
 */
export const CATEGORY_LISTS: ShelfNode[] = [
  {
    key: "beauty/face-sun",
    label: "Face sun care · top 50",
    category: "Face sun care",
    paths: { UK: "beauty/2805370031", DE: "beauty/591316031", ES: "beauty/6398007031" },
    // The UK sidebar names this link "Face" (as it does the face self-tanner
    // list beside it); its address, /Best-Sellers-Beauty-Face-Sunscreens/, is
    // what tells the two apart.
    siteLabel: { UK: "Face Sunscreens", DE: "Gesichtssonnenschutz", ES: "Filtros solares faciales" },
    since: sinceFor(["UK", "DE", "ES"]),
    batch: "b", kind: "category", expectedSlots: 50, reviewed: false,
  },
  {
    key: "beauty/face-serums",
    label: "Serums · top 50",
    category: "Serums",
    paths: { DE: "beauty/2987387031", ES: "beauty/20623706031" },
    siteLabel: { DE: "Seren", ES: "Sérums" },
    since: sinceFor(["DE", "ES"]),
    batch: "b", kind: "category", expectedSlots: 50, reviewed: false,
  },
  {
    key: "beauty/face-treatments",
    label: "Treatments & masks · top 50",
    // Not the same scope as Serums: these lists hold serums AND masks.
    category: "Treatments & masks (serums + masks)",
    paths: { US: "beauty/11062031", UK: "beauty/18918424031" },
    siteLabel: { US: "Treatments & Masks", UK: "Treatments" },
    since: sinceFor(["US", "UK"]),
    batch: "b", kind: "category", expectedSlots: 50, reviewed: false,
  },
  {
    key: "beauty/face-moisturisers",
    label: "Moisturisers · top 50",
    category: "Moisturisers",
    paths: {
      US: "beauty/11061301",
      UK: "beauty/2805291031",
      DE: "beauty/2987384031",
      FR: "beauty/2953196031",
      ES: "beauty/6397971031",
    },
    siteLabel: { US: "Creams & Moisturizers", UK: "Moisturisers", DE: "Feuchtigkeitspflege", FR: "Hydratants", ES: "Hidratantes" },
    since: sinceFor(["US", "UK", "DE", "FR", "ES"]),
    batch: "b", kind: "category", expectedSlots: 50, reviewed: false,
  },
];

/** Every node the collector reads, broad lists first. The board reads NODES. */
export const COLLECTED_NODES: ShelfNode[] = [...NODES, ...CATEGORY_LISTS];

/** Any collected node, broad or category. A board view should check
 *  `kind`/`reviewed` (or read NODES) before showing what it finds. */
export function nodeByKey(key: string): ShelfNode | undefined {
  return COLLECTED_NODES.find((n) => n.key === key);
}

/** True for a ladder the board reads — one of NODES, a broad list. The 07:20
 *  run's refusal rule never skips one (see `crossBatchSkip`). */
export function isBoardLadder(key: string): boolean {
  return NODES.some((n) => n.key === key);
}

/** The nodes one daily run reads, in declared order: in the 07:20 run, Japan's
 *  Makeup ladder first, then the category lists. */
export function nodesInBatch(batch: CollectionBatch): ShelfNode[] {
  return COLLECTED_NODES.filter((n) => n.batch === batch);
}

/** The pages a read of `node` asks for: 1 and 2 for a broad list, 1 alone for
 *  a category list. */
export function pagesOf(node: ShelfNode): number[] {
  return Array.from({ length: Math.ceil(node.expectedSlots / RANKS_PER_PAGE) }, (_, i) => i + 1);
}

/** "07:00 KST" — when the node's ladder is read each day. */
export function readTimeOf(nodeKey: string): string {
  return BATCH_SCHEDULE[nodeByKey(nodeKey)?.batch ?? "a"].kst;
}

/** The declared date `marketplace` joined `nodeKey`, if it joined late. */
export function collectedSince(nodeKey: string, marketplace: string): string | undefined {
  return nodeByKey(nodeKey)?.since?.[marketplace];
}
