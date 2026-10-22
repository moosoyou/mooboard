import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  BOARD_TABS,
  COMPANIES_VIEWS,
  DEFAULT_COMPANIES_VIEW,
  DEFAULT_EXPORTS_VIEW,
  DEFAULT_HISTORY_COMPANY,
  DEFAULT_SHELF_VIEW,
  DEFAULT_TAB,
  EXPORTS_VIEWS,
  HISTORY_COMPANIES,
  SHELF_VIEWS,
} from "../boardTabs";
import {
  boardRouteFor,
  canonicalHref,
  hrefForKBeauty,
  isPlainClick,
  KBEAUTY_BASE,
  KBEAUTY_ROUTES,
  kbeautyPrefetchPaths,
  kbeautyStaticSlugs,
  parseKBeautyRoute,
  pathForKBeauty,
} from "../routeState";

const ROOT = path.resolve(__dirname, "../../..");
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8");

/**
 * The K-beauty board's tabs and Shelf views as real addresses — the agreed
 * "back button" default: Back/Forward move between them, a deep link opens
 * the exact view, a refresh keeps it, and the maintainers' flag survives.
 */
describe("K-beauty addresses", () => {
  it("give every tab and Shelf view its own path, defaults left out", () => {
    expect(KBEAUTY_ROUTES.map(pathForKBeauty)).toEqual([
      "/kbeauty",
      "/kbeauty/shelf",
      "/kbeauty/shelf/movement",
      "/kbeauty/shelf/track-record",
      "/kbeauty/shelf/history",
      "/kbeauty/shelf/distributor",
      "/kbeauty/exports",
      "/kbeauty/exports/history",
      "/kbeauty/exports/import-share",
      "/kbeauty/companies",
      "/kbeauty/companies/history",
      "/kbeauty/companies/history/lg-hnh",
      "/kbeauty/companies/history/cosmax",
      "/kbeauty/companies/history/kolmar-korea",
      "/kbeauty/unmapped",
    ]);
    expect(pathForKBeauty({ tab: "shelf" })).toBe("/kbeauty/shelf");
    expect(pathForKBeauty({ tab: "shelf", view: DEFAULT_SHELF_VIEW })).toBe("/kbeauty/shelf");
    // A view only means something on the Shelf.
    expect(pathForKBeauty({ tab: "exports", view: "history" })).toBe("/kbeauty/exports");
    // Companies: Latest period by default; the 10-year view opens on the first card in the declared order.
    expect(pathForKBeauty({ tab: "companies" })).toBe("/kbeauty/companies");
    expect(pathForKBeauty({ tab: "companies", companies: "history" })).toBe("/kbeauty/companies/history");
    expect(pathForKBeauty({ tab: "companies", companies: "history", company: "amorepacific" })).toBe("/kbeauty/companies/history");
    expect(pathForKBeauty({ tab: "companies", companies: "latest", company: "cosmax" })).toBe("/kbeauty/companies");
    expect(pathForKBeauty({ tab: "exports", companies: "history", company: "cosmax" })).toBe("/kbeauty/exports");
    // Exports: Monthly by default; the long run at its own address.
    expect(pathForKBeauty({ tab: "exports" })).toBe("/kbeauty/exports");
    expect(pathForKBeauty({ tab: "exports", exports: "monthly" })).toBe("/kbeauty/exports");
    expect(pathForKBeauty({ tab: "exports", exports: "history" })).toBe("/kbeauty/exports/history");
    expect(pathForKBeauty({ tab: "exports", exports: "import-share" })).toBe("/kbeauty/exports/import-share");
    // An Exports view means nothing on another tab.
    expect(pathForKBeauty({ tab: "companies", exports: "history" })).toBe("/kbeauty/companies");
  });

  it("cover every tab and every view the board declares", () => {
    expect(new Set(KBEAUTY_ROUTES.map((r) => r.tab))).toEqual(new Set(BOARD_TABS.map((t) => t.id)));
    expect(KBEAUTY_ROUTES.filter((r) => r.tab === "shelf").map((r) => r.view)).toEqual(SHELF_VIEWS.map((v) => v.id));
    expect(KBEAUTY_ROUTES.filter((r) => r.tab === "exports").map((r) => r.exports)).toEqual(EXPORTS_VIEWS.map((v) => v.id));
    const companies = KBEAUTY_ROUTES.filter((r) => r.tab === "companies");
    expect(new Set(companies.map((r) => r.companies))).toEqual(new Set(COMPANIES_VIEWS.map((v) => v.id)));
    // One address per 10-year card, in the declared order (strongest export links first), never sorted.
    expect(companies.filter((r) => r.companies === "history").map((r) => r.company)).toEqual(HISTORY_COMPANIES.map((c) => c.id));
  });

  it("round-trip: parsing a route's path gives the route back, and its path back", () => {
    for (const r of KBEAUTY_ROUTES) {
      const p = pathForKBeauty(r);
      expect(parseKBeautyRoute(p), p).toEqual(r);
      expect(pathForKBeauty(parseKBeautyRoute(p)), p).toBe(p);
    }
    expect(new Set(KBEAUTY_ROUTES.map(pathForKBeauty)).size).toBe(KBEAUTY_ROUTES.length);
  });

  it("parse the explicit spellings of the defaults", () => {
    expect(parseKBeautyRoute("/kbeauty/shelf/today")).toEqual({ tab: "shelf", view: "today" });
    expect(parseKBeautyRoute("/kbeauty/overview")).toEqual({ tab: "overview" });
    expect(parseKBeautyRoute("/kbeauty/")).toEqual({ tab: "overview" });
    expect(parseKBeautyRoute("/kbeauty/shelf/history/")).toEqual({ tab: "shelf", view: "history" });
    expect(parseKBeautyRoute("/kbeauty/Shelf/History")).toEqual({ tab: "shelf", view: "history" });
    expect(parseKBeautyRoute("/kbeauty/companies")).toEqual({ tab: "companies", companies: DEFAULT_COMPANIES_VIEW });
    expect(parseKBeautyRoute("/kbeauty/companies/history")).toEqual({ tab: "companies", companies: "history", company: DEFAULT_HISTORY_COMPANY });
    expect(parseKBeautyRoute("/kbeauty/companies/history/amorepacific")).toEqual({ tab: "companies", companies: "history", company: "amorepacific" });
    expect(parseKBeautyRoute("/kbeauty/companies/history/LG-HNH/")).toEqual({ tab: "companies", companies: "history", company: "lg-hnh" });
  });

  it("name the distributor ranking by whose it is, not by the internal id", () => {
    expect(pathForKBeauty({ tab: "shelf", view: "ranking" })).toBe("/kbeauty/shelf/distributor");
    expect(parseKBeautyRoute("/kbeauty/shelf/distributor")).toEqual({ tab: "shelf", view: "ranking" });
    expect(parseKBeautyRoute("/kbeauty/shelf/ranking")).toEqual({ tab: "shelf", view: DEFAULT_SHELF_VIEW });
  });
});

