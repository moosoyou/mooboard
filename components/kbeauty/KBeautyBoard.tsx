"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { OverviewPanel } from "./OverviewPanel";
import { ShelfPanel } from "./ShelfPanel";
import { ExportsPanel } from "./ExportsPanel";
import { CompaniesPanel } from "./CompaniesPanel";
import { UnmappedPanel } from "./UnmappedPanel";
import { ReferenceDrawer } from "./ReferenceDrawer";
import { ReferenceProvider, type ReferenceApi } from "./ReferenceLinks";
import { parseMaintFlag, visibleTabs, type BoardTab, type ShelfView } from "@/lib/kbeauty/boardTabs";
import { boardRouteFor, hrefForKBeauty, KBEAUTY_ROUTES, type KBeautyRoute } from "@/lib/kbeauty/routeState";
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
 * The tab and the Shelf view are the URL (/kbeauty, /kbeauty/shelf/history,
 * /kbeauty/exports …; lib/kbeauty/routeState.ts): derived from usePathname()
 * and moved with router.push (see `go` for why not raw history.pushState), so
 * Back and Forward step between them — after a refresh too — and a deep link
 * or a refresh opens the exact view. The board is rendered by
 * app/kbeauty/layout.tsx, so a move does not remount it.
 *
 * The Equity index tab is gone (Companies replaces it, and its sub-basket
 * panel with it); its route, fold and hook stay, because the Overview's
 * stocks tile and the Companies tab are built on them.
 */

/**
 * The maintainers flag, read from the URL after hydration.
 *
 * Not `useSearchParams`: on a prerendered route it forces the tree up to the
 * nearest Suspense boundary to render on the client, and the dashboard is
 * deliberately path-only (as components/Dashboard.tsx routes it). The server snapshot is
 * "off", so the flag can only ever ADD the maintainers' tab after load —
 * never render one into a reader's HTML.
 */
function subscribeToLocation(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
}
function useMaintFlag(): boolean {
  return useSyncExternalStore(
    subscribeToLocation,
    () => parseMaintFlag(window.location.search),
    () => false,
  );
}

export function KBeautyBoard({ onSelect }: { onSelect?: (symbol: string) => void }) {
  const maint = useMaintFlag();
  const pathname = usePathname();
  const { tab, view: shelfView } = boardRouteFor(pathname, maint);
  const [ref, dispatch] = useReducer(referenceReducer, INITIAL_REFERENCE);
  const tabs = visibleTabs(maint);

  // The Shelf view last shown, so leaving the Shelf tab and coming back
  // returns to it (the tab button and an Overview link without a view go
  // there). A ref, read only when a button is clicked.
  const lastShelfView = useRef<ShelfView>(shelfView);
  useEffect(() => {
    if (tab === "shelf") lastShelfView.current = shelfView;
  }, [tab, shelfView]);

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
  // this render's closure, so two quick clicks never build on a stale URL;
  // a click on what is already shown adds nothing to the history.
  const router = useRouter();
  const go = useCallback(
    (to: KBeautyRoute) => {
      const href = hrefForKBeauty(to, parseMaintFlag(window.location.search));
      if (href === window.location.pathname + window.location.search) return;
      router.push(href, { scroll: false });
    },
    [router],
  );

  // The addresses are static and their pages render nothing, so prefetching
  // them all is cheap and keeps a move as instant as the old in-page switch
  // (an un-prefetched route waits for the server before it commits).
  useEffect(() => {
    for (const r of KBEAUTY_ROUTES) if (r.tab !== "unmapped" || maint) router.prefetch(hrefForKBeauty(r, maint));
  }, [router, maint]);
  const openTab = useCallback(
    (t: BoardTab, view?: ShelfView) => go(t === "shelf" ? { tab: t, view: view ?? lastShelfView.current } : { tab: t }),
    [go],
  );
  const setShelfView = useCallback((v: ShelfView) => go({ tab: "shelf", view: v }), [go]);

  // At 375px the strip scrolls, and a tab opened from an Overview tile link
  // (Companies, the last) can be the active one while sitting off-screen.
  // Scroll the STRIP only — not scrollIntoView, which would also move the
  // page vertically when the header is out of view.
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = navRef.current;
    const btn = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !btn) return;
    const n = nav.getBoundingClientRect();
    const b = btn.getBoundingClientRect();
    if (b.left < n.left) nav.scrollLeft -= n.left - b.left;
    else if (b.right > n.right) nav.scrollLeft += b.right - n.right;
  }, [tab]);

  const api = useMemo<ReferenceApi>(() => {
    const idx = universeIndex(KBEAUTY_COMPANIES);
    // Today first — the drawer is the CURRENT map — then the date the name
    // was read on. Read per call, so a board left open overnight moves on.
    const dates = (asOf?: string) => {
      const today = todayIso();
      return asOf && asOf !== today ? [today, asOf] : [today];
    };
    return {
      openCompany: (id) => dispatch({ type: "open_target", target: targetForCompany(id, KBEAUTY_COMPANIES) }),
      openBrand: (brand, asOf) => dispatch({ type: "open_target", target: targetForBrand(brand, dates(asOf), idx) }),
      hasBrand: (brand, asOf) => dates(asOf).some((d) => resolveBrand(idx, brand, d) != null),
    };
  }, []);

  return (
    <ReferenceProvider value={api}>
      <div className="flex h-full flex-col overflow-hidden">
        <div className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-1.5 sm:px-4">
          {/* The tabs scroll on a narrow screen; the Reference button sits
              outside the scroller so it is always reachable at 375px. Four
              tabs and the button need ~480px at desktop spacing, so a phone
              gets tighter spacing — enough for the last tab to show its first
              letters as the cue that the strip scrolls. */}
          <nav ref={navRef} aria-label="K-Beauty tabs" className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => openTab(t.id)}
                aria-current={tab === t.id ? "page" : undefined}
                title={t.maintOnly ? "Maintainers only — the review queue the universe map is curated from" : undefined}
                className={`shrink-0 rounded px-1.5 py-0.5 text-data font-semibold uppercase tracking-wide transition-colors sm:px-2 sm:tracking-wider ${
                  t.maintOnly ? "border border-dashed border-border " : ""
                }${tab === t.id ? "bg-panel-2 text-text" : "text-text-faint hover:text-text-dim"}`}
              >
                {t.label}
              </button>
            ))}
          </nav>
          {(tab === "exports" || tab === "unmapped") && (
            <span className="hidden shrink-0 whitespace-nowrap text-label uppercase tracking-wider text-text-faint md:inline">
              {tab === "exports" ? "Monthly · Korea Customs · FOB USD" : "Maintainers · brands the map doesn’t know"}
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
            <OverviewPanel onOpen={openTab} onSelect={onSelect} />
          )}
          {tab === "shelf" && <ShelfPanel view={shelfView} setView={setShelfView} onSelect={onSelect} />}
          {tab === "exports" && <ExportsPanel />}
          {tab === "companies" && <CompaniesPanel onSelect={onSelect} />}
          {tab === "unmapped" && <UnmappedPanel />}
        </div>
      </div>
      <ReferenceDrawer state={ref} dispatch={dispatch} onSelect={onSelect} />
    </ReferenceProvider>
  );
}
