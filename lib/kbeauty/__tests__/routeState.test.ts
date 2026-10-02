import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { BOARD_TABS, DEFAULT_SHELF_VIEW, DEFAULT_TAB, SHELF_VIEWS } from "../boardTabs";
import {
  boardRouteFor,
  hrefForKBeauty,
  KBEAUTY_BASE,
  KBEAUTY_ROUTES,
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

  it("changes nothing else a deep link opens", () => {
    for (const r of KBEAUTY_ROUTES.filter((x) => x.tab !== "unmapped")) {
      const p = pathForKBeauty(r);
      const want = { tab: r.tab, view: r.view ?? DEFAULT_SHELF_VIEW };
      expect(boardRouteFor(p, false), p).toEqual(want);
      expect(boardRouteFor(p, true), p).toEqual(want);
    }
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
    expect(src).not.toMatch(/useState<BoardTab>|useState<ShelfView>/);
  });

  it("moves with router.push, no scroll, path-only, the flag and the address read live", () => {
    expect(src).toMatch(/router\.push\(href, \{ scroll: false \}\)/);
    expect(src).toMatch(/hrefForKBeauty\(to, parseMaintFlag\(window\.location\.search\)\)/);
    // A click on what is already shown adds no history entry.
    expect(src).toMatch(/if \(href === window\.location\.pathname \+ window\.location\.search\) return;/);
    expect(src).not.toMatch(/useSearchParams\s*\(/);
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

  it("prefetches the addresses it moves between, so a move commits without waiting on the server", () => {
    expect(src).toMatch(/for \(const r of KBEAUTY_ROUTES\)[^\n]*router\.prefetch\(hrefForKBeauty\(r, maint\)\)/);
    // The maintainers' address is prefetched only when its tab is shown.
    expect(src).toMatch(/r\.tab !== "unmapped" \|\| maint/);
  });
});
