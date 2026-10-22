import { LONG_RUN_FROM } from "./tradeCodes";
import { monthLabel } from "./tradePeriods";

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
 *                the latest read beside its last 30 days of reads (the
 *                track record), the banked window, and a distributor's book
 *                (yearly, then by results deck).
 *  · Exports   — Korea Customs: monthly, and the long run since 2002; and
 *                Korea's share of Japan's, the EU-27's, the US's and
 *                Australia's own imports — three views of one tab.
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

export type ShelfView = "today" | "movement" | "track" | "history" | "ranking";

export interface ShelfViewDef {
  id: ShelfView;
  label: string;
  /** What the view is, in the words the old tab used — the switcher's tooltip. */
  title: string;
}

export const SHELF_VIEWS: readonly ShelfViewDef[] = [
  { id: "today", label: "Today", title: "Today — the K-brand listings on each market's latest read of the Beauty top 100" },
  { id: "movement", label: "Movement", title: "Rank movement — each listing's move since the read before" },
  {
    id: "track",
    label: "Track record",
    title: "Track record — the latest read beside its last 30 days of reads: which listings hold a slot, and which are spikers",
  },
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

/* ── Exports views ───────────────────────────────────────────────────── */

/**
 * The Exports tab reads Korea Customs two ways, and the importers' side once,
 * as views of ONE tab (the Shelf pattern), never as a new tab:
 *
 *  · Monthly — the latest month, quarter and year to date against a year
 *    earlier, by destination and category (Release 1-2);
 *  · the long run — complete calendar years, from LONG_RUN_FROM at the
 *    earliest: World, the categories and the destinations, growth by
 *    five-year period, and home beauty devices. It loads its own data only
 *    when opened, so the Monthly view reads exactly what it read before;
 *  · Korea's share — Korea's share of Japan's, the EU-27's, the US's and
 *    Australia's own HS 3304 imports, from each importer's trade statistics
 *    (lib/kbeauty/importShare.ts), with K-brands' Amazon top-100 slots in
 *    Japan, the EU-27 and the US from the board's own read
 *    (lib/kbeauty/importShelf.ts; Amazon Australia is not read). Its own
 *    request too, made only when it is opened; its address is still
 *    /kbeauty/exports/import-share.
 *
 * THE LONG RUN'S LABEL NAMES ONLY A YEAR THE BANK HOLDS. It is "Since {year}"
 * from the first complete year the bank holds (tradeLongRun.longRunFirstYear,
 * or the record line's small read before the long run is opened —
 * useTradeHistory.useLongRunFirstYear) — "Since 2017" on a bank from Sep 2016,
 * "Since 2002" once the history is loaded — and "Long run", with no year,
 * only while neither has been read. Never the declared LONG_RUN_FROM: a label
 * must not claim a span the bank does not hold.
 */
export type ExportsView = "monthly" | "history" | "import-share";

export interface ExportsViewDef {
  id: ExportsView;
  label: string;
  /** The grain and the span — the switcher's tooltip. */
  title: string;
}

/** The views, the long run labelled by `firstYear` — the payload's first complete year, or null before it is read. */
export function exportsViews(firstYear: number | null): readonly ExportsViewDef[] {
  const what = "World, the categories and the destinations, growth by five-year period, and home beauty devices";
  return [
    {
      id: "monthly",
      label: "Monthly",
      title: "Month by month over the last ten years: the latest month, quarter and year to date against a year earlier, by destination and category",
    },
    firstYear == null
      ? { id: "history", label: "Long run", title: `Complete calendar years, from ${monthLabel(LONG_RUN_FROM)} at the earliest: ${what}` }
      : { id: "history", label: `Since ${firstYear}`, title: `Complete calendar years from ${firstYear}: ${what}` },
    {
      id: "import-share",
      // A curly apostrophe, as the view's own heading prints it; the tooltip below is plain text.
      label: "Korea’s share",
      title:
        "Korea's share of Japan's, the EU-27's, the US's and Australia's own make-up and skin-care imports (HS 3304): the latest 12 months and each calendar year, from each importer's trade statistics; and K-brands' Amazon top-100 slots in Japan, the EU-27 and the US, from the board's own read",
    },
  ];
}

/** The views before the long run's payload is read: no year claimed. */
export const EXPORTS_VIEWS: readonly ExportsViewDef[] = exportsViews(null);

export const DEFAULT_EXPORTS_VIEW: ExportsView = "monthly";

/* ── Companies views ─────────────────────────────────────────────────── */

/**
 * The Companies tab reads the listed names two ways, as views of ONE tab (the
 * Shelf pattern), never as a new tab:
 *
 *  · Latest period — all 14 names, the latest disclosed period against the
 *    same months a year earlier (Release 1);
 *  · 10-year view — four names, quarter by quarter, every disclosed revenue
 *    line against Korea Customs exports to the regions it maps to, with each
 *    declared break withheld (Release 3). One company per address.
 *
 * "10-year view" names the span of the filings (2014–2026); the export
 * comparison itself starts where the customs bank allows, and the card says
 * "since 4Q17", never "10 years".
 */
export type CompaniesView = "latest" | "history";

export interface CompaniesViewDef {
  id: CompaniesView;
  label: string;
  title: string;
}

export const COMPANIES_VIEWS: readonly CompaniesViewDef[] = [
  { id: "latest", label: "Latest period", title: "All 14 names: the latest disclosed period against the same months a year earlier, and each share price against its own index" },
  {
    id: "history",
    label: "10-year view",
    title: "Amorepacific, LG H&H, Cosmax and Kolmar Korea: each disclosed revenue line quarter by quarter against Korea Customs exports to its regions, a quarter a declared break touches left as a gap",
  },
];

export const DEFAULT_COMPANIES_VIEW: CompaniesView = "latest";

/**
 * The four companies with a 10-year view, in declared order — the most
 * direct export links first, never sorted — with their address words. Kept here
 * (client-light) rather than imported from the fold, whose module pulls the
 * Companies records into a bundle; a test keeps it equal to
 * companyHistoryFold.HISTORY_COMPANIES and to the declared records.
 */
export const HISTORY_COMPANIES = [
  { id: "amorepacific", label: "Amorepacific" },
  { id: "lg-hnh", label: "LG H&H" },
  { id: "cosmax", label: "Cosmax" },
  { id: "kolmar-korea", label: "Kolmar Korea" },
] as const;

export type HistoryCompanyId = (typeof HISTORY_COMPANIES)[number]["id"];

/** /kbeauty/companies/history opens the first card in the declared order. */
export const DEFAULT_HISTORY_COMPANY: HistoryCompanyId = "amorepacific";

export function isHistoryCompany(id: string | null | undefined): id is HistoryCompanyId {
  return HISTORY_COMPANIES.some((c) => c.id === id);
}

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

/** The strip's fades, in px: at its start once scrolled, and at its end while more tabs lie past it. */
export const NAV_FADE = { left: 20, right: 28 } as const;

/**
 * The tab strip's scroll cue (KBeautyBoard): an end with more tabs past it
 * fades out over a tab's first letters — at 390px "Companies" sat clipped to
 * "COMP" beside the Reference button with nothing to say there was more.
 * None when every tab fits.
 */
export function navFade(edges: { left: boolean; right: boolean }): { maskImage: string; WebkitMaskImage: string } | undefined {
  if (!edges.left && !edges.right) return undefined;
  const g = `linear-gradient(to right, ${edges.left ? `transparent 0, #000 ${NAV_FADE.left}px` : "#000 0"}, ${edges.right ? `#000 calc(100% - ${NAV_FADE.right}px), transparent 100%` : "#000 100%"})`;
  return { maskImage: g, WebkitMaskImage: g };
}

/**
 * How far to scroll the strip (px, + to the right) so the active tab sits
 * clear of both fades, not under one — at 320px the active "Exports" was
 * scrolled just into the strip and its last letters faded, while the next
 * tab showed nothing. The browser clamps the scroll at either end, where that
 * end does not fade. `strip` and `tab` are their client rects.
 */
export function navScrollBy(strip: { left: number; right: number }, tab: { left: number; right: number }): number {
  if (tab.left < strip.left + NAV_FADE.left) return tab.left - (strip.left + NAV_FADE.left);
  if (tab.right > strip.right - NAV_FADE.right) return tab.right - (strip.right - NAV_FADE.right);
  return 0;
}
