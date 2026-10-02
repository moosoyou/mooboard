/**
 * The K-beauty board's information architecture — which tabs exist, in what
 * order, which one opens first, and the views inside the Shelf tab.
 *
 * WHY IT IS DECLARED HERE AND NOT IN THE COMPONENT. The board grew one tab per
 * build (Charting SKUs, Rank movement, Shelf history, Exports, Silicon2,
 * Equity index, Universe, Unmapped — eight across a 375px phone), and the
 * reader asked for "only what is derived from the data we have, not
 * uncompleted works". The answer is four tabs, each a different SOURCE of
 * evidence, and a Reference drawer for everything that is lookup rather than
 * reading:
 *
 *  · Overview  — one screen across every source, the default tab.
 *  · Shelf     — every Amazon and distributor-ranking view, as views of ONE
 *                tab, because they read the same thing at different lengths
 *                of time: today's ladder, the move since the prior capture,
 *                the banked window, and a distributor's book (yearly, then
 *                by results deck).
 *  · Exports   — Korea Customs, monthly.
 *  · Companies — the listed names (replaces the Equity index tab).
 *
 * The Universe tab became the Reference drawer (it is a lookup, not a read of
 * the market) and Unmapped became a maintainers' view behind a URL flag: it is
 * the queue the map is curated from — a list of what the map does NOT know —
 * and on a reader's tab bar it looked like a finding.
 *
 * Pinned by lib/kbeauty/__tests__/boardTabs.test.ts.
 */

export type BoardTab = "overview" | "shelf" | "exports" | "companies" | "unmapped";

export interface TabDef {
  id: BoardTab;
  label: string;
  /** Shown only with the maintainers flag (`?maint=1`). */
  maintOnly?: boolean;
}

export const BOARD_TABS: readonly TabDef[] = [
  { id: "overview", label: "Overview" },
  { id: "shelf", label: "Shelf" },
  { id: "exports", label: "Exports" },
  { id: "companies", label: "Companies" },
  // Last, and only for maintainers: curation of the map, not a read of the market.
  { id: "unmapped", label: "Unmapped", maintOnly: true },
];

/** The board opens on the one screen that spans every source. */
export const DEFAULT_TAB: BoardTab = "overview";

/** The tabs a reader sees — the maintainers' tab only behind the flag. */
export function visibleTabs(maint: boolean): TabDef[] {
  return BOARD_TABS.filter((t) => !t.maintOnly || maint);
}

/**
 * The tab actually rendered for a requested one. A maintainers-only tab asked
 * for without the flag (state carried over from a flagged URL, a stale
 * bookmark of the old Unmapped tab) falls back to the default rather than
 * rendering a view the tab bar does not offer.
 */
export function resolveTab(requested: BoardTab, maint: boolean): BoardTab {
  const def = BOARD_TABS.find((t) => t.id === requested);
  if (!def || (def.maintOnly && !maint)) return DEFAULT_TAB;
  return requested;
}

/* ── Shelf views ─────────────────────────────────────────────────────── */

export type ShelfView = "today" | "movement" | "history" | "ranking";

export interface ShelfViewDef {
  id: ShelfView;
  label: string;
  /** What the view is, in the words the old tab used — the switcher's tooltip. */
  title: string;
}

export const SHELF_VIEWS: readonly ShelfViewDef[] = [
  { id: "today", label: "Today", title: "Charting SKUs — the K-beauty listings on the latest captured ladders" },
  { id: "movement", label: "Movement", title: "Rank movement — each listing's move since the prior capture" },
  { id: "history", label: "History", title: "Shelf history — longevity and trend over up to 180 days of banked reads" },
  {
    id: "ranking",
    label: "Distributor ranking",
    title: "Silicon2 brand ranking — brands by their weight in one listed distributor's book, by year to 2025, then by results deck",
  },
];

export const DEFAULT_SHELF_VIEW: ShelfView = "today";

/**
 * The views that read the latest PAIR of captures. The one-line shelf lede
 * describes exactly that pair, so it sits above these two and not above the
 * banked window or the distributor's ranking table, which it does not describe.
 */
export const LATEST_PAIR_VIEWS: ReadonlySet<ShelfView> = new Set<ShelfView>(["today", "movement"]);

/* ── Maintainers flag ────────────────────────────────────────────────── */

/** `/kbeauty?maint=1` shows the Unmapped review queue. Not access control —
 *  anyone can type it; it keeps curation off the reader's tab bar. */
export const MAINT_PARAM = "maint";

/** True only for the exact value "1": `?maint=0` or `?maint=false` must not
 *  switch it on, which a presence test would. */
export function parseMaintFlag(search: string): boolean {
  try {
    return new URLSearchParams(search).get(MAINT_PARAM) === "1";
  } catch {
    return false;
  }
}
