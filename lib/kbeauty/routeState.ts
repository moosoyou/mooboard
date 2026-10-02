/**
 * URL ↔ state for the K-beauty board, so each tab and each Shelf view is a
 * real address: Back and Forward step between them, a deep link opens the
 * exact view, and a refresh keeps it.
 *
 *   /kbeauty                      Overview
 *   /kbeauty/shelf                Shelf · Today (also /kbeauty/shelf/today)
 *   /kbeauty/shelf/movement       Shelf · Movement
 *   /kbeauty/shelf/history        Shelf · History
 *   /kbeauty/shelf/distributor    Shelf · Distributor ranking
 *   /kbeauty/exports              Exports
 *   /kbeauty/companies            Companies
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
 * unknown Shelf view to Today, and anything after the last segment the
 * board defines is ignored. The server never serves such a path (it is a
 * 404), so these only guard the client against a path it did not build.
 *
 * Pinned by lib/kbeauty/__tests__/routeState.test.ts.
 */
import {
  BOARD_TABS,
  DEFAULT_SHELF_VIEW,
  DEFAULT_TAB,
  MAINT_PARAM,
  parseMaintFlag,
  resolveTab,
  SHELF_VIEWS,
  type BoardTab,
  type ShelfView,
} from "./boardTabs";

export const KBEAUTY_BASE = "/kbeauty";

export interface KBeautyRoute {
  tab: BoardTab;
  /** The Shelf view. Set only when `tab` is "shelf" (a parsed route always sets it there). */
  view?: ShelfView;
}

/**
 * The address word for each Shelf view. "Distributor" rather than the
 * internal id "ranking": the view is the distributor's brand ranking, and
 * the word in the URL should say whose ranking it is.
 */
const SHELF_SEGMENT: Record<ShelfView, string> = {
  today: "today",
  movement: "movement",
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
  if (tab !== "shelf") return { tab };
  return { tab, view: (seg[2] && VIEW_BY_SEGMENT.get(seg[2])) || DEFAULT_SHELF_VIEW };
}

/** The canonical path for a route. Defaults are left out: the Overview is
 *  /kbeauty and Shelf · Today is /kbeauty/shelf. */
export function pathForKBeauty(route: KBeautyRoute): string {
  if (route.tab === DEFAULT_TAB) return KBEAUTY_BASE;
  if (route.tab === "shelf") {
    const view = route.view ?? DEFAULT_SHELF_VIEW;
    return view === DEFAULT_SHELF_VIEW ? `${KBEAUTY_BASE}/shelf` : `${KBEAUTY_BASE}/shelf/${SHELF_SEGMENT[view]}`;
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
export function boardRouteFor(pathname: string, maint: boolean | null): { tab: BoardTab | null; view: ShelfView } {
  const route = parseKBeautyRoute(pathname);
  if (maint === null && resolveTab(route.tab, false) !== route.tab) return { tab: null, view: DEFAULT_SHELF_VIEW };
  const tab = resolveTab(route.tab, maint === true);
  return { tab, view: tab === "shelf" ? route.view ?? DEFAULT_SHELF_VIEW : DEFAULT_SHELF_VIEW };
}

/** Every route the board defines, in tab-bar order (Shelf by view). */
export const KBEAUTY_ROUTES: readonly KBeautyRoute[] = BOARD_TABS.flatMap((t): KBeautyRoute[] =>
  t.id === "shelf" ? SHELF_VIEWS.map((v) => ({ tab: "shelf" as const, view: v.id })) : [{ tab: t.id }],
);

/**
 * The segments under /kbeauty to prerender: every canonical path except the
 * Overview (which is app/kbeauty/page.tsx), plus /kbeauty/shelf/today, the
 * explicit spelling of the Shelf's default view.
 */
export function kbeautyStaticSlugs(): string[][] {
  const slugs = KBEAUTY_ROUTES.filter((r) => r.tab !== DEFAULT_TAB).map((r) => pathForKBeauty(r).split("/").filter(Boolean).slice(1));
  slugs.push(["shelf", SHELF_SEGMENT[DEFAULT_SHELF_VIEW]]);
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
