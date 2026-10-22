/**
 * URL ↔ state for the K-beauty board, so each tab and each Shelf view is a
 * real address: Back and Forward step between them, a deep link opens the
 * exact view, and a refresh keeps it.
 *
 *   /kbeauty                      Overview
 *   /kbeauty/shelf                Shelf · Today (also /kbeauty/shelf/today)
 *   /kbeauty/shelf/movement       Shelf · Movement
 *   /kbeauty/shelf/track-record   Shelf · Track record
 *   /kbeauty/shelf/history        Shelf · History
 *   /kbeauty/shelf/distributor    Shelf · Distributor ranking
 *   /kbeauty/exports              Exports · Monthly
 *   /kbeauty/exports/history      Exports · the long run ("Since {year}")
 *   /kbeauty/exports/import-share Exports · Korea's share
 *   /kbeauty/companies            Companies · Latest period
 *   /kbeauty/companies/history    Companies · 10-year view, Amorepacific (also …/history/amorepacific)
 *   /kbeauty/companies/history/lg-hnh | cosmax | kolmar-korea
 *                                 Companies · 10-year view, that company
 *   /kbeauty/unmapped             Unmapped — with ?maint=1 only; the Overview without it
 *
 * These are the only addresses: each is prerendered, and any other path under
 * /kbeauty is a 404 (dynamicParams = false in app/kbeauty/[...slug]/page.tsx).
 *
 * Path-first, like the rest of the dashboard (lib/biopharma/routeState.ts,
 * lib/heatmapRoute.ts): the board derives the tab and view from
 * usePathname() and moves with router.push(href, { scroll: false }), as the
 * Biopharma board does — not raw history.pushState, whose entries carry the
 * current page's router tree and, after a refresh, froze the board when Back
 * restored them. A tab change does not remount the board, which
 * app/kbeauty/layout.tsx renders (the pages under it render nothing). The one
 * query parameter is the maintainers' flag (boardTabs.ts), which is carried
 * across every move so a maintainer does not lose the Unmapped tab by
 * clicking another one; the board reads it with useSearchParams in a reader
 * of its own under Suspense (components/kbeauty/MaintFlag.tsx), so it follows
 * every navigation while a reader's HTML never carries the flag's tab.
 *
 * Parsing never throws: an unknown tab falls back to the Overview, an
 * unknown Shelf view to Today, an unknown Exports view to Monthly, an
 * unknown Companies view to Latest period,
 * an unknown 10-year company to the first in the declared order, and
 * anything after the last segment the board defines is ignored. The server never serves such a path (it is a
 * 404), so these only guard the client against a path it did not build.
 *
 * Pinned by lib/kbeauty/__tests__/routeState.test.ts.
 */
import {
  BOARD_TABS,
  DEFAULT_COMPANIES_VIEW,
  DEFAULT_EXPORTS_VIEW,
  DEFAULT_HISTORY_COMPANY,
  DEFAULT_SHELF_VIEW,
  DEFAULT_TAB,
  EXPORTS_VIEWS,
  HISTORY_COMPANIES,
  isHistoryCompany,
  MAINT_PARAM,
  parseMaintFlag,
  resolveTab,
  SHELF_VIEWS,
  type BoardTab,
  type CompaniesView,
  type ExportsView,
  type HistoryCompanyId,
  type ShelfView,
} from "./boardTabs";

export const KBEAUTY_BASE = "/kbeauty";

export interface KBeautyRoute {
  tab: BoardTab;
  /** The Shelf view. Set only when `tab` is "shelf" (a parsed route always sets it there). */
  view?: ShelfView;
  /** The Exports view. Set only when `tab` is "exports" (a parsed route always sets it there). */
  exports?: ExportsView;
  /** The Companies view. Set only when `tab` is "companies" (a parsed route always sets it there). */
  companies?: CompaniesView;
  /** The 10-year card. Set only on the Companies 10-year view (a parsed route always sets it there). */
  company?: HistoryCompanyId;
}

/** The address word of the Companies 10-year view, and of the Exports long run. */
const HISTORY_SEGMENT = "history";

/** The address word for each Exports view; Monthly, the default, has none. */
const EXPORTS_SEGMENT: Record<Exclude<ExportsView, "monthly">, string> = {
  history: HISTORY_SEGMENT,
  "import-share": "import-share",
};
const EXPORTS_BY_SEGMENT = new Map<string, ExportsView>(
  (Object.entries(EXPORTS_SEGMENT) as [Exclude<ExportsView, "monthly">, string][]).map(([v, seg]) => [seg, v]),
);

