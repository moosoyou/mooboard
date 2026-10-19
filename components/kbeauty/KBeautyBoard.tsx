"use client";

import { Suspense, useCallback, useEffect, useMemo, useReducer, useRef, useState, type MouseEvent } from "react";
import { usePathname, useRouter } from "next/navigation";
import { OverviewPanel } from "./OverviewPanel";
import { ShelfPanel } from "./ShelfPanel";
import { ExportsPanel } from "./ExportsPanel";
import { ExportsLongRun } from "./ExportsLongRun";
import { ExportsViews } from "./ExportsViews";
import { ImportSharePanel } from "./ImportSharePanel";
import { CompaniesPanel } from "./CompaniesPanel";
import { UnmappedPanel } from "./UnmappedPanel";
import { ReferenceDrawer } from "./ReferenceDrawer";
import { ReferenceProvider, type ReferenceApi } from "./ReferenceLinks";
import { MaintFlag } from "./MaintFlag";
import {
  DEFAULT_COMPANIES_VIEW,
  DEFAULT_EXPORTS_VIEW,
  DEFAULT_HISTORY_COMPANY,
  DEFAULT_SHELF_VIEW,
  navFade,
  navScrollBy,
  parseMaintFlag,
  visibleTabs,
  type BoardTab,
  type CompaniesView,
  type ExportsView,
  type HistoryCompanyId,
  type ShelfView,
} from "@/lib/kbeauty/boardTabs";
import {
  boardRouteFor,
  canonicalHref,
  hrefForKBeauty,
  isPlainClick,
  kbeautyPrefetchPaths,
  parseKBeautyRoute,
  type KBeautyRoute,
} from "@/lib/kbeauty/routeState";
import {
  INITIAL_REFERENCE,
  referenceReducer,
  targetForBrand,
  targetForCompany,
  universeIndex,
} from "@/lib/kbeauty/reference";
import { resolveBrand } from "@/lib/kbeauty/bridge";
import { KBEAUTY_COMPANIES } from "@/lib/kbeauty/universe";
import { todayIso } from "@/lib/kbeauty/localDate";

/**
 * K-Beauty workspace.
 *
 * Four tabs, one per kind of evidence, opening on the Overview (the tab
 * config, and why it is these four, is lib/kbeauty/boardTabs.ts):
 *   Overview · Shelf · Exports · Companies
 * plus the Reference drawer — the universe map as a lookup, opened from the
 * header button or any company or brand name on the board — and, behind
 * `?maint=1`, the Unmapped review queue the map is curated from.
 *
 * The tab, the Shelf view, the Exports view and the Companies view (with the
 * 10-year card) are the URL (/kbeauty, /kbeauty/shelf/history,
 * /kbeauty/exports/history, /kbeauty/exports/import-share,
 * /kbeauty/companies/history/lg-hnh …;
 * lib/kbeauty/routeState.ts): derived from usePathname()
 * and moved with router.push (see `go` for why not raw history.pushState), so
 * Back and Forward step between them — after a refresh too — and a deep link
 * or a refresh opens the exact view. The tabs and the Shelf views are links
 * to those addresses, so Cmd/Ctrl-click and "open in new tab" work; a plain
 * click moves in place. The board is rendered by app/kbeauty/layout.tsx, so a
 * move does not remount it.
 *
 * The Equity index tab is gone (Companies replaces it, and its sub-basket
 * panel with it); its route, fold and hook stay, because the Overview's
 * stocks tile and the Companies tab are built on them.
 */

