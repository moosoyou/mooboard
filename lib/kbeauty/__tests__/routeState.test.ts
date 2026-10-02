import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { BOARD_TABS, DEFAULT_SHELF_VIEW, DEFAULT_TAB, SHELF_VIEWS } from "../boardTabs";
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
      "/kbeauty/shelf/history",
      "/kbeauty/shelf/distributor",
      "/kbeauty/exports",
      "/kbeauty/companies",
      "/kbeauty/unmapped",
    ]);
    expect(pathForKBeauty({ tab: "shelf" })).toBe("/kbeauty/shelf");
    expect(pathForKBeauty({ tab: "shelf", view: DEFAULT_SHELF_VIEW })).toBe("/kbeauty/shelf");
    // A view only means something on the Shelf.
    expect(pathForKBeauty({ tab: "exports", view: "history" })).toBe("/kbeauty/exports");
  });

  it("cover every tab and every view the board declares", () => {
    expect(new Set(KBEAUTY_ROUTES.map((r) => r.tab))).toEqual(new Set(BOARD_TABS.map((t) => t.id)));
    expect(KBEAUTY_ROUTES.filter((r) => r.tab === "shelf").map((r) => r.view)).toEqual(SHELF_VIEWS.map((v) => v.id));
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

  it("ignore anything past the last segment the board defines", () => {
    expect(parseKBeautyRoute("/kbeauty/companies/apr")).toEqual({ tab: "companies" });
    expect(parseKBeautyRoute("/kbeauty/shelf/history/beauty")).toEqual({ tab: "shelf", view: "history" });
  });

  it("read the path only — a query or hash never picks the tab", () => {
    expect(parseKBeautyRoute("/kbeauty/exports?maint=1")).toEqual({ tab: "exports" });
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
    expect(boardRouteFor("/kbeauty/unmapped", true)).toEqual({ tab: "unmapped", view: DEFAULT_SHELF_VIEW });
    expect(boardRouteFor("/kbeauty/unmapped", false)).toEqual({ tab: "overview", view: DEFAULT_SHELF_VIEW });
  });

  it("renders no tab on /kbeauty/unmapped until the flag is read, rather than the Overview it may not be", () => {
    // The Overview rendered first, started five data requests and aborted
    // them once the flag turned out to be on. Nothing maintainers-only
    // renders either: the server HTML stays free of Unmapped.
    expect(boardRouteFor("/kbeauty/unmapped", null)).toEqual({ tab: null, view: DEFAULT_SHELF_VIEW });
  });

  it("changes nothing else a deep link opens, whether the flag is on, off or not yet read", () => {
    for (const r of KBEAUTY_ROUTES.filter((x) => x.tab !== "unmapped")) {
      const p = pathForKBeauty(r);
      const want = { tab: r.tab, view: r.view ?? DEFAULT_SHELF_VIEW };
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
  it("prerender every address except the Overview, plus /kbeauty/shelf/today", () => {
    const paths = kbeautyStaticSlugs().map((s) => `${KBEAUTY_BASE}/${s.join("/")}`);
    expect(paths.sort()).toEqual(
      [...KBEAUTY_ROUTES.filter((r) => r.tab !== DEFAULT_TAB).map(pathForKBeauty), "/kbeauty/shelf/today"].sort(),
    );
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

  it("derives the tab and the Shelf view from usePathname, with no tab state of its own", () => {
    expect(src).toMatch(/const pathname = usePathname\(\)/);
    expect(src).toMatch(/boardRouteFor\(pathname, maint\)/);
    expect(src).toMatch(/const \{ tab, view: shelfView \} = boardRouteFor\(pathname, maint\)/);
    expect(src).not.toMatch(/useState<BoardTab/);
    // The one ShelfView state is the view to RETURN to, never the one shown.
    expect(src.match(/useState<ShelfView>/g)).toHaveLength(1);
    expect(src).toMatch(/const \[lastShelfView, setLastShelfView\] = useState<ShelfView>/);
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

  it("remembers the Shelf view at click time and on Back/Forward — not in an effect after the move", () => {
    expect(src).toMatch(/const \[lastShelfView, setLastShelfView\] = useState<ShelfView>\(shelfView\)/);
    // In go(), before the move is pushed.
    expect(src).toMatch(/const go = useCallback\(\s*\(to: KBeautyRoute\) => \{\s*if \(to\.tab === "shelf"\) setLastShelfView\(to\.view \?\? DEFAULT_SHELF_VIEW\);/);
    // On popstate, from the address Back or Forward went to.
    expect(src).toMatch(/const onPop = \(\) => \{\s*const r = parseKBeautyRoute\(window\.location\.pathname\);\s*if \(r\.tab === "shelf"\) setLastShelfView/);
    // And nowhere else: no effect copies the shown view after a move commits.
    expect(src.match(/setLastShelfView\(/g)).toHaveLength(2);
    expect(src).not.toMatch(/lastShelfView\.current/);
  });

  it("renders the tabs and the Shelf views as links to their addresses, the current one marked", () => {
    const shelf = read("components/kbeauty/ShelfPanel.tsx");
    // Tabs: an <a> with the route's href (the flag in it while on), the
    // Shelf tab pointing at the view it would open.
    expect(src).toMatch(/<a\s+key=\{t\.id\}\s+\{\.\.\.linkTo\(t\.id === "shelf" \? \{ tab: "shelf", view: lastShelfView \} : \{ tab: t\.id \}\)\}\s+aria-current=\{tab === t\.id \? "page" : undefined\}/);
    expect(src).toMatch(/href: hrefForKBeauty\(to, maint === true\)/);
    expect(src).toMatch(/if \(!isPlainClick\(e\)\) return;\s*e\.preventDefault\(\);\s*go\(to\);/);
    // Views: the same link props, the shown one aria-current.
    expect(shelf).toMatch(/<a\s+key=\{v\.id\}\s+\{\.\.\.viewLink\(v\.id\)\}[\s\S]{0,80}aria-current=\{view === v\.id \? "page" : undefined\}/);
    expect(shelf).not.toMatch(/aria-pressed|<button/);
    // Keyboard focus stays visible on both.
    for (const f of [src, shelf]) expect(f).toMatch(/focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent-2/);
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