/**
 * The address word for each Shelf view. "Distributor" rather than the
 * internal id "ranking": the view is the distributor's brand ranking, and
 * the word in the URL should say whose ranking it is.
 */
const SHELF_SEGMENT: Record<ShelfView, string> = {
  today: "today",
  movement: "movement",
  track: "track-record",
  history: "history",
  ranking: "distributor",
};
const VIEW_BY_SEGMENT = new Map<string, ShelfView>(SHELF_VIEWS.map((v) => [SHELF_SEGMENT[v.id], v.id]));
const TAB_IDS = new Set<string>(BOARD_TABS.map((t) => t.id));

/** Parse a pathname into the route it names (never throws; see the file comment). */
export function parseKBeautyRoute(pathname: string): KBeautyRoute {
  const seg = pathname
    .split(/[?#]/)[0]
    .split("/")
    .filter(Boolean)
    .map((s) => s.toLowerCase());
  if (seg[0] !== KBEAUTY_BASE.slice(1)) return { tab: DEFAULT_TAB };
  const a = seg[1];
  if (!a || !TAB_IDS.has(a)) return { tab: DEFAULT_TAB };
  const tab = a as BoardTab;
  if (tab === "companies") {
    if (seg[2] !== HISTORY_SEGMENT) return { tab, companies: DEFAULT_COMPANIES_VIEW };
    return { tab, companies: "history", company: isHistoryCompany(seg[3]) ? seg[3] : DEFAULT_HISTORY_COMPANY };
  }
  if (tab === "exports") return { tab, exports: (seg[2] && EXPORTS_BY_SEGMENT.get(seg[2])) || DEFAULT_EXPORTS_VIEW };
  if (tab !== "shelf") return { tab };
  return { tab, view: (seg[2] && VIEW_BY_SEGMENT.get(seg[2])) || DEFAULT_SHELF_VIEW };
}

/** The canonical path for a route. Defaults are left out: the Overview is
 *  /kbeauty, Shelf · Today is /kbeauty/shelf, Exports · Monthly is
 *  /kbeauty/exports, Companies · Latest period is /kbeauty/companies and the
 *  first 10-year card is /kbeauty/companies/history. */
export function pathForKBeauty(route: KBeautyRoute): string {
  if (route.tab === DEFAULT_TAB) return KBEAUTY_BASE;
  if (route.tab === "shelf") {
    const view = route.view ?? DEFAULT_SHELF_VIEW;
    return view === DEFAULT_SHELF_VIEW ? `${KBEAUTY_BASE}/shelf` : `${KBEAUTY_BASE}/shelf/${SHELF_SEGMENT[view]}`;
  }
  if (route.tab === "exports") {
    const view = route.exports ?? DEFAULT_EXPORTS_VIEW;
    return view === "monthly" ? `${KBEAUTY_BASE}/exports` : `${KBEAUTY_BASE}/exports/${EXPORTS_SEGMENT[view]}`;
  }
  if (route.tab === "companies" && (route.companies ?? DEFAULT_COMPANIES_VIEW) === "history") {
    const company = route.company ?? DEFAULT_HISTORY_COMPANY;
    const base = `${KBEAUTY_BASE}/companies/${HISTORY_SEGMENT}`;
    return company === DEFAULT_HISTORY_COMPANY ? base : `${base}/${company}`;
  }
  return `${KBEAUTY_BASE}/${route.tab}`;
}

/** The address to move to: the canonical path, plus the maintainers' flag
 *  when it is on, so it survives every tab and view change. */
export function hrefForKBeauty(route: KBeautyRoute, maint: boolean): string {
  return maint ? `${pathForKBeauty(route)}?${MAINT_PARAM}=1` : pathForKBeauty(route);
}

/**
 * The canonical address of a location: its parsed route plus the flag, so the
 * two spellings of one view (/kbeauty/shelf/today and /kbeauty/shelf) are one
 * place, and a click on the view already shown adds no history entry.
 */
export function canonicalHref(pathname: string, search: string): string {
  return hrefForKBeauty(parseKBeautyRoute(pathname), parseMaintFlag(search));
}

/**
 * What the board renders for a pathname: the parsed route with the
 * maintainers' tab resolved — /kbeauty/unmapped without the flag renders
 * the Overview (boardTabs.resolveTab), as a stale or shared link must not
 * render a tab the bar does not offer.
 *
 * `maint` is null until the flag has been read (the server render and
 * hydration). Only /kbeauty/unmapped depends on it, and there the tab is
 * null — no panel — rather than the Overview: rendering the Overview first
 * started its five data requests only to abort them a moment later when the
 * flag turned out to be on. Every other address renders its tab at once.
 */
export interface BoardRoute {
  tab: BoardTab | null;
  view: ShelfView;
  exports: ExportsView;
  companies: CompaniesView;
  company: HistoryCompanyId;
}

export function boardRouteFor(pathname: string, maint: boolean | null): BoardRoute {
  const route = parseKBeautyRoute(pathname);
  const rest = { view: DEFAULT_SHELF_VIEW, exports: DEFAULT_EXPORTS_VIEW, companies: DEFAULT_COMPANIES_VIEW, company: DEFAULT_HISTORY_COMPANY };
  if (maint === null && resolveTab(route.tab, false) !== route.tab) return { tab: null, ...rest };
  const tab = resolveTab(route.tab, maint === true);
  if (tab === "shelf") return { tab, ...rest, view: route.view ?? DEFAULT_SHELF_VIEW };
  if (tab === "exports") return { tab, ...rest, exports: route.exports ?? DEFAULT_EXPORTS_VIEW };
  if (tab === "companies") return { tab, ...rest, companies: route.companies ?? DEFAULT_COMPANIES_VIEW, company: route.company ?? DEFAULT_HISTORY_COMPANY };
  return { tab, ...rest };
}

/** Every route the board defines, in tab-bar order (Shelf and Exports by view; Companies by view, the 10-year view by company). */
export const KBEAUTY_ROUTES: readonly KBeautyRoute[] = BOARD_TABS.flatMap((t): KBeautyRoute[] => {
  if (t.id === "shelf") return SHELF_VIEWS.map((v) => ({ tab: "shelf" as const, view: v.id }));
  if (t.id === "exports") return EXPORTS_VIEWS.map((v) => ({ tab: "exports" as const, exports: v.id }));
  if (t.id === "companies")
    return [{ tab: "companies", companies: "latest" }, ...HISTORY_COMPANIES.map((c): KBeautyRoute => ({ tab: "companies", companies: "history", company: c.id }))];
  return [{ tab: t.id }];
});

/**
 * The segments under /kbeauty to prerender: every canonical path except the
 * Overview (which is app/kbeauty/page.tsx) — /kbeauty/exports/history and
 * /kbeauty/exports/import-share among them — plus the explicit spellings of two defaults — /kbeauty/shelf/today
 * and /kbeauty/companies/history/amorepacific. Nothing else exists
 * (dynamicParams = false): /kbeauty/companies/history/apr is a 404, not the
 * first card, and so is /kbeauty/exports/monthly.
 */
export function kbeautyStaticSlugs(): string[][] {
  const slugs = KBEAUTY_ROUTES.filter((r) => r.tab !== DEFAULT_TAB).map((r) => pathForKBeauty(r).split("/").filter(Boolean).slice(1));
  slugs.push(["shelf", SHELF_SEGMENT[DEFAULT_SHELF_VIEW]]);
  slugs.push(["companies", HISTORY_SEGMENT, DEFAULT_HISTORY_COMPANY]);
  return slugs;
}

/**
 * The addresses the board prefetches: every route's PLAIN path, without the
 * maintainers' flag — the Unmapped address only while the flag is on.
 *
 * Plain on purpose. Next's route cache keeps one entry per path for these
 * static pages whatever the query, together with the address it was fetched
 * as, and a later move to that path takes that address. So a prefetch of
 * /kbeauty?maint=1 made a plain link to /kbeauty (the header's K-Beauty
 * button) land on /kbeauty?maint=1 — the flag came back by itself. A plain
 * entry costs a flagged move nothing: it keeps its own query.
 */
export function kbeautyPrefetchPaths(maint: boolean): string[] {
  return KBEAUTY_ROUTES.filter((r) => r.tab !== "unmapped" || maint).map(pathForKBeauty);
}

/**
 * A click the board handles itself: the main button with no modifier key.
 * Cmd/Ctrl-click, Shift-click and Alt-click are left to the browser, which
 * opens the link's own href — a new tab, a new window, a download.
 */
export function isPlainClick(e: { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; defaultPrevented: boolean }): boolean {
  return !e.defaultPrevented && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}