export function KBeautyBoard({ onSelect }: { onSelect?: (symbol: string) => void }) {
  // The maintainers' flag, from MaintFlag (mounted below, under Suspense):
  // null until it has been read — on the server and through hydration, so
  // a reader's HTML never carries the maintainers' tab — then true or false,
  // updated on every navigation.
  const [maint, setMaint] = useState<boolean | null>(null);
  const pathname = usePathname();
  const { tab, view: shelfView, exports: exportsView, companies: companiesView, company: historyCompany } = boardRouteFor(pathname, maint);
  const [ref, dispatch] = useReducer(referenceReducer, INITIAL_REFERENCE);
  const tabs = visibleTabs(maint === true);

  // The Shelf view last shown or asked for, so leaving the Shelf tab and
  // coming back returns to it (the Shelf tab's link and an Overview link
  // without a view go there). Updated when it is asked for — at click time,
  // in `go`, and on Back/Forward below — not in an effect after the move
  // commits: a click on the Shelf tab while a view move was still in flight
  // reopened the older view.
  const [lastShelfView, setLastShelfView] = useState<ShelfView>(shelfView);
  // The same for the Exports tab: Monthly or the long run.
  const [lastExportsView, setLastExportsView] = useState<ExportsView>(exportsView);
  // The same for the Companies tab: the view last shown (Latest period or
  // 10-year view), and the 10-year card last shown, so "10-year view" from
  // Latest period returns to the company the reader was reading.
  const [lastCompaniesView, setLastCompaniesView] = useState<CompaniesView>(companiesView);
  const [lastHistoryCompany, setLastHistoryCompany] = useState<HistoryCompanyId>(historyCompany);
  const remember = useCallback((r: KBeautyRoute) => {
    if (r.tab === "shelf") setLastShelfView(r.view ?? DEFAULT_SHELF_VIEW);
    if (r.tab === "exports") setLastExportsView(r.exports ?? DEFAULT_EXPORTS_VIEW);
    if (r.tab === "companies") {
      const v = r.companies ?? DEFAULT_COMPANIES_VIEW;
      setLastCompaniesView(v);
      if (v === "history") setLastHistoryCompany(r.company ?? DEFAULT_HISTORY_COMPANY);
    }
  }, []);
  useEffect(() => {
    const onPop = () => remember(parseKBeautyRoute(window.location.pathname));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [remember]);

  // One history entry per move, through the Next router — NOT raw
  // window.history.pushState. Next's patched pushState copies the CURRENT
  // router tree into every entry it adds, so /kbeauty/shelf/history would be
  // stored with the /kbeauty page's tree; after a refresh (or any fresh
  // document for that entry) Back restores those mismatched entries and the
  // board froze on the wrong tab while the URL moved on. router.push stores
  // each address with its own tree, as BiopharmaBoard does. The board does
  // not remount: it is rendered by app/kbeauty/layout.tsx, which stays
  // mounted while the page under it changes. scroll: false, because a tab
  // move is not a new page.
  //
  // The flag and the current address are read LIVE at click time, not from
  // this render's closure, so two quick clicks never build on a stale URL.
  // A click on where the board already is — or on where a move still in
  // flight is going — adds nothing; compared as canonical addresses, so the
  // explicit /kbeauty/shelf/today is the same place as /kbeauty/shelf. A
  // click back to the current address while another move is in flight is
  // honoured, not dropped as "already here" (the URL only changes when the
  // move commits, 20–130 ms later).
  const router = useRouter();
  const pendingHref = useRef<string | null>(null);
  useEffect(() => {
    pendingHref.current = null;
  }, [pathname, maint]);
  const go = useCallback(
    (to: KBeautyRoute) => {
      remember(to);
      const href = hrefForKBeauty(to, parseMaintFlag(window.location.search));
      if (href === (pendingHref.current ?? canonicalHref(window.location.pathname, window.location.search))) return;
      pendingHref.current = href;
      router.push(href, { scroll: false });
    },
    [router, remember],
  );

  // The addresses are static and their pages render nothing, so prefetching
  // them all is cheap (in production; `next dev` never prefetches) and keeps
  // a move as instant as the old in-page switch (an un-prefetched route waits
  // for the server before it commits). Plain paths only, once the flag is
  // known — see kbeautyPrefetchPaths for why never the flagged ones.
  useEffect(() => {
    if (maint === null) return;
    for (const path of kbeautyPrefetchPaths(maint)) router.prefetch(path);
  }, [router, maint]);
  // A tab as the reader left it: the Shelf and Exports on their last view,
  // Companies on its last view (and the 10-year card last read).
  const tabRoute = useCallback(
    (t: BoardTab, view?: ShelfView): KBeautyRoute =>
      t === "shelf"
        ? { tab: t, view: view ?? lastShelfView }
        : t === "exports"
          ? { tab: t, exports: lastExportsView }
          : t === "companies"
            ? lastCompaniesView === "history"
              ? { tab: t, companies: "history", company: lastHistoryCompany }
              : { tab: t, companies: "latest" }
            : { tab: t },
    [lastShelfView, lastExportsView, lastCompaniesView, lastHistoryCompany],
  );
  const openTab = useCallback((t: BoardTab, view?: ShelfView) => go(tabRoute(t, view)), [go, tabRoute]);
  // A tab or a Shelf view as a link: its address as the href, so the browser
  // can open it in a new tab, and a plain click moves in place through `go`.
  const linkTo = useCallback(
    (to: KBeautyRoute) => ({
      href: hrefForKBeauty(to, maint === true),
      onClick: (e: MouseEvent<HTMLAnchorElement>) => {
        if (!isPlainClick(e)) return;
        e.preventDefault();
        go(to);
      },
    }),
    [go, maint],
  );
  const shelfViewLink = useCallback((v: ShelfView) => linkTo({ tab: "shelf", view: v }), [linkTo]);
  const exportsViewLink = useCallback((v: ExportsView) => linkTo({ tab: "exports", exports: v }), [linkTo]);
  const companiesViewLink = useCallback(
    (v: CompaniesView) => linkTo(v === "history" ? { tab: "companies", companies: "history", company: lastHistoryCompany } : { tab: "companies", companies: "latest" }),
    [linkTo, lastHistoryCompany],
  );
  const historyLink = useCallback((id: HistoryCompanyId) => linkTo({ tab: "companies", companies: "history", company: id }), [linkTo]);

  // At 375px the strip scrolls, and a tab opened from an Overview tile link
  // (Companies, the last) can be the active one while sitting off-screen.
  // Scroll the STRIP only — not scrollIntoView, which would also move the
  // page vertically when the header is out of view — and clear of the fades
  // (navScrollBy), so the active tab is never the one fading out.
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = navRef.current;
    const btn = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !btn) return;
    nav.scrollLeft += navScrollBy(nav.getBoundingClientRect(), btn.getBoundingClientRect());
  }, [tab]);

  // Which ends of the strip have more tabs past them, for the fade that says
  // it scrolls (navFade): at 390px "Companies" sat clipped to "COMP" beside
  // the Reference button with nothing to say there was more.
  const [navEdges, setNavEdges] = useState({ left: false, right: false });
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const read = () => {
      const left = nav.scrollLeft > 1;
      const right = nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 1;
      setNavEdges((e) => (e.left === left && e.right === right ? e : { left, right }));
    };
    read();
    nav.addEventListener("scroll", read, { passive: true });
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
    ro?.observe(nav);
    return () => {
      nav.removeEventListener("scroll", read);
      ro?.disconnect();
    };
  }, [tabs.length]);

  const api = useMemo<ReferenceApi>(() => {
    const idx = universeIndex(KBEAUTY_COMPANIES);
    // Today first — the drawer is the CURRENT map — then the date the name
    // was read on. Read per call, so a board left open overnight moves on.
    const dates = (asOf?: string) => {
      const today = todayIso();
      return asOf && asOf !== today ? [today, asOf] : [today];
    };
    return {
      openCompany: (id, anchor) => dispatch({ type: "open_target", target: targetForCompany(id, KBEAUTY_COMPANIES, anchor) }),
      openBrand: (brand, asOf) => dispatch({ type: "open_target", target: targetForBrand(brand, dates(asOf), idx) }),
      hasBrand: (brand, asOf) => dates(asOf).some((d) => resolveBrand(idx, brand, d) != null),
      openAbout: (entry) => dispatch({ type: "open_about", entry }),
    };
  }, []);

  return (
    <ReferenceProvider value={api}>
      <Suspense fallback={null}>
        <MaintFlag onRead={setMaint} />
      </Suspense>
      {/* data-board: the board's own text shades (globals.css), scoped so no other board changes. */}
      <div data-board="kbeauty" className="flex h-full flex-col overflow-hidden">
        <div className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-1.5 sm:px-4">
          {/* The tabs scroll on a narrow screen; the Reference button sits
              outside the scroller so it is always reachable at 375px. Four
              tabs and the button need ~480px at desktop spacing, so a phone
              gets tighter spacing, and an end with more tabs past it fades
              out (navFade) as the cue that the strip scrolls. */}
          <nav ref={navRef} aria-label="K-Beauty tabs" className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto" style={navFade(navEdges)}>
            {tabs.map((t) => (
              <a
                key={t.id}
                {...linkTo(tabRoute(t.id))}
                aria-current={tab === t.id ? "page" : undefined}
                title={t.maintOnly ? "Maintainers only — the review queue the universe map is curated from" : undefined}
                className={`shrink-0 rounded px-1.5 py-0.5 text-data font-semibold uppercase tracking-wide transition-colors focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent-2 sm:px-2 sm:tracking-wider ${
                  t.maintOnly ? "border border-dashed border-border " : ""
                }${tab === t.id ? "bg-panel-2 text-text" : "text-text-faint hover:text-text-dim"}`}
              >
                {t.label}
              </a>
            ))}
          </nav>
          {(tab === "exports" || tab === "unmapped") && (
            <span
              className={`hidden shrink-0 whitespace-nowrap text-label uppercase tracking-wider text-text-faint ${
                tab === "exports" && exportsView === "import-share" ? "xl:inline" : "md:inline"
              }`}
            >
              {tab === "exports"
                ? exportsView === "import-share"
                  ? // Not "updated monthly": Australia's file is replaced at irregular intervals, months after the month it ends with — by
                    // the National Freight Data Hub, which republishes the ABS's figures: "each source", not "each importer".
                    "Shares as each source publishes · each importer’s trade statistics · Amazon read daily"
                  : `${exportsView === "history" ? "Complete years" : "Monthly"} · Korea Customs · FOB USD`
                : "Maintainers · brands the map doesn’t know"}
            </span>
          )}
          <button
            type="button"
            onClick={() => dispatch({ type: "open" })}
            aria-haspopup="dialog"
            aria-expanded={ref.open}
            title="Company profiles, the universe map, and what each data source can and cannot say"
            className="shrink-0 rounded border border-border px-1.5 py-0.5 text-data font-semibold uppercase tracking-wide text-text-dim transition-colors hover:border-accent-2/50 hover:text-text sm:px-2 sm:tracking-wider"
          >
            Reference
          </button>
        </div>

        <div className="min-h-0 flex-1">
          {tab === "overview" && (
            <OverviewPanel onOpen={openTab} historyLink={historyLink} onSelect={onSelect} />
          )}
          {tab === "shelf" && <ShelfPanel view={shelfView} viewLink={shelfViewLink} onSelect={onSelect} />}
          {tab === "exports" && (
            <ExportsViews view={exportsView} viewLink={exportsViewLink}>
              {exportsView === "history" ? <ExportsLongRun /> : exportsView === "import-share" ? <ImportSharePanel /> : <ExportsPanel maint={maint === true} />}
            </ExportsViews>
          )}
          {tab === "companies" && (
            <CompaniesPanel view={companiesView} company={historyCompany} viewLink={companiesViewLink} companyLink={historyLink} onSelect={onSelect} />
          )}
          {tab === "unmapped" && <UnmappedPanel />}
        </div>
      </div>
      <ReferenceDrawer state={ref} dispatch={dispatch} onSelect={onSelect} historyLink={historyLink} />
    </ReferenceProvider>
  );
}