describe("unknown addresses", () => {
  it("are a 404 on the server: only the prerendered paths exist, and no board renders above the 404", () => {
    // With the default dynamicParams (true), /kbeauty/foo answered 200 with
    // the Overview, and each distinct path was rendered on demand and cached
    // as an ISR entry until the next deploy.
    const slug = read("app/kbeauty/[...slug]/page.tsx");
    expect(slug).toMatch(/^export const dynamicParams = false;$/m);
    // A not-found boundary under app/kbeauty would sit inside the layout,
    // rendering the whole board with the 404 below it; the root one does not.
    for (const f of ["not-found.tsx", "not-found.ts", "not-found.jsx", "not-found.js", "[...slug]/not-found.tsx"])
      expect(fs.existsSync(path.join(ROOT, "app/kbeauty", f)), f).toBe(false);
    expect(slug).not.toMatch(/notFound\(/);
  });

  // The parse still never throws: the client may parse a path it did not build.
  it("fall back to the Overview for a tab the board does not have", () => {
    for (const p of ["/kbeauty/equity-index", "/kbeauty/universe", "/kbeauty/charting-skus", "/kbeauty/%E0%A4%A", "/kbeauty/shelfx", "/kbeauty//", "/elsewhere", "/", ""])
      expect(parseKBeautyRoute(p), p).toEqual({ tab: DEFAULT_TAB });
  });

  it("fall back to Today for a Shelf view the board does not have", () => {
    expect(parseKBeautyRoute("/kbeauty/shelf/yesterday")).toEqual({ tab: "shelf", view: "today" });
  });

  it("fall back to Monthly for an Exports view the board does not have — and the server 404s it", () => {
    expect(parseKBeautyRoute("/kbeauty/exports/foo")).toEqual({ tab: "exports", exports: DEFAULT_EXPORTS_VIEW });
    expect(parseKBeautyRoute("/kbeauty/exports/monthly")).toEqual({ tab: "exports", exports: "monthly" });
    expect(parseKBeautyRoute("/kbeauty/exports/History/")).toEqual({ tab: "exports", exports: "history" });
    expect(parseKBeautyRoute("/kbeauty/exports/import-share")).toEqual({ tab: "exports", exports: "import-share" });
    expect(parseKBeautyRoute("/kbeauty/exports/imports")).toEqual({ tab: "exports", exports: DEFAULT_EXPORTS_VIEW });
    const slugs = kbeautyStaticSlugs().map((x) => x.join("/"));
    expect(slugs).toContain("exports/history");
    expect(slugs).toContain("exports/import-share");
    expect(slugs).not.toContain("exports/imports");
    expect(slugs).not.toContain("exports/foo");
    expect(slugs).not.toContain("exports/monthly");
  });

  it("fall back to Latest period, or the first 10-year card, for what the Companies tab does not have", () => {
    expect(parseKBeautyRoute("/kbeauty/companies/apr")).toEqual({ tab: "companies", companies: "latest" });
    expect(parseKBeautyRoute("/kbeauty/companies/historyx")).toEqual({ tab: "companies", companies: "latest" });
    // APR has no 10-year view: the client falls back; the server 404s (not in the static slugs).
    expect(parseKBeautyRoute("/kbeauty/companies/history/apr")).toEqual({ tab: "companies", companies: "history", company: "amorepacific" });
    expect(kbeautyStaticSlugs().map((s) => s.join("/"))).not.toContain("companies/history/apr");
  });

  it("ignore anything past the last segment the board defines", () => {
    expect(parseKBeautyRoute("/kbeauty/companies/history/cosmax/2026")).toEqual({ tab: "companies", companies: "history", company: "cosmax" });
    expect(parseKBeautyRoute("/kbeauty/shelf/history/beauty")).toEqual({ tab: "shelf", view: "history" });
  });

  it("read the path only — a query or hash never picks the tab", () => {
    expect(parseKBeautyRoute("/kbeauty/exports?maint=1")).toEqual({ tab: "exports", exports: "monthly" });
    expect(parseKBeautyRoute("/kbeauty?tab=exports")).toEqual({ tab: "overview" });
    expect(parseKBeautyRoute("/kbeauty/shelf/movement#top")).toEqual({ tab: "shelf", view: "movement" });
  });
});

describe("the maintainers' flag on addresses", () => {
  it("is carried on every move while it is on, and only then", () => {
    for (const r of KBEAUTY_ROUTES) {
      expect(hrefForKBeauty(r, true)).toBe(`${pathForKBeauty(r)}?maint=1`);
      expect(hrefForKBeauty(r, false)).toBe(pathForKBeauty(r));
    }
  });

  it("opens Unmapped on a deep link only with the flag; the Overview without it", () => {
    const rest = { view: DEFAULT_SHELF_VIEW, exports: DEFAULT_EXPORTS_VIEW, companies: DEFAULT_COMPANIES_VIEW, company: DEFAULT_HISTORY_COMPANY };
    expect(boardRouteFor("/kbeauty/unmapped", true)).toEqual({ tab: "unmapped", ...rest });
    expect(boardRouteFor("/kbeauty/unmapped", false)).toEqual({ tab: "overview", ...rest });
  });

  it("renders no tab on /kbeauty/unmapped until the flag is read, rather than the Overview it may not be", () => {
    // The Overview rendered first, started five data requests and aborted
    // them once the flag turned out to be on. Nothing maintainers-only
    // renders either: the server HTML stays free of Unmapped.
    expect(boardRouteFor("/kbeauty/unmapped", null)).toEqual({ tab: null, view: DEFAULT_SHELF_VIEW, exports: DEFAULT_EXPORTS_VIEW, companies: DEFAULT_COMPANIES_VIEW, company: DEFAULT_HISTORY_COMPANY });
  });

  it("changes nothing else a deep link opens, whether the flag is on, off or not yet read", () => {
    for (const r of KBEAUTY_ROUTES.filter((x) => x.tab !== "unmapped")) {
      const p = pathForKBeauty(r);
      const want = { tab: r.tab, view: r.view ?? DEFAULT_SHELF_VIEW, exports: r.exports ?? DEFAULT_EXPORTS_VIEW, companies: r.companies ?? DEFAULT_COMPANIES_VIEW, company: r.company ?? DEFAULT_HISTORY_COMPANY };
      for (const maint of [false, true, null]) expect(boardRouteFor(p, maint), `${p} ${maint}`).toEqual(want);
    }
  });
});

describe("where the board already is", () => {
  it("is one canonical address for both spellings of a view, so the explicit one adds no history entry", () => {
    expect(canonicalHref("/kbeauty/shelf/today", "")).toBe("/kbeauty/shelf");
    expect(canonicalHref("/kbeauty/shelf/today", "")).toBe(hrefForKBeauty({ tab: "shelf", view: "today" }, false));
    expect(canonicalHref("/kbeauty/shelf/", "")).toBe("/kbeauty/shelf");
    expect(canonicalHref("/kbeauty/", "")).toBe("/kbeauty");
    expect(canonicalHref("/kbeauty/companies/history/amorepacific", "")).toBe("/kbeauty/companies/history");
    expect(canonicalHref("/kbeauty/companies/history/kolmar-korea", "?maint=1")).toBe("/kbeauty/companies/history/kolmar-korea?maint=1");
  });

  it("keeps the flag, and only the flag, from the query", () => {
    expect(canonicalHref("/kbeauty/shelf/today", "?maint=1")).toBe("/kbeauty/shelf?maint=1");
    expect(canonicalHref("/kbeauty/exports", "?node=beauty&maint=1")).toBe("/kbeauty/exports?maint=1");
    expect(canonicalHref("/kbeauty/exports", "?maint=0")).toBe("/kbeauty/exports");
  });

  it("is every route's own href when the board is on it", () => {
    for (const r of KBEAUTY_ROUTES)
      for (const maint of [false, true]) {
        const href = hrefForKBeauty(r, maint);
        const [p, q = ""] = href.split("?");
        expect(canonicalHref(p, q ? `?${q}` : ""), href).toBe(href);
      }
  });
});

describe("prefetching", () => {
  it("fetches every address a reader can reach, by its plain path", () => {
    expect(kbeautyPrefetchPaths(false)).toEqual(KBEAUTY_ROUTES.filter((r) => r.tab !== "unmapped").map(pathForKBeauty));
  });

  it("adds Unmapped for a maintainer, still without the flag in any address", () => {
    // Next keeps one route entry per path for these static pages, with the
    // address it was fetched as; a flagged prefetch made a plain link to the
    // same path land on the flagged address.
    expect(kbeautyPrefetchPaths(true)).toEqual(KBEAUTY_ROUTES.map(pathForKBeauty));
    for (const p of [...kbeautyPrefetchPaths(true), ...kbeautyPrefetchPaths(false)]) expect(p, p).not.toMatch(/\?/);
  });
});

describe("links", () => {
  const click = (over: Partial<Parameters<typeof isPlainClick>[0]> = {}) => ({
    button: 0,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    defaultPrevented: false,
    ...over,
  });

  it("move in place on a plain click", () => {
    expect(isPlainClick(click())).toBe(true);
  });

  it("leave Cmd/Ctrl/Shift/Alt-clicks, other buttons and handled clicks to the browser", () => {
    for (const k of ["metaKey", "ctrlKey", "shiftKey", "altKey", "defaultPrevented"] as const) expect(isPlainClick(click({ [k]: true })), k).toBe(false);
    expect(isPlainClick(click({ button: 1 }))).toBe(false);
    expect(isPlainClick(click({ button: 2 }))).toBe(false);
  });
});

describe("the route wrappers", () => {
  it("prerender every address except the Overview, plus /kbeauty/shelf/today and /kbeauty/companies/history/amorepacific", () => {
    const paths = kbeautyStaticSlugs().map((s) => `${KBEAUTY_BASE}/${s.join("/")}`);
    expect(paths.sort()).toEqual(
      [...KBEAUTY_ROUTES.filter((r) => r.tab !== DEFAULT_TAB).map(pathForKBeauty), "/kbeauty/shelf/today", "/kbeauty/companies/history/amorepacific"].sort(),
    );
    // The five 10-year addresses, and no other under /kbeauty/companies/history (dynamicParams = false: anything else 404s).
    expect(paths.filter((p) => p.startsWith("/kbeauty/companies/history")).sort()).toEqual(
      [
        "/kbeauty/companies/history",
        "/kbeauty/companies/history/amorepacific",
        "/kbeauty/companies/history/cosmax",
        "/kbeauty/companies/history/kolmar-korea",
        "/kbeauty/companies/history/lg-hnh",
      ].sort(),
    );
    expect(new Set(paths).size).toBe(paths.length);
  });

  it("host the board in the layout, which stays mounted across moves; the pages render nothing", () => {
    // A layout is not remounted when the page under it changes, so a
    // router.push between tabs keeps the board (the open Reference drawer,
    // the Shelf view last shown). Each page is still a real route, with its
    // own router-tree entry for Back and Forward to restore.
    const layout = read("app/kbeauty/layout.tsx");
    expect(layout).toMatch(/<Dashboard initial=\{\{ view: "kbeauty" \}\} \/>/);
    expect(layout).toMatch(/\{children\}/);
    const page = read("app/kbeauty/page.tsx");
    const slug = read("app/kbeauty/[...slug]/page.tsx");
    for (const src of [page, slug]) {
      expect(src).toMatch(/export default function \w+\(\) \{\s*return null;\s*\}/);
      // A second board in a page would mount twice, and remount on every move.
      expect(src).not.toMatch(/<Dashboard|import \{ Dashboard \}/);
    }
    expect(slug).toMatch(/generateStaticParams\(\)[\s\S]*kbeautyStaticSlugs\(\)/);
    // No optional catch-all beside page.tsx (Next rejects the pair), and nothing at the root.
    expect(fs.existsSync(path.join(ROOT, "app/kbeauty/[[...slug]]"))).toBe(false);
  });

  it("keep every K-beauty address noindex, on the layout so nested paths inherit it", () => {
    const layout = read("app/kbeauty/layout.tsx");
    expect(layout).toMatch(/robots:\s*\{\s*index:\s*false,\s*follow:\s*false\s*\}/);
    expect(read("app/robots.ts")).toMatch(/disallow:\s*\[[^\]]*"\/kbeauty"/);
    expect(read("app/sitemap.ts")).not.toMatch(/kbeauty/);
  });
});

describe("the board's navigation", () => {
  const src = read("components/kbeauty/KBeautyBoard.tsx");

  it("derives the tab, the Shelf view, the Exports view and the Companies view from usePathname, with no tab state of its own", () => {
    expect(src).toMatch(/const pathname = usePathname\(\)/);
    expect(src).toMatch(/boardRouteFor\(pathname, maint\)/);
    expect(src).toMatch(/const \{ tab, view: shelfView, exports: exportsView, companies: companiesView, company: historyCompany \} = boardRouteFor\(pathname, maint\)/);
    expect(src).not.toMatch(/useState<BoardTab/);
    // The view states are the ones to RETURN to, never the ones shown.
    expect(src.match(/useState<ShelfView>/g)).toHaveLength(1);
    expect(src).toMatch(/const \[lastShelfView, setLastShelfView\] = useState<ShelfView>/);
    expect(src.match(/useState<ExportsView>/g)).toHaveLength(1);
    expect(src).toMatch(/const \[lastExportsView, setLastExportsView\] = useState<ExportsView>/);
    expect(src.match(/useState<CompaniesView>/g)).toHaveLength(1);
    expect(src.match(/useState<HistoryCompanyId>/g)).toHaveLength(1);
  });

  it("moves with router.push, no scroll, the flag and the address read live", () => {
    expect(src).toMatch(/router\.push\(href, \{ scroll: false \}\)/);
    expect(src).toMatch(/hrefForKBeauty\(to, parseMaintFlag\(window\.location\.search\)\)/);
    expect(src).not.toMatch(/useSearchParams\s*\(/);
  });

  it("skips a click on where the board is, or on where a move in flight is going — and nothing else", () => {
    // Compared as canonical addresses (canonicalHref), so the explicit
    // /kbeauty/shelf/today is not a new place. While a move is in flight the
    // URL still shows the old address, so a click back to it is a real move
    // (it was dropped as "already here"); the pending target is what counts.
    expect(src).toMatch(
      /if \(href === \(pendingHref\.current \?\? canonicalHref\(window\.location\.pathname, window\.location\.search\)\)\) return;\s*pendingHref\.current = href;\s*router\.push\(href, \{ scroll: false \}\);/,
    );
    // Cleared when a navigation commits a new address.
    expect(src).toMatch(/useEffect\(\(\) => \{\s*pendingHref\.current = null;\s*\}, \[pathname, maint\]\);/);
  });

  it("remembers the Shelf view, the Exports view, the Companies view and the 10-year card at click time and on Back/Forward — not in an effect after the move", () => {
    expect(src).toMatch(/const \[lastShelfView, setLastShelfView\] = useState<ShelfView>\(shelfView\)/);
    expect(src).toMatch(/const \[lastExportsView, setLastExportsView\] = useState<ExportsView>\(exportsView\)/);
    expect(src).toMatch(/const \[lastCompaniesView, setLastCompaniesView\] = useState<CompaniesView>\(companiesView\)/);
    expect(src).toMatch(/const \[lastHistoryCompany, setLastHistoryCompany\] = useState<HistoryCompanyId>\(historyCompany\)/);
    // One function records a route asked for…
    expect(src).toMatch(
      /const remember = useCallback\(\(r: KBeautyRoute\) => \{\s*if \(r\.tab === "shelf"\) setLastShelfView\(r\.view \?\? DEFAULT_SHELF_VIEW\);\s*if \(r\.tab === "exports"\) setLastExportsView\(r\.exports \?\? DEFAULT_EXPORTS_VIEW\);\s*if \(r\.tab === "companies"\) \{\s*const v = r\.companies \?\? DEFAULT_COMPANIES_VIEW;\s*setLastCompaniesView\(v\);\s*if \(v === "history"\) setLastHistoryCompany\(r\.company \?\? DEFAULT_HISTORY_COMPANY\);/,
    );
    // …in go(), before the move is pushed…
    expect(src).toMatch(/const go = useCallback\(\s*\(to: KBeautyRoute\) => \{\s*remember\(to\);/);
    // …and on popstate, from the address Back or Forward went to.
    expect(src).toMatch(/const onPop = \(\) => remember\(parseKBeautyRoute\(window\.location\.pathname\)\);/);
    // And nowhere else: no effect copies the shown view after a move commits.
    expect(src.match(/setLastShelfView\(/g)).toHaveLength(1);
    expect(src.match(/setLastExportsView\(/g)).toHaveLength(1);
    expect(src.match(/setLastCompaniesView\(/g)).toHaveLength(1);
    expect(src.match(/setLastHistoryCompany\(/g)).toHaveLength(1);
    expect(src.match(/remember\(/g)).toHaveLength(2);
    expect(src).not.toMatch(/lastShelfView\.current/);
  });

  it("renders the Exports views as links to their addresses, the current one marked, and fetches the long run only inside its own view", () => {
    const views = read("components/kbeauty/ExportsViews.tsx");
    expect(views).toMatch(/const views = exportsViews\(useLongRunFirstYear\(\)\);/);
    expect(views).toMatch(/\{views\.map\(\(v\) => \(\s*<a\s+key=\{v\.id\}\s+\{\.\.\.viewLink\(v\.id\)\}\s+title=\{v\.title\}\s+aria-current=\{view === v\.id \? "page" : undefined\}/);
    expect(src).toMatch(/const exportsViewLink = useCallback\(\(v: ExportsView\) => linkTo\(\{ tab: "exports", exports: v \}\), \[linkTo\]\);/);
    expect(src).toMatch(/\{exportsView === "history" \? <ExportsLongRun \/> : exportsView === "import-share" \? <ImportSharePanel \/> : <ExportsPanel maint=\{maint === true\} \/>\}/);
    // The Monthly view never makes the long run's request; the long run's hook is called by its view alone,
    // and so is Korea's share's. The record line under the Monthly lede (and in the Overview's Exports tile)
    // reads its own small route, folded on the server from the same read — about 3KB, not the long run's 135KB.
    expect(read("components/kbeauty/ExportsPanel.tsx")).not.toMatch(/useTradeHistory|trade-history|useImports/);
    expect(read("components/kbeauty/OverviewPanel.tsx")).not.toMatch(/useTradeHistory|trade-history/);
    expect(read("components/kbeauty/ExportsPanel.tsx")).toMatch(/const records = useTradeRecords\(\)\.data \?\? null;/);
    expect(read("lib/kbeauty/useTradeRecords.ts")).toMatch(/fetch\("\/api\/kbeauty\/trade-records"\)/);
    expect(read("lib/kbeauty/useTradeHistory.ts")).not.toMatch(/recordsOf|trade-records/);
    // A destination's record line never sits under a grid window that ends in another month (Q2, 2025) —
    // in its Total tooltip or in the panel a picked Total opens: both go through windowLine with the grid's own window
    // (tradeRecords.test.ts pins windowLine on the Monthly, Quarterly and Annual windows).
    expect(read("components/kbeauty/ExportsGrid.tsx")).toMatch(/const line = windowLine\(records, w \? periods\[w\.end\] : null, d\.key, entries\);/);
    const panel = read("components/kbeauty/ExportsPanel.tsx");
    expect(panel).toMatch(/const gw = useMemo\(\(\) => gridWindow\(world, periods, view\), \[world, periods, view\]\);/);
    expect(panel).toMatch(/const pickedRecord = picked\?\.bucket === "total" \? windowLine\(records, gw \? periods\[gw\.end\] : null, picked\.dest, entries\) : null;/);
    expect(panel).not.toMatch(/seriesLine/);
    expect(read("components/kbeauty/ExportsLongRun.tsx")).not.toMatch(/useImports/);
    expect(read("components/kbeauty/ImportSharePanel.tsx")).toMatch(/const q = useImports\(\);/);
    expect(read("components/kbeauty/ImportSharePanel.tsx")).not.toMatch(/useTrade|trade-history/);
    expect(read("components/kbeauty/ExportsLongRun.tsx")).toMatch(/const q = useTradeHistory\(\);/);
    // The switch's label only watches the long run's cache: it never fetches.
    expect(read("lib/kbeauty/useTradeHistory.ts")).toMatch(/useQuery\(\{ \.\.\.historyQuery, enabled: false, select: longRunFirstYear \}\)/);
    // Before the long run is opened, the year comes from the record line's small read, so the switch reads "Since 2002" on every view.
    expect(read("lib/kbeauty/useTradeHistory.ts")).toMatch(/return q\.data \?\? records\.data\?\.firstYear \?\? null;/);
  });

  it("renders the tabs and the Shelf views as links to their addresses, the current one marked", () => {
    const shelf = read("components/kbeauty/ShelfPanel.tsx");
    // Tabs: an <a> with the route's href (the flag in it while on), the
    // Shelf tab pointing at the view it would open.
    expect(src).toMatch(/<a\s+key=\{t\.id\}\s+\{\.\.\.linkTo\(tabRoute\(t\.id\)\)\}\s+aria-current=\{tab === t\.id \? "page" : undefined\}/);
    // A tab opens as the reader left it: the Shelf's last view, Companies' last view and 10-year card.
    expect(src).toMatch(/t === "shelf"\s*\? \{ tab: t, view: view \?\? lastShelfView \}/);
    expect(src).toMatch(/lastCompaniesView === "history"\s*\? \{ tab: t, companies: "history", company: lastHistoryCompany \}\s*: \{ tab: t, companies: "latest" \}/);
    expect(src).toMatch(/href: hrefForKBeauty\(to, maint === true\)/);
    expect(src).toMatch(/if \(!isPlainClick\(e\)\) return;\s*e\.preventDefault\(\);\s*go\(to\);/);
    // Views: the same link props, the shown one aria-current — the Shelf's, the Companies views, the 10-year cards.
    const companies = read("components/kbeauty/CompaniesPanel.tsx");
    const history = read("components/kbeauty/CompanyHistoryView.tsx");
    expect(shelf).toMatch(/<a\s+key=\{v\.id\}\s+\{\.\.\.viewLink\(v\.id\)\}[\s\S]{0,80}aria-current=\{view === v\.id \? "page" : undefined\}/);
    expect(shelf).not.toMatch(/aria-pressed|<button/);
    expect(companies).toMatch(/<a\s+key=\{v\.id\}\s+\{\.\.\.viewLink\(v\.id\)\}[\s\S]{0,80}aria-current=\{view === v\.id \? "page" : undefined\}/);
    expect(history).toMatch(/<a\s+key=\{c\.id\}\s+\{\.\.\.companyLink\(c\.id\)\}\s+aria-current=\{company === c\.id \? "page" : undefined\}/);
    // Keyboard focus stays visible on all of them.
    for (const f of [src, shelf, companies, history]) expect(f).toMatch(/focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent-2/);
    // No tab or view is a <button> any more.
    const nav = src.slice(src.indexOf('aria-label="K-Beauty tabs"'), src.indexOf("</nav>"));
    expect(nav).not.toMatch(/<button/);
  });

  it("never moves with raw history.pushState or replaceState, anywhere on the board", () => {
    // Next 16's patched history.pushState stores the CURRENT router tree in
    // each entry it adds, so /kbeauty/shelf/history was stored with the
    // /kbeauty page's tree. After a refresh, Back restored those mismatched
    // entries: the URL reached /kbeauty while the board stayed on Shelf,
    // and every later tab click changed only the URL. router.push stores each
    // address with its own tree (BiopharmaBoard moved off raw history.* for
    // the same reason).
    const dir = path.join(ROOT, "components/kbeauty");
    const files = fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => /\.tsx?$/.test(f));
    expect(files.length).toBeGreaterThan(10);
    for (const f of files) {
      const code = fs.readFileSync(path.join(dir, f), "utf8").replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, "");
      expect(code, f).not.toMatch(/history\.(pushState|replaceState)\s*\(/);
    }
  });

  it("prefetches the addresses it moves between, plain, once the flag is known", () => {
    // Once: the run with the hydration value and again with the flag fetched
    // both sets for a maintainer.
    expect(src).toMatch(/if \(maint === null\) return;\s*for \(const path of kbeautyPrefetchPaths\(maint\)\) router\.prefetch\(path\);/);
  });
});

describe("around the board", () => {
  it("closes the Reference drawer on Back and Forward, which move the tab behind it", () => {
    // Left open, the full-width sheet hid the move on a phone: Back looked
    // like it did nothing while the tab behind it changed.
    const drawer = read("components/kbeauty/ReferenceDrawer.tsx");
    expect(drawer).toMatch(/const onPop = \(\) => dispatch\(\{ type: "close" \}\);\s*window\.addEventListener\("popstate", onPop\);/);
  });

  it("opens the home tile's K-beauty move on Shelf · Movement, the view of that move", () => {
    const tile = read("components/home/SinceLastLookTile.tsx");
    const lane = tile.slice(tile.indexOf('key: "shelf"'), tile.indexOf("return out;"));
    expect(lane).toMatch(/label: "K-beauty move"/);
    expect(lane).toMatch(/path: pathForKBeauty\(\{ tab: "shelf", view: "movement" \}\)/);
    expect(pathForKBeauty({ tab: "shelf", view: "movement" })).toBe("/kbeauty/shelf/movement");
  });
});

describe("Shelf · Track record's address (T2)", () => {
  it("is /kbeauty/shelf/track-record, both ways, and is prerendered", () => {
    expect(parseKBeautyRoute("/kbeauty/shelf/track-record")).toEqual({ tab: "shelf", view: "track" });
    expect(pathForKBeauty({ tab: "shelf", view: "track" })).toBe("/kbeauty/shelf/track-record");
    expect(parseKBeautyRoute(pathForKBeauty({ tab: "shelf", view: "track" }))).toEqual({ tab: "shelf", view: "track" });
    expect(kbeautyStaticSlugs()).toContainEqual(["shelf", "track-record"]);
    expect(boardRouteFor("/kbeauty/shelf/track-record", false).view).toBe("track");
  });

  it("reads a near miss as Today on the client — the server answers it 404 (dynamicParams = false)", () => {
    for (const p of ["/kbeauty/shelf/track", "/kbeauty/shelf/trackrecord", "/kbeauty/shelf/track_record"]) expect(parseKBeautyRoute(p)).toEqual({ tab: "shelf", view: "today" });
    for (const bad of [["shelf", "track"], ["shelf", "trackrecord"]]) expect(kbeautyStaticSlugs()).not.toContainEqual(bad);
    expect(read("app/kbeauty/[...slug]/page.tsx")).toMatch(/export const dynamicParams = false;/);
  });
});
